// M7-compare-04〜06・08 と、M7-compare-20 のうち純関数の分（11-5 §5.1）: 類似分析のポップアップの規則 lib/presentation/similarity-view.ts
// （11-5 §2.3.3・§2.3.6〜§2.3.10・§3.8）。04 は類似の境目の入力の読み方と段階、05 は一致の境目の読み方と段階（§2.3.3 の検算の 2 人の
// 件数を含む）、06 は表示する人数の読み方、08 は図の座標（レーダー・軸の名前・目盛の数字・輪・ゲージ・チップの線）、20 は一覧に出す人・
// 相手・入力を変えたあとの選択（部品の表示と押したときの動きは、部品のテストが確かめる）。図の期待の値は、仕様書の式から別に計算した数を
// 文字で書く（実装の関数で期待を作らない）。
// ID なし: 入力の初めの値（similarity-inputs.ts）と、3 つのファイル（similarity-view・similarity-texts・similarity-inputs）が実行のときに
// 読むファイル（画面の JS に、採点の式の入った JSON・firebase-admin・lib/services・lib/db を引き込まない）と、その読み方の確かめ
import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, expectTypeOf, it } from "vitest";

import * as inputs from "@/lib/presentation/similarity-inputs";
import {
  clampTopN,
  matchLevel,
  matchThresholds,
  SIMILARITY_INPUT_DEFAULTS,
  SIMILARITY_MINI_RADAR,
  SIMILARITY_RADAR,
  similarityAxisLabel,
  similarityChipTrack,
  similarityGauge,
  similarityLimits,
  similarityListed,
  similarityMatches,
  similarityPartner,
  similarityPickAfterInput,
  similarityPolygon,
  similarityRadarPoint,
  similarityRingDash,
  similarityScaleLabels,
  similarityZone,
  traitValues,
  type MatchLevel,
  type SimilarityZone,
} from "@/lib/presentation/similarity-view";
import { TRAIT_KEYS, type TraitScores } from "@/lib/scoring/types";

/** §3.3 の応答の例の本人（架空の人。§2.3.3 の検算と同じ組） */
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
/** §3.3 の応答の例の相手 */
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

/** キーの並びを逆にした、同じ値の組（項目順が、渡した物のキーの並びでなく TRAIT_KEYS の順であることを確かめる） */
const reversedKeys = (traits: TraitScores): TraitScores =>
  Object.fromEntries(Object.entries(traits).reverse()) as unknown as TraitScores;

/** 点の座標を小数第 1 位の文字にする（"x,y"） */
const at = (p: { readonly x: number; readonly y: number }): string =>
  `${p.x.toFixed(1)},${p.y.toFixed(1)}`;

