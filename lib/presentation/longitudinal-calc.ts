// 経年比較の機械的な計算（11-6 §2.6.2・§3.7.5 の longitudinal-calc.ts）。AI に任せず、サーバ（入力文の組み立て・1 年経過の帯の
// 判定）と画面（レポート・11-7 の確認画面とロック画面）が同じ関数で計算する。Firestore・API・React・window・lib/db・@anthropic-ai を
// 読まない純関数（型だけの import は使ってよい。Client の部品からも読む）。日時は Asia/Tokyo で扱い、1 年を足す処理は
// lib/utils/tokyo-time.ts の addOneYearInTokyo を共用する（11 総論 8.3 の 2）。Asia/Tokyo は夏時間が無いので UTC+9 で固定し、
// 実行環境の時間帯（TZ）に左右されないよう UTC のメソッドだけで計算する（tokyo-time.ts と同じやり方）。
// PR-7.11a は §2.6.2 の規則 1〜21 の定数と関数と、名字（familyName。11-7 §2.12）を入れた。PR-7.11b は入力文の行（scoreLine・
// sanitizeForPrompt。§2.6.3）と、レポートの表示の関数（quoteSay・normalizeEv・splitEvidence・pickPanelItems・riskChip・
// buildScoreComparison・nextCheckView。§2.6.7）を足した。レポートの文言は ai-texts.ts の AI_TEXTS.longitudinal.report で、ここの
// 関数は文言を作らず、部品が文言を選ぶための種類と値を返す（11-7 の readyWarnings・lockBody と同じ形）
import { formatStep } from "./rounding";
import type { ReadingType } from "@/lib/ai/types";
import type { TrainingContext, TrainingContextKey } from "@/lib/masters/training-context";
import type { CompatibilityKey, RiskKey, SocialStyleKey, TraitKey } from "@/lib/scoring/types";
import type { LongitudinalExamDto } from "@/lib/services/dto/ai";
import { addOneYearInTokyo } from "@/lib/utils/tokyo-time";

/** 比べるまとまり（§2.6.2 の表。results の 4 つの指標） */
export type LongitudinalGroup = "traits" | "risks" | "compatibility" | "socialStyles";

/** 入力文の並び（§2.6.3 の 14〜17: 性格特性 → ソーシャルスタイル → 組織との相性 → リスク） */
export const LONGITUDINAL_GROUP_ORDER: readonly LongitudinalGroup[] = Object.freeze([
  "traits",
  "socialStyles",
  "compatibility",
  "risks",
]);

/** まとまりごとの項目のキー（results の各指標のキー） */
interface LongitudinalGroupKeys {
  readonly traits: TraitKey;
  readonly risks: RiskKey;
  readonly compatibility: CompatibilityKey;
  readonly socialStyles: SocialStyleKey;
}

/** 比べる項目（アプリのキーと、参照元定義の HTML kh-app の項目名） */
interface LongitudinalItem<K extends string = string> {
  readonly key: K;
  readonly label: string;
}

function frozenItems<K extends string>(
  items: readonly LongitudinalItem<K>[],
): readonly LongitudinalItem<K>[] {
  return Object.freeze(items.map((item) => Object.freeze({ key: item.key, label: item.label })));
}

/**
 * 項目の並び（§2.6.2 の表。参照元定義の HTML kh-app の定数）。アプリの TRAIT_KEYS・SOCIAL_STYLE_KEYS の並びとは違う（性格特性は
 * コミュニケーション力が先頭、ソーシャルスタイルはエミアブルがアナリティカルの前。リスクと組織との相性は同じ並び）。項目名は §2.6.2 の
 * 表の名前のまま持つ
 */
export const LONGITUDINAL_ITEMS: {
  readonly [G in LongitudinalGroup]: readonly LongitudinalItem<LongitudinalGroupKeys[G]>[];
} = Object.freeze({
  traits: frozenItems<TraitKey>([
    { key: "communication", label: "コミュニケーション力" },
    { key: "cooperativeness", label: "協力性" },
    { key: "adaptability", label: "適応力" },
    { key: "deliberateness", label: "優劣性" },
    { key: "humility", label: "謙虚さ" },
    { key: "reflectiveness", label: "反省力" },
    { key: "rule_compliance", label: "規則遵守力" },
    { key: "persistence", label: "こだわり" },
    { key: "emotionality", label: "感情の豊かさ" },
    { key: "sensitivity", label: "敏感さ" },
    { key: "self_esteem", label: "自己肯定感" },
    { key: "innovativeness", label: "革新的思考" },
    { key: "activeness", label: "行動力" },
    { key: "positiveness", label: "前向きさ" },
    { key: "leadership", label: "リーダーシップ" },
    { key: "creativity", label: "発想力" },
  ]),
  risks: frozenItems<RiskKey>([
    { key: "misconduct", label: "不祥事" },
    { key: "complaint", label: "苦情" },
    { key: "mental_distress", label: "メンタル不服" },
    { key: "careless_mistake", label: "不注意ミス" },
    { key: "resignation_trouble", label: "退職トラブル" },
    { key: "communication_issue", label: "コミュ起因の支障" },
    { key: "low_motivation", label: "就業辞退" },
  ]),
  compatibility: frozenItems<CompatibilityKey>([
    { key: "adaptive_environment", label: "適応する環境" },
    { key: "adaptive_work", label: "適応する業務" },
    { key: "thinking_tendency", label: "思考の傾向" },
    { key: "decision_making", label: "意思決定" },
    { key: "stress_tolerance", label: "ストレス耐性" },
  ]),
  socialStyles: frozenItems<SocialStyleKey>([
    { key: "driving", label: "ドライビング" },
    { key: "expressive", label: "エクスプレッシブ" },
    { key: "amiable", label: "エミアブル" },
    { key: "analytical", label: "アナリティカル" },
  ]),
});

