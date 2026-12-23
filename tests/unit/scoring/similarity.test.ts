// M7-compare-03 類似分析の距離と類似度（11-5 §2.3.3・§3.8・§5.1）と、値がすべて 0 の受験の判定（§2.3.2 の手順 7）
import { describe, expect, it } from "vitest";

import {
  isAllZeroTraits,
  SIMILARITY_REFERENCE_DISTANCE,
  similarityPercent,
  traitDistance,
} from "@/lib/scoring/similarity";
import { TRAIT_KEYS, type TraitKey, type TraitScores } from "@/lib/scoring/types";

/** 16 の特性がすべて value の値 */
const flat = (value: number): TraitScores =>
  Object.fromEntries(TRAIT_KEYS.map((k) => [k, value])) as TraitScores;

/** 16 の特性のうち key だけを value にした値（ほかは base のまま） */
const withTrait = (base: TraitScores, key: TraitKey, value: number): TraitScores => ({
  ...base,
  [key]: value,
});

// 11-5 §3.3 の応答の例の 2 人（架空の人。参照元の検算と同じ組）
const SUBJECT: TraitScores = {
  cooperativeness: 11.5,
  adaptability: 16.5,
  deliberateness: 9.5,
  humility: 9,
  reflectiveness: 11.5,
  rule_compliance: 9.5,
  persistence: 13,
  emotionality: 23.5,
  sensitivity: 15.5,
  self_esteem: 17.5,
  innovativeness: 17.5,
  activeness: 10,
  positiveness: 15,
  leadership: 17.5,
  creativity: 21.5,
  communication: 17.5,
};
const OTHER: TraitScores = {
  cooperativeness: 6.5,
  adaptability: 18.5,
  deliberateness: 4.5,
  humility: 6,
  reflectiveness: 8.5,
  rule_compliance: 11.5,
  persistence: 13,
  emotionality: 19,
  sensitivity: 17.5,
  self_esteem: 22,
  innovativeness: 21,
  activeness: 9,
  positiveness: 19,
  leadership: 17.5,
  creativity: 21.5,
  communication: 17,
};

describe("M7-compare-03 traitDistance・similarityPercent（11-5 §2.3.3）", () => {
  it("参照元の検算: 差 5, 2, 5, 3, 3, 2, 0, 4.5, 2, 4.5, 3.5, 1, 4, 0, 0, 0.5 の 2 人は、距離 √150（丸めない）で類似度 86", () => {
    expect(TRAIT_KEYS.map((k) => Math.abs(SUBJECT[k] - OTHER[k]))).toEqual([
      5, 2, 5, 3, 3, 2, 0, 4.5, 2, 4.5, 3.5, 1, 4, 0, 0, 0.5,
    ]);
    const distance = traitDistance(SUBJECT, OTHER);
    expect(distance).toBe(Math.sqrt(150));
    expect(distance).toBe(12.24744871391589); // 11-5 §3.3 の応答の例の distance
    expect(traitDistance(OTHER, SUBJECT)).toBe(distance);
    expect(similarityPercent(distance)).toBe(86);
  });

  it("16 の特性のどれか 1 つだけが 3 違えば、どの特性でも距離 3。すべてが 22 違えば基準の 88（√16 × 22）、同じ値なら 0。差の 2 乗の和が同じなら、差の散らばり方によらず同じ距離", () => {
    for (const key of TRAIT_KEYS) {
      expect(traitDistance(flat(10), withTrait(flat(10), key, 13)), key).toBe(3);
      expect(traitDistance(flat(10), withTrait(flat(10), key, 7)), key).toBe(3);
    }
    expect(SIMILARITY_REFERENCE_DISTANCE).toBe(88);
    expect(traitDistance(flat(0), flat(22))).toBe(SIMILARITY_REFERENCE_DISTANCE);
    expect(traitDistance(flat(15.5), flat(15.5))).toBe(0);
    // 1² + 4.5² = 3² + 3.5² = 21.25（端数の誤差があると、同じ距離の人の順が入れ替わる）
    for (const [first, second] of [
      [1, 4.5],
      [3, 3.5],
    ] as const) {
      const other = withTrait(
        withTrait(flat(10), "cooperativeness", 10 + first),
        "adaptability",
        10 + second,
      );
      expect(traitDistance(flat(10), other), `${first}・${second}`).toBe(Math.sqrt(21.25));
    }
  });

  it("距離 0 → 100、88 → 0。88 より遠くても 0 で、負の数にも −0 にもならない（値の幅いっぱいの距離 120 まで）", () => {
    expect(similarityPercent(0)).toBe(100);
    expect(similarityPercent(88)).toBe(0);
    // toBe は 0 と −0 を分ける（88.2 は四捨五入が −0 になる）
    for (const distance of [88.2, 100, traitDistance(flat(0), flat(30))]) {
      expect(similarityPercent(distance), String(distance)).toBe(0);
    }
  });

  it("四捨五入（.5 は切り上げ）: 79.5 になる距離 18.04 → 80、少し遠い 18.05 → 79。87.5 になる距離 11 → 88", () => {
    expect((1 - 18.04 / 88) * 100).toBe(79.5);
    expect(similarityPercent(18.04)).toBe(80);
    expect(similarityPercent(18.05)).toBe(79);
    expect((1 - 11 / 88) * 100).toBe(87.5);
    expect(similarityPercent(11)).toBe(88);
  });
});

describe("isAllZeroTraits（11-5 §2.3.2 の手順 7）", () => {
  it("16 の値がすべて 0 のときだけ真。どの特性でも 1 つだけ 0.5 なら偽", () => {
    expect(isAllZeroTraits(flat(0))).toBe(true);
    for (const key of TRAIT_KEYS) {
      expect(isAllZeroTraits(withTrait(flat(0), key, 0.5)), key).toBe(false);
    }
    expect(isAllZeroTraits(flat(15))).toBe(false);
  });
});
