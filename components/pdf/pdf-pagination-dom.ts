// 印刷用ページの改ページの DOM の部分（11-5 §2.5.7 の (1)・§2.5.8・§3.8 の pdf-pagination-dom.ts。compare-23）。印刷用ページの
// PdfPaginator だけが使い、ブラウザの DOM を読み書きする（DOM のライブラリを足さないので単体テストでは動かさない。印の決め方と区切りの
// 計算は lib/pdf/page-breaks.ts の純関数で確かめる。測り方とページの組み立ては、E2E で、PDF を作るすべての E2E の PDF の 2 ページ目から
// 区切りで上を切られた行が無いこと・リンクの注記が無いこと（ページ内リンクの href を外す）と、M7-compare-40〜42 の強制の区切りと写しの
// 文字が重ならないことを確かめ、そのほかの印の効きと縮めるページは PDF の見本で目で見た。11-5 §2.5.7 の 1.1 版）。
// measureBreakMarks: 写す範囲 #pdf-src の要素を測り、§2.5.7 の (1) の 4 つの印を 1px ごとに付ける。どの印を付けるか（守る高さの上限を
// 含む）は page-breaks.ts の breakBitsOf、範囲は markRange で、見出しの印 2 だけ範囲の下に 90px を足す。script・style と svg の中の要素
// （svg 自身は見る）、高さ 0 の要素、写す範囲の左右の外の要素には付けない。
// isHeadingElement: §2.5.7 の見出しの判定（参照元の isHeading と同じ）。h1〜h6 か、page-breaks.ts の isHeadingCandidate に、直接持つ文字・
// 計算された display・文字の太さ・文字の大きさ・高さ・同じ親のほかの要素との縦の重なりを渡す。
// buildPdfPages: §2.5.8 のページの組み立て。区切りごとに div.pdf-page > div.pdf-slice > div.pdf-shift を作り、#pdf-src の中身の写しを
// 区切りの位置までずらして置く（縮めるページは .pdf-slice を縮める）。写しの中で、そのページの範囲に少しもかからない要素は
// visibility: hidden にし（判定は #pdf-src で測った位置。svg の中の要素は svg ごと）、かかる要素は、祖先をここで隠したときだけ visible に
// 戻す（元が hidden の要素は触らない）。position: sticky の要素は relative にする（ページの枠の中に貼り付かない）。ページ内リンク（a の
// href が # で始まる）は href を外す（写しはページごとに同じ id を持つので、PDF の中で正しい行き先に飛べない。見た目は変わらない）。
// #pdf-src は変えない。React を使わない
import { PDF_KEEP_TOGETHER_IDS } from "@/lib/pdf/layout";
import {
  BREAK_BITS,
  breakBitsOf,
  isHeadingCandidate,
  markRange,
  type BreakMarks,
  type pageSlices,
} from "@/lib/pdf/page-breaks";

/** 印 1（文字・図）を付ける要素（§2.5.7 の (1)）。ほかに、空白でない文字を直接持つ要素 */
const CONTENT_TAGS: ReadonlySet<string> = new Set([
  "svg",
  "img",
  "canvas",
  "input",
  "button",
  "select",
  "textarea",
]);
/** どの印も付けない要素（§2.5.7 の (1)） */
const SKIPPED_TAGS: ReadonlySet<string> = new Set(["script", "style"]);
/** 印 8（ひとまとまり）の要素の id */
const KEEP_TOGETHER_IDS: ReadonlySet<string> = new Set<string>(PDF_KEEP_TOGETHER_IDS);
const HEADING_TAG = /^h[1-6]$/u;

function windowOf(el: Element): Window {
  const win = el.ownerDocument.defaultView;
  if (win === null) throw new Error("印刷用ページの window がありません");
  return win;
}

/** 直接持つ文字（子の要素の文字を含まない。前後の空白は除かない） */
function ownTextOf(el: Element): string {
  let text = "";
  for (const node of el.childNodes) {
    if (node.nodeType === node.TEXT_NODE) text += node.textContent ?? "";
  }
  return text;
}

