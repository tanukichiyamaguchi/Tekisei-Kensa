// M7-keinen-13・15（11-7 §5.1。§2.5・§2.15・別表A、11 総論 8.3 の配色の取り決め（14〜25））。components/admin/result/longitudinal/longitudinal.css
// （別表A）を読み、規則の置き場所（11-6 の C.6 の根 #ai .kh と、1 年経過の帯 #rd .rd-band の下だけ）・主な値・K-48〜K-50 の色と変数・焦点の枠（候補の行は
// 行の内側、検索欄と帯のボタンは管理画面に共通の焦点の枠と同じ値、ほかの操作の部品は参照元の値）・候補の一覧の高さ・色の書き方（# と 6 けたの 16 進数）を
// 確かめる。土台の components/admin/result/ai/ai-area.css（11-6 別表C の C.6。#ai .kh の変数とカードの地）と合わせて変数を解き、§2.5 の K-48 の表の 1〜3・
// K-49 の表の 1（文字 4.5:1）と K-50 の表の 1〜3（部品 3:1。枠は外の地と中の地の両方）、帯のボタンのマウス・押下の地、主ボタンと見出し行の四角の
// グラデーションの地（両端と途中の色。位置を 0.1% 刻みにし、各成分を四捨五入（0.5 は切り上げ。Math.round）して 8 ビットにする）、届いていて変えない部品と
// 焦点の枠を WCAG 2 の式で計算する（axe が見ないマウス・押下の色とプレースホルダーの色、axe が調べない部品の 3:1 をここで確かめる）。ロック画面のぼかした
// 見本 .lock-prev の文字は付随の文字で計算しない（見本の中の色を上書きする規則が無いことを確かめる）。
// 変数の受け渡し（ID なし。11-7 §4.5 の (11)、11 総論 8.3 の 23）: 別表A の 3 つの変数は、C.6 の 14 個と名前も値も重ならない。
// 届いていて変えない文字の組（ID なし）: §2.5 の 5:1 未満の組を計算する。
// 写しの確かめ（ID なし）: 11-7 の別表A の CSS を読み、規則の並び・セレクタ・宣言の値が、ファイルと同じ（prettier の書き方の違い（空白・大文字小文字・
// 小数の先頭の 0）はそろえて比べる）。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  contrastRatio,
  decl,
  findDecl,
  hexOf,
  normalizeCss,
  parseColor,
  parseCssRules,
  readCss,
  resolveVars,
  round2,
  splitTopLevel,
  variablesOf,
  type CssRule,
  type Rgb,
} from "./css-rules";

const CSS_PATH = "components/admin/result/longitudinal/longitudinal.css";
const rules = parseCssRules(readCss(CSS_PATH));
/** 土台（11-6 別表C の C.6）。longitudinal.css はこの後に読み込む */
const base = parseCssRules(readCss("components/admin/result/ai/ai-area.css"));
/** #ai .kh の変数（C.6 の 14 個に、別表A の 3 つを重ねる） */
const VARS = new Map([...variablesOf(base, "#ai .kh"), ...variablesOf(rules, "#ai .kh")]);

const WHITE: Rgb = [255, 255, 255];
/** 管理画面に共通の焦点の枠（11-8 §2.2.6・別表A の 1。11 総論 8.3 の 19）と、参照元の kh-app の焦点の枠 */
const COMMON_RING = "2px solid #3f8da5";
const KH_RING = "2px solid #2c3540";
const NARROW = "@media (max-width: 640px)";
/** 色を指定する性質（ロック画面の見本の中で上書きしないもの、色の書き方を確かめるもの） */
const COLOR_PROPERTY =
  /^(--[\w-]+|color|background(-color)?|border(-(top|right|bottom|left))?(-color)?|outline(-color)?|box-shadow|fill|stroke)$/;

const solid = (text: string): Rgb => {
  const c = parseColor(text);
  expect(c.alpha, text).toBe(1);
  return c.rgb;
};
/** 宣言の値（var() を #ai .kh の変数で解く） */
const value = (selector: string, property: string, at: string | null = null): string =>
  resolveVars(decl(rules, selector, property, at), VARS);