/** 変化ありの閾値（§2.6.2 の表。差の絶対値がこれ以上なら変化あり。規則 5） */
export const LONGITUDINAL_THRESHOLD: Readonly<Record<LongitudinalGroup, number>> = Object.freeze({
  traits: 3,
  risks: 10,
  compatibility: 10,
  socialStyles: 3,
});

/** 離職リスクの段階の名前（低い順。段階 0〜4。§2.6.2） */
export const RISK_LEVEL_LABELS = ["非常に低い", "低い", "中", "高い", "非常に高い"] as const;

/** 離職リスクに使う 4 項目（就業辞退・退職トラブル・メンタル不服・コミュ起因の支障。§2.6.2）。平均はこの順に足す */
export const RETENTION_RISK_KEYS = [
  "low_motivation",
  "resignation_trouble",
  "mental_distress",
  "communication_issue",
] as const satisfies readonly RiskKey[];

/** 信頼係数の低い回の境目（%。§2.6.2）。これ未満の回が低い回 */
export const LOW_TRUST = 40;

/** まとまりの名前（§2.6.2 の 2。算出されていないまとまりの文に使う） */
type LongitudinalGroupName = "性格特性" | "リスク" | "組織との相性" | "ソーシャルスタイル";

const GROUP_NAMES: Readonly<Record<LongitudinalGroup, LongitudinalGroupName>> = Object.freeze({
  traits: "性格特性",
  risks: "リスク",
  compatibility: "組織との相性",
  socialStyles: "ソーシャルスタイル",
});

/** 算出されていないまとまりの名前の並び（§2.6.2 の 2: 性格特性 → リスク → 組織との相性 → ソーシャルスタイル） */
const BLANK_ORDER: readonly LongitudinalGroup[] = Object.freeze([
  "traits",
  "risks",
  "compatibility",
  "socialStyles",
]);

/** 比べる値の 1 回分（§2.6.2 の 1・2） */
export interface ComparableExam {
  readonly submittedAt: Date;
  readonly reliability: number; // 保存値のまま（丸めない。書き方は trustText・lowTrustText）
  readonly occupationLabel: string;
  /** まとまりごとの比べる値（LONGITUDINAL_ITEMS の順）。算出されていないまとまりは、すべて null */
  readonly values: Readonly<Record<LongitudinalGroup, readonly (number | null)[]>>;
  /** 算出されていないまとまりの名前（性格特性 → リスク → 組織との相性 → ソーシャルスタイルの順） */
  readonly blank: readonly LongitudinalGroupName[];
}

/** results の保存値（LONGITUDINAL_ITEMS の順） */
function storedValues(
  scores: LongitudinalExamDto["scores"],
  group: LongitudinalGroup,
): readonly number[] {
  switch (group) {
    case "traits":
      return LONGITUDINAL_ITEMS.traits.map((item) => scores.traits[item.key]);
    case "risks":
      return LONGITUDINAL_ITEMS.risks.map((item) => scores.risks[item.key]);
    case "compatibility":
      return LONGITUDINAL_ITEMS.compatibility.map((item) => scores.compatibility[item.key]);
    case "socialStyles":
      return LONGITUDINAL_ITEMS.socialStyles.map((item) => scores.socialStyles[item.key]);
  }
}

/**
 * 比べる値（§2.6.2 の 1）。性格特性はそのまま、ソーシャルスタイル・組織との相性・リスクは負なら 0。どれも Math.round(v × 100) ÷ 100
 * （採用向けと同じ丸めと負値の扱い。決定事項 2）
 */
function comparableValue(group: LongitudinalGroup, stored: number): number {
  const v = group !== "traits" && stored < 0 ? 0 : stored;
  return Math.round(v * 100) / 100;
}

/**
 * 応答の 1 回分の受験（保存値）を比べる値にする（§2.6.2 の 1・2）。保存値（丸めと負値の扱いの前の値）がまとまりですべてちょうど 0
 * なら、そのまとまりの値を null にして名前を blank に入れる（相性がすべて負なら、0 にした値で比べる。空にはしない）
 */
export function toComparableExam(dto: LongitudinalExamDto): ComparableExam {
  const values = {} as Record<LongitudinalGroup, readonly (number | null)[]>;
  const blank: LongitudinalGroupName[] = [];
  for (const group of BLANK_ORDER) {
    const stored = storedValues(dto.scores, group);
    if (stored.every((v) => v === 0)) {
      values[group] = Object.freeze(stored.map(() => null));
      blank.push(GROUP_NAMES[group]);
    } else {
      values[group] = Object.freeze(stored.map((v) => comparableValue(group, v)));
    }
  }
  return Object.freeze({
    submittedAt: new Date(dto.submittedAt),
    reliability: dto.reliability,
    occupationLabel: dto.occupationLabel,
    values: Object.freeze(values),
    blank: Object.freeze(blank),
  });
}

/** 比べる 1 行（項目名と、前回・今回の比べる値。算出されていないまとまりの値は null） */
export interface CompareRow {
  readonly label: string;
  readonly prev: number | null;
  readonly now: number | null;
}

