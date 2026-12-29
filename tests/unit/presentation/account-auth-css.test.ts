// アカウント画面・認証の画面・再設定のポップアップ・招待のリンクの通知の CSS の写し（ID なし。11-8 §2.9〜§2.13・§3.16、別表C・別表D）。
// 11-8 の別表C・別表D の本体（それぞれの節の最初の css の塊）と、その後ろの 1.3 版で足した規則の塊を読み、app/(admin)/admin.css に次が
// あることを確かめる。
// - 本体と 1.3 版の塊の各規則が、同じセレクタ・同じ @media と @container・同じ宣言（書かれた順と、同じ性質を 2 回書いたものも。16 進の色の
//   大文字小文字と空白はそろえて比べる）で、別表C の本体 → その 1.3 版の塊 → 別表D の本体 → その 1.3 版の塊 の順に 1 つずつある。この 4 つの
//   塊のほかに、.acc-・.auth-・.pwr-・.swal- のクラスの規則は無い。別表C の「ログアウト」（.acc-logout の 2 つの規則）は別表A の 11 の後ろに
//   先に置いたもので、2 つのままであることだけを見る（値と置き場所は admin-frame-layout-css.test.ts）
// - 本体の注記（K-49・K-50 の参照元の値、推定の所、アプリで足した所）も、書かれた順に残る
// - .auth-layout の最小の高さの 2 つの宣言と、招待のリンクの通知の動き（@keyframes swal-show・swal-hide）と動きを減らす設定
// - 1.3 版の塊: 見出しの指定が今の .admin-root h1・h2 に勝って本体の値になること、縦に並べたリンクの欄の高さ、再設定のポップアップの幅の上限と、
//   送信のあとの迷惑メールの案内の折り返す所
// - §2.9〜§2.13 の表と文に書いた大きさ・間・余白が、admin.css の値と同じこと（別表と admin.css をそろって書き違えたときに気づく）
// - 画面のクラスの付かない広い規則（.admin-root h1 など。新しい画面の要素にも当たる）が、今の一覧のとおりであること
// - 作り直す前の認証の画面とアカウント画面の規則（.auth-page・.field・.panel ほか）が無く、ほかの画面と部品が使う規則（.btn・.dialog・
//   .toast ほか）が 1 つずつ残ること（§3.16・§4.3）
// - 規則の読み取り（css-rules.ts）が、読めない形の規則を黙って見落とさず、例外にすること
// 色の比（K-49・K-50。M7-misc-45・46）は admin-frame-css.test.ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { AUTH_TEXTS } from "@/lib/presentation/auth-texts";

import {
  compareSpecificity,
  cssBlocksIn,
  decl,
  findDecl,
  keyframesText,
  keyOf,
  normalizeCss,
  parseCssRules,
  sameValue,
  sectionBetween,
  specificity,
  valuesOf,
  withoutComments,
  type CssRule,
} from "./css-rules";

const readText = (pathFromRoot: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${pathFromRoot}`, import.meta.url)), "utf8");

const SPEC = readText("docs/基本設計/11_参照元の更新/11-8_管理画面の枠・アカウント・お知らせ.md");

/** 別表の節の、本体（見出し「1.3 版…」より前のただ 1 つの css の塊）と、その見出しの次の css の塊（どちらもコメントを含む） */
function appendixCss(section: string, letter: string) {
  const heading = `\n### 1.3 版（PR-7.13b）で足した規則（別表${letter}）\n`;
  const at = section.indexOf(heading);
  if (at < 0) throw new Error(`見つからない: ${heading.trim()}`);
  const [body, ...others] = cssBlocksIn(section.slice(0, at));
  const added = cssBlocksIn(section.slice(at))[0];
  if (body === undefined || others.length > 0 || added === undefined) {
    throw new Error(`別表${letter} の css の塊の数が違う`);
  }
  return { body, added };
}
const APPENDIX_C = appendixCss(sectionBetween(SPEC, "\n## 別表C ", "\n## 別表D "), "C");
const APPENDIX_D = appendixCss(sectionBetween(SPEC, "\n## 別表D ", "\n## 改版履歴"), "D");
const rulesOf = (css: string): readonly CssRule[] => parseCssRules(withoutComments(css));
const C_BODY = rulesOf(APPENDIX_C.body);
const C_ADDED = rulesOf(APPENDIX_C.added);
const D_BODY = rulesOf(APPENDIX_D.body);
const D_ADDED = rulesOf(APPENDIX_D.added);

/** admin.css（コメントを含む） */
const ADMIN_SOURCE = readText("app/(admin)/admin.css");
const ADMIN_TEXT = withoutComments(ADMIN_SOURCE);
const ADMIN = parseCssRules(ADMIN_TEXT);

const hasSelector = (rule: CssRule, pattern: RegExp) =>
  rule.selectors.some((selector) => pattern.test(selector));
/** アカウント画面・認証の画面・再設定のポップアップ・通知のクラスの規則 */
const isScreenRule = (rule: CssRule) => hasSelector(rule, /\.(?:acc|auth|pwr|swal)-/);
/** 「ログアウト」（別表A の 11 の後ろに先に置いた 2 つの規則） */
const isLogoutRule = (rule: CssRule) => hasSelector(rule, /\.acc-logout\b/);

