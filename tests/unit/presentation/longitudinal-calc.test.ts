// M7-ai-09〜13（11-6 §5.1）: 経年比較の機械的な計算 lib/presentation/longitudinal-calc.ts（11-6 §2.6.2 の規則 1〜21・§3.7.5）。
// M7-ai-20 のうち familyName と isOneYearPassed の境目の分（ほかの表示の関数と次回の文は PR-7.11b）、M7-list-05 のうち 11-6 の
// isOneYearPassed（<）の分（isOneYearOrMorePassed（≤）は result-list-view.test.ts、addOneYearInTokyo は utils/tokyo-time.test.ts）。
// 項目の並び・名前・閾値、離職リスクの段階の名前と 4 項目、信頼係数の境目、現場のサインのコードは §2.6.2 の表と規則と §3.7.5 の塊を
// 読んで比べる。§2.6.3 の入力文の例（架空の値）の数（比べる値・差・変化あり／なし・変化の大きさ・離職リスクの平均と段階・受験日と
// 期間・信頼係数）が計算と同じになることも確かめる（入力文の組み立て buildLongitudinalUserText の M7-ai-14 は PR-7.11b）。
// 日時は Asia/Tokyo（UTC+9）で、実行環境の時間帯に左右されないこと
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  TRAINING_CONTEXT_ITEMS,
  TRAINING_CONTEXT_KEYS,
  type TrainingContext,
  type TrainingContextKey,
} from "@/lib/masters/training-context";
import {
  blankNoteText,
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
  LONGITUDINAL_GROUP_ORDER,
  LONGITUDINAL_ITEMS,
  LONGITUDINAL_THRESHOLD,
  LOW_TRUST,
  lowTrustText,
  monthsBetween,
  nextYearMonth,
  r1,
  RETENTION_RISK_KEYS,
  RISK_LEVEL_LABELS,
  riskAverage,
  riskLevel,
  signedText,
  spanText,
  spanWord,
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
const SECTION_2_6_3 = between(SPEC, "#### 2.6.3 ", "#### 2.6.4 ");
const SECTION_3_7_5 = between(SPEC, "#### 3.7.5 ", "#### 3.7.6 ");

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
  const block = /~~~~text\n([\s\S]+?)\n~~~~/.exec(SECTION_2_6_3)?.[1];
  if (block === undefined) throw new Error("§2.6.3 の入力文の例が無い");
  const lines = block.split("\n");
  const groupOfHeading: Readonly<Record<string, LongitudinalGroup>> = {
    性格特性: "traits",
    ソーシャルスタイル: "socialStyles",
    組織との相性: "compatibility",
    リスク: "risks",
  };

  /** まとまり → 行（項目名・前回・今回・差の書き方・変化あり／なし）。並びは例のまま */
  function scoreLines(): Map<
    LongitudinalGroup,
    Array<{ line: string; label: string; prev: number; now: number }>
  > {
    const map = new Map<
      LongitudinalGroup,
      Array<{ line: string; label: string; prev: number; now: number }>
    >();
    let group: LongitudinalGroup | null = null;
    for (const line of lines) {
      const heading = /^■(.+?)｜/.exec(line);
      if (heading !== null) {
        group = groupOfHeading[heading[1]!] ?? null;
        if (group === null) throw new Error(`知らないまとまり: ${line}`);
        map.set(group, []);
        continue;
      }
      const m = /^(\S+) ([\d.]+)→([\d.]+)（/.exec(line);
      if (group !== null && m !== null) {
        map.get(group)!.push({ line, label: m[1]!, prev: Number(m[2]), now: Number(m[3]) });
      }
    }
    return map;
  }

  /** 例の値の前回・今回（前回のストレス耐性は保存値 −3。例の注記のとおり） */
  function examples(): { prev: ComparableExam; now: ComparableExam } {
    expect(SECTION_2_6_3).toContain(
      "- 例の値: 前回の送信 2025-10-03・信頼係数 82.4、今回の送信 2026-10-20・信頼係数 76.2。前回のストレス耐性は保存値 −3 を 0 にしたもの（§2.6.2 の 1）。",
    );
    const parsed = scoreLines();
    const scoresAt = (side: "prev" | "now"): Scores => {
      const valuesOf = (group: LongitudinalGroup) =>
        Object.fromEntries(
          LONGITUDINAL_ITEMS[group].map((item, i) => [item.key, parsed.get(group)![i]![side]]),
        );
      const scores = {
        traits: valuesOf("traits"),
        socialStyles: valuesOf("socialStyles"),
        compatibility: valuesOf("compatibility"),
        risks: valuesOf("risks"),
      } as unknown as Scores;
      return side === "prev"
        ? { ...scores, compatibility: { ...scores.compatibility, stress_tolerance: -3 } }
        : scores;
    };
    return {
      prev: toComparableExam(
        examDto({
          submittedAt: tokyo(2025, 10, 3).toISOString(),
          reliability: 82.4,
          scores: scoresAt("prev"),
        }),
      ),
      now: toComparableExam(
        examDto({
          submittedAt: tokyo(2026, 10, 20).toISOString(),
          reliability: 76.2,
          scores: scoresAt("now"),
        }),
      ),
    };
  }

  it("まとまりの並びは入力文の並び（LONGITUDINAL_GROUP_ORDER）、項目名は LONGITUDINAL_ITEMS の順", () => {
    const parsed = scoreLines();
    expect([...parsed.keys()]).toEqual([...LONGITUDINAL_GROUP_ORDER]);
    for (const group of LONGITUDINAL_GROUP_ORDER) {
      expect(
        parsed.get(group)!.map((l) => l.label),
        group,
      ).toEqual(LONGITUDINAL_ITEMS[group].map((item) => item.label));
    }
  });

  it("各行の比べる値・差の書き方・変化あり／なし（負の保存値は 0）", () => {
    const { prev, now } = examples();
    const parsed = scoreLines();
    for (const group of LONGITUDINAL_GROUP_ORDER) {
      const rows = compareRows(prev, now, group);
      rows.forEach((r, i) => {
        const d = diffOf(r)!;
        const changed = tally([r], LONGITUDINAL_THRESHOLD[group]).flat === 0;
        expect(
          `${r.label} ${valueText(r.prev)}→${valueText(r.now)}（${signedText(d)}・${changed ? "変化あり" : "変化なし"}）`,
        ).toBe(parsed.get(group)![i]!.line);
      });
    }
  });

  it("受験日と期間・信頼係数・変化の大きさ・離職リスクの平均と段階の行", () => {
    const { prev, now } = examples();
    expect(lines[1]).toBe(
      `【受験日】前回 ${formatYmd(prev.submittedAt)} ／ 今回 ${formatYmd(now.submittedAt)}（${spanWord(prev.submittedAt, now.submittedAt)}）`,
    );
    expect(lines[2]).toBe(
      `【信頼係数】前回 ${trustText(prev.reliability)} ／ 今回 ${trustText(now.reliability)}`,
    );
    const size = changeSize(prev, now);
    expect(lines).toContain(
      `・変化の大きさ：${size.label}（性格特性16項目中 ${size.moved}項目が変化）`,
    );
    const p = riskAverage(prev);
    const n = riskAverage(now);
    const risk = lines.find((l) => l.startsWith("・離職リスク（スコアだけで比較）："))!;
    expect(risk).toContain(
      `前回 ${RISK_LEVEL_LABELS[p.level]!} → 今回 ${RISK_LEVEL_LABELS[n.level]!}（リスク4項目の平均 ${p.avg}→${n.avg}。`,
    );
    expect([p, n]).toEqual([
      { level: 1, avg: 38.8 },
      { level: 2, avg: 45 },
    ]);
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
