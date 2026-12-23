// 類似分析のポップアップの規則（11-5 §2.3.3・§2.3.6〜§2.3.10・§3.8 の similarity-view.ts）。画面の部品（SimilarityDialog・
// components/admin/result/similarity/・components/charts/SimilarityRadarSvg.tsx）が使う純関数で、React・DOM・Firestore・API に触れない
// （図の座標と、操作による状態の変わり方を Node の単体テストで確かめる。11-5 §5）。
// - 入力の読み方（人数・類似の境目・一致の境目）と、段階の決め方。類似度は、丸めた整数の % を受け取る（距離からの計算は
//   lib/scoring/similarity.ts の similarityPercent）
// - 図の座標（レーダー・輪・ゲージ・チップの線）。座標と % は丸めずに返し、SVG の文字にするときだけ、radar-geometry.ts の
//   formatPoint・formatCoordinate で小数第 1 位にする（§2.3.6・§2.3.7）。画面に出す数の文字（ゲージの目盛の境目）は rounding.ts で作る
// - 一覧に出す人と相手の決め方（§2.3.9・§2.3.10）
// 段階の名前・大きい文・「高」「中」「低」は、similarity-texts.ts の SIMILARITY_TEXTS から返す。入力の型と初めの値の本体は
// similarity-inputs.ts にある
import { formatCoordinate, formatPoint, radarPoint, type RadarPoint } from "./radar-geometry";
import { formatDecimal } from "./rounding";
import { SIMILARITY_INPUT_DEFAULTS } from "./similarity-inputs";
import type { SimilarityInputs } from "./similarity-inputs";
import { SIMILARITY_TEXTS } from "./similarity-texts";
import { TRAIT_KEYS, type TraitKey, type TraitScores } from "@/lib/scoring/types";

export { SIMILARITY_INPUT_DEFAULTS };
export type { SimilarityInputs };

/** 表示する人数の読み方（§2.3.10）。parseInt で読み、3〜10 に収める。数でない・0 は 7 */
export function clampTopN(raw: string): number {
  const n = Number.parseInt(raw, 10);
  if (Number.isNaN(n) || n === 0) return Number(SIMILARITY_INPUT_DEFAULTS.topN);
  return Math.min(10, Math.max(3, n));
}

/** 境目の入力を parseFloat で読む。数でなければ初めの値（fallback）。「0」は数なので、初めの値にしない */
function readNumber(raw: string, fallback: string): number {
  const value = Number.parseFloat(raw);
  return Number.isNaN(value) ? Number(fallback) : value;
}

/** 類似の段階の境目（%。補正した後の値）。ok 以上が高、mid 以上が中 */
export interface SimilarityLimits {
  readonly ok: number;
  readonly mid: number;
}

/**
 * 類似の境目の読み方（§2.3.3）。数でなければ 80・65。ok = min(100, max(2, 高))、mid = min(ok − 1, max(1, 中))
 * （いつも 1 ≤ mid ≤ ok − 1、2 ≤ ok ≤ 100）
 */
export function similarityLimits(highRaw: string, midRaw: string): SimilarityLimits {
  const high = readNumber(highRaw, SIMILARITY_INPUT_DEFAULTS.highMin);
  const middle = readNumber(midRaw, SIMILARITY_INPUT_DEFAULTS.midMin);
  const ok = Math.min(100, Math.max(2, high));
  return Object.freeze({ ok, mid: Math.min(ok - 1, Math.max(1, middle)) });
}

/** 段階（高・中・低）の印。CSS のクラス z-ok・z-yel・z-red（11-5 別表A）と、文言の定数のキーに使う */
export type SimilarityZoneKey = "ok" | "yel" | "red";

type ZoneTexts = (typeof SIMILARITY_TEXTS.zones)[SimilarityZoneKey];

/** 類似の段階（§2.3.3） */
export interface SimilarityZone {
  readonly key: SimilarityZoneKey;
  readonly label: ZoneTexts["label"]; // 段階の名前（類似 高 など）
  readonly heading: ZoneTexts["heading"]; // 類似度のカードの大きい文
}

