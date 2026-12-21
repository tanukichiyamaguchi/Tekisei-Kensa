// 管理画面の枠の CSS の写しと読み込み（ID なし。11-8 §2.1.1・§2.2.1・§2.2.2・§2.3.2・§2.3.4・§2.6・§3.16、別表A・別表C の
// .acc-logout、11 総論 8.3 の 10。M7-misc-18 の CSS の分もここで確かめる）。11-8 の別表A の本体（「## 別表A」と「## 別表B」の間の最初の
// css の塊。1.2 版で足した規則は本体の後ろの別の塊）を読み、app/(admin)/admin.css に次があることを確かめる。
// - 本体の各規則が同じセレクタ・同じ @media・同じ宣言の値で、同じ並びに写っている（16 進の色の大文字小文字と空白はそろえて比べる）。
//   .admin-root は今のブロックに合わせ（--admin-* の変数は残る）、管理画面に共通の焦点の枠は先に入った規則を使う（11 総論 5.4）。
//   .adm- を含むセレクタの規則は、本体と 1.2 版の塊のものだけ
// - 1.2 版の塊の 2 つの規則（項目の欄の scroll-padding-block 4px と、狭い表示の上の帯の scroll-padding-top 60px）が同じ値で、決めた
//   場所（本体の .adm-sidebar__menu の写しのすぐ後ろと、回答一覧の html:has(.rl-root) の後ろ）にある（§2.2.6・§2.3.5、11 総論 8.5）
// - 旧い枠の規則（.admin-shell・.admin-sidebar・.admin-header・.admin-main・.admin-content）が無い。消さずに残す規則（結果詳細の
//   見つからない画面の .admin-unavailable ほか。§3.16）があり、admin.css で使う --admin-*・--adm-*・--font-* の変数はどれも定義がある
// - 「ログアウト」の 2 つの規則（別表C の .acc-logout とそのマウス・押下。利用停止の表示が使う。§2.7.2）
// - 印刷用ページの print.css が .admin-root の地と最小の高さを、詳細度の高い指定で上書きする（11-8 §4.5 の 11-5 への申し送り）
// - app/(admin)/admin/layout.tsx が admin.css より前に書体の 9 つの CSS を読み、タブの名前が「適性検査」（§2.1.1・§2.2.2）
// - 形を切り替える @media の文字が、部品の matchMedia と同じ MENU_MEDIA の 3 つと同じ（§2.3.4）
// - 折りたたみのボタンの横の位置（.adm-sidebar__bottom の justify-content）が展開で左、2 つの折りたたみの形で中央（総論 8.3 の 10。
//   幅 77px の折りたたみでは位置で見分けられないので、CSS の値で確かめる）
// - 動きを減らす設定で読み込み中の点を回さない（M7-misc-18 の CSS の分。部品の HTML は admin-shell.test.ts）
// 色の比（K-49・K-50）は admin-frame-css.test.ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  compareSpecificity,
  decl,
  normalizeCss,
  parseCssRules,
  readCss,
  specificity,
  type CssRule,
} from "./css-rules";
import { MENU_MEDIA } from "@/lib/presentation/admin-navigation";

