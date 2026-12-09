// AI 解説（02 §3.6、§8.6、11-6 §3.7.9）。種類ごとの results の 4 項目（AI_KIND_FIELDS）を読み書きする。
// 種類の最新の分析の ID を書くのは、その種類の saveAiAnalysis() だけ（I-7 を種類ごとに広げた I-ai-1）。results.trainingContext を
// 書くのも、育成・定着の成功の saveAiAnalysis() だけ（I-ai-2）。経年比較の分析の前回は、生成の開始のトランザクションで確かめた
// results.previousResultId（I-ai-4）。aiAnalyses.output は、Firestore が配列の中に配列を直接持てないので、配列の中の配列を
// { items: [...] } に包んだ保存の形で書き（toStoredAiOutput。経年比較の readings[].follow）、読むときに戻してから種類のスキーマで
// 確かめる（readableAiOutput）
import { FieldValue, Timestamp, type Transaction } from "firebase-admin/firestore";

import { addAuditLogToBatch } from "./audit-logs-repository";
import { canViewExecutives } from "@/lib/auth/claims";
import type { RequestMeta, Viewer } from "@/lib/auth/claims";
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import { parseStoredAiOutput } from "@/lib/ai/schema";
import type { AiGenerateResult, AiOutputByKind } from "@/lib/ai/types";
import { AI_KIND_FIELDS, aiKindState } from "@/lib/db/ai-kind-fields";
import { aiAnalysesRef, COLLECTIONS, db, rawCollection, resultsRef } from "@/lib/db/collections";
import type { AiAnalysis, Result } from "@/lib/db/domain";
import { RepositoryError } from "@/lib/db/errors";
import { fromSnapshot, toAiAnalysis } from "@/lib/db/mappers/documents";
import { toResult } from "@/lib/db/mappers/result";
import { MappingError } from "@/lib/db/mappers/timestamp";
import { aiAnalysisCreateSchema } from "@/lib/db/schemas/ai-analysis";
import { validateForWrite } from "@/lib/db/schemas/validate";
import { docIdSchema } from "@/lib/db/schemas/values";
import type { TrainingContext } from "@/lib/masters/training-context";

function isVisible(result: Result | null, viewer: Viewer): result is Result {
  return (
    result !== null &&
    result.organizationId === viewer.organizationId &&
    result.deletedAt === null &&
    (result.respondentKind === "applicant" || canViewExecutives(viewer.role))
  );
}

/** 保存の形で、配列の中の配列を包む map のキー（toStoredAiOutput・fromStoredAiOutput） */
export const STORED_NESTED_ARRAY_KEY = "items";

function isPlainObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function wrapNestedArrays(value: unknown, inArray: boolean): unknown {
  if (Array.isArray(value)) {
    const items = value.map((item) => wrapNestedArrays(item, true));
    return inArray ? { [STORED_NESTED_ARRAY_KEY]: items } : items;
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, wrapNestedArrays(item, false)]),
    );
  }
  return value;
}

function unwrapNestedArrays(value: unknown, inArray: boolean): unknown {
  if (Array.isArray(value)) return value.map((item) => unwrapNestedArrays(item, true));
  if (isPlainObject(value)) {
    const items = value[STORED_NESTED_ARRAY_KEY];
    if (inArray && Object.keys(value).length === 1 && Array.isArray(items)) {
      return items.map((item: unknown) => unwrapNestedArrays(item, true));
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, unwrapNestedArrays(item, false)]),
    );
  }
  return value;
}

/**
 * 出力（aiAnalyses.output）の保存の形。Firestore は配列の中に配列を直接持てない（書くと INVALID_ARGUMENT）ので、配列の中の配列を
 * { items: [...] } の map に包む（経年比較の readings[].follow の組。11-6 §2.8.3）。採用向け・育成・定着の出力には配列の中の配列が
 * 無いので、形は変わらない
 */
export function toStoredAiOutput(output: object): Record<string, unknown> {
  return wrapNestedArrays(output, false) as Record<string, unknown>;
}

/**
 * 保存の形を出力の形に戻す（toStoredAiOutput の逆。配列の中の、items だけを持ち値が配列の map を、その配列に戻す）。戻した値は
 * 種類のスキーマで確かめる（readableAiOutput）
 */
export function fromStoredAiOutput(stored: unknown): unknown {
  return unwrapNestedArrays(stored, false);
}

/**
 * 経年比較の分析の、経年比較に必須の 2 項目（11-6 §3.2）。前回の結果（文書 ID の形）と、育成・定着の一手を入れたか（真偽）。作成の
 * 検証（aiAnalysisCreateSchema）は確かめるが、読み取り（toAiAnalysis）は型を確かめないので、読む側で確かめる。合わなければ null
 */