/** 類似度（%）の段階（§2.3.3）。ok 以上は高、mid 以上は中、それ以外は低 */
export function similarityZone(percent: number, limits: SimilarityLimits): SimilarityZone {
  const key = percent >= limits.ok ? "ok" : percent >= limits.mid ? "yel" : "red";
  return Object.freeze({ key, ...SIMILARITY_TEXTS.zones[key] });
}

/** スキル別の一致の境目（差の点数）。high 以下が高、mid 以下が中 */
export interface MatchThresholds {
  readonly high: number;
  readonly mid: number;
}

/** 一致の境目の読み方（§2.3.3）。数でなければ 3・6。上下も、高と中の大小も補正しない */
export function matchThresholds(highRaw: string, midRaw: string): MatchThresholds {
  return Object.freeze({
    high: readNumber(highRaw, SIMILARITY_INPUT_DEFAULTS.matchHigh),
    mid: readNumber(midRaw, SIMILARITY_INPUT_DEFAULTS.matchMid),
  });
}

/** スキルの段階（label は 高・中・低） */
export interface MatchLevel {
  readonly key: SimilarityZoneKey;
  readonly label: (typeof SIMILARITY_TEXTS.levels)[SimilarityZoneKey];
}

/** 差の段階（§2.3.3）。high 以下は高、mid 以下は中、それ以外は低（この順に見る。mid が high より小さければ、中は無い） */
export function matchLevel(diff: number, t: MatchThresholds): MatchLevel {
  const key = diff <= t.high ? "ok" : diff <= t.mid ? "yel" : "red";
  return Object.freeze({ key, label: SIMILARITY_TEXTS.levels[key] });
}

/** 16の特性の値を項目順（TRAIT_KEYS。レーダーの軸の順）に並べる */
export function traitValues(traits: TraitScores): readonly number[] {
  return Object.freeze(TRAIT_KEYS.map((key) => traits[key]));
}

/** スキル別の一致の 1 項目（チップ 1 個分。§2.3.8） */
export interface SimilarityMatch {
  readonly key: TraitKey;
  readonly subject: number; // 本人の値
  readonly other: number; // 相手の値
  readonly diff: number; // |本人 − 相手|
  readonly level: MatchLevel;
}

/** 2 人の 16の特性の差と段階（項目順）と、段階ごとの件数（§2.3.3・§2.3.8） */
export function similarityMatches(
  subject: TraitScores,
  other: TraitScores,
  thresholds: MatchThresholds,
): {
  readonly items: readonly SimilarityMatch[];
  readonly counts: Readonly<Record<SimilarityZoneKey, number>>;
} {
  const counts = { ok: 0, yel: 0, red: 0 };
  const items = TRAIT_KEYS.map((key) => {
    const diff = Math.abs(subject[key] - other[key]);
    const level = matchLevel(diff, thresholds);
    counts[level.key] += 1;
    return Object.freeze({ key, subject: subject[key], other: other[key], diff, level });
  });
  return Object.freeze({ items: Object.freeze(items), counts: Object.freeze(counts) });
}

/** 大きいレーダー（§2.3.6）。viewBox 0 0 680 610、中心 (340, 308)、半径 200 = 30 点、軸の名前は半径 216 */
export const SIMILARITY_RADAR = {
  width: 680,
  height: 610,
  cx: 340,
  cy: 308,
  radius: 200,
  max: 30,
  labelOffset: 16, // 軸の名前の位置は半径 + 16
} as const;

/** 一覧の小さいレーダー（§2.3.6）。viewBox 0 0 52 52、中心 (26, 26)、半径 22 = 30 点 */
export const SIMILARITY_MINI_RADAR = { size: 52, cx: 26, cy: 26, radius: 22, max: 30 } as const;

/** 軸の数（16の特性） */
const AXIS_COUNT = TRAIT_KEYS.length;