const readText = (pathFromRoot: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${pathFromRoot}`, import.meta.url)), "utf8");

const SPEC = readText("docs/基本設計/11_参照元の更新/11-8_管理画面の枠・アカウント・お知らせ.md");

/** start の位置から end の手前まで */
function specSection(start: string, end: string): string {
  const from = SPEC.indexOf(start);
  const to = SPEC.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`見つからない: ${start}`);
  return SPEC.slice(from, to);
}

/** 文の中の css のコードの塊の中身（書かれた順） */
const cssBlocksIn = (text: string) =>
  [...text.matchAll(/```css\n([\s\S]*?)```/g)].map((m) => m[1] ?? "");
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

const APPENDIX_A = specSection("\n## 別表A ", "\n## 別表B ");
/** 別表A の本体（最初の css の塊。コメントを除く） */
const BODY_TEXT = withoutComments(cssBlocksIn(APPENDIX_A)[0] ?? "");
const BODY: readonly CssRule[] = parseCssRules(BODY_TEXT);
/** 1.2 版（PR-7.13a）で足した規則の塊（足したときだけ。本体の後ろの見出しの次の css の塊。11-8 1.2 版） */
const ADDED_HEADING = "1.2 版（PR-7.13a）で足した規則";
const ADDED: readonly CssRule[] = (() => {
  const afterBody = APPENDIX_A.indexOf("```", APPENDIX_A.indexOf("```css") + "```css".length) + 3;
  const heading = APPENDIX_A.indexOf(ADDED_HEADING, afterBody);
  if (heading < 0) return [];
  const block = cssBlocksIn(APPENDIX_A.slice(heading))[0];
  if (block === undefined) throw new Error(`「${ADDED_HEADING}」の後ろに css の塊が無い`);
  return parseCssRules(withoutComments(block));
})();
/** 別表C の .acc-logout の 2 つの規則（.acc-logout と、そのマウス・押下） */
const LOGOUT_SPEC: readonly CssRule[] = parseCssRules(
  withoutComments(cssBlocksIn(specSection("\n## 別表C ", "\n## 別表D "))[0] ?? ""),
).filter((rule) => rule.selectors.some((selector) => selector.startsWith(".acc-logout")));

const ADMIN_TEXT = readCss("app/(admin)/admin.css");
const ADMIN: readonly CssRule[] = parseCssRules(ADMIN_TEXT);

const ROOT = ".admin-root";
/** 管理画面に共通の焦点の枠（別表A の 1。先に入った PR が足した規則を使う） */
const COMMON_FOCUS = ":where(.admin-root, .adm-focus-scope) :focus-visible";
const media = (query: string) => `@media ${query}`;

/** 規則の見分け（@media とセレクタ） */
const keyOf = (rule: CssRule) => `${rule.at ?? ""} ${rule.selectors.join(", ")}`.trim();
/** 宣言の値の書き方をそろえる（16 進の色の大文字小文字と空白） */
const sameValue = (value: string) =>
  value.replace(/#[0-9a-f]{3,8}\b/gi, (hex) => hex.toLowerCase()).replace(/\s+/g, "");
const declarationsOf = (rule: CssRule) =>
  Object.fromEntries([...rule.declarations].map(([name, value]) => [name, sameValue(value)]));
const isFrameRule = (rule: CssRule) =>
  rule.selectors.some((selector) => selector.includes(".adm-"));
/** .admin-root と共通の焦点の枠（admin.css の今の規則に合わせるもの） */
const isMergedIntoExisting = (rule: CssRule) =>
  rule.at === null && [ROOT, COMMON_FOCUS].includes(rule.selectors.join(", "));
const onlyRule = (rules: readonly CssRule[], selector: string, at: string | null = null) => {
  const hits = rules.filter((rule) => rule.at === at && rule.selectors.join(", ") === selector);
  expect(hits, `${at ?? ""} ${selector}`).toHaveLength(1);
  return hits[0] as CssRule;
};

/** 規則の中身の文字（コメントを除く。@media の中は 1 段まで）。同じ宣言を 2 回書く規則（height の 100vh と 100dvh）を確かめる */
function ruleBodies(text: string, selector: string, at: string | null = null): string[] {
  const out: string[] = [];
  const walk = (source: string, inside: string | null) => {
    let pos = 0;
    while (pos < source.length) {
      const open = source.indexOf("{", pos);
      if (open < 0) break;
      const prelude = normalizeCss(source.slice(pos, open));
      let depth = 1;
      let end = open + 1;
      while (end < source.length && depth > 0) {
        if (source[end] === "{") depth += 1;
        else if (source[end] === "}") depth -= 1;
        end += 1;
      }
      const inner = source.slice(open + 1, end - 1);
      if (prelude.startsWith("@media")) walk(inner, prelude);
      else if (inside === at && prelude === selector) out.push(inner);
      pos = end;
    }
  };
  walk(text, null);
  return out;
}
/** 規則の中の、ある性質の宣言の値（書かれた順。同じ性質を 2 回書いたときも両方） */
const valuesIn = (body: string, property: string) =>
  body
    .split(";")
    .map((part) => part.split(":"))
    .filter(([name]) => normalizeCss(name ?? "") === property)
    .map(([, ...value]) => normalizeCss(value.join(":")));

/** @keyframes の文字（名前から閉じかっこまで） */
function keyframesText(text: string, name: string): string {
  const from = text.indexOf(`@keyframes ${name}`);
  if (from < 0) throw new Error(`@keyframes ${name} が無い`);
  let depth = 0;
  for (let i = text.indexOf("{", from); i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(from, i + 1);
    }
  }
  throw new Error(`@keyframes ${name} が閉じていない`);
}

