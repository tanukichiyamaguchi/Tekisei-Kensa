// 類似分析のポップアップの入力の型と、初めの値（11-5 §2.3.7・§2.3.8・§2.3.10・§3.8）。数の入力は、入力欄の文字のまま持つ（数への
// 読み方と補正は similarity-view.ts の clampTopN・similarityLimits・matchThresholds）。
// 画面の値を保つ components/admin/result/result-ui-memory.ts は印刷用ページの部品も読むので、そこから類似分析の文言と計算を引き込まない
// よう、この 2 つだけを、何も import しない小さなファイルに分けて置く。ポップアップの部品は、similarity-view.ts から同じ名前で読める

/** 入力の 6 つの値 */
export interface SimilarityInputs {
  readonly topN: string; // 表示する人数
  readonly highMin: string; // 類似 高の境目（%）
  readonly midMin: string; // 類似 中の境目（%）
  readonly matchHigh: string; // 一致 高の境目（差の点数）
  readonly matchMid: string; // 一致 中の境目（差の点数）
  readonly showAll: boolean; // 一覧の人を全員うすく重ねるか
}

/** 初めの値。数でない入力（空を含む）のときに使う値も、ここの数（similarity-view.ts） */
export const SIMILARITY_INPUT_DEFAULTS = Object.freeze({
  topN: "7",
  highMin: "80",
  midMin: "65",
  matchHigh: "3",
  matchMid: "6",
  showAll: false,
} as const satisfies SimilarityInputs);