const color = (selector: string, property: string): Rgb => solid(value(selector, property));
/** 土台（C.6）の宣言の色 */
const baseColor = (selector: string, property: string): Rgb =>
  solid(resolveVars(decl(base, selector, property), VARS));
/** border・outline の値の色（最後の語） */
const lineColor = (selector: string, property: string): Rgb =>
  solid(value(selector, property).split(" ").at(-1) ?? "");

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

/** linear-gradient の 2 つの色（向きの指定は除く。位置の指定は無い形だけを読む） */
function gradientStops(text: string): readonly [Rgb, Rgb] {
  const m = /^linear-gradient\((.*)\)$/.exec(text.trim());
  if (!m?.[1]) throw new Error(`グラデーションでない: ${text}`);
  const args = splitTopLevel(m[1], ",").map((part) => part.trim());
  const colors = /deg$|^to /.test(args[0] ?? "") ? args.slice(1) : args;
  expect(colors, text).toHaveLength(2);
  return [solid(colors[0]!), solid(colors[1]!)];
}

/** グラデーションの両端と途中の色（位置を 0.1% 刻み。各成分を Math.round で 8 ビットに）のうち、front との比がいちばん低いところの比 */
function minRatioOver(front: Rgb, [from, to]: readonly [Rgb, Rgb]): number {
  const colors = Array.from(
    { length: 1001 },
    (_, i) =>
      [0, 1, 2].map((k) =>
        Math.round(from[k]! + (to[k]! - from[k]!) * (i / 1000)),
      ) as unknown as Rgb,
  );
  return Math.min(...colors.map((c) => contrastRatio(front, c)));
}

