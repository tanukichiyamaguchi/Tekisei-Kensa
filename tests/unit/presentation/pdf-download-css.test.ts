// M7-compare-51（11-5 §5.1。§2.4.3・§2.4.5・§2.4.6・別表C、11 総論 8.3 の配色の取り決め（14〜25））。components/admin/result/pdf-download.css
// （別表C）を読み、.dl-root の変数を解いて、§2.4.3 の K-49 の表の 1・2（白い文字のボタンの地 #397F94。文字 4.5:1）と K-50 の表の 1〜4（選択肢の
// カードの枠・マウスのときの枠・ラジオの丸の枠・カードの焦点の枠。部品 3:1。枠の外の地も中の地も白）、管理画面に共通の焦点の枠（「×」「ダウンロードする」と
// 失敗の表示の「閉じる」）、--teal（#3F8DA5）を参照元のまま使う用途、参照元どおりの値（押せないときの地 #9FBFCB・マウスのときの地 #32748A）と、§2.4.3 の
// 届いていて変えない組と部品を WCAG 2 の式で計算する（axe が見ないマウス・選んだときの色と、axe が調べない部品の 3:1 をここで確かめる）。
// このポップアップと作成中・失敗の表示には、部品の縁に常に接する影が無い（ポップアップの影はポップアップの外だけ。作成中の表示の箱に影は無い。§2.4.3）。
// 写しの確かめ（ID なし）: 11-5 の別表C の CSS を読み、規則の並び・セレクタ・宣言の値と @keyframes dlspin が、ファイルと同じ（prettier の書き方の違い
// （空白・大文字小文字・小数の先頭の 0）はそろえて比べる）。別表C の注記（K-49・K-50 の参照元の値、「アプリ」の焦点の枠）もファイルにそのまま残る
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  compareSpecificity,
  contrastRatio,
  decl,
  findDecl,
  normalizeCss,
  parseColor,
  parseCssRules,
  readCss,
  resolveVars,
  round2,
  specificity,
  variablesOf,
  type CssRule,
  type Rgb,
} from "./css-rules";

const CSS_PATH = "components/admin/result/pdf-download.css";
const rules = parseCssRules(readCss(CSS_PATH));
const vars = variablesOf(rules, ".dl-root");

const solid = (text: string): Rgb => {
  const c = parseColor(text);
  expect(c.alpha, text).toBe(1);
  return c.rgb;
};
/** 宣言の値（var() を .dl-root の変数で解く） */
const value = (selector: string, property: string): string =>
  resolveVars(decl(rules, selector, property), vars);
const color = (selector: string, property: string): Rgb => solid(value(selector, property));
/** border・outline の値の色（最後の語） */
const lineColor = (selector: string, property: string): Rgb =>
  solid(value(selector, property).split(" ").at(-1) ?? "");

const WHITE: Rgb = [255, 255, 255];
/** 管理画面に共通の焦点の枠（11-8 §2.2.6・別表A の 1。11 総論 8.3 の 19） */
const COMMON_RING = "2px solid #3f8da5";

function expectRatios(
  pairs: ReadonlyArray<readonly [string, Rgb, Rgb, number]>,
  minimum: number,
): void {
  for (const [label, front, back, expected] of pairs) {
    const r = contrastRatio(front, back);
    expect(round2(r), label).toBe(expected);
    expect(r, label).toBeGreaterThanOrEqual(minimum);
  }
}

/** ポップアップの本体の地（カードとラジオの丸の外の地。カード .opt は地を指定しない） */
const POPUP = (): Rgb => color(".dl-dialog", "background");
/** 選んだカードの地 */
const CHECKED_CARD = (): Rgb => color(".dl-root .opt:has(input:checked)", "background");

