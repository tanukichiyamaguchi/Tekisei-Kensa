// M7-ai-48・49（11-6 §5.1 の PR-7.9・PR-7.10・PR-7.11a・PR-7.11b の分。§2.17、11 総論 8.3 の配色の取り決め（14〜25））。components/admin/result/ai/ai-area.css
// （別表C の C.1〜C.6）を読み、変数を解いて、§2.17 の K-49 の表の 1〜29 の規則（文字 4.5:1。共通の部品・採用向け・育成・定着の 8 項目と表示・
// 経年比較のレポートのカード。表の 25 の差の書き方の丸札の地は CSS に無く、lib/presentation/longitudinal-calc.ts の diffColor（"pill"）の
// 色なので、diffColor の色（§2.6.2 の 21）と、丸札の白い文字（CSS）との比もここで確かめる）と、届いていて変えない組（マウス・押下を含む。
// 経年比較の土台・作成中・表示制限・レポートの文字と地の組と、見出し帯と面談の番号のグラデーションの地を含む）、
// K-50 の表の 1・2（8 項目の選択欄の枠と、不正のときの選択欄の焦点の枠。3:1）、焦点の枠（タブ・生成ボタン・8 項目の選択欄は管理画面に共通の
// 焦点の枠と同じ値、経年比較のスコア比較の切り替えのボタンは参照元の値）と選んでいるタブの地（3:1。採用向けの生成済みのパネルで下の端に
// かかるカードの影のすそとも比べる）、届いていて変えない部品（選択欄のフォーカスの枠・不正の枠・山形）を
// WCAG 2 の式で計算する。地がグラデーションのときは両端と途中の色（位置を 0.1% 刻み）で、重ねた色（見出し帯の半透明の札・影）と途中の
// 色は各成分を四捨五入（0.5 は切り上げ。Math.round）して 8 ビットにしてから計算し、いちばん低いところで確かめる（axe が判定しない
// グラデーションと半透明の地の上の文字、axe が見ないマウス・押下の色、axe が調べない部品の 3:1 をここで確かめる）。参照元の色のまま使う
// 用途（飾り・文字に添えた印・押せない状態・経年比較の土台の変数）が置き換わっていないことと、選択欄の指定の並び（:focus-visible は :focus の後、
// :disabled は [aria-invalid="true"] の後）も確かめる。経年比較の土台 #ai .kh の変数は参照元の 14 個だけで、11-7 の別表A が同じ根に足す
// 3 つの変数の名前を使わない（§3.10）。
// PR-7.11b の分: C.6 の .foot の後に足した「アプリ」の 8 つの規則（11-6 1.4 版。§2.6.7 の固定の値で C.6 に無かったもの）が、別表C と
// ファイルの同じ位置にあり、詳細度と並びで §2.6.7 の値になること（幅 640px 以下のそのほかの接し方のカードの余白、変化なしを出している
// 間のすべて比較できないまとまりの文、スコア比較の中央の縦線と目盛りの数字の位置を含む）と、切り替えのボタンの焦点の枠と上下の余白を
// 変えないこと。
// 写しの確かめ（ID なし）: 11-6 の別表C の C.1〜C.6 の CSS を読み、規則の並び・セレクタ・宣言の値と @keyframes が、ファイルと同じ
// （prettier の書き方の違い（空白・大文字小文字・小数の先頭の 0）はそろえて比べる）。
// 旧の AI 解説の領域の CSS の片付け（ID なし。11-6 §3.10・§4.3）: admin.css に .result-section・.badge・.small・.ai-analysis__actions・
// .ai-analysis__failed・.ai-analysis__verdict が無く、.spinner の指定がダウンロードのポップアップの作成中の表示（.ai-analysis__progress）の
// 下だけ（生成中の輪 svg.spinner に枠・角丸・回転が当たらない）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  compareSpecificity,
  contrastRatio,
  decl,
  findDecl,
  hexOf,
  normalizeCss,
  over,
  parseColor,
  parseCssRules,
  readCss,
  resolveVars,
  round2,
  specificity,
  splitTopLevel,
  variablesOf,
  type CssRule,
  type Rgb,
} from "./css-rules";

import { diffColor } from "@/lib/presentation/longitudinal-calc";

const CSS_PATH = "components/admin/result/ai/ai-area.css";
const rules = parseCssRules(readCss(CSS_PATH));

/** 変数（#ai の --ai-2-strong に、生成中・採用向け・育成・定着の根の変数を重ねる） */
const ROOT_VARS = variablesOf(rules, "#ai");
const REC_VARS = new Map([...ROOT_VARS, ...variablesOf(rules, "#ai .ai-rec")]);
const IK_VARS = new Map([...ROOT_VARS, ...variablesOf(rules, "#ai .ai-ik")]);
const LOADING_VARS = new Map([...ROOT_VARS, ...variablesOf(rules, "#ai .ai-loading")]);
/** 経年比較の土台（C.6）の根 #ai .kh の変数 */
const KH_VARS = new Map([...ROOT_VARS, ...variablesOf(rules, "#ai .kh")]);

/** 宣言の値（var() を解く） */
const value = (
  selector: string,
  property: string,
  vars: ReadonlyMap<string, string> = ROOT_VARS,
): string => resolveVars(decl(rules, selector, property), vars);
const solid = (text: string): Rgb => {
  const c = parseColor(text);
  expect(c.alpha, text).toBe(1);
  return c.rgb;
};
const color = (
  selector: string,
  property: string,
  vars: ReadonlyMap<string, string> = ROOT_VARS,
): Rgb => solid(value(selector, property, vars));
const rec = (selector: string, property: string) => color(selector, property, REC_VARS);
const ik = (selector: string, property: string) => color(selector, property, IK_VARS);
const loading = (selector: string, property: string) => color(selector, property, LOADING_VARS);
const kh = (selector: string, property: string) => color(selector, property, KH_VARS);
const upper = (selector: string, property: string, vars?: ReadonlyMap<string, string>) =>
  value(selector, property, vars).toUpperCase();

const WHITE: Rgb = [255, 255, 255];
/** 管理画面に共通の焦点の枠（11-8 §2.2.6・別表A の 1。11 総論 8.3 の 19） */
const COMMON_RING = "2px solid #3f8da5";
const RING_COLOR = solid("#3F8DA5");

/** linear-gradient の 2 つの色（向きの指定は除く。位置の指定は無い形だけを読む） */
function gradientStops(text: string): readonly [Rgb, Rgb] {
  const m = /^linear-gradient\((.*)\)$/.exec(text.trim());
  if (!m?.[1]) throw new Error(`グラデーションでない: ${text}`);
  const args = splitTopLevel(m[1], ",").map((part) => part.trim());
  const colors = /deg$|^to /.test(args[0] ?? "") ? args.slice(1) : args;
  expect(colors, text).toHaveLength(2);
  return [solid(colors[0]!), solid(colors[1]!)];
}

/** グラデーションの両端と途中の色（位置を 0.1% 刻み。各成分を Math.round で 8 ビットに） */
function gradientColors([from, to]: readonly [Rgb, Rgb]): Rgb[] {
  return Array.from(
    { length: 1001 },
    (_, i) =>
      [0, 1, 2].map((k) =>
        Math.round(from[k]! + (to[k]! - from[k]!) * (i / 1000)),
      ) as unknown as Rgb,
  );
}

/** グラデーションの地のうち、front との比がいちばん低いところの比 */
const minRatioOver = (front: Rgb, stops: readonly [Rgb, Rgb]): number =>
  Math.min(...gradientColors(stops).map((c) => contrastRatio(front, c)));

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

/** 採用向けのカードの影のすそ（影の色を指定の不透明度のまま白に重ねた、いちばん濃い色。§2.17） */
function cardShadowSkirt(): Rgb {
  const shadow = value("#ai .ai-rec .card", "box-shadow");
  const m = /rgba\([^)]*\)/.exec(shadow);
  if (!m) throw new Error(`影の色が無い: ${shadow}`);
  return over(parseColor(m[0]), WHITE);
}

/** 規則の並び（ファイルの中の位置。@media・@container の外） */
const ruleIndex = (selector: string): number => {
  const index = rules.findIndex((r) => r.at === null && r.selectors.includes(selector));
  if (index < 0) throw new Error(`規則が無い: ${selector}`);
  return index;
};

describe("M7-ai-48 K-49 で変えた色の変数と規則の値（§2.17 の K-49 の表の 1・3・4・6〜16 のうち共通の部品と採用向けの分。変数と表の 1 は育成・定着の根と規則も）", () => {
  it("変数: #ai の --ai-2-strong #278379、採用向けと育成・定着の根の --muted #6A7684・--muted-2 #697888・--muted-chip #697482、生成中の根の --muted #6B7885", () => {
    expect(ROOT_VARS.get("--ai-2-strong")?.toUpperCase()).toBe("#278379");
    for (const root of ["#ai .ai-rec", "#ai .ai-ik"]) {
      const vars = variablesOf(rules, root);
      expect(vars.get("--muted")?.toUpperCase(), root).toBe("#6A7684");
      expect(vars.get("--muted-2")?.toUpperCase(), root).toBe("#697888");
      expect(vars.get("--muted-chip")?.toUpperCase(), root).toBe("#697482");
    }
    expect(variablesOf(rules, "#ai .ai-loading").get("--muted")?.toUpperCase()).toBe("#6B7885");
  });

  it("表の 1: 選んでいるタブ・生成ボタン（90deg）、採用向けと育成・定着の見出し帯（102deg）、質問と 1on1 の番号（上から下）のグラデーションは #4B6FB5 → var(--ai-2-strong)", () => {
    expect(decl(rules, "#ai .ai-tab", "background")).toBe(
      "linear-gradient(90deg, #4b6fb5, var(--ai-2-strong))",
    );
    expect(decl(rules, "#ai .ai-gen-btn", "background")).toBe(
      "linear-gradient(90deg, #4b6fb5, var(--ai-2-strong))",
    );
    for (const head of ["#ai .ai-rec .ai-head", "#ai .ai-ik .head"]) {
      expect(decl(rules, head, "background"), head).toBe(
        "linear-gradient(102deg, var(--ai-1), var(--ai-2-strong))",
      );
    }
    for (const qn of ["#ai .ai-rec .qn", "#ai .ai-ik .qn"]) {
      expect(decl(rules, qn, "background"), qn).toBe(
        "linear-gradient(var(--ai-1), var(--ai-2-strong))",
      );
    }
    expect(REC_VARS.get("--ai-1")?.toUpperCase()).toBe("#4B6FB5");
    expect(IK_VARS.get("--ai-1")?.toUpperCase()).toBe("#4B6FB5");
  });

  it("表の 3・4・6〜16 の規則の色", () => {
    expect(upper('#ai .ai-tab[aria-selected="false"]', "color")).toBe("#6B7885");
    expect(upper("#ai .ai-intro .fi-d", "color")).toBe("#6B7885");
    expect(decl(rules, "#ai .ai-loading .sub", "color")).toBe("var(--muted)");
    expect(upper("#ai .ai-fail", "color")).toBe("#B15936");
    expect(upper("#ai .ai-rec .mini.caution h4", "color")).toBe("#B15936");
    expect(decl(rules, "#ai .ai-rec .vchip .vk", "color")).toBe("var(--muted-chip)");
    expect(upper("#ai .ai-rec .vchip.good .vv", "color")).toBe("#27835E");
    expect(upper("#ai .ai-rec .vchip.warn .vv", "color")).toBe("#9B6927");
    expect(upper("#ai .ai-rec .vchip.bad .vv", "color")).toBe("#C64B44");
    expect(upper("#ai .ai-rec .mini.strength h4", "color")).toBe("#26815D");
    expect(decl(rules, "#ai .ai-rec .qintent", "color")).toBe("var(--muted)");
    expect(upper("#ai .ai-rec .qintent .e", "color")).toBe("#268177");
    expect(upper("#ai .ai-rec .ahead", "color")).toBe("#247A70");
    expect(upper("#ai .ai-rec .ra-head", "color")).toBe("#97662E");
    expect(upper("#ai .ai-rec .ra-k", "color")).toBe("#875A25");
    expect(decl(rules, "#ai .ai-rec .ai-foot", "color")).toBe("var(--muted-2)");
  });
});

