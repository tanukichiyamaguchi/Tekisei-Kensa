// AI 解説の領域のデータ（11-6 §3.7.7）。結果詳細（buildAiArea）・種類ごとの API（generateAi・getAiState と組み合わせの応答。buildAiKind）・
// 印刷（print-data。buildAiKind）が共用する。読み取りは、受け取った結果・受検者と、採用向け・育成・定着の最新の分析（最大 2 文書）と、
// 経年比較の前回の結果と受検者（最大 2）・次の受験の検索（1）・受験回のたどり（11-7 §3.5.1。古い側 最大 50 回、新しい側 最大 19 回）・
// 経年比較の最新の分析（最大 1。表示制限でなく、前回があり、生成済みのときだけ）。生成済みなのに保存した出力が読めない種類（最新の分析の
// ID が無い・文書が無い・参照が合わない・必須の項目が無い・スキーマに合わない）は failed・internal_error として返し（保存はしない）、
// ログ ai.output_unreadable を出す（11-6 §2.3.4・§2.16）。読めるかの判定は、生成の開始のトランザクションと同じ readableAiOutput。
// 経年比較の表示制限（access が hidden）の応答と、オーナーでない管理者が見る、比べた前回が無効になった受験の応答は、状態を生成前の
// 形で返す（K-29。11-6 1.4 版 §2.6.5）。経年比較の生成の入力に使う育成・定着の一手（readTrainingAction）も、同じ読み取りで読む。
// ai-analysis.ts・longitudinal.ts とは互いに読むが、関数の中でだけ使う（モジュールを読み込むときには使わない）
import { isAiKindEnabled } from "./ai-analysis";
import type {
  AiAreaDto,
  AiKindStateDto,
  AiLatestDto,
  LongitudinalAiDto,
  LongitudinalExamDto,
  RecruitmentAiDto,
  TrainingAiDto,
} from "./dto/ai";
import { buildLongitudinalLinks } from "./longitudinal";
import { canViewExecutives, type Viewer } from "@/lib/auth/claims";
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import { extractTrainingAction, type TrainingAction } from "@/lib/ai/prompts/longitudinal-v1";
import type { AiOutputByKind } from "@/lib/ai/types";
import { aiKindState } from "@/lib/db/ai-kind-fields";
import type { AiAnalysis, Respondent, Result } from "@/lib/db/domain";
import { RepositoryError } from "@/lib/db/errors";
import { MappingError } from "@/lib/db/mappers/timestamp";
import {
  getAiAnalysis,
  longitudinalAnalysisFields,
  readableAiOutput,
} from "@/lib/db/repositories/ai-analyses-repository";
import { getRespondent } from "@/lib/db/repositories/respondents-repository";
import { findNextResult, getResultForLongitudinal } from "@/lib/db/repositories/results-repository";
import { getOccupationLabel } from "@/lib/masters/occupations";
import { effectiveStaffRole } from "@/lib/presentation/employment";
import { logger } from "@/lib/utils/logger";

export interface AiAreaSource {
  /** 画面は AdminContext、印刷はトークンの役割 */
  readonly viewer: Viewer;
  readonly result: Result;
  readonly respondent: Respondent;
}

const TABS_FOR_MANAGER: readonly AiAnalysisKind[] = ["longitudinal"];
const TABS_FOR_OTHERS: readonly AiAnalysisKind[] = ["recruitment", "training", "longitudinal"];

/**
 * 出すタブ（11-6 §2.2、K-21）。表示上の役職が責任者の受験は採用向け・育成・定着を出さず、経年比較のタブだけ。経年比較のタブは
 * 役職・職業にかかわらず出す（K-21。11-7 §0.2）
 */
export function visibleTabsOf(result: Result, respondent: Respondent): readonly AiAnalysisKind[] {
  return effectiveStaffRole(result.staffRole, respondent.occupationCode) === "manager"
    ? TABS_FOR_MANAGER
    : TABS_FOR_OTHERS;
}

/**
 * 経年比較の 1 回分の受験（11-6 §3.6 の LongitudinalExamDto）。scores は結果の 4 つの指標の保存値のまま。職業の表示名は、未知の
 * コード（getOccupationLabel の RangeError）なら空の文字（結果詳細の受験情報の occupationLabelOf と同じ扱い。11-4 §2.4）。経年比較の
 * 生成の入力文（ai-analysis.ts）も、この形から比べる値を作る
 */
