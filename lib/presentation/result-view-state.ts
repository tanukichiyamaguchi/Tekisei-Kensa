// 結果詳細の画面の状態（11-4 §2.18・§3.5 の result-view-state.ts）。たたんでいるセクション・16の特性の並び・開いている項目の説明・
// 第二候補を出しているか・接し方のタブ・AI 解説の表示中のタブ・経年比較のスコア比較で変化なしも出しているかの 7 項目と、PDF（11-5）の
// 要求と印刷トークンに載せるクエリの形。
// 純関数で、React・window・Next.js に触れない。画面の状態は保存しない（部品の Context とモジュールの変数だけ。11-4 §3.1）。
// 第二候補（secondOpen）は育て方、タブ（viewerStyle）は接し方の部品が使う（§2.13.4・§2.14.4）。AI 解説の表示中のタブ（aiTab。
// クエリの ai）と経年比較のスコア比較で変化なしも出しているか（aiKeinenFlat。クエリの kflat）は 11-6 §3.7.6 で、結果詳細のページは
// URL の ai を初めのタブに使い、kflat は読まない（画面の初めはいつも偽。経年比較のレポートが切り替えのたびに書く）。
// 7 項目は、ダウンロード（11-5 §2.4.4）が今の状態を読んで PDF の要求のクエリに付け、サーバが印刷トークンの view
// （encodeResultViewState(view).toString()。11-5 §3.5）に入れて印刷用ページへ渡す。印刷用ページはトークンの view を
// decodeResultViewState で読み、部品の初めの状態にする。
// セクションの id は印刷用ページの改ページの規則（11-5 の PDF_SECTION_IDS）と同じ
import { DEFAULT_VIEWER_STYLE, type TraitSortOrder } from "./result-detail-rules";
import { isAiAnalysisKind, type AiAnalysisKind } from "@/lib/ai/kinds";
import {
  SOCIAL_STYLE_KEYS,
  TRAIT_KEYS,
  type SocialStyleKey,
  type TraitKey,
} from "@/lib/scoring/types";

/** 新しいレイアウトの 7 セクションの id（§2.1。上からの順） */
export const RESULT_SECTION_IDS = [
  "rs-ov",
  "rs-tr",
  "rs-rk",
  "rs-fit",
  "rs-pf",
  "rs-ln",
  "rs-ss",
] as const;
export type ResultSectionId = (typeof RESULT_SECTION_IDS)[number];

export interface ResultViewState {
  readonly folded: readonly ResultSectionId[]; // たたんでいるセクション（RESULT_SECTION_IDS の順）
  readonly traitSort: TraitSortOrder; // 16の特性の並び
  readonly traitHelp: TraitKey | null; // 開いている項目の説明
  readonly secondOpen: boolean; // 第二候補を出しているか
  readonly viewerStyle: SocialStyleKey; // 接し方のタブ（見ている人のスタイル）
  readonly aiTab: AiAnalysisKind; // AI 解説の表示中のタブ（11-6 §3.7.6）
  readonly aiKeinenFlat: boolean; // 経年比較のスコア比較で変化なしも出しているか（11-6 §3.7.6）
}

export const DEFAULT_RESULT_VIEW_STATE: ResultViewState = Object.freeze({
  folded: Object.freeze([]),
  traitSort: "score",
  traitHelp: null,
  secondOpen: false,
  viewerStyle: DEFAULT_VIEWER_STYLE,
  aiTab: "recruitment",
  aiKeinenFlat: false,
});

const TRAIT_SORT_ORDERS: readonly TraitSortOrder[] = ["score", "diff", "def"];

function isOneOf<T extends string>(values: readonly T[], value: string | undefined): value is T {
  return value !== undefined && (values as readonly string[]).includes(value);
}

/** たたみ方を RESULT_SECTION_IDS の順に並べ直す（知らない id と重複は落ちる） */
function inSectionOrder(ids: Iterable<string>): readonly ResultSectionId[] {
  const set = new Set(ids);
  return Object.freeze(RESULT_SECTION_IDS.filter((id) => set.has(id)));
}

/**
 * 画面の状態 → クエリ（§2.18）。既定と同じ項目は省く: fold=rs-tr,rs-rk（RESULT_SECTION_IDS の順にカンマで）、sort=diff・def、
 * help={特性の識別子}、second=1、viewer={スタイルの識別子}、ai=training・longitudinal、kflat=1（11-6 §3.7.6）。既定だけなら空
 * （toString() が ""）
 */
export function encodeResultViewState(state: ResultViewState): URLSearchParams {
  const params = new URLSearchParams();
  const folded = inSectionOrder(state.folded);
  if (folded.length > 0) params.set("fold", folded.join(","));
  if (state.traitSort !== DEFAULT_RESULT_VIEW_STATE.traitSort) params.set("sort", state.traitSort);
  if (state.traitHelp !== null) params.set("help", state.traitHelp);
  if (state.secondOpen) params.set("second", "1");
  if (state.viewerStyle !== DEFAULT_RESULT_VIEW_STATE.viewerStyle) {
    params.set("viewer", state.viewerStyle);
  }
  if (state.aiTab !== DEFAULT_RESULT_VIEW_STATE.aiTab) params.set("ai", state.aiTab);
  if (state.aiKeinenFlat) params.set("kflat", "1");
  return params;
}

/**
 * クエリ → 画面の状態。寛容に読む（§2.18）: 配列は最初の値、たたみ方は知らない id と重複を捨てて RESULT_SECTION_IDS の順に
 * 並べ直し、決まった値以外は既定（sort は score、help は null、second は "1" だけ真、viewer は driving、ai は recruitment、kflat は
 * "1" だけ真）
 */
export function decodeResultViewState(
  query: URLSearchParams | Readonly<Record<string, string | string[] | undefined>>,
): ResultViewState {
  const first = (key: string): string | undefined => {
    if (query instanceof URLSearchParams) return query.get(key) ?? undefined;
    const value = query[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const fold = first("fold");
  const sort = first("sort");
  const help = first("help");
  const viewer = first("viewer");
  const ai = first("ai");
  return Object.freeze({
    folded: fold === undefined ? DEFAULT_RESULT_VIEW_STATE.folded : inSectionOrder(fold.split(",")),
    traitSort: isOneOf(TRAIT_SORT_ORDERS, sort) ? sort : DEFAULT_RESULT_VIEW_STATE.traitSort,
    traitHelp: isOneOf(TRAIT_KEYS, help) ? help : null,
    secondOpen: first("second") === "1",
    viewerStyle: isOneOf(SOCIAL_STYLE_KEYS, viewer)
      ? viewer
      : DEFAULT_RESULT_VIEW_STATE.viewerStyle,
    aiTab: isAiAnalysisKind(ai) ? ai : DEFAULT_RESULT_VIEW_STATE.aiTab,
    aiKeinenFlat: first("kflat") === "1",
  });
}