/** 規則を比べられる形に（宣言は書かれた順。値の書き方はそろえる） */
const comparable = (rule: CssRule) => ({
  at: rule.at,
  selectors: rule.selectors,
  declarations: rule.entries.map(([name, value]) => [name, sameValue(value)]),
});
const notesIn = (css: string) => (css.match(/\/\*[\s\S]*?\*\//g) ?? []).map(normalizeCss);

const onlyRule = (rules: readonly CssRule[], selector: string, at: string | null = null) => {
  const hits = rules.filter((rule) => rule.at === at && rule.selectors.includes(selector));
  expect(hits, `${at ?? ""} ${selector}`).toHaveLength(1);
  return hits[0] as CssRule;
};

/** 今の見出しの規則（管理画面のほかの画面の h1・h2 が使う。残す） */
const ADMIN_H1 = ".admin-root h1";
const ADMIN_H2 = ".admin-root h2";
/** 画面の幅 768px 未満（認証の画面と再設定のポップアップの見出し。§2.10・§2.11.2・§2.13） */
const SMALL = "@media (max-width: 767.98px)";
/** 枠（.acc-root）の横幅 480px 未満（§2.9.10） */
const STACKED = "@container (max-width: 479.98px)";

describe("（ID なし）別表C・別表D の写し（11-8 別表C・別表D・§3.16）", () => {
  it("設計書の側の読み取り: 別表C の本体は .acc-root から確認のポップアップの押せない状態までの 72 の規則（.acc-logout の 2 つを含む）、別表D の本体は .auth-layout から通知の動きを減らす設定までの 77 の規則（@keyframes は数えない）で、どれも .acc- と、.auth-・.pwr-・.swal- のクラスの規則", () => {
    expect(C_BODY).toHaveLength(72);
    expect(C_BODY.filter(isLogoutRule).map(keyOf)).toEqual([
      ".acc-logout",
      ".acc-logout:hover, .acc-logout:active",
    ]);
    expect([C_BODY.at(0), C_BODY.at(-1)].map((rule) => rule && keyOf(rule))).toEqual([
      ".acc-root",
      '.acc-confirm__cancel[aria-disabled="true"], .acc-confirm__ok[aria-disabled="true"]',
    ]);
    expect(new Set(C_BODY.map((rule) => rule.at))).toEqual(
      new Set([null, "@container (max-width: 759.98px)", STACKED, "@media (max-width: 949.98px)"]),
    );
    expect(D_BODY).toHaveLength(77);
    expect([D_BODY.at(0), D_BODY.at(-1)].map((rule) => rule && keyOf(rule))).toEqual([
      ".auth-layout",
      "@media (prefers-reduced-motion: reduce) .swal-modal, .swal-modal[data-closing]",
    ]);
    expect(new Set(D_BODY.map((rule) => rule.at))).toEqual(
      new Set([null, SMALL, "@media (prefers-reduced-motion: reduce)"]),
    );
    for (const selector of C_BODY.flatMap((rule) => rule.selectors)) {
      expect(selector).toMatch(/^\.acc-/);
    }
    for (const selector of D_BODY.flatMap((rule) => rule.selectors)) {
      expect(selector).toMatch(/^\.(?:auth|pwr|swal)-/);
    }
  });

  it("別表C の本体（.acc-logout を除く）→ その 1.3 版の塊 → 別表D の本体 → その 1.3 版の塊 の各規則が、admin.css に同じ並びで 1 つずつあり、セレクタ・@media と @container・宣言（書かれた順と値）が同じ。ほかに .acc-・.auth-・.pwr-・.swal- のクラスの規則は無い", () => {
    const expected = [
      ...C_BODY.filter((rule) => !isLogoutRule(rule)),
      ...C_ADDED,
      ...D_BODY,
      ...D_ADDED,
    ];
    const actual = ADMIN.filter((rule) => isScreenRule(rule) && !isLogoutRule(rule));
    expect(actual.map(keyOf)).toEqual(expected.map(keyOf));
    expect(actual.map(comparable)).toEqual(expected.map(comparable));
  });

  it(".acc-logout の規則は 2 つのまま（別表C を写した所では重ねて書かない）", () => {
    expect(ADMIN.filter(isLogoutRule).map(keyOf)).toEqual(C_BODY.filter(isLogoutRule).map(keyOf));
  });

  it("本体の注記（別表C は「ログアウト」の 1 つを除いて 15、別表D は 43）が、admin.css に同じ文で、書かれた順に残る", () => {
    const notes = [
      ...notesIn(APPENDIX_C.body).filter((note) => !note.startsWith("/* 「ログアウト」の焦点")),
      ...notesIn(APPENDIX_D.body),
    ];
    expect(notes).toHaveLength(15 + 43);
    const adminNotes = notesIn(ADMIN_SOURCE);
    let from = 0;
    for (const note of notes) {
      const index = adminNotes.indexOf(note, from);
      expect(index, `${note} が、前の注記より後ろに無い`).toBeGreaterThanOrEqual(0);
      from = index + 1;
    }
  });

  it("写した規則が使う変数は、どれも .admin-root か .acc-root に定義がある。.acc-root の変数（--p・--line-ctl ほか）を使うのは .acc-root の中の規則だけ", () => {
    const namesOf = (selector: string) =>
      new Set(
        ADMIN.filter((rule) => rule.at === null && rule.selectors.includes(selector))
          .flatMap((rule) => rule.entries.map(([name]) => name))
          .filter((name) => name.startsWith("--")),
      );
    const rootNames = namesOf(".admin-root");
    const accountNames = namesOf(".acc-root");
    expect(accountNames.size).toBe(11);
    for (const rule of ADMIN.filter(isScreenRule)) {
      const inAccount = rule.selectors.every((selector) => /^\.acc-root(?![\w-])/.test(selector));
      for (const [name, value] of rule.entries) {
        for (const [, used = ""] of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
          const defined = rootNames.has(used) || (inAccount && accountNames.has(used));
          expect(defined, `${keyOf(rule)} { ${name}: ${value} }`).toBe(true);
        }
      }
    }
  });
});

describe("（ID なし）認証の画面の高さと、招待のリンクの通知の動き（11-8 §2.10・§2.12.4）", () => {
  it(".auth-layout の最小の高さは min-height: 100vh と min-height: 100dvh の 2 つをこの順に書く（100dvh が使えない端末では 100vh）", () => {
    for (const [label, rules] of [
      ["設計書", D_BODY],
      ["admin.css", ADMIN],
    ] as const) {
      expect(valuesOf(onlyRule(rules, ".auth-layout"), "min-height"), label).toEqual([
        "100vh",
        "100dvh",
      ]);
    }
  });

  it("@keyframes swal-show・swal-hide が別表D と同じ中身で 1 つずつあり、箱が表示 0.3 秒・消去 0.15 秒で使う。受験者側の exam-swal-show・exam-swal-hide とは名前が違う", () => {
    expect([...ADMIN_TEXT.matchAll(/@keyframes\s+([\w-]*swal[\w-]*)/g)].map((m) => m[1])).toEqual([
      "swal-show",
      "swal-hide",
    ]);
    const spec = withoutComments(APPENDIX_D.body);
    for (const name of ["swal-show", "swal-hide"]) {
      expect(sameValue(keyframesText(ADMIN_TEXT, name)), name).toBe(
        sameValue(keyframesText(spec, name)),
      );
    }
    expect(decl(ADMIN, ".swal-modal", "animation")).toBe("swal-show 0.3s");
    expect(decl(ADMIN, ".swal-modal[data-closing]", "animation")).toBe("swal-hide 0.15s forwards");
  });

  it("prefers-reduced-motion: reduce では、箱の表示と消去の動きを none にする（ふだんの規則と同じ詳細度で、後ろにある）", () => {
    const reduce = "@media (prefers-reduced-motion: reduce)";
    for (const selector of [".swal-modal", ".swal-modal[data-closing]"]) {
      expect(decl(ADMIN, selector, "animation", reduce), selector).toBe("none");
      const usual = ADMIN.findLastIndex(
        (rule) =>
          rule.at === null &&
          rule.selectors.includes(selector) &&
          rule.declarations.has("animation"),
      );
      expect(ADMIN.indexOf(onlyRule(ADMIN, selector, reduce)), selector).toBeGreaterThan(usual);
    }
  });
});

describe("（ID なし）1.3 版で足した規則（11-8 別表C・別表D の 1.3 版の塊）", () => {
  it("設計書の側の読み取り: 別表C の塊は見出しの下の余白 0 と、縦に並べたリンクの欄の flex: none の 2 つ。別表D の塊は 4 つの見出しの大きさと余白（画面の幅 768px 未満の大きさを含む）、カードの代わりに出す文の中央揃え、再設定のポップアップの幅の上限と、送信のあとの迷惑メールの案内の折り返しの 9 つ", () => {
    expect(C_ADDED.map(comparable)).toEqual([
      {
        at: null,
        selectors: [".acc-root .acc-ph h1", ".acc-root .acc-card h2", ".acc-root .acc-sec"],
        declarations: [["margin-bottom", "0"]],
      },
      {
        at: STACKED,
        selectors: [".acc-root .acc-lk input"],
        declarations: [["flex", "none"]],
      },
    ]);
    expect(D_ADDED.map(keyOf)).toEqual([
      ".admin-root .auth-title",
      ".admin-root .auth-reset__title",
      ".admin-root .pwr-title",
      ".admin-root .swal-title",
      `${SMALL} .admin-root .auth-title, .admin-root .pwr-title`,
      `${SMALL} .admin-root .auth-reset__title`,
      ".auth-reset__notice",
      ".pwr-dialog",
      ".pwr-hint",
    ]);
  });

  it("別表C の見出し（h1・h2）: 下の余白 0 の指定は今の .admin-root h1・h2（下 16px・12px）より詳細度が高く、本体の .acc-root * の余白 0 に戻す。文字の大きさ（22px・15px・15px）は本体の指定が .admin-root h1・h2 に勝つ", () => {
    expect(decl(ADMIN, ".acc-root *", "margin")).toBe("0");
    for (const [selector, element, fontSize] of [
      [".acc-root .acc-ph h1", ADMIN_H1, "22px"],
      [".acc-root .acc-card h2", ADMIN_H2, "15px"],
      [".acc-root .acc-sec", ADMIN_H2, "15px"],
    ] as const) {
      expect(
        compareSpecificity(specificity(".acc-root *"), specificity(element)),
        `${element} が .acc-root * に勝つ`,
      ).toBeLessThan(0);
      expect(
        compareSpecificity(specificity(selector), specificity(element)),
        `${selector} が ${element} に勝つ`,
      ).toBeGreaterThan(0);
      expect(decl(ADMIN, selector, "margin-bottom"), selector).toBe("0");
      expect(decl(C_BODY, selector, "font-size"), selector).toBe(fontSize);
    }
  });

  it("別表D の見出し（h1・h2）: 本体のクラス 1 つの指定は .admin-root h1・h2（20px・16px と下の余白）より弱いので、本体の font-size と margin のすべての宣言を、同じ @media・同じ値で、それより詳細度の高い .admin-root を付けた指定で書く", () => {
    const written = (rules: readonly CssRule[], selector: string) =>
      rules
        .filter((rule) => rule.selectors.includes(selector))
        .flatMap((rule) =>
          rule.entries
            .filter(([name]) => name === "font-size" || name.startsWith("margin"))
            .map(([name, value]) => `${rule.at ?? ""} ${name}: ${sameValue(value)}`.trim()),
        );
    for (const [title, element, expected] of [
      [".auth-title", ADMIN_H1, ["margin: 0", "font-size: 23px", `${SMALL} font-size: 19px`]],
      [
        ".auth-reset__title",
        ADMIN_H1,
        ["margin: 0", "font-size: 36px", `${SMALL} font-size: 28px`],
      ],
      [".pwr-title", ADMIN_H2, ["margin: 0", "font-size: 23px", `${SMALL} font-size: 19px`]],
      [".swal-title", ADMIN_H2, ["margin: 0 0 0.4em", "font-size: 30px"]],
    ] as const) {
      const strong = `.admin-root ${title}`;
      expect(written(D_BODY, title), title).toEqual(expected);
      expect(written(ADMIN, strong), strong).toEqual(expected);
      expect(
        compareSpecificity(specificity(title), specificity(element)),
        `${element} が ${title} に勝つ`,
      ).toBeLessThan(0);
      expect(
        compareSpecificity(specificity(strong), specificity(element)),
        `${strong} が ${element} に勝つ`,
      ).toBeGreaterThan(0);
    }
  });

  it("1.3 版の塊に足していない 2 つは、同じ詳細度の今の指定より後ろにあって勝つ: 確認のポップアップの見出し .acc-confirm h2（.admin-root h2 の後ろ）と、通知の警告のアイコンの box-sizing: content-box（.admin-root * の border-box の後ろ。80px は枠の内側）", () => {
    for (const [selector, current, property, value] of [
      [".acc-confirm h2", ADMIN_H2, "margin", "0"],
      [".acc-confirm h2", ADMIN_H2, "font-size", "16px"],
      [".swal-icon-warning", ".admin-root *", "box-sizing", "content-box"],
    ] as const) {
      expect(decl(ADMIN, selector, property), selector).toBe(value);
      expect(compareSpecificity(specificity(selector), specificity(current)), selector).toBe(0);
      expect(ADMIN.indexOf(onlyRule(ADMIN, selector)), selector).toBeGreaterThan(
        ADMIN.indexOf(onlyRule(ADMIN, current)),
      );
    }
  });

  it("リンクの欄: 欄とボタンを縦に並べる幅（枠の横幅 480px 未満）では flex: none で、flex: 1 と高さ 40px を決める本体の規則と同じ詳細度で後ろにある。欄の高さを決める規則は本体の 40px だけ", () => {
    const input = ".acc-root .acc-lk input";
    expect(decl(ADMIN, ".acc-root .acc-lk", "flex-direction", STACKED)).toBe("column");
    expect(decl(ADMIN, input, "height")).toBe("40px");
    expect(decl(ADMIN, input, "flex")).toBe("1");
    expect(decl(ADMIN, input, "flex", STACKED)).toBe("none");
    expect(ADMIN.indexOf(onlyRule(ADMIN, input, STACKED))).toBeGreaterThan(
      ADMIN.indexOf(onlyRule(ADMIN, input)),
    );
    const sized = ADMIN.filter(
      (rule) =>
        rule.selectors.includes(input) &&
        rule.entries.some(([name]) => /^(?:min-|max-)?height$/.test(name)),
    );
    expect(sized.map(keyOf)).toEqual([input]);
  });

  it("再設定のポップアップ（.pwr-dialog）の幅の上限は、本体の幅 min(420px, 画面の幅 − 32px) の画面の側と同じで、標準のポップアップ（作り直しの確認）と同じ値（ブラウザの既定の dialog の上限に縮められない。§2.2.4）", () => {
    const limit = "calc(100vw - 32px)";
    expect(decl(ADMIN, ".pwr-dialog", "max-width")).toBe(limit);
    expect(decl(ADMIN, ".adm-popup-std", "max-width")).toBe(limit);
    for (const popup of [".pwr-dialog", ".acc-confirm"]) {
      expect(decl(ADMIN, popup, "width"), popup).toBe(`min(420px, ${limit})`);
    }
  });

  it("カードの代わりに出す文の行（.auth-reset__notice）は中央揃えだけを決め、余白を付けない（行の間は .auth-reset の間 20px。§2.13.3）", () => {
    expect(comparable(onlyRule(ADMIN, ".auth-reset__notice")).declarations).toEqual([
      ["text-align", "center"],
    ]);
    expect(decl(ADMIN, ".auth-reset", "gap")).toBe("20px");
    expect(findDecl(D_BODY, ".auth-reset__notice", "text-align")).toBeUndefined();
  });

  it("送信のあとの迷惑メールの案内（.pwr-hint）は、折り返す所だけを決める: 1 行目は「迷惑メールの」まで（14 文字。幅の上限は 14.5 文字分）で、文節の切れ目で折り返す（文字の大きさ・行間・色は本文の .pwr-text、段落の間は .pwr-sent の 8px のまま。§2.13.1）", () => {
    expect(comparable(onlyRule(ADMIN, ".pwr-hint")).declarations).toEqual([
      ["max-width", "14.5em"],
      ["word-break", "auto-phrase"],
    ]);
    // 幅の上限は、文の形から決めた（文を変えたら、上の幅も見直す）
    const hint = AUTH_TEXTS.resetSentHint;
    const firstLine = hint.slice(0, hint.indexOf("フォルダも"));
    expect(firstLine).toBe("届かないときは、迷惑メールの");
    expect(firstLine).toHaveLength(14);
    expect(decl(ADMIN, ".pwr-sent", "gap")).toBe("8px");
  });
});

describe("（ID なし）§2.9〜§2.13 の表と文の大きさ・間・余白が、admin.css（別表C・別表D の写し）の値と同じ", () => {
  /** 節（#### {番号} の見出しから、次の見出しの手前まで） */
  const sectionOf = (no: string): string => {
    const from = SPEC.indexOf(`\n#### ${no} `);
    const length = SPEC.slice(from + 1).search(/\n#{2,4} /);
    if (from < 0 || length < 0) throw new Error(`§${no} が無い`);
    return SPEC.slice(from, from + 1 + length);
  };
  /** 1 行に 1 つ: 節、その節の文「」、admin.css のセレクタ（狭い幅の値は @media を前に付ける）と宣言 */
  const SIZES = `
    §2.9.1 「見出しの部とログイン情報の部の間は 32px」 .acc-page { flex-direction: column; gap: 32px }
    §2.9.1 「見出しの部の上の余白 32px」 .acc-root { margin-top: 32px }
    §2.9.1 「縦に並べ、間 20px、左右の中央」 .acc-profile { gap: 20px }
    §2.9.2 「22px・太さ 700・行間 1.3・#1F2933」 .acc-root .acc-ph h1 { font-size: 22px; font-weight: 700; line-height: 1.3 }
    §2.9.2 「13px・#5F6B78・上 4px。見出しの塊の下 18px」 .acc-root .acc-ph p { font-size: 13px; margin-top: 4px }
    §2.9.2 「見出しの塊の下 18px」 .acc-root .acc-ph { margin-bottom: 18px }
    §2.9.2 「15px・太さ 700・上 28px」 .acc-root .acc-sec { font-size: 15px; font-weight: 700; margin-top: 28px }
    §2.9.2 「12.5px・#5F6B78・上 4px」 .acc-root .acc-sd { font-size: 12.5px; margin-top: 4px }
    §2.9.2 「14px・行間 1.6、文字 #1F2933」 .acc-root { font-size: 14px; line-height: 1.6 }
    §2.9.4 「11px・太さ 700・地 #FFF4E5・文字 #B45309・角丸 999px・余白 1px 8px」 .acc-root .acc-tag { font-size: 11px; font-weight: 700; border-radius: 999px; padding: 1px 8px }
    §2.9.4 「リンクの行の下、右寄せ、上 10px」 .acc-root .acc-rotate-row { justify-content: flex-end; margin-top: 10px }
    §2.9.4 「枠 1px #F3D9B1、文字 #B45309・13px・太さ 600、角丸 9px、最小の高さ 36px、内側の余白 6px 14px」 .acc-root .acc-rotate { border: 1px solid #f3d9b1; font-size: 13px; font-weight: 600; border-radius: 9px; min-height: 36px; padding: 6px 14px }
    §2.9.4 「16px・太さ 700・#1A1A1A・行間 1.5」 .acc-confirm h2 { font-size: 16px; font-weight: 700; line-height: 1.5 }
    §2.9.4 「14px・#4C4B4B・行間 1.6・上 8px」 .acc-confirm p { font-size: 14px; line-height: 1.6; margin: 8px 0 0 }
    §2.9.4 「右寄せ・間 12px・上 20px」 .acc-confirm__actions { justify-content: flex-end; gap: 12px; margin-top: 20px }
    §2.9.4 「13px・太さ 500・角丸 8px・最小 100×40px」 .acc-confirm__cancel { font-size: 13px; font-weight: 500; border-radius: 8px; min-width: 100px; min-height: 40px }
    §2.9.4 「白・13px・太さ 600・角丸 8px・最小 100×40px」 .acc-confirm__ok { font-size: 13px; font-weight: 600; border-radius: 8px; min-width: 100px; min-height: 40px }
    §2.9.5 「角丸 14px・余白 20px 22px」 .acc-root .acc-card { border-radius: 14px; padding: 20px 22px }
    §2.9.5 「横幅いっぱい。上 16px」 .acc-root .acc-admins { margin-top: 16px }
    §2.9.5 「見出しの行 12px・太さ 700・#5F6B78」 .acc-root .acc-admins th { font-size: 12px; font-weight: 700 }
    §2.9.5 「行の間の線 1px #E3E8EE、セルの余白 8px 10px」 .acc-root .acc-admins td { border-top: 1px solid #e3e8ee; padding: 8px 10px }
    §2.9.6 「枠 1px #D5D5D5、角丸 8px、内側の余白 32px」 .acc-pcard { border: 1px solid #d5d5d5; border-radius: 8px; padding: 32px; min-width: 360px }
    §2.9.6 「縦に並べ、間 16px。最小の幅 360px」 .acc-pcard--profile { gap: 16px }
    §2.9.6 「ラベルと入力欄を縦に並べ、間 5px」 .acc-field { gap: 5px }
    §2.9.6 「#000000・16px・行間 1.5・字間 −1px・太さ 600」 .acc-label { font-size: 16px; line-height: 1.5; letter-spacing: -1px; font-weight: 600 }
    §2.9.6 「16px・#4C4B4B、地は透明、内側の余白 左右 8px、高さ 40px」 .acc-input { font-size: 16px; padding: 0 8px; height: 40px }
    §2.9.7 「横に並べ、間 64px」 .acc-pcard--cred { gap: 64px }
    §2.9.7 「左右の幅の比は 7:4（参照元の画面の 1440px で 653:373）。各組の最小の幅 280px」 .acc-cred-email { flex: 7 1 0; min-width: 280px }
    §2.9.7 「左右の幅の比は 7:4」 .acc-cred-pass { flex: 4 1 0; min-width: 280px }
    §2.9.7 「#1A1A1A・18px・行間 1.5・字間 −1px・太さ 600」 .acc-ctitle { font-size: 18px; line-height: 1.5; letter-spacing: -1px; font-weight: 600 }
    §2.9.7 「2 つの見出しの太さが 500 になる」 .acc-pcard--cred:has(.acc-cred-email:hover) .acc-ctitle { font-weight: 500 }
    §2.9.7 「欄の組はラベルと欄の間 8px」 .acc-cred-email .acc-field { gap: 8px }
    §2.9.7 「角丸 8px、白・13px・太さ 600、地 #397F94、内側の余白 上下 7px・左右 10px、最小 150×45px、左寄せ」 .acc-btn-primary { border-radius: 8px; font-size: 13px; font-weight: 600; padding: 7px 10px; min-width: 150px; min-height: 45px; align-self: flex-start }
    §2.9.8 「縦に並べ、間 8px」 .acc-cred-pass { flex-direction: column; gap: 8px }
    §2.9.8 「角丸 8px、#4C4B4B・13px・太さ 500、地 #F2F4F8、内側の余白 上下 7px・左右 10px、最小 150×45px」 .acc-btn-grey { border-radius: 8px; font-size: 13px; font-weight: 500; padding: 7px 10px; min-width: 150px; min-height: 45px }
    §2.11.2 「まとまりの間 30px、入力のまとまりの中の間 20px」 .auth-form { gap: 30px }
    §2.11.2 「入力のまとまりの中の間 20px」 .auth-fields { gap: 20px }
    §2.11.2 「23px・太さ 600・#4C4B4B・行間 1.4」 .auth-title { font-size: 23px; font-weight: 600; line-height: 1.4 }
    §2.11.2 「画面の幅 768px 未満で 19px」 @media (max-width: 767.98px) .auth-title { font-size: 19px }
    §2.11.2 「18px・#D5D5D5・線の太さ 2」 .auth-input__icon svg { width: 18px; height: 18px; stroke-width: 2 }
    §2.11.2 「12px・rgba(37,37,37,0.8)」 .auth-forgot { font-size: 12px; color: rgba(37,37,37,0.8) }
    §2.11.2 「最小 150×45px、外側の余白 上下 8px、角丸 10px、15px・太さ 600」 .auth-submit { min-width: 150px; min-height: 45px; margin: 8px 0; border-radius: 10px; font-size: 15px; font-weight: 600 }
    §2.11.2 「横に並べ、間 20px、左右の中央。「アカウントをお持ちでない方はこちら」（13px・#4C4B4B）」 .auth-switch { gap: 20px; justify-content: center; font-size: 13px }
    §2.11.2 「#377A8F・太さ 500・行間 1.5」 .auth-switch a { font-weight: 500; line-height: 1.5 }
    §2.11.2 「高さ 45px、地 白、枠 1px #7C90B9、角丸 10px、16px・太さ 400・#4C4B4B・字間 1px、内側の余白 左 50px・右 10px」 .auth-input { height: 45px; border-radius: 10px; font-size: 16px; font-weight: 400; letter-spacing: 1px; padding: 0 10px 0 50px }
    §2.11.2 「欄の左から 10px の位置にある幅 40px の枠の中央」 .auth-input__icon { left: 10px; width: 40px; align-items: center; justify-content: center }
    §2.11.4 「20×20px のボタン」 .auth-reveal svg { width: 20px; height: 20px; stroke-width: 2 }
    §2.12.2 「まとまりの間 32px、入力のまとまりの中の間 20px」 .auth-form--signup { gap: 32px }
    §2.12.2 「18px・#D5D5D5・線の太さ 1.5」 .auth-form--signup .auth-input__icon svg { stroke-width: 1.5 }
    §2.12.4 「角丸 5px、幅 500px（最大 100%）、内側の余白 20px」 .swal-modal { border-radius: 5px; width: 500px; max-width: 100%; padding: 20px }
    §2.12.4 「80×80px（枠の内側）、枠 4px #FACEA8、丸、外側の余白 上 20px・左右 auto・下 30px。中に「!」（60px・行間 80px・#F8BB86」 .swal-icon-warning { width: 80px; height: 80px; border: 4px solid #facea8; border-radius: 50%; margin: 20px auto 30px; font-size: 60px; line-height: 80px; color: #f8bb86 }
    §2.12.4 「30px・太さ 600・#595959、下 0.4em」 .swal-title { font-size: 30px; font-weight: 600; margin: 0 0 0.4em }
    §2.12.4 「18px・太さ 300・#545454・行間 normal」 .swal-content { font-size: 18px; font-weight: 300; line-height: normal }
    §2.13.1 「白・角丸 8px・影 15px 0 35px rgba(26,26,26,0.08)・内側の余白 30px・幅 420px」 .pwr-dialog { border-radius: 8px; box-shadow: 15px 0 35px rgba(26,26,26,0.08); padding: 30px }
    §2.13.1 「入力の形の全体は間 16px」 .pwr-form { gap: 16px }
    §2.13.1 「文字の組 | 縦に並べ、間 8px」 .pwr-texts { gap: 8px }
    §2.13.1 「23px・太さ 600・行間 1.4・#4C4B4B」 .pwr-title { font-size: 23px; font-weight: 600; line-height: 1.4 }
    §2.13.1 「画面の幅 768px 未満で 19px」 @media (max-width: 767.98px) .pwr-title { font-size: 19px }
    §2.13.1 「15px・行間 1.5・#4C4B4B」 .pwr-text { font-size: 15px; line-height: 1.5 }
    §2.13.1 「高さ 45px、最小の幅 250px、地 #FFFFFF、枠 1px #949494、角丸 5px、内側の余白 左右 10px」 .pwr-input { height: 45px; min-width: min(250px,100%); border-radius: 5px; padding: 0 10px }
    §2.13.1 「横に並べ、間 20px、右寄せ、最小の高さ 45px」 .pwr-actions { gap: 20px; justify-content: flex-end; min-height: 45px }
    §2.13.1 「角丸 8px、文字 #5D636F・15px・太さ 600、地 #F1F2F3、内側の余白 上下 8px、最小 100×35px」 .pwr-close { border-radius: 8px; font-size: 15px; font-weight: 600; padding: 8px 0; min-width: 100px; min-height: 35px }
    §2.13.1 「角丸 5px、白・15px・太さ 600、地 #397F94、内側の余白 左右 16px、最小 100×35px」 .pwr-send { border-radius: 5px; font-size: 15px; font-weight: 600; padding: 0 16px; min-width: 100px; min-height: 35px }
    §2.13.1 「見出しの行 | 横に並べ、間 16px」 .pwr-sent-head { gap: 16px }
    §2.13.1 「50×50px・#4C4B4B」 .pwr-sent-head svg { width: 50px; height: 50px }
    §2.13.3 「36px・太さ 600・#4C4B4B・行間 1.2・中央揃え」 .auth-reset__title { font-size: 36px; font-weight: 600; line-height: 1.2; text-align: center }
    §2.13.3 「画面の幅 768px 未満で 28px」 @media (max-width: 767.98px) .auth-reset__title { font-size: 28px }
    §2.13.3 「最大の幅 400px、左右の中央」 .auth-reset { max-width: 400px; margin: 0 auto }
    §2.13.3 「枠 1px #D5D5D5、角丸 8px、内側の余白 16px、縦に並べ、間 20px」 .auth-reset__card { border: 1px solid #d5d5d5; border-radius: 8px; padding: 16px; gap: 20px }
    §2.13.3 「15px・太さ 500・行間 1.5・中央揃え。ラベルと欄の間 5px」 .auth-reset__label { font-size: 15px; font-weight: 500; line-height: 1.5; text-align: center }
    §2.13.3 「ラベルと欄の間 5px」 .auth-reset__field { gap: 5px }
    §2.13.3 「高さ 48px、枠 1px #949494、角丸 5px、内側の余白 10px」 .auth-reset__input { height: 48px; border-radius: 5px; padding: 10px }
    §2.13.3 「角丸 6px、太さ 600、内側の余白 上下 15px・左右 25px、最小の高さ 45px、横幅いっぱい」 .auth-reset__submit { border-radius: 6px; font-weight: 600; padding: 15px 25px; min-height: 45px; width: 100% }
  `;
  const rows = SIZES.trim()
    .split("\n")
    .map((line): [string, string, string, string] => {
      const m = /^§([\d.]+) 「(.+)」 (.+?) \{ (.+) \}$/.exec(line.trim());
      if (m === null) throw new Error(`読めない行: ${line}`);
      return [m[1]!, m[2]!, m[3]!, m[4]!];
    });

  it.each(rows)("§%s の「%s」は %s { %s }", (no, phrase, target, declarations) => {
    expect(sectionOf(no)).toContain(phrase);
    const at = target.startsWith(SMALL) ? SMALL : null;
    const selector = at === null ? target : target.slice(at.length + 1);
    for (const declaration of declarations.split("; ")) {
      const [name = "", value] = declaration.split(": ");
      expect(sameValue(decl(ADMIN, selector, name, at)), name).toBe(value);
    }
  });
});

describe("（ID なし）新しい画面の要素にも当たる広い規則（§3.16）", () => {
  it("画面・部品のクラスの付かないセレクタの規則は、body・箱の大きさの数え方・h1・h2・a・管理画面に共通の焦点の枠の 6 つだけで、宣言もこのとおり（!important も無い）。別表C・別表D と 1.3 版の塊の詳細度は、これに勝つように決めた", () => {
    /** 画面・部品のクラスが無い（根の .admin-root と .adm-focus-scope だけ） */
    const isBroad = (selector: string) =>
      !/\.[a-z]/.test(selector.replace(/\.(?:admin-root|adm-focus-scope)(?![\w-])/g, ""));
    const broad = ADMIN.filter((rule) => rule.selectors.some(isBroad)).map((rule) => [
      keyOf(rule),
      ...rule.entries.map(([name, value]) => `${name}: ${sameValue(value)}`),
    ]);
    expect(broad.filter(([key]) => key !== ".admin-root")).toEqual([
      ["body", "margin: 0"],
      [".admin-root *, .admin-root *::before, .admin-root *::after", "box-sizing: border-box"],
      [ADMIN_H1, "font-size: 20px", "margin: 0 0 16px"],
      [ADMIN_H2, "font-size: 16px", "margin: 0 0 12px"],
      [".admin-root a", "color: var(--admin-primary)"],
      [
        ":where(.admin-root, .adm-focus-scope) :focus-visible",
        "outline: 2px solid #3f8da5",
        "outline-offset: 2px",
      ],
    ]);
  });
});

describe("（ID なし）作り直す前の画面の CSS の片付け（§3.16・§4.3）", () => {
  it("作り直す前の認証の画面とアカウント画面の規則（.auth-page・.auth-card*・.field*・.btn--*・.notice*・.panel・.data-table*・.muted・.account-*・.invite-block*）が無い", () => {
    const old = ADMIN.flatMap((rule) => rule.selectors).filter((selector) =>
      /\.(?:auth-(?:page|card)|field|btn--|notice|panel|data-table|muted|account-|invite-block)/.test(
        selector,
      ),
    );
    expect(old).toEqual([]);
  });

  it("ほかの画面と部品が使う規則は残り、1 つずつある: ボタン（.btn とその押せない状態・.icon-btn）・通知（.toast*）・ポップアップ（.dialog*）・.pre-line・.illustration*・.visually-hidden・見つからない画面の .admin-unavailable・.admin-root a", () => {
    for (const selector of [
      ".btn",
      '.btn[aria-disabled="true"]',
      ".icon-btn",
      ".toast-region",
      ".toast",
      ".toast--error",
      ".toast__title",
      ".toast--pill",
      ".dialog",
      ".dialog--wide",
      ".dialog::backdrop",
      ".dialog__inner",
      ".dialog__header",
      ".dialog__title",
      ".dialog__body",
      ".dialog__footer",
      ".pre-line",
      ".illustration",
      ".illustration--fallback",
      ".admin-root .visually-hidden",
      ".admin-unavailable",
      ".admin-root a",
    ]) {
      expect(onlyRule(ADMIN, selector).entries.length, selector).toBeGreaterThan(0);
    }
  });
});

describe("（ID なし）規則の読み取り（css-rules.ts）", () => {
  it.each([
    [
      "@media の中の @container",
      "@media print { @container (width < 1px) { .a { flex: none; } } }",
    ],
    [
      "@container の中の @media",
      "@container (width < 1px) { @media print { .a { flex: none; } } }",
    ],
    ["@supports", "@supports (display: grid) { .a { padding: 0; } }"],
    ["@layer", "@layer base { .a { font-size: 60px !important; } }"],
    ["規則の中の規則", ".a { color: red; .b { font-size: 60px; } }"],
    ["@media の中の、規則の中の規則", "@media print { .a { &:hover { opacity: 0.5; } } }"],
  ])("%s は、中の規則を見落とさないように例外にする", (_, css) => {
    expect(() => parseCssRules(css)).toThrow();
  });

  it("値の比べは、16 進の色の大文字小文字と空白だけをそろえる。関数の名前と開きかっこの間の空白は残す（ブラウザは宣言を捨てる）", () => {
    expect(sameValue("1px  solid #AABBCC")).toBe(sameValue("1px solid #aabbcc"));
    expect(sameValue("min( 420px , calc(100vw - 32px) )")).toBe("min(420px,calc(100vw - 32px))");
    expect(sameValue("min (420px, 1px)")).not.toBe(sameValue("min(420px, 1px)"));
    expect(sameValue("calc(100vw - 32px)")).not.toBe(sameValue("calc(100vw-32px)"));
  });
});
