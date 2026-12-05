// M7-ai-09〜13（11-6 §5.1）: 経年比較の機械的な計算 lib/presentation/longitudinal-calc.ts（11-6 §2.6.2 の規則 1〜21・§3.7.5）。
// M7-ai-14 のうち入力文のスコアの行（scoreLine。§2.6.3 の 14〜17 の各行）の分と、M7-ai-15（入力文に入れる文字の書き換え
// sanitizeForPrompt。§2.6.3 の san）。M7-ai-20（レポートの表示の関数。§2.6.7: familyName・quoteSay・normalizeEv・splitEvidence と
// その正規表現・pickPanelItems・riskChip・次回の見出しと文 nextCheckView と isOneYearPassed の境目）、M7-ai-21（スコア比較の組み立て
// buildScoreComparison）、M7-list-05 のうち 11-6 の isOneYearPassed（<）の分（isOneYearOrMorePassed（≤）は result-list-view.test.ts、
// addOneYearInTokyo は utils/tokyo-time.test.ts）。
// 項目の並び・名前・閾値、離職リスクの段階の名前と 4 項目、信頼係数の境目、現場のサインのコードは §2.6.2 の表と規則と §3.7.5 の塊を
// 読んで比べる。§2.6.3 の入力文の例（架空の値。読むのは longitudinal-example.ts）の数（比べる値・差・変化あり／なし・変化の大きさ・
// 離職リスクの平均と段階・受験日と期間・信頼係数）とスコアの行が計算と同じになることも確かめる（入力文の組み立て
// buildLongitudinalUserText の M7-ai-14 は tests/unit/ai/longitudinal-v1.test.ts）。
// 日時は Asia/Tokyo（UTC+9）で、実行環境の時間帯に左右されないこと。レポートの表示の関数は、§2.6.7 の規則の文と、§2.6.3 の例の値
// （良い変化・注意したい変化の拾い方、離職リスクのカード、スコア比較の数え方）で確かめる
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  TRAINING_CONTEXT_ITEMS,
  TRAINING_CONTEXT_KEYS,
  type TrainingContext,
  type TrainingContextKey,
} from "@/lib/masters/training-context";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import {
  blankNoteText,
  buildScoreComparison,
  changeSize,
  compareRows,
  diffColor,
  diffOf,
  familyName,
  fieldSigns,
  formatYm,
  formatYmd,
  isOneYearPassed,
  isShaky,
  LONGITUDINAL_DISPLAY_ORDER,
  LONGITUDINAL_GROUP_ORDER,
  LONGITUDINAL_ITEMS,
  LONGITUDINAL_THRESHOLD,
  LOW_TRUST,
  lowTrustText,
  monthsBetween,
  nextCheckView,
  nextYearMonth,
  normalizeEv,
  pickPanelItems,
  quoteSay,
  r1,
  RETENTION_RISK_KEYS,
  RISK_LEVEL_LABELS,
  riskAverage,
  riskChip,
  riskLevel,
  sanitizeForPrompt,
  scoreLine,
  signedText,
  spanText,
  spanWord,
  splitEvidence,
  tally,
  toComparableExam,
  trustText,
  valueText,
  type ComparableExam,
  type CompareRow,
  type LongitudinalGroup,
} from "@/lib/presentation/longitudinal-calc";
import { isOneYearOrMorePassed } from "@/lib/presentation/result-list-view";
import {
  COMPATIBILITY_KEYS,
  RISK_KEYS,
  SOCIAL_STYLE_KEYS,
  TRAIT_KEYS,
  type CompatibilityKey,
  type RiskKey,
  type SocialStyleKey,
  type TraitKey,
} from "@/lib/scoring/types";
import type { LongitudinalExamDto } from "@/lib/services/dto/ai";

import {
  EXAMPLE_LINES,
  EXAMPLE_TEXT,
  EXAMPLE_VALUES_NOTE,
  exampleScoreLines,
  longitudinalExample,
  SECTION_2_6_3,
} from "./longitudinal-example";

const SPEC = readFileSync(
  fileURLToPath(new URL("../../../docs/基本設計/11_参照元の更新/11-6_AI解説.md", import.meta.url)),
  "utf8",
);

/** start の位置から end の手前まで（仕様書の節を切り出す） */
function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`見つからない: ${start}`);
  return text.slice(from, to);
}

const SECTION_2_6_2 = between(SPEC, "#### 2.6.2 ", "#### 2.6.3 ");
const SECTION_2_6_7 = between(SPEC, "#### 2.6.7 ", "#### 2.6.8 ");
const SECTION_3_7_5 = between(SPEC, "#### 3.7.5 ", "#### 3.7.6 ");

/** longitudinal-calc.ts のソース（§2.6.7 の正規表現をそのまま写したことを確かめる） */
const CALC_SOURCE = readFileSync(
  fileURLToPath(new URL("../../../lib/presentation/longitudinal-calc.ts", import.meta.url)),
  "utf8",
);

/** §2.6.2 の規則の表の n 行目（「| n | 計算 | 規則 |」の規則の列） */
function ruleOf(n: number): string {
  const line = SECTION_2_6_2.split("\n").find((l) => l.startsWith(`| ${n} | `));
  if (line === undefined) throw new Error(`§2.6.2 の規則 ${n} が無い`);
  return line.slice("| ".length, -" |".length).split(" | ")[2]!;
}

const MINUS = "\u2212";
const IDEOGRAPHIC_SPACE = "\u3000";

/** Asia/Tokyo（UTC+9）の年月日と時刻の Date */
function tokyo(y: number, m: number, d: number, h = 12, min = 0): Date {
  return new Date(Date.UTC(y, m - 1, d, h - 9, min));
}

/** 東京の年月日に months か月を足した Date（日と時刻はそのまま） */
function plusMonths(at: Date, months: number): Date {
  const t = new Date(at.getTime() + 9 * 60 * 60 * 1000);
  return tokyo(t.getUTCFullYear(), t.getUTCMonth() + 1 + months, t.getUTCDate(), t.getUTCHours());
}

type Scores = LongitudinalExamDto["scores"];

function allOf<K extends string>(keys: readonly K[], value: number): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, value])) as Record<K, number>;
}

/** 保存値（既定は 性格特性 15・ソーシャルスタイル 15・相性 50・リスク 50）。上書きした項目だけを変える */
function scoresOf(overrides: {
  readonly traits?: Partial<Record<TraitKey, number>>;
  readonly risks?: Partial<Record<RiskKey, number>>;
  readonly compatibility?: Partial<Record<CompatibilityKey, number>>;
  readonly socialStyles?: Partial<Record<SocialStyleKey, number>>;
}): Scores {
  return {
    traits: { ...allOf(TRAIT_KEYS, 15), ...overrides.traits },
    risks: { ...allOf(RISK_KEYS, 50), ...overrides.risks },
    compatibility: { ...allOf(COMPATIBILITY_KEYS, 50), ...overrides.compatibility },
    socialStyles: { ...allOf(SOCIAL_STYLE_KEYS, 15), ...overrides.socialStyles },
  };
}

/** 応答の 1 回分の受験（架空の値） */
function examDto(
  overrides: Partial<Omit<LongitudinalExamDto, "scores">> & { readonly scores?: Scores } = {},
): LongitudinalExamDto {
  return {
    resultId: "result-a",
    submittedAt: tokyo(2026, 10, 20).toISOString(),
    reliability: 80,
    occupationLabel: "アイリスト",
    respondentName: "見本 花子",
    scores: scoresOf({}),
    ...overrides,
  };
}

const comparable = (overrides: Parameters<typeof examDto>[0] = {}) =>
  toComparableExam(examDto(overrides));

/** 比べる値を直に作る（値の一部が空の 4 項目など、toComparableExam では作れない形を確かめる） */
function comparableWith(
  values: Partial<Record<LongitudinalGroup, readonly (number | null)[]>>,
  rest: Partial<Omit<ComparableExam, "values">> = {},
): ComparableExam {
  const base = comparable();
  return {
    ...base,
    ...rest,
    values: { ...base.values, ...values },
  };
}

/** 性格特性の行（前回・今回の値の組） */
const row = (prev: number | null, now: number | null): CompareRow => ({ label: "項目", prev, now });

describe("11-6 §2.6.2 の表と §3.7.5 の定数（項目の並び・名前・閾値・段階の名前・4 項目・信頼係数の境目）", () => {
  /** §2.6.2 の項目の表（まとまりの並び → [キー, 項目名] の並びと閾値） */
  function itemTable(): Array<{
    group: string;
    items: Array<[string, string]>;
    threshold: number;
  }> {
    return [...SECTION_2_6_2.matchAll(/^\| [^|（]+（`(\w+)`） \| ([^|]+) \| (\d+) \|$/gm)].map(
      (m) => ({
        group: m[1]!,
        items: m[2]!.split("、").map((item) => {
          const parts = /^(.+)（(\w+)）$/.exec(item);
          if (parts === null) throw new Error(`項目の形が違う: ${item}`);
          return [parts[2]!, parts[1]!] as [string, string];
        }),
        threshold: Number(m[3]),
      }),
    );
  }

  it("項目の並び・キー・名前と閾値は §2.6.2 の表のとおり（まとまりは性格特性 → リスク → 組織との相性 → ソーシャルスタイル）", () => {
    const table = itemTable();
    expect(table.map((t) => t.group)).toEqual(["traits", "risks", "compatibility", "socialStyles"]);
    for (const { group, items, threshold } of table) {
      const g = group as LongitudinalGroup;
      expect(
        LONGITUDINAL_ITEMS[g].map((item) => [item.key, item.label]),
        group,
      ).toEqual(items);
      expect(LONGITUDINAL_THRESHOLD[g], group).toBe(threshold);
    }
    expect(LONGITUDINAL_THRESHOLD).toEqual({
      traits: 3,
      risks: 10,
      compatibility: 10,
      socialStyles: 3,
    });
  });

  it("各まとまりはアプリの指標のキーを 1 つずつ持つ（並びはアプリの TRAIT_KEYS・SOCIAL_STYLE_KEYS と違う）", () => {
    const keysOf = (group: LongitudinalGroup) => LONGITUDINAL_ITEMS[group].map((item) => item.key);
    expect([...keysOf("traits")].sort()).toEqual([...TRAIT_KEYS].sort());
    expect([...keysOf("risks")].sort()).toEqual([...RISK_KEYS].sort());
    expect([...keysOf("compatibility")].sort()).toEqual([...COMPATIBILITY_KEYS].sort());
    expect([...keysOf("socialStyles")].sort()).toEqual([...SOCIAL_STYLE_KEYS].sort());
    expect(keysOf("traits")).not.toEqual([...TRAIT_KEYS]);
    expect(keysOf("socialStyles")).toEqual(["driving", "expressive", "amiable", "analytical"]);
    expect(Object.isFrozen(LONGITUDINAL_ITEMS.traits)).toBe(true);
  });

  it("入力文の並び（§3.7.5）は traits → socialStyles → compatibility → risks", () => {
    expect(SECTION_3_7_5).toContain("// 入力文の並び: traits, socialStyles, compatibility, risks");
    expect(LONGITUDINAL_GROUP_ORDER).toEqual(["traits", "socialStyles", "compatibility", "risks"]);
  });

  it("離職リスクの段階の名前・4 項目・信頼係数の境目は §2.6.2 の文と §3.7.5 の塊のとおり", () => {
    const names = [...RISK_LEVEL_LABELS].map((label, i) => `${i}「${label}」`).join("、");
    expect(SECTION_2_6_2).toContain(`- 離職リスクの段階の名前（低い順）: ${names}。`);
    const labelOf = (key: string) =>
      LONGITUDINAL_ITEMS.risks.find((item) => item.key === key)!.label;
    expect(SECTION_2_6_2).toContain(
      `- 離職リスクに使う 4 項目: ${RETENTION_RISK_KEYS.map(labelOf).join("・")}。`,
    );
    expect(SECTION_2_6_2).toContain(`- 信頼係数の低い回の境目: ${LOW_TRUST}（%）。`);
    expect(SECTION_3_7_5).toContain(
      `export const RISK_LEVEL_LABELS = [${RISK_LEVEL_LABELS.map((l) => `"${l}"`).join(", ")}] as const;`,
    );
    expect(SECTION_3_7_5).toContain(
      `export const RETENTION_RISK_KEYS = [${RETENTION_RISK_KEYS.map((k) => `"${k}"`).join(", ")}] as const;`,
    );
    expect(SECTION_3_7_5).toContain(`export const LOW_TRUST = ${LOW_TRUST};`);
  });
});