describe("M7-compare-04 similarityLimits・similarityZone（類似の境目と段階。11-5 §2.3.3）", () => {
  it.each([
    // 高の入力、中の入力、ok、mid
    ["80", "65", 80, 65], // 初めの値
    ["1", "65", 2, 1], // 高は 2 から。中は 高 − 1 まで
    ["150", "65", 100, 65], // 高は 100 まで
    ["80", "90", 80, 79], // 中は 高 − 1 まで
    ["80", "0", 80, 1], // 中は 1 から
    ["0", "0", 2, 1], // 「0」は数なので、80・65 にしない
    ["-5", "-5", 2, 1],
    ["abc", "abc", 80, 65], // 数でなければ 80・65
    ["", "", 80, 65], // 空の欄も
    ["abc", "70", 80, 70], // 高だけ、中だけが数でないとき
    ["90", "abc", 90, 65],
    ["80.5", "65.5", 80.5, 65.5], // 小数は丸めない
    ["80", "79.5", 80, 79],
    ["80.5", "90", 80.5, 79.5], // 高が小数でも、中は 高 − 1 ちょうどまで
    ["90点", "70点", 90, 70], // parseFloat は、先頭の数だけを読む
  ])("高 %j・中 %j → ok %d・mid %d", (high, mid, ok, expectedMid) => {
    expect(similarityLimits(high, mid)).toEqual({ ok, mid: expectedMid });
  });

  it("12 通りの入力どうしの 144 組のどれでも 2 ≤ ok ≤ 100、1 ≤ mid ≤ ok − 1 で、類似度 0〜100 に 3 つの段階が残る", () => {
    const raws = ["", "abc", "-1", "0", "0.5", "1", "2", "2.5", "50", "99.5", "100", "1000"];
    const percents = Array.from({ length: 101 }, (_, i) => i);
    for (const high of raws) {
      for (const middle of raws) {
        const limits = similarityLimits(high, middle);
        const name = `高 ${JSON.stringify(high)}・中 ${JSON.stringify(middle)}`;
        expect(limits.ok, name).toBeGreaterThanOrEqual(2);
        expect(limits.ok, name).toBeLessThanOrEqual(100);
        expect(limits.mid, name).toBeGreaterThanOrEqual(1);
        expect(limits.mid, name).toBeLessThanOrEqual(limits.ok - 1);
        const zones = new Set(percents.map((percent) => similarityZone(percent, limits).key));
        expect([...zones], name).toEqual(["red", "yel", "ok"]);
      }
    }
  });

  const HIGH = { key: "ok", label: "類似 高", heading: "とても近いタイプです" };
  const MIDDLE = { key: "yel", label: "類似 中", heading: "やや近いタイプです" };
  const LOW = { key: "red", label: "類似 低", heading: "タイプが異なります" };

  it.each([
    [100, HIGH],
    [80, HIGH],
    [79, MIDDLE],
    [65, MIDDLE],
    [64, LOW],
    [0, LOW],
  ])("初めの境目（高 80・中 65）で類似度 %d% → %o", (percent, zone) => {
    expect(similarityZone(percent, { ok: 80, mid: 65 })).toEqual(zone);
  });

  it("境目を変えると、同じ類似度の段階が変わる（小数の境目は、丸めずに比べる）", () => {
    expect(similarityZone(89, similarityLimits("80", "65"))).toEqual(HIGH);
    expect(similarityZone(89, similarityLimits("90", "65"))).toEqual(MIDDLE);
    expect(similarityZone(89, similarityLimits("100", "90"))).toEqual(LOW);
    // 80 は 80.4 に、65 は 65.4 に届かない
    expect(similarityZone(80, similarityLimits("80.4", "65"))).toEqual(MIDDLE);
    expect(similarityZone(81, similarityLimits("80.4", "65"))).toEqual(HIGH);
    expect(similarityZone(65, similarityLimits("80", "65.4"))).toEqual(LOW);
    expect(similarityZone(66, similarityLimits("80", "65.4"))).toEqual(MIDDLE);
  });

  it("段階の名前と大きい文の型は、§3.8 の文字の組のまま（型は tsc が確かめる）", () => {
    expectTypeOf<SimilarityZone["label"]>().toEqualTypeOf<"類似 高" | "類似 中" | "類似 低">();
    expectTypeOf<SimilarityZone["heading"]>().toEqualTypeOf<
      "とても近いタイプです" | "やや近いタイプです" | "タイプが異なります"
    >();
    expectTypeOf<MatchLevel["label"]>().toEqualTypeOf<"高" | "中" | "低">();
  });
});

