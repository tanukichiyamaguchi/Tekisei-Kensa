// お知らせの CSS の写し（ID なし。11-8 §2.2.4・§2.8・§3.16、別表B）。11-8 の別表B の本体（見出し「1.5 版…」より前のただ 1 つの css の塊）と、
// その見出しの次の、1.5 版で足した規則の塊を読み、app/(admin)/admin.css に次があることを確かめる。
// - 本体 → 1.5 版の塊 の各規則が、同じセレクタ・同じ @media・同じ宣言（書かれた順と値。prettier が書き換える、空白・16 進の色の大文字小文字・小数の
//   0 はそろえて比べる。引用符の中は 1 字も違わない）で、間にほかの規則をはさまずに 1 つずつある。ほかに .ann- のクラスの規則は無い
// - 本体の注記（K-49 の参照元の値、推定の所、アプリで足した所）も、書かれた順に残る
// - 見出し 2 の大きさと余白が、今の .admin-root h2 に勝つこと（A・D の下の余白は 1.5 版の規則で勝つ）
// - お知らせが画面より高いときのキーボードの焦点（1.5 版の規則。「閉じる」の焦点の枠が層の縁で切れず、層そのものの枠が画面の中に出る形）
// - §2.2.4・§2.8.2・§2.8.6 の表に書いた大きさ・間・余白・動きが、admin.css の値と同じこと（別表B と admin.css をそろって書き違えたときに気づく）
// - ほかの画面に当たらず（どのセレクタも .ann- から始まる）、開く前の dialog を見せず、11-6 のアイコンの色の規則と、結果詳細の画面が読む CSS の
//   規則が、お知らせの中に当たらないこと（admin.css のほかの広い規則は account-auth-css.test.ts）
// - 値と @media の書き方をそろえる補助（css-rules.ts の normalizeValue・normalizeAt）が、違う値を同じとみなさないこと
// 色の比（K-49。M7-misc-45・46 のお知らせの分）は admin-frame-css.test.ts
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  compareSpecificity,
  cssBlocksIn,
  decl,
  keyOf,
  normalizeAt,
  normalizeCss,
  normalizeValue,
  parseCssRules,
  readCss,
  sectionBetween,
  specificity,
  variablesOf,
  withoutComments,
  type CssRule,
} from "./css-rules";

