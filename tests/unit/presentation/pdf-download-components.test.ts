// M7-compare-19（11-5 §5.1）のうち部品の HTML の分: ダウンロードのポップアップ PdfDownloadDialog と作成中・失敗の表示 PdfProgressOverlay
// （11-5 §2.4.2・§2.4.3・§2.4.5・§2.4.6・別表C）を renderToStaticMarkup で静的な HTML に描いて確かめる（DOM のライブラリは足さない。
// ai-components.test.ts と同じ作り）。ポップアップは §2.4.2 の構成と §2.7 の文言（PDF_TEXTS。値と §2.7 の一致は pdf-texts.test.ts）、
// 別表C のアイコンの線、ラジオの読み上げの名前（カードの題）と説明（カードの説明）、初めの選択と選び替えた選択（選んだカードは input の
// checked で確かめる。別表C は選んだカードをクラスでなく .opt:has(input:checked) で描く）、作成中・失敗の表示の間は「ダウンロードする」を
// 押せないこと、dialog の名前。作成中・失敗の表示は、準備（輪・「準備しています…」・棒 0%）・保存（「保存しています」・棒 100%）・失敗
// （輪と棒が無く、「PDFの作成に失敗しました」・説明・「閉じる」）と読み上げの形（role="status" が無く、dialog の名前と説明が見出しと進み具合の
// 文で、進み具合の文は aria-live="polite"）。状態の変わり方は pdf-download-view.test.ts、実際のクリック・開閉と焦点の移動は E2E
// （M7-compare-39・43）
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PdfDownloadDialog } from "@/components/admin/result/PdfDownloadDialog";
import { PdfProgressOverlay } from "@/components/admin/result/PdfProgressOverlay";
import type { PdfMode } from "@/lib/pdf/visibility";
import type { PdfProgressPhase } from "@/lib/presentation/pdf-download-view";
import { PDF_TEXTS } from "@/lib/presentation/pdf-texts";

// ---- HTML を読む補助（ai-components.test.ts と同じ形）

