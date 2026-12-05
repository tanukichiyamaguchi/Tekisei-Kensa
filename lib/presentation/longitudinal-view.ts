// 経年比較のタブ（11-7）の画面の規則（11-7 §3.8 の longitudinal-view.ts）。画面と印刷と、組み合わせの候補を選ぶサーバが使う。
// Firestore・API・React・window・lib/db・@anthropic-ai を読まない純関数（型だけの import は使ってよい。Client の部品からも読む）。
// 11-6 の計算（月数・日付・名字など）は longitudinal-calc.ts に置き、ここに写さない。11-7 §2.18 に無い固定の文字（受験回のボタンの
// 「{n}回目｜{受験日}」、いま開いている結果の「{氏名}｜{受験日} 受験」、受験回の「{n}回目の」「新しい」、名字の「{名字}さん」
// 「この方」）は、ここの関数に置く（文言の定数 KH_TEXTS は §2.18 のキーと値のまま）。組み合わせ画面の空の氏名の「（氏名なし）」も、
// いま開いている結果・候補の行・確認の枠で同じ関数（nameOrNone）を使う
import { parseComparisonScope, toComparisonQuery } from "./comparison-scope-params";
import { formatHm } from "./format-datetime";
import {
  blankNoteText,
  familyName,
  formatYm,
  formatYmd,
  lowTrustText,
  monthsBetween,
  nextYearMonth,
  toComparableExam,
} from "./longitudinal-calc";
import { KH_TEXTS } from "./longitudinal-texts";
import type { AiGenerationStatus } from "@/lib/ai/types";
import type { LongitudinalAiDto, LongitudinalExamDto } from "@/lib/services/dto/ai";
import type {
  LongitudinalCandidateDto,
  LongitudinalExamRefDto,
} from "@/lib/services/dto/longitudinal";

/** 開いている操作の画面（11-7 §2.4 の状態 3）。組み合わせ画面（pick）・専用リンク画面（req）。開いていなければ null */
export type LongitudinalSubView = "req" | "pick" | null;

/** 経年比較のタブの状態（11-7 §2.4 の表の 1〜8。3 は pick と req に分け、7 は hiddenNext） */
export type LongitudinalScreen =
  "hidden" | "generating" | "pick" | "req" | "report" | "ready" | "newer" | "hiddenNext" | "lock";

/**
 * 状態の決め方（11-7 §2.4。11-6 §2.6.1 の表の順）。上から順に最初に当たるものを返す: 表示制限（access が hidden）→ 作成中（status が
 * generating）→ 組み合わせ画面（sub が pick）→ 専用リンク画面（sub が req で、次の受験が無いときだけ。次の受験があれば基本の状態）→
 * レポート（latest あり）→ 確認画面（previous あり）→ 新しい受験の案内（次の受験があり見える）→ 表示制限（次の受験があり見えない。
 * 状態 7）→ ロック画面（前回も次の受験も無い）
 */
export function decideLongitudinalScreen(input: {
  readonly dto: LongitudinalAiDto; // 11-6 の応答（links を含む）
  readonly status: AiGenerationStatus; // 11-6 のフックの今の状態
  readonly sub: LongitudinalSubView;
}): LongitudinalScreen {
  const { dto, status, sub } = input;
  if (dto.access === "hidden") return "hidden";
  if (status === "generating") return "generating";
  if (sub === "pick") return "pick";
  if (sub === "req" && dto.next === null) return "req";
  if (dto.latest !== null) return "report";
  if (dto.previous !== null) return "ready";
  if (dto.next !== null) return dto.next.visible ? "newer" : "hiddenNext";
  return "lock";
}

/**
 * 表示制限か（11-7 §2.3 の状態 1・7）。access が hidden（状態 1）か、前回が無く、次の受験があり見えない（状態 7）。1 年経過の帯から
 * 頼まれても専用リンク画面を開かない条件（§2.9）と、作成のボタンの「表示制限でない」（§2.11.1）に使う
 */
export function isLongitudinalHidden(dto: LongitudinalAiDto): boolean {
  if (dto.access === "hidden") return true;
  return dto.previous === null && dto.next !== null && !dto.next.visible;
}

/**
 * 受験回の並び（links.exams）の中の「{n}回目の」（11-7 §2.6.2。n は位置 + 1）。並びに無ければ「新しい」。KH_TEXTS.openNth に入れて
 * 「2回目の結果を開く」「新しい結果を開く」にする
 */
export function nthLabel(exams: readonly LongitudinalExamRefDto[], resultId: string): string {
  const index = exams.findIndex((exam) => exam.resultId === resultId);
  return index < 0 ? "新しい" : `${index + 1}回目の`;
}

/** 受験回のボタンの文字（11-7 §2.6.1）。「{n}回目｜{受験日}」（ymd は formatExamDate の値） */
export function examButtonText(n: number, ymd: string): string {
  return `${n}回目｜${ymd}`;
}