describe("（ID なし）別表A の本体の写し（11-8 別表A・§3.16）", () => {
  it("設計書の側の読み取り: 本体は .admin-root（参照元の色の変数 10・K-49 と K-50 の変数 11・書体 4・幅 3 の 28 個と根の指定 7 つ）・.adm-visually-hidden・共通の焦点の枠と、2〜11 の規則", () => {
    const root = onlyRule(BODY, ROOT);
    const names = [...root.declarations.keys()];
    expect(names.filter((name) => name.startsWith("--"))).toHaveLength(28);
    expect(names.filter((name) => !name.startsWith("--"))).toEqual([
      "min-height",
      "background",
      "color",
      "font-family",
      "font-size",
      "line-height",
      "color-scheme",
    ]);
    expect(BODY.slice(0, 3).map(keyOf)).toEqual([ROOT, ".adm-visually-hidden", COMMON_FOCUS]);
    // 1 の 3 つと、2〜11 の 101（@keyframes は数えない）
    expect(BODY).toHaveLength(104);
    expect(BODY.at(-1)?.selectors).toEqual([".adm-suspended__actions"]);
  });

  it("本体の各規則（.admin-root と共通の焦点の枠を除く）が、admin.css に同じセレクタ・同じ @media・同じ宣言の値（16 進の大文字小文字と空白をそろえる）で、本体と同じ並びにある（間にほかの規則があってもよい）", () => {
    let from = 0;
    for (const rule of BODY.filter((r) => !isMergedIntoExisting(r))) {
      const index = ADMIN.findIndex((r, i) => i >= from && keyOf(r) === keyOf(rule));
      expect(index, `${keyOf(rule)} が、本体の前の規則より後ろに無い`).toBeGreaterThanOrEqual(0);
      expect(declarationsOf(ADMIN[index] as CssRule), keyOf(rule)).toEqual(declarationsOf(rule));
      from = index + 1;
    }
  });

  it(".admin-root は 1 つで、別表A の .admin-root の宣言（変数 28 個・背景 var(--adm-page-bg)・文字 var(--adm-text)・書体 var(--font-admin)・14px・行間 1.6 ほか）をすべて同じ値で持ち、ほかの宣言は今の --admin-* の変数だけ（11-8 §2.2.1。PR-7.17 まで残す）。最小の幅（min-width）が無い（K-22）", () => {
    const spec = onlyRule(BODY, ROOT);
    const admin = onlyRule(ADMIN, ROOT);
    for (const [name, value] of spec.declarations) {
      expect(sameValue(admin.declarations.get(name) ?? "(無い)"), name).toBe(sameValue(value));
    }
    const others = [...admin.declarations.keys()].filter((name) => !spec.declarations.has(name));
    expect(others.length).toBeGreaterThan(0);
    for (const name of others) expect(name, name).toMatch(/^--admin-/);
    expect(admin.declarations.has("min-width")).toBe(false);
    expect(decl(ADMIN, ROOT, "font-family")).toBe("var(--font-admin)");
    // .admin-root を含むどの規則にも最小の幅が無い（今までの min-width: 1280px。06 D06-02 を改めた）
    for (const rule of ADMIN.filter((r) => r.selectors.some((s) => s.startsWith(ROOT)))) {
      expect(rule.declarations.has("min-width"), keyOf(rule)).toBe(false);
    }
  });

  it("管理画面に共通の焦点の枠は admin.css に 1 つで、別表A の 1 と同じ値（16 進の大文字小文字をそろえる）。.adm-visually-hidden はその前", () => {
    const spec = onlyRule(BODY, COMMON_FOCUS);
    const admin = onlyRule(ADMIN, COMMON_FOCUS);
    expect(declarationsOf(admin)).toEqual(declarationsOf(spec));
    expect(ADMIN.indexOf(onlyRule(ADMIN, ".adm-visually-hidden"))).toBeLessThan(
      ADMIN.indexOf(admin),
    );
  });

  it(".adm-sidebar の高さは height: 100vh と height: 100dvh の 2 つをこの順に書く（100dvh が使えない端末では 100vh。宣言の表は後の値だけを残すので、文字で確かめる）", () => {
    for (const [label, text] of [
      ["設計書", BODY_TEXT],
      ["admin.css", ADMIN_TEXT],
    ] as const) {
      const bodies = ruleBodies(text, ".adm-sidebar");
      expect(bodies, label).toHaveLength(1);
      expect(valuesIn(bodies[0] ?? "", "height"), label).toEqual(["100vh", "100dvh"]);
    }
  });

  it(".adm- を含むセレクタの規則は、別表A の本体と 1.2 版の塊のものだけ（同じ規則を 2 回書かない）。@keyframes adm-roller も本体と同じ", () => {
    const keys = (rules: readonly CssRule[]) => rules.filter(isFrameRule).map(keyOf).sort();
    expect(keys(ADMIN)).toEqual(keys([...BODY, ...ADDED]));
    expect(sameValue(keyframesText(ADMIN_TEXT, "adm-roller"))).toBe(
      sameValue(keyframesText(BODY_TEXT, "adm-roller")),
    );
    expect(ADMIN_TEXT.match(/@keyframes adm-/g)).toHaveLength(1);
  });
});