describe("M7-compare-51 K-49 で変えた色（§2.4.3 の K-49 の表。文字 4.5:1）", () => {
  it("1: 「ダウンロードする」（.go）の地は --teal-btn #397F94 で、白い文字と 4.53:1（参照元 #3F8DA5 の 3.77:1）。--teal-btn を当てるのは .go の地だけ", () => {
    expect(vars.get("--teal-btn")?.toUpperCase()).toBe("#397F94");
    expect(decl(rules, ".dl-root .go", "background")).toBe("var(--teal-btn)");
    expect(value(".dl-root .go", "color").toUpperCase()).toBe("#FFFFFF");
    const users = rules.filter((rule) =>
      [...rule.declarations].some(([name, v]) => name !== "--teal-btn" && v.includes("--teal-btn")),
    );
    expect(users.map((rule) => rule.selectors)).toEqual([[".dl-root .go"]]);
    expectRatios(
      [
        [
          "白い文字／.go の地",
          color(".dl-root .go", "color"),
          color(".dl-root .go", "background"),
          4.53,
        ],
      ],
      4.5,
    );
  });

  it("2: 失敗の表示の「閉じる」（.dl-progress .ok）の地は #397F94 で、白い文字と 4.53:1", () => {
    expect(value(".dl-progress .ok", "background").toUpperCase()).toBe("#397F94");
    expectRatios(
      [
        [
          "白い文字／.ok の地",
          color(".dl-progress .ok", "color"),
          color(".dl-progress .ok", "background"),
          4.53,
        ],
      ],
      4.5,
    );
  });
});

describe("M7-compare-51 K-50 で変えた色（§2.4.3 の K-50 の表。部品 3:1。枠の外の地も中の地も白）", () => {
  it("枠の外と中の地: ポップアップの本体 .dl-dialog は白。カード .opt は地を指定せず（選んでいないカードの中も白）、ラジオの丸 .rd の中の地は白", () => {
    expect(POPUP()).toEqual(WHITE);
    expect(findDecl(rules, ".dl-root .opt", "background")).toBeUndefined();
    expect(findDecl(rules, ".dl-root .opt:hover", "background")).toBeUndefined();
    expect(color(".dl-root .rd", "background")).toEqual(WHITE);
  });

  it("1: 選択肢のカードの枠は 1.5px の --line #7C97B1（白と 3.04:1。参照元 #DCE3EA の 1.29:1）", () => {
    expect(vars.get("--line")?.toUpperCase()).toBe("#7C97B1");
    expect(decl(rules, ".dl-root .opt", "border")).toBe("1.5px solid var(--line)");
    expectRatios([["カードの枠／白", lineColor(".dl-root .opt", "border"), POPUP(), 3.04]], 3);
  });

  it("2: マウスを載せたときのカードの枠は #7C98AF（白と 3.01:1。参照元 #B7C6D3 の 1.75:1）", () => {
    expect(value(".dl-root .opt:hover", "border-color").toUpperCase()).toBe("#7C98AF");
    expectRatios(
      [["マウスのときの枠／白", color(".dl-root .opt:hover", "border-color"), POPUP(), 3.01]],
      3,
    );
  });

  it("3: ラジオの丸の枠は 2px #8397AB（外のカードの白・中の白と 3.01:1。参照元 #B4C0CC の 1.85:1）", () => {
    expect(decl(rules, ".dl-root .rd", "border")).toBe("2px solid #8397ab");
    expectRatios(
      [
        ["丸の枠／外の白", lineColor(".dl-root .rd", "border"), POPUP(), 3.01],
        [
          "丸の枠／中の白",
          lineColor(".dl-root .rd", "border"),
          color(".dl-root .rd", "background"),
          3.01,
        ],
      ],
      3,
    );
  });

  it("4: カードの焦点の枠は 3px #449FBC を 2px 離す（白と 3.03:1。参照元 #A9D3E0 の 1.61:1。参照元の焦点の規則 .opt:has(input:focus-visible) のまま）", () => {
    const focus = ".dl-root .opt:has(input:focus-visible)";
    expect(decl(rules, focus, "outline")).toBe("3px solid #449fbc");
    expect(decl(rules, focus, "outline-offset")).toBe("2px");
    expectRatios([["カードの焦点の枠／白", lineColor(focus, "outline"), POPUP(), 3.03]], 3);
  });
});