describe("M7-compare-05 matchThresholds・matchLevel・similarityMatches（スキル別の一致。11-5 §2.3.3・§2.3.8）", () => {
  it.each([
    // 高の入力、中の入力、high、mid
    ["3", "6", 3, 6], // 初めの値
    ["abc", "abc", 3, 6], // 数でなければ 3・6
    ["", "", 3, 6],
    ["abc", "8", 3, 8],
    ["2", "abc", 2, 6],
    ["2.5", "4.5", 2.5, 4.5],
    ["3.3", "6.2", 3.3, 6.2], // 欄の刻み（0.5）に丸めない
    ["0", "0", 0, 0], // 「0」は数なので、3・6 にしない
    ["3", "2", 3, 2], // 中 < 高 でも補正しない
    ["-1", "40", -1, 40], // 欄の最小 0・最大 30 の外でも補正しない
  ])("高 %j・中 %j → high %d・mid %d（補正しない）", (high, middle, expectedHigh, mid) => {
    expect(matchThresholds(high, middle)).toEqual({ high: expectedHigh, mid });
  });

  const HIGH = { key: "ok", label: "高" };
  const MIDDLE = { key: "yel", label: "中" };
  const LOW = { key: "red", label: "低" };

  it.each([
    [0, HIGH],
    [3, HIGH],
    [3.5, MIDDLE],
    [6, MIDDLE],
    [6.5, LOW],
    [30, LOW],
  ])("初めの境目（3・6）で差 %d → %o", (diff, level) => {
    expect(matchLevel(diff, { high: 3, mid: 6 })).toEqual(level);
  });

  it("中の境目が高より小さいときは、高を先に見る（差 4・高 3・中 2 は低、差 2.5 は高）", () => {
    expect(matchLevel(4, { high: 3, mid: 2 })).toEqual(LOW);
    expect(matchLevel(2.5, { high: 3, mid: 2 })).toEqual(HIGH);
    // 高の境目が 0 なら、差 0 だけが高
    expect(matchLevel(0, { high: 0, mid: 6 })).toEqual(HIGH);
    expect(matchLevel(0.5, { high: 0, mid: 6 })).toEqual(MIDDLE);
  });

  /** §2.3.3 の検算の 16 の差（項目順） */
  const DIFFS = [5, 2, 5, 3, 3, 2, 0, 4.5, 2, 4.5, 3.5, 1, 4, 0, 0, 0.5];

  it("検算の 2 人: 項目順の 16 件の値と差が §2.3.3 のとおりで、高 10・中 6・低 0", () => {
    const { items, counts } = similarityMatches(SUBJECT, OTHER, { high: 3, mid: 6 });
    expect(items.map((item) => item.key)).toEqual([...TRAIT_KEYS]);
    expect(items.map((item) => item.diff)).toEqual(DIFFS);
    expect(items[0]).toEqual({
      key: "cooperativeness",
      subject: 11.5,
      other: 6.5,
      diff: 5,
      level: MIDDLE,
    });
    expect(items[15]).toEqual({
      key: "communication",
      subject: 17.5,
      other: 17,
      diff: 0.5,
      level: HIGH,
    });
    expect(items.map((item) => item.level.label).join("")).toBe("中高中高高高高中高中中高中高高高");
    expect(counts).toEqual({ ok: 10, yel: 6, red: 0 });
  });

  it("項目の順は TRAIT_KEYS の順（渡した値のキーの並びによらない）。差は符号を付けない（2 人を入れ替えても同じ）", () => {
    const thresholds = { high: 3, mid: 6 };
    const items = (a: TraitScores, b: TraitScores) => similarityMatches(a, b, thresholds).items;
    expect(items(reversedKeys(SUBJECT), OTHER)).toEqual(items(SUBJECT, OTHER));
    expect(items(OTHER, SUBJECT).map((item) => item.diff)).toEqual(DIFFS);
    expect(similarityMatches(OTHER, SUBJECT, thresholds).counts).toEqual({
      ok: 10,
      yel: 6,
      red: 0,
    });
  });

  it("境目を変えると、段階と件数が変わる", () => {
    // 1 以下が 5 つ（0・1・0・0・0.5）、1 より大きく 2 以下が 3 つ（2・2・2）、残りが 8 つ
    expect(similarityMatches(SUBJECT, OTHER, { high: 1, mid: 2 }).counts).toEqual({
      ok: 5,
      yel: 3,
      red: 8,
    });
  });
});

describe("M7-compare-06 clampTopN（表示する人数の読み方。11-5 §2.3.10）", () => {
  it.each([
    ["", 7],
    ["0", 7],
    ["abc", 7],
    ["2", 3],
    ["3", 3],
    ["7", 7],
    ["10", 10],
    ["11", 10],
    ["5.9", 5], // parseInt は小数を切り捨てる
    ["0.9", 7], // 切り捨てて 0
    ["-3", 3],
    ["-5", 3], // 符号を落とさない（5 にしない）
    ["1e1", 3], // parseInt は「1」だけを読む（parseFloat の 10 にしない）
  ])("%j → %d", (raw, n) => {
    expect(clampTopN(raw)).toBe(n);
  });
});