describe("（ID なし）1.2 版で足した規則（11-8 別表A の 1.2 版の塊。§2.2.6・§2.3.5、11 総論 8.5）", () => {
  const MENU = ".adm-sidebar__menu";
  const BAR = "html:has(.adm-mobile-bar)";
  const LIST = "html:has(.rl-root)";
  const NARROW = media(MENU_MEDIA.narrow);
  /** 焦点の枠が部品の外へはみ出す幅（線の太さと離す幅の和） */
  const ringReach = (selector: string) =>
    Number.parseFloat(decl(ADMIN, selector, "outline")) +
    Number.parseFloat(decl(ADMIN, selector, "outline-offset"));

  it("設計書の側の読み取り: 1.2 版の塊は、項目の欄の scroll-padding-block 4px と、狭い表示の html:has(.adm-mobile-bar) の scroll-padding-top 60px の 2 つ", () => {
    expect(ADDED.map(keyOf)).toEqual([MENU, `${NARROW} ${BAR}`]);
    expect(ADDED.map(declarationsOf)).toEqual([
      { "scroll-padding-block": "4px" },
      { "scroll-padding-top": "60px" },
    ]);
  });

  it("1.2 版の塊の各規則が admin.css に同じセレクタ・同じ @media・同じ宣言の値である（同じセレクタと @media の規則は、本体と 1.2 版の塊と同じ並び）", () => {
    for (const rule of ADDED) {
      const sameKey = (rules: readonly CssRule[]) =>
        rules.filter((r) => keyOf(r) === keyOf(rule)).map(declarationsOf);
      expect(sameKey(ADMIN), keyOf(rule)).toEqual(sameKey([...BODY, ...ADDED]));
    }
  });

  it("項目の欄: scroll-padding-block 4px は、項目の焦点の枠のはみ出す幅（線 2px と離す 2px）と欄の内側の余白の上下と同じ。本体の .adm-sidebar__menu の写しのすぐ後ろ（次の本体の規則 .adm-nav__list の前）にあり、ほかに項目の欄のスクロールの余白を決める規則は無い", () => {
    const menuRules = ADMIN.filter((r) => r.at === null && r.selectors.join(", ") === MENU);
    expect(menuRules.map(declarationsOf)).toEqual([
      declarationsOf(onlyRule(BODY, MENU)),
      { "scroll-padding-block": "4px" },
    ]);
    const [copy, added] = menuRules as [CssRule, CssRule];
    expect(ADMIN.indexOf(added)).toBe(ADMIN.indexOf(copy) + 1);
    expect(ADMIN.indexOf(added)).toBeLessThan(ADMIN.indexOf(onlyRule(ADMIN, ".adm-nav__list")));
    const reach = ringReach(".adm-nav__item:focus-visible");
    expect(reach).toBe(4);
    expect(Number.parseFloat(decl(ADMIN, MENU, "scroll-padding-block"))).toBe(reach);
    expect(decl(ADMIN, MENU, "padding")).toBe(`${reach}px 8px`);
    const setters = ADMIN.filter(
      (r) =>
        r.selectors.some((selector) => selector.includes(MENU)) &&
        [...r.declarations.keys()].some((name) => name.startsWith("scroll-padding")),
    );
    expect(setters.map(keyOf)).toEqual([MENU]);
  });

  it("上の帯: 狭い表示（MENU_MEDIA.narrow）の html:has(.adm-mobile-bar) の scroll-padding-top 60px は、上の帯の高さ（--adm-mobile-bar の 56px）と焦点の枠のはみ出す幅（4px）の和。同じ詳細度（0,1,1）の回答一覧の html:has(.rl-root)（48px）より後ろにあり、狭い表示の回答一覧ではこちらが勝つ。狭い表示の外には置かず、文書の根の scroll-padding-top を決める規則はこの 2 つだけ", () => {
    const bar = onlyRule(ADMIN, BAR, NARROW);
    const list = onlyRule(ADMIN, LIST);
    expect(declarationsOf(bar)).toEqual({ "scroll-padding-top": "60px" });
    expect(decl(ADMIN, LIST, "scroll-padding-top")).toBe("48px");
    expect(specificity(BAR)).toEqual([0, 1, 1]);
    expect(compareSpecificity(specificity(BAR), specificity(LIST))).toBe(0);
    expect(ADMIN.indexOf(bar)).toBeGreaterThan(ADMIN.indexOf(list));
    expect(ADMIN.filter((r) => r.selectors.includes(BAR)).map((r) => r.at)).toEqual([NARROW]);
    expect(decl(ADMIN, ".adm-mobile-bar", "height", NARROW)).toBe("var(--adm-mobile-bar)");
    const barHeight = Number.parseFloat(decl(ADMIN, ROOT, "--adm-mobile-bar"));
    expect(barHeight).toBe(56);
    expect(ringReach(COMMON_FOCUS)).toBe(4);
    expect(ringReach(".adm-mobile-bar__button:focus-visible")).toBe(4);
    expect(Number.parseFloat(decl(ADMIN, BAR, "scroll-padding-top", NARROW))).toBe(barHeight + 4);
    const rootSetters = ADMIN.filter(
      (r) =>
        r.selectors.some((selector) => /^html\b/.test(selector)) &&
        r.declarations.has("scroll-padding-top"),
    );
    expect(rootSetters.map(keyOf)).toEqual([LIST, `${NARROW} ${BAR}`]);
  });
});

