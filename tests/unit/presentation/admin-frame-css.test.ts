// M7-misc-45・46 の枠・お知らせ・アカウント画面・認証の画面の分（11-8 §2.2.5・§2.2.6・§2.3.2・§2.3.5・§2.3.6・§2.6・§2.7.2・§2.8〜§2.13・§5.1、
// 別表A〜別表D、11 総論 8.3 の配色の取り決め（14〜25））。CSS を読み、変数を解いて、§2.2.5 の K-49 の表の 1〜24（文字 4.5:1）と
// K-50 の表の 1〜7（部品 3:1。入力欄とリンクの欄の枠は外の地と中の地の両方と、選ばれている項目の内側の枠は外の白と中の地の両方と、外側の閉じる
// ボタンの焦点の枠は部品の縁に常に接する影を地に重ねた色と比べる）と、届いていて変えない組を WCAG 2 の式で計算する（axe が見ないマウス・
// 押下・訪れたあとの色と、axe が判定しないグラデーションと半透明の地の上の文字と、axe が調べない部品の 3:1 をここで確かめる）。半透明の地・影と
// 不透明度は下の地に重ね、各成分を四捨五入（0.5 は切り上げ）して 8 ビットにしてから計算する（over()。整数で計算する）。地がグラデーションの
// とき（お知らせの見出し帯と「閉じる」）は、両端と途中の色（位置を 0.1% 刻みにして 8 ビットに丸めた色。gradientColors()）で計算し、いちばん
// 低いところで確かめる。リンク（サイドメニューの項目・ログインと登録の下の行・「ログイン画面へ」）の 4 つの状態の色の指定が .admin-root a
// より強く、同じ詳細度の規則が状態の正しい順にあること、押せない状態が参照元の色で、マウス・押下の指定に勝つこと、4 つの欄のプレースホルダー、
// 焦点の枠（管理画面に共通の枠と同じ値を書く部品・何も書かない部品・参照元の規則の部品・内側に描くパスワードの表示の切り替えとお知らせの背景の
// 層）、項目の欄の余白（端の項目の焦点の枠が欄の縁で切れない形。§2.2.6）、お知らせのリードが見出し帯の右上の丸に重ならないことも確かめる。
// 同じ確かめを 2 つの CSS に当てる: 設計書の側（11-8 の別表A の本体（「## 別表A」と「## 別表B」の間の最初の css の塊）と、別表B の本体と
// その後ろの 1.5 版の塊、別表C・別表D の本体とその後ろの 1.3 版の塊）と、それを写す app/(admin)/admin.css（写しの照合は
// admin-frame-layout-css.test.ts・announcement-css.test.ts・account-auth-css.test.ts）。設計書の側では、このテストの期待の色と比が §2.2.5 の
// 表と文の値と同じことも確かめる
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  compareSpecificity,
  contrastRatio,
  cssBlocksIn,
  decl,
  findDecl,
  gradientColors,
  gradientEnds,
  hexOf,
  normalizeCss,
  over,
  parseColor,
  parseCssRules,
  readCss,
  resolveVars,
  round2,
  sectionBetween,
  specificity,
  variablesOf,
  withoutComments,
  type CssRule,
  type Rgb,
} from "./css-rules";
import { MENU_MEDIA } from "@/lib/presentation/admin-navigation";

const SPEC = readFileSync(
  fileURLToPath(
    new URL(
      "../../../docs/基本設計/11_参照元の更新/11-8_管理画面の枠・アカウント・お知らせ.md",
      import.meta.url,
    ),
  ),
  "utf8",
);

/** 節の css のコードの塊の規則（塊ごと。書かれた順） */
const specBlocks = (start: string, end: string): ReadonlyArray<readonly CssRule[]> =>
  cssBlocksIn(sectionBetween(SPEC, start, end)).map((css) => parseCssRules(withoutComments(css)));

/** 設計書の側: 別表A の本体（節の最初の塊）と、別表B の本体と 1.5 版の塊、別表C・別表D の本体と 1.3 版の塊（節の塊の全部） */
const SPEC_RULES: readonly CssRule[] = [
  ...(specBlocks("\n## 別表A ", "\n## 別表B ")[0] ?? []),
  ...specBlocks("\n## 別表B ", "\n## 別表C ").flat(),
  ...specBlocks("\n## 別表C ", "\n## 別表D ").flat(),
  ...specBlocks("\n## 別表D ", "\n## 改版履歴").flat(),
];
/** admin.css の側 */
const ADMIN_CSS_RULES: readonly CssRule[] = parseCssRules(readCss("app/(admin)/admin.css"));

/** 管理画面に共通の焦点の枠（§2.2.6・別表A の 1） */
const COMMON_FOCUS = ":where(.admin-root, .adm-focus-scope) :focus-visible";
const COMMON_RING = "2px solid #3f8da5";
/** 今の .admin-root a（#0B5CAD。残す。§3.16） */
const ADMIN_LINK = specificity(".admin-root a");
/** アカウント画面・認証の画面・再設定のポップアップ・招待のリンクの通知のクラス */
const SCREEN_CLASS = /\.(?:acc|auth|pwr|swal)-/;
/** 狭い表示の @media（上の帯の規則） */
const NARROW = `@media ${MENU_MEDIA.narrow}`;
const CURRENT = '.adm-nav__item[aria-current="page"]';

/** §2.2.5 の K-49 の表の 4・5 と K-50 の表の 6・7 の、変数とアプリの色と比（設計書の側で、表の行と同じことを確かめる） */
const K49_4 = { variable: "--adm-nav-current-text", color: "#347589", ratios: [4.59, 4.84] }; // 地 #E8F3F6・マウスの地 #F6F7FA
const K49_5 = { variable: "--adm-primary-text", color: "#377A8F", ratios: [4.51] }; // マウスの地 #F6F7FA
const K50_6 = { variable: "--adm-nav-current-line", color: "#4395AB", ratios: [3.43, 3.03, 3.2] }; // 白・印の地・マウスの地
const K50_7 = { variable: "--adm-menu-close-focus", color: "#2E6779", ratios: [3.01, 3.46] }; // #B2B3B6・#C0C0C0

/** §2.2.5 の表の行の「アプリ」の列の色と比（書かれた順）と、「変数・規則」の列 */
interface ColorRow {
  readonly colors: readonly [string, ...string[]];
  readonly ratios: readonly [number, ...number[]];
  readonly where: string;
}
/** K-49 の表の 1〜3・6〜11・24（アカウント画面と認証の画面の文字）と 12〜23（お知らせの文字） */
const K49 = {
  1: {
    colors: ["#397F94"],
    ratios: [4.53],
    where: "`--adm-primary-strong`（`.acc-root` の `--p`）",
  },
  // 基の色、ページの地に重ねた色、白に重ねた色
  2: {
    colors: ["#326F82", "#467D8E", "#477D8F"],
    ratios: [4.58, 4.57],
    where: "`--adm-primary-strong-hover`",
  },
  // 地と、ボタンごと不透明度 0.7 で白に重ねた色
  3: { colors: ["#1D414C", "#617A82"], ratios: [4.55], where: "`--adm-primary-strong-fade`" },
  6: { colors: ["#377A8F"], ratios: [4.58], where: "`--adm-primary-text`" },
  7: { colors: ["#767676"], ratios: [4.54], where: "`--adm-placeholder`" },
  8: { colors: ["#767676"], ratios: [4.54], where: "`--adm-placeholder`" },
  9: { colors: ["#767676"], ratios: [4.54], where: "`--adm-placeholder`" },
  10: { colors: ["#5D636F"], ratios: [5.38], where: "`.pwr-close`" }, // 地 #F1F2F3
  11: { colors: ["#5D636F"], ratios: [4.53], where: "`.pwr-close`" }, // マウス・押下の地 #DFDFDF
  // グラデーションの終わりの色。比は、終わりと、途中を含むいちばん低いところ
  12: { colors: ["#278379"], ratios: [4.56, 4.54], where: "`.ann-box--a .ann-close`" },
  // 地の始めと終わり、ボタンごと不透明度 0.7 で白に重ねた始めと終わり。比は、始め・終わり・途中を含むいちばん低いところ
  13: {
    colors: ["#283C62", "#14443F", "#697791", "#5B7C79"],
    ratios: [4.52, 4.56, 4.52],
    where: "`.ann-box--a .ann-close:hover`",
  },
  // グラデーションの始めの色（いちばん低いところ）と、E の札
  14: {
    colors: ["#198663"],
    ratios: [4.53],
    where: "`.ann-box--d .ann-close`・`.ann-box--e .ann-close`、`.ann-e .ann-bd`",
  },
  15: {
    colors: ["#0D4634", "#0A4838", "#567E71", "#547F74"],
    ratios: [4.55, 4.5, 4.5],
    where: "`.ann-box--d .ann-close:hover`・`.ann-box--e .ann-close:hover`",
  },
  16: { colors: ["#687888"], ratios: [4.53], where: "`.ann-footnote`" },
  // 帯の終わりの色。比は、途中を含むいちばん低いところで、リード（不透明度 0.95 の白）、見出し 2（白）
  17: { colors: ["#257E74"], ratios: [4.56, 4.85], where: "`.ann-a` の `--ai-2`" },
  // 帯の始めと終わりに重ねた色。比は、始め・終わり・右上の丸に重なるところを含むいちばん低いところ
  18: {
    colors: ["#5571A8", "#387D75"],
    ratios: [4.87, 4.82, 4.52],
    where: "`.ann-a .ann-badge`",
  },
  19: {
    colors: ["#5575B4", "#328279"],
    ratios: [4.58, 4.56, 4.5],
    where: "`.ann-a .ann-head::after`",
  },
  20: { colors: ["#23786E"], ratios: [4.53], where: "`.ann-a .ann-ht-k`" }, // 札の地 #E2F1EE
  // 帯の始めの色。比は、途中を含むいちばん低いところで、リード（#F3F9F7）、見出し 2（白）
  21: { colors: ["#17805F"], ratios: [4.59, 4.9], where: "`.ann-d` の `--ai-1`" },
  22: { colors: ["#29846A"], ratios: [4.56], where: "`.ann-d .ann-head::after`" },
  23: { colors: ["#3B836F"], ratios: [4.5], where: "`.ann-d .ann-badge`" },
  24: { colors: ["#E60000"], ratios: [4.56], where: "`.auth-reset__login` の押している間の規則" },
} as const satisfies Readonly<Record<number, ColorRow>>;
/** K-50 の表の 1〜5（同じ 2 つの画面の部品。比は枠の外の地、中の地の順） */
const K50 = {
  1: { colors: ["#7C90B9"], ratios: [3.04, 3.21], where: "`--adm-input-border`" },
  2: { colors: ["#949494"], ratios: [3.03], where: "`--adm-field-line`" },
  3: { colors: ["#7C93AF"], ratios: [3.16, 3.02], where: "`.acc-root` の `--line-ctl`" },
  4: { colors: ["#7C93AF"], ratios: [3.06, 3.02], where: "`.acc-root` の `--line-ctl`" },
  5: { colors: ["#949494"], ratios: [3.03], where: "`--adm-reveal-icon`" },
} as const satisfies Readonly<Record<number, ColorRow>>;

/** 値の書き方をそろえる（大文字小文字と空白） */
const compact = (text: string | undefined) => (text ?? "").toLowerCase().replace(/\s+/g, "");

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

/** 文字と地の組の並び（グラデーションの両端と途中）のうち、いちばん低いところの比が期待と同じで、文字の基準（4.5:1）に届く */
function expectLowest(
  label: string,
  pairs: ReadonlyArray<readonly [front: Rgb, back: Rgb]>,
  expected: number,
): void {
  const lowest = Math.min(...pairs.map(([front, back]) => contrastRatio(front, back)));
  expect(round2(lowest), label).toBe(expected);
  expect(lowest, label).toBeGreaterThanOrEqual(4.5);
}

/** margin・padding の 1〜4 つの値を [上, 右, 下, 左] の px に */
function boxSides(text: string): readonly [number, number, number, number] {
  const values = text.split(" ").map((part) => {
    const m = /^(-?\d+(?:\.\d+)?)(?:px)?$/.exec(part);
    if (m === null) throw new Error(`読めない長さ: ${part}`);
    return Number(m[1]);
  });
  const [top = 0, right = top, bottom = top, left = right] = values;
  return [top, right, bottom, left];
}

/** 規則（書かれた順）の宣言の値と色を読む。変数は varSelectors の規則のもので解く */
function cssReader(rules: readonly CssRule[], varSelectors: readonly string[]) {
  const vars: ReadonlyMap<string, string> = new Map(
    varSelectors.flatMap((selector) => [...variablesOf(rules, selector)]),
  );
  /** 宣言の値（var() を解く） */
  const value = (selector: string, property: string, at: string | null = null) =>
    resolveVars(decl(rules, selector, property, at), vars);
  /** 不透明の色（半透明なら失敗にする） */
  const solid = (text: string): Rgb => {
    const c = parseColor(resolveVars(text, vars));
    expect(c.alpha, text).toBe(1);
    return c.rgb;
  };
  const color = (selector: string, property: string, at: string | null = null) =>
    solid(value(selector, property, at));
  /** 規則の並び（@media の外） */
  const ruleIndex = (selector: string): number => {
    const index = rules.findIndex((r) => r.at === null && r.selectors.includes(selector));
    if (index < 0) throw new Error(`規則が無い: ${selector}`);
    return index;
  };
  /** 同じ要素に当たる 2 つの規則で、winner の指定が勝つ（詳細度が高いか、同じで後ろにある） */
  const expectWins = (winner: string, loser: string): void => {
    const order =
      compareSpecificity(specificity(winner), specificity(loser)) ||
      ruleIndex(winner) - ruleIndex(loser);
    expect(order, `${winner} が ${loser} に勝つ`).toBeGreaterThan(0);
  };
  return { vars, value, solid, color, ruleIndex, expectWins };
}