export function toLongitudinalExamDto(result: Result, respondent: Respondent): LongitudinalExamDto {
  let occupationLabel: string;
  try {
    occupationLabel = getOccupationLabel(respondent.occupationCode);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    occupationLabel = "";
  }
  return {
    resultId: result.id,
    submittedAt: result.submittedAt.toISOString(),
    reliability: result.reliability,
    occupationLabel,
    respondentName: respondent.name,
    scores: {
      traits: result.traits,
      risks: result.risks,
      compatibility: result.compatibility,
      socialStyles: result.socialStyles,
    },
  };
}

/** 経年比較の前回・次の受験と表示権限（loadLongitudinalPair の結果。11-6 §3.7.7） */
export interface LongitudinalPair {
  /** 表示制限（状態 1）か（11-6 §2.6.5）。hidden のときは前回の受検者を読まず previous は null */
  readonly access: "visible" | "hidden";
  /** 有効な前回とその受検者。前回なし・表示制限・前回の受検者が無いときは null */
  readonly previous: { readonly result: Result; readonly respondent: Respondent } | null;
  /** 次の受験（見えない受験も含む。表示制限のときも求める）。visible は見てよいか（11-7 の状態 6・7） */
  readonly next: { readonly result: Result; readonly visible: boolean } | null;
}

/** 閲覧範囲の受験か（11-7 §0.4）: オーナーは全受験、それ以外は求職者の受験だけ（K-29）。受験回のたどり（longitudinal.ts）も使う */
export function isInViewerScope(viewer: Viewer, result: Result): boolean {
  return result.respondentKind === "applicant" || canViewExecutives(viewer.role);
}

/**
 * 経年比較の前回の結果と受検者・表示権限・次の受験（11-6 §2.6.5・§3.7.7、11-7 §2.2.4・§2.3）。requestId はログ用（画面と API は
 * ctx.request.requestId を渡す）。
 * 1. 前回を getResultForLongitudinal で読む（同じ組織で論理削除されていないことだけを見る。無ければ前回なし。K-39 Q-35）。
 * 2. 閲覧者が既存スタッフを見られない役割で、今回か前回が既存スタッフの受験なら表示制限（hidden）。
 * 3. 表示制限なら前回の受検者を読まない（previous は null）。
 * 4. 表示制限でなければ前回の受検者を閲覧範囲で読む。無ければ前回なしとして扱い、warn longitudinal.respondent_missing
 *    （requestId と今回の resultId だけ。前回の ID と氏名は出さない。11-7 §2.13・§3.7）。
 * 5. 次の受験を findNextResult で求める（表示制限のときも。1 年経過の帯の判定に使う。総論 8.3 の 6）。
 * 6. 次の受験を見てよいのは、受検者区分が閲覧範囲にあり、送信日時が今回より後のとき（11-7 §2.2.4）
 */
export async function loadLongitudinalPair(
  viewer: Viewer,
  result: Result,
  options: { readonly requestId: string | null },
): Promise<LongitudinalPair> {
  // 1.
  const previousResult =
    result.previousResultId === null
      ? null
      : await getResultForLongitudinal({
          organizationId: viewer.organizationId,
          resultId: result.previousResultId,
        });
  // 2.
  const access =
    !canViewExecutives(viewer.role) &&
    (result.respondentKind === "executive" || previousResult?.respondentKind === "executive")
      ? "hidden"
      : "visible";
  // 3・4.
  let previous: LongitudinalPair["previous"] = null;
  if (access === "visible" && previousResult !== null) {
    const respondent = await getRespondent({ respondentId: previousResult.respondentId, viewer });
    if (respondent === null) {
      logger.warn("longitudinal.respondent_missing", {
        requestId: options.requestId,
        resultId: result.id,
      });
    } else {
      previous = { result: previousResult, respondent };
    }
  }
  // 5・6.
  const nextResult = await findNextResult({
    organizationId: viewer.organizationId,
    resultId: result.id,
  });
  const next =
    nextResult === null
      ? null
      : {
          result: nextResult,
          visible:
            isInViewerScope(viewer, nextResult) &&
            nextResult.submittedAt.getTime() > result.submittedAt.getTime(),
        };
  return { access, previous, next };
}

/** 種類の状態（results の 4 項目のうち状態・開始日時・理由と、生成できる設定か） */
function stateOf(result: Result, kind: AiAnalysisKind): AiKindStateDto {
  const state = aiKindState(result, kind);
  return {
    status: state.status,
    startedAt: state.startedAt?.toISOString() ?? null,
    error: state.error,
    enabled: isAiKindEnabled(kind),
  };
}