export function longitudinalAnalysisFields(
  analysis: AiAnalysis,
): { readonly previousResultId: string; readonly usedTrainingAction: boolean } | null {
  const { previousResultId, usedTrainingAction } = analysis;
  if (
    typeof previousResultId !== "string" ||
    !docIdSchema.safeParse(previousResultId).success ||
    typeof usedTrainingAction !== "boolean"
  ) {
    return null;
  }
  return { previousResultId, usedTrainingAction };
}

/**
 * 種類の最新の分析の、確かめた出力（11-6 §3.5 の 5・8、§2.3.4・§3.7.7）。同じ結果・組織・種類の文書で、経年比較なら経年比較に必須の
 * 2 項目（longitudinalAnalysisFields）があり、出力（保存の形を fromStoredAiOutput で戻したもの）が今の種類のスキーマに合うときだけ
 * 出力を返す。文書が無い（必須の項目が無い文書を含む）・参照が合わない・項目が無い・スキーマに合わないときは null（読めないものとして
 * 作り直せる）。生成の開始のトランザクションと、サービスの読み取り（lib/services/ai-area.ts）が同じこの判定を使う
 */
export function readableAiOutput<K extends AiAnalysisKind>(
  analysis: AiAnalysis | null,
  result: Result,
  kind: K,
): AiOutputByKind[K] | null {
  if (
    analysis === null ||
    analysis.resultId !== result.id ||
    analysis.organizationId !== result.organizationId ||
    analysis.analysisKind !== kind
  ) {
    return null;
  }
  if (kind === "longitudinal" && longitudinalAnalysisFields(analysis) === null) return null;
  return parseStoredAiOutput(kind, fromStoredAiOutput(analysis.output));
}

/**
 * トランザクションの中で最新の分析を読む。文書 ID の形でない・必須の項目が無い（MappingError）ときは null（読めないものとして
 * 作り直す。サービスの結果詳細の読み取り（lib/services/ai-area.ts）と同じ判定）
 */
async function readAnalysisInTransaction(
  tx: Transaction,
  aiAnalysisId: string,
): Promise<AiAnalysis | null> {
  if (!docIdSchema.safeParse(aiAnalysisId).success) return null;
  const snapshot = await tx.get(aiAnalysesRef().doc(aiAnalysisId));
  try {
    return fromSnapshot(snapshot, toAiAnalysis);
  } catch (error) {
    if (error instanceof MappingError) return null;
    throw error;
  }
}

/**
 * 生成開始（トランザクション。11-6 §3.5 の 8）。次の順に確かめる。
 * 1. 結果を読み直し、閲覧範囲になければ RESULT_NOT_FOUND。
 * 2. expectedPreviousResultId があり（経年比較。省けば確かめない）、results.previousResultId と違えば LONGITUDINAL_PAIR_CHANGED（何も
 *    書かない。ほかの要求が別の前回で生成を終えていても、違う組み合わせのレポートを保存済みとして返さない。I-ai-4）。
 * 3. 種類の状態が completed で、最新の分析が読める（readableAiOutput）なら何もしない（alreadyCompleted）。読めない completed（最新の
 *    分析の ID が無い・文書 ID の形でない・文書が無い・必須の項目が無い・参照が合わない・スキーマに合わない）は作り直しとして開始する
 *    （最新の分析の ID は前の値のまま）。
 * 4. generating で開始から staleAfterMs 未満なら AI_ALREADY_GENERATING、それ以上なら滞留とみなして再開始する。not_generated / failed は
 *    開始する。
 * 5. 書くのはその種類の状態・開始日時・理由だけ（ほかの種類の項目は変えない）。
 * 表示制限（11-6 §2.6.5）は確かめ直さない（手順 8 の確かめに無い）
 */
