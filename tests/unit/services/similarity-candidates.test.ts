// M7-compare-07 類似分析の比べる相手の選び方 rankSimilarCandidates（11-5 §2.3.2 の手順 2〜8・§3.8・§5.1。10 K-34・K-29・K-45）。
// 値は 16 の特性を同じ数にそろえるので、距離は √16 × 差 = 差の 4 倍になる
import { describe, expect, it } from "vitest";

import { TRAIT_KEYS, type TraitScores } from "@/lib/scoring/types";
import {
  rankSimilarCandidates,
  SIMILARITY_CANDIDATE_LIMIT,
  type SimilaritySourceRow,
} from "@/lib/services/similarity-candidates";

const VERSION = "1.0.0";

/** 16 の特性がすべて value の値 */
const flat = (value: number): TraitScores =>
  Object.fromEntries(TRAIT_KEYS.map((k) => [k, value])) as TraitScores;

/** 受験 1 件。day は 2026 年 1 月 1 日からの日数（大きいほど新しい） */
const exam = (
  resultId: string,
  value: number,
  day: number,
  options: Partial<SimilaritySourceRow> = {},
): SimilaritySourceRow => ({
  resultId,
  previousResultId: null,
  submittedAt: new Date(Date.UTC(2026, 0, 1 + day)),
  respondentId: `resp${resultId}`,
  scoringVersion: VERSION,
  isExcluded: false,
  traits: flat(value),
  ...options,
});

/** rows のうち subjectResultId を本人として選んだ相手（結果 ID と距離）。本人の値は rows の値 */
function rank(subjectResultId: string, rows: readonly SimilaritySourceRow[]) {
  const subject = rows.find((row) => row.resultId === subjectResultId);
  if (!subject) throw new Error(`${subjectResultId} がありません`);
  return rankSimilarCandidates({
    subjectResultId,
    subjectTraits: subject.traits,
    rows,
    scoringVersion: VERSION,
  }).map(({ row, distance }) => [row.resultId, distance] as const);
}
const ids = (ranked: ReturnType<typeof rank>) => ranked.map(([resultId]) => resultId);

/** 本人（1 回だけの受験）と、ほかの 2 人 */
const S = exam("S", 16, 10);
const A = exam("A", 15, 1);
const B = exam("B", 14, 2);