describe("M7-compare-08 レーダー（11-5 §2.3.6）", () => {
  const big = SIMILARITY_RADAR;
  const mini = SIMILARITY_MINI_RADAR;

  it("寸法は §3.8 のとおり（大きいレーダーは中心 (340, 308)・半径 200、小さいレーダーは中心 (26, 26)・半径 22。どちらも最大 30）", () => {
    expect(big).toEqual({
      width: 680,
      height: 610,
      cx: 340,
      cy: 308,
      radius: 200,
      max: 30,
      labelOffset: 16,
    });
    expect(mini).toEqual({ size: 52, cx: 26, cy: 26, radius: 22, max: 30 });
  });

  it("similarityRadarPoint: 0 番が真上、4 番が右、8 番が真下、12 番が左（時計回り）", () => {
    const points = (value: number) =>
      [0, 4, 8, 12].map((i) => at(similarityRadarPoint(i, value, big.cx, big.cy, big.radius)));
    expect(points(30)).toEqual(["340.0,108.0", "540.0,308.0", "340.0,508.0", "140.0,308.0"]);
    // 値 15 は半分の長さ、0 は中心
    expect(points(15)).toEqual(["340.0,208.0", "440.0,308.0", "340.0,408.0", "240.0,308.0"]);
    expect(points(0)).toEqual(Array(4).fill("340.0,308.0"));
  });

  it("similarityRadarPoint は丸めずに返す（1 番の軸の値 16.5 は、中心から 110）。max を渡すと、その値を半径いっぱいにする", () => {
    const p = similarityRadarPoint(1, 16.5, big.cx, big.cy, big.radius);
    expect(p.x).toBeCloseTo(382.0951775602, 9);
    expect(p.y).toBeCloseTo(206.3732514238, 9);
    expect(at(similarityRadarPoint(4, 15, 0, 0, 100, 60))).toBe("25.0,0.0");
  });

  it("similarityPolygon: 値 30・20・10 の輪は、16 角形の頂点を小数第 1 位で並べた文字（小さいレーダーの輪も）", () => {
    const ring = (value: number) =>
      similarityPolygon(Array<number>(16).fill(value), big.cx, big.cy, big.radius);
    expect(ring(30)).toBe(
      "340.0,108.0 416.5,123.2 481.4,166.6 524.8,231.5 540.0,308.0 524.8,384.5 481.4,449.4 416.5,492.8 " +
        "340.0,508.0 263.5,492.8 198.6,449.4 155.2,384.5 140.0,308.0 155.2,231.5 198.6,166.6 263.5,123.2",
    );
    expect(ring(20)).toBe(
      "340.0,174.7 391.0,184.8 434.3,213.7 463.2,257.0 473.3,308.0 463.2,359.0 434.3,402.3 391.0,431.2 " +
        "340.0,441.3 289.0,431.2 245.7,402.3 216.8,359.0 206.7,308.0 216.8,257.0 245.7,213.7 289.0,184.8",
    );
    expect(ring(10)).toBe(
      "340.0,241.3 365.5,246.4 387.1,260.9 401.6,282.5 406.7,308.0 401.6,333.5 387.1,355.1 365.5,369.6 " +
        "340.0,374.7 314.5,369.6 292.9,355.1 278.4,333.5 273.3,308.0 278.4,282.5 292.9,260.9 314.5,246.4",
    );
    const miniRing =
      "26.0,4.0 34.4,5.7 41.6,10.4 46.3,17.6 48.0,26.0 46.3,34.4 41.6,41.6 34.4,46.3 " +
      "26.0,48.0 17.6,46.3 10.4,41.6 5.7,34.4 4.0,26.0 5.7,17.6 10.4,10.4 17.6,5.7";
    const { cx, cy, radius } = mini;
    expect(similarityPolygon(Array<number>(16).fill(30), cx, cy, radius)).toBe(miniRing);
    // max を渡すと、その値が輪になる
    expect(similarityPolygon(Array<number>(16).fill(60), cx, cy, radius, 60)).toBe(miniRing);
  });

  it("traitValues と similarityPolygon: 検算の 2 人の多角形（項目順に 16 点。大きいレーダーと小さいレーダー）", () => {
    const values = [
      11.5, 16.5, 9.5, 9, 11.5, 9.5, 13, 23.5, 15.5, 17.5, 17.5, 10, 15, 17.5, 21.5, 17.5,
    ];
    expect(traitValues(SUBJECT)).toEqual(values);
    expect(traitValues(reversedKeys(SUBJECT))).toEqual(values);
    const polygon = (traits: TraitScores, r: { cx: number; cy: number; radius: number }) =>
      similarityPolygon(traitValues(traits), r.cx, r.cy, r.radius);
    expect(polygon(SUBJECT, big)).toBe(
      "340.0,231.3 382.1,206.4 384.8,263.2 395.4,285.0 416.7,308.0 398.5,332.2 401.3,369.3 400.0,452.7 " +
        "340.0,411.3 295.4,415.8 257.5,390.5 278.4,333.5 240.0,308.0 232.2,263.4 238.6,206.6 295.4,200.2",
    );
    expect(polygon(OTHER, big)).toBe(
      "340.0,264.7 387.2,194.1 361.2,286.8 377.0,292.7 396.7,308.0 410.8,337.3 401.3,369.3 388.5,425.0 " +
        "340.0,424.7 283.9,443.5 241.0,407.0 284.6,331.0 213.3,308.0 232.2,263.4 238.6,206.6 296.6,203.3",
    );
    expect(polygon(OTHER, mini)).toBe(
      "26.0,21.2 31.2,13.5 28.3,23.7 30.1,24.3 32.2,26.0 33.8,29.2 32.7,32.7 31.3,38.9 " +
        "26.0,38.8 19.8,40.9 15.1,36.9 19.9,28.5 12.1,26.0 14.1,21.1 14.9,14.9 21.2,14.5",
    );
  });

  it("similarityAxisLabel: 半径 216 の点から、上の側は 18 上、下の側は 6 下、真横（4・12 番）は 6 上。揃えは真上と真下が中央、右が左揃え、左が右揃え", () => {
    const labels = TRAIT_KEYS.map((_, i) => {
      const { anchor, ...p } = similarityAxisLabel(i);
      return [at(p), anchor];
    });
    expect(labels).toEqual([
      ["340.0,74.0", "middle"], // 0 番（協力性。真上）
      ["422.7,90.4", "start"],
      ["492.7,137.3", "start"],
      ["539.6,207.3", "start"],
      ["556.0,302.0", "start"], // 4 番（真右）
      ["539.6,396.7", "start"],
      ["492.7,466.7", "start"],
      ["422.7,513.6", "start"],
      ["340.0,530.0", "middle"], // 8 番（真下）
      ["257.3,513.6", "end"],
      ["187.3,466.7", "end"],
      ["140.4,396.7", "end"],
      ["124.0,302.0", "end"], // 12 番（真左）
      ["140.4,207.3", "end"],
      ["187.3,137.3", "end"],
      ["257.3,90.4", "end"],
    ]);
  });

  it("similarityScaleLabels: 目盛の数字 10・20・30 は、0 番と 1 番の軸のまん中の向きの点から、右に 3・上に 2", () => {
    const labels = similarityScaleLabels();
    expect(labels.map(({ value, ...p }) => [value, at(p)])).toEqual([
      [10, "356.0,240.6"],
      [20, "369.0,175.2"],
      [30, "382.0,109.8"],
    ]);
    expect(labels[1]!.x).toBeCloseTo(369.0120429355, 9);
    expect(labels[1]!.y).toBeCloseTo(175.2286292796, 9);
  });
});