describe("（ID なし）旧い枠と「ログアウト」（11-8 §3.16・§2.7.2・別表C）", () => {
  it("旧い枠の規則（.admin-shell・.admin-sidebar*・.admin-header*・.admin-main・.admin-content）が無い（共通ヘッダーの廃止と枠の作り直し。§2.5）", () => {
    const old = ADMIN.flatMap((rule) => rule.selectors).filter((selector) =>
      /\.admin-(shell|sidebar|header|main|content)/.test(selector),
    );
    expect(old).toEqual([]);
  });

  it("消さずに残す規則: .admin-unavailable（結果詳細の見つからない画面 not-found.tsx の main が使う）と .admin-root a（§3.16）、.admin-root の h1・h2・.visually-hidden。admin.css で使う var(--admin-…)・var(--adm-…)・var(--font-…) は、どれも admin.css に定義がある（旧い枠を消しても、残る規則が使う変数は消さない）", () => {
    expect(readText("app/(admin)/admin/results/[resultId]/not-found.tsx")).toContain(
      '<main className="admin-unavailable">',
    );
    for (const selector of [
      ".admin-unavailable",
      ".admin-root a",
      ".admin-root h1",
      ".admin-root h2",
      ".admin-root .visually-hidden",
    ]) {
      expect(onlyRule(ADMIN, selector).declarations.size, selector).toBeGreaterThan(0);
    }
    const defined = new Set(
      ADMIN.flatMap((rule) =>
        [...rule.declarations.keys()].filter((name) => name.startsWith("--")),
      ),
    );
    const used = [
      ...new Set(
        [...ADMIN_TEXT.matchAll(/var\(\s*(--(?:admin|adm|font)-[\w-]+)/g)].map((m) => m[1]),
      ),
    ];
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((name) => name === undefined || !defined.has(name))).toEqual([]);
  });

  it("「ログアウト」の 2 つの規則（.acc-logout と .acc-logout:hover, .acc-logout:active）が別表C と同じ値で 1 つずつ、別表A の 11（利用停止）の後ろにある。ほかに .acc-logout の規則は無い（PR-7.13b は重ねて足さない）", () => {
    expect(LOGOUT_SPEC.map(keyOf)).toEqual([
      ".acc-logout",
      ".acc-logout:hover, .acc-logout:active",
    ]);
    const suspended = ADMIN.indexOf(onlyRule(ADMIN, ".adm-suspended__actions"));
    for (const rule of LOGOUT_SPEC) {
      const admin = onlyRule(ADMIN, rule.selectors.join(", "));
      expect(declarationsOf(admin), keyOf(rule)).toEqual(declarationsOf(rule));
      expect(ADMIN.indexOf(admin), keyOf(rule)).toBeGreaterThan(suspended);
    }
    expect(
      ADMIN.filter((rule) => rule.selectors.some((s) => s.includes(".acc-logout"))).map(keyOf),
    ).toEqual(LOGOUT_SPEC.map(keyOf));
  });
});

