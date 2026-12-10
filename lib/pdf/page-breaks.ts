// PDF の改ページ（11-5 §2.5.7・§3.8 の page-breaks.ts。compare-23。K-46・K-47）。印刷用ページの PdfPaginator が、幅 1200px で描いた
// 写す範囲（#pdf-src）を components/pdf/pdf-pagination-dom.ts で測り、ここで強制の区切り（§2.5.7 の (2)）・区切り（(3)）・ページの
// 切り出し（§2.5.8）を計算する。区切りの探し方は参照元定義の HTML ダウンロードの改ページの処理を移したもの（参照元どおり）で、参照元と
// 変えるのは、強制の区切りから除くもの（たたんでいるセクション: K-46、非表示の PDF の概要: K-47）だけ。
// 印の付け方（§2.5.7 の (1)）のうち DOM を読まない部分（範囲に印を付ける・要素に付ける印・見出しの判定。markRange・breakBitsOf・
// isHeadingCandidate）もここに置き、単体テストで確かめる（11-5 §3.8 の 3 つの関数に足したもの。DOM を読むのは pdf-pagination-dom.ts）。
// DOM に触れない純関数で、ブラウザでも使うので Next.js・Firebase に依存しない。1 ページの高さ（1749.47…px）とページの枠の高さ（1749px。
// §2.5.2）は、呼ぶ側が lib/pdf/layout.ts の値を渡す

/** §2.5.7 の (1) の 4 つの印（位置ごとに足し合わせて持つ）: 1 文字・図、2 見出しとその直後、4 枠のある箱、8 ひとまとまり */
export const BREAK_BITS = { content: 1, heading: 2, box: 4, block: 8 } as const;
/** §2.5.7 の (3) で守る印の組み合わせ。15（1+2+4+8）→ 11（1+2+8）→ 3（1+2）→ 1 の順に緩める */
export const BREAK_LEVELS = [15, 11, 3, 1] as const;

export interface BreakMarks {
  readonly height: number; // H（写す範囲の高さの切り上げ）
  readonly bits: Uint8Array; // 長さ H + 1。§2.5.7 の (1)（位置 p は写す範囲の上端から p px。BREAK_BITS の和）
  readonly forced: readonly number[]; // §2.5.7 の (2)。昇順
}

/**
 * §2.5.7 の (2)。描かれていない（高さが 0）・たたんでいる（K-46）セクションと、skipOverview（非表示の PDF）のときの rs-ov（K-47）を
 * 除き、上端（写す範囲の上端からの位置）の切り捨て − 16（0 未満は 0）を昇順に
 */
export function forcedBreakPositions(
  sections: ReadonlyArray<{
    readonly id: string;
    readonly top: number;
    readonly height: number;
    readonly folded: boolean;
  }>,
  options: { readonly skipOverview: boolean },
): readonly number[] {
  const positions = sections
    .filter((section) => section.height > 0 && !section.folded)
    .filter((section) => !(options.skipOverview && section.id === "rs-ov"))
    .map((section) => Math.max(0, Math.floor(section.top) - 16));
  return Object.freeze(positions.sort((a, b) => a - b));
}

/** §2.5.7 の (3)（参照元どおり）。戻り値は [0, …, H]。下のコメントは §2.5.7 の擬似コードの行で、その行をそのまま書く */
export function computeCutPoints(marks: BreakMarks, pageHeight: number): readonly number[] {
  const { height: H, bits, forced } = marks;
  // cuts = [0]、y = 0
  const cuts: number[] = [0];
  let y = 0;
  // H − y > 4 のあいだ繰り返す:
  while (H - y > 4) {
    // next = 強制の区切りのうち y + 40 より大きい最初の位置（無ければ H）
    const next = forced.find((position) => position > y + 40) ?? H;
    // next − y ≤ 1 ページの高さ × 1.08 なら:
    if (next - y <= pageHeight * 1.08) {
      // next < H なら cuts に next を足す。y = next として次へ
      if (next < H) cuts.push(next);
      y = next;
      continue;
    }
    // want = floor(y + 1 ページの高さ)、lo = floor(y + 1 ページの高さ × 0.4)
    const want = Math.floor(y + pageHeight);
    const lo = Math.floor(y + pageHeight * 0.4);
    // 守る印の組み合わせ 15（1+2+4+8）→ 11（1+2+8）→ 3（1+2）→ 1 の順に:
    let at: number | null = null;
    for (const level of BREAK_LEVELS) {
      // want から lo まで 1px ずつ上へ探し、その組み合わせの印が 1 つも無い最初の位置を at とする
      for (let p = want; p >= lo; p -= 1) {
        if (((bits[p] ?? 0) & level) === 0) {
          at = p;
          break;
        }
      }
      // 見つかれば終わり
      if (at !== null) break;
    }
    // どれでも見つからなければ at = want
    // cuts に at を足す。y = at
    const cut = at ?? want;
    cuts.push(cut);
    y = cut;
  }
  // cuts の最後が H でなければ H を足す
  if (cuts[cuts.length - 1] !== H) cuts.push(H);
  return Object.freeze(cuts);
}

/**
 * 区切りからページの切り出し（上端・高さ・縮める比。縮めないときは 1）。ページ k は cuts[k] から cuts[k+1] まで（§2.5.7）。高さが
 * boxHeight（ページの枠の高さ）を超えるページは boxHeight ÷ 高さに縮める（§2.5.8）
 */