/**
 * 枠の CSS（規則を書かれた順に）に当てる M7-misc-45・46 の確かめ。規則と宣言は it の中で読む（無い規則は it で失敗にする）。
 * 変数は .admin-root のもので解く
 */
function frameCssChecks(rules: readonly CssRule[]): void {
  const { vars, value, solid, color, ruleIndex } = cssReader(rules, [".admin-root"]);
  /** box-shadow の値の中の rgba() の色（不透明度つき） */
  const shadowColor = (selector: string, at: string | null = null) => {
    const shadow = value(selector, "box-shadow", at);
    const m = /rgba\([^)]*\)/.exec(shadow);
    if (m === null) throw new Error(`影の色が無い: ${selector} { box-shadow: ${shadow} }`);
    return parseColor(m[0]);
  };
  /** サイドメニューの白 */
  const sidebarWhite = () => color(".adm-sidebar", "background");
  /** 選ばれている項目の地（印の地） */
  const currentBg = () => color(CURRENT, "background");
  /** 項目のマウス・押下の地（半透明の色をサイドメニューの白に重ねた色） */
  const hoverBg = () =>
    over(parseColor(value(".adm-nav__item:hover", "background")), sidebarWhite());
  const pageBg = () => color(".admin-root", "background");

  describe("M7-misc-45 K-49 の表の 4・5、項目のリンクの 4 つの状態の色、変数、届いていて変えない文字", () => {
    it(".admin-root の参照元の色の変数 10 個（K-49・K-50 で値を変えない）と、K-49・K-50 で足した色の変数 11 個（§2.2.1・§2.2.5、別表A の 1）", () => {
      const expected: Readonly<Record<string, string>> = {
        "--adm-primary": "#3F8DA5",
        "--adm-primary-contrast": "#FFFFFF",
        "--adm-primary-hover": "#5A5EB6",
        "--adm-text": "#4C4B4B",
        "--adm-destructive": "#DD0D0D",
        "--adm-surface": "#D5D5D5",
        "--adm-background": "#FFFFFF",
        "--adm-light-grey": "#F2F4F8",
        "--adm-dark": "#1A1A1A",
        "--adm-page-bg": "#F7F9FC",
        "--adm-primary-strong": "#397F94",
        "--adm-primary-strong-hover": "rgba(50, 111, 130, 0.9)",
        "--adm-primary-strong-fade": "#1D414C",
        "--adm-primary-text": "#377A8F",
        "--adm-nav-current-text": "#347589",
        "--adm-nav-current-line": "#4395AB",
        "--adm-menu-close-focus": "#2E6779",
        "--adm-input-border": "#7C90B9",
        "--adm-field-line": "#949494",
        "--adm-reveal-icon": "#949494",
        "--adm-placeholder": "#767676",
      };
      for (const [name, v] of Object.entries(expected)) {
        expect(compact(vars.get(name)), name).toBe(compact(v));
      }
      for (const row of [K49_4, K49_5, K50_6, K50_7]) {
        expect(compact(vars.get(row.variable)), row.variable).toBe(compact(row.color));
      }
    });

    it("K-49 の表の 4: 選ばれている項目の項目名は --adm-nav-current-text（#347589）で、印の地 #E8F3F6 と 4.59:1、マウス・押下の地（rgba(242, 244, 248, 0.7) をサイドメニューの白に重ねた #F6F7FA）と 4.84:1。選ばれている項目のマウス・押下の規則は項目名を同じ色にするだけで（地はほかの項目と同じマウス・押下の地）、.adm-nav__item:hover より詳細度が高い（参照元はマウスのときに項目名の色を変えない）", () => {
      expect(decl(rules, CURRENT, "color")).toBe(`var(${K49_4.variable})`);
      const text = color(CURRENT, "color");
      expect(hexOf(text)).toBe(K49_4.color);
      expect(hexOf(currentBg())).toBe("#E8F3F6");
      expect(hexOf(hoverBg())).toBe("#F6F7FA");
      for (const selector of [`${CURRENT}:hover`, `${CURRENT}:active`]) {
        expect(decl(rules, selector, "color"), selector).toBe(`var(${K49_4.variable})`);
        expect(findDecl(rules, selector, "background"), selector).toBeUndefined();
        expect(
          compareSpecificity(specificity(selector), specificity(".adm-nav__item:hover")),
          selector,
        ).toBeGreaterThan(0);
      }
      expectRatios(
        [
          ["4 選ばれている項目の項目名／印の地", text, currentBg(), K49_4.ratios[0]!],
          ["4 選ばれている項目の項目名／マウス・押下の地", text, hoverBg(), K49_4.ratios[1]!],
        ],
        4.5,
      );
    });

    it("K-49 の表の 5: 選ばれていない項目のマウス・押下の項目名は --adm-primary-text（#377A8F）で、マウス・押下の地 #F6F7FA と 4.51:1", () => {
      for (const selector of [".adm-nav__item:hover", ".adm-nav__item:active"]) {
        expect(decl(rules, selector, "color"), selector).toBe(`var(${K49_5.variable})`);
        expect(compact(decl(rules, selector, "background")), selector).toBe(
          "rgba(242,244,248,0.7)",
        );
      }
      const text = color(".adm-nav__item:hover", "color");
      expect(hexOf(text)).toBe(K49_5.color);
      expectRatios(
        [["5 マウス・押下の項目名／マウス・押下の地", text, hoverBg(), K49_5.ratios[0]!]],
        4.5,
      );
    });

    it("項目のリンクの 4 つの状態: ふだんと訪れたあとは #000000（サイドメニューの白と、重ねて出すメニューの板の白と 21.00:1。参照元は訪れたあとの色を分けない）。どの状態の指定も .admin-root a（0,1,1）より詳細度が高く、同じ詳細度（0,2,0）の規則は ふだん・訪れたあと → 選ばれている項目 → マウス・押下 の順、選ばれている項目のマウス・押下（0,3,0）はその後ろ", () => {
      for (const selector of [".adm-nav__item:link", ".adm-nav__item:visited"]) {
        expect(value(selector, "color").toUpperCase(), selector).toBe("#000000");
      }
      expect(hexOf(color(".adm-mobile-menu__panel", "background"))).toBe("#FFFFFF");
      expectRatios(
        [
          [
            "ふだん・訪れたあと／サイドメニューの白",
            color(".adm-nav__item:link", "color"),
            sidebarWhite(),
            21,
          ],
          [
            "ふだん・訪れたあと／板の白",
            color(".adm-nav__item:visited", "color"),
            color(".adm-mobile-menu__panel", "background"),
            21,
          ],
        ],
        4.5,
      );
      const states = [
        ".adm-nav__item:link",
        ".adm-nav__item:visited",
        CURRENT,
        ".adm-nav__item:hover",
        ".adm-nav__item:active",
      ];
      for (const selector of states) {
        expect(specificity(selector), selector).toEqual([0, 2, 0]);
      }
      for (const selector of [`${CURRENT}:hover`, `${CURRENT}:active`]) {
        expect(specificity(selector), selector).toEqual([0, 3, 0]);
      }
      for (const selector of [...states, `${CURRENT}:hover`, `${CURRENT}:active`]) {
        expect(compareSpecificity(specificity(selector), ADMIN_LINK), selector).toBeGreaterThan(0);
      }
      const plain = [ruleIndex(".adm-nav__item:link"), ruleIndex(".adm-nav__item:visited")];
      const current = ruleIndex(CURRENT);
      const hover = [ruleIndex(".adm-nav__item:hover"), ruleIndex(".adm-nav__item:active")];
      const currentHover = [ruleIndex(`${CURRENT}:hover`), ruleIndex(`${CURRENT}:active`)];
      expect(Math.max(...plain)).toBeLessThan(current);
      expect(current).toBeLessThan(Math.min(...hover));
      expect(Math.max(...hover)).toBeLessThan(Math.min(...currentHover));
    });

    it("届いていて変えない文字: ツールチップ #000000 と白（21.00:1）、利用停止の見出し #DD0D0D と標準のポップアップの白（5.08:1）と本文 #000000（21.00:1）、「ログアウト」#B42318 と白（6.57:1）とマウス・押下の地 #FDECEC（5.76:1。文字の色は変えない）、.admin-root の文字 var(--adm-text) とページの地 var(--adm-page-bg)（8.24:1）", () => {
      expect(decl(rules, ".admin-root", "color")).toBe("var(--adm-text)");
      expect(decl(rules, ".admin-root", "background")).toBe("var(--adm-page-bg)");
      for (const selector of [".acc-logout:hover", ".acc-logout:active"]) {
        expect(findDecl(rules, selector, "color"), selector).toBeUndefined();
        expect(value(selector, "background").toUpperCase(), selector).toBe("#FDECEC");
      }
      const logout = color(".acc-logout", "color");
      expect(hexOf(logout)).toBe("#B42318");
      expectRatios(
        [
          ["ツールチップ", color(".adm-tooltip", "color"), color(".adm-tooltip", "background"), 21],
          [
            "利用停止の見出し",
            color(".adm-suspended__title", "color"),
            color(".adm-popup-std", "background"),
            5.08,
          ],
          [
            "利用停止の本文",
            color(".adm-suspended__body", "color"),
            color(".adm-popup-std", "background"),
            21,
          ],
          ["ログアウト", logout, color(".acc-logout", "background"), 6.57],
          ["ログアウトのマウス・押下", logout, color(".acc-logout:hover", "background"), 5.76],
          ["ページの地の上の既定の文字", color(".admin-root", "color"), pageBg(), 8.24],
        ],
        4.5,
      );
    });

    it("文字のロゴの色は #3F8DA5（K-49 の対象外。参照元の主色のまま。§2.3.3）", () => {
      expect(value(".adm-logo", "color").toUpperCase()).toBe("#3F8DA5");
    });
  });

  describe("M7-misc-46 K-50 の表の 6・7、焦点の枠、項目の欄の余白、「ログアウト」の焦点、届いていて変えない部品", () => {
    it("K-50 の表の 6: 選ばれている項目の内側の 1px の枠（inset 0 0 0 1px var(--adm-nav-current-line)。#4395AB）が、サイドメニューの白と 3.43:1、印の地 #E8F3F6 と 3.03:1、マウス・押下の地 #F6F7FA と 3.20:1。マウス・押下の規則は枠を消さない", () => {
      expect(normalizeCss(decl(rules, CURRENT, "box-shadow"))).toBe(
        `inset 0 0 0 1px var(${K50_6.variable})`,
      );
      const line = solid(`var(${K50_6.variable})`);
      expect(hexOf(line)).toBe(K50_6.color);
      for (const selector of [
        ".adm-nav__item:hover",
        ".adm-nav__item:active",
        `${CURRENT}:hover`,
        `${CURRENT}:active`,
      ]) {
        expect(findDecl(rules, selector, "box-shadow"), selector).toBeUndefined();
      }
      expectRatios(
        [
          ["6 内側の枠／サイドメニューの白", line, sidebarWhite(), K50_6.ratios[0]!],
          ["6 内側の枠／印の地", line, currentBg(), K50_6.ratios[1]!],
          ["6 内側の枠／マウス・押下の地", line, hoverBg(), K50_6.ratios[2]!],
        ],
        3,
      );
    });

    it("K-50 の表の 7: 外側の閉じるボタンの焦点の枠（2px solid var(--adm-menu-close-focus)。#2E6779。外へ 2px）が、ページの地に上の帯の影・外側の部分の地・ボタンの影を順に重ねた #B2B3B6 と 3.01:1、上の帯の白に後ろの 2 つを重ねた #C0C0C0 と 3.46:1（共通の焦点の枠 #3F8DA5 では 1.80:1・2.07:1 で届かない）", () => {
      const focus = ".adm-mobile-menu__close:focus-visible";
      expect(normalizeCss(decl(rules, focus, "outline"))).toBe(`2px solid var(${K50_7.variable})`);
      expect(decl(rules, focus, "outline-offset")).toBe("2px");
      const ring = solid(`var(${K50_7.variable})`);
      expect(hexOf(ring)).toBe(K50_7.color);
      const barShadow = shadowColor(".adm-mobile-bar", NARROW);
      const exit = parseColor(value(".adm-mobile-menu__exit", "background"));
      const buttonShadow = shadowColor(".adm-mobile-menu__close");
      const onPage = [over(barShadow, pageBg())];
      onPage.push(over(exit, onPage[0]!));
      onPage.push(over(buttonShadow, onPage[1]!));
      expect(onPage.map(hexOf)).toEqual(["#ECEEF1", "#CDCED1", "#B2B3B6"]);
      const onBar = over(buttonShadow, over(exit, color(".adm-mobile-bar", "background", NARROW)));
      expect(hexOf(onBar)).toBe("#C0C0C0");
      expectRatios(
        [
          ["7 外側の閉じるボタンの焦点の枠／帯の下（#B2B3B6）", ring, onPage[2]!, K50_7.ratios[0]!],
          ["7 外側の閉じるボタンの焦点の枠／帯の上（#C0C0C0）", ring, onBar, K50_7.ratios[1]!],
        ],
        3,
      );
      const common = solid("#3F8DA5");
      expect(round2(contrastRatio(common, onPage[2]!))).toBe(1.8);
      expect(round2(contrastRatio(common, onBar))).toBe(2.07);
    });

    it("管理画面に共通の焦点の枠の規則（:where(.admin-root, .adm-focus-scope) :focus-visible。詳細度 0,1,0）がちょうど 1 つで 2px solid #3F8DA5・外へ 2px。項目・折りたたみのボタン・上の帯のメニューのボタン・板の閉じるボタンの :focus-visible も同じ値で、枠の部品の焦点の指定はこの 4 つと外側の閉じるボタンだけ。#3F8DA5 は白と 3.77:1、ページの地と 3.58:1、サイドメニューと上の帯の影をページの地に重ねた #ECEEF1 と 3.25:1", () => {
      const common = rules.filter((r) => r.selectors.includes(COMMON_FOCUS));
      expect(common).toHaveLength(1);
      expect(common[0]?.at).toBeNull();
      expect(value(COMMON_FOCUS, "outline").toLowerCase()).toBe(COMMON_RING);
      expect(value(COMMON_FOCUS, "outline-offset")).toBe("2px");
      expect(specificity(COMMON_FOCUS)).toEqual([0, 1, 0]);
      const sameAsCommon = [
        ".adm-nav__item:focus-visible",
        ".adm-sidebar__toggle:focus-visible",
        ".adm-mobile-bar__button:focus-visible",
        ".adm-mobile-menu__x:focus-visible",
      ];
      for (const selector of sameAsCommon) {
        expect(value(selector, "outline").toLowerCase(), selector).toBe(COMMON_RING);
        expect(value(selector, "outline-offset"), selector).toBe("2px");
      }
      const frameFocus = rules
        .flatMap((r) => r.selectors)
        .filter((s) => s.includes(".adm-") && s.includes(":focus") && s !== COMMON_FOCUS);
      expect(frameFocus.sort()).toEqual(
        [...sameAsCommon, ".adm-mobile-menu__close:focus-visible"].sort(),
      );
      const shadowOnPage = over(shadowColor(".adm-sidebar"), pageBg());
      expect(hexOf(shadowOnPage)).toBe("#ECEEF1");
      expect(hexOf(over(shadowColor(".adm-mobile-bar", NARROW), pageBg()))).toBe("#ECEEF1");
      const ring = solid("#3F8DA5");
      expectRatios(
        [
          ["共通の焦点の枠／サイドメニューの白", ring, sidebarWhite(), 3.77],
          ["共通の焦点の枠／ページの地", ring, pageBg(), 3.58],
          ["共通の焦点の枠／影をページの地に重ねた色", ring, shadowOnPage, 3.25],
        ],
        3,
      );
    });

    it("項目の欄（.adm-sidebar__menu）の外側の余白 4px 8px -4px と内側の余白 4px 8px: 上の和 8px・下の和 0（中身の位置は参照元の外側の余白 上 8px・下 0 のまま）で、上下の内側の余白 4px が項目の焦点の枠のはみ出す幅（線 2px と離す 2px）と同じ（§2.2.6）", () => {
      const margin = boxSides(decl(rules, ".adm-sidebar__menu", "margin"));
      const padding = boxSides(decl(rules, ".adm-sidebar__menu", "padding"));
      expect(margin).toEqual([4, 8, -4, 8]);
      expect(padding).toEqual([4, 8, 4, 8]);
      expect(margin[0] + padding[0]).toBe(8);
      expect(margin[2] + padding[2]).toBe(0);
      expect(decl(rules, ".adm-sidebar__menu", "overflow-y")).toBe("auto");
      const ringWidth = Number.parseFloat(decl(rules, ".adm-nav__item:focus-visible", "outline"));
      const ringOffset = Number.parseFloat(
        decl(rules, ".adm-nav__item:focus-visible", "outline-offset"),
      );
      expect([ringWidth, ringOffset]).toEqual([2, 2]);
      expect(padding[0]).toBe(ringWidth + ringOffset);
      expect(padding[2]).toBe(ringWidth + ringOffset);
    });

    it("「ログアウト」（.acc-logout とマウス・押下の規則）に焦点の枠の指定（outline）が無く、管理画面に共通の焦点の枠が効く（参照元に定めが無い。§2.2.6。利用停止の表示でも同じ）", () => {
      for (const selector of [".acc-logout", ".acc-logout:hover", ".acc-logout:active"]) {
        expect(ruleIndex(selector), selector).toBeGreaterThanOrEqual(0);
      }
      const outlined = rules
        .filter((r) => r.selectors.some((s) => s.includes(".acc-logout")))
        .flatMap((r) =>
          [...r.declarations.keys()]
            .filter((name) => name.startsWith("outline"))
            .map((name) => `${r.selectors.join(", ")} { ${name} }`),
        );
      expect(outlined).toEqual([]);
    });

    it("届いていて変えない部品（3:1）: ふだんの項目のアイコン #1A1A1A（17.40:1）、選ばれている項目のアイコン #3F8DA5 と印の地（3.34:1）、マウス・押下のアイコン #3F8DA5 とマウスの地（3.52:1）、折りたたみ・メニュー・板の閉じるボタンのアイコン #4C4B4B と白（8.69:1）と折りたたみのボタンのマウスの地 #F2F4F8（7.90:1）、外側の閉じるボタンのアイコン #1A1A1A とボタンの白（17.40:1。不透明度 0.7 のマウスのときは、上の帯の白に外側の部分の地を重ねた上で 6.84:1）、読み込み中の点 #3F8DA5 とページの地（3.58:1）", () => {
      for (const selector of [
        ".adm-sidebar__toggle",
        ".adm-mobile-bar__button",
        ".adm-mobile-menu__x",
      ]) {
        expect(value(selector, "background"), selector).toBe("transparent");
      }
      for (const selector of [
        ".adm-nav__item:hover .adm-nav__icon",
        ".adm-nav__item:active .adm-nav__icon",
      ]) {
        expect(value(selector, "color").toUpperCase(), selector).toBe("#3F8DA5");
      }
      const closeIcon = parseColor(value(".adm-mobile-menu__close", "color"));
      const closeButton = parseColor(value(".adm-mobile-menu__close", "background"));
      const hoverOpacity = Number(value(".adm-mobile-menu__close:hover", "opacity"));
      expect(hoverOpacity).toBe(0.7);
      const behind = over(
        parseColor(value(".adm-mobile-menu__exit", "background")),
        color(".adm-mobile-bar", "background", NARROW),
      );
      const hoverIcon = over(closeIcon, behind, hoverOpacity);
      const hoverButton = over(closeButton, behind, hoverOpacity);
      expect([behind, hoverIcon, hoverButton].map(hexOf)).toEqual([
        "#DDDDDD",
        "#555555",
        "#F5F5F5",
      ]);
      expectRatios(
        [
          ["ふだんの項目のアイコン／白", color(".adm-nav__icon", "color"), sidebarWhite(), 17.4],
          [
            "選ばれている項目のアイコン／印の地",
            color(`${CURRENT} .adm-nav__icon`, "color"),
            currentBg(),
            3.34,
          ],
          [
            "マウス・押下のアイコン／マウスの地",
            color(".adm-nav__item:hover .adm-nav__icon", "color"),
            hoverBg(),
            3.52,
          ],
          ["折りたたみのボタン／白", color(".adm-sidebar__toggle", "color"), sidebarWhite(), 8.69],
          [
            "折りたたみのボタン／マウスの地",
            color(".adm-sidebar__toggle", "color"),
            color(".adm-sidebar__toggle:hover", "background"),
            7.9,
          ],
          [
            "メニューのボタン／上の帯の白",
            color(".adm-mobile-bar__button", "color"),
            color(".adm-mobile-bar", "background", NARROW),
            8.69,
          ],
          [
            "板の閉じるボタン／板の白",
            color(".adm-mobile-menu__x", "color"),
            color(".adm-mobile-menu__panel", "background"),
            8.69,
          ],
          ["外側の閉じるボタン／ボタンの白", closeIcon.rgb, closeButton.rgb, 17.4],
          ["外側の閉じるボタンのマウス（不透明度 0.7）", hoverIcon, hoverButton, 6.84],
          [
            "読み込み中の点／地",
            color(".adm-roller span::after", "background"),
            color(".adm-loader", "background"),
            3.58,
          ],
        ],
        3,
      );
      expect(hexOf(color(".adm-loader", "background"))).toBe("#F7F9FC");
    });
  });
}

