// M7-compare-50（11-5 §5.1。§2.3.5〜§2.3.9・別表A、11 総論 8.3 の配色の取り決め（14〜25））。components/admin/result/similarity.css（別表A）を
// 読み、変数を解いて（段階の色は、.z-ok・.z-yel・.z-red の --zc: var(--ok) のように 2 段）、§2.3.5 の K-49 の表の 1〜6（文字 4.5:1）と
// K-50 の表の 1〜3（部品 3:1。数の入力の枠は外の白と中の地の両方と、焦点の枠は白と、一覧の選んでいる人のボタンの影の両方と比べる）、参照元の色の
// まま使う用途、届いていて変えない組と部品を WCAG 2 の式で計算する。地がグラデーションのときは、比がいちばん低くなる側の端の色（ヘッダーは
// 100% の色、チップは地 1）で確かめる。axe は、グラデーションの地の上の文字（ヘッダー、チップの特性名と値）と、SVG に重なる文字（輪の中の
// 数字、レーダーの文字、チップの「差」）を判定せず、マウス・選んだときの色と、部品の 3:1 も調べないので、どれもここで確かめる。レーダーの線・
// 塗り・点（ほかの人の細い線と、一覧の小さいレーダーを含む）は、値を文字でも出す図として K-50 の対象外なので、比を確かめない（§2.3.5）。
// このテストの期待の色と比が、§2.3.5 の表と文の値と同じことも確かめる（ID なし）。
// 写しの確かめ（ID なし）: 11-5 の別表A の本体（見出し「1.3 版…」より前のただ 1 つの css の塊）と、その見出しの次の、1.3 版で足した規則の塊を
// 読み、ファイルの規則が、本体 → 1.3 版の塊 の順につないだものと同じ（セレクタ・@media・宣言の並びと値。prettier の書き方の違い（空白・16 進の
// 色の大文字小文字・小数の先頭の 0）はそろえて比べる。引用符の中（書体の名前など）は、書かれたまま比べる）。注記（K-49・K-50 の参照元の値ほか）も、
// 書かれた順に残る。
// 1.3 版の塊（ID なし）: 一覧の枠が背景の層の上から 16px に留まること、焦点の枠の余白、背景の層そのものの焦点の枠、2 人の行の丸の色、
// 長い氏名のときの丸と折り返し、レーダーの 2 つの多角形のまとまり。
// ほかの画面への影響（ID なし）: どの規則も .sim-layer・.sim-dialog・.sim-root から始まり、見出しの指定が今の .admin-root h2 に勝つこと。
// admin.css に、ポップアップの中にも当たる、要素の名前だけの規則（.admin-root button など）が増えていないこと
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  compareSpecificity,
  contrastRatio,
  cssBlocksIn,
  decl,
  findDecl,
  hexOf,
  keyOf,
  normalizeCss,
  over,
  parseColor,
  parseCssRules,
  readCss,
  resolveVars,
  round2,
  sameValue,
  sectionBetween,
  specificity,
  variablesOf,
  withoutComments,
  type CssRule,
  type Rgb,
} from "./css-rules";