/** el が root の中の svg の中にあれば、いちばん外の svg。無ければ null（el 自身がいちばん外の svg なら null） */
function outerSvgOf(el: Element, root: Element): Element | null {
  let svg: Element | null = null;
  for (let node = el.parentElement; node !== null && node !== root; node = node.parentElement) {
    if (node.localName === "svg") svg = node;
  }
  return svg;
}

/** 計算された色の不透明度が 0 か（transparent、rgba(…, 0)、… / 0 の形） */
function isTransparentColor(color: string): boolean {
  const value = color.trim().toLowerCase();
  if (value === "transparent") return true;
  const inner = /\(([^)]*)\)$/u.exec(value)?.[1];
  if (inner === undefined) return false;
  const alpha = inner.includes("/") ? inner.split("/")[1] : inner.split(",")[3];
  return alpha !== undefined && Number.parseFloat(alpha) === 0;
}

/** 枠のある箱（印 4 の材料）: 地の色が透明でない・地の画像がある・上か下の枠の太さが 0 より大きい・影がある */
function isBoxed(style: CSSStyleDeclaration): boolean {
  return (
    !isTransparentColor(style.backgroundColor) ||
    style.backgroundImage !== "none" ||
    Number.parseFloat(style.borderTopWidth) > 0 ||
    Number.parseFloat(style.borderBottomWidth) > 0 ||
    style.boxShadow !== "none"
  );
}

/** 同じ親の中に、縦の範囲が 2px を超えて重なるほかの要素があるか */
function overlapsSibling(el: Element, rect: DOMRect): boolean {
  const parent = el.parentElement;
  if (parent === null) return false;
  for (const sibling of parent.children) {
    if (sibling === el) continue;
    const other = sibling.getBoundingClientRect();
    if (Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top) > 2) return true;
  }
  return false;
}

/** §2.5.7 の見出しの判定（参照元の isHeading と同じ）。h1〜h6 か、isHeadingCandidate の条件をすべて満たす要素 */
export function isHeadingElement(el: Element, win: Window): boolean {
  if (HEADING_TAG.test(el.localName)) return true;
  const ownText = ownTextOf(el);
  // 直接持つ文字が無ければ見出しでない（isHeadingCandidate の 1〜30 文字の条件。字体と位置を読まずに返す）
  if (ownText.trim() === "") return false;
  const style = win.getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  return isHeadingCandidate({
    ownText,
    display: style.display,
    fontWeight: Number.parseFloat(style.fontWeight),
    height: rect.height,
    fontSize: Number.parseFloat(style.fontSize),
    overlapsSibling: overlapsSibling(el, rect),
  });
}

/** §2.5.7 の (1) の印を付ける。root は #pdf-src。位置は root の上端からの px で、高さ H は root の高さの切り上げ */
export function measureBreakMarks(
  root: HTMLElement,
  pageHeight: number,
  forced: readonly number[],
): BreakMarks {
  const win = windowOf(root);
  const rootRect = root.getBoundingClientRect();
  const height = Math.ceil(rootRect.height);
  const bits = new Uint8Array(height + 1);
  for (const el of root.querySelectorAll("*")) {
    if (SKIPPED_TAGS.has(el.localName) || outerSvgOf(el, root) !== null) continue;
    const rect = el.getBoundingClientRect();
    // 高さが 0 の要素と、写す範囲の左右の外にある要素
    if (!(rect.height > 0) || rect.right <= rootRect.left || rect.left >= rootRect.right) continue;
    const mark = breakBitsOf(
      {
        content: CONTENT_TAGS.has(el.localName) || ownTextOf(el).trim() !== "",
        heading: isHeadingElement(el, win),
        boxed: isBoxed(win.getComputedStyle(el)),
        keepTogether: KEEP_TOGETHER_IDS.has(el.id),
        height: rect.height,
      },
      pageHeight,
    );
    const top = rect.top - rootRect.top;
    const bottom = rect.bottom - rootRect.top;
    const others = mark.bits & ~BREAK_BITS.heading;
    if (others !== 0) markRange(bits, top, bottom, others);
    // 見出しの印 2 だけ、範囲の下に 90px（headingExtra）を足す
    if ((mark.bits & BREAK_BITS.heading) !== 0) {
      markRange(bits, top, bottom + mark.headingExtra, BREAK_BITS.heading);
    }
  }
  return { height, bits, forced };
}