const readText = (pathFromRoot: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${pathFromRoot}`, import.meta.url)), "utf8");

const SPEC = readText("docs/基本設計/11_参照元の更新/11-8_管理画面の枠・アカウント・お知らせ.md");

/** 別表B の、本体（見出し「1.5 版…」より前のただ 1 つの css の塊）と、その見出しの次の、1.5 版で足した規則の塊（どちらもコメントを含む） */
const APPENDIX = (() => {
  const section = sectionBetween(SPEC, "\n## 別表B ", "\n## 別表C ");
  const heading = "\n### 1.5 版（PR-7.16）で足した規則（別表B）\n";
  const at = section.indexOf(heading);
  if (at < 0) throw new Error(`見つからない: ${heading.trim()}`);
  const [body, ...others] = cssBlocksIn(section.slice(0, at));
  const [added, ...more] = cssBlocksIn(section.slice(at));
  if (body === undefined || added === undefined || others.length + more.length > 0) {
    throw new Error("別表B の css の塊の数が違う");
  }
  return { body, added };
})();
const BODY = parseCssRules(withoutComments(APPENDIX.body));
const ADDED = parseCssRules(withoutComments(APPENDIX.added));

/** admin.css（コメントを含む）と、その規則 */
const ADMIN_SOURCE = readText("app/(admin)/admin.css");
const ADMIN = parseCssRules(withoutComments(ADMIN_SOURCE));
/** admin.css の、お知らせの塊（塊の前の注記から、次のアカウント画面の塊の前まで） */
const adminPart = () =>
  sectionBetween(
    ADMIN_SOURCE,
    "/* ---- 新機能のお知らせ（11-8 §2.8）",
    "/* ---- アカウント画面（11-8 §2.9）",
  );

const isAnnouncementRule = (rule: CssRule) =>
  rule.selectors.some((selector) => selector.includes(".ann-"));
/** 規則を比べられる形に（宣言は書かれた順。値と @media の書き方はそろえる） */
const comparable = (rule: CssRule) => ({
  at: normalizeAt(rule.at),
  selectors: rule.selectors,
  declarations: rule.entries.map(([name, value]) => [name, normalizeValue(value)]),
});
const notesIn = (css: string) => (css.match(/\/\*[\s\S]*?\*\//g) ?? []).map(normalizeCss);
/** 引用符の中の文字（書かれた順。注記の中は除く）。comparable は空白の数をそろえるので、書体の名前などは、書かれたまま比べる */
const quotedIn = (css: string) => withoutComments(css).match(/"[^"\n]*"/g) ?? [];

/** 画面の幅 520px 以下（A・D の見出し帯と本文の余白、見出しの大きさ） */
const NARROW = "@media (max-width: 520px)";
/** 今の見出しの規則（管理画面のほかの画面の h2 が使う。残す） */
const ADMIN_H2 = ".admin-root h2";
/** 背景の層（dialog 要素。お知らせが画面より高いときは、この層が縦に動く） */
const LAYER = ".ann-layer";
/** 管理画面に共通の焦点の枠（§2.2.6・別表A の 1。「閉じる」にも効く） */
const COMMON_FOCUS = ":where(.admin-root, .adm-focus-scope) :focus-visible";

const onlyRule = (selector: string, at: string | null = null) => {
  const hits = ADMIN.filter((rule) => rule.at === at && rule.selectors.includes(selector));
  expect(hits, `${at ?? ""} ${selector}`).toHaveLength(1);
  return hits[0] as CssRule;
};

describe("（ID なし）別表B の写し（11-8 別表B・§3.16）", () => {
  it("設計書の側の読み取り: 本体は .ann-layer から使い方の文の星までの 73 の規則で、どのセレクタも .ann- から始まる（お知らせの外の部品には当たらない）。@media は 520px 以下だけで、A・D の見出し帯・見出し 2・本文の 6 つ。1.5 版の塊は、A・D の見出し 2 の margin-bottom: 0 と、層の scroll-padding-block、層の焦点の枠の 3 つ", () => {
    expect(BODY).toHaveLength(73);
    expect([BODY.at(0), BODY.at(-1)].map((rule) => rule && keyOf(rule))).toEqual([
      ".ann-layer",
      ".ann-ht-v b svg",
    ]);
    for (const selector of [...BODY, ...ADDED].flatMap((rule) => rule.selectors)) {
      expect(selector).toMatch(/^\.ann-/);
    }
    const narrow = BODY.filter((rule) => rule.at !== null);
    expect(new Set(narrow.map((rule) => normalizeAt(rule.at)))).toEqual(
      new Set([normalizeAt(NARROW)]),
    );
    expect(narrow.map((rule) => rule.selectors.join(", "))).toEqual(
      [".ann-a", ".ann-d"].flatMap((root) =>
        [".ann-head", ".ann-head h2", ".ann-body"].map((part) => `${root} ${part}`),
      ),
    );
    expect(ADDED.map(comparable)).toEqual([
      {
        at: null,
        selectors: [".ann-a .ann-head h2", ".ann-d .ann-head h2"],
        declarations: [["margin-bottom", "0"]],
      },
      { at: null, selectors: [LAYER], declarations: [["scroll-padding-block", "4px"]] },
      {
        at: null,
        selectors: [`${LAYER}:focus-visible`],
        declarations: [
          ["outline", "3px solid #9cb4f2"],
          ["outline-offset", "-3px"],
        ],
      },
    ]);
  });

  it("本体の 73 → 1.5 版の 3 つの各規則が、admin.css に同じ並びで、続けて 1 つずつあり、セレクタ・@media・宣言（書かれた順と値）が同じ。引用符の中（書体の名前など）も同じ。ほかに .ann- のクラスの規則は無い", () => {
    const expected = [...BODY, ...ADDED];
    const from = ADMIN.findIndex(isAnnouncementRule);
    const actual = ADMIN.slice(from, from + expected.length);
    expect(actual.map(keyOf)).toEqual(
      expected.map((rule) => keyOf({ ...rule, at: rule.at === null ? null : NARROW })),
    );
    expect(actual.map(comparable)).toEqual(expected.map(comparable));
    expect(ADMIN.filter(isAnnouncementRule)).toHaveLength(expected.length);
    const quoted = quotedIn(adminPart());
    expect(quoted).toContain('"Noto Sans JP"');
    expect(quoted).toEqual([...quotedIn(APPENDIX.body), ...quotedIn(APPENDIX.added)]);
  });

  it("本体の注記 24（K-49 と書いたもの 13。参照元の値を残す）が、同じ文で、書かれた順に残る。ほかの注記は、塊の前の 1 つと、1.5 版の規則の前の 2 つだけ", () => {
    const body = notesIn(APPENDIX.body);
    expect(body).toHaveLength(24);
    expect(body.filter((note) => note.includes("K-49"))).toHaveLength(13);
    const [head, ...rest] = notesIn(adminPart());
    expect(head).toContain("11-8 の別表B を、並び・値・注記のまま写した");
    expect(rest.slice(0, body.length)).toEqual(body);
    const added = rest.slice(body.length);
    expect(added).toHaveLength(2);
    for (const note of added) expect(note).toContain("11-8 別表B の 1.5 版の塊（アプリ）");
  });

  it("置き場所は、別表A の「ログアウト」の後ろ、別表C のアカウント画面の前（別表A → B → C → D の並び）で、今の .admin-root h2 より後ろ", () => {
    const first = ADMIN.findIndex(isAnnouncementRule);
    const last = ADMIN.findLastIndex(isAnnouncementRule);
    expect(ADMIN[first - 1]).toBe(onlyRule(".acc-logout:hover"));
    expect(ADMIN[last + 1]?.selectors).toEqual([".acc-root"]);
    expect(first).toBeGreaterThan(ADMIN.indexOf(onlyRule(ADMIN_H2)));
  });

  it("使う変数は、A・D とも --ai-1・--ai-2・--ink・--muted の 4 つで、それぞれの根（.ann-a・.ann-d）に定義があり、その中の規則だけが使う", () => {
    for (const root of [".ann-a", ".ann-d"]) {
      const inside = ADMIN.filter((rule) =>
        rule.selectors.some((selector) => selector.startsWith(root)),
      );
      const used = inside.flatMap((rule) =>
        rule.entries.flatMap(([, value]) =>
          [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] ?? ""),
        ),
      );
      expect([...new Set(used)].sort(), root).toEqual(["--ai-1", "--ai-2", "--ink", "--muted"]);
      const defined = variablesOf(ADMIN, root);
      expect(
        used.filter((name) => !defined.has(name)),
        root,
      ).toEqual([]);
    }
    const others = ADMIN.filter(
      (rule) =>
        isAnnouncementRule(rule) &&
        !rule.selectors.some((selector) => /^\.ann-[ad](?![\w-])/.test(selector)),
    );
    expect(others.length).toBeGreaterThan(0);
    for (const rule of others) {
      expect(
        rule.entries.filter(([, value]) => value.includes("var(")),
        keyOf(rule),
      ).toEqual([]);
    }
  });
});

describe("（ID なし）お知らせの見出し 2 と、今の .admin-root h2（16px・下の余白 12px）の勝ち負け（11-8 §2.8.3〜§2.8.5、別表B の 1.5 版の塊）", () => {
  it("A・D: 下の余白 0 は、.ann-a *・.ann-d * の指定では .admin-root h2（0,1,1）に負けるので、1.5 版の規則（0,2,1）で勝つ。見出しとリードの間は、リードの上の余白 11px だけになる。大きさ 21px（画面の幅 520px 以下で 18px）は本体の指定が勝つ", () => {
    expect(decl(ADMIN, ADMIN_H2, "font-size")).toBe("16px");
    expect(decl(ADMIN, ADMIN_H2, "margin")).toBe("0 0 12px");
    expect(specificity(ADMIN_H2)).toEqual([0, 1, 1]);
    for (const root of [".ann-a", ".ann-d"]) {
      const title = `${root} .ann-head h2`;
      expect(decl(ADMIN, `${root} *`, "margin"), root).toBe("0");
      expect(
        compareSpecificity(specificity(`${root} *`), specificity(ADMIN_H2)),
        `${ADMIN_H2} が ${root} * に勝つ`,
      ).toBeLessThan(0);
      expect(specificity(title), title).toEqual([0, 2, 1]);
      expect(decl(ADMIN, title, "margin-bottom"), title).toBe("0");
      expect(decl(ADMIN, title, "font-size"), title).toBe("21px");
      expect(decl(ADMIN, title, "font-size", NARROW), title).toBe("18px");
      // 狭い幅の大きさは、同じ詳細度の本体の規則より後ろにある
      const usual = ADMIN.findIndex((rule) => rule.at === null && rule.selectors.includes(title));
      expect(ADMIN.indexOf(onlyRule(title, NARROW)), title).toBeGreaterThan(usual);
      expect(decl(ADMIN, `${root} .ann-head .ann-lead`, "margin-top"), root).toBe("11px");
    }
  });

  it("E: .ann-e h2 は .admin-root h2 と同じ詳細度で後ろにあって勝ち、22px・余白 14px 0 10px になる（足す規則は無い）。リードの上の余白は 0 なので、見出しとリードの間は 10px", () => {
    const title = ".ann-e h2";
    expect(compareSpecificity(specificity(title), specificity(ADMIN_H2))).toBe(0);
    expect(ADMIN.indexOf(onlyRule(title))).toBeGreaterThan(ADMIN.indexOf(onlyRule(ADMIN_H2)));
    expect(decl(ADMIN, title, "font-size")).toBe("22px");
    expect(decl(ADMIN, title, "margin")).toBe("14px 0 10px");
    expect(decl(ADMIN, ".ann-e .ann-ld", "margin")).toBe("0 0 14px");
  });
});

describe("（ID なし）お知らせが画面より高いときの、キーボードの焦点（11-8 §2.2.6、別表B の 1.5 版の塊）", () => {
  const px = (selector: string, property: string) =>
    Number.parseFloat(decl(ADMIN, selector, property));

  it("縦に動くのは背景の層だけで、層の scroll-padding-block 4px は、共通の焦点の枠が部品の外へはみ出す幅（線 2px と離す 2px）と同じ（ブラウザが「閉じる」を層の縁に合わせて動かしても、枠が縁で切れない）", () => {
    const scrollers = ADMIN.filter(
      (rule) =>
        isAnnouncementRule(rule) &&
        rule.entries.some(([name, v]) => name.startsWith("overflow") && /auto|scroll/.test(v)),
    );
    expect(scrollers.map(keyOf)).toEqual([LAYER]);
    const reach = px(COMMON_FOCUS, "outline") + px(COMMON_FOCUS, "outline-offset");
    expect(reach).toBe(4);
    expect(decl(ADMIN, LAYER, "scroll-padding-block")).toBe(`${reach}px`);
  });

  it("層そのものに焦点が移ったときの枠は、線の太さの分だけ内側にずらして、画面全体を覆う層の縁の内側に描く（共通の枠は部品の外側なので、画面の外に出る）。左右の線は、層の左右の余白 16px の中にある。共通の枠の指定に勝ち、値は、同じ暗幕の上の類似分析の背景の層（11-5）と同じ", () => {
    const focus = `${LAYER}:focus-visible`;
    expect(px(focus, "outline-offset")).toBe(-px(focus, "outline"));
    const [, side] = decl(ADMIN, LAYER, "padding").split(" ").map(Number.parseFloat);
    expect(side).toBe(16);
    expect(px(focus, "outline")).toBeLessThan(side ?? 0);
    expect(
      compareSpecificity(specificity(focus), specificity(COMMON_FOCUS)),
      `${focus} が ${COMMON_FOCUS} に勝つ`,
    ).toBeGreaterThan(0);

    const similarity = parseCssRules(readCss("components/admin/result/similarity.css"));
    expect(decl(ADMIN, `${LAYER}::backdrop`, "background")).toBe(
      decl(similarity, ".sim-layer::backdrop", "background"),
    );
    for (const property of ["outline", "outline-offset"]) {
      expect(decl(ADMIN, focus, property), property).toBe(
        decl(similarity, ".sim-layer:focus-visible", property),
      );
    }
  });
});

describe("（ID なし）§2.2.4・§2.8.2・§2.8.6 の表の大きさ・間・余白・動きが、admin.css（別表B の写し）の値と同じ", () => {
  /** 節（#### {番号} の見出しから、次の見出しの手前まで） */
  const sectionOf = (no: string): string => {
    const from = SPEC.indexOf(`\n#### ${no} `);
    const length = SPEC.slice(from + 1).search(/\n#{2,4} /);
    if (from < 0 || length < 0) throw new Error(`§${no} が無い`);
    return SPEC.slice(from, from + 1 + length);
  };
  /** 1 行に 1 つ: 節、その節の文「」、admin.css のセレクタと宣言（値は normalizeValue でそろえた形） */
  const SIZES = `
    §2.2.4 「角丸 20px、内側の余白 0、地は白（推定）」 .ann-box { border-radius: 20px; padding: 0; background: #ffffff }
    §2.2.4 「rgba(0,0,0,0.7)、ぼかしなし（同上）」 .ann-layer::backdrop { background: rgba(0,0,0,0.7) }
    §2.2.4 「左右の中央、上から 100px（推定）」 .ann-box { margin: 0 auto }
    §2.2.4 「画面に収まらないときは、箱の中ではなく暗幕の層ごと縦にスクロール」 .ann-layer { padding: 100px 16px 50px; overflow: auto }
    §2.2.4 「箱の幅は「画面の幅 − 32px」を超えない」 .ann-layer { position: fixed; inset: 0; width: 100%; max-width: none; box-sizing: border-box }
    §2.8.2 「縦に並べる、最小の高さ 296px、地は白（推定）、中ではみ出しを切る」 .ann-box { display: flex; flex-direction: column; min-height: 296px; overflow: hidden; box-sizing: border-box }
    §2.8.2 「幅は 3 つとも 560px」 .ann-box { width: min(560px,100%) }
    §2.8.2 「E は外側の余白 上 28px・左右 34px、幅 492px（箱が狭いときは箱の幅 − 68px）、最小の高さ 420px」 .ann-box__body--e { margin: 28px 34px 0; width: auto; max-width: 492px; min-height: 420px }
    §2.8.2 「外側の余白 上下 12px・左右 24px、横幅いっぱい、最小の高さ 44px、内側の余白 上下 7px・左右 10px、角丸 8px、13px・太さ 600・白」 .ann-close { margin: 12px 24px; min-height: 44px; padding: 7px 10px; border-radius: 8px; font-size: 13px; font-weight: 600; color: #ffffff }
    §2.8.2 「文字の色と地の変化に 0.2 秒の動き（曲線 \`ease\`）を付ける」 .ann-close { transition: color 200ms ease,background 200ms ease }
    §2.8.2 「マウスを載せた・押している間は不透明度 0.7」 .ann-close:hover { opacity: 0.7 }
    §2.8.2 「マウスを載せた・押している間は不透明度 0.7」 .ann-close:active { opacity: 0.7 }
    §2.8.2 「押せない間は不透明度 0.6」 .ann-close[aria-disabled="true"] { opacity: 0.6 }
    §2.8.2 「12px・#687888・中央揃え、内側の余白 左右 24px・下 24px」 .ann-footnote { font-size: 12px; color: #687888; text-align: center; margin: 0; padding: 0 24px 24px }
    §2.8.6 「\`UserIcon\`（11-6） | 19px・#4B6FB5」 .ann-a .ann-ic { font-size: 19px; color: #4b6fb5 }
    §2.8.6 「\`TargetIcon\`（新） | 19px・#0F6E56」 .ann-d .ann-ic { font-size: 19px; color: #0f6e56 }
    §2.8.6 「\`width="1em" height="1em"\`」 .ann-ic svg { width: 1em; height: 1em }
    §2.8.6 「文字と同じ大きさ（1em）・太字の色（A #4B6FB5、D #0F6E56）。文字の並びの中に置き、縦の位置は \`vertical-align: -0.125em\`」 .ann-ht-v b svg { width: 1em; height: 1em; vertical-align: -0.125em }
  `;
  const rows = SIZES.trim()
    .split("\n")
    .map((line): [string, string, string, string] => {
      const m = /^§([\d.]+) 「(.+)」 (\..+?) \{ (.+) \}$/.exec(line.trim());
      if (m === null) throw new Error(`読めない行: ${line}`);
      return [m[1]!, m[2]!, m[3]!, m[4]!];
    });

  it.each(rows)("§%s の「%s」は %s { %s }", (no, phrase, selector, declarations) => {
    expect(sectionOf(no)).toContain(phrase);
    for (const declaration of declarations.split("; ")) {
      const [name = "", value] = declaration.split(": ");
      expect(normalizeValue(decl(ADMIN, selector, name)), name).toBe(value);
    }
  });

  it("E の本文の最大の幅 492px は、箱の幅 560px から左右の余白 34px を引いた値。A・D の本文の最大の幅は、箱の幅と同じ 560px", () => {
    const [, side] = decl(ADMIN, ".ann-box__body--e", "margin").split(" ").map(Number.parseFloat);
    expect(560 - 2 * (side ?? 0)).toBe(492);
    for (const root of [".ann-a", ".ann-d"]) {
      expect(decl(ADMIN, root, "max-width"), root).toBe("560px");
    }
  });
});

