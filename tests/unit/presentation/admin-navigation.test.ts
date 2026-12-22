// 管理画面の URL・日時・入力エラーの純関数（06 §1.3、§10.3）と、サイドメニューの項目と形の決め方（11-8 §2.3.1・§2.3.4・§3.14）。
// M7-misc-01（ADMIN_NAV_ITEMS。§2.3.1 の表を読んで比べる）・M7-misc-02（resolveMenuMode）と、ID なしの形の決め方（MENU_MEDIA の文字が
// 別表A の @media と同じこと、resolveMenuModeFromMedia、MENU_MEDIA を整数の幅に当てた答えが resolveMenuMode と同じこと）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { parseCssRules, type CssRule } from "./css-rules";
import {
  ADMIN_NAV_ITEMS,
  loginPath,
  MENU_MEDIA,
  resolveMenuMode,
  resolveMenuModeFromMedia,
  safeNextPath,
  type AdminNavItem,
  type MenuMode,
} from "@/lib/presentation/admin-navigation";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { fieldErrorsFrom, passwordProblem } from "@/lib/presentation/form-errors";
import { formatDateTime } from "@/lib/presentation/format-datetime";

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

/** 別表A の本体（「## 別表A」と「## 別表B」の間の最初の css の塊。コメントを除く）の規則 */
const SPEC_FRAME_RULES: readonly CssRule[] = (() => {
  const block = /```css\n([\s\S]*?)```/.exec(specSection("\n## 別表A ", "\n## 別表B "))?.[1];
  if (block === undefined) throw new Error("別表A に css の塊が無い");
  return parseCssRules(block.replace(/\/\*[\s\S]*?\*\//g, ""));
})();

/** §2.3.1 の表の行（順・項目名・行き先・アイコン・キー・置き場所） */
const SPEC_NAV_ROWS = [
  ...specSection("#### 2.3.1 ", "#### 2.3.2 ").matchAll(
    /^\| (\d+) \| (.+?) \| `(.+?)` \| `(\w+)Icon` \| `(\w+)` \| (.+?) \|$/gm,
  ),
].map((m) => ({
  order: Number(m[1]),
  label: m[2]!,
  href: m[3]!,
  icon: m[4]!.toLowerCase(),
  key: m[5]!,
  placement: m[6]!,
}));

/** 置き場所の列の文（上の並び・項目の欄の下端）を AdminNavItem の placement に */
function placementOf(text: string): AdminNavItem["placement"] {
  if (text === "上の並び") return "top";
  if (text.startsWith("項目の欄の下端")) return "bottom";
  throw new Error(`読めない置き場所: ${text}`);
}

/** メディアクエリの文字（(min-width: Npx)・(max-width: Npx) を and でつないだもの）が、幅 width の画面に当たるか */
function mediaMatches(query: string, width: number): boolean {
  return query.split(" and ").every((part) => {
    const m = /^\((min|max)-width: (\d+(?:\.\d+)?)px\)$/.exec(part);
    if (m === null) throw new Error(`読めないメディアクエリ: ${part}`);
    const limit = Number(m[2]);
    return m[1] === "min" ? width >= limit : width <= limit;
  });
}

/** MENU_MEDIA の 3 つを幅 width の画面に当てた結果（部品の matchMedia の matches に当たる） */
const mediaAt = (width: number) => ({
  narrow: mediaMatches(MENU_MEDIA.narrow, width),
  overridable: mediaMatches(MENU_MEDIA.overridable, width),
  collapsedByDefault: mediaMatches(MENU_MEDIA.collapsedByDefault, width),
});

const OVERRIDES = [null, "expanded", "collapsed"] as const;

describe("safeNextPath（オープンリダイレクト防止）", () => {
  it.each([
    ["/admin", "/admin"],
    ["/admin/results/abc?scope=organization", "/admin/results/abc?scope=organization"],
    ["/admin/account", "/admin/account"],
  ])("%s → %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    [undefined],
    [null],
    [""],
    ["https://evil.example.com/admin"],
    ["//evil.example.com/admin"],
    ["/admin\\@evil.example.com"],
    ["/administrator"],
    ["/exam"],
    ["/admin/login"],
    ["/admin/login?next=/admin"],
    ["/admin/signup?q=x"],
    ["/admin/password-reset"],
  ])("%s → /admin", (input) => {
    expect(safeNextPath(input)).toBe("/admin");
  });

  it("loginPath は next をエンコードする", () => {
    expect(loginPath("/admin?q=a b")).toBe("/admin/login?next=%2Fadmin%3Fq%3Da%20b");
    expect(loginPath()).toBe("/admin/login");
  });
});

describe("formatDateTime（Asia/Tokyo の YYYY/MM/DD HH:mm）", () => {
  it("UTC を日本時間に変換する（日付をまたぐ場合を含む）", () => {
    expect(formatDateTime("2026-09-17T01:30:00.000Z")).toBe("2026/09/17 10:30");
    expect(formatDateTime("2026-09-17T15:05:00.000Z")).toBe("2026/09/18 00:05");
    expect(formatDateTime("2026-12-31T14:59:00.000Z")).toBe("2026/12/31 23:59");
  });
});

describe("入力エラーの整形", () => {
  it("fieldErrorsFrom は details.issues の path の先頭を欄名にし、最初の文言を採る", () => {
    expect(
      fieldErrorsFrom({
        issues: [
          { path: "email", message: "形式が正しくありません" },
          { path: "email", message: "2 つ目" },
          { path: "answers[3].choiceCode", message: "選択肢" },
          { path: 1, message: "無視" },
        ],
      }),
    ).toEqual({ email: "形式が正しくありません", answers: "選択肢" });
    expect(fieldErrorsFrom({})).toEqual({});
  });

  it("passwordProblem は 8〜72 文字・英字と数字", () => {
    expect(passwordProblem("abc12345")).toBeNull();
    expect(passwordProblem("abc1234")).toMatch(/8 文字以上/);
    expect(passwordProblem(`a1${"x".repeat(71)}`)).toMatch(/72 文字以内/);
    expect(passwordProblem("abcdefgh")).toMatch(/英字と数字/);
    expect(passwordProblem("12345678")).toMatch(/英字と数字/);
  });
});

describe("M7-misc-01 サイドメニューの項目（ADMIN_NAV_ITEMS。11-8 §2.3.1、K-38）", () => {
  it("4 項目が §2.3.1 の表の順・行き先・アイコン・置き場所（アカウントだけ下）で、項目名が ADMIN_TEXTS.nav の「回答一覧」「組織内分類」「在籍・退職」「アカウント」", () => {
    expect(SPEC_NAV_ROWS.map((row) => row.order)).toEqual([1, 2, 3, 4]);
    expect(ADMIN_NAV_ITEMS).toEqual(
      SPEC_NAV_ROWS.map((row) => ({
        key: row.key,
        href: row.href,
        icon: row.icon,
        placement: placementOf(row.placement),
      })),
    );
    expect(ADMIN_NAV_ITEMS.map((item) => [item.key, item.href, item.icon, item.placement])).toEqual(
      [
        ["results", "/admin", "users", "top"],
        ["classification", "/admin/classification", "grid", "top"],
        ["employment", "/admin/employment", "layout", "top"],
        ["account", "/admin/account", "user", "bottom"],
      ],
    );
    expect(ADMIN_NAV_ITEMS.map((item) => ADMIN_TEXTS.nav[item.key])).toEqual(
      SPEC_NAV_ROWS.map((row) => row.label),
    );
    expect(ADMIN_NAV_ITEMS.map((item) => ADMIN_TEXTS.nav[item.key])).toEqual([
      "回答一覧",
      "組織内分類",
      "在籍・退職",
      "アカウント",
    ]);
  });

  it("マニュアルとソーシャルスタイル（参照元の 6 項目のうちの 2 つ）の項目が無い。ADMIN_TEXTS.nav のキーは 4 項目のキーと同じ並びで、配列もどの項目も凍結されている", () => {
    const labels = ADMIN_NAV_ITEMS.map((item) => ADMIN_TEXTS.nav[item.key]);
    expect(labels.filter((label) => /マニュアル|ソーシャルスタイル/.test(label))).toEqual([]);
    expect(Object.keys(ADMIN_TEXTS.nav)).toEqual(ADMIN_NAV_ITEMS.map((item) => item.key));
    expect(Object.isFrozen(ADMIN_NAV_ITEMS)).toBe(true);
    expect(ADMIN_NAV_ITEMS.every((item) => Object.isFrozen(item))).toBe(true);
  });
});

describe("M7-misc-02 resolveMenuMode（11-8 §2.3.4・§3.14。画面の幅と、折りたたみのボタンで切り替えた形）", () => {
  it.each([
    [699, null, "narrow"],
    [699, "expanded", "narrow"],
    [699, "collapsed", "narrow"],
    [700, null, "collapsed"],
    [1099, null, "collapsed"],
    [1100, null, "expanded"],
    [1440, null, "expanded"],
    [700, "expanded", "expanded"],
    [1099, "expanded", "expanded"],
    [1100, "collapsed", "collapsed"],
    [1440, "collapsed", "collapsed"],
  ] as const)("幅 %i・切り替え %s → %s", (width, override, expected) => {
    expect(resolveMenuMode(width, override)).toBe(expected);
  });
});

describe("（ID なし）形の決め方（MENU_MEDIA と resolveMenuModeFromMedia。11-8 §2.3.4・別表A）", () => {
  it("MENU_MEDIA の 3 つの文字が、11-8 の別表A の @media の文字と同じ（狭い表示: サイドメニューを隠す規則と 699.98px を書いたすべての @media、初めの折りたたみ: data-menu=auto の塊と 1099.98px を書いたすべての @media、切り替えた形: data-menu=collapsed・expanded の塊）", () => {
    const atsOf = (test: (rule: CssRule) => boolean) => [
      ...new Set(SPEC_FRAME_RULES.filter(test).map((rule) => rule.at)),
    ];
    const withSelector = (pattern: RegExp) => (rule: CssRule) =>
      rule.selectors.some((selector) => pattern.test(selector));
    expect(
      atsOf(
        (rule) =>
          rule.selectors.includes(".adm-sidebar") && rule.declarations.get("display") === "none",
      ),
    ).toEqual([`@media ${MENU_MEDIA.narrow}`]);
    expect(atsOf((rule) => rule.at?.includes("699.98px") === true)).toEqual([
      `@media ${MENU_MEDIA.narrow}`,
    ]);
    expect(atsOf(withSelector(/\[data-menu="auto"\]/))).toEqual([
      `@media ${MENU_MEDIA.collapsedByDefault}`,
    ]);
    expect(atsOf((rule) => rule.at?.includes("1099.98px") === true)).toEqual([
      `@media ${MENU_MEDIA.collapsedByDefault}`,
    ]);
    expect(atsOf(withSelector(/\[data-menu="(collapsed|expanded)"\]/))).toEqual([
      `@media ${MENU_MEDIA.overridable}`,
    ]);
  });

  it("狭い表示が当たれば、切り替えた形があっても狭い表示。overridable が当たらなければ切り替えた形を見ない（幅 699.98〜700px の間。どの @media も当たらず、CSS は展開の形で描く）", () => {
    for (const override of OVERRIDES) {
      expect(
        resolveMenuModeFromMedia(
          { narrow: true, overridable: false, collapsedByDefault: false },
          override,
        ),
      ).toBe("narrow");
      expect(
        resolveMenuModeFromMedia(
          { narrow: false, overridable: false, collapsedByDefault: false },
          override,
        ),
      ).toBe("expanded");
      expect(resolveMenuModeFromMedia(mediaAt(699.99), override)).toBe("expanded");
      expect(resolveMenuModeFromMedia(mediaAt(699.98), override)).toBe("narrow");
    }
    expect(mediaAt(699.99)).toEqual({
      narrow: false,
      overridable: false,
      collapsedByDefault: false,
    });
    // 整数の幅の関数は 700 未満を狭い表示にする（部品が画面の幅の数でなく MENU_MEDIA で決める理由）
    expect(resolveMenuMode(699.99, "collapsed")).toBe("narrow");
  });

  it("overridable が当たれば切り替えた形が勝ち、切り替えていなければ collapsedByDefault で折りたたみ・展開（幅 1099.98〜1100px の間は展開）", () => {
    const collapsedWidth = { narrow: false, overridable: true, collapsedByDefault: true };
    const expandedWidth = { narrow: false, overridable: true, collapsedByDefault: false };
    expect(resolveMenuModeFromMedia(collapsedWidth, null)).toBe("collapsed");
    expect(resolveMenuModeFromMedia(collapsedWidth, "expanded")).toBe("expanded");
    expect(resolveMenuModeFromMedia(expandedWidth, null)).toBe("expanded");
    expect(resolveMenuModeFromMedia(expandedWidth, "collapsed")).toBe("collapsed");
    expect(mediaAt(1099.99)).toEqual(expandedWidth);
    expect(mediaAt(1099.98)).toEqual(collapsedWidth);
  });

  it("0〜1500 の整数の幅のどこでも、MENU_MEDIA の文字を幅に当てて決めた形が resolveMenuMode と同じ（切り替えなし・展開・折りたたみの 3 つ）", () => {
    const differences: Array<{ width: number; override: string | null; media: MenuMode }> = [];
    for (let width = 0; width <= 1500; width += 1) {
      for (const override of OVERRIDES) {
        const media = resolveMenuModeFromMedia(mediaAt(width), override);
        if (media !== resolveMenuMode(width, override))
          differences.push({ width, override, media });
      }
    }
    expect(differences).toEqual([]);
  });
});