/** まとまりの比べる行（LONGITUDINAL_ITEMS の順） */
export function compareRows(
  prev: ComparableExam,
  now: ComparableExam,
  group: LongitudinalGroup,
): readonly CompareRow[] {
  return Object.freeze(
    LONGITUDINAL_ITEMS[group].map((item, i) =>
      Object.freeze({
        label: item.label,
        prev: prev.values[group][i] ?? null,
        now: now.values[group][i] ?? null,
      }),
    ),
  );
}

/** 小数第 1 位に丸める（§2.6.2 の 3。Math.round(x × 10) ÷ 10） */
export function r1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** 差（§2.6.2 の 3）。r1(今回 − 前回)。どちらかが空なら null（比較できません） */
export function diffOf(row: CompareRow): number | null {
  if (row.prev === null || row.now === null) return null;
  return r1(row.now - row.prev);
}

/** 差の書き方（§2.6.2 の 4）。正は「+」と数、負は「−」（U+2212）と絶対値、0 は「±0」。数は JavaScript の数の文字 */
export function signedText(d: number): string {
  if (d > 0) return `+${d}`;
  if (d < 0) return `\u2212${Math.abs(d)}`;
  return "±0";
}

/** 比べる値の文字（§2.6.2 の 1。formatStep: 小数第 2 位まで、末尾の 0 を付けない。D07-05）。空は「-」 */
export function valueText(v: number | null): string {
  return v === null ? "-" : formatStep(v);
}

/**
 * 数え方（§2.6.2 の 6）。各行を、どちらかが空 → 比較できない（na）、差の絶対値が閾値未満 → 変化なし（flat）、正 → 上昇（up）、
 * 負 → 低下（down）に数える。差は diffOf（r1 で丸めた差）で比べる（閾値ちょうどは変化あり。規則 5）
 */
export function tally(
  rows: readonly CompareRow[],
  threshold: number,
): { up: number; down: number; flat: number; na: number } {
  const counts = { up: 0, down: 0, flat: 0, na: 0 };
  for (const row of rows) {
    const d = diffOf(row);
    if (d === null) counts.na += 1;
    else if (Math.abs(d) < threshold) counts.flat += 1;
    else if (d > 0) counts.up += 1;
    else counts.down += 1;
  }
  return counts;
}

/**
 * 変化の大きさ（§2.6.2 の 7）。性格特性の上昇と低下の数の和（moved）が 6 以上「大きい」、3 以上「中くらい」、それ未満「小さい」。
 * 性格特性に比較できない項目が 1 つでもあれば「比較できません」（na が真）
 */
export function changeSize(
  prev: ComparableExam,
  now: ComparableExam,
): { moved: number; label: "大きい" | "中くらい" | "小さい" | "比較できません"; na: boolean } {
  const counts = tally(compareRows(prev, now, "traits"), LONGITUDINAL_THRESHOLD.traits);
  const moved = counts.up + counts.down;
  const na = counts.na > 0;
  const label = na ? "比較できません" : moved >= 6 ? "大きい" : moved >= 3 ? "中くらい" : "小さい";
  return { moved, label, na };
}

/** 4 項目の比べる値の位置（LONGITUDINAL_ITEMS.risks の中の位置） */
const RETENTION_RISK_INDEXES: readonly number[] = Object.freeze(
  RETENTION_RISK_KEYS.map((key) => LONGITUDINAL_ITEMS.risks.findIndex((item) => item.key === key)),
);

/**
 * 離職リスクの平均と段階（§2.6.2 の 8。riskA）。4 項目のうち空でない値の平均を r1 で丸めた値（avg）で、75 以上 4、60 以上 3、
 * 42 以上 2、25 以上 1、それ未満 0。空でない値が無ければ判定できない（level -1、avg null）
 */
export function riskAverage(exam: ComparableExam): { level: number; avg: number | null } {
  const values = RETENTION_RISK_INDEXES.map((i) => exam.values.risks[i] ?? null).filter(
    (v): v is number => v !== null,
  );
  if (values.length === 0) return { level: -1, avg: null };
  const avg = r1(values.reduce((sum, v) => sum + v, 0) / values.length);
  const level = avg >= 75 ? 4 : avg >= 60 ? 3 : avg >= 42 ? 2 : avg >= 25 ? 1 : 0;
  return { level, avg };
}

/**
 * 現場のサインに数える 8 項目のコード（§2.6.2 の 9。項目ごとに 1 つまで数える）: 最近の様子が以前より元気がない・不満をこぼしている／
 * 入職時と比べた変化が以前より消極的になった／気になっていることが報告が少ない・遅刻・欠勤が増えた／他スタッフとの関係が特定の人と
 * 合わない・孤立気味
 */
const FIELD_SIGN_CODES: readonly (readonly [TrainingContextKey, readonly string[]])[] =
  Object.freeze([
    ["recentState", ["low_energy", "complaining"]],
    ["changeSinceJoining", ["less_proactive"]],
    ["concern", ["few_reports", "late_absent"]],
    ["relationship", ["specific_mismatch", "isolated"]],
  ]);

/** 現場のサイン（§2.6.2 の 9。riskB）。今回の 8 項目で数える（最大 4）。8 項目が無ければ 0 */
export function fieldSigns(context: TrainingContext | null): number {
  if (context === null) return 0;
  return FIELD_SIGN_CODES.filter(([key, codes]) => codes.includes(context[key])).length;
}

/**
 * サインを加味した段階（§2.6.2 の 10。riskLevel）。riskAverage の段階に、サインが 3 つ以上なら 4 以上、2 つなら 3 以上、1 つなら
 * 1 段階上げる（4 まで）。riskAverage が判定できなければ判定できない（level -1）。avg と signs は加味の前の値
 */