describe("M7-ai-48 K-49 の表の組の比（4.5:1 以上。§2.17 の表の値。表の 1 は育成・定着の見出し帯と 1on1 の番号も、3・4・6〜16 は共通の部品と採用向け）", () => {
  it("表の 1: 白い文字と、選んでいるタブ・生成ボタン・見出し帯・質問と 1on1 の番号のグラデーションの地（両端と途中。いちばん低いのは終わりの近くの 4.54）", () => {
    const cases: ReadonlyArray<readonly [string, ReadonlyMap<string, string>]> = [
      ["#ai .ai-tab", ROOT_VARS],
      ["#ai .ai-gen-btn", ROOT_VARS],
      ["#ai .ai-rec .ai-head", REC_VARS],
      ["#ai .ai-rec .qn", REC_VARS],
      ["#ai .ai-ik .head", IK_VARS],
      ["#ai .ai-ik .qn", IK_VARS],
    ];
    for (const [selector, vars] of cases) {
      expect(color(selector, "color", vars), selector).toEqual(WHITE);
      const stops = gradientStops(value(selector, "background", vars));
      const lowest = minRatioOver(WHITE, stops);
      expect(round2(lowest), selector).toBe(4.54);
      expect(lowest, selector).toBeGreaterThanOrEqual(4.5);
      // 両端（始め 4.95・終わり 4.56）
      expect(round2(contrastRatio(WHITE, stops[0])), selector).toBe(4.95);
      expect(round2(contrastRatio(WHITE, stops[1])), selector).toBe(4.56);
    }
  });

  it("表の 3・4・6〜16（文字／地）", () => {
    const card = rec("#ai .ai-rec .card", "background");
    expect(card).toEqual(WHITE);
    const chip = rec("#ai .ai-rec .vchip", "background");
    const q = rec("#ai .ai-rec .q", "background");
    expectRatios(
      [
        [
          "3 選んでいないタブ／白",
          color('#ai .ai-tab[aria-selected="false"]', "color"),
          color('#ai .ai-tab[aria-selected="false"]', "background"),
          4.52,
        ],
        [
          "3 案内の特徴の説明／案内の白",
          color("#ai .ai-intro .fi-d", "color"),
          color("#ai .ai-intro", "background"),
          4.52,
        ],
        ["3 生成中の説明／白", loading("#ai .ai-loading .sub", "color"), WHITE, 4.52],
        ["4 失敗の枠", color("#ai .ai-fail", "color"), color("#ai .ai-fail", "background"), 4.51],
        [
          "4 注意点の箱の見出し",
          rec("#ai .ai-rec .mini.caution h4", "color"),
          rec("#ai .ai-rec .mini.caution", "background"),
          4.51,
        ],
        ["6 判定チップのラベル", rec("#ai .ai-rec .vchip .vk", "color"), chip, 4.59],
        ["7 判定チップの値 good", rec("#ai .ai-rec .vchip.good .vv", "color"), chip, 4.51],
        ["8 判定チップの値 warn", rec("#ai .ai-rec .vchip.warn .vv", "color"), chip, 4.56],
        ["9 判定チップの値 bad", rec("#ai .ai-rec .vchip.bad .vv", "color"), chip, 4.52],
        [
          "10 強みの箱の見出し",
          rec("#ai .ai-rec .mini.strength h4", "color"),
          rec("#ai .ai-rec .mini.strength", "background"),
          4.53,
        ],
        ["11 質問の intent", rec("#ai .ai-rec .qintent", "color"), q, 4.51],
        ["12 「見極め：」", rec("#ai .ai-rec .qintent .e", "color"), q, 4.56],
        [
          "13 接し方の札",
          rec("#ai .ai-rec .ahead", "color"),
          rec("#ai .ai-rec .ahead", "background"),
          4.51,
        ],
        [
          "14 辞めそうなサインの見出し",
          rec("#ai .ai-rec .ra-head", "color"),
          rec("#ai .ai-rec .retain-alert", "background"),
          4.57,
        ],
        [
          "15 「サイン」「一手」の札",
          rec("#ai .ai-rec .ra-k", "color"),
          rec("#ai .ai-rec .ra-k", "background"),
          4.61,
        ],
        ["16 末尾／カードの白", rec("#ai .ai-rec .ai-foot", "color"), card, 4.52],
      ],
      4.5,
    );
  });
});

