// M7-misc-45・46 の枠の分（11-8 §2.2.5・§2.2.6・§2.3.2・§2.3.5・§2.3.6・§2.6・§2.7.2・§5.1、別表A・別表C の .acc-logout、
// 11 総論 8.3 の配色の取り決め（14〜25））。枠の CSS を読み、変数を解いて、§2.2.5 の K-49 の表の 4・5（文字 4.5:1）と K-50 の表の 6・7
// （部品 3:1。選ばれている項目の内側の枠は外の白と中の地の両方と、外側の閉じるボタンの焦点の枠は部品の縁に常に接する影を地に
// 重ねた色と比べる）と、届いていて変えない組を WCAG 2 の式で計算する（axe が見ないマウス・押下・訪れたあとの色と、axe が調べない
// 部品の 3:1 をここで確かめる）。半透明の地・影と不透明度は下の地に重ね、各成分を四捨五入（0.5 は切り上げ。Math.round）して
// 8 ビットにしてから計算する。サイドメニューの項目（a 要素）の 4 つの状態の色の指定が .admin-root a より強く、同じ詳細度の規則が
// 状態の正しい順にあること、管理画面に共通の焦点の枠と同じ値を書く枠の部品、項目の欄の余白（端の項目の焦点の枠が欄の縁で切れない
// 形。§2.2.6）、「ログアウト」に焦点の枠の指定が無い（共通の焦点の枠が効く）ことも確かめる。
// 同じ確かめを 2 つの CSS に当てる: 設計書の側（11-8 の別表A の本体（「## 別表A」と「## 別表B」の間の最初の css の塊）と、別表C の
// .acc-logout の 2 つの規則。利用停止の「ログアウト」も同じ見た目。§2.7.2）と、それを写す app/(admin)/admin.css。設計書の側では、
// このテストの期待の色と比が §2.2.5 の表と文の値と同じことも確かめる。アカウント画面・認証の画面（PR-7.13b）とお知らせ
// （PR-7.16）の分は、それぞれの PR がこのファイルに足す（11-8 §4.2）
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
  variablesOf,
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

/** start の位置から end の手前まで */
function specSection(start: string, end: string): string {
  const from = SPEC.indexOf(start);
  const to = SPEC.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`見つからない: ${start}`);
  return SPEC.slice(from, to);
}

/** 節の最初の css のコードの塊（コメントを除く） */
function specCss(start: string, end: string): string {
  const block = /```css\n([\s\S]*?)```/.exec(specSection(start, end))?.[1];
  if (block === undefined) throw new Error(`css の塊が無い: ${start}`);
  return block.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** 設計書の側: 別表A の本体と、別表C の .acc-logout の 2 つの規則（.acc-logout と、そのマウス・押下） */
const SPEC_RULES: readonly CssRule[] = [
  ...parseCssRules(specCss("\n## 別表A ", "\n## 別表B ")),
  ...parseCssRules(specCss("\n## 別表C ", "\n## 別表D ")).filter((rule) =>
    rule.selectors.some((selector) => selector.startsWith(".acc-logout")),
  ),
];
/** admin.css の側 */
const ADMIN_CSS_RULES: readonly CssRule[] = parseCssRules(readCss("app/(admin)/admin.css"));

/** 管理画面に共通の焦点の枠（§2.2.6・別表A の 1） */
const COMMON_FOCUS = ":where(.admin-root, .adm-focus-scope) :focus-visible";
const COMMON_RING = "2px solid #3f8da5";
/** 今の .admin-root a（#0B5CAD。残す。§3.16） */
const ADMIN_LINK = specificity(".admin-root a");
/** 狭い表示の @media（上の帯の規則） */
const NARROW = `@media ${MENU_MEDIA.narrow}`;
const CURRENT = '.adm-nav__item[aria-current="page"]';

/** §2.2.5 の K-49 の表の 4・5 と K-50 の表の 6・7 の、変数とアプリの色と比（設計書の側で、表の行と同じことを確かめる） */
const K49_4 = { variable: "--adm-nav-current-text", color: "#347589", ratios: [4.59, 4.84] }; // 地 #E8F3F6・マウスの地 #F6F7FA
const K49_5 = { variable: "--adm-primary-text", color: "#377A8F", ratios: [4.51] }; // マウスの地 #F6F7FA
const K50_6 = { variable: "--adm-nav-current-line", color: "#4395AB", ratios: [3.43, 3.03, 3.2] }; // 白・印の地・マウスの地
const K50_7 = { variable: "--adm-menu-close-focus", color: "#2E6779", ratios: [3.01, 3.46] }; // #B2B3B6・#C0C0C0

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

/**
 * 枠の CSS（規則を書かれた順に）に当てる M7-misc-45・46 の確かめ。規則と宣言は it の中で読む（無い規則は it で失敗にする）。
 * 変数は .admin-root のもので解く
 */
function frameCssChecks(rules: readonly CssRule[]): void {
  const vars = variablesOf(rules, ".admin-root");
  /** 宣言の値（var() を解く） */
  const value = (selector: string, property: string, at: string | null = null) =>
    resolveVars(decl(rules, selector, property, at), vars);
  const solid = (text: string): Rgb => {
    const c = parseColor(resolveVars(text, vars));
    expect(c.alpha, text).toBe(1);
    return c.rgb;
  };
  const color = (selector: string, property: string, at: string | null = null) =>
    solid(value(selector, property, at));
  /** box-shadow の値の中の rgba() の色（不透明度つき） */
  const shadowColor = (selector: string, at: string | null = null) => {
    const shadow = value(selector, "box-shadow", at);
    const m = /rgba\([^)]*\)/.exec(shadow);
    if (m === null) throw new Error(`影の色が無い: ${selector} { box-shadow: ${shadow} }`);
    return parseColor(m[0]);
  };
  /** 規則の並び（@media の外） */
  const ruleIndex = (selector: string): number => {
    const index = rules.findIndex((r) => r.at === null && r.selectors.includes(selector));
    if (index < 0) throw new Error(`規則が無い: ${selector}`);
    return index;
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

describe("設計書の側: 11-8 の別表A の本体と、別表C の .acc-logout", () => {
  frameCssChecks(SPEC_RULES);
});

describe.skip("app/(admin)/admin.css の側（段 C2 で外す）", () => {
  frameCssChecks(ADMIN_CSS_RULES);

  it(".admin-root a は今のまま var(--admin-primary)（#0B5CAD）で残す（§3.16。項目の色の指定はこれより強い）", () => {
    expect(decl(ADMIN_CSS_RULES, ".admin-root a", "color")).toBe("var(--admin-primary)");
    expect(variablesOf(ADMIN_CSS_RULES, ".admin-root").get("--admin-primary")?.toUpperCase()).toBe(
      "#0B5CAD",
    );
  });
});

describe("（ID なし）このテストの期待の色と比が、11-8 §2.2.5 の表と文の値と同じ", () => {
  const section = specSection("#### 2.2.5 ", "#### 2.2.6 ");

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
});