/**
 * 最新の分析の文書を読む。文書が無い・参照が合わない（AI_ANALYSIS_MISMATCH）・必須の項目が無い（MappingError）ときは null
 * （読めないものとして作り直せるようにする。結果詳細の全体を 500 にしない）
 */
async function readAnalysis(
  source: AiAreaSource,
  kind: AiAnalysisKind,
  aiAnalysisId: string,
): Promise<AiAnalysis | null> {
  try {
    return await getAiAnalysis({
      aiAnalysisId,
      resultId: source.result.id,
      organizationId: source.viewer.organizationId,
      kind,
    });
  } catch (error) {
    if (error instanceof RepositoryError && error.code === "AI_ANALYSIS_MISMATCH") return null;
    if (error instanceof MappingError) return null;
    throw error;
  }
}

/** 読めた最新の分析と、種類のスキーマで確かめた出力 */
interface ReadableLatest<K extends AiAnalysisKind> {
  readonly analysis: AiAnalysis;
  readonly output: AiOutputByKind[K];
}

/**
 * 種類の最新の分析を読む。読めない（最新の分析の ID が無い・文書が無い・参照が合わない・必須の項目が無い・スキーマに合わない。
 * 判定は生成の開始のトランザクションと同じ readableAiOutput）ときは null にして、ログ ai.output_unreadable（resultId・kind・
 * aiAnalysisId・promptVersion だけ。読めた文書が無いときの promptVersion は null）を出す
 */
async function readLatest<K extends AiAnalysisKind>(
  source: AiAreaSource,
  kind: K,
  aiAnalysisId: string | null,
): Promise<ReadableLatest<K> | null> {
  const analysis = aiAnalysisId === null ? null : await readAnalysis(source, kind, aiAnalysisId);
  const output = readableAiOutput(analysis, source.result, kind);
  if (analysis === null || output === null) {
    logger.warn("ai.output_unreadable", {
      resultId: source.result.id,
      kind,
      aiAnalysisId,
      promptVersion: analysis?.promptVersion ?? null,
    });
    return null;
  }
  return { analysis, output };
}

/** 最新の分析の DTO（11-6 §3.6 の AiLatestDto） */
function latestDtoOf<K extends AiAnalysisKind>(
  latest: ReadableLatest<K>,
): AiLatestDto<AiOutputByKind[K]> {
  const { analysis, output } = latest;
  return {
    aiAnalysisId: analysis.id,
    provider: analysis.provider,
    model: analysis.model,
    promptVersion: analysis.promptVersion,
    generatedAt: analysis.createdAt.toISOString(),
    reliability: analysis.reliability,
    output,
  };
}

/**
 * 採用向け・育成・定着の状態と最新の分析。生成済みで readsLatest が真（buildAiKind はいつも。buildAiArea は onlyKind が無いか、その
 * 種類）なら最新の分析を読む。読めなければ（最新の分析の ID が無いときを含む）failed・internal_error・latest null。読まない種類は
 * 状態だけ（latest null）
 */
async function kindWithLatest<K extends "recruitment" | "training">(
  source: AiAreaSource,
  kind: K,
  readsLatest: boolean,
): Promise<AiKindStateDto & { readonly latest: AiLatestDto<AiOutputByKind[K]> | null }> {
  const state = stateOf(source.result, kind);
  if (state.status !== "completed" || !readsLatest) {
    return { ...state, latest: null };
  }
  const latest = await readLatest(source, kind, aiKindState(source.result, kind).latestId);
  return latest === null
    ? { ...state, status: "failed", error: "internal_error", latest: null }
    : { ...state, latest: latestDtoOf(latest) };
}

/** 育成・定着の DTO。8 項目は生成済みで最新の分析が読めたときだけ（読まない種類・読めない出力・生成前は null。11-6 §3.6） */
async function trainingWithContext(
  source: AiAreaSource,
  readsLatest: boolean,
): Promise<TrainingAiDto> {
  const { latest, ...state } = await kindWithLatest(source, "training", readsLatest);
  return { ...state, context: latest === null ? null : source.result.trainingContext, latest };
}

/**
 * 経年比較の最新の分析（レポート。11-6 §3.6 の LongitudinalAiDto.latest）。読めなければ null（readLatest がログを出す）。前回の結果の
 * ID・一手の有無は readableAiOutput が確かめた経年比較に必須の 2 項目、8 項目は生成のときの写し
 */