describe("M7-ai-48 育成・定着の 8 項目と表示の K-49 の組（§2.17 の K-49 の表の 2・4〜8・10・11・13・15〜21 の育成・定着の分。4.5:1 以上）", () => {
  it("規則の色: 未選択の表示 #657486（opacity 1 も）、チップのラベル var(--muted-chip)・値 good #27835E・warn #9B6927、箱の見出し #26815D・#B15936、1on1 の intent var(--muted)、接し方の札 #247A70、一手の札 #875A25、末尾 var(--muted-2)、原因の札 #AE483C・#93642C・#53708E、ステップの札 #277651・#297C55", () => {
    expect(upper("#ai .ai-ctx select.is-placeholder", "color")).toBe("#657486");
    expect(decl(rules, "#ai .ai-ctx select.is-placeholder", "opacity")).toBe("1");
    expect(decl(rules, "#ai .ai-ik .chip .k", "color")).toBe("var(--muted-chip)");
    expect(upper("#ai .ai-ik .good .v", "color")).toBe("#27835E");
    expect(upper("#ai .ai-ik .warn .v", "color")).toBe("#9B6927");
    expect(upper("#ai .ai-ik .mini.a h4", "color")).toBe("#26815D");
    expect(upper("#ai .ai-ik .mini.b h4", "color")).toBe("#B15936");
    expect(decl(rules, "#ai .ai-ik .qi", "color")).toBe("var(--muted)");
    expect(upper("#ai .ai-ik .fh", "color")).toBe("#247A70");
    expect(upper("#ai .ai-ik .gk", "color")).toBe("#875A25");
    expect(decl(rules, "#ai .ai-ik .foot", "color")).toBe("var(--muted-2)");
    expect(upper("#ai .ai-ik .hk.hi", "color")).toBe("#AE483C");
    expect(upper("#ai .ai-ik .hk.mi", "color")).toBe("#93642C");
    expect(upper("#ai .ai-ik .hk.lo", "color")).toBe("#53708E");
    expect(upper("#ai .ai-ik .sn", "color")).toBe("#277651");
    expect(upper("#ai .ai-ik .tgt", "color")).toBe("#297C55");
  });

  it("表の 2: 見出し帯の札の地 rgba(126,126,126,.2) を帯（102deg #4B6FB5 → #278379）の両端と途中に重ねた色の上の白い文字（始め #5572AA 4.80・終わり #38827A 4.52、いちばん低いところ 4.51）", () => {
    const tag = parseColor(value("#ai .ai-ik .head .tag", "background", IK_VARS));
    expect([tag.rgb, tag.alpha]).toEqual([[126, 126, 126], 0.2]);
    // 札の文字は帯の白を受け継ぐ（札に文字の色の指定は無い）
    expect(findDecl(rules, "#ai .ai-ik .head .tag", "color")).toBeUndefined();
    expect(ik("#ai .ai-ik .head", "color")).toEqual(WHITE);
    const band = gradientColors(gradientStops(value("#ai .ai-ik .head", "background", IK_VARS)));
    const onBand = band.map((c) => over(tag, c));
    expect(hexOf(onBand[0]!)).toBe("#5572AA");
    expect(hexOf(onBand[onBand.length - 1]!)).toBe("#38827A");
    expect(round2(contrastRatio(WHITE, onBand[0]!))).toBe(4.8);
    expect(round2(contrastRatio(WHITE, onBand[onBand.length - 1]!))).toBe(4.52);
    const lowest = Math.min(...onBand.map((c) => contrastRatio(WHITE, c)));
    expect(round2(lowest)).toBe(4.51);
    expect(lowest).toBeGreaterThanOrEqual(4.5);
  });

  it("表の 4〜8・10・11・13・15〜21（文字／地）", () => {
    const chip = ik("#ai .ai-ik .chip", "background");
    const card = ik("#ai .ai-ik .card", "background");
    expect(card).toEqual(WHITE);
    expectRatios(
      [
        [
          "4 「△ 欠けている」",
          ik("#ai .ai-ik .mini.b h4", "color"),
          ik("#ai .ai-ik .mini.b", "background"),
          4.51,
        ],
        [
          "5 未選択の表示／選択欄の地",
          color("#ai .ai-ctx select.is-placeholder", "color"),
          color("#ai .ai-ctx select", "background"),
          4.53,
        ],
        ["6 判定チップのラベル", ik("#ai .ai-ik .chip .k", "color"), chip, 4.59],
        ["7 判定チップの値 good", ik("#ai .ai-ik .good .v", "color"), chip, 4.51],
        ["8 判定チップの値 warn", ik("#ai .ai-ik .warn .v", "color"), chip, 4.56],
        [
          "10 「◎ 足りている」",
          ik("#ai .ai-ik .mini.a h4", "color"),
          ik("#ai .ai-ik .mini.a", "background"),
          4.53,
        ],
        [
          "11 1on1 の intent",
          ik("#ai .ai-ik .qi", "color"),
          ik("#ai .ai-ik .q", "background"),
          4.51,
        ],
        [
          "13 日常の接し方の札",
          ik("#ai .ai-ik .fh", "color"),
          ik("#ai .ai-ik .fh", "background"),
          4.51,
        ],
        ["15 一手の札", ik("#ai .ai-ik .gk", "color"), ik("#ai .ai-ik .gk", "background"), 4.61],
        ["16 末尾／カードの白", ik("#ai .ai-ik .foot", "color"), card, 4.52],
        [
          "17 原因の札「可能性 高」",
          ik("#ai .ai-ik .hk.hi", "color"),
          ik("#ai .ai-ik .hk.hi", "background"),
          4.52,
        ],
        [
          "18 原因の札「可能性 中」",
          ik("#ai .ai-ik .hk.mi", "color"),
          ik("#ai .ai-ik .hk.mi", "background"),
          4.58,
        ],
        [
          "19 原因の札（それ以外）",
          ik("#ai .ai-ik .hk.lo", "color"),
          ik("#ai .ai-ik .hk.lo", "background"),
          4.55,
        ],
        [
          "20 ステップの札 badge",
          ik("#ai .ai-ik .sn", "color"),
          ik("#ai .ai-ik .sn", "background"),
          4.61,
        ],
        [
          "21 ステップの札 target",
          ik("#ai .ai-ik .tgt", "color"),
          ik("#ai .ai-ik .tgt", "background"),
          4.55,
        ],
      ],
      4.5,
    );
  });

  it("届いていて変えない組: 判定チップの値 mid #4B6FB5（4.78）、青の枠 note #3E6E93 と #F0F5FA（4.96）、8 項目のラベル #6B7785 と箱の白（4.56）", () => {
    expect(decl(rules, "#ai .ai-ik .mid .v", "color")).toBe("var(--ai-1)");
    expect(upper("#ai .ai-ik .chk", "color")).toBe("#3E6E93");
    expect(upper("#ai .ai-ctx-label", "color")).toBe("#6B7785");
    expectRatios(
      [
        [
          "判定チップの値 mid",
          ik("#ai .ai-ik .mid .v", "color"),
          ik("#ai .ai-ik .chip", "background"),
          4.78,
        ],
        ["青の枠 note", ik("#ai .ai-ik .chk", "color"), ik("#ai .ai-ik .chk", "background"), 4.96],
        [
          "8 項目のラベル／箱の白",
          color("#ai .ai-ctx-label", "color"),
          color("#ai .ai-ctx", "background"),
          4.56,
        ],
      ],
      4.5,
    );
  });

  it("C.1 の 8 項目と C.5 のほかの文字と地の組（見出し・選んだ値・節の見出し・理由・原因・一手・箱の項目・ステップ・引用・前提・接し方・1on1）", () => {
    const card = ik("#ai .ai-ik .card", "background");
    const scene = ik("#ai .ai-ik .scene", "background");
    const pairs: ReadonlyArray<readonly [string, Rgb, Rgb]> = [
      ["8 項目の見出し", color("#ai .ai-ctx-h", "color"), color("#ai .ai-ctx", "background")],
      ["選んだ値", color("#ai .ai-ctx select", "color"), color("#ai .ai-ctx select", "background")],
      ["育成・定着の文字", ik("#ai .ai-ik", "color"), card],
      ["節の見出し", ik("#ai .ai-ik .lab", "color"), card],
      ["理由の枠", ik("#ai .ai-ik .why", "color"), ik("#ai .ai-ik .why", "background")],
      ["理由の枠の太字", ik("#ai .ai-ik .why b", "color"), ik("#ai .ai-ik .why", "background")],
      ["原因の見出し", ik("#ai .ai-ik .hyp-h", "color"), ik("#ai .ai-ik .hyp", "background")],
      ["原因の本文", ik("#ai .ai-ik .hv", "color"), ik("#ai .ai-ik .hyp", "background")],
      ["一手の本文", ik("#ai .ai-ik .gv", "color"), ik("#ai .ai-ik .gap", "background")],
      [
        "足りている項目",
        ik("#ai .ai-ik .ilist li", "color"),
        ik("#ai .ai-ik .mini.a", "background"),
      ],
      [
        "欠けている項目",
        ik("#ai .ai-ik .ilist li", "color"),
        ik("#ai .ai-ik .mini.b", "background"),
      ],
      ["ステップの見出し", ik("#ai .ai-ik .fill-h", "color"), card],
      ["ステップの 1 行目", ik("#ai .ai-ik .scene-t", "color"), scene],
      ["ステップの本文", ik("#ai .ai-ik .scene-b", "color"), scene],
      ["緑の引用", ik("#ai .ai-ik .say", "color"), ik("#ai .ai-ik .say", "background")],
      ["青の枠の太字", ik("#ai .ai-ik .chk b", "color"), ik("#ai .ai-ik .chk", "background")],
      ["前提の確認", ik("#ai .ai-ik .cond", "color"), ik("#ai .ai-ik .cond", "background")],
      ["前提の確認の太字", ik("#ai .ai-ik .cond b", "color"), ik("#ai .ai-ik .cond", "background")],
      ["接し方の本文", ik("#ai .ai-ik .ft", "color"), card],
      ["1on1 の質問", ik("#ai .ai-ik .qt", "color"), ik("#ai .ai-ik .q", "background")],
    ];
    for (const [label, front, back] of pairs) {
      expect(contrastRatio(front, back), label).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("M7-ai-48 届いていて変えない組（§2.17。マウス・押下を含む。4.5:1 以上）", () => {
  it("選んでいないタブのマウスのとき（文字 #4B6FB5・地 #F5F8FB）、生成ボタンのマウスのとき・押している間（白い文字と #347E78・#2C6E69）", () => {
    const hover = '#ai .ai-tab[aria-selected="false"]:hover';
    expect(upper(hover, "color")).toBe("#4B6FB5");
    expect(upper(hover, "background")).toBe("#F5F8FB");
    expect(upper("#ai .ai-gen-btn:hover", "background")).toBe("#347E78");
    expect(upper("#ai .ai-gen-btn:active", "background")).toBe("#2C6E69");
    expectRatios(
      [
        ["選んでいないタブのマウスのとき", color(hover, "color"), color(hover, "background"), 4.65],
        ["生成ボタンのマウスのとき", WHITE, color("#ai .ai-gen-btn:hover", "background"), 4.77],
        ["生成ボタンを押している間", WHITE, color("#ai .ai-gen-btn:active", "background"), 5.93],
      ],
      4.5,
    );
  });

  it("「この AI 解説は準備中です。」と案内の副題 #6B7785 と白（4.56）、判定チップの値 mid #4B6FB5 と #FAFBFD（4.78）", () => {
    expect(upper("#ai .ai-note", "color")).toBe("#6B7785");
    expect(upper("#ai .ai-intro .ih-s", "color")).toBe("#6B7785");
    expect(decl(rules, "#ai .ai-rec .vchip.mid .vv", "color")).toBe("var(--ai-1)");
    expectRatios(
      [
        ["準備中の注記／白", color("#ai .ai-note", "color"), WHITE, 4.56],
        ["案内の副題／案内の白", color("#ai .ai-intro .ih-s", "color"), WHITE, 4.56],
        [
          "判定チップの値 mid",
          rec("#ai .ai-rec .vchip.mid .vv", "color"),
          rec("#ai .ai-rec .vchip", "background"),
          4.78,
        ],
      ],
      4.5,
    );
  });

  it("C.2〜C.4 のほかの文字と地の組（案内・枠・警告・注意書き・要約・箇条書き・質問・接し方・サインの本文・生成中の見出し・節の見出し）", () => {
    const intro = color("#ai .ai-intro", "background");
    const card = rec("#ai .ai-rec .card", "background");
    const pairs: ReadonlyArray<readonly [string, Rgb, Rgb]> = [
      ["案内の文字", color("#ai .ai-intro", "color"), intro],
      ["案内の見出し", color("#ai .ai-intro .ih-t", "color"), intro],
      ["特徴の太字", color("#ai .ai-intro .fi-t", "color"), intro],
      [
        "枠の文字",
        color("#ai .ai-intro .need", "color"),
        color("#ai .ai-intro .need", "background"),
      ],
      [
        "枠の太字",
        color("#ai .ai-intro .need b", "color"),
        color("#ai .ai-intro .need", "background"),
      ],
      [
        "警告の文字",
        color("#ai .ai-intro .warn", "color"),
        color("#ai .ai-intro .warn", "background"),
      ],
      [
        "警告の太字",
        color("#ai .ai-intro .warn b", "color"),
        color("#ai .ai-intro .warn", "background"),
      ],
      [
        "注意書き",
        rec("#ai .ai-rec .ai-caution", "color"),
        rec("#ai .ai-rec .ai-caution", "background"),
      ],
      ["採用向けの文字", rec("#ai .ai-rec", "color"), card],
      ["節の見出し", rec("#ai .ai-rec .ai-label", "color"), card],
      ["要約の本文", rec("#ai .ai-rec .ai-p", "color"), card],
      [
        "強みの箇条書き",
        rec("#ai .ai-rec .ilist li", "color"),
        rec("#ai .ai-rec .mini.strength", "background"),
      ],
      [
        "注意点の箇条書き",
        rec("#ai .ai-rec .ilist li", "color"),
        rec("#ai .ai-rec .mini.caution", "background"),
      ],
      ["質問", rec("#ai .ai-rec .qtext", "color"), rec("#ai .ai-rec .q", "background")],
      ["接し方の本文", rec("#ai .ai-rec .atext", "color"), card],
      [
        "サイン・一手の本文",
        rec("#ai .ai-rec .ra-v", "color"),
        rec("#ai .ai-rec .retain-alert", "background"),
      ],
      ["生成中の見出し", loading("#ai .ai-loading .ttl", "color"), WHITE],
    ];
    for (const [label, front, back] of pairs) {
      expect(contrastRatio(front, back), label).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("M7-ai-48 参照元の色のまま使う用途（飾り・文字に添えた印・押せない状態。§2.17）", () => {
  it("案内の「✦」の四角 102deg #4B6FB5 → #2E9B8F と特徴のアイコン（#4B6FB5・稲妻 #E8A93A・芽 #2E9B6F）、警告の「！」の丸 #E8A93A", () => {
    expect(decl(rules, "#ai .ai-intro .ih-sp", "background")).toBe(
      "linear-gradient(102deg, #4b6fb5, #2e9b8f)",
    );
    expect(upper("#ai .ai-intro .fi .ai-ico", "color")).toBe("#4B6FB5");
    expect(upper("#ai .ai-intro .fi .ai-ico--zap", "color")).toBe("#E8A93A");
    expect(upper("#ai .ai-intro .fi .ai-ico--sprout", "color")).toBe("#2E9B6F");
    expect(upper("#ai .ai-intro .warn-i", "background")).toBe("#E8A93A");
  });

  it("採用向けの --ai-2 #2E9B8F と節の見出しの棒（上 var(--ai-1) → 下 var(--ai-2)）、判定チップの点 #2E9B6F・#CC8A33・var(--ai-1)・#C9544E", () => {
    expect(variablesOf(rules, "#ai .ai-rec").get("--ai-2")?.toUpperCase()).toBe("#2E9B8F");
    expect(decl(rules, "#ai .ai-rec .ai-label .bar", "background")).toBe(
      "linear-gradient(var(--ai-1), var(--ai-2))",
    );
    expect(upper("#ai .ai-rec .good .vdot", "background")).toBe("#2E9B6F");
    expect(upper("#ai .ai-rec .warn .vdot", "background")).toBe("#CC8A33");
    expect(decl(rules, "#ai .ai-rec .mid .vdot", "background")).toBe("var(--ai-1)");
    expect(upper("#ai .ai-rec .bad .vdot", "background")).toBe("#C9544E");
  });

  it("生成中の --ai-2 #2E9B8F と弧・点、「✦」の var(--ai-1) #4B6FB5、下地の円 #E4ECEA", () => {
    const vars = variablesOf(rules, "#ai .ai-loading");
    expect(vars.get("--ai-2")?.toUpperCase()).toBe("#2E9B8F");
    expect(vars.get("--ai-1")?.toUpperCase()).toBe("#4B6FB5");
    expect(decl(rules, "#ai .ai-loading .arc", "stroke")).toBe("var(--ai-2)");
    expect(decl(rules, "#ai .ai-loading .dots span", "background")).toBe("var(--ai-2)");
    expect(decl(rules, "#ai .ai-loading .spark", "color")).toBe("var(--ai-1)");
    expect(upper("#ai .ai-loading .track", "stroke")).toBe("#E4ECEA");
  });

  it("押せない生成ボタンの地 #C5CFD9（押せない状態の表示は対象外）", () => {
    expect(upper("#ai .ai-gen-btn:disabled", "background")).toBe("#C5CFD9");
  });

  it("育成・定着の --ai-2 #2E9B8F と節の見出しの棒、判定チップの点 #2E9B6F・#CC8A33・var(--ai-1)、箇条書きの丸 #7FB95E・#E0A04A、引用と青の枠の左の線 #7FB95E・#7FA8CC", () => {
    expect(variablesOf(rules, "#ai .ai-ik").get("--ai-2")?.toUpperCase()).toBe("#2E9B8F");
    expect(decl(rules, "#ai .ai-ik .lab .bar", "background")).toBe(
      "linear-gradient(var(--ai-1), var(--ai-2))",
    );
    expect(upper("#ai .ai-ik .good .dot", "background")).toBe("#2E9B6F");
    expect(upper("#ai .ai-ik .warn .dot", "background")).toBe("#CC8A33");
    expect(decl(rules, "#ai .ai-ik .mid .dot", "background")).toBe("var(--ai-1)");
    expect(upper("#ai .ai-ik .mini.a .ilist li::before", "background")).toBe("#7FB95E");
    expect(upper("#ai .ai-ik .mini.b .ilist li::before", "background")).toBe("#E0A04A");
    expect(decl(rules, "#ai .ai-ik .say", "border-left")).toBe("3px solid #7fb95e");
    expect(decl(rules, "#ai .ai-ik .chk", "border-left")).toBe("3px solid #7fa8cc");
  });

  it("8 項目の入力欄の箱の枠 #DDE4EC と見出しの左の線 #4B6FB5（飾り）", () => {
    expect(decl(rules, "#ai .ai-ctx", "border")).toBe("1px solid #dde4ec");
    expect(decl(rules, "#ai .ai-ctx-h", "border-left")).toBe("5px solid #4b6fb5");
  });
});

describe("M7-ai-49 焦点の枠と選んでいるタブの地（K-50。§2.17。共通の部品の分）", () => {
  it("タブ・生成ボタン・8 項目の選択欄の :focus-visible は管理画面に共通の焦点の枠と同じ値（2px solid #3F8DA5・outline-offset 2px）", () => {
    const admin = parseCssRules(readCss("app/(admin)/admin.css"));
    const common = ":where(.admin-root, .adm-focus-scope) :focus-visible";
    expect(decl(admin, common, "outline")).toBe(COMMON_RING);
    expect(decl(admin, common, "outline-offset")).toBe("2px");
    for (const selector of [
      "#ai .ai-tab:focus-visible",
      "#ai .ai-gen-btn:focus-visible",
      "#ai .ai-ctx select:focus-visible",
    ]) {
      expect(decl(rules, selector, "outline"), selector).toBe(COMMON_RING);
      expect(decl(rules, selector, "outline-offset"), selector).toBe("2px");
    }
  });

  it("共通の枠 #3F8DA5 と白（3.77）・カードの影のすそ（rgba(43,90,120,.10) を白に重ねた #EAEFF2。3.26）が 3:1 以上", () => {
    const skirt = cardShadowSkirt();
    expect(skirt).toEqual(solid("#EAEFF2"));
    expectRatios(
      [
        ["共通の枠／白", RING_COLOR, WHITE, 3.77],
        ["共通の枠／カードの影のすそ", RING_COLOR, skirt, 3.26],
      ],
      3,
    );
  });

  it("選んでいるタブの地（両端と途中）が、まわりの白と 3:1 以上（いちばん低いところ 4.54）、カードの影のすそ #EAEFF2 と 3:1 以上（3.92）", () => {
    const stops = gradientStops(value("#ai .ai-tab", "background"));
    const colors = gradientColors(stops);
    const lowest = (back: Rgb) => Math.min(...colors.map((c) => contrastRatio(c, back)));
    expect(round2(lowest(WHITE))).toBe(4.54);
    expect(lowest(WHITE)).toBeGreaterThanOrEqual(3);
    const skirt = cardShadowSkirt();
    expect(round2(lowest(skirt))).toBe(3.92);
    expect(lowest(skirt)).toBeGreaterThanOrEqual(3);
  });
});

describe("M7-ai-49 8 項目の選択欄（K-50。§2.17 の K-50 の表の 1・2 と、届いていて変えない部品。3:1 以上）", () => {
  const box = () => color("#ai .ai-ctx", "background");
  const field = () => color("#ai .ai-ctx select", "background");
  /** 不正のときの影の色（ずれ 0・ぼかし 6px の影の色を、指定の不透明度のまま箱の白に重ねた、いちばん濃い色） */
  const invalidShadow = (): Rgb => {
    const shadow = value('#ai .ai-ctx select[aria-invalid="true"]', "box-shadow");
    const m = /^0 0 6px (#[0-9a-f]{6})$/.exec(shadow);
    if (!m?.[1]) throw new Error(`影の形が違う: ${shadow}`);
    return over(parseColor(m[1]), box());
  };

  it("表の 1: 選択欄の枠 #7893B3 が、中の選択欄の地 #F7F9FC（3.01）と外の入力欄の箱の白（3.17）の両方と 3:1 以上", () => {
    const border = decl(rules, "#ai .ai-ctx select", "border");
    expect(border).toBe("1px solid #7893b3");
    expect(box()).toEqual(WHITE);
    expect(hexOf(field())).toBe("#F7F9FC");
    const frame = solid(border.split(" ").at(-1) ?? "");
    expectRatios(
      [
        ["枠／中の選択欄の地", frame, field(), 3.01],
        ["枠／外の箱の白", frame, box(), 3.17],
      ],
      3,
    );
  });

  it("表の 2: 不正のときの焦点の枠 #1A3943 が、影の色 #FF0000（箱の白に重ねた色。3.07）と影の外の白（12.28）と 3:1 以上（共通の枠 #3F8DA5 は影と 1.06 で届かない）", () => {
    const invalidFocus = '#ai .ai-ctx select[aria-invalid="true"]:focus-visible';
    expect(upper(invalidFocus, "outline-color")).toBe("#1A3943");
    const shadow = invalidShadow();
    expect(hexOf(shadow)).toBe("#FF0000");
    expectRatios(
      [
        ["不正の焦点の枠／影", color(invalidFocus, "outline-color"), shadow, 3.07],
        ["不正の焦点の枠／影の外の白", color(invalidFocus, "outline-color"), box(), 12.28],
      ],
      3,
    );
    expect(round2(contrastRatio(RING_COLOR, shadow))).toBe(1.06);
    expect(contrastRatio(RING_COLOR, shadow)).toBeLessThan(3);
  });

  it("届いていて変えない部品: 共通の枠 #3F8DA5 と箱の白（3.77）、フォーカスの枠 #4B6FB5（中 4.70・外 4.95）、不正の枠 #FF0000（中 3.79・外 4.00）、山形 #6B7785 と選択欄の地（4.33）", () => {
    expect(upper("#ai .ai-ctx select:focus", "border-color")).toBe("#4B6FB5");
    expect(upper('#ai .ai-ctx select[aria-invalid="true"]', "border-color")).toBe("#FF0000");
    expect(upper("#ai .ai-ctx .ai-chev", "color")).toBe("#6B7785");
    const focusFrame = color("#ai .ai-ctx select:focus", "border-color");
    const invalidFrame = color('#ai .ai-ctx select[aria-invalid="true"]', "border-color");
    expectRatios(
      [
        ["共通の枠／箱の白", RING_COLOR, box(), 3.77],
        ["フォーカスの枠／中の地", focusFrame, field(), 4.7],
        ["フォーカスの枠／外の白", focusFrame, box(), 4.95],
        ["不正の枠／中の地", invalidFrame, field(), 3.79],
        ["不正の枠／外の白", invalidFrame, box(), 4],
        ["山形／選択欄の地", color("#ai .ai-ctx .ai-chev", "color"), field(), 4.33],
      ],
      3,
    );
  });

  it("選べない状態（:disabled）の枠は参照元の #DDE4EC（押せない状態の表示は K-50 の対象外）。不透明度 1", () => {
    expect(upper("#ai .ai-ctx select:disabled", "border-color")).toBe("#DDE4EC");
    expect(decl(rules, "#ai .ai-ctx select:disabled", "opacity")).toBe("1");
  });

  it("指定の並び: :focus（枠 #4B6FB5・outline none）の後に :focus-visible、[aria-invalid] の後に :disabled（どちらも詳細度が同じで、後に書いた方が勝つ）。不正の :focus-visible は線の色だけを #1A3943 にする", () => {
    const focus = "#ai .ai-ctx select:focus";
    const focusVisible = "#ai .ai-ctx select:focus-visible";
    const invalid = '#ai .ai-ctx select[aria-invalid="true"]';
    const invalidFocus = '#ai .ai-ctx select[aria-invalid="true"]:focus-visible';
    const disabled = "#ai .ai-ctx select:disabled";
    expect(decl(rules, focus, "outline")).toBe("none");
    expect(compareSpecificity(specificity(focus), specificity(focusVisible))).toBe(0);
    expect(ruleIndex(focusVisible)).toBeGreaterThan(ruleIndex(focus));
    expect(compareSpecificity(specificity(invalid), specificity(disabled))).toBe(0);
    expect(ruleIndex(disabled)).toBeGreaterThan(ruleIndex(invalid));
    // 不正の焦点の枠は、共通の枠（線の幅・形・離し方）のうち色だけを変える
    expect([...rules[ruleIndex(invalidFocus)]!.declarations.keys()]).toEqual(["outline-color"]);
    expect(
      compareSpecificity(specificity(invalidFocus), specificity(focusVisible)),
    ).toBeGreaterThan(0);
  });
});

// ---- 経年比較の土台・作成中・表示制限・レポート（C.6。PR-7.11a の分）

describe("M7-ai-48 経年比較の土台の変数と K-49 で変えた規則の値（C.6。§2.17 の K-49 の表の 22〜29、§3.10）", () => {
  it("#ai .kh の変数は参照元の 14 個のまま（--muted・--muted2 は #6B7785）。11-7 の別表A が同じ根に足す --muted-on-pale・--muted-on-k・--line-ctl を、このファイルは定義も使用もしない", () => {
    const vars = variablesOf(rules, "#ai .kh");
    expect(Object.fromEntries([...vars].map(([name, v]) => [name, v.toUpperCase()]))).toEqual({
      "--page": "#2E7C9E",
      "--ink": "#2C3540",
      "--muted": "#6B7785",
      "--muted2": "#6B7785",
      "--line": "#DDE4EC",
      "--k1": "#6C5CC4",
      "--k2": "#3569A8",
      "--k-bg": "#F2F0FB",
      "--k-line": "#D6D0F0",
      "--k-ink": "#463A8F",
      "--good": "#15805E",
      "--good-bg": "#E6F5EF",
      "--bad": "#C8503C",
      "--bad-bg": "#FBECE8",
    });
    const declarations = rules.flatMap((rule) => [...rule.declarations]);
    for (const name of ["--muted-on-pale", "--muted-on-k", "--line-ctl"]) {
      expect(
        declarations.filter(([property, v]) => property === name || v.includes(name)),
        name,
      ).toEqual([]);
    }
  });

  it("規則の色（表の 22〜29）: 良い色のカードの見出し・小さい文字・最下段 #646F7D、悪い色のカード #636E7B、紫系のカードの見出し #646F7D（規則に直接書く）、太字の差の正は白のカード #C74E3A・良い色 #BB4835・悪い色 #B94734、負は良い色 #147C5B・悪い色 #147959（白のカードは #15805E のまま）。白のカードの見出し・小さい文字・最下段は参照元の var(--muted)・var(--muted2) のまま", () => {
    for (const part of [".c-k", ".c-from", ".c-sub"]) {
      expect(upper(`#ai .kh .chip.good ${part}`, "color"), part).toBe("#646F7D");
      expect(upper(`#ai .kh .chip.bad ${part}`, "color"), part).toBe("#636E7B");
    }
    expect(upper("#ai .kh .chip.k .c-k", "color")).toBe("#646F7D");
    expect(upper("#ai .kh .chip .c-mean b.up", "color")).toBe("#C74E3A");
    expect(upper("#ai .kh .chip.good .c-mean b.up", "color")).toBe("#BB4835");
    expect(upper("#ai .kh .chip.bad .c-mean b.up", "color")).toBe("#B94734");
    expect(upper("#ai .kh .chip .c-mean b.dn", "color")).toBe("#15805E");
    expect(upper("#ai .kh .chip.good .c-mean b.dn", "color")).toBe("#147C5B");
    expect(upper("#ai .kh .chip.bad .c-mean b.dn", "color")).toBe("#147959");
    expect(decl(rules, "#ai .kh .chip .c-k", "color")).toBe("var(--muted)");
    expect(decl(rules, "#ai .kh .chip .c-from", "color")).toBe("var(--muted2)");
    expect(decl(rules, "#ai .kh .chip .c-sub", "color")).toBe("var(--muted)");
  });
});

describe("M7-ai-48 経年比較の K-49 の表の組の比（22〜29。4.5:1 以上。§2.17 の表の値）", () => {
  it("表の 22〜24（カードの地の上の見出し・小さい文字・最下段）と 25〜29（太字の差。25 は白のカードの上の分）", () => {
    const white = kh("#ai .kh .chip", "background");
    expect(white).toEqual(WHITE);
    expect(kh("#ai .kh .chip.n", "background")).toEqual(WHITE);
    const good = kh("#ai .kh .chip.good", "background");
    const bad = kh("#ai .kh .chip.bad", "background");
    const k = kh("#ai .kh .chip.k", "background");
    expect([good, bad, k].map(hexOf)).toEqual(["#E6F5EF", "#FBECE8", "#F2F0FB"]);
    const pairs: Array<readonly [string, Rgb, Rgb, number]> = [];
    for (const part of [".c-k", ".c-from", ".c-sub"]) {
      pairs.push([
        `22 良い色のカードの ${part}`,
        kh(`#ai .kh .chip.good ${part}`, "color"),
        good,
        4.54,
      ]);
      pairs.push([
        `23 悪い色のカードの ${part}`,
        kh(`#ai .kh .chip.bad ${part}`, "color"),
        bad,
        4.51,
      ]);
    }
    pairs.push(
      ["24 これからの重点の見出し", kh("#ai .kh .chip.k .c-k", "color"), k, 4.53],
      ["25 太字の差（正）／白のカード", kh("#ai .kh .chip .c-mean b.up", "color"), white, 4.59],
      ["26 太字の差（正）／良い色", kh("#ai .kh .chip.good .c-mean b.up", "color"), good, 4.56],
      ["27 太字の差（正）／悪い色", kh("#ai .kh .chip.bad .c-mean b.up", "color"), bad, 4.55],
      ["28 太字の差（負）／良い色", kh("#ai .kh .chip.good .c-mean b.dn", "color"), good, 4.59],
      ["29 太字の差（負）／悪い色", kh("#ai .kh .chip.bad .c-mean b.dn", "color"), bad, 4.67],
    );
    expectRatios(pairs, 4.5);
  });
});

describe("M7-ai-48 差の色 diffColor（§2.6.2 の 21）と、差の書き方の丸札の白い文字と地（§2.17 の K-49 の表の 25 の丸札の分。4.5:1 以上）", () => {
  it("既定（mark。スコア比較の棒と丸）は §2.6.2 の 21 の参照元の色: 変化なし #6B7785、リスクは差が正 #C8503C・それ以外 #15805E、ほかは差が正 #2E7C9E・それ以外 #9A5A1C", () => {
    expect(diffColor(4, false, true)).toBe("#6B7785");
    expect(diffColor(10, true, true)).toBe("#6B7785");
    expect(diffColor(10, true, false)).toBe("#C8503C");
    expect(diffColor(-10, true, false)).toBe("#15805E");
    expect(diffColor(0, true, false)).toBe("#15805E"); // 「それ以外」は 0 を含む
    expect(diffColor(3, false, false)).toBe("#2E7C9E");
    expect(diffColor(-3, false, false)).toBe("#9A5A1C");
    expect(diffColor(0, false, false)).toBe("#9A5A1C");
    expect(diffColor(10, true, false, "mark")).toBe("#C8503C");
  });

  it("pill（差の書き方の丸札の地）は、リスクの差が正のときだけ #C74E3A（参照元 #C8503C。K-49 の表の 25）で、ほかは mark と同じ色", () => {
    expect(diffColor(10, true, false, "pill")).toBe("#C74E3A");
    expect(diffColor(0.1, true, false, "pill")).toBe("#C74E3A");
    for (const [d, isRisk, flat] of [
      [10, true, true],
      [-10, true, false],
      [0, true, false],
      [3, false, false],
      [-3, false, false],
      [0, false, false],
      [3, false, true],
    ] as const) {
      expect(diffColor(d, isRisk, flat, "pill"), `${d} ${isRisk} ${flat}`).toBe(
        diffColor(d, isRisk, flat),
      );
    }
  });

  it("丸札（良い変化・注意したい変化の .nl-r b、スコア比較の .row .dl .dp）は白い文字で、地は CSS に無く pill の色: 白と #6B7785 4.56・#C74E3A 4.59（表の 25）・#15805E 4.91・#2E7C9E 4.67・#9A5A1C 5.45（参照元の #C8503C は 4.498 で届かない）", () => {
    for (const selector of ["#ai .kh .nl-r b", "#ai .kh .row .dl .dp"]) {
      expect(kh(selector, "color"), selector).toEqual(WHITE);
      // 地は部品が diffColor の色で描く（CSS の規則には、@media の中を含めて地の指定が無い）
      const backgrounds = rules
        .filter((rule) => rule.selectors.includes(selector))
        .flatMap((rule) => [...rule.declarations.keys()])
        .filter((property) => property.startsWith("background"));
      expect(backgrounds, selector).toEqual([]);
    }
    const pill = (d: number, isRisk: boolean, flat: boolean): Rgb =>
      solid(diffColor(d, isRisk, flat, "pill"));
    expectRatios(
      [
        ["変化なし", WHITE, pill(1, false, true), 4.56],
        ["リスクの差が正", WHITE, pill(10, true, false), 4.59],
        ["リスクの差が負", WHITE, pill(-10, true, false), 4.91],
        ["ほかの差が正", WHITE, pill(3, false, false), 4.67],
        ["ほかの差が負", WHITE, pill(-3, false, false), 5.45],
      ],
      4.5,
    );
    // 丸札に mark の色（参照元）を使うと、リスクの差が正の地は白い文字と 4.498:1 で届かない
    expect(contrastRatio(WHITE, solid(diffColor(10, true, false)))).toBeLessThan(4.5);
  });
});

describe("M7-ai-48 経年比較の届いていて変えない組（C.6。§2.17。4.5:1 以上）", () => {
  it("#6B7785（var(--muted)・var(--muted2)）と白（4.56）: 注意書き・表示制限と作成中の本文・白のカードの見出しと小さい文字と最下段・節の説明・件数・凡例・目盛りの数字・末尾など（地の指定の無い部分は結果詳細の枠 #rd の白の上）", () => {
    const card = kh("#ai .kh .card", "background");
    const chip = kh("#ai .kh .chip", "background");
    const np = kh("#ai .kh .np-c", "background");
    const today = kh("#ai .kh .today", "background");
    expect([card, chip, np, today]).toEqual([WHITE, WHITE, WHITE, WHITE]);
    const cases: ReadonlyArray<readonly [string, string, Rgb]> = [
      ["注意書き", "#ai .kh .disc", WHITE],
      ["表示制限の本文", "#ai .kh .moved p", card],
      ["作成中の本文", "#ai .kh .gen p", card],
      ["白のカードの見出し", "#ai .kh .chip .c-k", chip],
      ["白のカードの小さい文字", "#ai .kh .chip .c-from", chip],
      ["白のカードの最下段", "#ai .kh .chip .c-sub", chip],
      ["節の説明", "#ai .kh .sec-d", WHITE],
      ["良い変化・注意したい変化の件数", "#ai .kh .np-n", np],
      ["良い変化・注意したい変化の説明", "#ai .kh .np-d", np],
      ["良い変化・注意したい変化の値", "#ai .kh .nl-v", np],
      ["当てはまる変化はありません", "#ai .kh .nl-0", np],
      ["最優先の一手の「場面」「理由」", "#ai .kh .today .t-s b", today],
      ["根拠", "#ai .kh .read .ev", WHITE],
      ["そのほかの接し方の理由", "#ai .kh .lev .why", card],
      ["面談の小見出し", "#ai .kh .q-l", WHITE],
      ["凡例", "#ai .kh .legend", WHITE],
      ["まとまりの見出し", "#ai .kh .grp-t", WHITE],
      ["目盛りの説明", "#ai .kh .grp-t small", WHITE],
      ["変化のあった項目はありません", "#ai .kh .grp .none", WHITE],
      ["変化なしの行の項目名", "#ai .kh .row.flat .nm", WHITE],
      ["スコア比較の数値", "#ai .kh .row .dl", WHITE],
      ["目盛りの数字", "#ai .kh .axis .ax i", WHITE],
      ["末尾", "#ai .kh .foot", WHITE],
    ];
    expectRatios(
      cases.map(([label, selector, back]) => {
        expect(["var(--muted)", "var(--muted2)"], label).toContain(decl(rules, selector, "color"));
        return [label, kh(selector, "color"), back, 4.56] as const;
      }),
      4.5,
    );
  });

  it("理由の札「理由」の白い文字と #6B7785（4.56）、ここまで聞ければ十分の中の札の白い文字と #2F7D66（4.95）、離職リスクのカードの太字の差（負）#15805E と白のカード（4.91）、これからの重点の「最優先の一手」#6C5CC4 と #F2F0FB（4.70）", () => {
    // ここまで聞ければ十分の中の札は地だけを変え、文字は .rz-k の白のまま
    expect(findDecl(rules, "#ai .kh .q-go .rz-k", "color")).toBeUndefined();
    expectRatios(
      [
        ["理由の札", kh("#ai .kh .rz-k", "color"), kh("#ai .kh .rz-k", "background"), 4.56],
        [
          "ここまで聞ければ十分の理由の札",
          kh("#ai .kh .rz-k", "color"),
          kh("#ai .kh .q-go .rz-k", "background"),
          4.95,
        ],
        [
          "太字の差（負）／白のカード",
          kh("#ai .kh .chip .c-mean b.dn", "color"),
          kh("#ai .kh .chip", "background"),
          4.91,
        ],
        [
          "最優先の一手／これからの重点のカード",
          kh("#ai .kh .chip .c-act span", "color"),
          kh("#ai .kh .chip.k", "background"),
          4.7,
        ],
      ],
      4.5,
    );
  });

  it("見出し帯（.rp-head。112deg）と面談の番号（.q-no。102deg）のグラデーション var(--k1) #6C5CC4 → var(--k2) #3569A8 と白い文字: 両端（始め 5.30・終わり 5.62）と途中（0.1% 刻み）で 5.29:1 以上（参照元のまま）", () => {
    expect(decl(rules, "#ai .kh .rp-head", "background")).toBe(
      "linear-gradient(112deg, var(--k1), var(--k2))",
    );
    expect(decl(rules, "#ai .kh .q-no", "background")).toBe(
      "linear-gradient(102deg, var(--k1), var(--k2))",
    );
    for (const selector of ["#ai .kh .rp-head", "#ai .kh .q-no"]) {
      const stops = gradientStops(value(selector, "background", KH_VARS));
      expect(stops.map(hexOf), selector).toEqual(["#6C5CC4", "#3569A8"]);
      expect(kh(selector, "color"), selector).toEqual(WHITE);
      expect(round2(contrastRatio(WHITE, stops[0])), selector).toBe(5.3);
      expect(round2(contrastRatio(WHITE, stops[1])), selector).toBe(5.62);
      const lowest = minRatioOver(WHITE, stops);
      expect(round2(lowest), selector).toBe(5.29);
      expect(lowest, selector).toBeGreaterThanOrEqual(5.29);
    }
    // 見出し帯の中の見出しと要約も白い文字
    expect(kh("#ai .kh .rp-head h2", "color")).toEqual(WHITE);
    expect(kh("#ai .kh .rp-head p", "color")).toEqual(WHITE);
  });

  it("C.6 のほかの文字と地の組（見出し・本文・警告・カード・良い変化と注意したい変化・反映の帯・最優先の一手・前回からの変化・そのほかの接し方・面談・スコア比較・次回の受験で確かめること）", () => {
    const card = kh("#ai .kh .card", "background");
    const chip = kh("#ai .kh .chip", "background");
    const good = kh("#ai .kh .chip.good", "background");
    const bad = kh("#ai .kh .chip.bad", "background");
    const k = kh("#ai .kh .chip.k", "background");
    const np = kh("#ai .kh .np-c", "background");
    const today = kh("#ai .kh .today", "background");
    const next = kh("#ai .kh .next", "background");
    const ng = kh("#ai .kh .q-ng", "background");
    const go = kh("#ai .kh .q-go", "background");
    const pairs: ReadonlyArray<readonly [string, Rgb, Rgb]> = [
      ["経年比較の文字", kh("#ai .kh", "color"), WHITE],
      ["表示制限の見出し", kh("#ai .kh .moved h2", "color"), card],
      ["作成中の見出し", kh("#ai .kh .gen h2", "color"), card],
      ["警告", kh("#ai .kh .warn", "color"), kh("#ai .kh .warn", "background")],
      ["期間の札", kh("#ai .kh .rp-span", "color"), kh("#ai .kh .rp-span", "background")],
      ["白のカードの値", kh("#ai .kh .chip.n .c-v", "color"), kh("#ai .kh .chip.n", "background")],
      ["白のカードの説明", kh("#ai .kh .chip .c-mean", "color"), chip],
      ["良い色のカードの値", kh("#ai .kh .chip.good .c-v", "color"), good],
      ["良い色のカードの説明", kh("#ai .kh .chip .c-mean", "color"), good],
      ["悪い色のカードの値", kh("#ai .kh .chip.bad .c-v", "color"), bad],
      ["悪い色のカードの説明", kh("#ai .kh .chip .c-mean", "color"), bad],
      ["これからの重点の値", kh("#ai .kh .chip.k .c-v", "color"), k],
      ["これからの重点の一手", kh("#ai .kh .chip .c-act", "color"), k],
      ["節の見出し", kh("#ai .kh .sec-t", "color"), WHITE],
      ["良い変化の見出し", kh("#ai .kh .np-c.np-g .np-t", "color"), np],
      ["注意したい変化の見出し", kh("#ai .kh .np-c.np-w .np-t", "color"), np],
      ["「リスク」の札", kh("#ai .kh .nl-nm i", "color"), kh("#ai .kh .nl-nm i", "background")],
      ["反映の帯", kh("#ai .kh .used", "color"), kh("#ai .kh .used", "background")],
      ["反映の帯の札", kh("#ai .kh .used-k", "color"), kh("#ai .kh .used-k", "background")],
      ["最優先の一手の小見出し", kh("#ai .kh .today .t-k", "color"), today],
      [
        "最優先の一手の札",
        kh("#ai .kh .today .t-lb", "color"),
        kh("#ai .kh .today .t-lb", "background"),
      ],
      ["最優先の一手", kh("#ai .kh .today .t-t", "color"), today],
      ["場面・理由", kh("#ai .kh .today .t-s", "color"), today],
      [
        "最優先の一手の引用",
        kh("#ai .kh .today .say", "color"),
        kh("#ai .kh .today .say", "background"),
      ],
      ["最優先の一手の下の行", kh("#ai .kh .today .t-ref", "color"), today],
      [
        "前回からの変化の札 a",
        kh("#ai .kh .read.a .tg", "color"),
        kh("#ai .kh .read.a .tg", "background"),
      ],
      [
        "前回からの変化の札 b",
        kh("#ai .kh .read.b .tg", "color"),
        kh("#ai .kh .read.b .tg", "background"),
      ],
      [
        "前回からの変化の札 c",
        kh("#ai .kh .read.c .tg", "color"),
        kh("#ai .kh .read.c .tg", "background"),
      ],
      ["前回からの変化の本文", kh("#ai .kh .read p", "color"), WHITE],
      ["出やすいサイン", kh("#ai .kh .read .sg", "color"), kh("#ai .kh .read .sg", "background")],
      ["接し方の札", kh("#ai .kh .lev .lb", "color"), kh("#ai .kh .lev .lb", "background")],
      ["接し方の引用", kh("#ai .kh .lev .say", "color"), kh("#ai .kh .lev .say", "background")],
      [
        "「変える」の札",
        kh("#ai .kh .lev .md.chg", "color"),
        kh("#ai .kh .lev .md.chg", "background"),
      ],
      [
        "「続ける」の札",
        kh("#ai .kh .lev .md.keep", "color"),
        kh("#ai .kh .lev .md.keep", "background"),
      ],
      ["面談の札 a", kh("#ai .kh .q .qt.a", "color"), kh("#ai .kh .q .qt.a", "background")],
      ["面談の札 b", kh("#ai .kh .q .qt.b", "color"), kh("#ai .kh .q .qt.b", "background")],
      ["面談の札 c", kh("#ai .kh .q .qt.c", "color"), kh("#ai .kh .q .qt.c", "background")],
      ["理由の文", kh("#ai .kh .rz", "color"), WHITE],
      ["理由の文の太字", kh("#ai .kh .rz .nv", "color"), WHITE],
      ["答えの型", kh("#ai .kh .fw-if", "color"), WHITE],
      ["答えの表の「→」", kh("#ai .kh .fw-ar", "color"), WHITE],
      ["次の一言", kh("#ai .kh .fw-say", "color"), WHITE],
      ["避けたい聞き方", kh("#ai .kh .q-ng", "color"), ng],
      ["避けたい聞き方の理由の文", kh("#ai .kh .q-ng .rz", "color"), ng],
      ["避けたい聞き方の理由の文の太字", kh("#ai .kh .rz .nv", "color"), ng],
      [
        "避けたい聞き方の理由の札",
        kh("#ai .kh .rz-k", "color"),
        kh("#ai .kh .q-ng .rz-k", "background"),
      ],
      ["ここまで聞ければ十分", kh("#ai .kh .q-go", "color"), go],
      ["ここまで聞ければ十分の理由の文", kh("#ai .kh .q-go .rz", "color"), go],
      ["ここまで聞ければ十分の理由の文の太字", kh("#ai .kh .rz .nv", "color"), go],
      ["数え方の札", kh("#ai .kh .cnt span", "color"), kh("#ai .kh .cnt span", "background")],
      ["スコア比較の値", kh("#ai .kh .row .dl .vv", "color"), WHITE],
      ["切り替えのボタン", kh("#ai .kh .tgl", "color"), kh("#ai .kh .tgl", "background")],
      ["次回の受験で確かめることの見出し", kh("#ai .kh .next .n-t", "color"), next],
      ["次回の受験で確かめることの行", kh("#ai .kh .next .n-l li", "color"), next],
      [
        "次回の受験で確かめることの番号",
        kh("#ai .kh .next .n-l li::before", "color"),
        kh("#ai .kh .next .n-l li::before", "background"),
      ],
      ["次回の受験で確かめることの下の文", kh("#ai .kh .next .n-d", "color"), next],
    ];
    for (const [label, front, back] of pairs) {
      expect(contrastRatio(front, back), label).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// ---- 経年比較のレポートの固定の値（C.6 の .foot の後に足した 8 つの規則。PR-7.11b の分）

/** C.6 の .foot の後に足した「アプリ」の規則（11-6 1.4 版。§2.6.7 の固定の値で C.6 に無かったもの。この順） */
const ADDED_C6_RULES: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, string]>]> = [
  ["#ai .kh .rp .warn", [["margin-top", "12px"]]],
  ["#ai .kh .today .say", [["margin-top", "10px"]]],
  ["#ai .kh .levs", [["padding", "8px 20px"]]],
  ["#ai .kh .show-flat .grp .none.na", [["display", "block"]]],
  ["#ai .kh .row .mid", [["left", "50%"]]],
  ["#ai .kh .axis .ax i:nth-child(1)", [["left", "0%"]]],
  ["#ai .kh .axis .ax i:nth-child(2)", [["left", "50%"]]],
  ["#ai .kh .axis .ax i:nth-child(3)", [["left", "100%"]]],
];

/** 規則の並び（at は @media の条件。null なら @media の外） */
function ruleIndexIn(list: readonly CssRule[], selector: string, at: string | null): number {
  const index = list.findIndex((r) => r.at === at && r.selectors.includes(selector));
  if (index < 0) throw new Error(`規則が無い: ${at ?? ""} ${selector}`);
  return index;
}

/** C.6 の .foot の直後の、足した規則の数だけの規則（別表C の C.6 か、ファイルの規則から） */
function rulesAfterFoot(list: readonly CssRule[]): readonly CssRule[] {
  const foot = ruleIndexIn(list, "#ai .kh .foot", null);
  return list.slice(foot + 1, foot + 1 + ADDED_C6_RULES.length);
}

describe("M7-ai-48 C.6 に足した 8 つの規則（11-6 1.4 版。§2.6.7 の値で C.6 に無かったもの）", () => {
  it("別表C の C.6 とファイルの両方で、.foot の直後（幅 640px 以下の @media の前）に、この順に 8 つ: レポートの警告の上 12px（.rp .warn）、最優先の一手の引用の上 10px（.today .say）、そのほかの接し方のカードの余白 8px 20px（.levs）、変化なしを出している間のすべて比較できないまとまりの文（.show-flat .grp .none.na）の display: block、スコア比較の中央の縦線の位置 50%（.row .mid）、目盛りの数字の位置 0%・50%・100%（.axis .ax i の 1〜3 番目）。ほかの宣言は無い", () => {
    const specC6 = parseCssRules(specCss("### C.6 ", "## 別表D"));
    for (const [label, list, media] of [
      ["別表C の C.6", specC6, "@media (max-width:640px)"],
      ["ファイル", rules, "@media (max-width: 640px)"],
    ] as const) {
      expect(
        rulesAfterFoot(list).map((rule) => [rule.at, rule.selectors, [...rule.declarations]]),
        label,
      ).toEqual(ADDED_C6_RULES.map(([selector, declarations]) => [null, [selector], declarations]));
      const foot = ruleIndexIn(list, "#ai .kh .foot", null);
      expect(list[foot + 1 + ADDED_C6_RULES.length]?.at, label).toBe(media);
    }
  });

  it("レポートの警告: 根 .rp の中の .warn だけに当たり、.warn の margin: 0 0 18px より詳細度が高いので、上だけが 12px になる（下の 18px は .warn のまま）", () => {
    const warn = "#ai .kh .warn";
    const reportWarn = "#ai .kh .rp .warn";
    expect(decl(rules, warn, "margin")).toBe("0 0 18px");
    expect(compareSpecificity(specificity(reportWarn), specificity(warn))).toBeGreaterThan(0);
    expect(findDecl(rules, reportWarn, "margin")).toBeUndefined();
    expect(findDecl(rules, reportWarn, "margin-bottom")).toBeUndefined();
    expect(decl(rules, reportWarn, "margin-top")).toBe("12px");
  });

  it("最優先の一手の引用の上 10px: 引用の規則（.today .say。参照元の値）に余白の指定は無く、足した規則と食い違わない。そのほかの接し方の引用（.lev .say）の上 6px は C.6 のまま", () => {
    const say = "#ai .kh .today .say";
    const sayRules = rules.filter((rule) => rule.at === null && rule.selectors.includes(say));
    expect(sayRules).toHaveLength(2);
    expect(
      [...sayRules[0]!.declarations.keys()].filter((property) => property.startsWith("margin")),
    ).toEqual([]);
    expect(decl(rules, say, "margin-top")).toBe("10px");
    expect(decl(rules, "#ai .kh .lev .say", "margin-top")).toBe("6px");
  });

  it("そのほかの接し方のカード（div.card.levs）の余白: .levs は .card と同じ詳細度で後に書くので 8px 20px。幅 640px 以下では、さらに後に書いた @media の .card の 18px 16px が勝つ", () => {
    const card = "#ai .kh .card";
    const levs = "#ai .kh .levs";
    const narrow = "@media (max-width: 640px)";
    expect(compareSpecificity(specificity(levs), specificity(card))).toBe(0);
    expect(decl(rules, card, "padding")).toBe("22px 24px");
    expect(decl(rules, levs, "padding")).toBe("8px 20px");
    expect(ruleIndexIn(rules, levs, null)).toBeGreaterThan(ruleIndexIn(rules, card, null));
    expect(decl(rules, card, "padding", narrow)).toBe("18px 16px");
    expect(findDecl(rules, levs, "padding", narrow)).toBeUndefined();
    expect(ruleIndexIn(rules, card, narrow)).toBeGreaterThan(ruleIndexIn(rules, levs, null));
  });

  it("すべて比較できないまとまりの文（.none.na）は、変化なしを出している間も隠れない: .show-flat .grp .none の display: none より詳細度が高い display: block。.grp .none には display の指定が無い（変化なしを隠している間は、変化のあった項目はありませんの文も出る）。文の見た目は .grp .none のまま（12px・var(--muted2)・余白 6px 0 4px）", () => {
    const none = "#ai .kh .grp .none";
    const hidden = "#ai .kh .show-flat .grp .none";
    const na = "#ai .kh .show-flat .grp .none.na";
    expect(decl(rules, hidden, "display")).toBe("none");
    expect(decl(rules, na, "display")).toBe("block");
    expect(compareSpecificity(specificity(na), specificity(hidden))).toBeGreaterThan(0);
    expect(findDecl(rules, none, "display")).toBeUndefined();
    expect(decl(rules, none, "font-size")).toBe("12px");
    expect(decl(rules, none, "color")).toBe("var(--muted2)");
    expect(decl(rules, none, "padding")).toBe("6px 0 4px");
  });

  it("スコア比較の中央の縦線（.row .mid）は §2.6.7 の 50%、目盛りの数字（div.ax の i の 1〜3 番目）は 0%・50%・100% に置く: C.6 の .row .mid と .axis .ax i（参照元の値）に left の指定は無く、足した規則と食い違わない。縦線の上下・幅・色と、目盛りの数字を translateX(-50%) で位置に中心を合わせる指定は C.6 のまま", () => {
    const mid = "#ai .kh .row .mid";
    const ticks = "#ai .kh .axis .ax i";
    const midRules = rules.filter((rule) => rule.at === null && rule.selectors.includes(mid));
    expect(midRules).toHaveLength(2);
    expect(midRules[0]!.declarations.has("left")).toBe(false);
    expect(decl(rules, mid, "left")).toBe("50%");
    expect(decl(rules, mid, "position")).toBe("absolute");
    expect(decl(rules, mid, "top")).toBe("2px");
    expect(decl(rules, mid, "bottom")).toBe("2px");
    expect(decl(rules, mid, "width")).toBe("1px");
    expect(findDecl(rules, ticks, "left")).toBeUndefined();
    expect(decl(rules, ticks, "position")).toBe("absolute");
    expect(decl(rules, ticks, "transform")).toBe("translateX(-50%)");
    expect([1, 2, 3].map((n) => decl(rules, `${ticks}:nth-child(${n})`, "left"))).toEqual([
      "0%",
      "50%",
      "100%",
    ]);
    // 目盛りの位置の規則は、参照元の .axis .ax i より詳細度が高い（:nth-child の分）
    expect(
      compareSpecificity(specificity(`${ticks}:nth-child(2)`), specificity(ticks)),
    ).toBeGreaterThan(0);
  });
});

describe("M7-ai-49 スコア比較の切り替えのボタンの焦点の枠（C.6。§2.17）", () => {
  it("#ai .kh .tgl:focus-visible は参照元の kh-app の指定のまま 2px 実線 #2C3540・outline-offset 2px（管理画面に共通の焦点の枠を使わない）で、まわりの白と 12.42:1", () => {
    const focus = "#ai .kh .tgl:focus-visible";
    expect(decl(rules, focus, "outline")).toBe("2px solid #2c3540");
    expect(decl(rules, focus, "outline-offset")).toBe("2px");
    const ring = solid(decl(rules, focus, "outline").split(" ").at(-1) ?? "");
    expectRatios([["枠／まわりの白", ring, WHITE, 12.42]], 3);
  });

  it("C.6 の状態の指定は .tgl:focus-visible だけ（マウス・押下（:hover・:active）と :focus・:focus-within の指定が無い）", () => {
    const stateful = rules
      .flatMap((rule) => rule.selectors)
      .filter(
        (s) =>
          s.startsWith("#ai .kh") && /:(hover|active|focus|focus-visible|focus-within)\b/.test(s),
      );
    expect(stateful).toEqual(["#ai .kh .tgl:focus-visible"]);
  });

  it("PR-7.11b で C.6 に足した 8 つの規則は、切り替えのボタン（.tgl）に当たらず、焦点・マウス・押下の指定と焦点の枠（outline）を持たない。ボタンの上下の余白（凡例の下 10px・ボタンの下 10px）は、2px 離した 2px の焦点の枠（ボタンの縁から外へ 4px）より広いまま（§2.17）", () => {
    const added = rulesAfterFoot(rules);
    expect(added).toHaveLength(ADDED_C6_RULES.length);
    for (const rule of added) {
      const label = rule.selectors.join(", ");
      expect(
        rule.selectors.filter((s) =>
          /\.tgl|:(hover|active|focus|focus-visible|focus-within)\b/.test(s),
        ),
        label,
      ).toEqual([]);
      const outlines = rules
        .filter((r) => r.selectors.some((s) => rule.selectors.includes(s)))
        .flatMap((r) => [...r.declarations.keys()])
        .filter((property) => property.startsWith("outline"));
      expect(outlines, label).toEqual([]);
    }
    const focus = "#ai .kh .tgl:focus-visible";
    expect(decl(rules, focus, "outline")).toBe("2px solid #2c3540");
    const ring =
      Number.parseFloat(decl(rules, focus, "outline")) +
      Number.parseFloat(decl(rules, focus, "outline-offset"));
    expect(ring).toBe(4);
    expect(decl(rules, "#ai .kh .legend", "margin")).toBe("0 0 10px 15px");
    expect(decl(rules, "#ai .kh .tgl", "margin")).toBe("0 0 10px");
    expect(ring).toBeLessThan(10);
  });
});

// ---- 写しの確かめ（11-6 別表C）

const SPEC = readFileSync(
  fileURLToPath(new URL("../../../docs/基本設計/11_参照元の更新/11-6_AI解説.md", import.meta.url)),
  "utf8",
);

/** start の位置から end の手前までの節の最初の css のコードの塊（コメントを除く） */
function specCss(start: string, end: string): string {
  const from = SPEC.indexOf(start);
  const to = SPEC.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`見つからない: ${start}`);
  const block = /```css\n([\s\S]*?)```/.exec(SPEC.slice(from, to))?.[1];
  if (block === undefined) throw new Error(`css の塊が無い: ${start}`);
  return block.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** C.1〜C.6 */
const SPEC_TEXT = [
  specCss("### C.1 ", "### C.2 "),
  specCss("### C.2 ", "### C.3 "),
  specCss("### C.3 ", "### C.4 "),
  specCss("### C.4 ", "### C.5 "),
  specCss("### C.5 ", "### C.6 "),
  specCss("### C.6 ", "## 別表D"),
].join("\n");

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

describe("（ID なし）別表C の写し（C.1〜C.6）", () => {
  const specRules = parseCssRules(SPEC_TEXT);
  /** C.1 の 8 項目の入力欄の規則（.ai-ctx で始まる規則と、その @media）と、C.5（育成・定着の表示）・C.6（経年比較）の規則の数（別表C から数える） */
  const specContext = specRules.filter((r) => r.selectors.some((s) => s.includes(".ai-ctx")));
  const specTraining = parseCssRules(specCss("### C.5 ", "### C.6 "));
  const specLongitudinal = parseCssRules(specCss("### C.6 ", "## 別表D"));

  it(`別表C の C.1〜C.6 の ${specRules.length} の規則（C.1 の 8 項目の入力欄 ${specContext.length}・C.5 の ${specTraining.length}・C.6 の ${specLongitudinal.length} を含む。@keyframes は次の確かめ）が、並び・セレクタ・宣言の値ともファイルと同じ`, () => {
    // 8 項目の規則と C.5・C.6 の規則も入っている（別表C の該当の規則が読めていて、空でない）
    expect(specContext.length).toBeGreaterThan(0);
    expect(specContext.every((r) => r.selectors.every((s) => s.includes(".ai-ctx")))).toBe(true);
    expect(specTraining.length).toBeGreaterThan(0);
    expect(specTraining.every((r) => r.selectors.every((s) => s.startsWith("#ai .ai-ik")))).toBe(
      true,
    );
    expect(specLongitudinal.length).toBeGreaterThan(0);
    expect(
      specLongitudinal.every((r) => r.selectors.every((s) => /^#ai \.kh(?![\w-])/.test(s))),
    ).toBe(true);
    expect(rules.map(comparable)).toEqual(specRules.map(comparable));
  });

  it("@keyframes は ai-rot・ai-pulse・ai-blink・ai-khspin の 4 つで、中身も同じ", () => {
    const file = keyframesOf(readCss(CSS_PATH));
    expect([...file.keys()]).toEqual(["ai-rot", "ai-pulse", "ai-blink", "ai-khspin"]);
    expect(file).toEqual(keyframesOf(SPEC_TEXT));
  });

  it("C.6 の 2 つの値の重なり（§3.10）: 表示制限のカード（.card.moved）の余白は .moved の後に書いた .card の 22px 24px、作成中のカード（.card.gen）の余白は .card の後に書いた .gen の 40px 20px（どれも詳細度が同じで、後に書いた方が勝つ）", () => {
    const card = "#ai .kh .card";
    const moved = "#ai .kh .moved";
    const gen = "#ai .kh .gen";
    expect(compareSpecificity(specificity(card), specificity(moved))).toBe(0);
    expect(compareSpecificity(specificity(card), specificity(gen))).toBe(0);
    expect(ruleIndex(card)).toBeGreaterThan(ruleIndex(moved));
    expect(ruleIndex(gen)).toBeGreaterThan(ruleIndex(card));
    expect(decl(rules, moved, "padding")).toBe("34px 24px");
    expect(decl(rules, card, "padding")).toBe("22px 24px");
    expect(decl(rules, gen, "padding")).toBe("40px 20px");
  });

  it('印刷の形（data-variant="print"）は動きを止める。強みと注意点・足りている・欠けているは幅 680px 以下で 1 列', () => {
    expect(decl(rules, '#ai[data-variant="print"] *', "animation")).toBe("none !important");
    for (const two of ["#ai .ai-rec .two", "#ai .ai-ik .two"]) {
      expect(decl(rules, two, "grid-template-columns"), two).toBe("1fr 1fr");
      expect(decl(rules, two, "grid-template-columns", "@media (max-width: 680px)"), two).toBe(
        "1fr",
      );
    }
  });

  it("8 項目: 1 行に 4 つ（等しい幅）。幅 1023px 以下は選択欄の最小幅 0・最大幅 100%、900px 以下は 1 行に 2 つ（幅 calc(50% - 6px)、縦の間 12px）（§2.13）", () => {
    expect(decl(rules, "#ai .ai-ctx-row", "display")).toBe("flex");
    expect(decl(rules, "#ai .ai-ctx-item", "flex")).toBe("1 1 0");
    expect(decl(rules, "#ai .ai-ctx select", "min-width")).toBe("180px");
    const narrow = "@media (max-width: 1023px)";
    expect(decl(rules, "#ai .ai-ctx select", "min-width", narrow)).toBe("0");
    expect(decl(rules, "#ai .ai-ctx select", "max-width", narrow)).toBe("100%");
    expect(decl(rules, "#ai .ai-ctx select", "width", narrow)).toBe("100%");
    const two = "@media (max-width: 900px)";
    expect(decl(rules, "#ai .ai-ctx-row", "flex-wrap", two)).toBe("wrap");
    expect(decl(rules, "#ai .ai-ctx-row", "row-gap", two)).toBe("12px");
    for (const property of ["flex", "min-width", "max-width"]) {
      expect(decl(rules, "#ai .ai-ctx-item", property, two), property).toContain("calc(50% - 6px)");
    }
  });
});

describe("（ID なし）旧の AI 解説の領域の CSS の片付け（11-6 §3.10・§4.3）", () => {
  const admin = parseCssRules(readCss("app/(admin)/admin.css"));
  const adminSelectors = admin.flatMap((rule) => rule.selectors);

  it("admin.css に旧の AI 解説の領域だけが使っていた .result-section（と中の h2・.panel・h3・h4）・.badge・.small・.ai-analysis__actions・.ai-analysis__failed・.ai-analysis__verdict が無い", () => {
    for (const name of [
      ".result-section",
      ".badge",
      ".small",
      ".ai-analysis__actions",
      ".ai-analysis__failed",
      ".ai-analysis__verdict",
    ]) {
      expect(
        adminSelectors.filter((s) => s.includes(name)),
        name,
      ).toEqual([]);
    }
  });

  it("admin.css の .spinner の指定はダウンロードのポップアップの作成中の表示（.ai-analysis__progress）の下だけ（ふだんと prefers-reduced-motion）。生成中の輪 svg.spinner に枠・角丸・回転が当たらない", () => {
    expect(adminSelectors).toContain(".ai-analysis__progress");
    const spinners = admin.filter((rule) => rule.selectors.some((s) => s.includes(".spinner")));
    expect(spinners.map((rule) => [rule.at, rule.selectors])).toEqual([
      [null, [".ai-analysis__progress .spinner"]],
      ["@media (prefers-reduced-motion: reduce)", [".ai-analysis__progress .spinner"]],
    ]);
    expect(readCss("app/(admin)/admin.css")).toContain("@keyframes admin-spin");
    // 生成中の輪の svg.spinner の指定は ai-area.css の #ai .ai-loading .spinner だけ（枠・角丸・動きの指定が無い）
    expect(findDecl(rules, "#ai .ai-loading .spinner", "border")).toBeUndefined();
    expect(findDecl(rules, "#ai .ai-loading .spinner", "animation")).toBeUndefined();
    expect(decl(rules, "#ai .ai-loading .spinner", "transform")).toBe("rotate(-90deg)");
  });
});