/** 値 value の点（§2.3.6）。−90° + 360° × index ÷ 16 の向き（0 番が真上、時計回り）で、中心から 半径 × 値 ÷ max。丸めない */
export function similarityRadarPoint(
  index: number,
  value: number,
  cx: number,
  cy: number,
  radius: number,
  max: number = SIMILARITY_RADAR.max,
): RadarPoint {
  return radarPoint(cx, cy, index, AXIS_COUNT, (radius * value) / max);
}

/** 項目順の値の多角形の points（"x,y x,y …"。小数第 1 位）。目盛の輪は、同じ値を 16 個渡す */
export function similarityPolygon(
  values: readonly number[],
  cx: number,
  cy: number,
  radius: number,
  max: number = SIMILARITY_RADAR.max,
): string {
  return values
    .map((value, index) => formatPoint(similarityRadarPoint(index, value, cx, cy, radius, max)))
    .join(" ");
}

/**
 * 大きいレーダーの軸の名前の位置と揃え（§2.3.6）。半径 216 の点を (lx, ly) とし、x は lx、揃えは |cos| < 0.2 なら中央、cos が正なら
 * 左揃え、それ以外は右揃え。y は、sin < −0.2（上の側）なら ly − 18、sin > 0.2（下の側）なら ly + 6、それ以外（真横）は ly − 6。
 * 揃えを中心からの幅で決める radar-geometry.ts の labelAnchor とは規則が違う
 */
export function similarityAxisLabel(index: number): {
  readonly x: number;
  readonly y: number;
  readonly anchor: "start" | "middle" | "end";
} {
  const { cx, cy, radius, labelOffset } = SIMILARITY_RADAR;
  const { x, y } = radarPoint(cx, cy, index, AXIS_COUNT, radius + labelOffset);
  const { x: cos, y: sin } = radarPoint(0, 0, index, AXIS_COUNT, 1); // 軸の向き
  return Object.freeze({
    x,
    y: sin < -0.2 ? y - 18 : sin > 0.2 ? y + 6 : y - 6,
    anchor: Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end",
  });
}

/** 目盛の数字 10・20・30 の位置（§2.3.6）。0 番と 1 番の軸のまん中（−90° + 180° ÷ 16）の向きで、値の点から右に 3・上に 2 */
export function similarityScaleLabels(): ReadonlyArray<{
  readonly value: number;
  readonly x: number;
  readonly y: number;
}> {
  const { cx, cy, radius } = SIMILARITY_RADAR;
  return Object.freeze(
    [10, 20, 30].map((value) => {
      const { x, y } = similarityRadarPoint(0.5, value, cx, cy, radius);
      return Object.freeze({ value, x: x + 3, y: y - 2 });
    }),
  );
}

/** 類似度のカードの輪の半径（§2.3.7。viewBox 0 0 130 130 の中心 (65, 65) の円） */
const RING_RADIUS = 56;

/** 輪の stroke-dasharray（§2.3.7。"{弧} {円周}"。小数第 1 位）。弧 = 円周 × min(100, 類似度) ÷ 100 */
export function similarityRingDash(percent: number): string {
  const circumference = 2 * Math.PI * RING_RADIUS;
  const arc = (circumference * Math.min(100, percent)) / 100;
  return `${formatCoordinate(arc)} ${formatCoordinate(circumference)}`;
}

/** 目盛の境目の数字に残す小数の桁数。欄に入れた小数は残し、補正（高 − 1）で出る計算の端数だけを落とす（64.1 − 1 を 63.1 と書く） */
const TICK_FRACTION_DIGITS = 10;

/**
 * 類似度ゲージの位置（§2.3.7。どれも %）。segments は左から低・中・高の帯の幅、labels は帯の下の名前（帯のまん中）、ticks は目盛の
 * 数字（境目の数字は補正した後の値の文字。「0」は左端、「100」は右端に揃えるので、left か right のどちらかだけを持つ。高の境目が 100 の
 * ときは「100」が 2 つ並ぶので、描くときの key は文字にしない）、pinLeft はピンの位置
 */