describe("（ID なし）お知らせの CSS と、ほかの部品", () => {
  it("層（dialog 要素の .ann-layer）の規則は display を書かない（書くと、サーバが描いた閉じた形の dialog が、開く前に見えてしまう）", () => {
    const layer = ADMIN.filter((rule) => rule.selectors.some((s) => s.startsWith(LAYER)));
    expect(layer.map(keyOf)).toEqual([
      LAYER,
      `${LAYER}::backdrop`,
      LAYER,
      `${LAYER}:focus-visible`,
    ]);
    expect(layer.filter((rule) => rule.declarations.has("display"))).toEqual([]);
  });

  it("11-6 のアイコン（クラス ai-ico）の大きさと色の規則は、どれも #ai（結果詳細の AI 解説）の中だけに当たる（お知らせの人・吹き出し・芽・星は、お知らせの規則の大きさと色になる）", () => {
    const area = parseCssRules(readCss("components/admin/result/ai/ai-area.css"));
    const icons = [...area, ...ADMIN]
      .flatMap((rule) => rule.selectors)
      .filter((selector) => selector.includes(".ai-ico"));
    expect(icons.length).toBeGreaterThan(0);
    for (const selector of icons) expect(selector).toMatch(/^#ai /);
  });

  it("結果詳細の画面が読む CSS（components/admin の下の 5 つ。ほかは書体だけのファイル）は、どのセレクタにも、結果詳細の部品の id かクラスが付いている（要素の名前だけの規則があると、結果詳細の上に出したお知らせだけ、見た目が変わる）", () => {
    const root = "components/admin";
    const files = readdirSync(fileURLToPath(new URL(`../../../${root}/`, import.meta.url)), {
      recursive: true,
      encoding: "utf8",
    }).filter((name) => name.endsWith(".css"));
    const fonts = "result/similarity-fonts.css"; // @font-face だけ（similarity-fonts.test.ts）
    const styles = files.filter((name) => name !== fonts).sort();
    expect(styles).toEqual([
      "result/ai/ai-area.css",
      "result/longitudinal/longitudinal.css",
      "result/pdf-download.css",
      "result/result-detail.css",
      "result/similarity.css",
    ]);
    expect(files).toContain(fonts);
    /** お知らせとその外側の要素が持つクラス（枠・お知らせ・アイコン）と、当たらない相手の指定（:not）を除いて、id かクラスが残るか */
    const hasOwnMark = (selector: string) =>
      /[#.][a-z]/i.test(
        selector
          .replace(/:not\([^()]*\)/g, "")
          .replace(/\.(?:admin-root|ai-ico|(?:adm|ann)-[\w-]+)(?![\w-])/g, ""),
      );
    for (const file of styles) {
      const selectors = parseCssRules(readCss(`${root}/${file}`)).flatMap((rule) => rule.selectors);
      expect(selectors.length, file).toBeGreaterThan(0);
      expect(
        selectors.filter((selector) => !hasOwnMark(selector)),
        file,
      ).toEqual([]);
    }
  });
});

describe("（ID なし）値と @media の書き方のそろえ方（css-rules.ts）", () => {
  it("normalizeValue は、空白・16 進の色の大文字小文字・小数の先頭と末尾の 0 だけをそろえる。違う値・書体の名前の大文字小文字・関数の名前の後ろの空白は、違うまま", () => {
    for (const [written, formatted] of [
      [".14em", "0.14em"],
      ["-.125em", "-0.125em"],
      ["rgba(255,255,255,.10)", "rgba(255, 255, 255, 0.1)"],
      ["1.0", "1"],
      ["1.50em  2.05em", "1.5em 2.05em"],
      [
        "linear-gradient(118deg,var(--ai-1),#2E9B8F)",
        "linear-gradient(118deg, var(--ai-1), #2e9b8f)",
      ],
      ['"Noto Sans JP","Hiragino Sans"', '"Noto Sans JP", "Hiragino Sans"'],
    ] as const) {
      expect(normalizeValue(written), written).toBe(normalizeValue(formatted));
    }
    for (const [one, other] of [
      [".14em", ".41em"],
      ["10px", "1px"],
      ["100px", "10px"],
      ["0.05", "0.5"],
      ["20px", "2.0px"],
      ["#2E9B8F", "#2E9B8E"],
      ['"Noto Sans JP"', '"Noto sans JP"'],
      ["min (560px, 100%)", "min(560px, 100%)"],
      ["1px 2px", "1px, 2px"],
    ] as const) {
      expect(normalizeValue(one), `${one} と ${other}`).not.toBe(normalizeValue(other));
    }
  });

  it("normalizeAt は、@media の条件の空白と大文字小文字だけをそろえる。幅や条件が違えば違うまま", () => {
    expect(normalizeAt("@media(max-width:520px)")).toBe(normalizeAt(NARROW));
    expect(normalizeAt("@media (max-width: 52px)")).not.toBe(normalizeAt(NARROW));
    expect(normalizeAt("@media (min-width: 520px)")).not.toBe(normalizeAt(NARROW));
    expect(normalizeAt(null)).toBeNull();
  });
});