async function readLongitudinalLatest(
  source: AiAreaSource,
  aiAnalysisId: string | null,
): Promise<LongitudinalAiDto["latest"]> {
  const latest = await readLatest(source, "longitudinal", aiAnalysisId);
  // readLatest が読めた経年比較の分析は、readableAiOutput が 2 項目も確かめている（ここでは null にならない）
  const fields = latest === null ? null : longitudinalAnalysisFields(latest.analysis);
  if (latest === null || fields === null) return null;
  return { ...latestDtoOf(latest), ...fields, trainingContext: latest.analysis.trainingContext };
}

/**
 * オーナーでない管理者が見る、比べた前回が無効になった受験か（11-6 1.4 版 §2.6.5）: 閲覧者が既存スタッフを見られない役割で、今回に
 * 前回の ID があるのに前回が無い（前回が論理削除された・ほかの組織・前回の受検者が無い）。比べた前回が既存スタッフの受験だったかは
 * もう分からないので、表示制限と同じく状態を見せないほうに倒す（11-7 §1.4 の 8）
 */
function isPreviousLostForViewer(source: AiAreaSource, pair: LongitudinalPair): boolean {
  return (
    !canViewExecutives(source.viewer.role) &&
    source.result.previousResultId !== null &&
    pair.previous === null
  );
}

/**
 * 経年比較の DTO（11-6 §3.6、11-7 §3.5.1）。前回は表示制限でないときだけ、次の受験は表示制限のときも入れ、送信日時は見てよいとき
 * だけ。links は buildLongitudinalLinks で、forPrint（印刷の loadPrintAiArea）なら再受験リンクを null にする（11-7 §2.16）。
 * - 表示制限（access が hidden。11-6 §2.6.5）: 状態を生成前の形（not_generated・開始日時と理由が null）で返し、最新の分析を読まない
 *   （オーナーでない管理者に、既存スタッフの受験との比較の作成中・完成と時刻を伝えない。K-29）。enabled と next はそのまま。
 * - オーナーでない管理者が見る、比べた前回が無効になった受験（isPreviousLostForViewer）も、状態を同じ生成前の形で返す（access は
 *   visible のまま、前回・次の受験・受験回もそのまま。画面は前回なし。11-6 1.4 版 §2.6.5）。オーナーには保存値のまま。
 * - 最新の分析を読むのは、前回があり、状態が completed のときだけ。読めなければ failed・internal_error・latest null（作り直せる）。
 * - ほかの前回が無いとき（つながりが無い。オーナーには前回が削除された・受検者が無いときも）は分析を読まず latest は null、状態は
 *   保存値のまま（11-7 の画面の判定に使う）
 */
async function buildLongitudinalDto(
  source: AiAreaSource,
  options: { readonly now: Date; readonly requestId: string | null; readonly forPrint: boolean },
): Promise<LongitudinalAiDto> {
  const pair = await loadLongitudinalPair(source.viewer, source.result, {
    requestId: options.requestId,
  });
  const links = await buildLongitudinalLinks({
    viewer: source.viewer,
    result: source.result,
    pair,
    forPrint: options.forPrint,
    now: options.now,
  });
  const exams = {
    access: pair.access,
    current: toLongitudinalExamDto(source.result, source.respondent),
    previous:
      pair.access === "visible" && pair.previous !== null
        ? toLongitudinalExamDto(pair.previous.result, pair.previous.respondent)
        : null,
    next:
      pair.next === null
        ? null
        : {
            visible: pair.next.visible,
            submittedAt: pair.next.visible ? pair.next.result.submittedAt.toISOString() : null,
          },
    links,
  };
  const state = stateOf(source.result, "longitudinal");
  if (pair.access === "hidden" || isPreviousLostForViewer(source, pair)) {
    return {
      ...state,
      status: "not_generated",
      startedAt: null,
      error: null,
      ...exams,
      latest: null,
    };
  }
  if (state.status !== "completed" || pair.previous === null) {
    return { ...state, ...exams, latest: null };
  }
  const latest = await readLongitudinalLatest(
    source,
    aiKindState(source.result, "longitudinal").latestId,
  );
  return latest === null
    ? { ...state, status: "failed", error: "internal_error", ...exams, latest: null }
    : { ...state, ...exams, latest };
}