export function similarityGauge(
  percent: number,
  limits: SimilarityLimits,
): {
  readonly segments: readonly [number, number, number];
  readonly labels: ReadonlyArray<{
    readonly text: MatchLevel["label"];
    readonly left: number;
    readonly zone: SimilarityZoneKey;
  }>;
  readonly ticks: ReadonlyArray<{
    readonly text: string;
    readonly left: number | null;
    readonly right: number | null;
  }>;
  readonly pinLeft: number;
} {
  const { ok, mid } = limits;
  const label = (zone: SimilarityZoneKey, left: number) =>
    Object.freeze({ text: SIMILARITY_TEXTS.levels[zone], left, zone });
  const tick = (text: string, left: number | null, right: number | null) =>
    Object.freeze({ text, left, right });
  return Object.freeze({
    segments: Object.freeze([mid, ok - mid, 100 - ok] as const),
    labels: Object.freeze([
      label("red", mid / 2),
      label("yel", (mid + ok) / 2),
      label("ok", (ok + 100) / 2),
    ]),
    ticks: Object.freeze([
      tick("0", 0, null),
      tick(formatDecimal(mid, TICK_FRACTION_DIGITS), mid, null),
      tick(formatDecimal(ok, TICK_FRACTION_DIGITS), ok, null),
      tick("100", null, 0),
    ]),
    pinLeft: Math.min(100, Math.max(0, percent)),
  });
}

/**
 * チップの線（§2.3.8。どれも %）。本人の位置 pa = 本人 ÷ max × 100、相手の位置 pb も同じ。range は塗り（左 min(pa, pb)、幅
 * |pa − pb|）。markers は丸で、|pa − pb| < 3 なら中間に 2 人分を 1 つ（both）、それ以外は本人（subject）と相手（other）の 2 つ
 */
export function similarityChipTrack(
  subject: number,
  other: number,
  max: number = SIMILARITY_RADAR.max,
): {
  readonly range: { readonly left: number; readonly width: number };
  readonly markers: ReadonlyArray<{
    readonly kind: "subject" | "other" | "both";
    readonly left: number;
  }>;
} {
  const pa = (subject / max) * 100;
  const pb = (other / max) * 100;
  const width = Math.abs(pa - pb);
  return Object.freeze({
    range: Object.freeze({ left: Math.min(pa, pb), width }),
    markers: Object.freeze(
      width < 3
        ? [Object.freeze({ kind: "both" as const, left: (pa + pb) / 2 })]
        : [
            Object.freeze({ kind: "subject" as const, left: pa }),
            Object.freeze({ kind: "other" as const, left: pb }),
          ],
    ),
  });
}

/** 一覧に出す人（§2.3.9・§2.3.10）。応答の相手（類似度の高い順）の上から、表示する人数まで（足りなければ全員） */
export function similarityListed<T>(candidates: readonly T[], topNRaw: string): readonly T[] {
  return Object.freeze(candidates.slice(0, clampTopN(topNRaw)));
}

/** 比べる相手（§2.3.10）。選んだ人（結果 ID）が一覧にいればその人、いない・選んでいなければ 1 位。一覧が空なら null */
export function similarityPartner<T extends { readonly resultId: string }>(
  listed: readonly T[],
  pickedResultId: string | null,
): T | null {
  return listed.find((person) => person.resultId === pickedResultId) ?? listed[0] ?? null;
}

/**
 * 入力を変えたあとの、相手の選択（結果 ID。§2.3.10）。表示する人数を変えたら（入力のたびに）選択を消して 1 位に戻す。重ねる・4 つの
 * 境目では変えない
 */
export function similarityPickAfterInput(
  change: Partial<SimilarityInputs>,
  picked: string | null,
): string | null {
  return change.topN === undefined ? picked : null;
}
