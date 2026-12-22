// 印刷用ページ（11-5 §2.5.9）が、写す範囲 #pdf-src を見せる前に読み込む書体（components/pdf/PdfPaginator.tsx の (1)）。import を
// 持たない純粋なモジュールで、印刷用ページのブラウザが読む。
// 同梱の Noto Sans JP（print.css の @font-face の 400・700。太さごとに 1 つのファイル）と、管理画面のレイアウトが読み込む Inter
// （11-8 §2.2.2。@fontsource/inter の 400〜900）。@fontsource の書体は字の範囲（unicode-range）ごとにファイルが分かれ、その範囲の字を
// 描くときに初めて取りに行くので、隠したまま（display: none）の #pdf-src では読み込まれない。document.fonts.load に、読ませたい
// 範囲の字を渡して読み込む

/** Inter の太さ。印刷用ページの CSS（11-4・11-6・11-7 の CSS と print.css）が使う太さを覆う（11-8 §2.2.2 の読み込む太さと同じ） */
export const PRINT_INTER_WEIGHTS = [400, 500, 600, 700, 800, 900] as const;

/**
 * document.fonts.load に渡す書体（CSS の font の一括指定の形）と字。Noto Sans JP は 400・700 を字「あ」で、Inter は各太さを字「0Aa」
 * （数字と英字。@fontsource/inter の latin の範囲のファイルだけを読む）で読み込む
 */
export const PRINT_FONT_LOADS: readonly (readonly [font: string, text: string])[] = [
  ['400 16px "Noto Sans JP"', "あ"],
  ['700 16px "Noto Sans JP"', "あ"],
  ...PRINT_INTER_WEIGHTS.map((weight) => [`${weight} 16px Inter`, "0Aa"] as const),
];