/**
 * 経年比較の生成の入力に使う、今回の育成・定着の一手（11-6 §2.6.8・§3.5 の 9）。aiAnalysisId は今回の
 * results.latestTrainingAiAnalysisId（育成・定着の状態は見ない）。null なら読まず、ログも出さない。読めない（文書が無い・文書 ID の形で
 * ない・必須の項目が無い・参照が合わない・スキーマに合わない）ときは一手なし（null）にして、ログ ai.output_unreadable（kind は
 * training）を出す。そのほかの例外（Firestore の失敗など）は投げ直す（生成は failed・internal_error になる）
 */
export async function readTrainingAction(
  source: AiAreaSource,
  aiAnalysisId: string | null,
): Promise<TrainingAction | null> {
  if (aiAnalysisId === null) return null;
  const latest = await readLatest(source, "training", aiAnalysisId);
  return latest === null ? null : extractTrainingAction(latest.output);
}

/** 種類ごとの DTO（11-6 §3.6） */
export type AiKindDtoOf<K extends AiAnalysisKind> = K extends "recruitment"
  ? RecruitmentAiDto
  : K extends "training"
    ? TrainingAiDto
    : LongitudinalAiDto;

/**
 * 組み立ての基準時刻とログ用の requestId（11-7 §3.5.1・§3.5.4。now の既定は呼んだ時刻）と、印刷か（forPrint。既定は偽）。
 * forPrint が真なら経年比較の links の再受験リンクを null にする（印刷の loadPrintAiArea。11-6 §3.7.8、11-7 §2.16・§3.5.1）
 */
export interface AiAreaBuildOptions {
  readonly now?: Date;
  readonly requestId?: string | null;
  readonly forPrint?: boolean;
}

/**
 * 1 つの種類の DTO（種類ごとの API の応答と、印刷の表示中のタブ。11-6 §3.4・§3.5・§3.7.8）。visibleTabs に無い種類は null。採用向け・
 * 育成・定着はその種類の最新の分析を読み、経年比較だけが前回・次の受験・受験回を読む（ほかの種類の応答と印刷では読まない）。経年比較の
 * links は options.forPrint（既定は偽）の形で作る
 */
export async function buildAiKind<K extends AiAnalysisKind>(
  source: AiAreaSource,
  kind: K,
  options: AiAreaBuildOptions = {},
): Promise<AiKindDtoOf<K> | null> {
  if (!visibleTabsOf(source.result, source.respondent).includes(kind)) return null;
  let dto: RecruitmentAiDto | TrainingAiDto | LongitudinalAiDto;
  switch (kind as AiAnalysisKind) {
    case "recruitment":
      dto = await kindWithLatest(source, "recruitment", true);
      break;
    case "training":
      dto = await trainingWithContext(source, true);
      break;
    case "longitudinal":
      dto = await buildLongitudinalDto(source, {
        now: options.now ?? new Date(),
        requestId: options.requestId ?? null,
        forPrint: options.forPrint ?? false,
      });
      break;
  }
  return dto as AiKindDtoOf<K>;
}

/**
 * AI 解説の領域（結果詳細。11-6 §3.6・§3.7.7）。visibleTabs に無い採用向け・育成・定着は null。onlyKind は、採用向け・育成・定着の
 * どの分析を読むかだけを決める（ほかの種類は状態だけ）。経年比較は、どの受験でも前回・次の受験・受験回を読んで画面の形（forPrint は
 * いつも偽）で作る（印刷は buildAiKind を forPrint で呼ぶ）
 */
export async function buildAiArea(
  source: AiAreaSource,
  options: Omit<AiAreaBuildOptions, "forPrint"> & { readonly onlyKind?: AiAnalysisKind } = {},
): Promise<AiAreaDto> {
  const visibleTabs = visibleTabsOf(source.result, source.respondent);
  const readsLatest = (kind: AiAnalysisKind) =>
    options.onlyKind === undefined || options.onlyKind === kind;

  let recruitment: RecruitmentAiDto | null = null;
  if (visibleTabs.includes("recruitment")) {
    recruitment = await kindWithLatest(source, "recruitment", readsLatest("recruitment"));
  }
  let training: TrainingAiDto | null = null;
  if (visibleTabs.includes("training")) {
    training = await trainingWithContext(source, readsLatest("training"));
  }
  const longitudinal = await buildLongitudinalDto(source, {
    now: options.now ?? new Date(),
    requestId: options.requestId ?? null,
    forPrint: false,
  });
  return { visibleTabs, recruitment, training, longitudinal };
}
