// PDF 印刷用ページのデータ取得と認可（11-5 §3.6、11-6 §3.7.8、07 §9.4、04 §7.2）。管理者 Cookie を使わず、印刷トークンだけで
// 認可する。Admin SDK はセキュリティルールの対象外のため、組織の一致と幹部の可視性はトークンから作った Viewer でリポジトリが判定する
// （経年比較の表示制限もトークンの役割で判定する。K-29）。画面の状態はトークンの view からだけ読む（11-5 §3.5）。結果詳細の表示用データは
// 監査ログを書かず AI 解説の文書を読まない取得（loadResultDetailBase）で作る。AI 解説の領域は全画面の PDF だけ、表示中のタブ（画面の
// 状態の aiTab を出せるタブに選び直したもの）の 1 種類だけを buildAiKind で読む（ほかの種類の分析と、表示中でない経年比較の前回・
// 次の受験・受験回は読まない。11-6 §2.12）。経年比較の links は印刷の形（forPrint。再受験リンクは null。11-7 §2.16）
import { buildAiKind, visibleTabsOf, type AiAreaSource } from "./ai-area";
import { computeComparison } from "./comparison";
import type { LongitudinalAiDto, RecruitmentAiDto, TrainingAiDto } from "./dto/ai";
import type { ComparisonDto } from "./dto/result";
import { ApiError } from "./errors";
import { loadResultDetailBase } from "./result-detail";
import { comparisonScopeQuerySchema, docIdSchema, pdfModeSchema } from "./schemas/common";
import { type PdfTokenPayload, verifyPdfToken } from "@/lib/auth/pdf-token";
import type { Viewer } from "@/lib/auth/claims";
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import { getResult } from "@/lib/db/repositories/results-repository";
import { type PdfMode, type PdfSectionVisibility, visibilityForMode } from "@/lib/pdf/visibility";
import { initialAiTab } from "@/lib/presentation/ai-area";
import {
  buildResultDetailView,
  type ResultDetailView,
} from "@/lib/presentation/result-detail-view";
import { decodeResultViewState, type ResultViewState } from "@/lib/presentation/result-view-state";
import type { ComparisonScope } from "@/lib/scoring/types";

/** 比較の状態（11-5 §3.6）。トークンの scope が無ければ未選択、母集団が 0 人（409 POPULATION_EMPTY）なら 0 人の状態 */
export type PrintComparisonState =
  | { readonly kind: "none" }
  | { readonly kind: "ready"; readonly scope: ComparisonScope; readonly comparison: ComparisonDto }
  | { readonly kind: "empty"; readonly scope: ComparisonScope };

/** 表示中のタブのパネルのデータ（その種類の DTO。11-6 §3.6） */
export type PrintAiPanel =
  | { readonly kind: "recruitment"; readonly state: RecruitmentAiDto }
  | { readonly kind: "training"; readonly state: TrainingAiDto }
  | { readonly kind: "longitudinal"; readonly state: LongitudinalAiDto };

/** 印刷の AI 解説の領域（11-6 §2.12）。タブの行は visibleTabs、パネルは表示中のタブ activeTab の 1 種類だけ */
export interface PrintAiArea {
  readonly visibleTabs: readonly AiAnalysisKind[];
  /** 画面の状態の aiTab を 11-6 §2.2 の規則で出せるタブに選び直したもの（責任者の受験は経年比較） */
  readonly activeTab: AiAnalysisKind;
  readonly panel: PrintAiPanel;
}

export interface PrintData {
  readonly view: ResultDetailView; // 11-4 §3.5
  readonly comparison: PrintComparisonState;
  readonly mode: PdfMode;
  readonly visibility: PdfSectionVisibility;
  readonly viewState: ResultViewState; // 11-4 §3.5（11-6 の aiTab・aiKeinenFlat を含む）
  /** 全画面の PDF だけ。非表示の PDF では null（AI 解説の文書を読まない） */
  readonly ai: PrintAiArea | null;
}

/** 印刷用ページのクエリ（searchParams をそのまま受ける） */
export type PrintQuery = Readonly<Record<string, string | string[] | undefined>>;

function single(query: PrintQuery, key: string): string | undefined {
  const value = query[key];
  return Array.isArray(value) ? undefined : value;
}

function sameScope(a: ComparisonScope | null, b: ComparisonScope | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind !== b.kind) return false;
  return a.kind === "organization" || (b.kind === "team" && a.teamCode === b.teamCode);
}

/** クエリの scope / teamCode。形式不正は undefined（不一致として扱う） */
function parseQueryScope(query: PrintQuery): ComparisonScope | null | undefined {
  const scope = single(query, "scope");
  const teamCode = single(query, "teamCode");
  if (scope === undefined && teamCode === undefined) return null;
  const parsed = comparisonScopeQuerySchema.safeParse({
    scope,
    ...(teamCode === undefined ? {} : { teamCode }),
  });
  return parsed.success ? parsed.data : undefined;
}