describe("M7-compare-51 管理画面に共通の焦点の枠（§2.4.3）", () => {
  it("「×」「ダウンロードする」（.dl-root .x・.go の :focus-visible）と失敗の表示の「閉じる」（.dl-progress .ok:focus-visible）は 2px solid #3F8DA5 を 2px 外（admin.css の共通の枠と同じ値）。白と 3.77:1（枠と部品の間も白）", () => {
    const admin = parseCssRules(readCss("app/(admin)/admin.css"));
    const common = ":where(.admin-root, .adm-focus-scope) :focus-visible";
    expect(decl(admin, common, "outline")).toBe(COMMON_RING);
    expect(decl(admin, common, "outline-offset")).toBe("2px");
    for (const selector of [
      ".dl-root .x:focus-visible",
      ".dl-root .go:focus-visible",
      ".dl-progress .ok:focus-visible",
    ]) {
      expect(decl(rules, selector, "outline"), selector).toBe(COMMON_RING);
      expect(decl(rules, selector, "outline-offset"), selector).toBe("2px");
    }
    expect(color(".dl-progress .bx", "background")).toEqual(WHITE);
    expectRatios(
      [
        [
          "焦点の枠／ポップアップの白",
          lineColor(".dl-root .x:focus-visible", "outline"),
          POPUP(),
          3.77,
        ],
        [
          "焦点の枠／作成中の表示の箱の白",
          lineColor(".dl-progress .ok:focus-visible", "outline"),
          color(".dl-progress .bx", "background"),
          3.77,
        ],
      ],
      3,
    );
  });
});

describe("M7-compare-51 --teal を参照元のまま使う用途と、参照元どおりの値（§2.4.3）", () => {
  it("--teal #3F8DA5 が、見出しのアイコン（.ic の文字の色）・選んだラジオの点（.rd::after）・選んだカードの枠・選んだラジオの丸の枠・作成中の輪の上の辺（.sp）・棒の塗り（.bar i）に残る", () => {
    expect(vars.get("--teal")?.toUpperCase()).toBe("#3F8DA5");
    expect(decl(rules, ".dl-root h2 .ic", "color")).toBe("var(--teal)");
    expect(decl(rules, ".dl-root .rd::after", "background")).toBe("var(--teal)");
    expect(decl(rules, ".dl-root .opt:has(input:checked)", "border-color")).toBe("var(--teal)");
    expect(decl(rules, ".dl-root .opt:has(input:checked) .rd", "border-color")).toBe("var(--teal)");
    expect(decl(rules, ".dl-progress .sp", "border-top-color").toUpperCase()).toBe("#3F8DA5");
    expect(decl(rules, ".dl-progress .bar i", "background").toUpperCase()).toBe("#3F8DA5");
  });

  it("押せないときの「ダウンロードする」の地 #9FBFCB と、マウスを載せたときの地 --teal-d #32748A（参照元どおり）。押せないときの規則はマウスの規則と同じ詳細度で、後に書く", () => {
    expect(value(".dl-root .go:disabled", "background").toUpperCase()).toBe("#9FBFCB");
    expect(vars.get("--teal-d")?.toUpperCase()).toBe("#32748A");
    expect(decl(rules, ".dl-root .go:hover", "background")).toBe("var(--teal-d)");
    expect(
      compareSpecificity(specificity(".dl-root .go:disabled"), specificity(".dl-root .go:hover")),
    ).toBe(0);
    const at = (selector: string) => rules.findIndex((rule) => rule.selectors.includes(selector));
    expect(at(".dl-root .go:disabled")).toBeGreaterThan(at(".dl-root .go:hover"));
  });
});