/**
 * 受験日（11-7 §2.6.1・§2.10.1・§2.11）。11-6 の formatYmd（「YYYY年M月D日」。Asia/Tokyo）に、dates の中に同じ日（Asia/Tokyo の暦日）が
 * 2 つ以上あるときだけ「 HH:MM」（24 時間・ゼロ埋め。前に半角の空白）を足す。dates は d を含む並び（受験回の並び、候補と今回、確認の
 * 枠と確認画面の前回と今回）
 */
export function formatExamDate(d: Date, dates: readonly Date[]): string {
  const ymd = formatYmd(d);
  const sameDay = dates.filter((date) => formatYmd(date) === ymd).length;
  return sameDay >= 2 ? `${ymd} ${formatHm(d.toISOString())}` : ymd;
}

/**
 * ロック画面の本文（11-7 §2.7）。受験日（submittedAt）から基準時刻（now。応答の links.generatedAt）までの月数（11-6 の monthsBetween）が
 * 11 未満なら young で、ym は再受験の目安（受験の翌年の同じ月。nextYearMonth）。それ以外は受験の年月（formatYm）。文は young なら
 * KH_TEXTS.lockYoung(ym)、それ以外は KH_TEXTS.lockOld(ym)
 */
export function lockBody(
  submittedAt: Date,
  now: Date,
): { readonly young: boolean; readonly ym: string } {
  const young = monthsBetween(submittedAt, now) < 11;
  return Object.freeze({ young, ym: young ? nextYearMonth(submittedAt) : formatYm(submittedAt) });
}

/** 確認画面の警告（11-7 §2.11 の 3）。trust・blank の text は 11-6 の lowTrustText・blankNoteText の値（括弧の中に入れる） */
export type ReadyWarning =
  | { readonly kind: "order" }
  | { readonly kind: "name"; readonly prevName: string }
  | { readonly kind: "trust"; readonly text: string }
  | { readonly kind: "blank"; readonly text: string }
  | { readonly kind: "final" };

/** 前回の受験日（送信の日時）が今回より後か（11-7 §2.11 の警告 1。I-M7-1 により起きないが、守りとして残す） */
function isPreviousLater(
  previous: { readonly submittedAt: string },
  current: { readonly submittedAt: string },
): boolean {
  return Date.parse(previous.submittedAt) > Date.parse(current.submittedAt);
}

/**
 * 確認画面の警告（11-7 §2.11 の 3）。当てはまるものだけを、前回の受験日が後（order）→ 氏名が違う（name。半角・全角の空白を除いて
 * 比べる。prevName は前回の氏名）→ 信頼係数が 40% 未満の回がある（trust）→ 算出されていないまとまりがある（blank）の順に並べ、最後に
 * いつも final を置く
 */
export function readyWarnings(input: {
  readonly previous: LongitudinalExamDto;
  readonly current: LongitudinalExamDto;
}): readonly ReadyWarning[] {
  const { previous, current } = input;
  const prev = toComparableExam(previous);
  const now = toComparableExam(current);
  const warnings: ReadyWarning[] = [];
  if (isPreviousLater(previous, current)) warnings.push({ kind: "order" });
  if (normName(previous.respondentName) !== normName(current.respondentName)) {
    warnings.push({ kind: "name", prevName: previous.respondentName });
  }
  const trust = lowTrustText(prev, now);
  if (trust !== "") warnings.push({ kind: "trust", text: trust });
  const blank = blankNoteText(prev, now);
  if (blank !== "") warnings.push({ kind: "blank", text: blank });
  warnings.push({ kind: "final" });
  return Object.freeze(warnings);
}

/**
 * 作成のボタンを押せるか（11-7 §2.11.1。11-6 §2.6.4 の条件と同じ）: この画面で作成中でない（startedHere が偽）、状態が generating で
 * ない、前回がある、表示制限でない、レポートがまだ無い、前回の受験日が今回より後でない（警告 1 が無い）、経年比較が有効（応答の
 * enabled）。startedHere には「この画面で始めた作成の最中か」を渡す（作成が終わったら偽に戻し、失敗の後に押し直せるようにする。
 * 11-6 §2.6.4）。locked（省くと偽）は、この画面の生成の要求が 404 だった後（11-6 §2.6.4 の表の 404。フックの locked）で、真なら
 * 再読み込みまで押せない
 */
export function canPressGenerate(input: {
  readonly dto: LongitudinalAiDto;
  readonly status: AiGenerationStatus;
  readonly startedHere: boolean;
  readonly locked?: boolean | undefined;
}): boolean {
  const { dto, status, startedHere } = input;
  return (
    input.locked !== true &&
    !startedHere &&
    status !== "generating" &&
    dto.previous !== null &&
    !isLongitudinalHidden(dto) &&
    dto.latest === null &&
    !isPreviousLater(dto.previous, dto.current) &&
    dto.enabled
  );
}