/** 焦点の枠を書いている規則を 1 行ずつの文に（セレクタごと。outline と outline-offset） */
const OUTLINES: readonly string[] = [
  // 参照元の規則（acc-app の .btn:focus-visible・input:focus-visible）。#1F2933 の枠はこの 2 つだけ
  ".acc-root .acc-btn:focus-visible { outline: 2px solid #1f2933; outline-offset: 2px }",
  ".acc-root input:focus-visible { outline: 2px solid #1f2933; outline-offset: 2px }",
  // 管理画面に共通の焦点の枠と同じ値
  ".acc-btn-primary:focus-visible { outline: 2px solid #3f8da5; outline-offset: 2px }",
  ".acc-btn-grey:focus-visible { outline: 2px solid #3f8da5; outline-offset: 2px }",
  ".auth-forgot:focus-visible { outline: 2px solid #3f8da5; outline-offset: 2px }",
  // 同じ色と太さで、ボタンの内側に描く
  ".auth-reveal:focus-visible { outline: 2px solid #3f8da5; outline-offset: -2px }",
  // 入力欄（枠・下線の色で焦点を示す。参照元の規則）
  ".acc-input:focus { outline: none }",
  ".auth-input:hover { outline: none }",
  ".auth-input:active { outline: none }",
  ".auth-input:focus { outline: none }",
  ".auth-reset__input:hover { outline: none }",
  ".auth-reset__input:active { outline: none }",
  ".auth-reset__input:focus { outline: none }",
  ".pwr-input:hover { outline: none }",
  ".pwr-input:focus { outline: none }",
  // 招待のリンクの通知の箱（参照元の .swal2-modal:focus）
  ".swal-modal:focus { outline: none }",
];

/**
 * アカウント画面・認証の画面・再設定のポップアップ・招待のリンクの通知の CSS（規則を書かれた順に）に当てる M7-misc-45・46 の確かめ。
 * 変数は .admin-root と .acc-root のもので解く
 */