describe("M7-ai-13 toComparableExam（§2.6.2 の 1・2）", () => {
  it("保存値がまとまりですべてちょうど 0 なら、そのまとまりは空（null）で、名前を性格特性 → リスク → 組織との相性 → ソーシャルスタイルの順に並べる", () => {
    const exam = comparable({
      scores: scoresOf({
        socialStyles: allOf(SOCIAL_STYLE_KEYS, 0),
        risks: allOf(RISK_KEYS, 0),
      }),
    });
    expect(exam.values.risks).toEqual(RISK_KEYS.map(() => null));
    expect(exam.values.socialStyles).toEqual([null, null, null, null]);
    expect(exam.values.traits).toEqual(TRAIT_KEYS.map(() => 15));
    expect(exam.blank).toEqual(["リスク", "ソーシャルスタイル"]);

    const empty = comparable({
      scores: {
        traits: allOf(TRAIT_KEYS, 0),
        risks: allOf(RISK_KEYS, 0),
        compatibility: allOf(COMPATIBILITY_KEYS, 0),
        socialStyles: allOf(SOCIAL_STYLE_KEYS, 0),
      },
    });
    expect(empty.blank).toEqual(["性格特性", "リスク", "組織との相性", "ソーシャルスタイル"]);
    expect(comparable().blank).toEqual([]);
  });

  it("組織との相性がすべて負なら、空にせず 0 にした値で比べる（空にするのは保存値がちょうど 0 のときだけ）", () => {
    const exam = comparable({
      scores: scoresOf({
        compatibility: {
          adaptive_environment: -3,
          adaptive_work: -0.5,
          thinking_tendency: -10,
          decision_making: -1,
          stress_tolerance: -2,
        },
      }),
    });
    expect(exam.values.compatibility).toEqual([0, 0, 0, 0, 0]);
    expect(exam.blank).toEqual([]);
    // 丸めると 0 になる小さな値も、保存値がちょうど 0 ではないので空にしない
    const tiny = comparable({
      scores: scoresOf({ socialStyles: allOf(SOCIAL_STYLE_KEYS, 0.004) }),
    });
    expect(tiny.values.socialStyles).toEqual([0, 0, 0, 0]);
    expect(tiny.blank).toEqual([]);
  });

  it("性格特性の負の値はそのまま、ソーシャルスタイル・組織との相性・リスクの負の値は 0", () => {
    const exam = comparable({
      scores: scoresOf({
        traits: { communication: -1.5 },
        socialStyles: { driving: -0.25 },
        compatibility: { stress_tolerance: -3 },
        risks: { misconduct: -2.5 },
      }),
    });
    expect(exam.values.traits[0]).toBe(-1.5);
    expect(exam.values.socialStyles[0]).toBe(0);
    expect(exam.values.compatibility[4]).toBe(0);
    expect(exam.values.risks[0]).toBe(0);
  });

  it("丸めは Math.round(v × 100) ÷ 100（12.345 → 12.35）で、値は LONGITUDINAL_ITEMS の順", () => {
    const exam = comparable({
      scores: scoresOf({
        traits: { communication: 12.345, cooperativeness: 33.333, creativity: 7.006 },
        socialStyles: { amiable: 18.755, analytical: 12 },
      }),
    });
    expect(exam.values.traits[0]).toBe(12.35); // コミュニケーション力（並びの先頭）
    expect(exam.values.traits[1]).toBe(33.33); // 協力性
    expect(exam.values.traits[15]).toBe(7.01); // 発想力（並びの最後）
    expect(exam.values.socialStyles[2]).toBe(18.76); // エミアブル（3 番目）
    expect(exam.values.socialStyles[3]).toBe(12); // アナリティカル（4 番目）
  });

  it("受験日は Date、信頼係数と職業の表示名は保存値のまま", () => {
    const exam = comparable({
      submittedAt: "2025-10-03T03:00:00.000Z",
      reliability: 82.46,
      occupationLabel: "美容師",
    });
    expect(exam.submittedAt).toEqual(new Date("2025-10-03T03:00:00.000Z"));
    expect(exam.reliability).toBe(82.46);
    expect(exam.occupationLabel).toBe("美容師");
  });
});

describe("M7-ai-09 差・差の書き方・閾値・数え方・変化の大きさ（§2.6.2 の 3〜7）", () => {
  it("r1 は Math.round(x × 10) ÷ 10。差は r1(今回 − 前回) で、どちらかが空なら null（比較できません）", () => {
    expect(r1(3.45)).toBe(3.5);
    expect(r1(1.25)).toBe(1.3);
    expect(r1(-1.25)).toBe(-1.2);
    expect(diffOf(row(12, 15.5))).toBe(3.5);
    expect(diffOf(row(18, 17))).toBe(-1);
    expect(diffOf(row(14, 14))).toBe(0);
    expect(diffOf(row(0.1, 0.3))).toBe(0.2); // 0.3 − 0.1 は 0.19999999999999998
    expect(diffOf(row(10.25, 9.25))).toBe(-1);
    expect(diffOf(row(null, 12))).toBeNull();
    expect(diffOf(row(12, null))).toBeNull();
    expect(diffOf(row(null, null))).toBeNull();
  });

  it("差の書き方: 正は「+」、負は「−」（U+2212）と絶対値、0 は「±0」。数は JavaScript の数の文字", () => {
    expect(signedText(3.5)).toBe("+3.5");
    expect(signedText(12)).toBe("+12");
    expect(signedText(-4)).toBe(`${MINUS}4`);
    expect(signedText(-0.5)).toBe(`${MINUS}0.5`);
    expect(signedText(0)).toBe("±0");
    expect(signedText(-0)).toBe("±0");
    expect(signedText(-4).codePointAt(0)).toBe(0x2212);
    expect(signedText(-4)).not.toContain("-");
    expect(ruleOf(4)).toContain("例「+3.5」「−4」「±0」");
  });

  it("値の文字は formatStep（小数第 2 位まで、末尾の 0 を付けない）で、空は「-」", () => {
    expect(valueText(12.35)).toBe("12.35");
    expect(valueText(12.5)).toBe("12.5");
    expect(valueText(27)).toBe("27");
    expect(valueText(0)).toBe("0");
    expect(valueText(-1.5)).toBe("-1.5");
    expect(valueText(null)).toBe("-");
  });

  it("閾値ちょうどは変化あり（性格特性 3 → 上昇、2.9 → 変化なし、−3 → 低下。リスク 10 → 上昇、9.9 → 変化なし）", () => {
    const t = LONGITUDINAL_THRESHOLD;
    expect(tally([row(10, 13)], t.traits)).toEqual({ up: 1, down: 0, flat: 0, na: 0 });
    expect(tally([row(10, 12.9)], t.traits)).toEqual({ up: 0, down: 0, flat: 1, na: 0 });
    expect(tally([row(13, 10)], t.traits)).toEqual({ up: 0, down: 1, flat: 0, na: 0 });
    expect(tally([row(20, 30)], t.risks)).toEqual({ up: 1, down: 0, flat: 0, na: 0 });
    expect(tally([row(20, 29.9)], t.risks)).toEqual({ up: 0, down: 0, flat: 1, na: 0 });
    expect(tally([row(30, 20)], t.risks)).toEqual({ up: 0, down: 1, flat: 0, na: 0 });
    // 閾値と比べるのは r1 で丸めた差（2.96 は 3 になって変化あり）
    expect(tally([row(10, 12.96)], t.traits)).toEqual({ up: 1, down: 0, flat: 0, na: 0 });
    expect(tally([row(10, 12.94)], t.traits)).toEqual({ up: 0, down: 0, flat: 1, na: 0 });
  });

  it("数え方は、どちらかが空 → 比較できない、閾値未満 → 変化なし、正 → 上昇、負 → 低下", () => {
    const rows = [
      row(10, 13),
      row(10, 20),
      row(10, 7),
      row(10, 11),
      row(10, 10),
      row(null, 3),
      row(4, null),
    ];
    expect(tally(rows, 3)).toEqual({ up: 2, down: 1, flat: 2, na: 2 });
    expect(tally([], 3)).toEqual({ up: 0, down: 0, flat: 0, na: 0 });
  });

  it("compareRows はまとまりの項目を LONGITUDINAL_ITEMS の順に、項目名と前回・今回の比べる値で並べる", () => {
    const prev = comparable({ scores: scoresOf({ traits: { communication: 12, creativity: 9 } }) });
    const now = comparable({ scores: scoresOf({ risks: allOf(RISK_KEYS, 0) }) });
    const traits = compareRows(prev, now, "traits");
    expect(traits).toHaveLength(16);
    expect(traits[0]).toEqual({ label: "コミュニケーション力", prev: 12, now: 15 });
    expect(traits[15]).toEqual({ label: "発想力", prev: 9, now: 15 });
    const risks = compareRows(prev, now, "risks");
    expect(risks.map((r) => r.label)).toEqual(LONGITUDINAL_ITEMS.risks.map((item) => item.label));
    expect(risks.every((r) => r.prev === 50 && r.now === null)).toBe(true);
  });

  /** 性格特性の先頭から n 項目を +3（変化あり）、さらに m 項目を +2.5（変化なし）にした今回 */
  function traitsMoved(n: number, m = 0): ComparableExam {
    const traits: Partial<Record<TraitKey, number>> = {};
    LONGITUDINAL_ITEMS.traits.forEach((item, i) => {
      if (i < n)
        traits[item.key] = i % 2 === 0 ? 18 : 12; // 上昇と低下を混ぜる（どちらも差 3）
      else if (i < n + m) traits[item.key] = 17.5;
    });
    return comparable({ scores: scoresOf({ traits }) });
  }

  it("変化の大きさは、性格特性の上昇と低下の数の和が 6 以上「大きい」、3 以上「中くらい」、それ未満「小さい」（境目 2・3・5・6 項目）", () => {
    const prev = comparable();
    expect(changeSize(prev, traitsMoved(0, 5))).toEqual({ moved: 0, label: "小さい", na: false });
    expect(changeSize(prev, traitsMoved(2, 3))).toEqual({ moved: 2, label: "小さい", na: false });
    expect(changeSize(prev, traitsMoved(3))).toEqual({ moved: 3, label: "中くらい", na: false });
    expect(changeSize(prev, traitsMoved(5, 2))).toEqual({ moved: 5, label: "中くらい", na: false });
    expect(changeSize(prev, traitsMoved(6))).toEqual({ moved: 6, label: "大きい", na: false });
    expect(changeSize(prev, traitsMoved(16))).toEqual({ moved: 16, label: "大きい", na: false });
  });

  it("性格特性に比較できない項目が 1 つでもあれば「比較できません」（ほかのまとまりの空は見ない）", () => {
    const blankTraits = comparable({ scores: scoresOf({ traits: allOf(TRAIT_KEYS, 0) }) });
    expect(changeSize(comparable(), blankTraits)).toEqual({
      moved: 0,
      label: "比較できません",
      na: true,
    });
    expect(changeSize(blankTraits, traitsMoved(6)).label).toBe("比較できません");
    const oneMissing = comparableWith({
      traits: [null, ...LONGITUDINAL_ITEMS.traits.slice(1).map(() => 18)],
    });
    expect(changeSize(comparable(), oneMissing)).toEqual({
      moved: 15,
      label: "比較できません",
      na: true,
    });
    const blankRisks = comparable({ scores: scoresOf({ risks: allOf(RISK_KEYS, 0) }) });
    expect(changeSize(blankRisks, traitsMoved(3)).label).toBe("中くらい");
  });
});

/** 8 項目（どの項目もサインに数えないコード）。項目を上書きして使う */
function neutralContext(
  overrides: Partial<Record<TrainingContextKey, string>> = {},
): TrainingContext {
  return {
    tenure: "under_1y",
    evaluation: "meets",
    expectedRole: "keep_current",
    recentState: "stable",
    relationship: "good",
    wish: "keep_status",
    changeSinceJoining: "unchanged",
    concern: "none",
    ...overrides,
  };
}