export function riskLevel(
  exam: ComparableExam,
  context: TrainingContext | null,
): { level: number; avg: number | null; signs: number } {
  const { level: base, avg } = riskAverage(exam);
  const signs = fieldSigns(context);
  if (base < 0) return { level: -1, avg, signs };
  let level = base;
  if (signs >= 3) level = Math.max(base, 4);
  else if (signs === 2) level = Math.max(base, 3);
  else if (signs === 1) level = Math.min(base + 1, 4);
  return { level, avg, signs };
}

const TOKYO_OFFSET_MS = 9 * 60 * 60 * 1000;

/** Asia/Tokyo の年・月（1〜12）・日 */
function tokyoDate(d: Date): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
} {
  const tokyo = new Date(d.getTime() + TOKYO_OFFSET_MS);
  return { year: tokyo.getUTCFullYear(), month: tokyo.getUTCMonth() + 1, day: tokyo.getUTCDate() };
}

/**
 * 月数（§2.6.2 の 12。months）。Asia/Tokyo の暦日で（今回の年 − 前回の年）× 12 +（今回の月 − 前回の月）。今回の日が前回の日より
 * 小さければ 1 を引く（時刻は見ない）
 */
export function monthsBetween(prev: Date, now: Date): number {
  const p = tokyoDate(prev);
  const n = tokyoDate(now);
  const months = (n.year - p.year) * 12 + (n.month - p.month);
  return n.day < p.day ? months - 1 : months;
}

/**
 * 期間の言い方（§2.6.2 の 13。spanWord）。月数 m が 1 未満「1か月未満」、10 未満「約{m}か月」、14 以下「約1年」、それより長いと
 * 「約{Math.round(m ÷ 12 × 2) ÷ 2}年」（「.5年」は「年半」。例 18 か月 →「約1年半」）
 */
export function spanWord(prev: Date, now: Date): string {
  const m = monthsBetween(prev, now);
  if (m < 1) return "1か月未満";
  if (m < 10) return `約${m}か月`;
  if (m <= 14) return "約1年";
  return `約${Math.round((m / 12) * 2) / 2}年`.replace(".5年", "年半");
}

/** 期間の帯（§2.6.2 の 14。spanText）。「{前回の年}年{月}月 → {今回の年}年{月}月（{期間の言い方}）」 */
export function spanText(prev: Date, now: Date): string {
  return `${formatYm(prev)} → ${formatYm(now)}（${spanWord(prev, now)}）`;
}

/**
 * 日付（§2.6.2 の 15）。「YYYY年M月D日」（ゼロ埋めしない。Asia/Tokyo）。lib/presentation/format-datetime.ts の formatYmd（ISO を
 * 「2026/9/7」にする。回答一覧）とは別の関数
 */
export function formatYmd(d: Date): string {
  const t = tokyoDate(d);
  return `${t.year}年${t.month}月${t.day}日`;
}

/** 年月（§2.6.2 の 14 の年月）。「YYYY年M月」（ゼロ埋めしない。Asia/Tokyo） */
export function formatYm(d: Date): string {
  const t = tokyoDate(d);
  return `${t.year}年${t.month}月`;
}

/** 1 年後の年月（§2.6.2 の 15）。「{年 + 1}年{月}月」（Asia/Tokyo の年月の年だけを 1 つ増やす） */
export function nextYearMonth(d: Date): string {
  const t = tokyoDate(d);
  return `${t.year + 1}年${t.month}月`;
}

/** 小数第 1 位に切り捨てる（§2.6.2 の 16・17） */
function floorOneDecimal(v: number): number {
  return Math.floor(v * 10) / 10;
}

/**
 * 信頼係数の書き方（§2.6.2 の 16。pct）。四捨五入した整数に「%」。ただし 40 未満の値が四捨五入で 40 以上になるときだけ、小数第 1 位に
 * 切り捨てる（例 39.6 →「39.6%」、39.4 →「39%」。低い回が「40%」に見えないように）
 */
export function trustText(v: number): string {
  const rounded = Math.round(v);
  if (v < LOW_TRUST && rounded >= LOW_TRUST) return `${floorOneDecimal(v)}%`;
  return `${rounded}%`;
}

/**
 * 信頼係数の低い回（§2.6.2 の 17。lowTrust）。前回・今回のうち 40 未満の回を「前回 {小数第 1 位に切り捨てた値}%」「今回 …%」の形で
 * 「・」でつなぐ。無ければ空の文字
 */
export function lowTrustText(prev: ComparableExam, now: ComparableExam): string {
  const parts: string[] = [];
  if (prev.reliability < LOW_TRUST) parts.push(`前回 ${floorOneDecimal(prev.reliability)}%`);
  if (now.reliability < LOW_TRUST) parts.push(`今回 ${floorOneDecimal(now.reliability)}%`);
  return parts.join("・");
}

/**
 * 算出されていない項目の文（§2.6.2 の 18。blankNote）。前回・今回のうち算出されていないまとまりがあるものを「前回：{名前を「・」で
 * つなぐ}」「今回：…」の形で「／」でつなぐ。無ければ空の文字
 */
export function blankNoteText(prev: ComparableExam, now: ComparableExam): string {
  const parts: string[] = [];
  if (prev.blank.length > 0) parts.push(`前回：${prev.blank.join("・")}`);
  if (now.blank.length > 0) parts.push(`今回：${now.blank.join("・")}`);
  return parts.join("／");
}