const readText = (pathFromRoot: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${pathFromRoot}`, import.meta.url)), "utf8");

const CSS_PATH = "components/admin/result/similarity.css";
const rules = parseCssRules(readCss(CSS_PATH));
const SPEC = readText("docs/基本設計/11_参照元の更新/11-5_比較・類似分析・PDF.md");

// ---- 変数と色

type Variables = ReadonlyMap<string, string>;
const ROOT_VARS = variablesOf(rules, ".sim-root");
/** 段階のクラスの中の変数（.sim-root の変数に、段階の変数を重ねる） */
const zoneVars = (selector: string): Variables =>
  new Map([...ROOT_VARS, ...variablesOf(rules, selector)]);
const ZONES = {
  高: zoneVars(".sim-root .z-ok"),
  中: zoneVars(".sim-root .z-yel"),
  低: zoneVars(".sim-root .z-red"),
} as const;
type Zone = keyof typeof ZONES;
const ZONE_NAMES: readonly Zone[] = ["高", "中", "低"];
/** K-49 の表の 4・5 の比の並び（いちばん暗い低が先） */
const ZONE_NAMES_IN_TABLE: readonly Zone[] = ["低", "高", "中"];

/** var() を、変数の値の中の var() が無くなるまで解く（段階の色は --zc → --ok → 色 の 2 段） */
function solve(text: string, variables: Variables = ROOT_VARS): string {
  let solved = text;
  for (let depth = 0; solved.includes("var("); depth += 1) {
    if (depth === 3) throw new Error(`解けない: ${text}`);
    solved = resolveVars(solved, variables);
  }
  return solved;
}
const solid = (text: string): Rgb => {
  const c = parseColor(text);
  expect(c.alpha, text).toBe(1);
  return c.rgb;
};
const color = (selector: string, property: string, variables?: Variables): Rgb =>
  solid(solve(decl(rules, selector, property), variables));
/** border・outline・box-shadow の値の色（最後の語） */
const lineColor = (selector: string, property: string, variables?: Variables): Rgb =>
  solid(
    solve(decl(rules, selector, property), variables)
      .split(" ")
      .at(-1) ?? "",
  );
const variable = (name: string, variables?: Variables): Rgb =>
  solid(solve(`var(${name})`, variables));

/** 変数を使う宣言（「セレクタ { 性質 }」。書かれた順） */
const usersOf = (name: string): string[] =>
  rules.flatMap((rule) =>
    rule.entries
      .filter(([, value]) => value.includes(`var(${name})`))
      .map(([property]) => `${keyOf(rule)} { ${property} }`),
  );

type Pair = readonly [label: string, front: Rgb, back: Rgb];
/** 組の比（小数第 3 位を四捨五入）が、並んだ期待と同じ（数も同じ）で、どれも基準以上 */
function expectRatios(pairs: readonly Pair[], expected: readonly number[], minimum: number): void {
  expect(
    pairs.map(([label, front, back]) => `${label} ${round2(contrastRatio(front, back))}`),
  ).toEqual(expected.map((ratio, i) => `${pairs[i]?.[0] ?? "（組が無い）"} ${ratio}`));
  for (const [label, front, back] of pairs) {
    expect(contrastRatio(front, back), label).toBeGreaterThanOrEqual(minimum);
  }
}
/** 文字と地、部品と隣の色の基準（05 §8） */
const TEXT = 4.5;
const PART = 3;

// ---- 地（§2.3.4〜§2.3.9）と、部品のセレクタ

/** 白い枠（左右の枠・説明の枠・操作の帯・類似度のカード。下の「比べる地」で確かめる） */
const WHITE: Rgb = [255, 255, 255];
const HERO = ".sim-root .hero";
const CLOSE = ".sim-root .close";
const NUMBER = '.sim-root input[type="number"]';
const ROW = ".sim-root ol.rank li button";
const SELECTED_ROW = `${ROW}[aria-pressed="true"]`;
/** ポップアップの地、一覧の人のボタンの地、選んでいる人のボタンの地 */
const popupGround = () => color(".sim-root", "background");
const rowGround = () => color(ROW, "background");
const selectedGround = () => color(SELECTED_ROW, "background");

/** ヘッダーのグラデーションの色と位置（書かれた順） */
const heroStops = () =>
  [...decl(rules, HERO, "background").matchAll(/(#[0-9a-f]{6}) (\d+%)/gi)].map(
    ([, hex = "", at = ""]) => ({ rgb: solid(hex), at }),
  );
const heroStop = (at: string): Rgb => {
  const stop = heroStops().find((s) => s.at === at);
  if (stop === undefined) throw new Error(`ヘッダーのグラデーションに ${at} の色が無い`);
  return stop.rgb;
};

/** 色を変えた組（§2.3.5 の 2 つの表の行）: アプリの色、アプリの比（表に書かれた順）、変数・規則の列 */
interface ChangedRow {
  readonly color: string;
  readonly ratios: readonly number[];
  readonly where: string;
}
const K49 = {
  1: { color: "#0E48FF", ratios: [4.88, 6.2], where: "`.hero` の背景" },
  2: { color: "#5E6C88", ratios: [4.54, 4.87, 5.28], where: "`.scale`" },
  3: { color: "#DA2D79", ratios: [4.53], where: "`--pair-tx`（`.aval.b`）" },
  4: { color: "#BF2267", ratios: [4.52, 4.86, 5.04], where: "`--pair-tx-z`（`.sc b.b`）" },
  5: { color: "#4C5770", ratios: [4.58, 5.24, 5.44, 5.66], where: "`--muted-z`（`.sc span`）" },
  6: { color: "#1D8759", ratios: [4.5], where: "`--ok-lvp`（`.z-ok .lvp`）" },
} as const satisfies Record<number, ChangedRow>;
const K50 = {
  1: { color: "#4F7AE8", ratios: [3.98, 3.06], where: "`--focus`" },
  2: { color: "#0E48FF", ratios: [3.02], where: "`.hero` の背景、`.close:focus-visible`" },
  3: { color: "#7190C8", ratios: [3.22, 3.02], where: "`--line-ctl`" },
} as const satisfies Record<number, ChangedRow>;

describe("M7-compare-50 比べる地（§2.3.4〜§2.3.9）", () => {
  it("左右の枠・説明の枠・操作の帯・類似度のカードは白、ポップアップの地は #EEF2F9（.sim-dialog も同じ）、数の入力の中と一覧の人のボタンは #F5F8FD、選んでいる人のボタンは白。チップの地は地 1 → 地 2 のグラデーション", () => {
    for (const selector of [".panel", ".howto", ".controls", ".simcard"]) {
      expect(hexOf(color(`.sim-root ${selector}`, "background")), selector).toBe("#FFFFFF");
    }
    expect(hexOf(WHITE)).toBe("#FFFFFF");
    expect(hexOf(popupGround())).toBe("#EEF2F9");
    expect(hexOf(color(".sim-dialog", "background"))).toBe("#EEF2F9");
    expect(hexOf(color(NUMBER, "background"))).toBe("#F5F8FD");
    expect(hexOf(rowGround())).toBe("#F5F8FD");
    expect(hexOf(selectedGround())).toBe("#FFFFFF");
    expect(sameValue(decl(rules, ".sim-root .chip", "background"))).toBe(
      "linear-gradient(135deg,var(--z1),var(--z2))",
    );
  });
});

describe("M7-compare-50 K-49 で変えた組（§2.3.5 の K-49 の表。文字 4.5:1）", () => {
  it("1: ヘッダーの 125° のグラデーションの 100% の色は #0E48FF（0% と 55% の色は参照元のまま）で、小見出し・説明の #DCE4FB と 4.88:1、題の白と 6.20:1。明るい文字なので、100% の色の上の比がいちばん低い（55% の色の上は 6.76:1 と 8.58:1）", () => {
    expect(decl(rules, HERO, "background")).toMatch(/^linear-gradient\(\s*125deg,/);
    expect(heroStops().map((stop) => `${hexOf(stop.rgb)} ${stop.at}`)).toEqual([
      "#0B1C52 0%",
      "#1A3FB8 55%",
      `${K49[1].color} 100%`,
    ]);
    const lead = color(`${HERO} p`, "color");
    const title = color(HERO, "color");
    expect([hexOf(lead), hexOf(title)]).toEqual(["#DCE4FB", "#FFFFFF"]);
    // 小見出し（p.eyebrow）の色は .hero p の指定が勝つ（別表A の後書き）。題は色を指定せず、ヘッダーの白を受け継ぐ
    expect(
      compareSpecificity(specificity(`${HERO} p`), specificity(".sim-root .eyebrow")),
    ).toBeGreaterThan(0);
    expect(findDecl(rules, `${HERO} .title`, "color")).toBeUndefined();
    const end = heroStop("100%");
    expectRatios(
      [
        ["説明／100% の色", lead, end],
        ["題／100% の色", title, end],
      ],
      K49[1].ratios,
      TEXT,
    );
    const middle = heroStop("55%");
    expectRatios(
      [
        ["説明／55% の色", lead, middle],
        ["題／55% の色", title, middle],
      ],
      [6.76, 8.58],
      TEXT,
    );
    for (const front of [lead, title]) {
      const ratios = heroStops().map((stop) => contrastRatio(front, stop.rgb));
      expect(ratios.at(-1)).toBe(Math.min(...ratios));
    }
  });

  it("2: レーダーの目盛の数字は #5E6C88 で、いちばん暗い輪の地 #E8EEFB（値 20）と 4.54:1、値 30・10 の輪の地 #F2F6FD と 4.87:1、白と 5.28:1", () => {
    const scale = color(".sim-root .scale", "fill");
    expect(hexOf(scale)).toBe(K49[2].color);
    const bandA = color(".sim-root .bandA", "fill");
    const bandB = color(".sim-root .bandB", "fill");
    expect([hexOf(bandB), hexOf(bandA)]).toEqual(["#E8EEFB", "#F2F6FD"]);
    expectRatios(
      [
        ["目盛／値 20 の輪", scale, bandB],
        ["目盛／値 30・10 の輪", scale, bandA],
        ["目盛／白", scale, WHITE],
      ],
      K49[2].ratios,
      TEXT,
    );
  });

  it("3: レーダーの相手の値は --pair-tx #DA2D79 で、白と 4.53:1", () => {
    const pair = color(".sim-root .aval.b", "fill");
    expect(hexOf(pair)).toBe(K49[3].color);
    expectRatios([["相手の値／白", pair, WHITE]], K49[3].ratios, TEXT);
  });

  it("4: チップの相手の値は --pair-tx-z #BF2267 で、段階の地 1 と、低 4.52:1・高 4.86:1・中 5.04:1。地 2 とは 5.40:1・5.49:1・5.27:1（高・中・低）で、地 1 より高い", () => {
    const pair = color(".sim-root .sc b.b", "color");
    expect(hexOf(pair)).toBe(K49[4].color);
    expectRatios(
      ZONE_NAMES_IN_TABLE.map((z) => [`相手の値／${z}の地 1`, pair, variable("--z1", ZONES[z])]),
      K49[4].ratios,
      TEXT,
    );
    expectRatios(
      ZONE_NAMES.map((z) => [`相手の値／${z}の地 2`, pair, variable("--z2", ZONES[z])]),
      [5.4, 5.49, 5.27],
      TEXT,
    );
  });

  it("5: チップの「差」は --muted-z #4C5770 で、重なる右下のアイコンの色と、低 4.58:1・高 5.24:1・中 5.44:1、低の地 1 と 5.66:1（高・中の地 1 は 6.09:1・6.32:1、地 2 は 6.60〜6.88:1）", () => {
    const difference = color(".sim-root .sc span", "color");
    expect(hexOf(difference)).toBe(K49[5].color);
    expect(decl(rules, ".sim-root .bgi", "color")).toBe("var(--zicon)");
    expectRatios(
      [
        ...ZONE_NAMES_IN_TABLE.map((z): Pair => [
          `差／${z}のアイコン`,
          difference,
          color(".sim-root .bgi", "color", ZONES[z]),
        ]),
        ["差／低の地 1", difference, variable("--z1", ZONES["低"])],
      ],
      K49[5].ratios,
      TEXT,
    );
    expectRatios(
      [
        ["差／高の地 1", difference, variable("--z1", ZONES["高"])],
        ["差／中の地 1", difference, variable("--z1", ZONES["中"])],
        ...ZONE_NAMES.map((z): Pair => [`差／${z}の地 2`, difference, variable("--z2", ZONES[z])]),
      ],
      [6.09, 6.32, 6.76, 6.88, 6.6],
      TEXT,
    );
  });

  it("6: スキルの段階の札「高」の地は --ok-lvp #1D8759 で、白い文字と 4.50:1（.z-ok .lvp の指定が .lvp の --zc に勝つ）。中・低の札の地は段階の色のままで、6.91:1・4.82:1", () => {
    const badge = ".sim-root .lvp";
    const high = ".sim-root .z-ok .lvp";
    expect(compareSpecificity(specificity(high), specificity(badge))).toBeGreaterThan(0);
    const ground = color(high, "background");
    expect(hexOf(ground)).toBe(K49[6].color);
    const text = (z: Zone) => color(badge, "color", ZONES[z]);
    expectRatios([["札の文字／高の札の地", text("高"), ground]], K49[6].ratios, TEXT);
    expectRatios(
      (["中", "低"] as const).map((z) => [
        `札の文字／${z}の札の地`,
        text(z),
        color(badge, "background", ZONES[z]),
      ]),
      [6.91, 4.82],
      TEXT,
    );
    // 札の地を段階ごとに変える規則は、高の 1 つだけ
    expect(
      rules.flatMap((rule) => rule.selectors).filter((selector) => /\.lvp$/.test(selector)),
    ).toEqual([badge, high]);
  });
});

describe("M7-compare-50 K-50 で変えた組（§2.3.5 の K-50 の表。部品 3:1）", () => {
  const FOCUS = [".sim-root input:focus-visible", ".sim-root button:focus-visible"] as const;
  const CLOSE_FOCUS = `${CLOSE}:focus-visible`;

  it("1: 焦点の枠（数の入力・チェックボックス・一覧の人のボタン）は 3px solid var(--focus) #4F7AE8 を 2px 離す。白と 3.98:1、一覧の選んでいる人のボタンの影 #D9E2F8（その人と隣の人の焦点の枠にかかる）と 3.06:1", () => {
    const shadow = lineColor(SELECTED_ROW, "box-shadow");
    expect(hexOf(shadow)).toBe("#D9E2F8");
    for (const selector of FOCUS) {
      expect(decl(rules, selector, "outline"), selector).toBe("3px solid var(--focus)");
      expect(decl(rules, selector, "outline-offset"), selector).toBe("2px");
      const ring = lineColor(selector, "outline");
      expect(hexOf(ring), selector).toBe(K50[1].color);
      expectRatios(
        [
          ["焦点の枠／白", ring, WHITE],
          ["焦点の枠／選んでいる人の影", ring, shadow],
        ],
        K50[1].ratios,
        PART,
      );
    }
  });

  it("2: ヘッダーの閉じるボタンの焦点の枠は参照元の #9CB4F2 のまま（ほかのボタンの指定に勝つ。太さと離す幅は同じ）で、ヘッダーの 100% の色 #0E48FF と 3.02:1（55% の色と 4.18:1）", () => {
    const ring = color(CLOSE_FOCUS, "outline-color");
    expect(hexOf(ring)).toBe("#9CB4F2");
    expect(compareSpecificity(specificity(CLOSE_FOCUS), specificity(FOCUS[1]))).toBeGreaterThan(0);
    for (const property of ["outline", "outline-width", "outline-style", "outline-offset"]) {
      expect(findDecl(rules, CLOSE_FOCUS, property), property).toBeUndefined();
    }
    const end = heroStop("100%");
    expect(hexOf(end)).toBe(K50[2].color);
    expectRatios([["閉じるの焦点の枠／100% の色", ring, end]], K50[2].ratios, PART);
    expectRatios([["閉じるの焦点の枠／55% の色", ring, heroStop("55%")]], [4.18], PART);
  });

  it("3: 数の入力の枠は 1px の --line-ctl #7190C8 で、外の白と 3.22:1、中の地 #F5F8FD と 3.02:1", () => {
    expect(decl(rules, NUMBER, "border")).toBe("1px solid var(--line-ctl)");
    const border = lineColor(NUMBER, "border");
    expect(hexOf(border)).toBe(K50[3].color);
    expectRatios(
      [
        ["入力の枠／外の白", border, WHITE],
        ["入力の枠／中の地", border, color(NUMBER, "background")],
      ],
      K50[3].ratios,
      PART,
    );
    // ゲージとスキル別の一致の入力（.zin の中）は、大きさだけを変える
    expect(
      rules.filter((rule) => rule.selectors.some((s) => s.includes("input[type="))).map(keyOf),
    ).toEqual([NUMBER, '.sim-root input[type="checkbox"]', '.sim-root .zin input[type="number"]']);
    expect(findDecl(rules, '.sim-root .zin input[type="number"]', "border")).toBeUndefined();
  });
});

describe("M7-compare-50 変えた色を当てる所と、参照元の色のまま使う用途（§2.3.5）", () => {
  it("K-49・K-50 で足した 6 つの変数を使うのは、2 つの表の規則だけ", () => {
    expect(
      ["--pair-tx", "--pair-tx-z", "--muted-z", "--ok-lvp", "--focus", "--line-ctl"].map(usersOf),
    ).toEqual([
      [".sim-root .aval.b { fill }"],
      [".sim-root .sc b.b { color }"],
      [".sim-root .sc span { color }"],
      [".sim-root .z-ok .lvp { background }"],
      [".sim-root input:focus-visible, .sim-root button:focus-visible { outline }"],
      ['.sim-root input[type="number"] { border }'],
    ]);
  });

  it("--line #DBE3F1 は、外形線・区切り線・レーダーの輪と軸・一覧のマウスのときの枠・小さいレーダーの輪に残る", () => {
    expect(hexOf(variable("--line"))).toBe("#DBE3F1");
    expect(usersOf("--line")).toEqual([
      ".sim-root .simcard { border }",
      ".sim-root .bandA { stroke }",
      ".sim-root .bandB { stroke }",
      ".sim-root .axis { stroke }",
      ".sim-root .zone { border-top }",
      ".sim-root .skills { border-top }",
      `${ROW}:hover { border-color }`,
      ".sim-root .mini .miniweb { stroke }",
    ]);
  });

  it("--pair #E0508F は、レーダーの相手の線と頂点・チップの相手の丸（1 つに重ねた丸の半分も）・2 人の行の丸に残る", () => {
    expect(hexOf(variable("--pair"))).toBe("#E0508F");
    expect(usersOf("--pair")).toEqual([
      ".sim-root .shape-b { stroke }",
      ".sim-root .vx-b { stroke }",
      ".sim-root .mk.b { background }",
      ".sim-root .mk.ab { background }",
      ".sim-root .who i.b { background }",
    ]);
  });

  it("--ok #1F8F5F は、段階の色 --zc（類似度の輪・帯と札の丸・件数の丸・チップの線の塗り・一覧の左の枠）と、ゲージの高の帯に残る", () => {
    expect(hexOf(variable("--ok"))).toBe("#1F8F5F");
    expect(usersOf("--ok")).toEqual([
      ".sim-root .z-ok { --zc }",
      ".sim-root .seg.h { background }",
    ]);
    expect(usersOf("--zc")).toEqual([
      ".sim-root .rval { stroke }",
      ".sim-root .slv::before { background }",
      ".sim-root .sk-sum span::before { background }",
      ".sim-root .lvp { background }",
      ".sim-root .rng { background }",
      `${ROW} { border-left }`,
      `${ROW}:hover { border-left-color }`,
      `${SELECTED_ROW} { border-left-color }`,
      ".sim-root .zbadge::before { background }",
    ]);
  });

  it("--yel #D9A000 と --red #D6303F は、段階の色 --zc と、ゲージの中・低の帯に残る", () => {
    expect(["--yel", "--red"].map((name) => hexOf(variable(name)))).toEqual(["#D9A000", "#D6303F"]);
    expect(usersOf("--yel")).toEqual([
      ".sim-root .z-yel { --zc }",
      ".sim-root .seg.m { background }",
    ]);
    expect(usersOf("--red")).toEqual([
      ".sim-root .z-red { --zc }",
      ".sim-root .seg.l { background }",
    ]);
  });

  it("--muted #5A6885 は、チップの「差」のほかの薄い文字に残る", () => {
    expect(hexOf(variable("--muted"))).toBe("#5A6885");
    expect(usersOf("--muted")).toEqual([
      ".sim-root .ctl { color }",
      ".sim-root h3 { color }",
      ".sim-root .vs { color }",
      ".sim-root .rnum em { color }",
      ".sim-root .rnum small { color }",
      ".sim-root .sdesc { color }",
      ".sim-root .glab .tk { color }",
      ".sim-root .zin { color }",
      ".sim-root .listhead span { color }",
      ".sim-root .rk { color }",
      ".sim-root .pc small { color }",
      ".sim-root .note { color }",
    ]);
  });
});

describe("M7-compare-50 届いていて変えない組と部品（§2.3.5）", () => {
  it("薄い文字 #5A6885: 白と 5.59:1、一覧の人のボタンの地 #F5F8FD と 5.26:1、注記とポップアップの地 #EEF2F9 で 4.98:1", () => {
    const muted = variable("--muted");
    expectRatios(
      [
        ["薄い文字／白", muted, WHITE],
        ["薄い文字／一覧の人のボタンの地", muted, rowGround()],
        ["薄い文字／選んでいる人のボタンの地", muted, selectedGround()],
        ["注記／ポップアップの地", color(".sim-root .note", "color"), popupGround()],
      ],
      [5.59, 5.26, 5.59, 4.98],
      TEXT,
    );
  });

  it("段階の濃い文字（段階の帯・一覧の札／地 1）: 高 5.12:1・中 4.65:1・低 5.60:1。白の上（件数・ゲージの名前・選んでいる人の %）は 6.08:1・5.33:1・7.16:1、一覧の人のボタンの地の上（%）は 5.71:1・5.00:1・6.72:1", () => {
    expect(usersOf("--zink")).toEqual([
      ".sim-root .slv { color }",
      ".sim-root .glab .nm { color }",
      ".sim-root .sk-sum span { color }",
      ".sim-root .pc { color }",
      ".sim-root .zbadge { color }",
    ]);
    for (const selector of [".sim-root .slv", ".sim-root .zbadge"]) {
      expect(decl(rules, selector, "background"), selector).toBe("var(--z1)");
    }
    const ink = (ground: string, back: (z: Zone) => Rgb): Pair[] =>
      ZONE_NAMES.map((z) => [`${z}の濃い文字／${ground}`, variable("--zink", ZONES[z]), back(z)]);
    expectRatios(
      ink("地 1", (z) => variable("--z1", ZONES[z])),
      [5.12, 4.65, 5.6],
      TEXT,
    );
    expectRatios(
      ink("白", () => WHITE),
      [6.08, 5.33, 7.16],
      TEXT,
    );
    expectRatios(ink("一覧の人のボタンの地", rowGround), [5.71, 5, 6.72], TEXT);
  });

  it("文字 #101C3A: 白（枠の見出し・氏名・軸の名前ほか）と 16.81:1、数の入力の中と一覧の人のボタンの地と 15.79:1、チップの地 1（特性名）と 14.15:1・14.69:1・13.17:1、右下のアイコンの色（幅の狭いチップで、いちばん長い特性名が重なる）と 12.19:1・12.66:1・10.66:1。説明の枠の 4 行 #334150 と白 10.43:1、ピンの白い文字と #101C3A 16.81:1", () => {
    const text = variable("--fg");
    expect(hexOf(text)).toBe("#101C3A");
    for (const [selector, property] of [
      [".sim-root", "color"],
      [".sim-root .howto h3", "color"],
      [".sim-root .chk", "color"],
      [".sim-root .rnum", "color"],
      [".sim-root .shead", "color"],
      [".sim-root .sdesc b", "color"],
      [".sim-root .alab", "fill"],
      [NUMBER, "color"],
      [ROW, "color"],
    ] as const) {
      expect(decl(rules, selector, property), selector).toBe("var(--fg)");
    }
    // 枠の見出し・2 人の行の氏名・特性名・一覧の氏名は色を指定せず、上の色を受け継ぐ
    for (const selector of [".ttl", ".who", ".tn", ".nm2 .n"]) {
      expect(findDecl(rules, `.sim-root ${selector}`, "color"), selector).toBeUndefined();
    }
    expectRatios(
      [
        ["文字／白", text, WHITE],
        ["入力の文字／入力欄の地", text, color(NUMBER, "background")],
        ["氏名／一覧の人のボタンの地", text, rowGround()],
        ...ZONE_NAMES.map((z): Pair => [`特性名／${z}の地 1`, text, variable("--z1", ZONES[z])]),
        ...ZONE_NAMES.map((z): Pair => [
          `特性名／${z}のアイコン`,
          text,
          color(".sim-root .bgi", "color", ZONES[z]),
        ]),
        ["説明の枠の 4 行／白", color(".sim-root .howto ul", "color"), WHITE],
        [
          "ピンの文字／ピンの地",
          color(".sim-root .pin b", "color"),
          color(".sim-root .pin b", "background"),
        ],
      ],
      [16.81, 15.79, 15.79, 14.15, 14.69, 13.17, 12.19, 12.66, 10.66, 10.43, 16.81],
      TEXT,
    );
  });

  it("本人の値 #1F4FD8: 白（レーダー）と 6.63:1、チップの地 1 と 5.58:1・5.79:1・5.19:1（高・中・低）", () => {
    const own = color(".sim-root .aval.a", "fill");
    const ownInChip = color(".sim-root .sc b.a", "color");
    expect([hexOf(own), hexOf(ownInChip)]).toEqual(["#1F4FD8", "#1F4FD8"]);
    expectRatios(
      [
        ["本人の値／白", own, WHITE],
        ...ZONE_NAMES.map((z): Pair => [
          `本人の値／${z}の地 1`,
          ownInChip,
          variable("--z1", ZONES[z]),
        ]),
      ],
      [6.63, 5.58, 5.79, 5.19],
      TEXT,
    );
  });

  it("文字の色を決める宣言（color と、SVG の文字の fill）は、上の組で比べたものだけ（組を落としていない）。閉じるボタンとチップのアイコンの色は、下の部品と K-49 の表の 5 で比べる", () => {
    const svgText = /\.(?:scale|alab|aval)(?![\w-])/;
    const setters = rules.flatMap((rule) =>
      rule.entries
        .filter(
          ([name]) =>
            name === "color" || (name === "fill" && rule.selectors.some((s) => svgText.test(s))),
        )
        .map(([, value]) => [solve(value, ZONES["高"]).toUpperCase(), value, keyOf(rule)] as const),
    );
    /** 変数（--fg・--muted・--zink）でなく、値か 1 か所だけの変数で決めるもの */
    const others = setters
      .filter(([, value]) => !/^var\(--(?:fg|muted|zink)\)$/.test(value))
      .map(([hex, , key]) => `${key} ${hex}`);
    expect(others).toEqual([
      ".sim-root .hero #FFFFFF",
      ".sim-root .eyebrow #C6D4FA", // .hero p の #DCE4FB に負ける（K-49 の表の 1）
      ".sim-root .hero p #DCE4FB",
      ".sim-root .close #FFFFFF",
      ".sim-root .howto ul #334150",
      ".sim-root .scale #5E6C88",
      ".sim-root .aval.a #1F4FD8",
      ".sim-root .aval.b #DA2D79",
      ".sim-root .pin b #FFFFFF",
      ".sim-root .bgi #C3E3D1",
      ".sim-root .lvp #FFFFFF",
      ".sim-root .sc b.a #1F4FD8",
      ".sim-root .sc b.b #BF2267",
      ".sim-root .sc span #4C5770",
    ]);
  });

  it("状態の規則（閉じるボタンと一覧の人のボタンのマウス、焦点、選んでいる人、背景の層の焦点）は、文字の色も不透明度も変えない（どの状態の比も、ふだんの文字の色と、その状態の地で計算できる）", () => {
    const states = rules.filter((rule) =>
      rule.selectors.some((s) => /:(?:hover|active|focus|disabled|checked)|\[aria-/.test(s)),
    );
    expect(states.map(keyOf)).toEqual([
      `${CLOSE}:hover`,
      ".sim-root input:focus-visible, .sim-root button:focus-visible",
      `${CLOSE}:focus-visible`,
      `${ROW}:hover`,
      SELECTED_ROW,
      ".sim-layer:focus-visible",
    ]);
    for (const rule of states) {
      for (const property of ["color", "fill", "opacity", "filter"]) {
        expect(rule.declarations.has(property), `${keyOf(rule)} ${property}`).toBe(false);
      }
    }
    expect(rules.filter((rule) => rule.declarations.has("opacity"))).toEqual([]);
  });

  it("部品（3:1）: 閉じるボタンの白いアイコンと地 #2A4CC4 7.17:1・マウスの地 #3A5FDA 5.48:1、チェックボックスの選んだときの色 #1F4FD8 と白 6.63:1、一覧の選んでいる人の枠 #1F4FD8 と、外と中の白 6.63:1・枠の外にかかる影 #D9E2F8 5.11:1", () => {
    const icon = color(CLOSE, "color");
    const checked = color('.sim-root input[type="checkbox"]', "accent-color");
    const selected = color(SELECTED_ROW, "border-color");
    expect([hexOf(icon), hexOf(checked), hexOf(selected)]).toEqual([
      "#FFFFFF",
      "#1F4FD8",
      "#1F4FD8",
    ]);
    expectRatios(
      [
        ["閉じるのアイコン／地", icon, color(CLOSE, "background")],
        ["閉じるのアイコン／マウスの地", icon, color(`${CLOSE}:hover`, "background")],
        ["チェックした色／白", checked, WHITE],
        ["選んでいる人の枠／外の白", selected, WHITE],
        ["選んでいる人の枠／中の地", selected, selectedGround()],
        ["選んでいる人の枠／影", selected, lineColor(SELECTED_ROW, "box-shadow")],
      ],
      [7.17, 5.48, 6.63, 6.63, 6.63, 5.11],
      PART,
    );
  });
});

describe("（ID なし）このテストの期待の色と比が、11-5 §2.3.5 の表と文の値と同じ", () => {
  const section = sectionBetween(SPEC, "\n#### 2.3.5 ", "\n#### 2.3.6 ");
  /** 見出しの文 heading の後ろの表の行（# の列が数の行。列は #・組・場所・参照元・アプリ・変数と規則） */
  function tableRows(heading: string): string[][] {
    const from = section.indexOf(heading);
    if (from < 0) throw new Error(`見つからない: ${heading}`);
    const lines = section.slice(from).split("\n");
    const first = lines.findIndex((line) => line.startsWith("|"));
    const end = lines.findIndex((line, i) => i > first && !line.startsWith("|"));
    return lines.slice(first + 2, end).map((line) => line.slice(2, -2).split(" | "));
  }
  const colorsIn = (cell: string) => cell.match(/#[0-9A-F]{6}/g) ?? [];
  const ratiosIn = (cell: string) => [...cell.matchAll(/(\d+\.\d{2}):1/g)].map((m) => Number(m[1]));

  it.each([
    ["K-49 で変えた組（参照元の色・比 → アプリの色・比）:", K49],
    ["K-50 で変えた組（参照元の色・比 → アプリの色・比）:", K50],
  ] as const)("「%s」の表のどの行も、アプリの色と比、変数・規則の列が同じ", (heading, table) => {
    const expected = Object.entries<ChangedRow>(table);
    const rows = tableRows(heading);
    expect(rows.map((cells) => cells[0])).toEqual(expected.map(([no]) => no));
    for (const [i, [no, row]] of expected.entries()) {
      const cells = rows[i] ?? [];
      expect(cells, no).toHaveLength(6);
      expect(colorsIn(cells[4] ?? "")[0], no).toBe(row.color);
      expect(ratiosIn(cells[4] ?? ""), no).toEqual(row.ratios);
      expect(cells[5], no).toBe(row.where);
    }
  });

  it("段階の色の表（高・中・低の、色・濃い文字・地 1・地 2・線・アイコン・札の文字）が、段階の変数を解いた値と同じ", () => {
    const columns = ["--zc", "--zink", "--z1", "--z2", "--zline", "--zicon", "--on-z"];
    for (const [name, zone] of [
      ["高（緑）", "高"],
      ["中（黄）", "中"],
      ["低（赤）", "低"],
    ] as const) {
      const row = section.split("\n").find((line) => line.startsWith(`| ${name} | `));
      expect(row?.slice(2, -2).split(" | ").slice(1), name).toEqual(
        columns.map((column) => hexOf(variable(column, ZONES[zone]))),
      );
    }
  });

  it("文の、参照元どおりの色と、届いていて変えない組と部品の比", () => {
    for (const phrase of [
      "文字 #101C3A、薄い文字 #5A6885、線 #DBE3F1、地 #EEF2F9、本人 #1F4FD8（塗り #C9D6F7）、相手 #E0508F（塗り #F7CFE1）",
      "段階の帯・札の中の #8A6500 と地 1 #FBEFCF（4.65:1）、段階の札「低」の白い文字と #D6303F（4.82:1）、注記 #5A6885 とポップアップの地 #EEF2F9（4.98:1）",
      "55% の色の上で、説明 6.76:1・題 8.58:1・焦点の枠 4.18:1",
      "地 2 の上の比は、4 が 5.27〜5.49:1、5 が 6.60〜6.88:1",
      "ほかの薄い文字（白の上で 5.59:1、一覧の行の地の上で 5.26:1）",
      "中・低の札（#2B1F00 と #D9A000 で 6.91:1、白い文字と #D6303F で 4.82:1）",
      "本人の値 #1F4FD8 は白と 6.63:1、軸の名前 #101C3A は白と 16.81:1 で届く",
      "閉じるボタンのアイコン（白と地 #2A4CC4 で 7.17:1、マウスの地 #3A5FDA で 5.48:1）",
      "選んだときの色 accent-color #1F4FD8 は白の上で 6.63:1",
      "一覧の選んでいる人の枠 #1F4FD8（外の白い枠の地・中のボタンの白と 6.63:1、枠の外にかかる影 #D9E2F8 と 5.11:1）",
    ]) {
      expect(section, phrase).toContain(phrase);
    }
    expect(["--accent-soft", "--pair-soft"].map((name) => hexOf(variable(name)))).toEqual([
      "#C9D6F7",
      "#F7CFE1",
    ]);
  });
});

// ---- 写しの確かめ（11-5 別表A）

/** 別表A の、本体（見出し「1.3 版…」より前のただ 1 つの css の塊）と、その見出しの次の、1.3 版で足した規則の塊（どちらもコメントを含む） */
const APPENDIX = (() => {
  const section = sectionBetween(SPEC, "\n## 別表A ", "\n## 別表B ");
  const heading = "\n### 1.3 版（PR-7.14）で足した規則（アプリ）\n";
  const at = section.indexOf(heading);
  if (at < 0) throw new Error(`見つからない: ${heading.trim()}`);
  const [body, ...others] = cssBlocksIn(section.slice(0, at));
  const [added, ...more] = cssBlocksIn(section.slice(at));
  if (body === undefined || added === undefined || others.length + more.length > 0) {
    throw new Error("別表A の css の塊の数が違う");
  }
  return { body, added };
})();
const BODY = parseCssRules(withoutComments(APPENDIX.body));
const ADDED = parseCssRules(withoutComments(APPENDIX.added));

/** 値の書き方をそろえる（sameValue に、小数の先頭の 0 を足す。prettier は .15s を 0.15s に、-.03em を -0.03em に書く） */
const writtenAlike = (value: string) =>
  sameValue(value).replace(
    /(^|[^\w.])(-?)\.(\d)/g,
    (_, before: string, sign: string, digit: string) => `${before}${sign}0.${digit}`,
  );
/** 規則を比べられる形に（宣言は書かれた順。同じ性質を 2 回書いたときも両方） */
const comparable = (rule: CssRule) => ({
  at: rule.at,
  selectors: rule.selectors,
  declarations: rule.entries.map(([name, value]) => [name, writtenAlike(value)]),
});
const notesIn = (css: string) => (css.match(/\/\*[\s\S]*?\*\//g) ?? []).map(normalizeCss);
/** 引用符の中の文字（書かれた順。注記の中は除く）。上の comparable は空白の数をそろえるので、書体の名前などは、書かれたまま比べる */
const quotedIn = (css: string) => withoutComments(css).match(/"[^"\n]*"/g) ?? [];

describe("（ID なし）別表A と 1.3 版の塊の写し", () => {
  it("設計書の側の読み取り: 本体は背景の層 .sim-layer から動きを減らす設定までの 135 の規則で、@media は 860px 以下・560px 以下・動きを減らす設定の 3 つ。1.3 版の塊は 8 つの規則", () => {
    expect(BODY).toHaveLength(135);
    expect([BODY.at(0), BODY.at(-1)].map((rule) => rule && keyOf(rule))).toEqual([
      ".sim-layer",
      "@media (prefers-reduced-motion: reduce) .sim-root, .sim-root *",
    ]);
    expect([...new Set(BODY.map((rule) => rule.at))]).toEqual([
      null,
      "@media (max-width: 860px)",
      "@media (max-width: 560px)",
      "@media (prefers-reduced-motion: reduce)",
    ]);
    expect(ADDED.map(keyOf)).toEqual([
      ".sim-layer",
      ".sim-dialog",
      ".sim-layer:focus-visible",
      ".sim-root .who i",
      ".sim-root .who i.a",
      ".sim-root .who i.b",
      ".sim-root .who, .sim-root .sdesc",
      ".sim-root .blend",
    ]);
  });

  it("ファイルの規則は、本体の 135 と 1.3 版の 8 を、この順でつないだものと同じ（セレクタ・@media・宣言の並びと値。引用符の中は 1 字も違わない）。ほかの規則は無い", () => {
    expect(rules.map(keyOf)).toEqual([...BODY, ...ADDED].map(keyOf));
    expect(rules.map(comparable)).toEqual([...BODY, ...ADDED].map(comparable));
    const quoted = quotedIn(readText(CSS_PATH));
    expect(quoted).toContain('"Sim Noto Sans JP"');
    expect(quoted).toEqual([...quotedIn(APPENDIX.body), ...quotedIn(APPENDIX.added)]);
  });

  it("本体の注記 26（K-49 と書いたもの 10、K-50 と書いたもの 6。参照元の値を残す）と 1.3 版の塊の注記が、同じ文で、書かれた順に残る。ほかの注記は、ファイルの先頭と、1.3 版の塊の前の 2 つだけ", () => {
    const body = notesIn(APPENDIX.body);
    const added = notesIn(APPENDIX.added);
    expect(body).toHaveLength(26);
    expect(body.filter((note) => note.includes("K-49"))).toHaveLength(10);
    expect(body.filter((note) => note.includes("K-50"))).toHaveLength(6);
    expect(added.length).toBeGreaterThan(0);
    const file = notesIn(readText(CSS_PATH));
    expect(file.slice(1, 1 + body.length)).toEqual(body);
    expect(file.slice(2 + body.length)).toEqual(added);
    expect(file[0]).toContain(CSS_PATH);
    expect(file[1 + body.length]).toContain("1.3 版（PR-7.14）で足した規則");
  });
});

describe("（ID なし）1.3 版で足した規則（11-5 別表A の 1.3 版の塊。§2.3.5・§2.3.6・§2.3.9）", () => {
  const LAYER = ".sim-layer";
  const LAYER_FOCUS = `${LAYER}:focus-visible`;
  const DIALOG = ".sim-dialog";
  const SIDE = ".sim-root .side";
  const NARROW = "@media (max-width: 860px)";
  const px = (value: string | undefined) => Number.parseFloat(value ?? "");
  /** 背景の層の内側の余白と、ポップアップの外側の余白の、上下（1 つ目の値）と左右（2 つ目の値） */
  const paddingOf = (list: readonly CssRule[]) => decl(list, LAYER, "padding").split(" ");
  const marginOf = (list: readonly CssRule[]) => decl(list, DIALOG, "margin").split(" ");

  it("一覧の枠（.side）は、背景の層の上から 16px の位置に留まる（§2.3.9）: position: sticky の top は、スクロールする箱（背景の層）の内側の余白を除いた範囲から測るので、層の上の余白 0 と top 16px の和。本体だけでは、余白の 50px が入って 66px になる", () => {
    const stuckAt = (list: readonly CssRule[]) =>
      px(paddingOf(list)[0]) + px(decl(list, SIDE, "top"));
    expect(decl(rules, SIDE, "position")).toBe("sticky");
    expect(decl(rules, SIDE, "top")).toBe("16px");
    expect(stuckAt(BODY)).toBe(66);
    expect(stuckAt(rules)).toBe(16);
    expect(sectionBetween(SPEC, "\n#### 2.3.9 ", "\n#### 2.3.10 ")).toContain(
      "一覧の枠を、背景の層の上から 16px の位置に留める（`position: sticky`。860px 以下は留めない）",
    );
  });

  it("ポップアップの上下の 50px と左右の 16px（§2.3.5）は、本体と同じ: 本体は層の内側の余白 50px 16px、1.3 版は層の左右の余白 16px と、ポップアップの外側の余白 50px auto（左右は中央のまま）", () => {
    const around = (list: readonly CssRule[]) => [
      px(paddingOf(list)[0]) + px(marginOf(list)[0]),
      px(paddingOf(list)[1]),
      marginOf(list)[1],
    ];
    expect(around(BODY)).toEqual([50, 16, "auto"]);
    expect(around(rules)).toEqual([50, 16, "auto"]);
    expect(decl(rules, DIALOG, "width")).toBe("min(1000px, 100%)");
  });

  it("画面の幅 860px 以下では、本体を 1 列にして、一覧の枠を留めない（§2.3.12）", () => {
    expect(decl(rules, SIDE, "position", NARROW)).toBe("static");
    expect(decl(rules, ".sim-root .main", "grid-template-columns", NARROW)).toBe("minmax(0, 1fr)");
  });

  it("留まる前提: スクロールするのは背景の層だけ（ポップアップは overflow: clip。hidden にすると、ポップアップがスクロールする箱になり、一覧の枠が留まらない）。背景の層に display を書かない（書くと、閉じた dialog が消えない）", () => {
    expect(decl(rules, LAYER, "overflow")).toBe("auto");
    expect(decl(rules, DIALOG, "overflow")).toBe("clip");
    for (const selector of [".sim-root", ".sim-root .wrap", ".sim-root .main"]) {
      expect(findDecl(rules, selector, "overflow"), selector).toBeUndefined();
    }
    const layerRules = rules.filter((rule) => rule.selectors.some((s) => s.startsWith(LAYER)));
    expect(layerRules.map(keyOf)).toEqual([LAYER, `${LAYER}::backdrop`, LAYER, LAYER_FOCUS]);
    expect(layerRules.some((rule) => rule.declarations.has("display"))).toBe(false);
  });

  it("背景の層の scroll-padding-block 5px は、焦点の枠が部品の外へはみ出す幅（線 3px と離す 2px）と同じ（キーボードで移った部品の焦点の枠が、層の上下の縁で切れない。§2.3.5）", () => {
    const focus = ".sim-root button:focus-visible";
    const reach = px(decl(rules, focus, "outline")) + px(decl(rules, focus, "outline-offset"));
    expect(reach).toBe(5);
    expect(decl(rules, LAYER, "scroll-padding-block")).toBe(`${reach}px`);
  });

  it("背景の層そのものに焦点が移ったときの枠: 3px solid #9CB4F2（ヘッダーの閉じるボタンと同じ色）を、線の太さの分だけ内側にずらし、画面全体を覆う層の縁の内側に描く。暗い背景（rgba(0,0,0,0.7)）を白に重ねた #4D4D4D と 4.12:1（後ろの画面が白でなければ、もっと暗い）。左右の線は、層の左右の余白 16px の中にある。管理画面に共通の枠（部品の 2px 外側・#3F8DA5）は画面の外に出て、色も 2.24:1 で届かない", () => {
    const outline = decl(rules, LAYER_FOCUS, "outline");
    expect(outline).toMatch(/^3px solid #/);
    expect(px(decl(rules, LAYER_FOCUS, "outline-offset"))).toBe(-px(outline));
    expect(px(outline)).toBeLessThan(px(paddingOf(rules)[1]));
    const ring = lineColor(LAYER_FOCUS, "outline");
    expect(hexOf(ring)).toBe("#9CB4F2");
    expect(ring).toEqual(color(`${CLOSE}:focus-visible`, "outline-color"));
    const dark = over(parseColor(decl(rules, `${LAYER}::backdrop`, "background")), WHITE);
    expect(hexOf(dark)).toBe("#4D4D4D");
    expectRatios([["層の焦点の枠／暗い背景", ring, dark]], [4.12], PART);

    const common = ":where(.admin-root, .adm-focus-scope) :focus-visible";
    const admin = parseCssRules(readCss("app/(admin)/admin.css"));
    expect(decl(admin, common, "outline")).toBe("2px solid #3f8da5");
    expect(decl(admin, common, "outline-offset")).toBe("2px");
    expect(round2(contrastRatio(solid("#3f8da5"), dark))).toBe(2.24);
    expect(compareSpecificity(specificity(LAYER_FOCUS), specificity(common))).toBeGreaterThan(0);
  });

  it("2 人の行の丸は、本人（i.a）が --accent #1F4FD8、相手（i.b）が --pair #E0508F（参照元の色のまま。§2.3.5）。本体の .who i は大きさと形だけを決める", () => {
    expect(decl(rules, ".sim-root .who i.a", "background")).toBe("var(--accent)");
    expect(decl(rules, ".sim-root .who i.b", "background")).toBe("var(--pair)");
    expect(hexOf(variable("--accent"))).toBe("#1F4FD8");
    expect(findDecl(BODY, ".sim-root .who i", "background")).toBeUndefined();
  });

  it("長い氏名のとき: 2 人の行（inline-flex）の丸は、氏名が折り返しても 12×12px のまま縮まない（flex: none）。2 人の行と、類似度のカードの説明は、空白の無い長い氏名（英字など）を途中で折り返す（overflow-wrap: anywhere。白い枠の外に出ない）", () => {
    const dot = ".sim-root .who i";
    expect(decl(rules, ".sim-root .who", "display")).toBe("inline-flex");
    expect([decl(rules, dot, "width"), decl(rules, dot, "height")]).toEqual(["12px", "12px"]);
    expect(decl(rules, dot, "flex")).toBe("none");
    for (const name of [".sim-root .who", ".sim-root .sdesc"]) {
      expect(decl(rules, name, "overflow-wrap"), name).toBe("anywhere");
    }
  });

  it("レーダーの本人と相手の多角形は乗算で混ぜ、まとまり .blend の isolation: isolate で、混ぜるのを 2 つの多角形の間だけにする（下の輪の色とは混ざらない。§2.3.6）", () => {
    for (const shape of [".sim-root .shape-a", ".sim-root .shape-b"]) {
      expect(decl(rules, shape, "mix-blend-mode"), shape).toBe("multiply");
    }
    expect(decl(rules, ".sim-root .blend", "isolation")).toBe("isolate");
  });
});

describe("（ID なし）ほかの画面と、管理画面の広い規則", () => {
  it("どの規則も .sim-layer・.sim-dialog・.sim-root から始まる（ポップアップの外の部品には当たらない）。@ で始まる指定は 3 つの @media だけ（@font-face・@keyframes・@import は無い）", () => {
    for (const selector of rules.flatMap((rule) => rule.selectors)) {
      expect(selector).toMatch(/^\.sim-(?:layer|dialog|root)(?![\w-])/);
    }
    expect(readCss(CSS_PATH).match(/@[\w-]+/g)).toEqual(["@media", "@media", "@media"]);
  });

  it("使う変数は、どれも .sim-root か、段階の 3 つのクラス（どのクラスにも同じ 7 つ）に定義がある", () => {
    const zoneNames = [".z-ok", ".z-yel", ".z-red"].map((zone) => [
      ...variablesOf(rules, `.sim-root ${zone}`).keys(),
    ]);
    expect(zoneNames[0]).toHaveLength(7);
    expect(zoneNames[1]).toEqual(zoneNames[0]);
    expect(zoneNames[2]).toEqual(zoneNames[0]);
    const defined = new Set([...ROOT_VARS.keys(), ...(zoneNames[0] ?? [])]);
    const used = [...readCss(CSS_PATH).matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] ?? "");
    expect(used.length).toBeGreaterThan(0);
    expect([...new Set(used)].filter((name) => !defined.has(name))).toEqual([]);
  });

  it("ポップアップの h2（題 30px・上 8px、枠の見出し 17px・余白 0）の大きさと余白は、今の .admin-root h2（16px・下 12px）より詳細度の高い指定で決める", () => {
    const admin = parseCssRules(readCss("app/(admin)/admin.css"));
    const broad = ".admin-root h2";
    expect(decl(admin, broad, "font-size")).toBe("16px");
    expect(decl(admin, broad, "margin")).toBe("0 0 12px");
    for (const [selector, fontSize, margin] of [
      [`${HERO} .title`, "30px", "8px 0 0"],
      [".sim-root .ttl", "17px", "0"],
    ] as const) {
      expect(
        compareSpecificity(specificity(selector), specificity(broad)),
        selector,
      ).toBeGreaterThan(0);
      expect(decl(rules, selector, "font-size"), selector).toBe(fontSize);
      expect(decl(rules, selector, "margin"), selector).toBe(margin);
    }
  });

  it("admin.css の、.admin-root のあとに要素の名前だけを書いた広い規則（ポップアップの中にも当たる）は、すべての要素の box-sizing（.sim-root と同じ値）と、h1・h2・a だけ。ポップアップに h1 と a は無い（§2.3.5）ので、確かめるのは h2 だけ（上のテスト）", () => {
    const admin = parseCssRules(readCss("app/(admin)/admin.css"));
    const broad = admin
      .flatMap((rule) => rule.selectors)
      .filter((selector) => /^\.admin-root (?:\*|[a-z][a-z0-9]*)(?:::[\w-]+)?$/.test(selector));
    expect(broad).toContain(".admin-root h2");
    // button・input・p などの規則が増えたら、ポップアップの見た目を確かめ直す
    const known = ["*", "*::before", "*::after", "h1", "h2", "a"].map((s) => `.admin-root ${s}`);
    expect(broad.filter((selector) => !known.includes(selector))).toEqual([]);
    expect(decl(admin, ".admin-root *", "box-sizing")).toBe("border-box");
    expect(decl(rules, ".sim-root *", "box-sizing")).toBe("border-box");
  });
});