describe("M7-compare-51 届いていて変えない組と部品（§2.4.3）", () => {
  it("文字: 薄い文字 --muted #5F6B7A と白（説明・注記・カードの説明）5.43・選んだカードの地 #F3F9FB（カードの説明）5.10、文字 --ink #15202B（見出し・カードの題）と白 16.49、作成中の表示の見出し・進み具合の文と箱の白（16.49・5.43）、「ダウンロードする」のマウスのときの白い文字と #32748A 5.25", () => {
    expect(vars.get("--muted")?.toUpperCase()).toBe("#5F6B7A");
    expect(vars.get("--ink")?.toUpperCase()).toBe("#15202B");
    expect(vars.get("--teal-2")?.toUpperCase()).toBe("#F3F9FB");
    for (const selector of [".dl-root .lead", ".dl-root .od", ".dl-root .ft"]) {
      expect(decl(rules, selector, "color"), selector).toBe("var(--muted)");
    }
    // カードの題（.ot）と見出し（h2）は文字の色を指定せず、.dl-root の --ink を受け継ぐ。選んだカードでも文字の色は変えない
    expect(decl(rules, ".dl-root", "color")).toBe("var(--ink)");
    for (const selector of [
      ".dl-root h2",
      ".dl-root .ot",
      ".dl-root .opt",
      ".dl-root .opt:has(input:checked)",
    ]) {
      expect(findDecl(rules, selector, "color"), selector).toBeUndefined();
    }
    const box = color(".dl-progress .bx", "background");
    expectRatios(
      [
        ["薄い文字／白", color(".dl-root .lead", "color"), POPUP(), 5.43],
        ["カードの説明／選んだカードの地", color(".dl-root .od", "color"), CHECKED_CARD(), 5.1],
        ["見出し・カードの題／白", color(".dl-root", "color"), POPUP(), 16.49],
        ["カードの題／選んだカードの地", color(".dl-root", "color"), CHECKED_CARD(), 15.51],
        ["作成中の表示の見出し／箱の白", color(".dl-progress .bx", "color"), box, 16.49],
        ["進み具合の文／箱の白", color(".dl-progress .t2", "color"), box, 5.43],
        [
          "マウスのときの白い文字／#32748A",
          color(".dl-root .go", "color"),
          color(".dl-root .go:hover", "background"),
          5.25,
        ],
      ],
      4.5,
    );
  });

  it("部品: 選んだカードの枠 #3F8DA5（外の白 3.77・中の地 #F3F9FB 3.55）、選んだラジオの丸の枠（外の選んだカードの地 3.55・中の白 3.77）と点（丸の中の白 3.77）、「×」のアイコン #5F6B7A（地 #F1F4F7 と 4.91。マウスのとき #15202B と #E4E9EF で 13.51）、作成中の棒の塗り #3F8DA5（棒の地 #E6F2F6 と 3.31）", () => {
    const checkedCard = color(".dl-root .opt:has(input:checked)", "border-color");
    const checkedRadio = color(".dl-root .opt:has(input:checked) .rd", "border-color");
    expectRatios(
      [
        ["選んだカードの枠／外の白", checkedCard, POPUP(), 3.77],
        ["選んだカードの枠／中の地", checkedCard, CHECKED_CARD(), 3.55],
        ["選んだラジオの丸の枠／外の選んだカードの地", checkedRadio, CHECKED_CARD(), 3.55],
        ["選んだラジオの丸の枠／中の白", checkedRadio, color(".dl-root .rd", "background"), 3.77],
        [
          "選んだラジオの点／丸の中の白",
          color(".dl-root .rd::after", "background"),
          color(".dl-root .rd", "background"),
          3.77,
        ],
        [
          "「×」のアイコン／地",
          color(".dl-root .x", "color"),
          color(".dl-root .x", "background"),
          4.91,
        ],
        [
          "「×」のアイコン／地（マウス）",
          color(".dl-root .x:hover", "color"),
          color(".dl-root .x:hover", "background"),
          13.51,
        ],
        [
          "棒の塗り／棒の地",
          color(".dl-progress .bar i", "background"),
          color(".dl-progress .bar", "background"),
          3.31,
        ],
      ],
      3,
    );
  });

  it("選んだカードにマウスを載せても、枠は --teal のまま（.opt:has(input:checked) の詳細度が .opt:hover より高い）", () => {
    expect(
      compareSpecificity(
        specificity(".dl-root .opt:has(input:checked)"),
        specificity(".dl-root .opt:hover"),
      ),
    ).toBeGreaterThan(0);
  });
});