/** 4 項目を同じ値 v にした受験（ほかのリスクは 100） */
const withRetention = (v: number) =>
  comparable({
    scores: scoresOf({
      risks: {
        ...allOf(RISK_KEYS, 100),
        ...Object.fromEntries(RETENTION_RISK_KEYS.map((k) => [k, v])),
      },
    }),
  });

describe("M7-ai-10 riskAverage・fieldSigns・riskLevel（§2.6.2 の 8〜10）", () => {
  it("平均の境目: 24.9 → 0、25 → 1、41.9 → 1、42 → 2、59.9 → 2、60 → 3、74.9 → 3、75 → 4", () => {
    const cases: Array<[number, number]> = [
      [24.9, 0],
      [25, 1],
      [41.9, 1],
      [42, 2],
      [59.9, 2],
      [60, 3],
      [74.9, 3],
      [75, 4],
      [0, 0],
      [100, 4],
    ];
    for (const [v, level] of cases) {
      expect(riskAverage(withRetention(v)), String(v)).toEqual({ level, avg: v });
    }
  });

  it("平均は 4 項目（就業辞退・退職トラブル・メンタル不服・コミュ起因の支障）だけで、r1 で丸めた値で段階を決める", () => {
    // 24.9・25・25・25 の平均 24.975 は r1 で 25（段階 1）
    const exam = comparable({
      scores: scoresOf({
        risks: {
          low_motivation: 24.9,
          resignation_trouble: 25,
          mental_distress: 25,
          communication_issue: 25,
          misconduct: 100,
          complaint: 100,
          careless_mistake: 100,
        },
      }),
    });
    expect(riskAverage(exam)).toEqual({ level: 1, avg: 25 });
    // §2.6.3 の例の前回: 45・32.5・37.5・40 の平均 38.75 は 38.8（段階 1）
    const example = comparable({
      scores: scoresOf({
        risks: {
          low_motivation: 45,
          resignation_trouble: 32.5,
          mental_distress: 37.5,
          communication_issue: 40,
        },
      }),
    });
    expect(riskAverage(example)).toEqual({ level: 1, avg: 38.8 });
  });

  it("4 項目の一部が空なら空でない値だけの平均、すべて空なら判定できない（段階 −1・平均 null）", () => {
    const risks = LONGITUDINAL_ITEMS.risks.map((item) => {
      if (item.key === "low_motivation") return 60;
      if (item.key === "resignation_trouble") return 30;
      if (item.key === "mental_distress" || item.key === "communication_issue") return null;
      return 10;
    });
    expect(riskAverage(comparableWith({ risks }))).toEqual({ level: 2, avg: 45 });
    const blank = comparable({ scores: scoresOf({ risks: allOf(RISK_KEYS, 0) }) });
    expect(riskAverage(blank)).toEqual({ level: -1, avg: null });
    expect(riskLevel(blank, neutralContext({ recentState: "low_energy" }))).toEqual({
      level: -1,
      avg: null,
      signs: 1,
    });
  });

  /** §2.6.2 の 9 の「{項目名}が `コード`（表示名）か …」を、項目のキー → [コード, 表示名] にする */
  function signCodesOfSpec(): Map<TrainingContextKey, Array<[string, string]>> {
    const rule = ruleOf(9);
    const body = between(rule, "（最大 4）: ", "。8 項目が無ければ 0").slice("（最大 4）: ".length);
    const keyOfLabel = new Map(
      TRAINING_CONTEXT_KEYS.map((key) => [TRAINING_CONTEXT_ITEMS[key].label, key]),
    );
    const map = new Map<TrainingContextKey, Array<[string, string]>>();
    for (const part of body.split("／")) {
      const label = part.slice(0, part.indexOf("が `"));
      const key = keyOfLabel.get(label);
      if (key === undefined) throw new Error(`8 項目に無い項目: ${label}`);
      map.set(
        key,
        [...part.matchAll(/`(\w+)`（([^）]+)）/g)].map((m) => [m[1]!, m[2]!] as [string, string]),
      );
    }
    return map;
  }

  it("現場のサインは §2.6.2 の 9 のコード（8 項目のマスタのコードと表示名）だけで、項目ごとに 1 つまで数える。8 項目が無ければ 0", () => {
    const spec = signCodesOfSpec();
    expect([...spec.keys()]).toEqual([
      "recentState",
      "changeSinceJoining",
      "concern",
      "relationship",
    ]);
    for (const [key, codes] of spec) {
      for (const [code, label] of codes) {
        expect(TRAINING_CONTEXT_ITEMS[key].options, `${key} ${code}`).toContainEqual({
          code,
          label,
        });
      }
    }
    // 8 項目のすべての選択肢を 1 つずつ入れて、§2.6.2 の 9 のコードだけが 1 になる
    for (const key of TRAINING_CONTEXT_KEYS) {
      const listed = new Set((spec.get(key) ?? []).map(([code]) => code));
      for (const option of TRAINING_CONTEXT_ITEMS[key].options) {
        expect(fieldSigns(neutralContext({ [key]: option.code })), `${key} ${option.code}`).toBe(
          listed.has(option.code) ? 1 : 0,
        );
      }
    }
    expect(fieldSigns(null)).toBe(0);
    expect(fieldSigns(neutralContext())).toBe(0);
    expect(
      fieldSigns(
        neutralContext({
          recentState: "complaining",
          changeSinceJoining: "less_proactive",
          concern: "late_absent",
          relationship: "isolated",
        }),
      ),
    ).toBe(4);
  });

  it("サインを加味した段階: 1 つで 1 段上げ（4 で止まる）、2 つで 3 以上、3 つ以上で 4。avg と signs は加味の前の値", () => {
    const one = neutralContext({ recentState: "low_energy" });
    const two = neutralContext({ recentState: "low_energy", concern: "few_reports" });
    const three = neutralContext({
      recentState: "low_energy",
      concern: "few_reports",
      relationship: "specific_mismatch",
    });
    const four = neutralContext({
      recentState: "low_energy",
      concern: "few_reports",
      relationship: "specific_mismatch",
      changeSinceJoining: "less_proactive",
    });
    const levelOf = (v: number, context: TrainingContext | null) =>
      riskLevel(withRetention(v), context).level;
    expect(riskLevel(withRetention(10), null)).toEqual({ level: 0, avg: 10, signs: 0 });
    expect(levelOf(10, neutralContext())).toBe(0);
    expect(riskLevel(withRetention(10), one)).toEqual({ level: 1, avg: 10, signs: 1 });
    expect(levelOf(42, one)).toBe(3);
    expect(levelOf(75, one)).toBe(4); // 4 で止まる
    expect(riskLevel(withRetention(10), two)).toEqual({ level: 3, avg: 10, signs: 2 });
    expect(levelOf(60, two)).toBe(3);
    expect(levelOf(75, two)).toBe(4);
    expect(riskLevel(withRetention(10), three)).toEqual({ level: 4, avg: 10, signs: 3 });
    expect(riskLevel(withRetention(25), four)).toEqual({ level: 4, avg: 25, signs: 4 });
  });
});

describe("M7-ai-11 monthsBetween・spanWord・spanText（§2.6.2 の 12〜14）", () => {
  it("月数は東京の暦日で（年の差）× 12 +（月の差）。今回の日が前回の日より小さければ 1 を引く（2025-10-20 → 2026-10-19 は 11 か月）", () => {
    const prev = tokyo(2025, 10, 20);
    expect(monthsBetween(prev, tokyo(2025, 10, 20, 23, 59))).toBe(0);
    expect(monthsBetween(prev, tokyo(2025, 11, 19))).toBe(0);
    expect(monthsBetween(prev, tokyo(2025, 11, 20))).toBe(1);
    expect(monthsBetween(prev, tokyo(2026, 10, 19))).toBe(11);
    expect(monthsBetween(prev, tokyo(2026, 10, 20))).toBe(12);
    expect(monthsBetween(prev, tokyo(2027, 10, 20))).toBe(24);
    // 時刻は見ない（同じ日なら前回より早い時刻でも引かない）
    expect(monthsBetween(tokyo(2025, 10, 20, 18), tokyo(2026, 10, 20, 9))).toBe(12);
  });

  it("東京の日付の境目（UTC 15:00 の前後）で月数が変わる", () => {
    const prev = new Date("2025-10-19T15:00:00.000Z"); // 東京 2025-10-20 00:00
    expect(monthsBetween(prev, new Date("2026-10-19T14:59:59.999Z"))).toBe(11); // 東京 10-19 23:59
    expect(monthsBetween(prev, new Date("2026-10-19T15:00:00.000Z"))).toBe(12); // 東京 10-20 00:00
    const late = new Date("2025-10-19T14:59:59.999Z"); // 東京 2025-10-19 23:59
    expect(monthsBetween(late, new Date("2026-10-19T03:00:00.000Z"))).toBe(12);
  });

  it("期間の言い方: 1 未満「1か月未満」、10 未満「約{m}か月」、14 以下「約1年」、それより長いと半年刻み（「.5年」は「年半」）", () => {
    const prev = tokyo(2024, 1, 10);
    const words: Array<[number, string]> = [
      [0, "1か月未満"],
      [1, "約1か月"],
      [9, "約9か月"],
      [10, "約1年"],
      [14, "約1年"],
      [15, "約1年半"],
      [18, "約1年半"],
      [21, "約2年"],
      [24, "約2年"],
      [30, "約2年半"],
    ];
    for (const [m, word] of words) {
      const now = plusMonths(prev, m);
      expect(monthsBetween(prev, now), String(m)).toBe(m);
      expect(spanWord(prev, now), String(m)).toBe(word);
    }
    // 日が足りず 0 か月（前回より前の今回も 1 未満）
    expect(spanWord(tokyo(2026, 10, 20), tokyo(2026, 11, 19))).toBe("1か月未満");
    expect(spanWord(tokyo(2026, 10, 20), tokyo(2026, 8, 1))).toBe("1か月未満");
    expect(ruleOf(13)).toContain("（例 18 か月 →「約1年半」）");
  });

  it("期間の帯は「{前回の年}年{月}月 → {今回の年}年{月}月（{期間の言い方}）」（ゼロ埋めしない）", () => {
    expect(spanText(tokyo(2025, 10, 3), tokyo(2026, 10, 20))).toBe(
      "2025年10月 → 2026年10月（約1年）",
    );
    expect(spanText(tokyo(2025, 3, 31), tokyo(2026, 9, 1))).toBe(
      "2025年3月 → 2026年9月（約1年半）",
    );
    expect(ruleOf(14)).toBe("「{前回の年}年{月}月 → {今回の年}年{月}月（{期間の言い方}）」");
  });
});