/** marker を含む開きタグから、その要素の終わりまで */
function elementOf(html: string, marker: string, from = 0): string {
  const at = html.indexOf(marker, from);
  if (at < 0) throw new Error(`見つからない: ${marker}`);
  const start = html.lastIndexOf("<", at);
  const name = /^<([a-z0-9]+)/i.exec(html.slice(start))?.[1];
  if (!name) throw new Error(`タグが読めない: ${marker}`);
  const re = new RegExp(`<(/?)${name}\\b[^>]*?(/?)>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[1] === "/") depth -= 1;
    else if (m[2] !== "/") depth += 1;
    if (depth === 0) return html.slice(start, re.lastIndex);
  }
  throw new Error(`閉じタグが無い: ${marker}`);
}
/** 開きタグをすべて（要素名で） */
const tagsOf = (html: string, name: string): string[] =>
  html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
const attr = (tag: string, name: string): string | undefined =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
/** 最初の開きタグ */
const openTag = (element: string): string => element.slice(0, element.indexOf(">") + 1);
/** 文字だけ（タグを除き、React がエスケープした文字を戻す） */
const textOf = (fragment: string): string =>
  fragment
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
/** 子の要素を上から（直下だけ） */
function childElements(element: string): string[] {
  const inner = element.slice(element.indexOf(">") + 1, element.lastIndexOf("<"));
  const out: string[] = [];
  let pos = 0;
  while (pos < inner.length) {
    const lt = inner.indexOf("<", pos);
    if (lt < 0) break;
    const child = elementOf(inner, inner.slice(lt, inner.indexOf(">", lt) + 1), lt);
    out.push(child);
    pos = lt + child.length;
  }
  return out;
}
/** 要素の名前 */
const tagName = (element: string): string => /^<([a-z0-9]+)/i.exec(element)?.[1] ?? "";
/** 子の要素の開きタグの class を上から（直下だけ。class の無い要素は <要素の名前>） */
const childClasses = (element: string): string[] =>
  childElements(element).map((child) => attr(openTag(child), "class") ?? `<${tagName(child)}>`);

const render = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(component, props));

const noop = () => undefined;
const dialogHtml = (mode: PdfMode, busy = false): string =>
  render(PdfDownloadDialog, {
    open: true,
    mode,
    busy,
    onModeChange: noop,
    onSubmit: noop,
    onClose: noop,
  });
const overlayHtml = (phase: PdfProgressPhase | null): string =>
  render(PdfProgressOverlay, { phase, onClose: noop });

/** 別表C のアイコンの線（svg の開きタグと path の d） */
function expectLineIcon(svgElement: string, path: string, strokeWidth: string): void {
  const svg = openTag(svgElement);
  expect(attr(svg, "viewBox")).toBe("0 0 24 24");
  expect(attr(svg, "fill")).toBe("none");
  expect(attr(svg, "stroke")).toBe("currentColor");
  expect(attr(svg, "stroke-width")).toBe(strokeWidth);
  expect(attr(svg, "stroke-linecap")).toBe("round");
  expect(attr(svg, "stroke-linejoin")).toBe("round");
  expect(attr(svg, "aria-hidden")).toBe("true");
  expect(tagsOf(svgElement, "path").map((tag) => attr(tag, "d"))).toEqual([path]);
}
const ARROW = "M12 3v12M7 10l5 5 5-5M5 20h14";
const CROSS = "M6 6l12 12M18 6L6 18";

describe("M7-compare-19 ダウンロードのポップアップ（PdfDownloadDialog。§2.4.2・§2.4.3・別表C）", () => {
  const html = dialogHtml("full");
  const root = elementOf(html, 'class="dl-root"');

  it('dialog 要素は class dl-layer だけ（Dialog の chrome="none"。dialog・dialog--wide と見出し・本文の枠が無い）で、名前（aria-labelledby）は見出し h2 の id。直下に本体 .dl-dialog > .dl-root を置き、.dl-root の中は上から .hd・.lead・.opts・.go・.ft', () => {
    const dialog = openTag(html);
    expect(tagName(html)).toBe("dialog");
    expect(attr(dialog, "class")).toBe("dl-layer");
    expect(html).not.toContain("dialog__");
    const h2 = tagsOf(html, "h2");
    expect(h2).toHaveLength(1);
    expect(attr(h2[0]!, "id")).toBeTruthy();
    expect(attr(dialog, "aria-labelledby")).toBe(attr(h2[0]!, "id"));
    expect(attr(dialog, "aria-describedby")).toBeUndefined();
    expect(childClasses(html)).toEqual(["dl-dialog"]);
    expect(childClasses(elementOf(html, 'class="dl-dialog"'))).toEqual(["dl-root"]);
    expect(childClasses(root)).toEqual(["hd", "lead", "opts", "go", "ft"]);
  });

  it("見出しの行 .hd: h2 はアイコンの箱 span.ic（aria-hidden。下向きの矢印・線の太さ 2.2）と「PDFでダウンロード」、右端の「×」は button.x（type=button・aria-label「閉じる」。× の線・太さ 2.6）", () => {
    const hd = elementOf(root, 'class="hd"');
    expect(childElements(hd).map(tagName)).toEqual(["h2", "button"]);
    const h2 = elementOf(hd, "<h2");
    expect(childClasses(h2)).toEqual(["ic"]);
    const icon = elementOf(h2, 'class="ic"');
    expect(attr(openTag(icon), "aria-hidden")).toBe("true");
    expectLineIcon(elementOf(icon, "<svg"), ARROW, "2.2");
    expect(textOf(h2)).toBe(PDF_TEXTS.dialog.title);
    const close = elementOf(hd, 'class="x"');
    expect(attr(openTag(close), "type")).toBe("button");
    expect(attr(openTag(close), "aria-label")).toBe(PDF_TEXTS.dialog.closeLabel);
    expect(textOf(close)).toBe("");
    expectLineIcon(elementOf(close, "<svg"), CROSS, "2.6");
  });

  it("説明 p.lead「ダウンロード設定をご選択ください。」と注記 p.ft「A4サイズのPDFで保存されます。」（§2.7）", () => {
    expect(tagName(elementOf(root, 'class="lead"'))).toBe("p");
    expect(textOf(elementOf(root, 'class="lead"'))).toBe(PDF_TEXTS.dialog.lead);
    expect(tagName(elementOf(root, 'class="ft"'))).toBe("p");
    expect(textOf(elementOf(root, 'class="ft"'))).toBe(PDF_TEXTS.dialog.note);
  });

  it("選択肢のカード: div.opts（role=radiogroup・読み上げの名前「出力する内容」）の中に label.opt が全画面・非表示の順で 2 枚。各カードは input[type=radio][name=pdf-mode][value]（読み上げの名前 aria-labelledby はそのカードの題 .ot、説明 aria-describedby は説明 .od の id）・span.rd（aria-hidden）・題 .ot と説明 .od", () => {
    const opts = elementOf(root, 'class="opts"');
    expect(attr(openTag(opts), "role")).toBe("radiogroup");
    expect(attr(openTag(opts), "aria-label")).toBe(PDF_TEXTS.dialog.optionsLabel);
    const cards = childElements(opts);
    expect(cards.map((card) => [tagName(card), attr(openTag(card), "class")])).toEqual([
      ["label", "opt"],
      ["label", "opt"],
    ]);
    const modes: readonly PdfMode[] = ["full", "restricted"];
    const ids = new Set<string>();
    cards.forEach((card, i) => {
      const mode = modes[i]!;
      const [input, rd, text] = childElements(card);
      expect(tagName(input!)).toBe("input");
      expect(attr(input!, "type")).toBe("radio");
      expect(attr(input!, "name")).toBe("pdf-mode");
      expect(attr(input!, "value")).toBe(mode);
      expect(attr(openTag(rd!), "class")).toBe("rd");
      expect(attr(openTag(rd!), "aria-hidden")).toBe("true");
      expect(childClasses(text!)).toEqual(["ot", "od"]);
      const ot = elementOf(text!, 'class="ot"');
      expect(textOf(ot)).toBe(PDF_TEXTS.dialog.options[mode].title);
      const od = elementOf(text!, 'class="od"');
      expect(textOf(od)).toBe(PDF_TEXTS.dialog.options[mode].description);
      const otId = attr(openTag(ot), "id");
      const odId = attr(openTag(od), "id");
      expect(otId).toBeTruthy();
      expect(odId).toBeTruthy();
      // label は題と説明を包むので、読み上げの名前は題だけを指し、説明は aria-describedby で結ぶ
      expect(attr(input!, "aria-labelledby")).toBe(otId);
      expect(attr(input!, "aria-describedby")).toBe(odId);
      ids.add(otId!).add(odId!);
    });
    expect(ids.size).toBe(4);
  });

  it("初めの選択（mode full）は value=full の input だけが checked、選び替えた選択（mode restricted）は value=restricted の input だけが checked（選んだカードの見た目は CSS の .opt:has(input:checked) で決まる。11-5 別表C）", () => {
    const checkedValues = (markup: string) =>
      tagsOf(markup, "input")
        .filter((tag) => /\schecked=""/.test(tag))
        .map((tag) => attr(tag, "value"));
    expect(checkedValues(html)).toEqual(["full"]);
    expect(checkedValues(dialogHtml("restricted"))).toEqual(["restricted"]);
    // 選んだカードを示すクラスは付けない（別表C は :has(input:checked) で描く）
    expect(tagsOf(html, "label").map((tag) => attr(tag, "class"))).toEqual(["opt", "opt"]);
  });

  it("「ダウンロードする」は button.go（type=button。下向きの矢印・線の太さ 2.4 と文字）。busy の間だけ disabled", () => {
    const go = elementOf(root, 'class="go"');
    expect(tagName(go)).toBe("button");
    expect(attr(openTag(go), "type")).toBe("button");
    expect(textOf(go)).toBe(PDF_TEXTS.dialog.submit);
    expectLineIcon(elementOf(go, "<svg"), ARROW, "2.4");
    expect(openTag(go)).not.toContain("disabled");
    expect(openTag(elementOf(dialogHtml("full", true), 'class="go"'))).toContain('disabled=""');
  });

  it("閉じている間（open false）も同じ中身を描く（呼ぶ側はいつも描き、open だけを切り替える。dialog は open 属性を持たない）", () => {
    const closed = render(PdfDownloadDialog, {
      open: false,
      mode: "full",
      busy: false,
      onModeChange: noop,
      onSubmit: noop,
      onClose: noop,
    });
    expect(closed).toBe(html);
    expect(openTag(html)).not.toMatch(/\sopen[=\s>]/);
  });
});

describe("M7-compare-19 作成中・失敗の表示（PdfProgressOverlay。§2.4.5・§2.4.6・別表C）", () => {
  const PHASES: readonly (PdfProgressPhase | null)[] = [null, "preparing", "saving", "failed"];

  it('dialog 要素は class dl-progress だけで、名前（aria-labelledby）は見出し .t1、説明（aria-describedby）は進み具合の文 .t2 の id。どの段階でも role="status" が無く、.t2 は aria-live="polite"。箱 .bx に role が無い', () => {
    for (const phase of PHASES) {
      const html = overlayHtml(phase);
      const dialog = openTag(html);
      expect(tagName(html), String(phase)).toBe("dialog");
      expect(attr(dialog, "class"), String(phase)).toBe("dl-progress");
      expect(html, String(phase)).not.toContain("role=");
      expect(childClasses(html), String(phase)).toEqual(["bx"]);
      const t1 = openTag(elementOf(html, 'class="t1"'));
      const t2 = openTag(elementOf(html, 'class="t2"'));
      expect(attr(t1, "id"), String(phase)).toBeTruthy();
      expect(attr(t2, "id"), String(phase)).toBeTruthy();
      expect(attr(dialog, "aria-labelledby"), String(phase)).toBe(attr(t1, "id"));
      expect(attr(dialog, "aria-describedby"), String(phase)).toBe(attr(t2, "id"));
      expect(attr(t2, "aria-live"), String(phase)).toBe("polite");
    }
  });

  it("準備（preparing）: 上から回る輪 .sp（aria-hidden）・「PDFを作成しています」・「準備しています…」・棒 .bar（aria-hidden）で、塗り i の幅は 0%。「閉じる」が無い", () => {
    const bx = elementOf(overlayHtml("preparing"), 'class="bx"');
    expect(childClasses(bx)).toEqual(["sp", "t1", "t2", "bar"]);
    expect(attr(openTag(elementOf(bx, 'class="sp"')), "aria-hidden")).toBe("true");
    expect(textOf(elementOf(bx, 'class="t1"'))).toBe(PDF_TEXTS.progress.title);
    expect(textOf(elementOf(bx, 'class="t2"'))).toBe(PDF_TEXTS.progress.preparing);
    const bar = elementOf(bx, 'class="bar"');
    expect(attr(openTag(bar), "aria-hidden")).toBe("true");
    expect(tagsOf(bar, "i").map((tag) => attr(tag, "style"))).toEqual(["width:0%"]);
    expect(tagsOf(bx, "button")).toEqual([]);
  });

  it("保存（saving）: 「PDFを作成しています」・「保存しています」と、棒の塗りの幅 100%", () => {
    const bx = elementOf(overlayHtml("saving"), 'class="bx"');
    expect(childClasses(bx)).toEqual(["sp", "t1", "t2", "bar"]);
    expect(textOf(elementOf(bx, 'class="t1"'))).toBe(PDF_TEXTS.progress.title);
    expect(textOf(elementOf(bx, 'class="t2"'))).toBe(PDF_TEXTS.progress.saving);
    expect(tagsOf(elementOf(bx, 'class="bar"'), "i").map((tag) => attr(tag, "style"))).toEqual([
      "width:100%",
    ]);
    expect(tagsOf(bx, "button")).toEqual([]);
  });

  it("失敗（failed）: 輪 .sp と棒 .bar が無く、上から「PDFの作成に失敗しました」・「通信状況をご確認のうえ、もう一度お試しください。」・button.ok「閉じる」（type=button）", () => {
    const bx = elementOf(overlayHtml("failed"), 'class="bx"');
    expect(childClasses(bx)).toEqual(["t1", "t2", "ok"]);
    expect(textOf(elementOf(bx, 'class="t1"'))).toBe(PDF_TEXTS.failure.title);
    expect(textOf(elementOf(bx, 'class="t2"'))).toBe(PDF_TEXTS.failure.detail);
    const ok = elementOf(bx, 'class="ok"');
    expect(tagName(ok)).toBe("button");
    expect(attr(openTag(ok), "type")).toBe("button");
    expect(textOf(ok)).toBe(PDF_TEXTS.failure.close);
  });

  it("出していない間（phase null）は、作成中の初めの見え方（準備）で描いておく（呼ぶ側はいつも描き、phase だけを替える。dialog は open 属性を持たない）", () => {
    const hidden = overlayHtml(null);
    expect(hidden).toBe(overlayHtml("preparing"));
    expect(openTag(hidden)).not.toMatch(/\sopen[=\s>]/);
  });
});