function accountAuthCssChecks(rules: readonly CssRule[]): void {
  const { vars, value, solid, color, ruleIndex, expectWins } = cssReader(rules, [
    ".admin-root",
    ".acc-root",
  ]);
  /** border・outline の値の色（最後の語） */
  const lineColor = (selector: string, property: string) =>
    solid(value(selector, property).split(" ").at(-1) ?? "");
  const px = (selector: string, property: string) =>
    Number.parseFloat(decl(rules, selector, property));

  /** ページの地（アカウント画面と認証の画面） */
  const pageBg = () => color(".admin-root", "background");
  /** リンクのカードと管理者一覧の白、警告のカードの地、リンクの欄の中の地 */
  const linkCard = () => color(".acc-root .acc-card", "background");
  const warnCard = () => color(".acc-root .acc-card.acc-warn", "background");
  const linkField = () => color(".acc-root .acc-lk input", "background");
  /** ログイン情報のカード・確認のポップアップ・新しいパスワードのカード・再設定のポップアップ・通知の箱の白 */
  const profileCard = () => color(".acc-pcard", "background");
  const confirmBox = () => color(".adm-popup-std", "background");
  const resetCard = () => color(".auth-reset__card", "background");
  const resetPopup = () => color(".pwr-dialog", "background");
  const alertBox = () => color(".swal-modal", "background");
  /** ログイン・登録の入力欄の中の白 */
  const authField = () => color(".auth-input", "background");

  describe("M7-misc-45 アカウント画面と認証の画面の文字（K-49 の表の 1〜3・6〜11・24、押せない状態、届いていて変えない文字）", () => {
    it("比べる地: ページの地 #F7F9FC（認証の画面も同じ）、カード・ポップアップ・通知の箱・入力欄の白、警告のカード #FFFBF5、リンクの欄の中 #F9FAFB。ログイン情報の入力欄は地が透明で、カードの白の上", () => {
      expect([pageBg(), color(".auth-layout", "background")].map(hexOf)).toEqual([
        "#F7F9FC",
        "#F7F9FC",
      ]);
      const whites = [linkCard, profileCard, confirmBox, resetCard, resetPopup, alertBox];
      expect(new Set([...whites, authField].map((read) => hexOf(read())))).toEqual(
        new Set(["#FFFFFF"]),
      );
      for (const field of [".auth-reset__input", ".pwr-input"]) {
        expect(hexOf(color(field, "background")), field).toBe("#FFFFFF");
      }
      expect([warnCard(), linkField()].map(hexOf)).toEqual(["#FFFBF5", "#F9FAFB"]);
      expect(decl(rules, ".acc-input", "background")).toBe("transparent");
    });

    it("K-49 の表の 1: 白い文字の主のボタン 5 つ（コピー・「メールアドレスを変更」・「ログイン」「登録する」・再設定の「送信する」・新しいパスワードの「変更する」）の地は #397F94 で、白い文字と 4.53:1。コピーのボタンは .acc-root の --p（地と、同じ色の枠）、ほかの 4 つは --adm-primary-strong", () => {
      const [strong] = K49[1].colors;
      expect(compact(vars.get("--p"))).toBe(compact(strong));
      const copy = ".acc-root .acc-btn";
      expect(decl(rules, copy, "background")).toBe("var(--p)");
      expect(decl(rules, copy, "border")).toBe("1px solid var(--p)");
      const others = [".acc-btn-primary", ".auth-submit", ".pwr-send", ".auth-reset__submit"];
      for (const button of others) {
        expect(decl(rules, button, "background"), button).toBe("var(--adm-primary-strong)");
      }
      for (const button of [copy, ...others]) {
        const [text, back] = [color(button, "color"), color(button, "background")];
        expect([text, back].map(hexOf), button).toEqual(["#FFFFFF", strong]);
        expectRatios([[`1 ${button}`, text, back, K49[1].ratios[0]]], 4.5);
      }
    });

    it("K-49 の表の 2: 「ログイン」「登録する」「送信する」のマウス・押下の地は --adm-primary-strong-hover（rgba(50, 111, 130, 0.9)。基の色 #326F82）で、ページの地に重ねて #467D8E（白い文字と 4.58:1）、白に重ねて #477D8F（4.57:1）。文字の色は変えない", () => {
      const [base, onPage, onWhite] = K49[2].colors;
      for (const [button, back, blended, ratio] of [
        [".auth-submit", pageBg(), onPage, K49[2].ratios[0]],
        [".pwr-send", resetPopup(), onWhite, K49[2].ratios[1]],
      ] as const) {
        for (const state of [`${button}:hover`, `${button}:active`]) {
          expect(decl(rules, state, "background"), state).toBe("var(--adm-primary-strong-hover)");
          expect(findDecl(rules, state, "color"), state).toBeUndefined();
          const hover = parseColor(value(state, "background"));
          expect([hexOf(hover.rgb), hover.alpha], state).toEqual([base, 0.9]);
          expect(hexOf(over(hover, back)), state).toBe(blended);
          expectRatios([[`2 ${state}`, color(button, "color"), over(hover, back), ratio]], 4.5);
        }
      }
    });

    it("K-49 の表の 3: 新しいパスワードの「変更する」はマウスを載せるとボタンごと不透明度 0.7 で、地は --adm-primary-strong-fade（#1D414C）。カードの白に重ねて #617A82 で、白い文字と 4.55:1（ふだんの地のままだと 4.5:1 に届かない）", () => {
      const hover = ".auth-reset__submit:hover";
      const [fade, blended] = K49[3].colors;
      expect(decl(rules, hover, "opacity")).toBe("0.7");
      expect(decl(rules, hover, "background")).toBe("var(--adm-primary-strong-fade)");
      expect(findDecl(rules, hover, "color")).toBeUndefined();
      expect(hexOf(color(hover, "background"))).toBe(fade);
      const onCard = (text: string) =>
        over(parseColor(text), resetCard(), Number(decl(rules, hover, "opacity")));
      const text = onCard(value(".auth-reset__submit", "color"));
      const back = onCard(value(hover, "background"));
      expect([text, back].map(hexOf)).toEqual(["#FFFFFF", blended]);
      expectRatios([["3 「変更する」のマウス", text, back, K49[3].ratios[0]]], 4.5);
      const usual = onCard(value(".auth-reset__submit", "background"));
      expect(contrastRatio(text, usual)).toBeLessThan(4.5);
    });

    it("K-49 の表の 6: 下の行のリンク（.auth-switch a）は、ふだん・訪れたあと・マウスを載せたとき・押している間のどれも --adm-primary-text（#377A8F）で、ページの地と 4.58:1。どの指定も .admin-root a（0,1,1）より詳細度が高い。下線はマウスを載せたときだけ", () => {
      const states = [":link", ":visited", ":hover", ":active"].map(
        (state) => `.auth-switch a${state}`,
      );
      for (const state of states) {
        expect(decl(rules, state, "color"), state).toBe("var(--adm-primary-text)");
        expect(hexOf(color(state, "color")), state).toBe(K49[6].colors[0]);
        expect(compareSpecificity(specificity(state), ADMIN_LINK), state).toBeGreaterThan(0);
        expectRatios([[`6 ${state}`, color(state, "color"), pageBg(), K49[6].ratios[0]]], 4.5);
      }
      expect(decl(rules, ".auth-switch a", "text-decoration")).toBe("none");
      const underlined = rules
        .filter((r) => r.declarations.get("text-decoration") === "underline")
        .flatMap((r) => r.selectors)
        .filter((selector) => selector.startsWith(".auth-switch"));
      expect(underlined).toEqual([".auth-switch a:hover"]);
    });

    it("K-49 の表の 7〜9: 4 つの欄（ログイン・登録、再設定のポップアップ、新しいパスワード、ログイン情報）の ::placeholder は、不透明の色 --adm-placeholder（#767676）と opacity: 1 で、欄の白と 4.54:1。ほかに ::placeholder の規則は無い", () => {
      const fields = [
        [".auth-input", authField(), K49[7]],
        [".pwr-input", color(".pwr-input", "background"), K49[8]],
        [".auth-reset__input", color(".auth-reset__input", "background"), K49[8]],
        [".acc-input", profileCard(), K49[9]],
      ] as const;
      for (const [field, back, row] of fields) {
        const placeholder = `${field}::placeholder`;
        expect(decl(rules, placeholder, "color"), placeholder).toBe("var(--adm-placeholder)");
        expect(decl(rules, placeholder, "opacity"), placeholder).toBe("1");
        const text = color(placeholder, "color");
        expect(hexOf(text), placeholder).toBe(row.colors[0]);
        expectRatios([[`7〜9 ${placeholder}`, text, back, row.ratios[0]]], 4.5);
      }
      const all = rules
        .flatMap((r) => r.selectors)
        .filter((selector) => SCREEN_CLASS.test(selector) && selector.includes("::placeholder"));
      expect(all.sort()).toEqual(fields.map(([field]) => `${field}::placeholder`).sort());
    });

    it("K-49 の表の 10・11: 再設定の「閉じる」の文字は #5D636F で、地 #F1F2F3 と 5.38:1、マウス・押下の地 #DFDFDF と 4.53:1。マウス・押下の規則は文字の色を変えない（参照元どおり、どちらの地の上でも届く 1 つの色）", () => {
      const text = color(".pwr-close", "color");
      expect(hexOf(text)).toBe(K49[10].colors[0]);
      expect(hexOf(text)).toBe(K49[11].colors[0]);
      expect(hexOf(color(".pwr-close", "background"))).toBe("#F1F2F3");
      expectRatios(
        [["10 「閉じる」", text, color(".pwr-close", "background"), K49[10].ratios[0]]],
        4.5,
      );
      for (const state of [".pwr-close:hover", ".pwr-close:active"]) {
        expect(findDecl(rules, state, "color"), state).toBeUndefined();
        expect(hexOf(color(state, "background")), state).toBe("#DFDFDF");
        expectRatios([[`11 ${state}`, text, color(state, "background"), K49[11].ratios[0]]], 4.5);
      }
    });

    it("K-49 の表の 24: 「ログイン画面へ」（.auth-reset__login）はブラウザの既定のリンクの見た目を明示する。ふだんとそのマウス #0000EE（ページの地と 8.91:1）、訪れたあととそのマウス #551A8B（10.44:1）、押している間 #E60000（4.56:1。既定の #FF0000 から）、下線。どの指定も .admin-root a より詳細度が高く、押している間の指定がマウスの指定に勝つ", () => {
      const link = ".auth-reset__login";
      for (const [states, hex, ratio] of [
        [[":link", ":link:hover"], "#0000EE", 8.91],
        [[":visited", ":visited:hover"], "#551A8B", 10.44],
        [[":link:active", ":visited:active"], K49[24].colors[0], K49[24].ratios[0]],
      ] as const) {
        for (const state of states.map((suffix) => `${link}${suffix}`)) {
          expect(hexOf(color(state, "color")), state).toBe(hex);
          expect(compareSpecificity(specificity(state), ADMIN_LINK), state).toBeGreaterThan(0);
          expectRatios([[`24 ${state}`, color(state, "color"), pageBg(), ratio]], 4.5);
        }
      }
      for (const base of [`${link}:link`, `${link}:visited`]) {
        expect(decl(rules, base, "text-decoration"), base).toBe("underline");
        expectWins(`${base}:hover`, base);
        expectWins(`${base}:active`, `${base}:hover`);
      }
    });

    it("押せない状態は参照元の色（K-49 の対象外）で、マウス・押下の指定に勝つ: 「メールアドレスを変更」と新しいパスワードの「変更する」は地 --adm-primary（#3F8DA5）と不透明度 0.6、「ログイン」「登録する」「送信する」は地 rgba(63, 141, 165, 0.1) と文字 #3F8DA5", () => {
      const disabled = (button: string) => `${button}[aria-disabled="true"]`;
      for (const button of [".acc-btn-primary", ".auth-reset__submit"]) {
        expect(decl(rules, disabled(button), "background"), button).toBe("var(--adm-primary)");
        expect(hexOf(color(disabled(button), "background")), button).toBe("#3F8DA5");
        expect(decl(rules, disabled(button), "opacity"), button).toBe("0.6");
      }
      for (const button of [".auth-submit", ".pwr-send"]) {
        expect(compact(decl(rules, disabled(button), "background")), button).toBe(
          "rgba(63,141,165,0.1)",
        );
        expect(hexOf(color(disabled(button), "color")), button).toBe("#3F8DA5");
      }
      for (const state of [
        ".acc-btn-primary:hover",
        ".acc-btn-primary:active",
        ".auth-reset__submit:hover",
        ".auth-submit:hover",
        ".auth-submit:active",
        ".pwr-send:hover",
        ".pwr-send:active",
      ]) {
        expectWins(disabled(state.replace(/:\w+$/, "")), state);
      }
    });

    it("マウス・押下・焦点と、「コピーしました」・管理者追加のコピーの規則で、文字の色か不透明度を変えるのは、下の行のリンク・「ログイン画面へ」・新しいパスワードの「変更する」だけ（ほかの部品の比は、ふだんの文字の色と、その状態の地で計算できる）", () => {
      const states = rules
        .filter((r) => r.declarations.has("color") || r.declarations.has("opacity"))
        .flatMap((r) => r.selectors)
        .filter((selector) => SCREEN_CLASS.test(selector))
        .filter((selector) => /:(?:hover|active|focus)|\.acc-(?:done|amber)/.test(selector));
      expect(states.sort()).toEqual(
        [
          ".auth-switch a:hover",
          ".auth-switch a:active",
          ".auth-reset__login:link:hover",
          ".auth-reset__login:visited:hover",
          ".auth-reset__login:link:active",
          ".auth-reset__login:visited:active",
          ".auth-reset__submit:hover",
        ].sort(),
      );
    });

    it("届いていて変えない文字（アカウント画面）: コピーのマウス・「コピーしました」・管理者追加のコピー、「メールアドレスを変更」のマウス・押下、札と「リンクを作り直す」、見出し・説明・太字、チップ、リンクの欄の文字、灰色のボタン、確認のポップアップ、一覧の表、ログイン情報の文字", () => {
      const copy = ".acc-root .acc-btn";
      const white = color(copy, "color");
      // 見出し 1・カードの見出し・「ログイン情報」は色を指定せず、.acc-root の文字 var(--ink) を受け継ぐ
      for (const heading of [".acc-ph h1", ".acc-card h2", ".acc-sec"]) {
        expect(findDecl(rules, `.acc-root ${heading}`, "color"), heading).toBeUndefined();
      }
      const ink = color(".acc-root", "color");
      const lead = color(".acc-root .acc-card .acc-d", "color");
      const rotate = color(".acc-root .acc-rotate", "color");
      const primary = color(".acc-btn-primary", "color");
      const grey = color(".acc-btn-grey", "color");
      const cancel = color(".acc-confirm__cancel", "color");
      const ok = color(".acc-confirm__ok", "color");
      expectRatios(
        [
          ["コピーのマウス", white, color(`${copy}:hover`, "background"), 5.64],
          ["「コピーしました」", white, color(`${copy}.acc-done`, "background"), 4.91],
          ["管理者追加のコピー", white, color(`${copy}.acc-amber`, "background"), 5.02],
          ["同 マウス", white, color(`${copy}.acc-amber:hover`, "background"), 7.09],
          [
            "「メールアドレスを変更」のマウス",
            primary,
            color(".acc-btn-primary:hover", "background"),
            5.66,
          ],
          ["同 押下", primary, color(".acc-btn-primary:active", "background"), 5.66],
          [
            "札「回答者には送らない」",
            color(".acc-root .acc-tag", "color"),
            color(".acc-root .acc-tag", "background"),
            4.62,
          ],
          ["「リンクを作り直す」", rotate, color(".acc-root .acc-rotate", "background"), 5.02],
          ["同 マウス", rotate, color(".acc-root .acc-rotate:hover", "background"), 4.62],
          [
            "警告のカードの説明の太字",
            color(".acc-root .acc-card.acc-warn .acc-d b", "color"),
            warnCard(),
            4.87,
          ],
          ["見出し 1・見出し 2／ページの地", ink, pageBg(), 13.99],
          ["カードの見出し／白", ink, linkCard(), 14.76],
          ["カードの見出し／警告のカードの地", ink, warnCard(), 14.31],
          ["見出し 1 の説明", color(".acc-root .acc-ph p", "color"), pageBg(), 5.16],
          ["見出し 2 の説明", color(".acc-root .acc-sd", "color"), pageBg(), 5.16],
          ["カードの説明／白", lead, linkCard(), 5.44],
          ["カードの説明／警告のカードの地", lead, warnCard(), 5.28],
          ["「結果を見られる人：」", color(".acc-root .acc-who", "color"), linkCard(), 5.44],
          [
            "チップ",
            color(".acc-root .acc-chip", "color"),
            color(".acc-root .acc-chip", "background"),
            8.41,
          ],
          ["リンクの欄の文字", color(".acc-root .acc-lk input", "color"), linkField(), 9.06],
          ["一覧の見出しの行", color(".acc-root .acc-admins th", "color"), linkCard(), 5.44],
          ["一覧の行", color(".acc-root .acc-admins td", "color"), linkCard(), 14.76],
          ["ログイン情報のラベル", color(".acc-label", "color"), profileCard(), 21],
          ["ログイン情報の小見出し", color(".acc-ctitle", "color"), profileCard(), 17.4],
          ["ログイン情報の入力", color(".acc-input", "color"), profileCard(), 8.69],
          ["「変更する」", grey, color(".acc-btn-grey", "background"), 7.9],
          ["同 マウス", grey, color(".acc-btn-grey:hover", "background"), 6.52],
          ["同 押下", grey, color(".acc-btn-grey:active", "background"), 6.52],
          ["確認の見出し", color(".acc-confirm h2", "color"), confirmBox(), 17.4],
          ["確認の本文", color(".acc-confirm p", "color"), confirmBox(), 8.69],
          ["確認の「キャンセル」", cancel, color(".acc-confirm__cancel", "background"), 7.9],
          ["同 マウス", cancel, color(".acc-confirm__cancel:hover", "background"), 6.52],
          ["確認の「作り直す」", ok, color(".acc-confirm__ok", "background"), 5.02],
          ["同 マウス", ok, color(".acc-confirm__ok:hover", "background"), 7.09],
        ],
        4.5,
      );
      // 「コピーしました」の地は、カード 3 のふだんの地と、カード 1・2 のマウスの地に勝つ。カード 3 にマウスを載せている間は
      // #92400E のまま（参照元の規則の形）
      expectWins(`${copy}.acc-done`, `${copy}.acc-amber`);
      expectWins(`${copy}.acc-done`, `${copy}:hover`);
      expectWins(`${copy}.acc-amber:hover`, `${copy}.acc-done`);
    });

    it("届いていて変えない文字（認証の画面・再設定のポップアップ・通知）: 見出しと下の行・入力の文字 #4C4B4B（ページの地と 8.24:1、白と 8.69:1）、「パスワードを忘れた方はこちら」rgba(37, 37, 37, 0.8)（ページの地に重ねて #4F4F50。7.76:1）、通知の見出し #595959（7.00:1）と本文 #545454（7.57:1）", () => {
      const forgot = over(parseColor(value(".auth-forgot", "color")), pageBg());
      expect(hexOf(forgot)).toBe("#4F4F50");
      // 新しいパスワードのラベルと、カードの代わりに出す文は色を指定せず、.auth-layout の文字を受け継ぐ
      expect(findDecl(rules, ".auth-reset__label", "color")).toBeUndefined();
      const inherited = color(".auth-layout", "color");
      expectRatios(
        [
          ["ログイン・登録の見出し", color(".auth-title", "color"), pageBg(), 8.24],
          ["下の行", color(".auth-switch", "color"), pageBg(), 8.24],
          ["新しいパスワードの見出し", color(".auth-reset__title", "color"), pageBg(), 8.24],
          ["カードの代わりに出す文", inherited, pageBg(), 8.24],
          ["新しいパスワードのラベル", inherited, resetCard(), 8.69],
          ["ログイン・登録の入力", color(".auth-input", "color"), authField(), 8.69],
          [
            "新しいパスワードの入力",
            color(".auth-reset__input", "color"),
            color(".auth-reset__input", "background"),
            8.69,
          ],
          ["再設定の見出し", color(".pwr-title", "color"), resetPopup(), 8.69],
          ["再設定の本文", color(".pwr-text", "color"), resetPopup(), 8.69],
          ["再設定の入力", color(".pwr-input", "color"), color(".pwr-input", "background"), 8.69],
          ["「パスワードを忘れた方はこちら」", forgot, pageBg(), 7.76],
          ["通知の見出し", color(".swal-title", "color"), alertBox(), 7],
          ["通知の本文", color(".swal-content", "color"), alertBox(), 7.57],
        ],
        4.5,
      );
    });
  });

  describe("M7-misc-46 アカウント画面と認証の画面の部品（K-50 の表の 1〜5、焦点の枠、届いていて変えない部品）", () => {
    it("K-50 の表の 1: ログイン・登録の入力欄の枠は --adm-input-border（#7C90B9）で、外のページの地と 3.04:1、中の白と 3.21:1", () => {
      expect(decl(rules, ".auth-input", "border")).toBe("1px solid var(--adm-input-border)");
      const line = lineColor(".auth-input", "border");
      expect(hexOf(line)).toBe(K50[1].colors[0]);
      expectRatios(
        [
          ["1 欄の枠／ページの地", line, pageBg(), K50[1].ratios[0]],
          ["1 欄の枠／中の白", line, authField(), K50[1].ratios[1]],
        ],
        3,
      );
    });

    it("K-50 の表の 2: ログイン情報の入力欄の下線と、再設定のポップアップ・新しいパスワードの欄の枠は --adm-field-line（#949494）で、外のカード・ポップアップの白と中の白のどちらとも 3.03:1", () => {
      for (const [field, property, outside, inside] of [
        [".acc-input", "border-bottom", profileCard(), profileCard()],
        [".pwr-input", "border", resetPopup(), color(".pwr-input", "background")],
        [".auth-reset__input", "border", resetCard(), color(".auth-reset__input", "background")],
      ] as const) {
        expect(decl(rules, field, property), field).toBe("1px solid var(--adm-field-line)");
        const line = lineColor(field, property);
        expect(hexOf(line), field).toBe(K50[2].colors[0]);
        expectRatios(
          [
            [`2 ${field}／外の白`, line, outside, K50[2].ratios[0]],
            [`2 ${field}／中の白`, line, inside, K50[2].ratios[0]],
          ],
          3,
        );
      }
    });

    it("K-50 の表の 3・4: リンクの欄 3 つの枠は .acc-root の --line-ctl（#7C93AF）で、カードの白と 3.16:1、警告のカードの地と 3.06:1、欄の中の地 #F9FAFB と 3.02:1。カードの枠と表の線は参照元の #E3E8EE のまま", () => {
      const field = ".acc-root .acc-lk input";
      expect(decl(rules, field, "border")).toBe("1px solid var(--line-ctl)");
      const line = lineColor(field, "border");
      expect(hexOf(line)).toBe(K50[3].colors[0]);
      expect(hexOf(line)).toBe(K50[4].colors[0]);
      expectRatios(
        [
          ["3 リンクの欄の枠／カードの白", line, linkCard(), K50[3].ratios[0]],
          ["3 リンクの欄の枠／中の地", line, linkField(), K50[3].ratios[1]],
          ["4 リンクの欄の枠／警告のカードの地", line, warnCard(), K50[4].ratios[0]],
          ["4 リンクの欄の枠／中の地", line, linkField(), K50[4].ratios[1]],
        ],
        3,
      );
      const borders = rules
        .filter((r) => r.selectors.includes(field))
        .flatMap((r) => r.entries.filter(([name]) => name.startsWith("border")));
      expect(borders.map(([name]) => name)).toEqual(["border", "border-radius"]);
      expect(hexOf(lineColor(".acc-root .acc-card", "border"))).toBe("#E3E8EE");
      expect(hexOf(lineColor(".acc-root .acc-admins td", "border-top"))).toBe("#E3E8EE");
    });

    it("K-50 の表の 5: パスワードの表示の切り替え（アイコンだけのボタン。地は透明）は --adm-reveal-icon（#949494）で、欄の白と 3.03:1。状態で色を変える規則は無い", () => {
      const button = ".auth-reveal";
      expect(decl(rules, button, "color")).toBe("var(--adm-reveal-icon)");
      expect(decl(rules, button, "background")).toBe("transparent");
      const icon = color(button, "color");
      expect(hexOf(icon)).toBe(K50[5].colors[0]);
      expectRatios([["5 切り替えのアイコン／欄の白", icon, authField(), K50[5].ratios[0]]], 3);
      const colored = rules
        .filter((r) => r.declarations.has("color"))
        .flatMap((r) => r.selectors)
        .filter((selector) => selector.includes(button));
      expect(colored).toEqual([button]);
    });

    it("パスワードの表示の切り替えの焦点の枠: 2px solid #3F8DA5 をボタンの内側に描く（outline-offset: -2px。線の外の縁がボタンの縁に重なる）。ボタン 40×40px は欄（高さ 45px。1px の枠を含む）の上下の中央なので、線と欄の枠 #7C90B9 の間に欄の白が 1.5px 残る。線は欄の白と 3.77:1（§2.11.4）", () => {
      const [button, field] = [".auth-reveal", ".auth-input"];
      const focus = `${button}:focus-visible`;
      expect(value(focus, "outline").toLowerCase()).toBe(COMMON_RING);
      expect(decl(rules, focus, "outline-offset")).toBe("-2px");
      const outerEdge = px(focus, "outline") + px(focus, "outline-offset");
      expect(outerEdge).toBe(0);
      expect([px(button, "width"), px(button, "height")]).toEqual([40, 40]);
      expect(decl(rules, button, "top")).toBe("50%");
      expect(decl(rules, button, "transform")).toBe("translateY(-50%)");
      expect(decl(rules, field, "box-sizing")).toBe("border-box");
      expect([px(field, "height"), px(field, "border")]).toEqual([45, 1]);
      const inside = px(field, "height") - 2 * px(field, "border");
      expect((inside - px(button, "height")) / 2 - outerEdge).toBe(1.5);
      expectRatios([["切り替えの焦点の枠／欄の白", solid("#3F8DA5"), authField(), 3.77]], 3);
    });

    it("焦点の枠を書く規則は一覧のとおり: #1F2933 はコピーのボタンとリンクの欄だけ、共通の枠と同じ値は「メールアドレスを変更」・「変更する」・「パスワードを忘れた方はこちら」、内側に描くのは表示の切り替え、outline: none は入力欄と通知の箱だけ（共通の枠の指定より詳細度が高い）。書かない部品（「リンクを作り直す」・確認の 2 つのボタン・「ログイン」「登録する」・「変更する」・「閉じる」「送信する」・下の行のリンク・「ログイン画面へ」）には共通の枠が効く", () => {
      const written = rules
        .filter((r) => r.selectors.some((selector) => SCREEN_CLASS.test(selector)))
        .flatMap((r) => {
          const outline = r.entries
            .filter(([name]) => name.startsWith("outline"))
            .map(([name, v]) => `${name}: ${resolveVars(v, vars).toLowerCase()}`);
          return outline.length === 0
            ? []
            : r.selectors.map((selector) => `${selector} { ${outline.join("; ")} }`);
        });
      expect(written.sort()).toEqual([...OUTLINES].sort());
      for (const selector of [
        ".acc-root .acc-rotate",
        ".acc-confirm__cancel",
        ".acc-confirm__ok",
        ".auth-submit",
        ".auth-reset__submit",
        ".pwr-close",
        ".pwr-send",
        ".auth-switch a",
        ".auth-reset__login:link",
      ]) {
        expect(ruleIndex(selector), selector).toBeGreaterThanOrEqual(0);
        const name = selector.replace(/^\.acc-root /, "").replace(/:link$/, "");
        expect(
          written.filter((line) => line.includes(name)),
          selector,
        ).toEqual([]);
      }
      for (const line of OUTLINES.filter((text) => text.includes("outline: none"))) {
        const selector = line.split(" {")[0] ?? "";
        expect(
          compareSpecificity(specificity(selector), specificity(COMMON_FOCUS)),
          selector,
        ).toBeGreaterThan(0);
      }
    });

    it("届いていて変えない部品（3:1）: 焦点の枠 #3F8DA5（白と 3.77:1、ページの地と 3.58:1、警告のカードの地と 3.66:1）と #1F2933（カードの白と 14.76:1、警告のカードの地と 14.31:1）、入力欄のマウス・フォーカスの枠と下線 #3F8DA5、誤りの枠と下線（ログイン・登録は rgba(221, 13, 13, 0.7) を欄の白に重ねた #E75656 でページの地と 3.40:1・中の白と 3.58:1、ログイン情報は #DD0D0D で 5.08:1、再設定と新しいパスワードは #FF0000 で 4.00:1）", () => {
      const common = solid("#3F8DA5");
      const ink = solid("var(--ink)");
      expectRatios(
        [
          ["共通の焦点の枠／白", common, profileCard(), 3.77],
          ["共通の焦点の枠／ページの地", common, pageBg(), 3.58],
          ["共通の焦点の枠／警告のカードの地", common, warnCard(), 3.66],
          ["コピーとリンクの欄の焦点の枠／白", ink, linkCard(), 14.76],
          ["コピーとリンクの欄の焦点の枠／警告のカードの地", ink, warnCard(), 14.31],
        ],
        3,
      );
      const states = (field: string, names: readonly string[]) =>
        names.map((name) => `${field}:${name}`);
      for (const state of states(".auth-input", ["hover", "active", "focus"])) {
        expect(hexOf(color(state, "border-color")), state).toBe("#3F8DA5");
        expectRatios(
          [
            [`${state}／ページの地`, color(state, "border-color"), pageBg(), 3.58],
            [`${state}／中の白`, color(state, "border-color"), authField(), 3.77],
          ],
          3,
        );
      }
      for (const [state, property, back] of [
        [".acc-input:focus", "border-bottom-color", profileCard()],
        ...states(".pwr-input", ["hover", "focus"]).map(
          (state) => [state, "border-color", resetPopup()] as const,
        ),
        ...states(".auth-reset__input", ["hover", "active", "focus"]).map(
          (state) => [state, "border-color", resetCard()] as const,
        ),
      ] as const) {
        expect(hexOf(color(state, property)), state).toBe("#3F8DA5");
        expectRatios([[`${state}／白`, color(state, property), back, 3.77]], 3);
      }
      const invalid = (field: string) => `${field}[aria-invalid="true"]`;
      const authError = over(
        parseColor(value(`${invalid(".auth-input")}:not(:focus)`, "border-color")),
        authField(),
      );
      expect(hexOf(authError)).toBe("#E75656");
      expectRatios(
        [
          ["ログイン・登録の誤りの枠／ページの地", authError, pageBg(), 3.4],
          ["ログイン・登録の誤りの枠／中の白", authError, authField(), 3.58],
          [
            "ログイン情報の誤りの下線／白",
            color(invalid(".acc-input"), "border-bottom-color"),
            profileCard(),
            5.08,
          ],
          ["再設定の誤りの枠／白", color(invalid(".pwr-input"), "border-color"), resetPopup(), 4],
          [
            "新しいパスワードの誤りの枠／白",
            color(invalid(".auth-reset__input"), "border-color"),
            resetCard(),
            4,
          ],
        ],
        3,
      );
    });
  });
}