export function pageSlices(
  cuts: readonly number[],
  boxHeight: number,
): ReadonlyArray<{ readonly top: number; readonly height: number; readonly scale: number }> {
  const [first, ...rest] = cuts;
  if (first === undefined) return Object.freeze([]);
  const slices: Array<{ readonly top: number; readonly height: number; readonly scale: number }> =
    [];
  let top = first;
  for (const bottom of rest) {
    const height = bottom - top;
    slices.push(Object.freeze({ top, height, scale: height > boxHeight ? boxHeight / height : 1 }));
    top = bottom;
  }
  return Object.freeze(slices);
}

/**
 * §2.5.7 の (1) の印を 1 つの要素の範囲に付ける（bits を書き換える）。範囲は上端の切り捨て + 1 から下端の切り上げ − 1 までで、0〜H
 * （bits の長さ − 1）に収める。要素の上端と下端の位置そのものには付けないので、要素の境目では切れる。見出しの印は、下端に
 * breakBitsOf の headingExtra（90px）を足した範囲に付ける
 */
export function markRange(bits: Uint8Array, top: number, bottom: number, bit: number): void {
  const from = Math.max(0, Math.floor(top) + 1);
  const to = Math.min(bits.length - 1, Math.ceil(bottom) - 1);
  for (let p = from; p <= to; p += 1) bits[p] = (bits[p] ?? 0) | bit;
}

/** 印を決める要素の性質（§2.5.7 の (1) の「付ける要素」。DOM で読むのは pdf-pagination-dom.ts） */
export interface BreakElement {
  readonly content: boolean; // 文字・図（svg・img・canvas・input・button・select・textarea か、空白でない文字を直接持つ）
  readonly heading: boolean; // 見出し（h1〜h6 か、isHeadingCandidate が真）
  readonly boxed: boolean; // 地の色が透明でない・地の画像がある・上か下の枠の太さが 0 より大きい・影がある
  readonly keepTogether: boolean; // ひとまとまり（lib/pdf/layout.ts の PDF_KEEP_TOGETHER_IDS の id の要素）
  readonly height: number; // 要素の高さ（px）
}

/**
 * 1 つの要素に付ける印（§2.5.7 の (1) の表の「守る高さの上限」）。1 は文字・図で高さが 1 ページの 90% 以下、2 は見出しで 1 ページ
 * 以下（範囲の下に 90px を足す: headingExtra）、4 は文字・図でない枠のある箱で 98% 以下、8 はひとまとまりで 98% 以下。高さが 0 の要素
 * には、どの印も付けない（§2.5.7 の (1) の箇条）
 */
export function breakBitsOf(
  el: BreakElement,
  pageHeight: number,
): { readonly bits: number; readonly headingExtra: 90 | 0 } {
  if (!(el.height > 0)) return { bits: 0, headingExtra: 0 };
  const heading = el.heading && el.height <= pageHeight;
  let bits = 0;
  if (el.content && el.height <= pageHeight * 0.9) bits |= BREAK_BITS.content;
  if (heading) bits |= BREAK_BITS.heading;
  if (!el.content && el.boxed && el.height <= pageHeight * 0.98) bits |= BREAK_BITS.box;
  if (el.keepTogether && el.height <= pageHeight * 0.98) bits |= BREAK_BITS.block;
  return { bits, headingExtra: heading ? 90 : 0 };
}

/** 見出しの判定の h1〜h6 でない要素の材料（DOM で読むのは pdf-pagination-dom.ts の isHeadingElement） */
export interface HeadingCandidate {
  readonly ownText: string; // 直接持つ文字（子の要素の文字を含まない。前後の空白はここで除く）
  readonly display: string; // CSS の display（計算された値）
  readonly fontWeight: number; // 文字の太さ（計算された値）
  readonly height: number; // 要素の高さ（px）
  readonly fontSize: number; // 文字の大きさ（px。計算された値）
  readonly overlapsSibling: boolean; // 同じ親の中に、縦の範囲が重なる（上下に 2px を超えて重なる）ほかの要素があるか
}

/** 数字・.・,・%・％・空白・/・／・:・：・- だけの文字（見出しにしない） */
const NUMERIC_ONLY = /^[\d.,%％\s/／:：-]+$/u;
/** 見出しにする display（block・flex・grid のどれかを含む。inline-block・inline-flex・inline-grid も含む） */
const HEADING_DISPLAY = /block|flex|grid/u;

/**
 * 見出しの判定（§2.5.7 の (1)）のうち h1〜h6 でない要素の条件。次のすべてを満たすとき真: 直接持つ文字（前後の空白を除く）が 1〜30 文字
 * （コードポイントで数える）で、数字・.・,・%・％・空白・/・／・:・：・- だけではない。display に block・flex・grid のどれかを含む。
 * 文字の太さが 700 以上。高さが 0 より大きく 48px 未満。文字の大きさが 13px 以上。同じ親の中に縦の範囲が重なるほかの要素が無い
 */
export function isHeadingCandidate(el: HeadingCandidate): boolean {
  const text = el.ownText.trim();
  const length = [...text].length;
  return (
    length >= 1 &&
    length <= 30 &&
    !NUMERIC_ONLY.test(text) &&
    HEADING_DISPLAY.test(el.display) &&
    el.fontWeight >= 700 &&
    el.height > 0 &&
    el.height < 48 &&
    el.fontSize >= 13 &&
    !el.overlapsSibling
  );
}