/** 回答のぶれの可能性（§2.6.2 の 19）。信頼係数の低い回がある、または月数が 1 未満 */
export function isShaky(prev: ComparableExam, now: ComparableExam): boolean {
  return lowTrustText(prev, now) !== "" || monthsBetween(prev.submittedAt, now.submittedAt) < 1;
}

/**
 * 1 年が過ぎた（11-6 §2.6.2 の 20）。受験の送信日時に Asia/Tokyo で 1 年を足した日時が now より前（<。足した日時ちょうどは過ぎて
 * いない）。11-7 の 1 年経過の帯と同じ規則。回答一覧の「受験から1年以上」（isOneYearOrMorePassed）は ≤ で、境目は関数の名前で分ける
 * （11 総論 8.3 の 2）
 */
export function isOneYearPassed(submittedAt: Date, now: Date): boolean {
  return addOneYearInTokyo(submittedAt).getTime() < now.getTime();
}

/**
 * 差の色（§2.6.2 の 21。dcol）。flat（変化なし）は #6B7785。リスクは差が正なら #C8503C、それ以外は #15805E。ほかは差が正なら
 * #2E7C9E、それ以外は #9A5A1C。use が "pill"（差の書き方の丸札の地。白い文字）のときだけ、リスクの差が正なら #C74E3A（参照元:
 * #C8503C。K-49。11-6 §2.17 の K-49 の表の 25）。既定の "mark"（スコア比較の棒と丸。値を文字でも出す小さな図で K-50 の対象外）は
 * 参照元の色のまま
 */
export function diffColor(
  d: number,
  isRisk: boolean,
  flat: boolean,
  use: "mark" | "pill" = "mark",
): string {
  if (flat) return "#6B7785";
  if (isRisk) {
    if (d > 0) return use === "pill" ? "#C74E3A" : "#C8503C";
    return "#15805E";
  }
  return d > 0 ? "#2E7C9E" : "#9A5A1C";
}

/**
 * 入力文のスコアの行（11-6 §2.6.3 の 14〜17 の各行）。両方の値があれば「{項目名} {前回}→{今回}（{差の書き方}・{変化あり／
 * 変化なし}）」（差の絶対値が閾値以上なら変化あり。規則 5）、どちらかが空なら「{項目名} {前回か -}→{今回か -}（比較できません）」。
 * 値は valueText（§2.6.2 の 1 の文字）、差は diffOf（r1 で丸めた差）。閾値は性格特性・ソーシャルスタイル 3、組織との相性・リスク 10
 * （LONGITUDINAL_THRESHOLD）
 */
export function scoreLine(row: CompareRow, threshold: number): string {
  const values = `${row.label} ${valueText(row.prev)}→${valueText(row.now)}`;
  const d = diffOf(row);
  if (d === null) return `${values}（比較できません）`;
  return `${values}（${signedText(d)}・${Math.abs(d) >= threshold ? "変化あり" : "変化なし"}）`;
}

/** 入力文に入れる文字の長さの上限（11-6 §2.6.3 の san。JavaScript の文字列の長さで数える） */
const PROMPT_TEXT_MAX = 200;

/**
 * 入力文に入れる文字の書き換え（11-6 §2.6.3 の san。参照元定義の HTML kh-app と同じ）。改行（\r と \n の続き）を半角の空白 1 つに、
 * 「【」を「（」に、「】」を「）」に、「■」と「#」を「・」にしてから、先頭から 200 文字で切る。入力文の 8 項目の表示名と、育成・
 * 定着の一手（AI の文）に当てる（8 項目の表示名は固定の文なので変わらない）
 */