// ---- 写しの確かめ（11-5 別表C）

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-5_比較・類似分析・PDF.md", import.meta.url),
  ),
  "utf8",
);

/** 別表C の最初の css のコードの塊（コメントを含む） */
function specBlock(): string {
  const from = SPEC.indexOf("## 別表C ");
  if (from < 0) throw new Error("別表C が見つからない");
  const block = /```css\n([\s\S]*?)```/.exec(SPEC.slice(from))?.[1];
  if (block === undefined) throw new Error("別表C に css の塊が無い");
  return block;
}
const SPEC_CSS = specBlock().replace(/\/\*[\s\S]*?\*\//g, "");

/** 値の書き方をそろえる（大文字小文字、カンマとかっこのまわりの空白、小数の先頭の 0 と末尾の 0） */
const normalizeValue = (text: string): string =>
  normalizeCss(text)
    .toLowerCase()
    .replace(/\s*,\s*/g, ",")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/(^|[^\w.#-])\.(\d)/g, (_, before: string, digit: string) => `${before}0.${digit}`)
    .replace(/(\d\.\d*?[1-9])0+(?!\d)/g, "$1")
    .replace(/(\d)\.0+(?!\d)/g, "$1");

/** 規則を比べられる形に */
const comparable = (rule: CssRule) => ({
  at: rule.at,
  selectors: rule.selectors,
  declarations: [...rule.declarations].map(([name, v]) => [name, normalizeValue(v)]),
});

/** @keyframes の名前と中身（空白を除き、値をそろえる） */
function keyframesOf(text: string): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const m of text.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    const open = (m.index ?? 0) + m[0].length;
    let depth = 1;
    let end = open;
    while (end < text.length && depth > 0) {
      if (text[end] === "{") depth += 1;
      else if (text[end] === "}") depth -= 1;
      end += 1;
    }
    const body = normalizeValue(text.slice(open, end - 1))
      .replace(/\s+/g, "")
      .replace(/;}/g, "}");
    map.set(m[1]!, body);
  }
  return map;
}

describe("（ID なし）別表C の写し", () => {
  const specRules = parseCssRules(SPEC_CSS);

  it(`別表C の ${specRules.length} の規則が、並び・セレクタ・宣言の値ともファイルと同じ（16 進の大文字小文字は区別しない）`, () => {
    expect(specRules).toHaveLength(42);
    expect(rules.map(comparable)).toEqual(specRules.map(comparable));
  });

  it("@keyframes は dlspin だけで、中身も同じ", () => {
    const file = keyframesOf(readCss(CSS_PATH));
    expect([...file.keys()]).toEqual(["dlspin"]);
    expect(file).toEqual(keyframesOf(SPEC_CSS));
  });

  it("別表C の注記（K-49・K-50 の参照元の値と、「アプリ」の焦点の枠）が、ファイルにそのまま残る", () => {
    const raw = readFileSync(
      fileURLToPath(new URL(`../../../${CSS_PATH}`, import.meta.url)),
      "utf8",
    );
    const notes = specBlock().match(/\/\*[\s\S]*?\*\//g) ?? [];
    // K-49 は --teal-btn・.go・.ok の 3 つ、K-50 は --line・.opt:hover・.rd・カードの焦点の枠の 4 つ（§2.4.3 の 2 つの表の規則と変数）
    expect(notes.filter((note) => /K-49/.test(note))).toHaveLength(3);
    expect(notes.filter((note) => /K-50/.test(note))).toHaveLength(4);
    expect(notes.filter((note) => note.includes("アプリ（管理画面に共通の焦点の枠"))).toHaveLength(
      2,
    );
    for (const note of notes) expect(raw, note).toContain(note);
  });
});