describe("M7-compare-07 rankSimilarCandidates（11-5 §2.3.2）", () => {
  it("本人のつながり（前回・次の受験）を除く。1 回目・2 回目・3 回目のどれを開いても、自分の別の回は出ず、同じ人が出る。距離は、開いている回の値から求める", () => {
    const rows = [
      exam("P1", 20, 3),
      A,
      exam("P2", 18, 4, { previousResultId: "P1" }),
      B,
      exam("P3", 16, 5, { previousResultId: "P2" }),
    ];
    for (const [opened, toA, toB] of [
      ["P1", 20, 24],
      ["P2", 12, 16],
      ["P3", 4, 8],
    ] as const) {
      expect(rank(opened, rows), opened).toEqual([
        ["A", toA],
        ["B", toB],
      ]);
    }
  });

  it("各人は代表の受験（最新の受験）だけで比べ、前回の受験は出さない。戻り値は渡した行そのもの", () => {
    const q1 = exam("Q1", 16, 3); // 前回の値の方が本人に近い
    const q2 = exam("Q2", 13, 4, { previousResultId: "Q1" });
    const rows = [q1, S, q2, A];
    expect(rank("S", rows)).toEqual([
      ["A", 4],
      ["Q2", 12],
    ]);
    const ranked = rankSimilarCandidates({
      subjectResultId: "S",
      subjectTraits: S.traits,
      rows,
      scoringVersion: VERSION,
    });
    expect(ranked[1]!.row).toBe(q2);
  });

  it("代表の受験が「集計から除外」されている人は出さず、前回の受験を代わりに出すこともしない。前回の受験だけが除外されている人は、代表の受験で入る（K-45）", () => {
    const chain = (excluded: "Q1" | "Q2") => [
      S,
      A,
      exam("Q1", 16, 3, { isExcluded: excluded === "Q1" }),
      exam("Q2", 15.5, 4, { previousResultId: "Q1", isExcluded: excluded === "Q2" }),
    ];
    expect(ids(rank("S", chain("Q2")))).toEqual(["A"]);
    expect(ids(rank("S", chain("Q1")))).toEqual(["Q2", "A"]);
    // 1 回だけの人の除外
    expect(ids(rank("S", [S, A, exam("X", 16, 5, { isExcluded: true })]))).toEqual(["A"]);
  });

  it("本人が「集計から除外」されていても、除外の前と同じ相手になる（つながりの代表だけの除外でも、本人の前回は出ない）", () => {
    const own = (excluded: { readonly p1: boolean; readonly p2: boolean }) => [
      exam("P1", 16, 3, { isExcluded: excluded.p1 }),
      exam("P2", 16, 4, { previousResultId: "P1", isExcluded: excluded.p2 }),
      A,
      B,
    ];
    const before = [
      ["A", 4],
      ["B", 8],
    ];
    for (const excluded of [
      { p1: false, p2: false },
      { p1: true, p2: true },
      { p1: false, p2: true },
      { p1: true, p2: false },
    ]) {
      for (const opened of ["P1", "P2"]) {
        expect(rank(opened, own(excluded)), `${opened} ${JSON.stringify(excluded)}`).toEqual(
          before,
        );
      }
    }
  });

  it("代表の受験の採点の版が違う人と、代表の 16 の値がすべて 0 の人を除く（どちらも前回で代えない）。本人の採点の版と、本人の値がすべて 0 かは見ない", () => {
    expect(
      ids(
        rank("S", [
          S,
          A,
          exam("V1", 16, 3),
          exam("V2", 16, 4, { previousResultId: "V1", scoringVersion: "0.9.9" }),
          exam("Z1", 16, 5),
          exam("Z2", 0, 6, { previousResultId: "Z1" }),
          exam("W", 16, 7, { scoringVersion: "" }),
        ]),
      ),
    ).toEqual(["A"]);
    // 前回だけが前の版・すべて 0 の人は、代表で入る
    expect(
      ids(
        rank("S", [
          S,
          exam("V1", 16, 3, { scoringVersion: "0.9.9" }),
          exam("V2", 15.5, 4, { previousResultId: "V1" }),
          exam("Z1", 0, 5),
          exam("Z2", 15, 6, { previousResultId: "Z1" }),
        ]),
      ),
    ).toEqual(["V2", "Z2"]);
    expect(ids(rank("S", [{ ...S, scoringVersion: "0.9.9" }, A, B]))).toEqual(["A", "B"]);
    expect(rank("Zero", [exam("Zero", 0, 3), A, B])).toEqual([
      ["B", 56],
      ["A", 60],
    ]);
  });

  it("距離の小さい順（丸めない）。同じ距離は代表の受験の送信日時の新しい順、同じ日時なら結果 ID の昇順（文字コードの順）。渡す順によらない。本人と 16 の値が同じ別の人（距離 0）も入る（値で本人とみなさない。11-5 §1.4 の 3）", () => {
    const rows = [
      exam("Far", 10, 9),
      exam("Same", 16, 2),
      exam("TieOld", 15, 1),
      // 同じ距離・同じ日時の 3 つ。文字コードでは "R2" < "RB" < "Ra"（localeCompare では "Ra" が "RB" より前）
      exam("Ra", 17, 5),
      exam("RB", 15, 5),
      exam("R2", 17, 5),
      exam("TieNew", 17, 8),
      exam("Near", 15.5, 0),
      S,
    ];
    const expected = [
      ["Same", 0],
      ["Near", 2],
      ["TieNew", 4],
      ["R2", 4],
      ["RB", 4],
      ["Ra", 4],
      ["TieOld", 4],
      ["Far", 24],
    ];
    expect(rank("S", rows)).toEqual(expected);
    expect(rank("S", [...rows].reverse())).toEqual(expected);
    /** 16 の特性のうち、はじめから順に diffs だけ本人より大きい受験 */
    const apart = (resultId: string, day: number, diffs: readonly number[]) =>
      exam(resultId, 16, day, {
        traits: Object.fromEntries(
          TRAIT_KEYS.map((k, i) => [k, 16 + (diffs[i] ?? 0)]),
        ) as TraitScores,
      });
    // 丸めない: 距離 0.5 と √0.5（どちらも類似度は 99%）。丸めると同じ順位になり、新しい Two が先に出る
    expect(rank("S", [apart("Two", 2, [0.5, 0.5]), apart("One", 1, [0.5]), S])).toEqual([
      ["One", 0.5],
      ["Two", Math.sqrt(0.5)],
    ]);
    // 差の散らばりが違っても、2 乗の和が同じ（1² + 4.5² = 3² + 3.5²）なら同じ距離で、新しい順になる
    expect(rank("S", [apart("Old", 1, [3, 3.5]), apart("New", 2, [1, 4.5]), S])).toEqual([
      ["New", Math.sqrt(21.25)],
      ["Old", Math.sqrt(21.25)],
    ]);
  });

  it("上限の 10 人を超えても切らない（12 人いれば 12 人）。本人の受験が rows に無いときは、何も除かずに続ける。本人だけ・rows が空なら空", () => {
    const others = Array.from({ length: 12 }, (_, i) => exam(`N${10 + i}`, 15 - i * 0.5, i));
    expect(SIMILARITY_CANDIDATE_LIMIT).toBe(10);
    expect(ids(rank("S", [...others, S]))).toEqual(others.map((row) => row.resultId));

    const missing = (rows: readonly SimilaritySourceRow[]) =>
      rankSimilarCandidates({
        subjectResultId: "Gone",
        subjectTraits: flat(16),
        rows,
        scoringVersion: VERSION,
      }).map(({ row }) => row.resultId);
    expect(missing([B, A])).toEqual(["A", "B"]);
    expect(missing([])).toEqual([]);
    expect(rank("S", [S])).toEqual([]);
  });

  it("閲覧範囲でつながりが切れる人（求職者 R1 ← 既存スタッフ R2 ← 求職者 R3）: 責任者以外の閲覧範囲（R1・R3 だけ）では、R3 を開くと R1 が、R1 を開くと R3 が、別の人として入る（設計書の定め。11-5 §0.4・§2.3.2）。3 つとも渡すと、どれを開いても自分の別の回は入らない", () => {
    const r1 = exam("R1", 16, 3);
    const r2 = exam("R2", 16, 4, { previousResultId: "R1" });
    const r3 = exam("R3", 15.5, 5, { previousResultId: "R2" });
    const byAdmin = [r1, A, r3];
    expect(rank("R3", byAdmin)).toEqual([
      ["R1", 2],
      ["A", 2],
    ]);
    expect(rank("R1", byAdmin)).toEqual([
      ["R3", 2],
      ["A", 4],
    ]);
    const byOwner = [r1, r2, A, r3];
    for (const opened of ["R1", "R2", "R3"]) {
      expect(ids(rank(opened, byOwner)), opened).toEqual(["A"]);
    }
  });
});