/**
 * お知らせ（A: AI 採用・育成アドバイザー、D: AI 育成・定着アドバイザー、E: 在籍・退職の分析）の CSS（規則を書かれた順に）に当てる M7-misc-45・46 の
 * 確かめ。A と D は、同じ名前の変数（--ai-1 ほか）の値が違うので、別々に解く
 */
function announcementCssChecks(rules: readonly CssRule[]): void {
  /** 箱・「閉じる」・下の注記・E（変数を使わない）、A、D */
  const box = cssReader(rules, []);
  const a = cssReader(rules, [".ann-a"]);
  const d = cssReader(rules, [".ann-d"]);
  const { expectWins } = box;
  const CLOSE = ".ann-close";
  const VARIANTS = ["a", "d", "e"] as const;
  type Variant = (typeof VARIANTS)[number];
  const closeOf = (variant: Variant) => `.ann-box--${variant} ${CLOSE}`;
  const DISABLED = '[aria-disabled="true"]';

  /** 箱の白（「閉じる」・下の注記・E の本文の後ろ） */
  const boxWhite = () => box.color(".ann-box", "background");
  const closeText = () => box.color(CLOSE, "color");
  /** ボタンごと不透明度を下げたときに見える色（箱の白に重ねる） */
  const faded = (rgb: Rgb, opacity: number) => over({ rgb, alpha: 1 }, boxWhite(), opacity);
  /** グラデーションの地の、両端の色の文字と、両端と途中の色 */
  const groundOf = (value: string) => {
    const ends = gradientEnds(value);
    return { ends: ends.map(hexOf), colors: gradientColors(ends) };
  };
  /** A・D の見出し帯の地 */
  const bandA = () => groundOf(a.value(".ann-a .ann-head", "background"));
  const bandD = () => groundOf(d.value(".ann-d .ann-head", "background"));
  /** A の右上の丸（半透明）を、帯の色に重ねた色 */
  const circleOverA = (back: Rgb) =>
    over(parseColor(a.value(".ann-a .ann-head::after", "background")), back);

  describe("M7-misc-45 お知らせの文字（K-49 の表の 12〜23、押せない状態、届いていて変えない文字）", () => {
    it("比べる地: 箱と、A・D の本文は白。E の本文は地を書かず、箱の白の上", () => {
      expect(
        [boxWhite(), a.color(".ann-a", "background"), d.color(".ann-d", "background")].map(hexOf),
      ).toEqual(["#FFFFFF", "#FFFFFF", "#FFFFFF"]);
      for (const body of [".ann-e", ".ann-box__body--e"]) {
        expect(box.ruleIndex(body), body).toBeGreaterThanOrEqual(0);
        expect(findDecl(rules, body, "background"), body).toBeUndefined();
      }
    });

    it("K-49 の表の 12・14: 「閉じる」の白い文字と、ふだんの地（左から右のグラデーション）。A は #4B6FB5 → #278379 で、終わりと 4.56:1、途中を含めて 4.54:1 以上。D・E は #198663 → #0F6E56 で、始めと 4.53:1（いちばん低いところ）。E の札「NEW FEATURE」の地も #198663", () => {
      expect(hexOf(closeText())).toBe("#FFFFFF");
      const text = closeText();
      const expected: Readonly<Record<Variant, readonly string[]>> = {
        a: ["#4B6FB5", K49[12].colors[0]],
        d: [K49[14].colors[0], "#0F6E56"],
        e: [K49[14].colors[0], "#0F6E56"],
      };
      const grounds = VARIANTS.map((variant) => {
        const value = box.value(closeOf(variant), "background");
        expect(value, variant).toMatch(/^linear-gradient\(to right,/);
        const ground = groundOf(value);
        expect(ground.ends, variant).toEqual(expected[variant]);
        return ground.colors;
      });
      const [groundA = [], ...groundsDE] = grounds;
      expectRatios([["12 A の終わり", text, groundA.at(-1)!, K49[12].ratios[0]]], 4.5);
      expectLowest(
        "12 A の途中を含む",
        groundA.map((back) => [text, back]),
        K49[12].ratios[1],
      );
      expect(groundsDE).toHaveLength(2);
      for (const ground of groundsDE) {
        expectRatios([["14 D・E の始め", text, ground[0]!, K49[14].ratios[0]]], 4.5);
        expectLowest(
          "14 D・E の途中を含む",
          ground.map((back) => [text, back]),
          K49[14].ratios[0],
        );
      }
      const badge = ".ann-e .ann-bd";
      expect([box.color(badge, "color"), box.color(badge, "background")].map(hexOf)).toEqual([
        "#FFFFFF",
        K49[14].colors[0],
      ]);
      expectRatios(
        [
          [
            "14 E の札",
            box.color(badge, "color"),
            box.color(badge, "background"),
            K49[14].ratios[0],
          ],
        ],
        4.5,
      );
    });

    it("K-49 の表の 13・15: 「閉じる」はマウスを載せた・押している間、ボタンごと不透明度 0.7 で、地も替わる（文字の色は変えない）。箱の白に重ねて、A は #697791 → #5B7C79 で途中を含めて 4.52:1 以上、D・E は #567E71 → #547F74 で 4.50:1 以上（ふだんの地のままだと 4.5:1 に届かない）", () => {
      for (const [variant, row] of [
        ["a", K49[13]],
        ["d", K49[15]],
        ["e", K49[15]],
      ] as const) {
        for (const suffix of [":hover", ":active"]) {
          const state = `${closeOf(variant)}:not(${DISABLED})${suffix}`;
          const opacity = Number(decl(rules, `${CLOSE}${suffix}`, "opacity"));
          expect(opacity, suffix).toBe(0.7);
          for (const selector of [state, `${CLOSE}${suffix}`]) {
            expect(findDecl(rules, selector, "color"), selector).toBeUndefined();
          }
          expectWins(state, closeOf(variant));
          const value = box.value(state, "background");
          expect(value, state).toMatch(/^linear-gradient\(to right,/);
          const { ends, colors } = groundOf(value);
          const text = faded(closeText(), opacity);
          const backs = colors.map((rgb) => faded(rgb, opacity));
          const [first, last] = [backs[0]!, backs.at(-1)!];
          expect([...ends, hexOf(first), hexOf(last)], state).toEqual(row.colors);
          expectRatios(
            [
              [`13・15 ${state} の始め`, text, first, row.ratios[0]],
              [`13・15 ${state} の終わり`, text, last, row.ratios[1]],
            ],
            4.5,
          );
          expectLowest(
            `13・15 ${state} の途中を含む`,
            backs.map((back) => [text, back]),
            row.ratios[2],
          );
          const usual = groundOf(box.value(closeOf(variant), "background")).colors;
          const lowest = Math.min(...usual.map((rgb) => contrastRatio(text, faded(rgb, opacity))));
          expect(lowest, `${state} がふだんの地のまま`).toBeLessThan(4.5);
        }
      }
    });

    it("K-49 の表の 16: 下の注記「※ このお知らせは一度閉じると表示されません」は #687888 で、箱の白と 4.53:1", () => {
      const note = box.color(".ann-footnote", "color");
      expect(hexOf(note)).toBe(K49[16].colors[0]);
      expectRatios([["16 下の注記", note, boxWhite(), K49[16].ratios[0]]], 4.5);
    });

    it("K-49 の表の 17・21: 見出し帯のグラデーションは、A が #4B6FB5 → --ai-2 #257E74、D が --ai-1 #17805F → #0F6E56。見出し 2 は帯の白を受け継ぎ、A 4.85:1・D 4.90:1 以上。リードは、A が不透明度 0.95 の白（帯に重ねる）で 4.56:1 以上、D が #F3F9F7 で 4.59:1 以上。リードの太字は色を変えない", () => {
      expect(compact(a.vars.get("--ai-2"))).toBe(compact(K49[17].colors[0]));
      expect(compact(d.vars.get("--ai-1"))).toBe(compact(K49[21].colors[0]));
      expect(bandA().ends).toEqual(["#4B6FB5", K49[17].colors[0]]);
      expect(bandD().ends).toEqual([K49[21].colors[0], "#0F6E56"]);
      for (const root of [".ann-a", ".ann-d"]) {
        const head = `${root} .ann-head`;
        expect(decl(rules, head, "background"), root).toMatch(
          /^linear-gradient\(118deg, ?var\(--ai-1\), ?var\(--ai-2\)\)$/,
        );
        expect(hexOf(box.color(head, "color")), root).toBe("#FFFFFF");
        for (const part of ["h2", ".ann-lead b"]) {
          expect(findDecl(rules, `${head} ${part}`, "color"), `${head} ${part}`).toBeUndefined();
        }
      }
      const white = box.color(".ann-a .ann-head", "color");
      const leadA = ".ann-a .ann-head .ann-lead";
      const leadD = ".ann-d .ann-head .ann-lead";
      expect(findDecl(rules, leadA, "color")).toBeUndefined();
      expect(Number(decl(rules, leadA, "opacity"))).toBe(0.95);
      expect(hexOf(box.color(leadD, "color"))).toBe("#F3F9F7");
      expect(findDecl(rules, leadD, "opacity")).toBeUndefined();
      const [bandColorsA, bandColorsD] = [bandA().colors, bandD().colors];
      expectLowest(
        "17 A のリード",
        bandColorsA.map((back) => [over({ rgb: white, alpha: 1 }, back, 0.95), back]),
        K49[17].ratios[0],
      );
      expectLowest(
        "17 A の見出し 2",
        bandColorsA.map((back) => [white, back]),
        K49[17].ratios[1],
      );
      expectLowest(
        "21 D のリード",
        bandColorsD.map((back) => [box.color(leadD, "color"), back]),
        K49[21].ratios[0],
      );
      expectLowest(
        "21 D の見出し 2",
        bandColorsD.map((back) => [white, back]),
        K49[21].ratios[1],
      );
    });

    it("A・D のリードは、右上の丸（帯の上から 110px まで）より下から始まる（丸に重なると 4.5:1 に届かないため）。帯の上の余白・札・見出し 2 の 2 行・間の余白の和は、画面の幅 520px 以下でも 110px より大きい", () => {
      const narrow =
        rules.find((r) => r.at !== null && r.selectors.includes(".ann-a .ann-head"))?.at ?? null;
      expect(compact(narrow ?? "")).toBe("@media(max-width:520px)");
      for (const root of [".ann-a", ".ann-d"]) {
        const px = (part: string, property: string, at: string | null = null) =>
          Number.parseFloat(decl(rules, `${root}${part}`, property, at));
        const [circle, badge, title] = [" .ann-head::after", " .ann-badge", " .ann-head h2"];
        const circleBottom = px(circle, "top") + px(circle, "height");
        expect(circleBottom, root).toBe(110);
        const [above, , below] = boxSides(decl(rules, `${root}${badge}`, "padding"));
        const badgeHeight =
          px(badge, "font-size") * px("", "line-height") + above + below + 2 * px(badge, "border");
        for (const at of [null, narrow]) {
          const leadTop =
            px(" .ann-head", "padding", at) +
            badgeHeight +
            px(badge, "margin-bottom") +
            2 * px(title, "font-size", at) * px(title, "line-height") +
            px(" .ann-head .ann-lead", "margin-top");
          expect(leadTop, `${root} ${at ?? ""}`).toBeGreaterThan(circleBottom);
        }
      }
      // 丸に重ねたとしたときの、いちばん低い比
      const white = box.color(".ann-a .ann-head", "color");
      const onCircleA = bandA().colors.map((back) => {
        const circle = circleOverA(back);
        return contrastRatio(over({ rgb: white, alpha: 1 }, circle, 0.95), circle);
      });
      expect(round2(Math.min(...onCircleA))).toBe(4.25);
      const leadD = box.color(".ann-d .ann-head .ann-lead", "color");
      const circleD = d.color(".ann-d .ann-head::after", "background");
      expect(round2(contrastRatio(leadD, circleD))).toBe(4.28);
    });

    it("K-49 の表の 18・19: A の札は rgba(122, 122, 122, 0.22)、右上の丸は rgba(170, 170, 170, 0.1) を帯に重ねる。札の白い文字は帯の上で 4.87:1・4.82:1、丸に重なるところを含めて 4.52:1 以上。見出し 2 の白い文字は丸の上で 4.58:1・4.56:1、帯のどの位置でも 4.50:1 以上", () => {
      const badge = parseColor(a.value(".ann-a .ann-badge", "background"));
      const circle = parseColor(a.value(".ann-a .ann-head::after", "background"));
      expect([hexOf(badge.rgb), badge.alpha]).toEqual(["#7A7A7A", 0.22]);
      expect([hexOf(circle.rgb), circle.alpha]).toEqual(["#AAAAAA", 0.1]);
      // 札は色を指定せず、帯の白を受け継ぐ
      expect(findDecl(rules, ".ann-a .ann-badge", "color")).toBeUndefined();
      const white = box.color(".ann-a .ann-head", "color");
      const band = bandA().colors;
      const onBand = band.map((back) => over(badge, back));
      const onCircle = band.map((back) => over(badge, circleOverA(back)));
      expect([onBand[0]!, onBand.at(-1)!].map(hexOf)).toEqual(K49[18].colors);
      expectRatios(
        [
          ["18 札の始め", white, onBand[0]!, K49[18].ratios[0]],
          ["18 札の終わり", white, onBand.at(-1)!, K49[18].ratios[1]],
        ],
        4.5,
      );
      expectLowest(
        "18 札の、丸に重なるところを含む",
        [...onBand, ...onCircle].map((back) => [white, back]),
        K49[18].ratios[2],
      );
      const circles = band.map(circleOverA);
      expect([circles[0]!, circles.at(-1)!].map(hexOf)).toEqual(K49[19].colors);
      expectRatios(
        [
          ["19 丸の始め", white, circles[0]!, K49[19].ratios[0]],
          ["19 丸の終わり", white, circles.at(-1)!, K49[19].ratios[1]],
        ],
        4.5,
      );
      expectLowest(
        "19 丸の、帯のどの位置でも",
        circles.map((back) => [white, back]),
        K49[19].ratios[2],
      );
    });

    it("K-49 の表の 20: A の使い方の札「使い方」は #23786E で、札の地 #E2F1EE と 4.53:1", () => {
      const label = ".ann-a .ann-ht-k";
      const [text, back] = [a.color(label, "color"), a.color(label, "background")];
      expect([text, back].map(hexOf)).toEqual([K49[20].colors[0], "#E2F1EE"]);
      expectRatios([["20 「使い方」", text, back, K49[20].ratios[0]]], 4.5);
    });

    it("K-49 の表の 22・23: D の右上の丸 #29846A（見出し 2 が重なる）は白い文字と 4.56:1、札 #3B836F は 4.50:1。どちらも不透明の色なので、帯の色によらない。札は帯の白を受け継ぐ", () => {
      expect(findDecl(rules, ".ann-d .ann-badge", "color")).toBeUndefined();
      const white = box.color(".ann-d .ann-head", "color");
      const circle = d.color(".ann-d .ann-head::after", "background");
      const badge = d.color(".ann-d .ann-badge", "background");
      expect([circle, badge].map(hexOf)).toEqual([K49[22].colors[0], K49[23].colors[0]]);
      expectRatios(
        [
          ["22 見出し 2／丸", white, circle, K49[22].ratios[0]],
          ["23 札", white, badge, K49[23].ratios[0]],
        ],
        4.5,
      );
    });

    it("押せない状態は参照元の色（K-49 の対象外）: 地は参照元のグラデーション（A は #4B6FB5 → #2E9B8F、D・E は #1D9E75 → #0F6E56）で、不透明度 0.6 がマウス・押下の 0.7 に勝つ。マウス・押下の地の 6 つの指定は、どれも押せない状態に当たらない", () => {
      for (const [variant, ends] of [
        ["a", ["#4B6FB5", "#2E9B8F"]],
        ["d", ["#1D9E75", "#0F6E56"]],
        ["e", ["#1D9E75", "#0F6E56"]],
      ] as const) {
        const disabled = `${closeOf(variant)}${DISABLED}`;
        const value = box.value(disabled, "background");
        expect(value, variant).toMatch(/^linear-gradient\(to right,/);
        expect(groundOf(value).ends, variant).toEqual(ends);
        expectWins(disabled, closeOf(variant));
      }
      expect(decl(rules, `${CLOSE}${DISABLED}`, "opacity")).toBe("0.6");
      for (const suffix of [":hover", ":active"]) {
        expectWins(`${CLOSE}${DISABLED}`, `${CLOSE}${suffix}`);
      }
      const hovered = rules
        .filter((r) => r.declarations.has("background"))
        .flatMap((r) => r.selectors)
        .filter((selector) => selector.includes(CLOSE) && /:(?:hover|active)/.test(selector));
      expect(hovered).toHaveLength(6);
      for (const selector of hovered) expect(selector).toContain(`:not(${DISABLED})`);
    });

    it("届いていて変えない文字: A・D の項目の説明 #6B7785（白と 4.56:1）と見出し、使い方の札（D）・文・太字、「閉じる」と A の見出し帯の始め #4B6FB5（4.95:1）、D・E の「閉じる」の終わり #0F6E56（6.20:1）、E の見出し・リード・項目・番号・注記", () => {
      const white = closeText();
      const [howtoA, howtoD] = [
        a.color(".ann-a .ann-howto", "background"),
        d.color(".ann-d .ann-howto", "background"),
      ];
      const label = ".ann-d .ann-ht-k";
      const number = ".ann-e .ann-num";
      const note = ".ann-e .ann-nt";
      expect([a.color(".ann-a .ann-ht-v b", "color"), howtoA].map(hexOf)).toEqual([
        "#4B6FB5",
        "#F5F8FB",
      ]);
      // E の番号の後ろの文は色を指定せず、.ann-e の文字を受け継ぐ
      expect(findDecl(rules, ".ann-e li", "color")).toBeUndefined();
      expectRatios(
        [
          ["A の項目の説明", a.color(".ann-a .ann-ft-d", "color"), boxWhite(), 4.56],
          ["D の項目の説明", d.color(".ann-d .ann-ft-d", "color"), boxWhite(), 4.56],
          ["A の使い方の太字", a.color(".ann-a .ann-ht-v b", "color"), howtoA, 4.65],
          ["A の「閉じる」と見出し帯の始め", white, bandA().colors[0]!, 4.95],
          ["D・E の「閉じる」と D の見出し帯の終わり", white, bandD().colors.at(-1)!, 6.2],
          ["A の項目の見出し", a.color(".ann-a .ann-ft-t", "color"), boxWhite(), 11.66],
          ["D の項目の見出し", d.color(".ann-d .ann-ft-t", "color"), boxWhite(), 11.21],
          ["A の使い方の文", a.color(".ann-a .ann-ht-v", "color"), howtoA, 7.36],
          ["D の使い方の文", d.color(".ann-d .ann-ht-v", "color"), howtoD, 7.43],
          ["D の使い方の札", d.color(label, "color"), d.color(label, "background"), 5.46],
          ["D の使い方の太字", d.color(".ann-d .ann-ht-v b", "color"), howtoD, 5.88],
          ["E の見出し", box.color(".ann-e h2", "color"), boxWhite(), 15.35],
          ["E のリード", box.color(".ann-e .ann-ld", "color"), boxWhite(), 9.08],
          ["E の項目", box.color(".ann-e", "color"), boxWhite(), 12.03],
          ["E の番号", box.color(number, "color"), box.color(number, "background"), 5.46],
          ["E の注記", box.color(note, "color"), box.color(note, "background"), 7.51],
        ],
        4.5,
      );
    });

    it("文字の色と不透明度を決めるお知らせの規則は、この一覧だけ（上で確かめた文字のほかは、A・D の既定の文字 --ink（どの文字も自分の色を持つので使われない）と、項目のアイコン（K-49 の対象外））", () => {
      const setting = (property: string) =>
        rules
          .filter((r) => r.declarations.has(property))
          .flatMap((r) => r.selectors)
          .filter((selector) => selector.startsWith(".ann-"))
          .sort();
      const parts = [
        ".ann-head",
        ".ann-ft-t",
        ".ann-ft-d",
        ".ann-ht-k",
        ".ann-ht-v",
        ".ann-ht-v b",
      ];
      expect(setting("color")).toEqual(
        [
          CLOSE,
          ".ann-footnote",
          ...[".ann-a", ".ann-d"].flatMap((root) => [
            root,
            ...[...parts, ".ann-ic"].map((part) => `${root} ${part}`),
          ]),
          ".ann-d .ann-head .ann-lead",
          ".ann-e",
          ...[".ann-bd", "h2", ".ann-ld", ".ann-num", ".ann-nt"].map((part) => `.ann-e ${part}`),
        ].sort(),
      );
      expect(setting("opacity")).toEqual(
        [
          `${CLOSE}:hover`,
          `${CLOSE}:active`,
          `${CLOSE}${DISABLED}`,
          ".ann-a .ann-head .ann-lead",
        ].sort(),
      );
    });
  });

  describe("M7-misc-46 お知らせの焦点の枠（「閉じる」と、背景の層）", () => {
    const LAYER_FOCUS = ".ann-layer:focus-visible";

    it("お知らせの規則のうち、焦点の指定（:focus・:focus-visible）と outline があるのは、背景の層の 1 つだけ。「閉じる」には無く、管理画面に共通の焦点の枠（2px #3F8DA5・外へ 2px）が効く。枠は箱の白と 3.77:1 で、「閉じる」の外側の余白（上下 12px・左右 24px）の中に入る（はみ出しを切る箱の縁で切れない。§2.2.6）", () => {
      const own = rules.filter((r) => r.selectors.some((selector) => selector.includes(".ann-")));
      expect(own.flatMap((r) => r.selectors).filter((s) => s.includes(":focus"))).toEqual([
        LAYER_FOCUS,
      ]);
      const outlined = own.filter((r) =>
        [...r.declarations.keys()].some((name) => name.startsWith("outline")),
      );
      expect(outlined.flatMap((r) => r.selectors)).toEqual([LAYER_FOCUS]);
      expect(box.value(COMMON_FOCUS, "outline").toLowerCase()).toBe(COMMON_RING);
      const reach =
        Number.parseFloat(box.value(COMMON_FOCUS, "outline")) +
        Number.parseFloat(box.value(COMMON_FOCUS, "outline-offset"));
      expect(reach).toBe(4);
      const margins = boxSides(decl(rules, CLOSE, "margin"));
      expect(margins).toEqual([12, 24, 12, 24]);
      expect(Math.min(...margins)).toBeGreaterThan(reach);
      expect(decl(rules, ".ann-box", "overflow")).toBe("hidden");
      expectRatios([["共通の焦点の枠／箱の白", box.solid("#3F8DA5"), boxWhite(), 3.77]], 3);
    });

    it("背景の層そのものに焦点が移ったときの枠 #9CB4F2 は、暗幕 rgba(0, 0, 0, 0.7) を白に重ねた #4D4D4D と 4.12:1（後ろの画面が白でなければ、もっと暗い）。共通の枠の色 #3F8DA5 は 2.24:1 で、黒まで濃くしても 2.48:1 なので使えない（別表B の 1.5 版の塊）", () => {
      const dark = over(
        parseColor(decl(rules, ".ann-layer::backdrop", "background")),
        [255, 255, 255],
      );
      expect(hexOf(dark)).toBe("#4D4D4D");
      const ring = box.solid(decl(rules, LAYER_FOCUS, "outline").split(" ").at(-1) ?? "");
      expect(hexOf(ring)).toBe("#9CB4F2");
      expectRatios([["層の焦点の枠／暗幕", ring, dark, 4.12]], 3);
      expect(round2(contrastRatio(box.solid("#3F8DA5"), dark))).toBe(2.24);
      expect(round2(contrastRatio([0, 0, 0], dark))).toBe(2.48);
    });
  });
}

describe("設計書の側: 11-8 の別表A の本体と、別表B の本体と 1.5 版の塊、別表C・別表D の本体と 1.3 版の塊", () => {
  frameCssChecks(SPEC_RULES);
  announcementCssChecks(SPEC_RULES);
  accountAuthCssChecks(SPEC_RULES);
});

describe("app/(admin)/admin.css の側", () => {
  frameCssChecks(ADMIN_CSS_RULES);
  announcementCssChecks(ADMIN_CSS_RULES);
  accountAuthCssChecks(ADMIN_CSS_RULES);

  it(".admin-root a は今のまま var(--admin-primary)（#0B5CAD）で残す（§3.16。項目の色の指定はこれより強い）", () => {
    expect(decl(ADMIN_CSS_RULES, ".admin-root a", "color")).toBe("var(--admin-primary)");
    expect(variablesOf(ADMIN_CSS_RULES, ".admin-root").get("--admin-primary")?.toUpperCase()).toBe(
      "#0B5CAD",
    );
  });
});

describe("（ID なし）このテストの期待の色と比が、11-8 §2.2.5 の表と文の値と同じ", () => {
  const section = sectionBetween(SPEC, "#### 2.2.5 ", "#### 2.2.6 ");

  /** 見出しの文 heading の後の表の # の行の列（#・組・場所・参照元・アプリ・変数と規則） */
  function tableRow(heading: string, no: number): readonly string[] {
    const from = section.indexOf(heading);
    if (from < 0) throw new Error(`見つからない: ${heading}`);
    const line = section
      .slice(from)
      .split("\n")
      .find((l) => l.startsWith(`| ${no} | `));
    if (line === undefined) throw new Error(`${heading} の ${no} の行が無い`);
    return line.slice(2, -2).split(" | ");
  }
  /** 見出しの文 heading の後の表の # の列（見出しの行と区切りの行を除く） */
  function tableNumbers(heading: string): number[] {
    const lines = section.slice(section.indexOf(heading)).split("\n");
    const first = lines.findIndex((l) => l.startsWith("|"));
    const rows = lines.slice(first + 2);
    return rows
      .slice(
        0,
        rows.findIndex((l) => !l.startsWith("|")),
      )
      .map((l) => Number(l.split("|")[1]));
  }
  const colorsIn = (cell: string) => cell.match(/#[0-9A-F]{6}/g) ?? [];
  const ratiosIn = (cell: string) => [...cell.matchAll(/(\d+\.\d{2}):1/g)].map((m) => Number(m[1]));

  it("K-49 の表の 4・5 と K-50 の表の 6・7: アプリの色と比、変数・規則の列が、このテストの期待（変数・色・比）と同じ", () => {
    for (const [heading, no, row] of [
      ["K-49 で変えた組", 4, K49_4],
      ["K-49 で変えた組", 5, K49_5],
      ["K-50 で変えた組", 6, K50_6],
      ["K-50 で変えた組", 7, K50_7],
    ] as const) {
      const cells = tableRow(heading, no);
      const label = `${heading}の ${no}`;
      expect(cells, label).toHaveLength(6);
      expect(cells[0], label).toBe(String(no));
      expect(colorsIn(cells[4] ?? "")[0], label).toBe(row.color);
      expect(ratiosIn(cells[4] ?? ""), label).toEqual(row.ratios);
      expect(cells[5], label).toBe(`\`${row.variable}\``);
    }
    // 4 の地と、7 の比べる 2 つの地（影を重ねた色）
    expect(tableRow("K-49 で変えた組", 4)[1]).toContain("地 #E8F3F6");
    expect(colorsIn(tableRow("K-49 で変えた組", 4)[4] ?? "")).toEqual(["#347589", "#F6F7FA"]);
    expect(colorsIn(tableRow("K-50 で変えた組", 7)[1] ?? "")).toEqual(
      expect.arrayContaining(["#B2B3B6", "#C0C0C0"]),
    );
    // 7 の参照元（共通の焦点の枠）の比
    expect(ratiosIn(tableRow("K-50 で変えた組", 7)[3] ?? "")).toEqual([1.8, 2.07]);
    // 4 の参照元の比（#3F8DA5。選ばれている項目とマウスのときのアイコンの比と同じ）
    expect(ratiosIn(tableRow("K-49 で変えた組", 4)[3] ?? "")).toEqual([3.34, 3.52]);
  });

  it("K-49 の表の 1〜3・6〜24 と K-50 の表の 1〜5（アカウント画面・認証の画面・お知らせ）: アプリの色（地に重ねた色を含む）と比、変数・規則の列が、このテストの期待と同じ。2 つの表に、このファイルに無い行は無い", () => {
    for (const [heading, table] of [
      ["K-49 で変えた組", K49],
      ["K-50 で変えた組", K50],
    ] as const) {
      for (const [no, row] of Object.entries<ColorRow>(table)) {
        const cells = tableRow(heading, Number(no));
        const label = `${heading}の ${no}`;
        expect(cells, label).toHaveLength(6);
        expect(colorsIn(cells[4] ?? ""), label).toEqual(row.colors);
        expect(ratiosIn(cells[4] ?? ""), label).toEqual(row.ratios);
        expect(cells[5], label).toBe(row.where);
      }
    }
    // 比べる地（白のほか。「文字／地」と「部品／隣の色」の列）
    for (const [heading, no, backs] of [
      ["K-49 で変えた組", 6, ["#F7F9FC"]],
      ["K-49 で変えた組", 10, ["#F1F2F3"]],
      ["K-49 で変えた組", 11, ["#DFDFDF"]],
      ["K-49 で変えた組", 20, ["#E2F1EE"]],
      ["K-49 で変えた組", 21, ["#F3F9F7", "#1D9E75", "#0F6E56"]], // D のリードと、参照元の帯
      ["K-49 で変えた組", 24, ["#F7F9FC"]],
      ["K-50 で変えた組", 1, ["#F7F9FC"]],
      ["K-50 で変えた組", 3, ["#F9FAFB"]],
      ["K-50 で変えた組", 4, ["#FFFBF5", "#F9FAFB"]],
    ] as const) {
      expect(colorsIn(tableRow(heading, no)[1] ?? ""), `${heading}の ${no}`).toEqual(backs);
    }
    const k49 = [...Object.keys(K49).map(Number), 4, 5];
    const k50 = [...Object.keys(K50).map(Number), 6, 7];
    expect(tableNumbers("K-49 で変えた組").filter((no) => !k49.includes(no))).toEqual([]);
    expect(tableNumbers("K-50 で変えた組").filter((no) => !k50.includes(no))).toEqual([]);
  });

  it("§2.2.5 の文の、項目名のふだんの色・基準に届いていて変えない部品・影をページの地に重ねた色の値", () => {
    for (const phrase of [
      "ふだんと訪れたあと #000000（サイドメニューの白と 21.00:1）",
      "マウスを載せた・押している間 #377A8F（K-49 の表の 5）",
      "選ばれている項目はどの状態も #347589（表の 4）",
      "#ECEEF1 の上でも、共通の焦点の枠 #3F8DA5 は 3.25:1 で届く",
      "焦点の枠 #3F8DA5（管理画面に共通の焦点の枠。白と 3.77:1、ページの地と 3.58:1",
      "選ばれている項目のアイコン #3F8DA5 と地 #E8F3F6（3.34:1）",
      "マウスのときのアイコン #3F8DA5 と #F6F7FA（3.52:1）",
      "ふだんの項目のアイコン #1A1A1A（17.40:1）",
      "折りたたみ・メニュー・閉じるボタンのアイコン #4C4B4B（白と 8.69:1、マウスのときの地 #F2F4F8 と 7.90:1）",
      "外側の閉じるボタンのアイコン #1A1A1A（白い地と 17.40:1。不透明度 0.7 のマウスのときも 6.84:1）",
      "読み込み中の点 #3F8DA5（ページの地と 3.58:1）",
      "ページの地 #F7F9FC に帯の影・外側の部分・ボタンの影の順に重ねて #ECEEF1・#CDCED1・#B2B3B6",
    ]) {
      expect(section, phrase).toContain(phrase);
    }
  });

  it("§2.2.5 の文の、アカウント画面と認証の画面のリンクの色・押せない状態・基準に届いていて変えない文字と部品の値", () => {
    for (const phrase of [
      "下の行のリンクは、どの状態も #377A8F（ページの地と 4.58:1。表の 6。",
      "ふだん #0000EE、訪れたあと #551A8B（マウスを載せても色を変えない）、押している間 #E60000（表の 24。§2.13.3）",
      "#0000EE はページの地と 8.91:1、#551A8B は 10.44:1 で届く",
      "「メールアドレスを変更」と新しいパスワードの「変更する」は地 #3F8DA5 と不透明度 0.6",
      "「ログイン」「登録する」「送信する」の押せない状態（地 rgba(63,141,165,0.1)・文字 #3F8DA5）",
      "コピーのボタンのマウスのときの地 #2E6F84（5.64:1）、「メールアドレスを変更」のマウスのときの地 #5A5EB6（5.66:1）、管理者追加リンクのコピーの地 #B45309（5.02:1）とマウスのときの #92400E（7.09:1）",
      "札「回答者には送らない」と「リンクを作り直す」のマウスのときの #B45309 と #FFF4E5（4.62:1）",
      "警告のカードの説明の太字 #B45309 と #FFFBF5（4.87:1）",
      "「コピーしました」の白い文字と #15805E（4.91:1）",
      "ページの地と 3.58:1、警告のカードの地 #FFFBF5 と 3.66:1",
      "#1F2933（アカウント画面の見出しの部のコピーのボタンとリンクの欄。参照元の規則。カードの白と 14.76:1、警告のカードの地と 14.31:1）",
      "入力欄のマウス・フォーカスの枠と線 #3F8DA5（3.58:1・3.77:1）",
      "rgba(221,13,13,0.7) は入力欄の白に重ねて #E75656 で、ページの地と 3.40:1、中の白と 3.58:1。#FF0000 は白と 4.00:1。#DD0D0D は 5.08:1",
    ]) {
      expect(section, phrase).toContain(phrase);
    }
  });

  it("§2.2.5 の文の、お知らせの押せない状態・見出し帯と「閉じる」の色の違い・変えない端の色・基準に届いていて変えない文字の値", () => {
    for (const phrase of [
      "お知らせの「閉じる」は参照元のグラデーションと不透明度 0.6",
      "いちばん薄い文字でも届く色にする（A は不透明度 95% のリード、D はリード #F3F9F7）",
      "A の終わりの色: 帯 #257E74・「閉じる」#278379、D の始めの色: 帯 #17805F・「閉じる」#198663",
      "A の始め #4B6FB5 は 4.95:1、D・E の終わり #0F6E56 は 6.20:1 で届く",
      "重ねる色の明度を下げた（白 → #7A7A7A・#AAAAAA）",
      "リードは丸の下にあり、重ならない",
      "お知らせ A・D の項目の説明 #6B7785 と白（4.56:1）",
      "お知らせ A の使い方の太字 #4B6FB5 と #F5F8FB（4.65:1）",
      "お知らせ A の「閉じる」と見出し帯の始めの白い文字と #4B6FB5（4.95:1）",
    ]) {
      expect(section, phrase).toContain(phrase);
    }
  });
});

describe("（ID なし）グラデーションの色 gradientEnds()・gradientColors()（11-8 §2.2.5・§5.1 の M7-misc-45）", () => {
  it("両端の色は、向きの指定（to right・118deg）を除いて読む。2 色でないもの・位置の指定のあるもの・半透明の色・グラデーションでない値は、読み違えずに例外にする", () => {
    const ends: readonly [Rgb, Rgb] = [
      [75, 111, 181],
      [39, 131, 121],
    ];
    for (const value of [
      "linear-gradient(to right, #4B6FB5, #278379)",
      "linear-gradient(118deg,#4b6fb5,#278379)",
      "linear-gradient(#4b6fb5, rgb(39, 131, 121))",
    ]) {
      expect(gradientEnds(value), value).toEqual(ends);
    }
    for (const value of [
      "#4B6FB5",
      "linear-gradient(to right, #4B6FB5)",
      "linear-gradient(to right, #4B6FB5, #FFFFFF, #278379)",
      "linear-gradient(to right, #4B6FB5 20%, #278379)",
      "linear-gradient(to right, rgba(75, 111, 181, 0.5), #278379)",
    ]) {
      expect(() => gradientEnds(value), value).toThrow();
    }
  });

  it("位置を 0.1% 刻みにした 1001 色（始めと終わりを含む）で、各成分を四捨五入し、ちょうど 0.5 の成分は切り上げる（浮動小数のまま計算すると、誤差で切り下がる組でも）", () => {
    const grey = (n: number): Rgb => [n, n, n];
    const colors = gradientColors([grey(0), grey(45)]);
    expect(colors).toHaveLength(1001);
    expect([colors[0], colors.at(-1)]).toEqual([grey(0), grey(45)]);
    // 45 × 0.700 = 31.5、45 × 0.699 = 31.455
    expect([colors[700], colors[699]]).toEqual([grey(32), grey(31)]);
    expect(Math.round(45 * 0.7)).toBe(31);
    // 終わりの方が小さいとき（45 − 45 × 0.700 = 13.5）と、成分ごとに違うとき
    expect(gradientColors([grey(45), grey(0)])[700]).toEqual(grey(14));
    expect(
      gradientColors([
        [0, 100, 255],
        [100, 0, 255],
      ])[250],
    ).toEqual([25, 75, 255]);
  });
});

describe("（ID なし）半透明の色を地に重ねる計算 over()（11-8 §2.2.5・§5.1 の M7-misc-45）", () => {
  it("各成分を四捨五入し、ちょうど 0.5 の成分は切り上げる（浮動小数のまま計算すると、誤差で切り下がる組でも）", () => {
    const black = (alpha: number) => ({ rgb: [0, 0, 0], alpha }) as const;
    // 45 × 0.7 = 31.5、25 × 0.66 = 16.5
    expect(over(black(0.3), [45, 45, 45])).toEqual([32, 32, 32]);
    expect(over(black(1), [45, 45, 45], 0.3)).toEqual([32, 32, 32]);
    expect(over(black(0.34), [25, 25, 25])).toEqual([17, 17, 17]);
    // 50 × 0.9 + 255 × 0.1 = 70.5（K-49 の表の 2。#477D8F の赤）
    expect(over(parseColor("rgba(50, 111, 130, 0.9)"), [255, 255, 255])).toEqual([71, 125, 143]);
    // 不透明度の積（0.5 × 0.5）と、両端
    expect(over(black(0.5), [255, 255, 255], 0.5)).toEqual([191, 191, 191]);
    expect(over(black(1), [255, 255, 255])).toEqual([0, 0, 0]);
    expect(over(black(0), [12, 34, 56])).toEqual([12, 34, 56]);
  });
});