describe("日付・年月・1 年後の年月（§2.6.2 の 15。Asia/Tokyo、ゼロ埋めしない）", () => {
  it("formatYmd は「YYYY年M月D日」、formatYm は「YYYY年M月」、nextYearMonth は「{年 + 1}年{月}月」", () => {
    const at = tokyo(2026, 3, 5, 9, 30);
    expect(formatYmd(at)).toBe("2026年3月5日");
    expect(formatYm(at)).toBe("2026年3月");
    expect(nextYearMonth(at)).toBe("2027年3月");
    expect(nextYearMonth(tokyo(2024, 2, 29))).toBe("2025年2月");
    expect(formatYmd(tokyo(2026, 12, 31, 23, 59))).toBe("2026年12月31日");
  });

  it("東京の暦日で書く（UTC では前日の 2026-10-03T15:30Z は東京の 2026年10月4日）", () => {
    expect(formatYmd(new Date("2026-10-03T15:30:00.000Z"))).toBe("2026年10月4日");
    expect(formatYmd(new Date("2026-10-03T14:59:59.999Z"))).toBe("2026年10月3日");
    expect(formatYm(new Date("2026-09-30T15:00:00.000Z"))).toBe("2026年10月");
    expect(nextYearMonth(new Date("2025-12-31T15:00:00.000Z"))).toBe("2027年1月");
  });

  it("実行環境の時間帯（TZ）に左右されない（UTC のメソッドだけで計算する）", () => {
    const original = process.env.TZ;
    try {
      for (const tz of ["UTC", "Asia/Tokyo", "America/Los_Angeles", "Pacific/Kiritimati"]) {
        process.env.TZ = tz;
        expect(formatYmd(new Date("2026-10-03T15:30:00.000Z")), tz).toBe("2026年10月4日");
        expect(formatYm(new Date("2026-09-30T15:00:00.000Z")), tz).toBe("2026年10月");
        expect(
          monthsBetween(new Date("2025-10-19T15:00:00.000Z"), new Date("2026-10-19T14:59:59.999Z")),
          tz,
        ).toBe(11);
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
});

describe("M7-ai-12 trustText・lowTrustText・blankNoteText・isShaky（§2.6.2 の 16〜19）", () => {
  it("信頼係数は四捨五入した整数に「%」。40 未満が四捨五入で 40 以上になるときだけ小数第 1 位に切り捨てる", () => {
    expect(trustText(39.6)).toBe("39.6%");
    expect(trustText(39.4)).toBe("39%");
    expect(trustText(40)).toBe("40%");
    expect(trustText(82.5)).toBe("83%");
    expect(trustText(39.5)).toBe("39.5%");
    expect(trustText(39.95)).toBe("39.9%");
    expect(trustText(40.4)).toBe("40%");
    expect(trustText(0)).toBe("0%");
    expect(trustText(100)).toBe("100%");
    expect(ruleOf(16)).toContain("（例 39.6 →「39.6%」、39.4 →「39%」）");
  });

  it("低い回の文は「前回 {小数第 1 位に切り捨て}%」「今回 …%」を「・」でつなぐ（40 ちょうどは低くない）。無ければ空", () => {
    const at = (reliability: number) => comparable({ reliability });
    expect(lowTrustText(at(35.55), at(38.9))).toBe("前回 35.5%・今回 38.9%");
    expect(lowTrustText(at(35.55), at(40))).toBe("前回 35.5%");
    expect(lowTrustText(at(82), at(39.99))).toBe("今回 39.9%");
    expect(lowTrustText(at(38), at(82))).toBe("前回 38%");
    expect(lowTrustText(at(40), at(82.4))).toBe("");
  });

  it("算出されていない文は「前回：…」「今回：…」を「／」でつなぎ、名前は「・」でつなぐ。無ければ空", () => {
    const prev = comparable({ scores: scoresOf({ risks: allOf(RISK_KEYS, 0) }) });
    const now = comparable({
      scores: scoresOf({
        compatibility: allOf(COMPATIBILITY_KEYS, 0),
        socialStyles: allOf(SOCIAL_STYLE_KEYS, 0),
      }),
    });
    expect(blankNoteText(prev, now)).toBe("前回：リスク／今回：組織との相性・ソーシャルスタイル");
    expect(blankNoteText(comparable(), now)).toBe("今回：組織との相性・ソーシャルスタイル");
    expect(blankNoteText(prev, comparable())).toBe("前回：リスク");
    expect(blankNoteText(comparable(), comparable())).toBe("");
  });

  it("回答のぶれの可能性は、信頼係数の低い回があるか、月数が 1 未満", () => {
    const at = (date: Date, reliability = 80) =>
      comparable({ submittedAt: date.toISOString(), reliability });
    expect(isShaky(at(tokyo(2025, 10, 1)), at(tokyo(2026, 10, 1)))).toBe(false);
    expect(isShaky(at(tokyo(2025, 10, 1), 39.9), at(tokyo(2026, 10, 1)))).toBe(true);
    expect(isShaky(at(tokyo(2025, 10, 1)), at(tokyo(2026, 10, 1), 30))).toBe(true);
    expect(isShaky(at(tokyo(2026, 10, 1)), at(tokyo(2026, 10, 25)))).toBe(true); // 0 か月
    expect(isShaky(at(tokyo(2026, 10, 1)), at(tokyo(2026, 11, 1)))).toBe(false); // 1 か月
  });
});

describe("11-6 §2.6.3 の入力文の例（架空の値）の数が §2.6.2 の計算と同じ", () => {
  it("例の値の注記があり、例の囲みは 45 行で、スコアの行は 4 つのまとまりの見出しと 32 行（16・4・5・7）", () => {
    expect(SECTION_2_6_3).toContain(EXAMPLE_VALUES_NOTE);
    expect(EXAMPLE_LINES).toHaveLength(45);
    expect(EXAMPLE_TEXT).toBe(EXAMPLE_LINES.join("\n"));
    const parsed = exampleScoreLines();
    expect([...parsed.values()].map((lines) => lines.length)).toEqual([16, 4, 5, 7]);
    // スコアの見出しの後は、まとまりの見出しとスコアの行だけ（読み落とした行が無い）
    const scoreStart = EXAMPLE_LINES.findIndex((l) => l.startsWith("■性格特性｜"));
    expect(EXAMPLE_LINES.slice(scoreStart)).toHaveLength(4 + 32);
  });

  it("まとまりの並びは入力文の並び（LONGITUDINAL_GROUP_ORDER）、項目名は LONGITUDINAL_ITEMS の順", () => {
    const parsed = exampleScoreLines();
    expect([...parsed.keys()]).toEqual([...LONGITUDINAL_GROUP_ORDER]);
    for (const group of LONGITUDINAL_GROUP_ORDER) {
      expect(
        parsed.get(group)!.map((l) => l.label),
        group,
      ).toEqual(LONGITUDINAL_ITEMS[group].map((item) => item.label));
    }
  });

  it("M7-ai-14（scoreLine の分）: 例のスコアの 32 行は、例の値の scoreLine と一字一句同じ（負の保存値は 0）", () => {
    const { previous, current } = longitudinalExample();
    const parsed = exampleScoreLines();
    const built = LONGITUDINAL_GROUP_ORDER.flatMap((group) =>
      compareRows(previous, current, group).map((r) => scoreLine(r, LONGITUDINAL_THRESHOLD[group])),
    );
    expect(built).toEqual(
      LONGITUDINAL_GROUP_ORDER.flatMap((g) => parsed.get(g)!.map((l) => l.line)),
    );
    expect(built).toHaveLength(32);
    // 前回のストレス耐性は保存値 −3 を 0 にした値（例の注記）
    expect(built).toContain("ストレス耐性 0→12（+12・変化あり）");
  });

  it("受験日と期間・信頼係数・変化の大きさ・離職リスクの平均と段階の行", () => {
    const { previous, current } = longitudinalExample();
    expect(EXAMPLE_LINES[1]).toBe(
      `【受験日】前回 ${formatYmd(previous.submittedAt)} ／ 今回 ${formatYmd(current.submittedAt)}（${spanWord(previous.submittedAt, current.submittedAt)}）`,
    );
    expect(EXAMPLE_LINES[2]).toBe(
      `【信頼係数】前回 ${trustText(previous.reliability)} ／ 今回 ${trustText(current.reliability)}`,
    );
    const size = changeSize(previous, current);
    expect(EXAMPLE_LINES).toContain(
      `・変化の大きさ：${size.label}（性格特性16項目中 ${size.moved}項目が変化）`,
    );
    const p = riskAverage(previous);
    const n = riskAverage(current);
    const risk = EXAMPLE_LINES.find((l) => l.startsWith("・離職リスク（スコアだけで比較）："))!;
    expect(risk).toContain(
      `前回 ${RISK_LEVEL_LABELS[p.level]!} → 今回 ${RISK_LEVEL_LABELS[n.level]!}（リスク4項目の平均 ${p.avg}→${n.avg}。`,
    );
    expect([p, n]).toEqual([
      { level: 1, avg: 38.8 },
      { level: 2, avg: 45 },
    ]);
  });
});

describe("M7-ai-14（scoreLine の分）scoreLine（§2.6.3 の 14〜17 の各行）", () => {
  const traits = LONGITUDINAL_THRESHOLD.traits;
  const risks = LONGITUDINAL_THRESHOLD.risks;
  const line = (prev: number | null, now: number | null, threshold: number) =>
    scoreLine({ label: "協力性", prev, now }, threshold);

  it("§2.6.3 の行の形（両方の値があるときと、どちらかが空のとき）", () => {
    expect(SECTION_2_6_3).toContain(
      "- 14〜17 の各行: 両方の値があれば `{項目名} {前回の値}→{今回の値}（{差の書き方}・{変化あり／変化なし}）`、どちらかが空なら `{項目名} {前回の値か「-」}→{今回の値か「-」}（比較できません）`。",
    );
  });

  it("どちらかが空なら、空の側を「-」にして「（比較できません）」", () => {
    expect(line(null, 17, traits)).toBe("協力性 -→17（比較できません）");
    expect(line(18, null, traits)).toBe("協力性 18→-（比較できません）");
    expect(line(null, null, traits)).toBe("協力性 -→-（比較できません）");
    // 算出されていないまとまり（前回のリスクがすべて 0）の行
    const previous = comparable({ scores: scoresOf({ risks: allOf(RISK_KEYS, 0) }) });
    const current = comparable({ scores: scoresOf({ risks: { misconduct: 22.5 } }) });
    expect(compareRows(previous, current, "risks").map((r) => scoreLine(r, risks))[0]).toBe(
      "不祥事 -→22.5（比較できません）",
    );
  });

  it("差の絶対値が閾値ちょうどなら変化あり、閾値未満なら変化なし（差は r1 で丸めた値。書き方は signedText）", () => {
    expect(line(12, 15, traits)).toBe("協力性 12→15（+3・変化あり）");
    expect(line(12, 14.9, traits)).toBe("協力性 12→14.9（+2.9・変化なし）");
    expect(line(15, 12, traits)).toBe(`協力性 15→12（${MINUS}3・変化あり）`);
    expect(line(14, 14, traits)).toBe("協力性 14→14（±0・変化なし）");
    expect(line(40, 50, risks)).toBe("協力性 40→50（+10・変化あり）");
    expect(line(40, 49.9, risks)).toBe("協力性 40→49.9（+9.9・変化なし）");
    expect(line(50, 40, risks)).toBe(`協力性 50→40（${MINUS}10・変化あり）`);
    // 値は formatStep（小数第 2 位まで、末尾の 0 なし）。差は r1 で丸めた値で書き、閾値と比べる（2.96 → 3 は変化あり、
    // 2.94 → 2.9 は変化なし）
    expect(line(10.25, 13.25, traits)).toBe("協力性 10.25→13.25（+3・変化あり）");
    expect(line(12, 14.96, traits)).toBe("協力性 12→14.96（+3・変化あり）");
    expect(line(12, 14.94, traits)).toBe("協力性 12→14.94（+2.9・変化なし）");
  });

  it("変化あり／変化なしは数え方（tally）と同じ判定", () => {
    for (const [prev, now, threshold] of [
      [12, 15, traits],
      [12, 14.9, traits],
      [12, 14.96, traits],
      [12, 14.94, traits],
      [40, 50, risks],
      [40, 49.9, risks],
      [50, 40, risks],
    ] as const) {
      const r = { label: "協力性", prev, now };
      expect(scoreLine(r, threshold).endsWith("・変化あり）"), `${prev}→${now}`).toBe(
        tally([r], threshold).flat === 0,
      );
    }
  });
});

describe("M7-ai-15 sanitizeForPrompt（§2.6.3 の san）", () => {
  it("§2.6.3 の san の定め", () => {
    expect(SECTION_2_6_3).toContain(
      "- `san(v)`: 改行（`\\r` と `\\n` の続き）を半角の空白 1 つに、「【」を「（」に、「】」を「）」に、「■」と「#」を「・」にし、先頭から 200 文字で切る",
    );
  });

  it("改行（\\r と \\n）の続きは半角の空白 1 つ。ほかの空白（タブ・全角の空白）はそのまま", () => {
    expect(sanitizeForPrompt("報告が少ない\r\n\r\n\n理由\r一手\n")).toBe("報告が少ない 理由 一手 ");
    expect(sanitizeForPrompt("一手\t二手\u3000三手")).toBe("一手\t二手\u3000三手");
    expect(sanitizeForPrompt("")).toBe("");
  });

  it("「【」→「（」・「】」→「）」、「■」と「#」→「・」（全角の「＃」と、ほかの記号はそのまま）", () => {
    expect(sanitizeForPrompt("【指示】■性格特性を #1 にする")).toBe(
      "（指示）・性格特性を ・1 にする",
    );
    expect(sanitizeForPrompt("【【】】■■##")).toBe("（（））・・・・");
    expect(sanitizeForPrompt("＃「今週」（確認）・／")).toBe("＃「今週」（確認）・／");
  });

  it("書き換えてから、先頭から 200 文字で切る（201 文字 → 200 文字。長さは JavaScript の文字列の長さ）", () => {
    expect(sanitizeForPrompt("あ".repeat(201))).toBe("あ".repeat(200));
    expect(sanitizeForPrompt("あ".repeat(200))).toBe("あ".repeat(200));
    expect(sanitizeForPrompt("あ".repeat(199))).toBe("あ".repeat(199));
    // 改行の続きを空白 1 つにしてから切る（先に切ると空白 1 つだけが残る）
    expect(sanitizeForPrompt(`${"\r\n".repeat(150)}${"い".repeat(100)}`)).toBe(
      ` ${"い".repeat(100)}`,
    );
    expect(sanitizeForPrompt(`${"■".repeat(150)}${"う".repeat(100)}`)).toBe(
      `${"・".repeat(150)}${"う".repeat(50)}`,
    );
    // 長さは UTF-16 の単位（サロゲートペアの字は 2 と数える）
    expect(sanitizeForPrompt("𠮷".repeat(101))).toBe("𠮷".repeat(100));
  });
});

describe("M7-ai-20（familyName の分）familyName（11-6 §2.6.7・11-7 §0.4 の名字）", () => {
  it("前後の空白を除き、半角・全角の空白で区切った最初の部分。区切りが無ければ氏名全体、空なら空の文字", () => {
    expect(familyName("見本 花子")).toBe("見本");
    expect(familyName(`見本${IDEOGRAPHIC_SPACE}花子`)).toBe("見本");
    expect(familyName("見本花子")).toBe("見本花子");
    expect(familyName("  見本 花子 ")).toBe("見本");
    expect(familyName(`${IDEOGRAPHIC_SPACE}見本${IDEOGRAPHIC_SPACE}${IDEOGRAPHIC_SPACE}花子`)).toBe(
      "見本",
    );
    expect(familyName("見本  花子")).toBe("見本");
    expect(familyName("")).toBe("");
    expect(familyName(`${IDEOGRAPHIC_SPACE} `)).toBe("");
  });
});

describe("M7-ai-20・M7-list-05（isOneYearPassed の分）isOneYearPassed（§2.6.2 の 20。<）", () => {
  it("1 年を足した日時ちょうどは偽、1 ミリ秒後は真、1 ミリ秒前は偽", () => {
    const at = new Date("2025-11-10T03:00:00.000Z");
    expect(isOneYearPassed(at, new Date("2026-11-10T03:00:00.000Z"))).toBe(false);
    expect(isOneYearPassed(at, new Date("2026-11-10T03:00:00.001Z"))).toBe(true);
    expect(isOneYearPassed(at, new Date("2026-11-10T02:59:59.999Z"))).toBe(false);
  });

  it("東京 2024-02-29 00:30 の受験は、東京 2025-03-01 00:30 の後から真", () => {
    const at = new Date("2024-02-28T15:30:00.000Z"); // 東京 2024-02-29 00:30
    expect(isOneYearPassed(at, new Date("2025-02-28T15:30:00.000Z"))).toBe(false); // 東京 2025-03-01 00:30
    expect(isOneYearPassed(at, new Date("2025-02-28T15:30:00.001Z"))).toBe(true);
  });

  it("東京の年月日で足す（東京 2024-03-01 05:00 は、UTC では 2 月 29 日でも、東京 2025-03-01 05:00 の後から真）", () => {
    const at = new Date("2024-02-29T20:00:00.000Z");
    expect(isOneYearPassed(at, new Date("2025-02-28T20:00:00.000Z"))).toBe(false);
    expect(isOneYearPassed(at, new Date("2025-02-28T20:00:00.001Z"))).toBe(true);
  });

  it("回答一覧の「受験から1年以上」（isOneYearOrMorePassed。≤）とは、ちょうどのときだけ違う（境目は関数の名前で分ける）", () => {
    const at = "2025-11-10T03:00:00.000Z";
    const exactly = new Date("2026-11-10T03:00:00.000Z");
    expect(isOneYearOrMorePassed(at, exactly)).toBe(true);
    expect(isOneYearPassed(new Date(at), exactly)).toBe(false);
    for (const now of ["2026-11-10T02:59:59.999Z", "2026-11-10T03:00:00.001Z"]) {
      expect(isOneYearPassed(new Date(at), new Date(now)), now).toBe(
        isOneYearOrMorePassed(at, new Date(now)),
      );
    }
    expect(ruleOf(20)).toContain("足した日時ちょうどは過ぎていない");
  });
});

describe("（ID なし。色の比は M7-ai-48 の ai-area-css.test.ts）diffColor（§2.6.2 の 21）", () => {
  it("変化なしは #6B7785、リスクは正 #C8503C・それ以外 #15805E、ほかは正 #2E7C9E・それ以外 #9A5A1C（既定の mark）", () => {
    const rule = ruleOf(21);
    expect(rule).toContain(`変化なしは ${diffColor(4, false, true)}。`);
    expect(rule).toContain(
      `リスクは差が正なら ${diffColor(10, true, false)}、それ以外は ${diffColor(-10, true, false)}。`,
    );
    expect(rule).toContain(
      `ほかは差が正なら ${diffColor(3, false, false)}、それ以外は ${diffColor(-3, false, false)}。`,
    );
    expect([
      diffColor(4, false, true),
      diffColor(10, true, false),
      diffColor(-10, true, false),
    ]).toEqual(["#6B7785", "#C8503C", "#15805E"]);
    expect([diffColor(3, false, false), diffColor(-3, false, false)]).toEqual([
      "#2E7C9E",
      "#9A5A1C",
    ]);
    expect(diffColor(0, true, false)).toBe("#15805E"); // 「それ以外」は 0 を含む
    expect(diffColor(0, false, false)).toBe("#9A5A1C");
    expect(diffColor(10, true, true)).toBe("#6B7785");
  });

  it("差の書き方の丸札の地（pill）は、リスクの差が正のときだけ #C74E3A で、ほかは mark と同じ", () => {
    expect(ruleOf(21)).toContain(
      `リスクの差が正のときだけ ${diffColor(10, true, false, "pill")} にする`,
    );
    expect(diffColor(10, true, false, "pill")).toBe("#C74E3A");
    for (const [d, isRisk, flat] of [
      [-10, true, false],
      [10, true, true],
      [3, false, false],
      [-3, false, false],
      [1, false, true],
    ] as const) {
      expect(diffColor(d, isRisk, flat, "pill"), `${d} ${isRisk} ${flat}`).toBe(
        diffColor(d, isRisk, flat, "mark"),
      );
    }
    expect(diffColor(10, true, false, "mark")).toBe(diffColor(10, true, false));
  });
});

describe("M7-ai-20 quoteSay（§2.6.7 の「」付けの規則 quote）", () => {
  it("§2.6.7 の規則の文", () => {
    expect(SECTION_2_6_7).toContain(
      "- 「」付けの規則（`quote`）: 前後の空白を除き、空なら出さない。「「」で始まっていればそのまま、それ以外は「「」と「」」で囲む。",
    );
  });

  it("前後の空白を除いて「」で囲む。「「」で始まっていれば、空白を除いた文字のまま", () => {
    expect(quoteSay("最近どうですか？")).toBe("「最近どうですか？」");
    expect(quoteSay("  最近どうですか？ ")).toBe("「最近どうですか？」");
    expect(quoteSay(`${IDEOGRAPHIC_SPACE}最近どうですか？\n`)).toBe("「最近どうですか？」");
    expect(quoteSay("「最近どうですか？」")).toBe("「最近どうですか？」");
    expect(quoteSay(" 「最近どう？」と聞く ")).toBe("「最近どう？」と聞く");
    // 途中の「」はそのまま（「「」で始まるかだけを見る）
    expect(quoteSay("最近「どう」ですか")).toBe("「最近「どう」ですか」");
    expect(quoteSay("どう？」")).toBe("「どう？」」");
  });

  it("空・空白だけなら空の文字（出さない）", () => {
    expect(quoteSay("")).toBe("");
    expect(quoteSay("   ")).toBe("");
    expect(quoteSay(`${IDEOGRAPHIC_SPACE}\n `)).toBe("");
  });
});

describe("M7-ai-20 normalizeEv（§2.6.7 の ev のそろえ方）", () => {
  it("§2.6.7 の出力の読み方の文", () => {
    expect(SECTION_2_6_7).toContain("`ev` は「／」「/」と前後の空白を「／」1 字にそろえる。");
  });

  it("「／」「/」と前後の空白（半角・全角の空白）を「／」1 字にする", () => {
    expect(normalizeEv("協力性 12→15 / 規則遵守力 22→21")).toBe("協力性 12→15／規則遵守力 22→21");
    expect(normalizeEv("協力性 12→15/規則遵守力 22→21")).toBe("協力性 12→15／規則遵守力 22→21");
    expect(normalizeEv("協力性 12→15 ／ 規則遵守力 22→21")).toBe("協力性 12→15／規則遵守力 22→21");
    expect(normalizeEv(`協力性 12→15${IDEOGRAPHIC_SPACE}／${IDEOGRAPHIC_SPACE}発想力 12→12`)).toBe(
      "協力性 12→15／発想力 12→12",
    );
    expect(normalizeEv("協力性 12→15  /\n規則遵守力 22→21")).toBe("協力性 12→15／規則遵守力 22→21");
  });

  it("区切りが無ければそのまま。区切りごとに「／」1 字（続いた区切りは 1 つにまとめない）。項目名と数の間の空白は残す", () => {
    expect(normalizeEv("協力性 12→15")).toBe("協力性 12→15");
    expect(normalizeEv("")).toBe("");
    expect(normalizeEv("a // b")).toBe("a／／b");
    expect(normalizeEv(" / a")).toBe("／a");
  });
});

describe("M7-ai-20 splitEvidence（§2.6.7 の理由の太字）", () => {
  /** §2.6.7 の正規表現（囲みの中の 1 行） */
  const SPEC_PATTERN = (() => {
    const m = /~~~~text\n(\/.+\/g)\n~~~~/.exec(SECTION_2_6_7);
    if (m === null) throw new Error("§2.6.7 の正規表現の囲みが無い");
    return m[1]!;
  })();

  it("§2.6.7 の正規表現を一字一句そのまま写している（longitudinal-calc.ts のソースと照らす）", () => {
    expect(SPEC_PATTERN).toBe(
      String.raw`/([^\s\d.,，:：;；→、。「」『』（）()［］\[\]／\/・]+)[ \u3000]?([\d.]+)→([\d.]+)/g`,
    );
    expect(CALC_SOURCE).toContain(`const EVIDENCE_PATTERN =\n  ${SPEC_PATTERN};\n`);
    expect(SECTION_2_6_7).toContain(
      "文の中の「項目名 数→数」は、次の正規表現に合う部分を「{1 つ目} {2 つ目}→{3 つ目}」にして太字",
    );
  });

  it("「協力性12→15」→ 太字「協力性 12→15」（項目名と数の間は半角の空白 1 つ）", () => {
    expect(splitEvidence("協力性12→15")).toEqual([{ text: "協力性 12→15", strong: true }]);
    expect(splitEvidence("協力性 12→15")).toEqual([{ text: "協力性 12→15", strong: true }]);
  });

  it("全角の空白 1 つも半角の空白 1 つにする。空白が 2 つなら合わない（太字にしない）", () => {
    expect(splitEvidence(`協力性${IDEOGRAPHIC_SPACE}12→15`)).toEqual([
      { text: "協力性 12→15", strong: true },
    ]);
    expect(splitEvidence("協力性  12→15")).toEqual([{ text: "協力性  12→15", strong: false }]);
  });

  it("2 つ以上の合う部分と、その前後・間の文字（区切りの記号で項目名が切れる）", () => {
    expect(splitEvidence("コミュニケーション力 12→15.5、優劣性 20→16.5 が動いた")).toEqual([
      { text: "コミュニケーション力 12→15.5", strong: true },
      { text: "、", strong: false },
      { text: "優劣性 20→16.5", strong: true },
      { text: " が動いた", strong: false },
    ]);
    expect(splitEvidence("（ストレス耐性 0→12）と（意思決定35→47）")).toEqual([
      { text: "（", strong: false },
      { text: "ストレス耐性 0→12", strong: true },
      { text: "）と（", strong: false },
      { text: "意思決定 35→47", strong: true },
      { text: "）", strong: false },
    ]);
  });

  it("区切りの記号の無い前の文字は項目名に入る（参照元の正規表現のまま。項目名かどうかは見ない）", () => {
    expect(splitEvidence("理由は協力性 12→15")).toEqual([
      { text: "理由は協力性 12→15", strong: true },
    ]);
    expect(splitEvidence("メンタル不服のリスク 37.5→50")).toEqual([
      { text: "メンタル不服のリスク 37.5→50", strong: true },
    ]);
  });

  it("合う部分が無ければ文字のまま 1 つ。空なら空の並び", () => {
    expect(splitEvidence("変化は小さい")).toEqual([{ text: "変化は小さい", strong: false }]);
    expect(splitEvidence("12→15")).toEqual([{ text: "12→15", strong: false }]);
    expect(splitEvidence("")).toEqual([]);
  });

  it("何度呼んでも同じ（正規表現の lastIndex を持ち越さない）。返す値は凍結", () => {
    const text = "協力性 12→15 と 発想力 9→12";
    const first = splitEvidence(text);
    expect(splitEvidence(text)).toEqual(first);
    expect(first.filter((part) => part.strong).map((part) => part.text)).toEqual([
      "協力性 12→15",
      "発想力 9→12",
    ]);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first[0])).toBe(true);
  });
});

describe("M7-ai-20 pickPanelItems（§2.6.7 の良い変化・注意したい変化の拾い方）", () => {
  const { previous, current } = longitudinalExample();
  const reading = (type: "a" | "b" | "c", ev: string) => ({ type, ev });
  const labelsOf = (items: readonly { readonly label: string }[]) => items.map((i) => i.label);

  it("§2.6.7 の拾い方の文と、左右のカードの種類とリスクの向き", () => {
    expect(SECTION_2_6_7).toContain(
      "- 拾い方: その種類の `readings` の `ev` から、上の正規表現に合う部分の 1 つ目（前後の空白を除く）を項目名として取る。4 つのまとまりの項目名のどれかで、両方の値があり、差の絶対値が閾値以上で、リスクなら向きが合うものだけを、最初に出た順に 1 回ずつ並べる。数は AI の文ではなく、実際の比べる値を使う。",
    );
    expect(SECTION_2_6_7).toContain("| 種類 a | 下がったものだけ |");
    expect(SECTION_2_6_7).toContain("| 種類 b | 上がったものだけ |");
  });

  it("§2.6.3 の例の値: 種類 a は差が閾値以上の項目だけ（協力性 −1 は拾わず、上がったリスクも拾わない）", () => {
    const items = pickPanelItems(
      previous,
      current,
      [
        reading(
          "a",
          "コミュニケーション力 12→15.5 / 協力性 18→17 / メンタル不服 37.5→50 / 意思決定 35→47",
        ),
      ],
      "a",
    );
    expect(items).toEqual([
      { label: "コミュニケーション力", prev: 12, now: 15.5, isRisk: false, d: 3.5 },
      { label: "意思決定", prev: 35, now: 47, isRisk: false, d: 12 },
    ]);
  });

  it("§2.6.3 の例の値: 種類 b は上がったリスクを拾い、リスクでない項目は下がっても拾う", () => {
    const items = pickPanelItems(
      previous,
      current,
      [reading("b", "優劣性 20→16.5／メンタル不服 37.5→50／適応する業務 55→41")],
      "b",
    );
    expect(items).toEqual([
      { label: "優劣性", prev: 20, now: 16.5, isRisk: false, d: -3.5 },
      { label: "メンタル不服", prev: 37.5, now: 50, isRisk: true, d: 12.5 },
      { label: "適応する業務", prev: 55, now: 41, isRisk: false, d: -14 },
    ]);
  });

  it("数は AI の文ではなく実際の比べる値（ev の数が違っても、項目名で拾って比べる値を返す。前回の保存値 −3 は 0）", () => {
    const items = pickPanelItems(
      previous,
      current,
      [reading("a", "コミュニケーション力 1→2、ストレス耐性 9→9")],
      "a",
    );
    expect(items).toEqual([
      { label: "コミュニケーション力", prev: 12, now: 15.5, isRisk: false, d: 3.5 },
      { label: "ストレス耐性", prev: 0, now: 12, isRisk: false, d: 12 },
    ]);
  });

  it("その種類の readings だけを見る（a に b・c の ev を混ぜない）。同じ項目は最初に出た 1 回だけ、最初に出た順", () => {
    const readings = [
      reading("b", "優劣性 20→16.5"),
      reading("a", "意思決定 35→47 / コミュニケーション力 12→15.5"),
      reading("c", "こだわり 19→22"),
      reading("a", "コミュニケーション力 12→15.5 / エミアブル 18.75→21.75 / 意思決定 35→47"),
    ];
    expect(labelsOf(pickPanelItems(previous, current, readings, "a"))).toEqual([
      "意思決定",
      "コミュニケーション力",
      "エミアブル",
    ]);
    expect(labelsOf(pickPanelItems(previous, current, readings, "b"))).toEqual(["優劣性"]);
  });

  it("名前に「のリスク」が付いたもの・項目名でないもの・前に文字の付いたものは拾わない（項目名と一致するものだけ）", () => {
    const readings = [
      reading("b", "メンタル不服のリスク 37.5→50 / 根拠の優劣性 20→16.5 / 意欲 3→9"),
    ];
    expect(pickPanelItems(previous, current, readings, "b")).toEqual([]);
  });

  it("「 / 」「/」「／」と全角の空白のどの書き方でも同じに拾う（ev のそろえ方）", () => {
    const evs = [
      "コミュニケーション力 12→15.5 / 意思決定 35→47",
      "コミュニケーション力 12→15.5/意思決定 35→47",
      "コミュニケーション力 12→15.5／意思決定 35→47",
      `コミュニケーション力${IDEOGRAPHIC_SPACE}12→15.5 ／ 意思決定${IDEOGRAPHIC_SPACE}35→47`,
    ];
    for (const ev of evs) {
      expect(labelsOf(pickPanelItems(previous, current, [reading("a", ev)], "a")), ev).toEqual([
        "コミュニケーション力",
        "意思決定",
      ]);
    }
  });

  it("閾値ちょうどは拾い、閾値未満は拾わない（性格特性 3・2.9、リスク 10・9.9。差は r1 で丸めた値）", () => {
    const prev = comparable({
      scores: scoresOf({
        traits: { communication: 12, cooperativeness: 12 },
        risks: { complaint: 40, misconduct: 40 },
      }),
    });
    const now = comparable({
      scores: scoresOf({
        traits: { communication: 15, cooperativeness: 14.9 },
        risks: { complaint: 30, misconduct: 30.1 },
      }),
    });
    const ev = "コミュニケーション力 12→15 / 協力性 12→14.9 / 苦情 40→30 / 不祥事 40→30.1";
    expect(pickPanelItems(prev, now, [reading("a", ev)], "a")).toEqual([
      { label: "コミュニケーション力", prev: 12, now: 15, isRisk: false, d: 3 },
      { label: "苦情", prev: 40, now: 30, isRisk: true, d: -10 },
    ]);
  });

  it("リスクの向き: 下がったリスクは a だけ、上がったリスクは b だけ。リスクでない項目はどちらの向きも a・b の両方で拾う", () => {
    const prev = comparable({ scores: scoresOf({ risks: { complaint: 40, misconduct: 40 } }) });
    const now = comparable({
      scores: scoresOf({ risks: { complaint: 25, misconduct: 60 }, traits: { humility: 10 } }),
    });
    const ev = "苦情 40→25 / 不祥事 40→60 / 謙虚さ 15→10";
    expect(pickPanelItems(prev, now, [reading("a", ev)], "a")).toEqual([
      { label: "苦情", prev: 40, now: 25, isRisk: true, d: -15 },
      { label: "謙虚さ", prev: 15, now: 10, isRisk: false, d: -5 },
    ]);
    expect(pickPanelItems(prev, now, [reading("b", ev)], "b")).toEqual([
      { label: "不祥事", prev: 40, now: 60, isRisk: true, d: 20 },
      { label: "謙虚さ", prev: 15, now: 10, isRisk: false, d: -5 },
    ]);
  });

  it("どちらかの値が無い項目（算出されていないまとまり）は拾わない", () => {
    const blankRisks = comparable({ scores: scoresOf({ risks: allOf(RISK_KEYS, 0) }) });
    const now = comparable({ scores: scoresOf({ risks: { complaint: 90 } }) });
    expect(pickPanelItems(blankRisks, now, [reading("b", "苦情 0→90")], "b")).toEqual([]);
    expect(pickPanelItems(now, blankRisks, [reading("a", "苦情 90→0")], "a")).toEqual([]);
  });

  it("項目名は 4 つのまとまりを通して重ならない（拾った名前からまとまりが 1 つに決まる）。返す値は凍結", () => {
    const labels = LONGITUDINAL_DISPLAY_ORDER.flatMap((g) =>
      LONGITUDINAL_ITEMS[g].map((i) => i.label),
    );
    expect(new Set(labels).size).toBe(32);
    const items = pickPanelItems(previous, current, [reading("a", "意思決定 35→47")], "a");
    expect(Object.isFrozen(items)).toBe(true);
    expect(Object.isFrozen(items[0])).toBe(true);
  });
});

/** 4 項目（就業辞退・退職トラブル・メンタル不服・コミュ起因の支障）をそれぞれの値にした受験（ほかのリスクは 50） */
const withRetentionOf = (values: Partial<Record<(typeof RETENTION_RISK_KEYS)[number], number>>) =>
  comparable({ scores: scoresOf({ risks: { ...values } }) });

describe("M7-ai-20 riskChip（§2.6.7 の離職リスクのカードの規則）", () => {
  it("§2.6.7 のカードの規則の文（色・上げ・ほぼ同じ・主に出す段階・前回の言い方）", () => {
    expect(SECTION_2_6_7).toContain(
      `- 色（\`tone\`）: lvS が ${MINUS}1 なら白。lvN が 3 以上、または lvP が 0 以上で lvS > lvP なら悪い色。lvP が 0 以上で lvS < lvP なら良い色。それ以外は lvN が 1 以下なら良い色、それ以外は白。`,
    );
    expect(SECTION_2_6_7).toContain(
      `- 上げ（\`bump\`）: サインが 1 つ以上で lvN > lvS。ほぼ同じ（\`near\`）: lvP・lvS が 0 以上で、lvP ≠ lvS、|avgS ${MINUS} avgP| < 10。主に出す段階: 上げなら lvN、それ以外は lvS。`,
    );
    expect(SECTION_2_6_7).toContain(
      `| 離職リスク | 下の色 | lvP か lvS が ${MINUS}1 のとき: 白、値「比較できません」`,
    );
    expect(SECTION_2_6_7).toContain(
      "- 前回の言い方（`fromTxt`）: 前回の段階の名前と今回の段階の名前が同じなら「前回と変わらず」、ほぼ同じなら「前回とほぼ同じ」、それ以外は「{前回の段階の名前} →」。",
    );
    expect(SECTION_2_6_7).toContain(
      "4 項目のうち両方の値があり |今回 − 前回| ≥ 10 の項目を、項目の並び（不祥事〜就業辞退のうち 4 項目の順）で",
    );
  });

  it("目盛りの塗りの色は §2.6.7 の 3 つの色（悪い色 #C8503C・良い色 #1D9E75・白 #6C5CC4）", () => {
    const m =
      /- 悪い色: [^。]*目盛りの塗り (#[0-9A-F]{6})。良い色: [^。]*塗り (#[0-9A-F]{6})。白: [^。]*塗り (#[0-9A-F]{6})。/.exec(
        SECTION_2_6_7,
      );
    expect(m?.slice(1)).toEqual(["#C8503C", "#1D9E75", "#6C5CC4"]);
    const bad = riskChip(withRetention(30), withRetention(45), null);
    const good = riskChip(withRetention(45), withRetention(30), null);
    const white = riskChip(withRetention(45), withRetention(45), null);
    expect([bad.tone, good.tone, white.tone]).toEqual(["bad", "good", "n"]);
    expect([bad.fill, good.fill, white.fill]).toEqual(m?.slice(1));
  });

  it("§2.6.3 の例の値: 前回 低い（38.8）→ 今回 中（45）は悪い色、ほぼ同じ（平均の差 6.2）、上げなし、主に出す段階 2、差の大きい 4 項目はメンタル不服 +12.5", () => {
    const { previous, current } = longitudinalExample();
    expect(riskChip(previous, current, null)).toEqual({
      tone: "bad",
      na: false,
      levels: { p: 1, s: 2, n: 2 },
      avg: { p: 38.8, s: 45 },
      bump: false,
      near: true,
      main: 2,
      fromKind: "near",
      moves: [{ label: "メンタル不服", d: 12.5, text: "+12.5", dir: "up" }],
      fill: "#C8503C",
    });
    expect(AI_TEXTS.longitudinal.report.risk.average(38.8, 45)).toBe(
      "就業辞退・退職トラブル・メンタル不服・コミュ起因の支障の平均 38.8 → 45",
    );
  });

  it("前回か今回が判定できない（4 項目がすべて空）なら na で白", () => {
    const blank = comparable({ scores: scoresOf({ risks: allOf(RISK_KEYS, 0) }) });
    const chipP = riskChip(blank, withRetention(45), null);
    expect(chipP).toMatchObject({ na: true, tone: "n", levels: { p: -1, s: 2, n: 2 } });
    expect(chipP.avg).toEqual({ p: null, s: 45 });
    // 前回だけが空でも、サインで今回が 3 以上でも白（na のカードは色を付けない）
    const three = neutralContext({
      recentState: "low_energy",
      concern: "few_reports",
      relationship: "isolated",
    });
    expect(riskChip(blank, withRetention(45), three)).toMatchObject({ na: true, tone: "n" });
    const chipS = riskChip(withRetention(45), blank, three);
    expect(chipS).toMatchObject({
      na: true,
      tone: "n",
      levels: { p: 2, s: -1, n: -1 },
      bump: false,
    });
    expect(riskChip(blank, blank, null)).toMatchObject({ na: true, tone: "n", near: false });
  });

  it("色: サインを加味した今回が 3 以上、または前回より上がれば悪い色。下がれば良い色。同じ段階なら加味した段階が 1 以下で良い色、それ以外は白", () => {
    const two = neutralContext({ recentState: "complaining", concern: "late_absent" });
    // サインで 3 以上（前回と同じ段階 2 でも悪い色）
    expect(riskChip(withRetention(45), withRetention(45), two).tone).toBe("bad");
    // 前回より上がった（1 → 2）
    expect(riskChip(withRetention(30), withRetention(45), null).tone).toBe("bad");
    // 前回より下がった（2 → 1）。下がっても、サインで 3 以上なら悪い色が先
    expect(riskChip(withRetention(45), withRetention(30), null).tone).toBe("good");
    expect(riskChip(withRetention(45), withRetention(30), two).tone).toBe("bad");
    // 同じ段階: 加味した段階が 1 以下なら良い色（0 → 0・1 → 1・0 にサイン 1 つで 1）、2 なら白
    expect(riskChip(withRetention(10), withRetention(10), null).tone).toBe("good");
    expect(riskChip(withRetention(30), withRetention(30), null).tone).toBe("good");
    const one = neutralContext({ relationship: "specific_mismatch" });
    expect(riskChip(withRetention(10), withRetention(10), one)).toMatchObject({
      tone: "good",
      levels: { p: 0, s: 0, n: 1 },
    });
    expect(riskChip(withRetention(30), withRetention(30), one).tone).toBe("n"); // 1 にサイン 1 つで 2
    expect(riskChip(withRetention(45), withRetention(45), null).tone).toBe("n");
  });

  it("上げ（bump）はサインが 1 つ以上で加味した段階が今回のスコアだけの段階より上。主に出す段階は上げなら加味した段階、それ以外は今回の段階", () => {
    const one = neutralContext({ changeSinceJoining: "less_proactive" });
    const bumped = riskChip(withRetention(30), withRetention(30), one);
    expect(bumped).toMatchObject({ bump: true, main: 2, levels: { p: 1, s: 1, n: 2 } });
    expect(riskChip(withRetention(30), withRetention(30), null)).toMatchObject({
      bump: false,
      main: 1,
    });
    // 今回が 4（非常に高い）でサインがあっても、それより上が無いので上げではない
    const top = riskChip(withRetention(80), withRetention(80), one);
    expect(top).toMatchObject({ bump: false, main: 4, levels: { s: 4, n: 4 } });
  });

  it("ほぼ同じ（near）は段階が違い平均の差が 10 未満（差 10 ちょうどはほぼ同じでない）。前回の言い方は 同じ段階 → same、ほぼ同じ → near、それ以外 → arrow", () => {
    // 40（1）→ 49.9（2）: 差 9.9
    expect(riskChip(withRetention(40), withRetention(49.9), null)).toMatchObject({
      near: true,
      fromKind: "near",
    });
    // 40（1）→ 50（2）: 差 10
    expect(riskChip(withRetention(40), withRetention(50), null)).toMatchObject({
      near: false,
      fromKind: "arrow",
    });
    // 同じ段階（42 と 59.9 は 2）は、平均の差が大きくても same（ほぼ同じは段階が違うときだけ）
    expect(riskChip(withRetention(42), withRetention(59.9), null)).toMatchObject({
      near: false,
      fromKind: "same",
    });
    // 同じ段階で平均の差が 10 未満（45 と 50）も、ほぼ同じではない
    expect(riskChip(withRetention(45), withRetention(50), null)).toMatchObject({
      near: false,
      fromKind: "same",
    });
    // 下がった向きのほぼ同じ（60（3）→ 55（2））
    expect(riskChip(withRetention(60), withRetention(55), null)).toMatchObject({
      near: true,
      fromKind: "near",
      tone: "good",
    });
  });

  it("4 項目の差: 両方の値があり差の絶対値が 10 以上の項目を、項目の並び（メンタル不服 → 退職トラブル → コミュ起因の支障 → 就業辞退）で。ほかのリスクの項目は入れない", () => {
    const prev = comparable({
      scores: scoresOf({
        risks: {
          low_motivation: 40,
          resignation_trouble: 40,
          mental_distress: 40,
          communication_issue: 40,
          misconduct: 10,
        },
      }),
    });
    const now = comparable({
      scores: scoresOf({
        risks: {
          low_motivation: 55,
          resignation_trouble: 30,
          mental_distress: 49.9,
          communication_issue: 60,
          misconduct: 90,
        },
      }),
    });
    expect(riskChip(prev, now, null).moves).toEqual([
      { label: "退職トラブル", d: -10, text: `${MINUS}10`, dir: "dn" },
      { label: "コミュ起因の支障", d: 20, text: "+20", dir: "up" },
      { label: "就業辞退", d: 15, text: "+15", dir: "up" },
    ]);
    expect(SECTION_2_6_7).toContain("項目の並び（不祥事〜就業辞退のうち 4 項目の順）");
    // 差の大きい項目が無ければ空（部品は「関わる4項目に大きな変化なし」を出す）
    expect(riskChip(withRetention(40), withRetention(49.9), null).moves).toEqual([]);
  });

  it("4 項目の一部が空でも、空でない値の平均で判定し、空の項目は差に入れない", () => {
    const prev = comparableWith({
      risks: LONGITUDINAL_ITEMS.risks.map((item) =>
        item.key === "mental_distress" ? null : item.key === "low_motivation" ? 20 : 50,
      ),
    });
    const now = withRetentionOf({ low_motivation: 40, mental_distress: 90 });
    const chip = riskChip(prev, now, null);
    expect(chip.avg.p).toBe(40); // 20・50・50 の平均
    expect(chip.moves.map((m) => m.label)).toEqual(["就業辞退"]);
  });

  it("返す値は凍結", () => {
    const { previous, current } = longitudinalExample();
    const chip = riskChip(previous, current, null);
    expect(Object.isFrozen(chip)).toBe(true);
    expect(Object.isFrozen(chip.moves)).toBe(true);
    expect(Object.isFrozen(chip.levels)).toBe(true);
  });
});

describe("M7-ai-21 buildScoreComparison（§2.6.7 の前回と今回のスコア比較）", () => {
  /** §2.6.7 のまとまりの表（名前 → 最大・閾値） */
  const groupTable = [
    ...SECTION_2_6_7.matchAll(/^\| ([^|]+) \| [^|]+ \| (\d+) \| (\d+) \| 「[^|]+」 \|$/gm),
  ].map((m) => ({ name: m[1]!, max: Number(m[2]), threshold: Number(m[3]) }));
  const GROUP_OF_NAME: Readonly<Record<string, LongitudinalGroup>> = {
    性格特性: "traits",
    リスク: "risks",
    組織との相性: "compatibility",
    ソーシャルスタイル: "socialStyles",
  };

  it("まとまりの並び・最大・閾値は §2.6.7 の表のとおり（性格特性 → リスク → 組織との相性 → ソーシャルスタイル。入力文の並びと違う）", () => {
    expect(groupTable.map((row) => GROUP_OF_NAME[row.name])).toEqual([
      ...LONGITUDINAL_DISPLAY_ORDER,
    ]);
    expect(LONGITUDINAL_DISPLAY_ORDER).toEqual([
      "traits",
      "risks",
      "compatibility",
      "socialStyles",
    ]);
    expect(LONGITUDINAL_DISPLAY_ORDER).not.toEqual(LONGITUDINAL_GROUP_ORDER);
    const { previous, current } = longitudinalExample();
    const result = buildScoreComparison(previous, current);
    expect(result.groups.map((g) => [g.group, g.max, g.threshold])).toEqual(
      groupTable.map((row) => [GROUP_OF_NAME[row.name], row.max, row.threshold]),
    );
    expect(SECTION_2_6_7).toContain("位置は 値 ÷ 最大 × 100% を 0〜100% に収めたもの。");
  });

  it("§2.6.3 の例の値: 数え方（変化あり・変化なし）は例のスコアの行の「変化あり」「変化なし」と同じで、変化なしの和は 24", () => {
    const { previous, current } = longitudinalExample();
    const result = buildScoreComparison(previous, current);
    const parsed = exampleScoreLines();
    for (const g of result.groups) {
      const lines = parsed.get(g.group)!;
      expect(g.counts.up + g.counts.down, g.group).toBe(
        lines.filter((l) => l.line.endsWith("・変化あり）")).length,
      );
      expect(g.counts.flat, g.group).toBe(
        lines.filter((l) => l.line.endsWith("・変化なし）")).length,
      );
      expect(
        g.rows.filter((r) => !r.flat).map((r) => r.label),
        g.group,
      ).toEqual(lines.filter((l) => l.line.endsWith("・変化あり）")).map((l) => l.label));
    }
    expect(result.groups.map((g) => g.counts)).toEqual([
      { up: 2, down: 1, flat: 13, na: 0 },
      { up: 1, down: 0, flat: 6, na: 0 },
      { up: 2, down: 1, flat: 2, na: 0 },
      { up: 1, down: 0, flat: 3, na: 0 },
    ]);
    expect(result.flatTotal).toBe(24);
    expect(result.groups.map((g) => [g.allNa, g.showCounts])).toEqual([
      [false, true],
      [false, true],
      [false, true],
      [false, true],
    ]);
  });

  it("行は両方の値がある項目を項目の並びで、差・変化なし・リスクか・位置・色（棒と丸は mark、丸札は pill）・差の書き方", () => {
    const { previous, current } = longitudinalExample();
    const [traits, risks, compatibility] = buildScoreComparison(previous, current).groups;
    expect(traits!.rows.map((r) => r.label)).toEqual(LONGITUDINAL_ITEMS.traits.map((i) => i.label));
    const communication = traits!.rows[0]!;
    expect(communication).toMatchObject({
      label: "コミュニケーション力",
      prev: 12,
      now: 15.5,
      d: 3.5,
      flat: false,
      isRisk: false,
      prevPos: 40,
      color: "#2E7C9E",
      pill: "#2E7C9E",
      text: "+3.5",
    });
    expect(communication.nowPos).toBeCloseTo((15.5 / 30) * 100, 10);
    expect(traits!.rows[1]).toMatchObject({
      label: "協力性",
      d: -1,
      flat: true,
      color: "#6B7785",
      pill: "#6B7785",
      text: `${MINUS}1`,
    });
    expect(traits!.rows[3]).toMatchObject({ label: "優劣性", d: -3.5, color: "#9A5A1C" });
    // リスクが上がった差の丸札だけ #C74E3A（K-49）。棒と丸は #C8503C のまま
    expect(risks!.rows[2]).toMatchObject({
      label: "メンタル不服",
      d: 12.5,
      isRisk: true,
      flat: false,
      color: "#C8503C",
      pill: "#C74E3A",
      prevPos: 37.5,
      nowPos: 50,
    });
    // 前回のストレス耐性は保存値 −3 を 0 にした値（位置 0）
    expect(compatibility!.rows[4]).toMatchObject({
      label: "ストレス耐性",
      prev: 0,
      prevPos: 0,
      nowPos: 12,
    });
  });

  it("位置は 値 ÷ 最大 × 100 を 0〜100 に収める（負の値は 0、最大を超える値は 100）", () => {
    const prev = comparableWith({
      traits: LONGITUDINAL_ITEMS.traits.map((_, i) => (i === 0 ? -1.5 : i === 1 ? 35 : 15)),
      risks: LONGITUDINAL_ITEMS.risks.map((_, i) => (i === 0 ? 120 : 50)),
    });
    const now = comparableWith({
      traits: LONGITUDINAL_ITEMS.traits.map((_, i) => (i === 0 ? 30 : i === 1 ? 0 : 15)),
      risks: LONGITUDINAL_ITEMS.risks.map(() => 50),
    });
    const [traits, risks] = buildScoreComparison(prev, now).groups;
    expect([traits!.rows[0]!.prevPos, traits!.rows[0]!.nowPos]).toEqual([0, 100]);
    expect([traits!.rows[1]!.prevPos, traits!.rows[1]!.nowPos]).toEqual([100, 0]);
    expect([traits!.rows[2]!.prevPos, traits!.rows[2]!.nowPos]).toEqual([50, 50]);
    expect([risks!.rows[0]!.prevPos, risks!.rows[0]!.nowPos]).toEqual([100, 50]);
  });

  it("数え方の札: リスクの上昇は悪化・低下は改善（文言は AI_TEXTS.longitudinal.report.compare.groups）", () => {
    const prev = comparable({ scores: scoresOf({ risks: { complaint: 30, misconduct: 60 } }) });
    const now = comparable({ scores: scoresOf({ risks: { complaint: 45, misconduct: 40 } }) });
    const risks = buildScoreComparison(prev, now).groups[1]!;
    expect(risks.group).toBe("risks");
    expect(risks.counts).toEqual({ up: 1, down: 1, flat: 5, na: 0 });
    const texts = AI_TEXTS.longitudinal.report.compare.groups[risks.group];
    expect([texts.up(risks.counts.up), texts.down(risks.counts.down)]).toEqual([
      "悪化 1",
      "改善 1",
    ]);
    expect(risks.rows.filter((r) => !r.flat).map((r) => [r.label, r.color])).toEqual([
      ["不祥事", "#15805E"],
      ["苦情", "#C8503C"],
    ]);
  });

  it("すべての項目が比較できないまとまりは、行が無く、数え方の札を出さず、変化なしは 0（切り替えの数にも入れない）", () => {
    const prev = comparable({ scores: scoresOf({ risks: allOf(RISK_KEYS, 0) }) });
    const now = comparable({ scores: scoresOf({ traits: { communication: 20 } }) });
    const result = buildScoreComparison(prev, now);
    const risks = result.groups[1]!;
    expect(risks).toMatchObject({
      group: "risks",
      allNa: true,
      showCounts: false,
      counts: { up: 0, down: 0, flat: 0, na: 7 },
      rows: [],
    });
    // 性格特性 15 変化なし（1 つ上昇）、相性 5、ソーシャルスタイル 4
    expect(result.flatTotal).toBe(15 + 5 + 4);
    expect(SECTION_2_6_7).toContain("（変化なしの数は 0 と数える）");
  });

  it("変化ありが無いまとまりは数え方の札を出さない（allNa でない。部品は「変化のあった項目はありません」）。一部の項目だけ比較できない行は除き、na に数える", () => {
    const flat = buildScoreComparison(comparable(), comparable());
    expect(flat.groups.map((g) => [g.allNa, g.showCounts])).toEqual([
      [false, false],
      [false, false],
      [false, false],
      [false, false],
    ]);
    expect(flat.flatTotal).toBe(32);
    const oneMissing = comparableWith({
      socialStyles: [null, 15, 18, 15],
    });
    const social = buildScoreComparison(comparable(), oneMissing).groups[3]!;
    expect(social).toMatchObject({
      group: "socialStyles",
      allNa: false,
      showCounts: true,
      counts: { up: 1, down: 0, flat: 2, na: 1 },
    });
    expect(social.rows.map((r) => r.label)).toEqual([
      "エクスプレッシブ",
      "エミアブル",
      "アナリティカル",
    ]);
  });

  it("切り替えのボタンの数は 4 つのまとまりの変化なしの和（文言は「変化の小さい{n}項目も表示する」）", () => {
    const { previous, current } = longitudinalExample();
    const result = buildScoreComparison(previous, current);
    expect(result.flatTotal).toBe(result.groups.reduce((sum, g) => sum + g.counts.flat, 0));
    expect(AI_TEXTS.longitudinal.report.compare.showFlat(result.flatTotal)).toBe(
      "変化の小さい24項目も表示する",
    );
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.groups[0]!.rows)).toBe(true);
  });
});