/**
 * 印刷の AI 解説の領域（11-6 §2.12・§3.7.8）。表示中のタブは画面の状態の aiTab を出せるタブに選び直したもの（initialAiTab）で、
 * その種類だけを buildAiKind（forPrint: true）で読む。now は経年比較の links の基準時刻、requestId はログ用（印刷用ページは null）
 */
export async function loadPrintAiArea(
  source: AiAreaSource,
  viewState: ResultViewState,
  options: { readonly now: Date; readonly requestId: string | null },
): Promise<PrintAiArea> {
  const visibleTabs = visibleTabsOf(source.result, source.respondent);
  const activeTab = initialAiTab(visibleTabs, viewState.aiTab);
  // 経年比較のタブはいつも出すので起きない（11-6 §2.2）
  if (activeTab === null) throw new Error("印刷の AI 解説: 出せるタブがありません");
  const build = { now: options.now, requestId: options.requestId, forPrint: true } as const;
  let panel: PrintAiPanel | null = null;
  switch (activeTab) {
    case "recruitment": {
      const state = await buildAiKind(source, activeTab, build);
      panel = state && { kind: activeTab, state };
      break;
    }
    case "training": {
      const state = await buildAiKind(source, activeTab, build);
      panel = state && { kind: activeTab, state };
      break;
    }
    case "longitudinal": {
      const state = await buildAiKind(source, activeTab, build);
      panel = state && { kind: activeTab, state };
      break;
    }
  }
  // buildAiKind が null を返すのは visibleTabs に無い種類だけなので起きない
  if (panel === null) throw new Error(`印刷の AI 解説: ${activeTab} のデータを作れません`);
  return { visibleTabs, activeTab, panel };
}

/**
 * 認可に失敗した場合・対象が見えない場合はすべて null（ページは notFound() を返す。04 §7.2、11-5 M7-compare-33）。
 * (1) トークンの検証（署名・期限・形式。view を含む）、(2) パスの resultId・クエリの mode / scope / teamCode とトークンの一致、
 * (3)(4) トークンの { adminUid, organizationId, role } を Viewer にしたリポジトリの可視性判定（adminUsers は再読しない）
 */
export async function loadPrintData(input: {
  readonly resultId: string;
  readonly query: PrintQuery;
  readonly now?: Date;
}): Promise<PrintData | null> {
  const now = input.now ?? new Date();
  const token = single(input.query, "token");
  if (!token || !docIdSchema.safeParse(input.resultId).success) return null;

  let payload: PdfTokenPayload;
  try {
    payload = verifyPdfToken(token, now);
  } catch (error) {
    if (error instanceof ApiError) return null;
    throw error;
  }
  if (payload.resultId !== input.resultId) return null;
  const mode = pdfModeSchema.safeParse(single(input.query, "mode"));
  if (!mode.success || mode.data !== payload.mode) return null;
  const queryScope = parseQueryScope(input.query);
  if (queryScope === undefined || !sameScope(queryScope, payload.scope)) return null;

  // 画面の状態はトークンの view だけから読む（寛容に読み、知らない値は既定。11-5 §3.5）
  const viewState = decodeResultViewState(new URLSearchParams(payload.view));
  const viewer: Viewer = {
    uid: payload.adminUid,
    organizationId: payload.organizationId,
    role: payload.role,
  };
  const result = await getResult({ resultId: payload.resultId, viewer });
  if (!result) return null;
  const source = await loadResultDetailBase(viewer, result);
  if (!source) return null;

  const visibility = visibilityForMode(payload.mode);
  // AI 解説の領域は全画面の PDF だけ（非表示の PDF は AI 解説の文書を読まない。11-5 §2.5.5・§2.5.6）
  const ai = visibility.showAiAnalysis
    ? await loadPrintAiArea({ viewer, result, respondent: source.respondent }, viewState, {
        now,
        requestId: null,
      })
    : null;

  let comparison: PrintComparisonState = { kind: "none" };
  if (payload.scope) {
    try {
      comparison = {
        kind: "ready",
        scope: payload.scope,
        comparison: await computeComparison(
          { organizationId: payload.organizationId, result, scope: payload.scope },
          now,
        ),
      };
    } catch (error) {
      // 母集団 0 人は 0 人の表示で描く（11-5 §2.5.3・§3.6。409 にしない）。ほかの ApiError はページを 404 にする
      if (error instanceof ApiError && error.code === "POPULATION_EMPTY") {
        comparison = { kind: "empty", scope: payload.scope };
      } else if (error instanceof ApiError) {
        return null;
      } else {
        throw error;
      }
    }
  }

  return {
    view: buildResultDetailView(source.base),
    comparison,
    mode: payload.mode,
    visibility,
    viewState,
    ai,
  };
}