/** 写しを作る前に #pdf-src で測った元の要素（文書の順） */
interface MeasuredElement {
  readonly top: number; // #pdf-src の上端からの位置（svg の中の要素は、いちばん外の svg の位置）
  readonly bottom: number;
  readonly sticky: boolean; // 計算された position が sticky
  readonly visible: boolean; // 計算された visibility が visible
}

type PdfPageSlice = ReturnType<typeof pageSlices>[number];

/** 写しの要素の style 属性（HTML と SVG の要素） */
function inlineStyleOf(el: Element): CSSStyleDeclaration {
  const { style } = el as Element & Partial<ElementCSSInlineStyle>;
  if (style === undefined) throw new Error("写しの要素に style がありません");
  return style;
}

/** 1 ページ分の写し（shift の中身）の要素に、ページの範囲での見え方・sticky・ページ内リンクの扱いを当てる */
function fitCopiesToSlice(
  shift: Element,
  measured: readonly MeasuredElement[],
  slice: PdfPageSlice,
): void {
  const copies = shift.querySelectorAll("*");
  if (copies.length !== measured.length) throw new Error("写しの要素の数が元と合いません");
  const sliceBottom = slice.top + slice.height;
  /** ここで visibility: hidden にした写し */
  const hiddenHere = new Set<Element>();
  /** 写しの要素ごとに、祖先（写しの中）をここで hidden にしたか（文書の順なので、親は先に決まる） */
  const underHidden = new Map<Element, boolean>();
  copies.forEach((copy, index) => {
    const original = measured[index];
    if (original === undefined) throw new Error("写しの要素の数が元と合いません");
    const parent = copy.parentElement;
    const ancestorHidden =
      parent !== null && (hiddenHere.has(parent) || underHidden.get(parent) === true);
    underHidden.set(copy, ancestorHidden);
    const style = inlineStyleOf(copy);
    if (original.bottom <= slice.top || original.top >= sliceBottom) {
      // そのページの範囲に少しもかからない（PDF の文字に、ほかのページの文字を入れない）
      style.visibility = "hidden";
      hiddenHere.add(copy);
    } else if (ancestorHidden && original.visible) {
      style.visibility = "visible";
    }
    if (original.sticky) style.position = "relative";
    if (copy.localName === "a" && copy.getAttribute("href")?.startsWith("#") === true) {
      copy.removeAttribute("href");
    }
  });
}

/** §2.5.8 のページの組み立て。target（#pdf-pages）の中身を、slices の数のページの枠に置き換える */
export function buildPdfPages(
  source: HTMLElement,
  target: HTMLElement,
  slices: ReturnType<typeof pageSlices>,
): void {
  const doc = target.ownerDocument;
  const win = windowOf(source);
  target.replaceChildren();
  const sourceTop = source.getBoundingClientRect().top;
  const measured: MeasuredElement[] = Array.from(source.querySelectorAll("*"), (el) => {
    const style = win.getComputedStyle(el);
    const rect = (outerSvgOf(el, source) ?? el).getBoundingClientRect();
    return {
      top: rect.top - sourceTop,
      bottom: rect.bottom - sourceTop,
      sticky: style.position === "sticky",
      visible: style.visibility === "visible",
    };
  });
  for (const slice of slices) {
    const page = doc.createElement("div");
    page.className = "pdf-page";
    const box = doc.createElement("div");
    box.className = "pdf-slice";
    box.style.height = `${slice.height}px`;
    // 1 ページの枠より高いページは、上の中央を基準に縮める（transform-origin は print.css）
    if (slice.scale < 1) box.style.transform = `scale(${slice.scale})`;
    const shift = doc.createElement("div");
    shift.className = "pdf-shift";
    shift.style.marginTop = `${-slice.top}px`;
    for (const child of source.childNodes) shift.append(child.cloneNode(true));
    fitCopiesToSlice(shift, measured, slice);
    box.append(shift);
    page.append(box);
    target.append(page);
  }
}