export async function markAiGenerationStarted(input: {
  readonly resultId: string;
  readonly viewer: Viewer;
  readonly kind: AiAnalysisKind;
  readonly staleAfterMs: number;
  /** 経年比較の生成で確かめた前回の結果の ID（11-6 §3.7.9。省けば前回の一致を確かめない） */
  readonly expectedPreviousResultId?: string;
}): Promise<{ readonly alreadyCompleted: boolean; readonly latestAiAnalysisId: string | null }> {
  if (!docIdSchema.safeParse(input.resultId).success) {
    throw new RepositoryError("RESULT_NOT_FOUND", "診断結果が見つかりません");
  }
  const fields = AI_KIND_FIELDS[input.kind];
  return db().runTransaction(async (tx) => {
    // 1.
    const r = fromSnapshot(await tx.get(resultsRef().doc(input.resultId)), toResult);
    if (!isVisible(r, input.viewer))
      throw new RepositoryError("RESULT_NOT_FOUND", "診断結果が見つかりません");
    // 2.
    if (
      input.expectedPreviousResultId !== undefined &&
      r.previousResultId !== input.expectedPreviousResultId
    ) {
      throw new RepositoryError("LONGITUDINAL_PAIR_CHANGED", "比較する受験が変わりました");
    }
    // 3.
    const state = aiKindState(r, input.kind);
    if (state.status === "completed" && state.latestId !== null) {
      const latest = await readAnalysisInTransaction(tx, state.latestId);
      if (readableAiOutput(latest, r, input.kind) !== null) {
        return { alreadyCompleted: true, latestAiAnalysisId: state.latestId };
      }
    }
    // 4.
    const now = Timestamp.now();
    if (
      state.status === "generating" &&
      state.startedAt !== null &&
      now.toMillis() - state.startedAt.getTime() < input.staleAfterMs
    ) {
      throw new RepositoryError("AI_ALREADY_GENERATING", "AI 解説を生成中です");
    }
    // 5.
    tx.update(rawCollection(COLLECTIONS.results).doc(r.id), {
      [fields.status]: "generating",
      [fields.startedAt]: now,
      [fields.error]: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { alreadyCompleted: false, latestAiAnalysisId: state.latestId };
  });
}

/** AI の生成回数の count() 集計（Q14）。日次上限は無くなった（K-25）。scripts/verify-firebase.ts とインデックスの結合テストが使う */
export async function countAiAnalysesSince(input: {
  readonly organizationId: string;
  readonly since: Date;
}): Promise<number> {
  const snapshot = await rawCollection(COLLECTIONS.aiAnalyses)
    .where("organizationId", "==", input.organizationId)
    .where("createdAt", ">=", Timestamp.fromDate(input.since))
    .count()
    .get();
  return snapshot.data().count;
}

export interface SaveAiAnalysisInput {
  readonly resultId: string;
  readonly viewer: Viewer;
  /** 保存する種類（generated.analysisKind と同じでなければ例外） */
  readonly kind: AiAnalysisKind;
  readonly generated: AiGenerateResult;
  /** AiProvider.name（aiAnalyses.provider。AiGenerateResult には含まれないため呼び出し元が渡す。07 §5.1） */
  readonly provider: string;
  readonly reliability: number;
  /**
   * 生成に使った 8 項目（11-6 §3.2。既定は null）。育成・定着は入力の 8 項目（必須）、経年比較は今回の results.trainingContext の写し
   * （無ければ null）、採用向けは null
   */
  readonly trainingContext?: TrainingContext | null;
  /** 経年比較の生成に使った前回の結果の ID（経年比較では必須。ほかの種類は null。既定は null。11-6 §3.2、I-ai-4） */
  readonly previousResultId?: string | null;
  /** 経年比較の入力に育成・定着の一手を入れたか（経年比較では必須。ほかの種類は null。既定は null。11-6 §3.2・§2.6.8） */
  readonly usedTrainingAction?: boolean | null;
  readonly meta: RequestMeta;
}

/**
 * 成功時の保存。aiAnalyses（analysisKind はその種類）を作成し、同一バッチで results のその種類の項目を completed・理由 null・
 * 最新の分析の ID に更新し、auditLogs（result.ai_generate。details に kind。8 項目は入れない）を追記する。organizationId /
 * respondentId は results 文書の値を写す（I-7、I-ai-1）。育成・定着は 8 項目を aiAnalyses.trainingContext と、同じバッチで
 * results.trainingContext に書く（I-ai-2。種類ごとの組み合わせは aiAnalysisCreateSchema が確かめる。11-6 §3.2）。経年比較は、前回の
 * 結果の ID・一手の有無・今回の 8 項目の写しを aiAnalyses に書く（results.trainingContext は書かない。監査ログの details に前回の ID を
 * 入れない。11-6 §2.16）
 */
export async function saveAiAnalysis(
  input: SaveAiAnalysisInput,
): Promise<{ readonly aiAnalysisId: string }> {
  if (input.generated.analysisKind !== input.kind) {
    throw new RepositoryError("VALIDATION_ERROR", "生成結果の種類が保存する種類と一致しません", {
      paths: ["analysisKind"],
    });
  }
  const r = fromSnapshot(await resultsRef().doc(input.resultId).get(), toResult);
  if (!isVisible(r, input.viewer))
    throw new RepositoryError("RESULT_NOT_FOUND", "診断結果が見つかりません");
  const fields = AI_KIND_FIELDS[input.kind];
  const ref = rawCollection(COLLECTIONS.aiAnalyses).doc();
  const data = validateForWrite(
    aiAnalysisCreateSchema,
    {
      organizationId: r.organizationId,
      resultId: r.id,
      respondentId: r.respondentId,
      analysisKind: input.kind,
      provider: input.provider,
      model: input.generated.model,
      promptVersion: input.generated.promptVersion,
      // 保存の形（配列の中の配列を包む。Firestore の制約）
      output: toStoredAiOutput(input.generated.output),
      rawText: input.generated.rawText,
      usage: input.generated.usage,
      stopReason: input.generated.stopReason,
      requestId: input.generated.requestId,
      status: "completed",
      reliability: input.reliability,
      generatedBy: input.viewer.uid,
      // 種類ごとの組み合わせ（11-6 §3.2）。採用向けは 3 項目とも null、育成・定着は 8 項目があり残りは null、経年比較は前回の結果の
      // ID と一手の有無があり 8 項目は写しか null
      trainingContext: input.trainingContext ?? null,
      previousResultId: input.previousResultId ?? null,
      usedTrainingAction: input.usedTrainingAction ?? null,
    },
    "aiAnalyses",
  );
  const stamp = FieldValue.serverTimestamp();
  const batch = db().batch();
  batch.create(ref, { ...data, createdAt: stamp, updatedAt: stamp });
  batch.update(rawCollection(COLLECTIONS.results).doc(r.id), {
    [fields.status]: "completed",
    [fields.error]: null,
    [fields.latestId]: ref.id,
    // I-ai-2: latestTrainingAiAnalysisId が指す分析の 8 項目と同じ値（検証した値）
    ...(input.kind === "training" ? { trainingContext: data.trainingContext } : {}),
    updatedAt: stamp,
  });
  addAuditLogToBatch(batch, {
    organizationId: r.organizationId,
    actorKind: "admin",
    actorUid: input.viewer.uid,
    actorRole: input.viewer.role,
    action: "result.ai_generate",
    targetCollection: COLLECTIONS.results,
    targetId: r.id,
    details: {
      status: "completed",
      kind: input.kind,
      aiAnalysisId: ref.id,
      inputTokens: input.generated.usage?.inputTokens ?? null,
      outputTokens: input.generated.usage?.outputTokens ?? null,
    },
    ipAddress: input.meta.ipAddress,
    userAgent: input.meta.userAgent,
  });
  await batch.commit();
  return { aiAnalysisId: ref.id };
}

/**
 * 失敗時。results のその種類の項目を failed・理由 = reason に更新し、auditLogs（result.ai_generate。details に kind）を
 * 追記する
 */
export async function markAiGenerationFailed(input: {
  readonly resultId: string;
  readonly viewer: Viewer;
  readonly kind: AiAnalysisKind;
  readonly reason: string;
  readonly meta: RequestMeta;
}): Promise<void> {
  if (!/^[a-z_]{1,50}$/.test(input.reason)) {
    throw new RepositoryError("VALIDATION_ERROR", "失敗理由の形式が不正です");
  }
  const r = fromSnapshot(await resultsRef().doc(input.resultId).get(), toResult);
  if (!isVisible(r, input.viewer))
    throw new RepositoryError("RESULT_NOT_FOUND", "診断結果が見つかりません");
  const fields = AI_KIND_FIELDS[input.kind];
  const batch = db().batch();
  batch.update(rawCollection(COLLECTIONS.results).doc(r.id), {
    [fields.status]: "failed",
    [fields.error]: input.reason,
    updatedAt: FieldValue.serverTimestamp(),
  });
  addAuditLogToBatch(batch, {
    organizationId: r.organizationId,
    actorKind: "admin",
    actorUid: input.viewer.uid,
    actorRole: input.viewer.role,
    action: "result.ai_generate",
    targetCollection: COLLECTIONS.results,
    targetId: r.id,
    details: { status: "failed", kind: input.kind, reason: input.reason },
    ipAddress: input.meta.ipAddress,
    userAgent: input.meta.userAgent,
  });
  await batch.commit();
}

/**
 * results の可視性を継承する（呼び出し元が getResult() 済み）。resultId・organizationId・analysisKind（種類）の一致を検証する
 * （違えば AI_ANALYSIS_MISMATCH。11-6 §3.7.9）
 */
export async function getAiAnalysis(input: {
  readonly aiAnalysisId: string;
  readonly resultId: string;
  readonly organizationId: string;
  readonly kind: AiAnalysisKind;
}): Promise<AiAnalysis | null> {
  if (!docIdSchema.safeParse(input.aiAnalysisId).success) return null;
  const a = fromSnapshot(await aiAnalysesRef().doc(input.aiAnalysisId).get(), toAiAnalysis);
  if (!a) return null;
  if (
    a.resultId !== input.resultId ||
    a.organizationId !== input.organizationId ||
    a.analysisKind !== input.kind
  ) {
    throw new RepositoryError("AI_ANALYSIS_MISMATCH", "AI 解説の参照が不整合です");
  }
  return a;
}