describe("（ID なし）印刷用ページの地（11-8 §4.5、11-5 §3.10）", () => {
  it("print.css の .admin-root:has(.print-root)（詳細度 0,2,0）が .admin-root（0,1,0）より強く、地を白（#ffffff）・最小の幅 0・最小の高さ 0 にする（.admin-root の地 var(--adm-page-bg) と最小の高さ 100vh を印刷用ページで上書きする）", () => {
    const print = parseCssRules(readCss("app/(admin)/admin/results/[resultId]/print/print.css"));
    const override = ".admin-root:has(.print-root)";
    expect(specificity(override)).toEqual([0, 2, 0]);
    expect(specificity(ROOT)).toEqual([0, 1, 0]);
    expect(compareSpecificity(specificity(override), specificity(ROOT))).toBeGreaterThan(0);
    expect(decl(print, override, "background").toLowerCase()).toBe("#ffffff");
    expect(decl(print, override, "min-width")).toBe("0");
    expect(decl(print, override, "min-height")).toBe("0");
    expect(decl(ADMIN, ROOT, "background")).toBe("var(--adm-page-bg)");
    expect(decl(ADMIN, ROOT, "min-height")).toBe("100vh");
  });
});

describe("（ID なし）管理画面のレイアウト（app/(admin)/admin/layout.tsx。11-8 §2.1.1・§2.2.2）", () => {
  it("書体の CSS 9 つ（Inter の 400・500・600・700・800・900、Montserrat の 400・500・700）を、この順で admin.css より前に読む。ほかのスタイルは読まない", () => {
    const layout = readText("app/(admin)/admin/layout.tsx");
    const sideEffectImports = [...layout.matchAll(/^import "([^"]+)";$/gm)].map((m) => m[1]);
    expect(sideEffectImports).toEqual([
      "@fontsource/inter/400.css",
      "@fontsource/inter/500.css",
      "@fontsource/inter/600.css",
      "@fontsource/inter/700.css",
      "@fontsource/inter/800.css",
      "@fontsource/inter/900.css",
      "@fontsource/montserrat/400.css",
      "@fontsource/montserrat/500.css",
      "@fontsource/montserrat/700.css",
      "../admin.css",
    ]);
  });

  it("タブの名前は「適性検査」（参照元の「First」から。K-37）で、検索避け（index・follow とも false）は今のまま。印刷用ページのタブの名前は、印刷用ページのレイアウトの「診断結果（印刷用）」のまま（印刷用ページの分は 11-5 の範囲。11-8 §2.1.1）", async () => {
    const { metadata } = await import("@/app/(admin)/admin/layout");
    expect(metadata.title).toBe("適性検査");
    expect(metadata.robots).toEqual({ index: false, follow: false });
    const print = await import("@/app/(admin)/admin/results/[resultId]/print/layout");
    expect(print.metadata.title).toBe("診断結果（印刷用）");
  });
});