export function sanitizeForPrompt(v: string): string {
  return v
    .replace(/[\r\n]+/g, " ")
    .replaceAll("【", "（")
    .replaceAll("】", "）")
    .replace(/[■#]/g, "・")
    .slice(0, PROMPT_TEXT_MAX);
}

/**
 * 名字（11-6 §2.6.7・11-7 §0.4）。氏名の前後の空白を除き、半角・全角の空白（U+0020・U+3000）で区切った最初の部分（区切りが無ければ
 * 氏名全体）。氏名が空（空白だけを含む）なら空の文字
 */
export function familyName(name: string): string {
  return name.trim().split(/[\u0020\u3000]/)[0] ?? "";
}

/**
 * 「」付け（11-6 §2.6.7 の quote）。前後の空白を除き、空なら空の文字（出さない）。「「」で始まっていればそのまま（空白を除いた文字）、
 * それ以外は「「」と「」」で囲む。レポートの引用（最優先の一手とそのほかの接し方の say）と、次の面談の最初の質問（ask）に当てる
 */
export function quoteSay(s: string): string {
  const text = s.trim();
  if (text === "") return "";
  return text.startsWith("「") ? text : `「${text}」`;
}

/** 根拠（readings の ev）のそろえ方（11-6 §2.6.7 の出力の読み方）。「／」「/」と前後の空白を「／」1 字にする */
export function normalizeEv(ev: string): string {
  return ev.replace(/\s*[／/]\s*/g, "／");
}

/* eslint-disable no-useless-escape -- 11-6 §2.6.7 の正規表現を一字一句写す（参照元のまま残した「\[」「\/」も消さない） */
/**
 * 理由の文と根拠（ev）の中の「項目名 数→数」（11-6 §2.6.7 の正規表現。参照元定義の HTML kh-app のまま）。1 つ目が項目名、2 つ目が
 * 前回の数、3 つ目が今回の数。g が付いているので matchAll だけで使う（exec・test は lastIndex を書き換えるので使わない）
 */
const EVIDENCE_PATTERN =
  /([^\s\d.,，:：;；→、。「」『』（）()［］\[\]／\/・]+)[ \u3000]?([\d.]+)→([\d.]+)/g;
/* eslint-enable no-useless-escape */

/** 理由の文の部分（太字にする「項目名 数→数」と、そのほかの文字） */
export interface EvidencePart {
  readonly text: string;
  readonly strong: boolean;
}

/**
 * 理由の文の太字（11-6 §2.6.7。qwhy・fwhy・ngwhy・goalwhy）。文を EVIDENCE_PATTERN で分け、合った部分を「{1 つ目} {2 つ目}→{3 つ目}」
 * （項目名と数の間は半角の空白 1 つ）にして strong を真にする。ほかの部分は文字のまま（空の部分は入れない）。部品は strong の部分を
 * strong の要素で包む（HTML の文字を組み立てない。§2.11）
 */
export function splitEvidence(text: string): readonly EvidencePart[] {
  const parts: EvidencePart[] = [];
  let rest = 0;
  for (const m of text.matchAll(EVIDENCE_PATTERN)) {
    if (m.index > rest) {
      parts.push(Object.freeze({ text: text.slice(rest, m.index), strong: false }));
    }
    parts.push(Object.freeze({ text: `${m[1] ?? ""} ${m[2] ?? ""}→${m[3] ?? ""}`, strong: true }));
    rest = m.index + m[0].length;
  }
  if (rest < text.length) parts.push(Object.freeze({ text: text.slice(rest), strong: false }));
  return Object.freeze(parts);
}

/** 項目名 → まとまりと位置（LONGITUDINAL_ITEMS。項目名は 4 つのまとまりを通して重ならない） */
const ITEM_BY_LABEL: ReadonlyMap<
  string,
  { readonly group: LongitudinalGroup; readonly index: number }
> = new Map(
  BLANK_ORDER.flatMap((group) =>
    LONGITUDINAL_ITEMS[group].map(
      (item, index) => [item.label, Object.freeze({ group, index })] as const,
    ),
  ),
);

/** 良い変化・注意したい変化の 1 行（11-6 §2.6.7。数は AI の文ではなく、実際の比べる値） */
export interface PanelItem {
  readonly label: string;
  readonly prev: number;
  readonly now: number;
  readonly isRisk: boolean;
  readonly d: number; // 差（diffOf。r1 で丸めた今回 − 前回）
}

/**
 * 良い変化（type a）・注意したい変化（type b）の項目（11-6 §2.6.7 の拾い方）。その種類の readings の根拠（ev を normalizeEv で
 * そろえたもの）から EVIDENCE_PATTERN に合う部分を順に見て、1 つ目（前後の空白を除く）を項目名とする。4 つのまとまりの項目名の
 * どれかで、両方の値があり、差（diffOf）の絶対値がそのまとまりの閾値以上で、リスクなら向きが合う（a は下がった、b は上がった）
 * ものだけを、最初に出た順に項目名ごとに 1 回ずつ並べる（「メンタル不服のリスク」のように項目名と一致しないものは拾わない）。
 * readings は、部品が title の空のものを除いてから渡す
 */
export function pickPanelItems(
  prev: ComparableExam,
  now: ComparableExam,
  readings: readonly { readonly type: ReadingType; readonly ev: string }[],
  type: "a" | "b",
): readonly PanelItem[] {
  const picked = new Map<string, PanelItem>();
  for (const reading of readings) {
    if (reading.type !== type) continue;
    for (const m of normalizeEv(reading.ev).matchAll(EVIDENCE_PATTERN)) {
      const label = (m[1] ?? "").trim();
      const item = ITEM_BY_LABEL.get(label);
      if (item === undefined || picked.has(label)) continue;
      const p = prev.values[item.group][item.index] ?? null;
      const n = now.values[item.group][item.index] ?? null;
      if (p === null || n === null) continue;
      const d = r1(n - p);
      if (Math.abs(d) < LONGITUDINAL_THRESHOLD[item.group]) continue;
      const isRisk = item.group === "risks";
      if (isRisk && (type === "a" ? d >= 0 : d <= 0)) continue;
      picked.set(label, Object.freeze({ label, prev: p, now: n, isRisk, d }));
    }
  }
  return Object.freeze([...picked.values()]);
}

/** 離職リスクのカードの色（11-6 §2.6.7。別表C の C.6 の .chip のクラス。n は白） */
export type RiskChipTone = "n" | "good" | "bad";

/** 離職リスクのカードの目盛りの塗りの色（§2.6.7: 悪い色 #C8503C、良い色 #1D9E75、白 #6C5CC4） */
const RISK_CHIP_FILL: Readonly<Record<RiskChipTone, string>> = Object.freeze({
  bad: "#C8503C",
  good: "#1D9E75",
  n: "#6C5CC4",
});

/** 離職リスクのカードの説明に並べる 4 項目の差（両方の値があり、差の絶対値が 10 以上） */
export interface RiskChipMove {
  readonly label: string;
  readonly d: number; // 差（diffOf）
  readonly text: string; // 差の書き方（signedText）
  readonly dir: "up" | "dn"; // 太字の差のクラス（差が正なら up、それ以外は dn）
}

/**
 * 離職リスクのカード（11-6 §2.6.7 のカードの規則）。文言は部品が AI_TEXTS.longitudinal.report.risk で選ぶ。
 * - levels: 前回（p）・今回（s）のスコアだけの段階（riskAverage）と、サインを加味した今回の段階（n。riskLevel）。判定できなければ −1
 * - avg: 前回・今回の 4 項目の平均（r1 で丸めた値。最下段の「{avgP} → {avgS}」）
 * - na: p か s が −1（値「比較できません」と説明だけを出す。目盛りと最下段は出さない）
 * - tone: na なら白（規則の初めの「s が −1 なら白」を含む）。それ以外は、n が 3 以上か p が 0 以上で s > p なら悪い色、p が 0 以上で
 *   s < p なら良い色、それ以外は n が 1 以下なら良い色、それ以外は白
 * - bump（上げ）: サインが 1 つ以上で n > s。near（ほぼ同じ）: p・s が 0 以上で p ≠ s、|avgS − avgP| < 10
 * - main（主に出す段階。目盛りは 0 から main までを fill の色で塗る）: 上げなら n、それ以外は s
 * - fromKind（前回の言い方）: p と s が同じ段階なら same、ほぼ同じなら near、それ以外は arrow（「{前回の段階の名前} →」）
 * - moves: 4 項目のうち両方の値があり差の絶対値が 10 以上の項目を、項目の並び（不祥事〜就業辞退のうち 4 項目の順）で
 * context は生成のときの 8 項目の写し（latest.trainingContext。§2.6.8）
 */
export interface RiskChipView {
  readonly tone: RiskChipTone;
  readonly na: boolean;
  readonly levels: { readonly p: number; readonly s: number; readonly n: number };
  readonly avg: { readonly p: number | null; readonly s: number | null };
  readonly bump: boolean;
  readonly near: boolean;
  readonly main: number;
  readonly fromKind: "same" | "near" | "arrow";
  readonly moves: readonly RiskChipMove[];
  readonly fill: string;
}

/** 離職リスクのカードの差を並べる閾値（§2.6.7。|今回 − 前回| ≥ 10） */
const RISK_MOVE_MIN = 10;

/** 離職リスクのカード（RiskChipView の規則。11-6 §2.6.7） */
export function riskChip(
  prev: ComparableExam,
  now: ComparableExam,
  context: TrainingContext | null,
): RiskChipView {
  const p = riskAverage(prev);
  const s = riskAverage(now);
  const n = riskLevel(now, context);
  const na = p.level === -1 || s.level === -1;
  let tone: RiskChipTone;
  // 規則の初めの「s が −1 なら白」は na に含まれる（na のカードは白。p だけが −1 のときも白）
  if (na) tone = "n";
  else if (n.level >= 3 || (p.level >= 0 && s.level > p.level)) tone = "bad";
  else if (p.level >= 0 && s.level < p.level) tone = "good";
  else tone = n.level <= 1 ? "good" : "n";
  const bump = n.signs >= 1 && n.level > s.level;
  const near =
    p.level >= 0 &&
    s.level >= 0 &&
    p.level !== s.level &&
    p.avg !== null &&
    s.avg !== null &&
    Math.abs(s.avg - p.avg) < 10;
  const moves: RiskChipMove[] = [];
  compareRows(prev, now, "risks").forEach((row, i) => {
    if (!RETENTION_RISK_INDEXES.includes(i)) return;
    const d = diffOf(row);
    if (d === null || Math.abs(d) < RISK_MOVE_MIN) return;
    moves.push(
      Object.freeze({ label: row.label, d, text: signedText(d), dir: d > 0 ? "up" : "dn" }),
    );
  });
  return Object.freeze({
    tone,
    na,
    levels: Object.freeze({ p: p.level, s: s.level, n: n.level }),
    avg: Object.freeze({ p: p.avg, s: s.avg }),
    bump,
    near,
    main: bump ? n.level : s.level,
    fromKind: p.level === s.level ? "same" : near ? "near" : "arrow",
    moves: Object.freeze(moves),
    fill: RISK_CHIP_FILL[tone],
  });
}

/** スコア比較のまとまりの並び（11-6 §2.6.7 の表: 性格特性 → リスク → 組織との相性 → ソーシャルスタイル。入力文の並びとは違う） */
export const LONGITUDINAL_DISPLAY_ORDER: readonly LongitudinalGroup[] = Object.freeze([
  "traits",
  "risks",
  "compatibility",
  "socialStyles",
]);

/** スコア比較の目盛りの最大（§2.6.7 の表: 性格特性・ソーシャルスタイル 30、リスク・組織との相性 100） */
const LONGITUDINAL_MAX: Readonly<Record<LongitudinalGroup, number>> = Object.freeze({
  traits: 30,
  risks: 100,
  compatibility: 100,
  socialStyles: 30,
});

/** スコア比較の 1 行（両方の値がある項目だけ。11-6 §2.6.7） */
export interface ScoreCompareRow {
  readonly label: string;
  readonly prev: number;
  readonly now: number;
  readonly d: number; // 差（diffOf）
  readonly flat: boolean; // 変化なし（差の絶対値が閾値未満。初めは隠す行）
  readonly isRisk: boolean;
  readonly prevPos: number; // 前回の位置（値 ÷ 最大 × 100 を 0〜100 に収めた %）
  readonly nowPos: number; // 今回の位置（同じ）
  readonly color: string; // 棒と今回の丸の色（diffColor の mark）
  readonly pill: string; // 差の書き方の丸札の地（diffColor の pill）
  readonly text: string; // 差の書き方（signedText）
}

/** スコア比較の 1 つのまとまり */
export interface ScoreCompareGroup {
  readonly group: LongitudinalGroup;
  readonly max: number;
  readonly threshold: number;
  /** すべての項目が比較できない（見出しの行と「算出されていない回があるため、比較できません」だけを出す。数え方の札は出さない） */
  readonly allNa: boolean;
  /** 数え方（tally。すべて比較できないまとまりの変化なしは 0） */
  readonly counts: {
    readonly up: number;
    readonly down: number;
    readonly flat: number;
    readonly na: number;
  };
  /** 上昇と低下（リスクは悪化と改善）の札を出すか（和が 1 以上）。偽で allNa でなければ「変化のあった項目はありません」 */
  readonly showCounts: boolean;
  readonly rows: readonly ScoreCompareRow[];
}

/** スコア比較（11-6 §2.6.7 の 11）。flatTotal は切り替えのボタンの「変化の小さい{n}項目」の n（4 つのまとまりの変化なしの和） */
export interface ScoreComparison {
  readonly groups: readonly ScoreCompareGroup[];
  readonly flatTotal: number;
}

/** スコア比較の位置（%）。値 ÷ 最大 × 100 を 0〜100 に収める（負の値は 0、最大を超える値は 100） */
function positionOf(v: number, max: number): number {
  return Math.min(100, Math.max(0, (v / max) * 100));
}

/**
 * スコア比較の組み立て（11-6 §2.6.7 の 11・§2.6.2 の規則 5・6・21）。まとまりを LONGITUDINAL_DISPLAY_ORDER の順に、行は両方の値が
 * ある項目だけを LONGITUDINAL_ITEMS の順に並べる。変化なしは差の絶対値が閾値未満、色は diffColor（棒と丸は mark、丸札は pill）
 */
export function buildScoreComparison(prev: ComparableExam, now: ComparableExam): ScoreComparison {
  const groups = LONGITUDINAL_DISPLAY_ORDER.map((group): ScoreCompareGroup => {
    const max = LONGITUDINAL_MAX[group];
    const threshold = LONGITUDINAL_THRESHOLD[group];
    const isRisk = group === "risks";
    const all = compareRows(prev, now, group);
    const counts = Object.freeze(tally(all, threshold));
    const rows: ScoreCompareRow[] = [];
    for (const row of all) {
      const d = diffOf(row);
      if (row.prev === null || row.now === null || d === null) continue;
      const flat = Math.abs(d) < threshold;
      rows.push(
        Object.freeze({
          label: row.label,
          prev: row.prev,
          now: row.now,
          d,
          flat,
          isRisk,
          prevPos: positionOf(row.prev, max),
          nowPos: positionOf(row.now, max),
          color: diffColor(d, isRisk, flat),
          pill: diffColor(d, isRisk, flat, "pill"),
          text: signedText(d),
        }),
      );
    }
    const allNa = counts.na === all.length;
    return Object.freeze({
      group,
      max,
      threshold,
      allNa,
      counts,
      showCounts: !allNa && counts.up + counts.down >= 1,
      rows: Object.freeze(rows),
    });
  });
  return Object.freeze({
    groups: Object.freeze(groups),
    flatTotal: groups.reduce((sum, g) => sum + g.counts.flat, 0),
  });
}

/** 次回の受験で確かめることの下の文の種類（11-6 §2.6.7 の 12） */
export type NextCheckBody =
  | { readonly kind: "nextVisible"; readonly ymd: string } // 次の受験を見てよい（ymd は次の受験の日付。formatYmd）
  | { readonly kind: "nextHidden" } // 次の受験があるが見てはいけない
  | { readonly kind: "passed" } // 次の受験が無く、1 年が過ぎた
  | { readonly kind: "notYet" }; // それ以外

/** 次回の受験で確かめることの見出しと文の種類（文言は AI_TEXTS.longitudinal.report.next） */
export interface NextCheckView {
  /** plain は「次回の受験で確かめること」、withYm は「次回の受験（{ym}ごろ）で確かめること」 */
  readonly heading: "plain" | "withYm";
  /** 今回の 1 年後の年月（nextYearMonth。見出しの withYm と、文の passed の目安） */
  readonly ym: string;
  readonly body: NextCheckBody;
}

/**
 * 次回の受験で確かめることの見出しと文（11-6 §2.6.7 の 12）。見出しは、次の受験があるか 1 年が過ぎた（isOneYearPassed。§2.6.2 の 20）
 * なら plain、それ以外は withYm。文は、次の受験を見てよいなら nextVisible、次の受験があるが見てはいけないなら nextHidden、次の受験が
 * 無く 1 年が過ぎたなら passed、それ以外は notYet。current は今回の受験、next は応答の next、now は基準時刻（応答の
 * links.generatedAt）
 */
export function nextCheckView(input: {
  readonly current: { readonly submittedAt: Date };
  readonly next: { readonly visible: boolean; readonly submittedAt: string | null } | null;
  readonly now: Date;
}): NextCheckView {
  const { current, next, now } = input;
  const passed = isOneYearPassed(current.submittedAt, now);
  let body: NextCheckBody;
  if (next !== null && next.visible && next.submittedAt !== null) {
    body = { kind: "nextVisible", ymd: formatYmd(new Date(next.submittedAt)) };
  } else if (next !== null) body = { kind: "nextHidden" };
  else body = passed ? { kind: "passed" } : { kind: "notYet" };
  return Object.freeze({
    heading: next !== null || passed ? "plain" : "withYm",
    ym: nextYearMonth(current.submittedAt),
    body: Object.freeze(body),
  });
}
