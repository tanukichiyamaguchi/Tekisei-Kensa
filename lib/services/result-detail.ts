// 結果詳細（04 §5.4）。読み取りは、結果 1・受検者 1・採用向けと育成・定着の最新の分析 最大 2・経年比較の前回の結果と受検者 最大 2・
// 次の受験の検索 1（limit 1）・経年比較の最新の分析 最大 1（表示制限でなく、前回があり、生成済みのとき）と、受験回のたどり（古い側
// 最大 50 回、新しい側 最大 19 回。多くは 0〜2 件。11-6 §3.5、11-7 §3.5.1）。HTTP 1 回。1 年経過の帯（reexamBadge）は経年比較の
// 応答の next で決め、読み取りを増やさない（11-7 §3.5.4）
import { buildAiArea } from "./ai-area";
import { writeAuditLog } from "./audit";
import type { ResultDetailDto } from "./dto/result";
import { ApiError } from "./errors";
import { isReexamBandShown } from "./longitudinal";
import { assertVisibleToAdmin } from "./visibility";
import type { AdminContext } from "@/lib/auth/admin-context";
import { COLLECTIONS } from "@/lib/db/collections";
import type { Result } from "@/lib/db/domain";
import { getRespondent } from "@/lib/db/repositories/respondents-repository";
import { getResult } from "@/lib/db/repositories/results-repository";
import { toScoreResult } from "@/lib/db/mappers/result";
import { docIdSchema } from "@/lib/db/schemas/values";

export function resultNotFound(): ApiError {
  return new ApiError(404, "RESULT_NOT_FOUND", "診断結果が見つかりません");
}

/** 文書 ID の形式確認 → 可視性（組織一致・未削除・幹部の可視性）。見えなければ 404 RESULT_NOT_FOUND */
export async function loadVisibleResult(ctx: AdminContext, resultId: string): Promise<Result> {
  if (!docIdSchema.safeParse(resultId).success) {
    throw new ApiError(404, "NOT_FOUND", "指定されたリソースが見つかりません");
  }
  const result = await getResult({ resultId, viewer: ctx });
  // リポジトリ内の判定に加えた二重防御（04 §5 冒頭の 2・3）
  assertVisibleToAdmin(ctx, result && { ...result, kind: result.respondentKind }, resultNotFound);
  return result as Result;
}

/**
 * 結果詳細の応答。now は基準時刻（経年比較の links.generatedAt と 1 年経過の帯の判定に同じ値を使う。11-7 §3.5.1・§3.5.4）
 */
export async function getResultDetail(
  ctx: AdminContext,
  resultId: string,
  now: Date = new Date(),
): Promise<ResultDetailDto> {
  const result = await loadVisibleResult(ctx, resultId);
  const respondent = await getRespondent({ respondentId: result.respondentId, viewer: ctx });
  if (!respondent) throw resultNotFound();
  const ai = await buildAiArea(
    { viewer: ctx, result, respondent },
    { now, requestId: ctx.request.requestId },
  );
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorKind: "admin",
    actorUid: ctx.uid,
    actorRole: ctx.role,
    action: "result.view",
    targetCollection: COLLECTIONS.results,
    targetId: result.id,
    details: {},
    request: ctx.request,
  });
  return {
    resultId: result.id,
    respondent: {
      respondentId: respondent.id,
      name: respondent.name,
      occupationCode: respondent.occupationCode,
      kind: respondent.kind,
      diagnosisExperience: respondent.diagnosisExperience,
      teamCode: respondent.teamCode,
      isExcluded: respondent.isExcluded,
    },
    submittedAt: result.submittedAt.toISOString(),
    scoringVersion: result.scoringVersion,
    scores: toScoreResult(result),
    ai,
    // 次の受験（見えない受験も含み、表示制限（状態 1）のときも入る）が無く、受験から 1 年が過ぎたとき（11-7 §2.9・§3.5.4）
    reexamBadge: isReexamBandShown(result.submittedAt, ai.longitudinal.next !== null, now),
  };
}