describe("（ID なし）形を切り替える @media と折りたたみのボタンの位置（11-8 §2.3.2・§2.3.4、別表A の 2・3・5・7・8）", () => {
  it("枠の規則の @media の文字が、部品の matchMedia と同じ MENU_MEDIA の 3 つと同じ。狭い表示（narrow）は .adm-shell・.adm-sidebar・.adm-content・.adm-mobile-bar の規則、初めの折りたたみ（collapsedByDefault）は data-menu=auto の塊、切り替えた形（overridable）は data-menu=collapsed・expanded の塊", () => {
    const frame = ADMIN.filter(isFrameRule);
    const atsOf = (test: (rule: CssRule) => boolean) => [
      ...new Set(frame.filter(test).map((rule) => rule.at)),
    ];
    const withSelector = (pattern: RegExp) => (rule: CssRule) =>
      rule.selectors.some((selector) => pattern.test(selector));
    expect(atsOf((rule) => rule.at?.includes("699.98px") === true)).toEqual([
      media(MENU_MEDIA.narrow),
    ]);
    expect(atsOf((rule) => rule.at?.includes("1099.98px") === true)).toEqual([
      media(MENU_MEDIA.collapsedByDefault),
    ]);
    expect(atsOf(withSelector(/\[data-menu="auto"\]/))).toEqual([
      media(MENU_MEDIA.collapsedByDefault),
    ]);
    expect(atsOf(withSelector(/\[data-menu="(collapsed|expanded)"\]/))).toEqual([
      media(MENU_MEDIA.overridable),
    ]);
    const selectorsAt = (query: string) =>
      frame.filter((rule) => rule.at === media(query)).flatMap((rule) => rule.selectors);
    expect(selectorsAt(MENU_MEDIA.narrow)).toEqual(
      expect.arrayContaining([".adm-shell", ".adm-sidebar", ".adm-content", ".adm-mobile-bar"]),
    );
    expect(decl(ADMIN, ".adm-shell", "--adm-sidebar-width", media(MENU_MEDIA.narrow))).toBe("0px");
    expect(decl(ADMIN, ".adm-sidebar", "display", media(MENU_MEDIA.narrow))).toBe("none");
    expect(decl(ADMIN, ".adm-mobile-bar", "display", media(MENU_MEDIA.narrow))).toBe("flex");
    for (const selector of selectorsAt(MENU_MEDIA.collapsedByDefault)) {
      expect(selector, selector).toMatch(/^\.adm-shell\[data-menu="auto"\]/);
    }
    for (const selector of selectorsAt(MENU_MEDIA.overridable)) {
      expect(selector, selector).toMatch(/^\.adm-shell\[data-menu="(collapsed|expanded)"\]/);
    }
    expect(selectorsAt(MENU_MEDIA.collapsedByDefault)).toHaveLength(8);
    expect(selectorsAt(MENU_MEDIA.overridable)).toHaveLength(9);
  });

  it("折りたたみのボタンの横の位置: .adm-sidebar__bottom の justify-content は、ふだん（展開）flex-start、初めの折りたたみの塊と切り替えた折りたたみの塊で center。ほかにこの値を決める規則は無い（展開に切り替えた形はふだんの左寄せ）。上下は中央（align-items: center）", () => {
    const bottom = ".adm-sidebar__bottom";
    const auto = `.adm-shell[data-menu="auto"] ${bottom}`;
    const collapsed = `.adm-shell[data-menu="collapsed"] ${bottom}`;
    expect(decl(ADMIN, bottom, "justify-content")).toBe("flex-start");
    expect(decl(ADMIN, bottom, "align-items")).toBe("center");
    expect(decl(ADMIN, auto, "justify-content", media(MENU_MEDIA.collapsedByDefault))).toBe(
      "center",
    );
    expect(decl(ADMIN, collapsed, "justify-content", media(MENU_MEDIA.overridable))).toBe("center");
    const setters = ADMIN.filter(
      (rule) =>
        rule.declarations.has("justify-content") &&
        rule.selectors.some((selector) => selector.endsWith(bottom)),
    ).map(keyOf);
    expect(setters.sort()).toEqual(
      [
        bottom,
        `${media(MENU_MEDIA.collapsedByDefault)} ${auto}`,
        `${media(MENU_MEDIA.overridable)} ${collapsed}`,
      ].sort(),
    );
  });
});