describe("M7-keinen-13 longitudinal.css の置き場所と主な値（別表A。§2.5・§2.15）", () => {
  it("規則のセレクタは #ai .kh（11-6 の C.6 の根）か #rd .rd-band（1 年経過の帯）で始まる", () => {
    expect(rules.length).toBeGreaterThan(0);
    const outside = rules
      .flatMap((rule) => rule.selectors)
      .filter((s) => !/^#ai \.kh(?![\w-])/.test(s) && !s.startsWith("#rd .rd-band"));
    expect(outside).toEqual([]);
  });

  it("主な値: ロック画面の中央の箱の影 0 10px 30px #D9DCEB、選んだ候補の行の枠 var(--k1)・地 var(--k-bg)（選んだラジオの丸は枠 5px）、琥珀のボタンの地 #B45309、1 年経過の帯の色（地 #FFF7E8・枠 #F3D9A4・アイコン #C77800・1 行目 #8A4B00・2 行目 #A0641A）", () => {
    expect(decl(rules, "#ai .kh .lock-box", "box-shadow")).toBe("0 10px 30px #d9dceb");
    expect(decl(rules, "#ai .kh .pk-row.on", "border-color")).toBe("var(--k1)");
    expect(decl(rules, "#ai .kh .pk-row.on", "background")).toBe("var(--k-bg)");
    expect(decl(rules, "#ai .kh .pk-row.on .rd", "border")).toBe("5px solid var(--k1)");
    expect(decl(rules, "#ai .kh .cta.amber", "background")).toBe("#b45309");
    expect(decl(rules, "#rd .rd-band", "background")).toBe("#fff7e8");
    expect(decl(rules, "#rd .rd-band", "border")).toBe("1px solid #f3d9a4");
    expect(decl(rules, "#rd .rd-band-i", "color")).toBe("#c77800");
    expect(decl(rules, "#rd .rd-band-t1", "color")).toBe("#8a4b00");
    expect(decl(rules, "#rd .rd-band-t2", "color")).toBe("#a0641a");
  });

  it("幅 640px 以下（@media (max-width: 640px)。§2.15）: リンクの行を縦に、候補の受験日を 2 行目（左 26px・幅いっぱい）に、確認の枠の受験日と札を左 52px に、確認画面の箱を 1 列にして「→」を 90 度回す。受験回とコピーのボタンと文字のリンクは高さ 44px 以上、検索欄の内側の余白 11px 12px、候補の札 12px、見本の内側の余白 18px 16px、帯は折り返す。@media はこの条件だけ", () => {
    expect(rules.filter((r) => r.at !== null && r.at !== NARROW)).toEqual([]);
    expect(decl(rules, "#ai .kh .copy-row", "flex-direction", NARROW)).toBe("column");
    expect(decl(rules, "#ai .kh .pk-row", "flex-wrap", NARROW)).toBe("wrap");
    expect(decl(rules, "#ai .kh .pk-row .pd", "margin-left", NARROW)).toBe("26px");
    expect(decl(rules, "#ai .kh .pk-row .pd", "width", NARROW)).toBe("100%");
    expect(decl(rules, "#ai .kh .pk-cf .cf-x", "padding-left", NARROW)).toBe("52px");
    expect(decl(rules, "#ai .kh .pair", "grid-template-columns", NARROW)).toBe("1fr");
    expect(decl(rules, "#ai .kh .pair .arrow", "transform", NARROW)).toBe("rotate(90deg)");
    for (const selector of ["#ai .kh .ex", "#ai .kh .copy", "#ai .kh .lk"]) {
      expect(decl(rules, selector, "min-height", NARROW), selector).toBe("44px");
    }
    expect(decl(rules, "#ai .kh .lk", "padding", NARROW)).toBe("8px 6px");
    expect(decl(rules, "#ai .kh .pk-find", "padding", NARROW)).toBe("11px 12px");
    expect(decl(rules, "#ai .kh .pk-row .pr", "font-size", NARROW)).toBe("12px");
    expect(decl(rules, "#ai .kh .lock-prev", "padding", NARROW)).toBe("18px 16px");
    expect(decl(rules, "#rd .rd-band", "flex-wrap", NARROW)).toBe("wrap");
  });

  it("K-48〜K-50 の色と変数: 帯のボタンの地 #B16105（K-48）、検索欄の枠 #8397AC（K-50）とプレースホルダー #767676・不透明度 1（K-49）、読み取り専用の欄の枠 #7893B3（K-50）、#ai .kh に --muted-on-pale #697482・--muted-on-k #646F7D（K-48）と --line-ctl #7C97B6（K-50）の 3 つだけを足し、§2.5 の表の規則がそれを使う", () => {
    expect(decl(rules, "#rd .rd-band-b", "background")).toBe("#b16105");
    expect(decl(rules, "#ai .kh .pk-find", "border")).toBe("1px solid #8397ac");
    expect(decl(rules, "#ai .kh .pk-find::placeholder", "color")).toBe("#767676");
    expect(decl(rules, "#ai .kh .pk-find::placeholder", "opacity")).toBe("1");
    expect(decl(rules, "#ai .kh .url", "border")).toBe("1px solid #7893b3");
    expect(Object.fromEntries(variablesOf(rules, "#ai .kh"))).toEqual({
      "--muted-on-pale": "#697482",
      "--muted-on-k": "#646f7d",
      "--line-ctl": "#7c97b6",
    });
    expect(decl(rules, "#ai .kh .pk-here", "color")).toBe("var(--muted-on-pale)");
    expect(decl(rules, "#ai .kh .exam .e-k", "color")).toBe("var(--muted-on-pale)");
    expect(decl(rules, "#ai .kh .exam .e-s", "color")).toBe("var(--muted-on-pale)");
    expect(decl(rules, "#ai .kh .exam.now .e-s", "color")).toBe("var(--muted-on-k)");
    expect(decl(rules, "#ai .kh .pk-row .pd", "color")).toBe("var(--muted-on-k)");
    expect(decl(rules, "#ai .kh .pk-row", "border")).toBe("1px solid var(--line-ctl)");
  });

  it("焦点の枠: 候補の行は行の内側（2px 実線 #2C3540・outline-offset -4px）、検索欄と帯のボタンは管理画面に共通の焦点の枠と同じ指定（2px 実線 #3F8DA5・outline-offset 2px）、主ボタン・文字のリンク・受験回のボタン・読み取り専用の欄・コピーのボタンは参照元の 2px 実線 #2C3540・outline-offset 2px。:focus-visible の指定はこの 8 つだけ", () => {
    const admin = parseCssRules(readCss("app/(admin)/admin.css"));
    const common = ":where(.admin-root, .adm-focus-scope) :focus-visible";
    expect(decl(admin, common, "outline")).toBe(COMMON_RING);
    expect(decl(admin, common, "outline-offset")).toBe("2px");
    const expected: Readonly<Record<string, readonly [string, string]>> = {
      "#ai .kh .cta:focus-visible": [KH_RING, "2px"],
      "#ai .kh .lk:focus-visible": [KH_RING, "2px"],
      "#ai .kh .ex:focus-visible": [KH_RING, "2px"],
      "#ai .kh .pk-find:focus-visible": [COMMON_RING, "2px"],
      "#ai .kh .pk-row:focus-visible": [KH_RING, "-4px"],
      "#ai .kh .url:focus-visible": [KH_RING, "2px"],
      "#ai .kh .copy:focus-visible": [KH_RING, "2px"],
      "#rd .rd-band-b:focus-visible": [COMMON_RING, "2px"],
    };
    const focusVisible = rules
      .flatMap((rule) => rule.selectors)
      .filter((s) => s.includes(":focus-visible"));
    expect([...focusVisible].sort()).toEqual(Object.keys(expected).sort());
    for (const [selector, [outline, offset]] of Object.entries(expected)) {
      expect(decl(rules, selector, "outline"), selector).toBe(outline);
      expect(decl(rules, selector, "outline-offset"), selector).toBe(offset);
    }
  });

  it("候補の一覧 .pk-list は最大の高さ 330px で縦にスクロールし（overflow: auto）、内側・外側の余白の指定が無い（参照元のまま）", () => {
    const list = rules.filter((rule) => rule.selectors.includes("#ai .kh .pk-list"));
    expect(list.map((rule) => [rule.at, [...rule.declarations]])).toEqual([
      [
        null,
        [
          ["max-height", "330px"],
          ["overflow", "auto"],
        ],
      ],
    ]);
  });

  it("選んだ候補の行だけの受験日の色の規則（.pk-row.on の下の .pd）と、ロック画面の見本 .lock-prev の中の色を上書きする規則（.chip.k .c-k など）が無い（見本は 11-6 の C.6 のまま）", () => {
    const selectors = rules.flatMap((rule) => rule.selectors);
    expect(selectors.filter((s) => /\.pk-row\.on\b.*\.pd\b/.test(s))).toEqual([]);
    // 受験日の色の指定は .pk-row .pd の 1 つだけ（選んでいない行と選んだ行で同じ色）
    expect(
      rules
        .filter((rule) => rule.selectors.some((s) => /\.pd\b/.test(s)))
        .filter((rule) => rule.declarations.has("color"))
        .map((rule) => rule.selectors),
    ).toEqual([["#ai .kh .pk-row .pd"]]);
    const lockPrev = rules.filter((rule) => rule.selectors.some((s) => s.includes(".lock-prev")));
    expect(lockPrev.length).toBeGreaterThan(0);
    expect(
      lockPrev.flatMap((rule) =>
        [...rule.declarations.keys()].filter((property) => COLOR_PROPERTY.test(property)),
      ),
    ).toEqual([]);
    // 見本の中の規則は、見本の中の .read（前回からの変化の枠）の上の余白だけ
    expect(selectors.filter((s) => /\.lock-prev\s/.test(s))).toEqual(["#ai .kh .lock-prev .read"]);
  });

  it("色の指定の値の色は # と 6 けたの 16 進数と #ai .kh の変数（と none・currentColor）だけ（rgb()・rgba()・hsl()・色の名前・3 けたや 8 けたの # を使わない）", () => {
    const allowed =
      /^(#[0-9a-f]{6}|var|--[\w-]+|linear-gradient|-?\d*\.?\d+(px|deg|%)?|none|solid|dashed|currentcolor)$/i;
    const other: string[] = [];
    for (const rule of rules) {
      for (const [property, v] of rule.declarations) {
        if (!COLOR_PROPERTY.test(property)) continue;
        for (const token of v.split(/[\s,()]+/).filter(Boolean)) {
          if (!allowed.test(token))
            other.push(`${rule.selectors.join(", ")} { ${property}: ${v} }`);
        }
      }
    }
    expect(other).toEqual([]);
    const values = rules.flatMap((rule) => [...rule.declarations.values()]);
    expect(
      values
        .flatMap((v) => v.match(/#[0-9a-z]+/gi) ?? [])
        .filter((h) => !/^#[0-9a-f]{6}$/i.test(h)),
    ).toEqual([]);
    expect(values.filter((v) => /\b(rgba?|hsla?)\(/i.test(v))).toEqual([]);
  });
});

describe("M7-keinen-15 色の組の比（§2.5 の K-48・K-49・K-50 の表と、届いていて変えない部品と焦点の枠。別表A と 11-6 の C.6 の値から）", () => {
  /** カードの地（C.6 の .card。組み合わせ画面・専用リンク画面・確認画面の部品はこの上） */
  const card = () => baseColor("#ai .kh .card", "background");

  it("K-48 の表の 1〜3（文字 4.5:1 以上）: 帯のボタンの白い文字と地 #B16105（4.58）、--muted-on-pale #697482 と薄い灰色の地 #F8FAFC（4.54）、--muted-on-k #646F7D と紫の地 #F2F0FB（4.53。候補の行の受験日は、選んだ行の #F2F0FB と選んでいない行の白（5.11）の両方）", () => {
    expect(hexOf(color("#ai .kh .pk-row", "background"))).toBe("#FFFFFF");
    expect(hexOf(color("#ai .kh .pk-row.on", "background"))).toBe("#F2F0FB");
    expectRatios(
      [
        [
          "1 帯のボタン「再受験を依頼する」",
          color("#rd .rd-band-b", "color"),
          color("#rd .rd-band-b", "background"),
          4.58,
        ],
        [
          "2 いま開いている結果の箱",
          color("#ai .kh .pk-here", "color"),
          color("#ai .kh .pk-here", "background"),
          4.54,
        ],
        [
          "2 前回の箱の「前回」",
          color("#ai .kh .exam .e-k", "color"),
          color("#ai .kh .exam", "background"),
          4.54,
        ],
        [
          "2 前回の箱の「受験」",
          color("#ai .kh .exam .e-s", "color"),
          color("#ai .kh .exam", "background"),
          4.54,
        ],
        [
          "3 今回の箱の「受験（前回から{期間}）」",
          color("#ai .kh .exam.now .e-s", "color"),
          color("#ai .kh .exam.now", "background"),
          4.53,
        ],
        [
          "3 候補の行の受験日／選んだ行",
          color("#ai .kh .pk-row .pd", "color"),
          color("#ai .kh .pk-row.on", "background"),
          4.53,
        ],
        [
          "3 候補の行の受験日／選んでいない行",
          color("#ai .kh .pk-row .pd", "color"),
          color("#ai .kh .pk-row", "background"),
          5.11,
        ],
      ],
      4.5,
    );
  });

  it("K-49 の表の 1: 検索欄のプレースホルダー #767676（不透明度 1）と検索欄の地の白（4.54）", () => {
    expect(decl(rules, "#ai .kh .pk-find::placeholder", "opacity")).toBe("1");
    expectRatios(
      [
        [
          "プレースホルダー／検索欄の地",
          color("#ai .kh .pk-find::placeholder", "color"),
          color("#ai .kh .pk-find", "background"),
          4.54,
        ],
      ],
      4.5,
    );
  });

  it("K-50 の表の 1〜3（部品 3:1 以上。枠は外の地と中の地の両方）: 検索欄の枠 #8397AC とカードの白・欄の中の白（3.01）、候補の行の枠 #7C97B6 と一覧の白・行の中の白（3.02）、読み取り専用の欄の枠 #7893B3 と中の #F8FAFC（3.03）・外のカードの白（3.17）", () => {
    expect(card()).toEqual(WHITE);
    // 一覧 .pk-list は地を持たず、カードの白の上にある
    expect(findDecl(rules, "#ai .kh .pk-list", "background")).toBeUndefined();
    expectRatios(
      [
        ["1 検索欄の枠／外のカードの白", lineColor("#ai .kh .pk-find", "border"), card(), 3.01],
        [
          "1 検索欄の枠／欄の中の地",
          lineColor("#ai .kh .pk-find", "border"),
          color("#ai .kh .pk-find", "background"),
          3.01,
        ],
        ["2 候補の行の枠／外の一覧の白", lineColor("#ai .kh .pk-row", "border"), card(), 3.02],
        [
          "2 候補の行の枠／行の中の地",
          lineColor("#ai .kh .pk-row", "border"),
          color("#ai .kh .pk-row", "background"),
          3.02,
        ],
        [
          "3 読み取り専用の欄の枠／欄の中の地",
          lineColor("#ai .kh .url", "border"),
          color("#ai .kh .url", "background"),
          3.03,
        ],
        [
          "3 読み取り専用の欄の枠／外のカードの白",
          lineColor("#ai .kh .url", "border"),
          card(),
          3.17,
        ],
      ],
      3,
    );
  });

  it("主ボタン .cta と見出し行の四角 .ih-sp のグラデーションの地（102deg var(--k1) #6C5CC4 → var(--k2) #3569A8）と白い文字: 両端（始め 5.30・終わり 5.62）と途中（0.1% 刻み）で 5.29:1 以上", () => {
    for (const selector of ["#ai .kh .cta", "#ai .kh .ih-sp"]) {
      expect(decl(rules, selector, "background"), selector).toBe(
        "linear-gradient(102deg, var(--k1), var(--k2))",
      );
      const stops = gradientStops(value(selector, "background"));
      expect(stops.map(hexOf), selector).toEqual(["#6C5CC4", "#3569A8"]);
      expect(color(selector, "color"), selector).toEqual(WHITE);
      expect(round2(contrastRatio(WHITE, stops[0])), selector).toBe(5.3);
      expect(round2(contrastRatio(WHITE, stops[1])), selector).toBe(5.62);
      const lowest = minRatioOver(WHITE, stops);
      expect(round2(lowest), selector).toBe(5.29);
      expect(lowest, selector).toBeGreaterThanOrEqual(5.29);
    }
  });

  it("帯のボタンのマウスを載せたとき・押している間の地 #B45309 と白い文字（5.02）。文字の色は状態で変えない", () => {
    for (const selector of ["#rd .rd-band-b:hover", "#rd .rd-band-b:active"]) {
      expect(decl(rules, selector, "background"), selector).toBe("#b45309");
      expect(findDecl(rules, selector, "color"), selector).toBeUndefined();
      expectRatios(
        [[selector, color("#rd .rd-band-b", "color"), color(selector, "background"), 5.02]],
        4.5,
      );
    }
  });

  it("届いていて変えない部品（3:1 以上）: ラジオの丸の枠 #6B7785（外の行の白・中の白 4.56）、選んだ候補の行の枠 #6C5CC4（外の白 5.30・行の中の #F2F0FB 4.70）と選んだラジオの丸 #6C5CC4（外の行の #F2F0FB 4.70・中の白 5.30）、受験回の今開いている回の枠 #2E7C9E（外の白 4.67・中の #E3EEF3 3.96）", () => {
    const radio = lineColor("#ai .kh .pk-row .rd", "border");
    const radioInside = color("#ai .kh .pk-row .rd", "background");
    const onRow = color("#ai .kh .pk-row.on", "background");
    expect(hexOf(radio)).toBe("#6B7785");
    expectRatios(
      [
        ["ラジオの丸の枠／外の行の白", radio, color("#ai .kh .pk-row", "background"), 4.56],
        ["ラジオの丸の枠／中の白", radio, radioInside, 4.56],
        ["選んだ行の枠／外の白", color("#ai .kh .pk-row.on", "border-color"), card(), 5.3],
        ["選んだ行の枠／行の中の地", color("#ai .kh .pk-row.on", "border-color"), onRow, 4.7],
        ["選んだラジオの丸／外の行の地", lineColor("#ai .kh .pk-row.on .rd", "border"), onRow, 4.7],
        [
          "選んだラジオの丸／中の白",
          lineColor("#ai .kh .pk-row.on .rd", "border"),
          radioInside,
          5.3,
        ],
        ["今開いている回の枠／外の白", color("#ai .kh .ex.on", "border-color"), card(), 4.67],
        [
          "今開いている回の枠／回の中の地",
          color("#ai .kh .ex.on", "border-color"),
          color("#ai .kh .ex.on", "background"),
          3.96,
        ],
      ],
      3,
    );
  });

  it("焦点の枠（3:1 以上）: 参照元の kh-app の枠 #2C3540 は白と 12.42・帯 .note-bar の #F8FAFC と 11.87、候補の行の内側に描く枠は選んでいない行の白と 12.42・選んだ行の #F2F0FB と 11.02。管理画面に共通の焦点の枠 #3F8DA5 は検索欄のまわりのカードの白と 3.77・帯のボタンのまわりの帯の地 #FFF7E8 と 3.54", () => {
    const khRing = lineColor("#ai .kh .cta:focus-visible", "outline");
    expectRatios(
      [
        ["参照元の枠／カードの白", khRing, card(), 12.42],
        [
          "参照元の枠／帯 .note-bar の地（中の文字のリンク）",
          lineColor("#ai .kh .lk:focus-visible", "outline"),
          color("#ai .kh .note-bar", "background"),
          11.87,
        ],
        [
          "候補の行の内側の枠／選んでいない行の白",
          lineColor("#ai .kh .pk-row:focus-visible", "outline"),
          color("#ai .kh .pk-row", "background"),
          12.42,
        ],
        [
          "候補の行の内側の枠／選んだ行の地",
          lineColor("#ai .kh .pk-row:focus-visible", "outline"),
          color("#ai .kh .pk-row.on", "background"),
          11.02,
        ],
        [
          "共通の枠（検索欄）／カードの白",
          lineColor("#ai .kh .pk-find:focus-visible", "outline"),
          card(),
          3.77,
        ],
        [
          "共通の枠（帯のボタン）／帯の地",
          lineColor("#rd .rd-band-b:focus-visible", "outline"),
          color("#rd .rd-band", "background"),
          3.54,
        ],
      ],
      3,
    );
  });
});

describe("（ID なし）変数の受け渡し（11-7 §4.5 の (11)、11 総論 8.3 の 23）", () => {
  it("別表A の 3 つの変数は、11-6 の C.6 が同じ根 #ai .kh に置く参照元の 14 個と、名前も値も重ならない（--muted・--muted2・--line は変えない）", () => {
    const shared = variablesOf(base, "#ai .kh");
    const own = variablesOf(rules, "#ai .kh");
    expect(shared.size).toBe(14);
    expect(own.size).toBe(3);
    const sharedValues = [...shared.values()].map((v) => v.toLowerCase());
    for (const [name, v] of own) {
      expect(shared.has(name), name).toBe(false);
      expect(sharedValues, name).not.toContain(v.toLowerCase());
    }
  });
});

describe("（ID なし）届いていて変えない文字の組（§2.5 の 5:1 未満のもの。4.5:1 以上）", () => {
  it("帯の 2 行目 #A0641A と帯の地 #FFF7E8（4.55）、補足の色 #6B7785 とカードの白（4.56）、「最新」の札の白い文字と #2E7C9E（4.67）、#6C5CC4 と紫の地 #F2F0FB（4.70。今回の箱の「今回」、確認の枠の「今回」の札）", () => {
    const white = baseColor("#ai .kh .card", "background");
    const muted: ReadonlyArray<readonly [string, string, Rgb]> = [
      ["見出し行の説明", "#ai .kh .ih-s", white],
      ["補足", "#ai .kh .sub-note", white],
      ["受験回", "#ai .kh .exsw .x-l", white],
      ["この AI 解説は準備中です。", "#ai .kh .kh-not-ready", white],
      ["候補が無いとき", "#ai .kh .pk-0", white],
      ["確認の枠の受験日", "#ai .kh .pk-cf .cf-d", white],
      ["確認の枠の補足", "#ai .kh .pk-cf .cf-note", white],
      ["ロック画面の本文", "#ai .kh .lock-box p", color("#ai .kh .lock-box", "background")],
      ["もう一つの方法の文", "#ai .kh .alt p", white],
    ];
    expectRatios(
      [
        [
          "帯の 2 行目",
          color("#rd .rd-band-t2", "color"),
          color("#rd .rd-band", "background"),
          4.55,
        ],
        ...muted.map(([label, selector, back]) => {
          expect(["var(--muted)", "var(--muted2)"], label).toContain(
            decl(rules, selector, "color"),
          );
          return [label, color(selector, "color"), back, 4.56] as const;
        }),
        [
          "「最新」の札",
          color("#ai .kh .ex .lt", "color"),
          color("#ai .kh .ex .lt", "background"),
          4.67,
        ],
        [
          "今回の箱の「今回」",
          color("#ai .kh .exam.now .e-k", "color"),
          color("#ai .kh .exam.now", "background"),
          4.7,
        ],
        [
          "確認の枠の「今回」の札",
          color("#ai .kh .pk-cf .is-n .cf-l", "color"),
          color("#ai .kh .pk-cf .is-n .cf-l", "background"),
          4.7,
        ],
      ],
      4.5,
    );
  });
});

// ---- 写しの確かめ（11-7 別表A）

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-7_再受験と経年比較.md", import.meta.url),
  ),
  "utf8",
);

/** 別表A の最初の css のコードの塊（「部品とクラスの対応」の手前まで。コメントを除く） */
function specCss(): string {
  const from = SPEC.indexOf("## 別表A");
  const to = SPEC.indexOf("- 部品とクラスの対応", from);
  if (from < 0 || to < 0) throw new Error("別表A が見つからない");
  const block = /```css\n([\s\S]*?)```/.exec(SPEC.slice(from, to))?.[1];
  if (block === undefined) throw new Error("別表A に css の塊が無い");
  return block.replace(/\/\*[\s\S]*?\*\//g, "");
}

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

/** 規則を比べられる形に（@media の条件は空白を除く） */
const comparable = (rule: CssRule) => ({
  at: rule.at === null ? null : rule.at.replace(/\s+/g, "").toLowerCase(),
  selectors: rule.selectors,
  declarations: [...rule.declarations].map(([name, v]) => [name, normalizeValue(v)]),
});

describe("（ID なし）別表A の写し", () => {
  const specRules = parseCssRules(specCss());
  const specNarrow = specRules.filter((rule) => rule.at !== null);

  it(`別表A の ${specRules.length} の規則（幅 640px 以下の ${specNarrow.length} を含む）が、並び・セレクタ・宣言の値ともファイルと同じ（16 進の大文字小文字は区別しない）`, () => {
    expect(specRules.length).toBeGreaterThan(0);
    expect(specNarrow.length).toBeGreaterThan(0);
    expect(rules.map(comparable)).toEqual(specRules.map(comparable));
  });

  it("@keyframes が無い（別表A にも無い）", () => {
    expect(readCss(CSS_PATH)).not.toContain("@keyframes");
    expect(specCss()).not.toContain("@keyframes");
  });
});