describe("M7-compare-08 輪・ゲージ・チップの線（11-5 §2.3.7・§2.3.8）", () => {
  it.each([
    [0, "0.0 351.9"],
    [64, "225.2 351.9"],
    [86, "302.6 351.9"],
    [99, "348.3 351.9"], // 弧は、丸めない円周から求める（351.9 からでは 348.4）
    [100, "351.9 351.9"],
    [120, "351.9 351.9"], // 円周を超えない
  ])("similarityRingDash(%d) → %j（半径 56 の円周 351.9 のうちの弧）", (percent, dash) => {
    expect(similarityRingDash(percent)).toBe(dash);
  });

  it("similarityGauge: 86%・高 80・中 65 の帯の幅・名前と目盛の位置・ピン", () => {
    expect(similarityGauge(86, { ok: 80, mid: 65 })).toEqual({
      segments: [65, 15, 20], // 低・中・高
      labels: [
        { text: "低", left: 32.5, zone: "red" },
        { text: "中", left: 72.5, zone: "yel" },
        { text: "高", left: 90, zone: "ok" },
      ],
      ticks: [
        { text: "0", left: 0, right: null },
        { text: "65", left: 65, right: null },
        { text: "80", left: 80, right: null },
        { text: "100", left: null, right: 0 },
      ],
      pinLeft: 86,
    });
  });

  it("similarityGauge: 境目を変えると帯・名前・目盛が動く。小数の境目は、そのままの数の文字になる（中を 高 − 1 に抑えたときの、計算の端数は書かない）", () => {
    const moved = similarityGauge(86, similarityLimits("90", "65"));
    expect(moved.segments).toEqual([65, 25, 10]);
    expect(moved.labels.map((label) => label.left)).toEqual([32.5, 77.5, 95]);
    expect(moved.ticks.map((tick) => tick.text)).toEqual(["0", "65", "90", "100"]);
    const decimal = similarityGauge(86, similarityLimits("80.5", "65"));
    expect(decimal.segments).toEqual([65, 15.5, 19.5]);
    expect(decimal.labels.map((label) => label.left)).toEqual([32.5, 72.75, 90.25]);
    expect(decimal.ticks.map((tick) => tick.text)).toEqual(["0", "65", "80.5", "100"]);
    // 64.1 − 1 は、計算では 63.099999999999994 になる。目盛の位置と帯の幅は、その値のまま
    const held = similarityLimits("64.1", "65");
    expect(held.mid).toBe(64.1 - 1);
    expect(String(held.mid)).toBe("63.099999999999994");
    const kept = similarityGauge(86, held);
    expect(kept.ticks.map((tick) => tick.text)).toEqual(["0", "63.1", "64.1", "100"]);
    expect([kept.ticks[1]!.left, kept.segments[0]]).toEqual([held.mid, held.mid]);
    // 欄に入れた小数は、落とさない
    const typed = similarityGauge(86, similarityLimits("80.125", "65.0625"));
    expect(typed.ticks.map((tick) => tick.text)).toEqual(["0", "65.0625", "80.125", "100"]);
  });

  it.each([
    [0, 0],
    [64, 64],
    [100, 100],
    [120, 100],
    [-5, 0],
  ])("similarityGauge: 類似度 %d のピンは %d%（0〜100 に収める）", (percent, left) => {
    expect(similarityGauge(percent, { ok: 80, mid: 65 }).pinLeft).toBe(left);
  });

  it("similarityChipTrack: 差 1 以上は本人と相手の 2 つの丸で、塗りは小さいほうの位置から差の幅", () => {
    // 15 ÷ 30 = 50%、18 ÷ 30 = 60%
    expect(similarityChipTrack(15, 18)).toEqual({
      range: { left: 50, width: 10 },
      markers: [
        { kind: "subject", left: 50 },
        { kind: "other", left: 60 },
      ],
    });
    // 本人のほうが大きくても、塗りは左から
    expect(similarityChipTrack(18, 15)).toEqual({
      range: { left: 50, width: 10 },
      markers: [
        { kind: "subject", left: 60 },
        { kind: "other", left: 50 },
      ],
    });
    // 差 1 は 3.33…% なので 2 つ
    expect(similarityChipTrack(15, 16).markers.map((marker) => marker.kind)).toEqual([
      "subject",
      "other",
    ]);
  });

  it("similarityChipTrack: 差 0・0.5 は、中間に 2 人分の丸を 1 つ。境目は 3%（ちょうど 3 は 2 つ）", () => {
    expect(similarityChipTrack(15, 15)).toEqual({
      range: { left: 50, width: 0 },
      markers: [{ kind: "both", left: 50 }],
    });
    // 17.5 は 58.33…%、17 は 56.66…%。中間は 57.5%
    const half = similarityChipTrack(17.5, 17);
    expect(half.range.left).toBeCloseTo(56.6666666667, 9);
    expect(half.range.width).toBeCloseTo(1.6666666667, 9);
    expect(half.markers.map((marker) => marker.kind)).toEqual(["both"]);
    expect(half.markers[0]!.left).toBeCloseTo(57.5, 9);
    // max を 100 にして、ちょうど 3% と、それより少し小さい差
    expect(similarityChipTrack(50, 53, 100).markers).toEqual([
      { kind: "subject", left: 50 },
      { kind: "other", left: 53 },
    ]);
    expect(similarityChipTrack(50, 52.5, 100).markers).toEqual([{ kind: "both", left: 51.25 }]);
  });
});

