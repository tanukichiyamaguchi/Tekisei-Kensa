// 類似分析（11-5 §2.3.2・§3.3。10 K-34・K-29・K-45）。閲覧範囲の受験から本人に近い相手を選び、上から 10 人の氏名・16 の値・距離だけを
// 返す。保存せず呼び出しごとに計算する。相手の選び方は similarity-candidates.ts の rankSimilarCandidates()（純関数）。監査ログの
// details とログに、氏名・16 の値・相手の結果 ID を書かない（11-5 §3.7）
import { writeAuditLog } from "./audit";
import type { SimilarityDto } from "./dto/result";
import { loadVisibleResult, resultNotFound } from "./result-detail";
import { rankSimilarCandidates, SIMILARITY_CANDIDATE_LIMIT } from "./similarity-candidates";
import type { AdminContext } from "@/lib/auth/admin-context";
import { COLLECTIONS } from "@/lib/db/collections";
import { getRespondent, getRespondentsByIds } from "@/lib/db/repositories/respondents-repository";
import { listResultsForSimilarity } from "@/lib/db/repositories/results-repository";
import { SCORING_VERSION } from "@/lib/scoring/version";
import { logger } from "@/lib/utils/logger";

/**
 * GET …/similarity（11-5 §3.3）。now は応答の computedAt。
 * 1. 本人の受験（閲覧範囲。ID の形が違えば 404 NOT_FOUND、見えなければ 404 RESULT_NOT_FOUND）。
 * 2. 本人の受検者。無ければ 404 RESULT_NOT_FOUND。
 * 3. 閲覧範囲の受験を全件読む（listResultsForSimilarity。オーナー以外は受検者区分が applicant だけ。「集計から除外」した受験も読む）。
 * 4. rankSimilarCandidates で、本人のつながりと「集計から除外」した人などを除き、距離の小さい順に並べる（本人の除外は見ない。K-45）。
 * 5. 上から、足りない人数の分ずつ受検者を読み（ふつうは 10 人分の getAll 1 回）、10 人になるか相手が尽きるまで続ける。受検者が無い・
 *    組織が違う・論理削除済みの人と、受検者の側が既存スタッフの人（オーナー以外のとき）は飛ばして次の人で埋め、飛ばした 1 人につき
 *    warn similarity.respondent_missing を 1 件出す（requestId と本人の resultId だけ。相手の ID は出さない）。
 * 6. 監査ログ result.similarity（details は、手順 4 で残った人数 candidateCount と、応答の人数 returnedCount だけ。どちらも閲覧範囲の
 *    中の人数。0 人のときも書く）。
 * 7. 応答。ほかの人の情報は 10 人の分の 4 項目だけ（K-31 ④）
 */
export async function getSimilarity(
  ctx: AdminContext,
  resultId: string,
  now: Date = new Date(),
): Promise<SimilarityDto> {
  // 1.
  const result = await loadVisibleResult(ctx, resultId);
  // 2.
  const respondent = await getRespondent({ respondentId: result.respondentId, viewer: ctx });
  if (!respondent) throw resultNotFound();
  // 3.
  const rows = await listResultsForSimilarity({ viewer: ctx });
  // 4.
  const ranked = rankSimilarCandidates({
    subjectResultId: result.id,
    subjectTraits: result.traits,
    rows,
    scoringVersion: SCORING_VERSION,
  });
  // 5.
  const candidates: SimilarityDto["candidates"][number][] = [];
  let read = 0; // ranked の上から何人の受検者を読んだか
  while (candidates.length < SIMILARITY_CANDIDATE_LIMIT && read < ranked.length) {
    const batch = ranked.slice(read, read + SIMILARITY_CANDIDATE_LIMIT - candidates.length);
    read += batch.length;
    const respondents = await getRespondentsByIds({
      organizationId: ctx.organizationId,
      respondentIds: batch.map(({ row }) => row.respondentId),
    });
    for (const { row, distance } of batch) {
      const other = respondents.get(row.respondentId);
      // 受検者の側の区分も確かめる（04 §5 冒頭の 3。手順 3 の後に既存スタッフに変わった人の氏名を、オーナー以外に返さない。K-29）
      const isVisible =
        other !== undefined &&
        other.deletedAt === null &&
        (other.kind === "applicant" || ctx.canViewExecutives);
      if (!isVisible) {
        // results と respondents の整合性の異常（論理削除も区分も同一バッチで書くため、通常は起きない）
        logger.warn("similarity.respondent_missing", {
          requestId: ctx.request.requestId,
          resultId: result.id,
        });
        continue;
      }
      // 行をそのまま広げない（受検者 ID・受験日・除外の値などを応答に入れない）
      candidates.push({
        resultId: row.resultId,
        name: other.name,
        traits: row.traits,
        distance,
      });
    }
  }
  // 6. 閲覧の監査ログ（失敗しても応答は変えない。D04-11）
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorKind: "admin",
    actorUid: ctx.uid,
    actorRole: ctx.role,
    action: "result.similarity",
    targetCollection: COLLECTIONS.results,
    targetId: result.id,
    details: { candidateCount: ranked.length, returnedCount: candidates.length },
    request: ctx.request,
  });
  // 7.
  return {
    resultId: result.id,
    subject: { name: respondent.name, traits: result.traits },
    candidates,
    computedAt: now.toISOString(),
  };
}