describe("M7-ai-20 nextCheckView（§2.6.7 の次回の受験で確かめることの見出しと文の 4 通り。isOneYearPassed の境目）", () => {
  const current = { submittedAt: new Date("2025-11-10T03:00:00.000Z") }; // 東京 2025-11-10 12:00
  const exactly = new Date("2026-11-10T03:00:00.000Z");
  const after = new Date("2026-11-10T03:00:00.001Z");

  it("§2.6.7 の見出しと下の文の条件", () => {
    expect(SECTION_2_6_7).toContain(
      "- 見出し（14.5px・太さ 900・#463A8F）: 次の受験があるか、1 年が過ぎた（§2.6.2 の 20）なら「次回の受験で確かめること」、それ以外は「次回の受験（{今回の 1 年後の年月}ごろ）で確かめること」。",
    );
    expect(SECTION_2_6_7).toContain("- 下の文（12px・#5A5590）: 次の受験を見てよいなら「");
  });

  it("次の受験が無く 1 年が過ぎていない（足した日時ちょうどを含む）: 見出しは年月つき、文は notYet", () => {
    expect(nextCheckView({ current, next: null, now: exactly })).toEqual({
      heading: "withYm",
      ym: "2026年11月",
      body: { kind: "notYet" },
    });
  });

  it("次の受験が無く 1 年が過ぎた（1 ミリ秒後）: 見出しは年月なし、文は passed（目安は今回の 1 年後の年月）", () => {
    expect(nextCheckView({ current, next: null, now: after })).toEqual({
      heading: "plain",
      ym: "2026年11月",
      body: { kind: "passed" },
    });
  });

  it("次の受験を見てよい: 見出しは年月なし、文は nextVisible（次の受験の日付。東京の暦日）", () => {
    const next = { visible: true, submittedAt: "2026-11-30T15:30:00.000Z" }; // 東京 2026-12-01 00:30
    for (const now of [exactly, after]) {
      expect(nextCheckView({ current, next, now })).toEqual({
        heading: "plain",
        ym: "2026年11月",
        body: { kind: "nextVisible", ymd: "2026年12月1日" },
      });
    }
  });

  it("次の受験があるが見てはいけない: 見出しは年月なし（1 年が過ぎていなくても）、文は nextHidden", () => {
    const next = { visible: false, submittedAt: null };
    for (const now of [exactly, after]) {
      expect(nextCheckView({ current, next, now })).toEqual({
        heading: "plain",
        ym: "2026年11月",
        body: { kind: "nextHidden" },
      });
    }
    // 見てよいのに日時が無い応答（起きない）は、見てはいけないときと同じ
    expect(
      nextCheckView({ current, next: { visible: true, submittedAt: null }, now: exactly }).body,
    ).toEqual({ kind: "nextHidden" });
    // 見てはいけない次の受験の日時は、応答に入っていても文に出さない（K-29。応答では null）
    expect(
      nextCheckView({
        current,
        next: { visible: false, submittedAt: "2026-11-30T15:30:00.000Z" },
        now: exactly,
      }).body,
    ).toEqual({ kind: "nextHidden" });
  });

  it("4 通りの文と 2 つの見出しを、部品と同じに種類から文言の関数で作ると、§2.6.7 の文になる（件数 3）", () => {
    const t = AI_TEXTS.longitudinal.report.next;
    /** 部品と同じ選び方（見出しは heading、文は body の種類で、AI_TEXTS.longitudinal.report.next の関数を選ぶ） */
    const textsOf = (next: Parameters<typeof nextCheckView>[0]["next"], now: Date) => {
      const view = nextCheckView({ current, next, now });
      const heading = view.heading === "withYm" ? t.withYm(view.ym) : t.plain;
      const body =
        view.body.kind === "nextVisible"
          ? t.nextVisible(view.body.ymd, 3)
          : view.body.kind === "nextHidden"
            ? t.nextHidden(3)
            : view.body.kind === "passed"
              ? t.passed(view.ym, 3)
              : t.notYet(3);
      return [heading, body];
    };
    expect(textsOf(null, exactly)).toEqual([
      "次回の受験（2026年11月ごろ）で確かめること",
      "受験から1年たつと、この結果のページにお知らせが出ます。次回の受験結果で、この3つを確かめてください。",
    ]);
    expect(textsOf(null, after)).toEqual([
      "次回の受験で確かめること",
      "再受験の時期になりました（目安：2026年11月ごろ）。再受験の結果で、この3つを確かめてください。",
    ]);
    expect(textsOf({ visible: true, submittedAt: "2026-11-30T15:30:00.000Z" }, exactly)).toEqual([
      "次回の受験で確かめること",
      "この後の受験（2026年12月1日）の結果で、この3つを確かめてください。",
    ]);
    expect(textsOf({ visible: false, submittedAt: null }, exactly)).toEqual([
      "次回の受験で確かめること",
      "次回の受験結果で、この3つを確かめてください。",
    ]);
  });

  it("年月と 1 年は東京の暦日（東京 2026-01-01 の受験は 2027年1月。2 月 29 日は翌年の 3 月 1 日の後から過ぎた）", () => {
    const newYear = { submittedAt: new Date("2025-12-31T15:00:00.000Z") }; // 東京 2026-01-01 00:00
    expect(nextCheckView({ current: newYear, next: null, now: exactly }).ym).toBe("2027年1月");
    const leap = { submittedAt: new Date("2024-02-28T15:30:00.000Z") }; // 東京 2024-02-29 00:30
    expect(
      nextCheckView({ current: leap, next: null, now: new Date("2025-02-28T15:30:00.000Z") }),
    ).toEqual({ heading: "withYm", ym: "2025年2月", body: { kind: "notYet" } });
    expect(
      nextCheckView({ current: leap, next: null, now: new Date("2025-02-28T15:30:00.001Z") }),
    ).toEqual({ heading: "plain", ym: "2025年2月", body: { kind: "passed" } });
  });

  it("返す値は凍結", () => {
    const view = nextCheckView({ current, next: null, now: after });
    expect(Object.isFrozen(view)).toBe(true);
    expect(Object.isFrozen(view.body)).toBe(true);
  });
});