describe("M7-misc-18（CSS の分）読み込み中の表示の動きを減らす設定（11-8 §2.6）", () => {
  it("prefers-reduced-motion: reduce では .adm-roller span の animation を none にするだけ（点は消さない）。ふだんは 8 つの点を 1.2 秒で回し、点ごとに 0.036 秒ずつ早く始める", () => {
    const reduce = "@media (prefers-reduced-motion: reduce)";
    const inReduce = ADMIN.filter((rule) => rule.at === reduce && isFrameRule(rule));
    expect(inReduce.map(keyOf)).toEqual([`${reduce} .adm-roller span`]);
    expect(Object.fromEntries(inReduce[0]?.declarations ?? [])).toEqual({ animation: "none" });
    expect(decl(ADMIN, ".adm-roller span", "animation")).toBe(
      "adm-roller 1.2s cubic-bezier(0.5, 0, 0.5, 1) infinite",
    );
    for (let n = 1; n <= 8; n += 1) {
      const selector = `.adm-roller span:nth-child(${n})`;
      expect(decl(ADMIN, selector, "animation-delay"), selector).toBe(
        `-${Number((0.036 * n).toFixed(3))}s`,
      );
      expect(decl(ADMIN, `${selector}::after`, "top"), selector).toMatch(/px$/);
    }
    expect(decl(ADMIN, ".adm-roller span::after", "background").toLowerCase()).toBe("#3f8da5");
  });
});