describe("M7-compare-20（純関数の分）一覧に出す人・相手・入力を変えたあとの選択（11-5 §2.3.9・§2.3.10）", () => {
  /** 類似度の高い順の相手 n 人（1 位の結果 ID が Res1） */
  const people = (n: number) => Array.from({ length: n }, (_, i) => ({ resultId: `Res${i + 1}` }));
  const ids = (listed: ReadonlyArray<{ readonly resultId: string }>) =>
    listed.map((person) => person.resultId).join(" ");

  it.each([
    ["7", 10, "Res1 Res2 Res3 Res4 Res5 Res6 Res7"],
    ["3", 10, "Res1 Res2 Res3"],
    ["2", 10, "Res1 Res2 Res3"], // 3 人から
    ["", 10, "Res1 Res2 Res3 Res4 Res5 Res6 Res7"], // 空の欄は 7 人
    ["11", 12, "Res1 Res2 Res3 Res4 Res5 Res6 Res7 Res8 Res9 Res10"], // 10 人まで（相手がもっといても）
    ["7", 2, "Res1 Res2"], // 相手が足りなければ全員
    ["7", 0, ""],
  ])("similarityListed: 人数 %j・相手 %d 人 → %j（上から）", (topN, n, expected) => {
    expect(ids(similarityListed(people(n), topN))).toBe(expected);
  });

  it("similarityPartner: 選んでいなければ 1 位、選んだ人が一覧にいればその人、いなければ 1 位、0 人なら null", () => {
    const listed = similarityListed(people(10), "7");
    expect(similarityPartner(listed, null)?.resultId).toBe("Res1");
    expect(similarityPartner(listed, "Res3")?.resultId).toBe("Res3");
    expect(similarityPartner(listed, "Res7")?.resultId).toBe("Res7");
    // 応答にはいても、人数で切った一覧の外の人は選べない
    expect(similarityPartner(listed, "Res8")?.resultId).toBe("Res1");
    expect(similarityPartner(listed, "ResGone")?.resultId).toBe("Res1");
    expect(similarityPartner([], null)).toBeNull();
    expect(similarityPartner([], "Res3")).toBeNull();
  });

  it("similarityPickAfterInput: 人数を変えると（同じ人数になる入力でも）選択が消え、重ねる・4 つの境目では消えない", () => {
    for (const topN of ["3", "7", "", "abc"]) {
      expect(similarityPickAfterInput({ topN }, "Res3"), topN).toBeNull();
    }
    const others = [
      { showAll: true },
      { showAll: false },
      { highMin: "90" },
      { midMin: "" },
      { matchHigh: "2" },
      { matchMid: "8" },
      {},
    ];
    for (const change of others) {
      expect(similarityPickAfterInput(change, "Res3"), JSON.stringify(change)).toBe("Res3");
      expect(similarityPickAfterInput(change, null), JSON.stringify(change)).toBeNull();
    }
    // 人数とほかの値をいっしょに変えたときも消す
    expect(similarityPickAfterInput({ topN: "5", showAll: true }, "Res3")).toBeNull();
  });

  it("続けて操作したとき: 3 位を選ぶ → 境目を変えても 3 位 → 人数を変えると 1 位 → 人数を戻しても 1 位", () => {
    const candidates = people(10);
    let picked: string | null = null;
    const partner = (topN: string) =>
      similarityPartner(similarityListed(candidates, topN), picked)?.resultId;
    expect(partner("7")).toBe("Res1");
    picked = "Res3"; // 一覧の人を押した
    expect(partner("7")).toBe("Res3");
    picked = similarityPickAfterInput({ highMin: "90" }, picked);
    expect(partner("7")).toBe("Res3");
    picked = similarityPickAfterInput({ topN: "5" }, picked);
    expect(partner("5")).toBe("Res1");
    picked = similarityPickAfterInput({ topN: "7" }, picked);
    expect(partner("7")).toBe("Res1");
  });
});

