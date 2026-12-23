// 類似分析の比べる相手の選び方（11-5 §2.3.2 の手順 2〜8・§3.8。10 K-34・K-29・K-45）。純関数で、Firestore・Next.js に触れない。
// 閲覧範囲の受験を読む手順 1 は listResultsForSimilarity()、受検者を読んで 10 人にする手順 9 は lib/services/similarity.ts が行う
import { buildPersonRows, findPersonRow } from "./person-chain";
import type { SimilaritySourceRow } from "@/lib/db/mappers/result";
import { isAllZeroTraits, traitDistance } from "@/lib/scoring/similarity";
import type { TraitScores } from "@/lib/scoring/types";

export type { SimilaritySourceRow };

/** 応答に入れる相手の上限（画面で出せるのは最大 10 人。ほかの人の値は画面に渡さない。K-31 ④） */
export const SIMILARITY_CANDIDATE_LIMIT = 10;

/**
 * 比べる相手を、本人との距離の小さい順に並べる（11-5 §2.3.2 の手順 2〜8）。rows は閲覧範囲の受験の全件（「集計から除外」した受験も含む）。
 * 2. 同じ人の受験を 1 行にまとめる（buildPersonRows）。閲覧範囲の受験だけでまとめるので、オーナー以外では既存スタッフの受験で
 *    つながりが切れる。切れた先の求職者の受験は、本人の別の回でも別の人として入る（設計書の定め。11-5 §0.4・§2.3.2）。
 * 3. 本人の受験を含む行を除く（本人の別の回を相手に出さない。行が見つからなければ何も除かない）。本人の受験の除外・採点の版・
 *    すべて 0 は見ない（本人が「集計から除外」されていても同じ相手になる）。
 * 4. 残りの行の代表の受験（最新の受験）だけを候補にする。
 * 5. 代表が「集計から除外」されている人を除く（K-45）。前回の受験を代わりに出すことはしない（除外を先に除いてからまとめる組織内分類の
 *    selectCountedHeads は使わない）。前回だけが除外されている人は、代表で入る。
 * 6. 代表の採点の版が scoringVersion でない人を除く。
 * 7. 代表の 16 の値がすべて 0 の人を除く（参照元どおり）。
 * 8. 本人の値 subjectTraits との距離の小さい順。同じ距離は、手順 2 の行の並び（代表の送信日時の新しい順、同じなら結果 ID の昇順）が
 *    そのまま残る（sort は安定）。
 * 上限（SIMILARITY_CANDIDATE_LIMIT）では切らない（受検者の文書が無い人を飛ばして次の人で埋めるのは呼び出し元）
 */
export function rankSimilarCandidates(input: {
  readonly subjectResultId: string;
  readonly subjectTraits: TraitScores;
  readonly rows: readonly SimilaritySourceRow[];
  readonly scoringVersion: string;
}): ReadonlyArray<{ readonly row: SimilaritySourceRow; readonly distance: number }> {
  // 2.
  const people = buildPersonRows(input.rows);
  // 3.
  const own = findPersonRow(people, input.subjectResultId);
  return (
    people
      .filter((person) => person !== own)
      // 4.
      .map((person) => person.head)
      // 5〜7.
      .filter(
        (head) =>
          !head.isExcluded &&
          head.scoringVersion === input.scoringVersion &&
          !isAllZeroTraits(head.traits),
      )
      // 8.
      .map((row) => ({ row, distance: traitDistance(input.subjectTraits, row.traits) }))
      .sort((a, b) => a.distance - b.distance)
  );
}
