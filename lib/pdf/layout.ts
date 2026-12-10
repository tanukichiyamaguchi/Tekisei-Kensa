// PDF の用紙・余白・縮尺と、改ページの規則が使う要素の id（11-5 §2.5.2・§2.5.7・§3.8）。import を持たない純粋なモジュールで、
// サーバ（render-result-pdf.ts の Chromium の設定）と、印刷用ページのブラウザ（改ページの計算とページの組み立て）の両方が読む

/** 写す範囲の幅（CSS の px）。画面の幅によらず、いつもこの幅で描く（§2.5.2） */
export const PDF_LAYOUT_WIDTH_PX = 1200;
/** 写す範囲の大きさ（A4 縦 210 × 297mm から、上下左右の余白を除いた 190 × 277mm） */
export const PDF_CONTENT_WIDTH_MM = 190;
export const PDF_CONTENT_HEIGHT_MM = 277;
/** 上下左右の余白（mm） */
export const PDF_MARGIN_MM = 10;
/** 1 ページの高さ（写す範囲の幅を 190mm にしたとき 277mm にあたる高さ。区切りの計算に使う） */
export const PDF_PAGE_HEIGHT_PX =
  (PDF_LAYOUT_WIDTH_PX * PDF_CONTENT_HEIGHT_MM) / PDF_CONTENT_WIDTH_MM; // 1749.47…
/** ページの枠の高さ（1 ページの高さの小数を切り捨てた値。1749px × 0.598 = 276.7mm） */
export const PDF_PAGE_BOX_HEIGHT_PX = Math.floor(PDF_PAGE_HEIGHT_PX); // 1749
/** page.pdf の縮尺（1200px が 190mm に入る。190mm は 718.11px で、1200px × 0.598 = 717.6px。右に 0.1mm 余る） */
export const PDF_SCALE = 0.598;
/** 新しいページから始める 7 つのセクション（§2.5.7 の (2)。結果詳細の RESULT_SECTION_IDS と同じ並び。11-5 §4.4 の (6)） */
export const PDF_SECTION_IDS = [
  "rs-ov",
  "rs-tr",
  "rs-rk",
  "rs-fit",
  "rs-pf",
  "rs-ln",
  "rs-ss",
] as const;
/** 途中で切らないひとまとまり（§2.5.7 の (1) の印 8） */
export const PDF_KEEP_TOGETHER_IDS = [
  "rs-hero",
  "rs-sw",
  "rs-trc",
  "rs-det",
  "rs-rk",
  "rs-fitc",
  "rs-prof",
  "rs-learn",
  "rs-ss1",
  "rs-how",
  "rs-mine",
] as const;