describe("入力の初めの値と、実行のときに読むファイル（ID なし）", () => {
  it("初めの値は §3.8 のとおりで、similarity-view.ts からも同じ物を読める。書き換えられない", () => {
    expect(SIMILARITY_INPUT_DEFAULTS).toEqual({
      topN: "7",
      highMin: "80",
      midMin: "65",
      matchHigh: "3",
      matchMid: "6",
      showAll: false,
    });
    expect(SIMILARITY_INPUT_DEFAULTS).toBe(inputs.SIMILARITY_INPUT_DEFAULTS);
    expect(Object.isFrozen(SIMILARITY_INPUT_DEFAULTS)).toBe(true);
  });

  const ROOT = new URL("../../../", import.meta.url);
  const pathOf = (file: string) => fileURLToPath(new URL(file, ROOT));
  const sourceOf = (file: string) => readFileSync(pathOf(file), "utf8");

  /**
   * import・export の行き先のうち、実行のときに読むもの（import type・export type は型だけなので、実行のときには残らない）。注記を除いてから
   * 読む。JSON の with { type: "json" } の付いた形も読む
   */
  const runtimeImportsIn = (source: string): string[] => {
    const code = source.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, "$1");
    const statement =
      /^(?:import|export)\s+(?!type\b)(?:[\w*{][^;"]*?\sfrom\s+)?"([^"]+)"(?:\s+with\s*\{[^}]*\})?;/gm;
    return [...code.matchAll(statement)].map((m) => m[1]!);
  };

  /** 行き先をリポジトリの中の道筋にする（パッケージは名前のまま） */
  const resolve = (from: string, target: string): string => {
    if (!target.startsWith("@/") && !target.startsWith(".")) return target;
    const base = target.startsWith("@/")
      ? target.slice(2)
      : posix.join(posix.dirname(from), target);
    const found = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, base].find((path) =>
      existsSync(pathOf(path)),
    );
    if (found === undefined) throw new Error(`${from} の行き先が見つからない: ${target}`);
    return found;
  };

  /** entry から import をたどって読むファイル（entry を含む。TypeScript のファイルだけを、その先までたどる） */
  const reachable = (entry: string): string[] => {
    const seen = new Set([entry]);
    for (const file of seen) {
      if (!/\.tsx?$/.test(file)) continue;
      for (const target of runtimeImportsIn(sourceOf(file))) seen.add(resolve(file, target));
    }
    return [...seen].sort();
  };

  it("行き先の読み方: JSON の with { … } の付いた形・波括弧の中に注記のある形・文だけの import・export … from も読み、型だけの文と注記は読まない", () => {
    const source = [
      '// import a from "line-comment";',
      '/* import a from "block-comment"; */',
      'import type { A } from "type-only";',
      'export type { B } from "type-only-export";',
      'import "side-effect";',
      'import scores from "./scores.json" with { type: "json" };',
      "import {",
      '  b, // 注記の "b" と ; は、文の終わりではない',
      "  type C,",
      '} from "./with-comment";',
      'export * from "./star";',
      'export { d } from "./named";',
    ].join("\n");
    expect(runtimeImportsIn(source)).toEqual([
      "side-effect",
      "./scores.json",
      "./with-comment",
      "./star",
      "./named",
    ]);
  });

  it("similarity-view.ts から読むのは、文言・座標・表示の丸め・入力の初めの値・特性のキーだけ（採点の式の入った JSON・firebase-admin・lib/services・lib/db を引き込まない）", () => {
    const files = reachable("lib/presentation/similarity-view.ts");
    expect(files).toEqual([
      "lib/presentation/negative-values.ts",
      "lib/presentation/radar-geometry.ts",
      "lib/presentation/rounding.ts",
      "lib/presentation/similarity-inputs.ts",
      "lib/presentation/similarity-texts.ts",
      "lib/presentation/similarity-view.ts",
      "lib/scoring/types.ts",
    ]);
    expect(reachable("lib/presentation/similarity-texts.ts")).toEqual([
      "lib/presentation/similarity-texts.ts",
    ]);
    // 文の形の import のほかに、読み込みの書き方（import()・require）を使っていない
    for (const file of files) expect(sourceOf(file), file).not.toMatch(/\b(?:import|require)\s*\(/);
  });

  it("similarity-inputs.ts は何も import しない（型も）。印刷用ページも読む result-ui-memory.ts が、ここだけを読めるようにする", () => {
    const source = sourceOf("lib/presentation/similarity-inputs.ts");
    expect(source).not.toMatch(/^\s*import\b/m);
    expect(source).not.toMatch(/\bfrom\s+"/);
  });
});