/**
 * 経年比較のパネルの見えている状態（11-7 §2.4・§2.11.1。decideLongitudinalScreen と canPressGenerate に渡す status）。status はフックの
 * 今の値（保存値）、requesting はこの画面の生成の要求の応答を待っているか（フックの busy が requesting）、pollingTimedOut は読み直しが
 * 10 分たっても generating のままだったか。
 * - requesting なら generating（11-6 §2.6.4 の「押したらすぐ出す」。応答を待つ間は作成中を出す）
 * - pollingTimedOut で status が generating なら not_generated（確認画面に戻し、エラーの枠に errors.slow を出して、ボタンを押せる
 *   ようにする。サーバは 10 分を過ぎた generating を滞留として作り直す。11-6 §2.6.4・§3.5）
 * - それ以外は status のまま
 */
export function shownLongitudinalStatus(input: {
  readonly status: AiGenerationStatus;
  readonly requesting: boolean;
  readonly pollingTimedOut: boolean;
}): AiGenerationStatus {
  if (input.requesting) return "generating";
  if (input.pollingTimedOut && input.status === "generating") return "not_generated";
  return input.status;
}

/**
 * 氏名の比べ方（11-7 §2.12・§3.8）。半角・全角の空白（U+0020・U+3000）をすべて除く。組み合わせ画面の検索（§2.10.1）、候補の
 * 「氏名が同じか」（§2.10.2）、確認画面の氏名の警告（§2.11）が使う
 */
export function normName(s: string): string {
  return s.replace(/[\u0020\u3000]/g, "");
}

/** 画面での呼び方（11-7 §0.4）。名字（11-6 の familyName）があれば「{名字}さん」、無ければ（氏名が空・空白だけ）「この方」 */
export function shortName(name: string): string {
  const family = familyName(name);
  return family === "" ? "この方" : `${family}さん`;
}

/**
 * 組み合わせ画面の検索（11-7 §2.10.1）。検索語から半角・全角の空白を除いた文字（normName）が、候補の氏名から空白を除いた文字に含まれる
 * 候補だけを、並びを変えずに返す（部分一致。大文字小文字はそのまま比べる）。空白を除いて空なら全件
 */
export function filterCandidates<T extends { readonly name: string }>(
  list: readonly T[],
  query: string,
): readonly T[] {
  const q = normName(query);
  if (q === "") return list;
  return list.filter((candidate) => normName(candidate.name).includes(q));
}

/** 組み合わせ画面の氏名（11-7 §2.10.1・§2.10.3。いま開いている結果・候補の行・確認の枠）。空なら「（氏名なし）」 */
export function nameOrNone(name: string): string {
  return name === "" ? KH_TEXTS.noName : name;
}

/** 組み合わせ画面のいま開いている結果の太字（11-7 §2.10.1）。「{氏名}｜{受験日} 受験」。氏名が空なら「（氏名なし）」 */
export function hereText(name: string, ymd: string): string {
  return `${nameOrNone(name)}｜${KH_TEXTS.examOn(ymd)}`;
}

/**
 * ほかの受験回・次の受験の結果詳細を、経年比較のタブを選んだ状態で開く URL（11-7 §2.6.1）。今の URL のクエリ（search。先頭の「?」は
 * あってもなくてもよい）の比較組織（scope・teamCode。正しい値のときだけ）を残し、ai=longitudinal を付ける（ほかの画面の状態は残さない）
 */
export function longitudinalHref(resultId: string, search: string): string {
  const params = new URLSearchParams(search);
  const scope = toComparisonQuery(
    parseComparisonScope({
      scope: params.get("scope") ?? undefined,
      teamCode: params.get("teamCode") ?? undefined,
    }),
  );
  const query = scope === "" ? "ai=longitudinal" : `${scope}&ai=longitudinal`;
  return `/admin/results/${encodeURIComponent(resultId)}?${query}`;
}

/** 確認の枠の 1 行の受験（氏名と受験日） */
interface ConfirmSide {
  readonly name: string;
  readonly submittedAt: string;
}

/**
 * 組み合わせ画面の確認の枠の前回と今回（11-7 §2.10.3）。選んだ候補が今回より後（later）なら 前回 = 今回・今回 = 候補で、いま開いて
 * いる結果は前回の側（hereIsPrev が真）。前なら 前回 = 候補・今回 = 今回
 */
export function confirmPairOf(
  current: ConfirmSide,
  candidate: LongitudinalCandidateDto,
): { readonly prev: ConfirmSide; readonly now: ConfirmSide; readonly hereIsPrev: boolean } {
  return candidate.later
    ? Object.freeze({ prev: current, now: candidate, hereIsPrev: true })
    : Object.freeze({ prev: candidate, now: current, hereIsPrev: false });
}
