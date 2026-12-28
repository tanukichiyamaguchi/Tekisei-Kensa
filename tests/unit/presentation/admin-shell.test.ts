// 管理画面の枠の部品（11-8 §2.1.2・§2.2.3・§2.3〜§2.7、別表A のクラス）を renderToStaticMarkup で静的な HTML に描いて確かめる（DOM の
// ライブラリは足さない。dialog.test.ts・pdf-download-components.test.ts と同じ作り。next/link は node でもそのまま a 要素に描ける。
// renderAdminPage は返した要素の木を読む）。
//   - M7-misc-03: 文字のロゴ（BrandLogo）。展開は「適性検査」の 1 行、折りたたみは見えない文字「適性検査」と読み上げない 2 行「適性」「検査」
//     で、読み上げの名前は「適性検査」1 つ。見出し・リンクでなく、aria-label も無い。BRAND.logo に画像のパスがあれば img（代替テキスト
//     「適性検査」）
//   - M7-misc-18 のうち読み込み中の表示（AdminPageLoader）の HTML: role="status"・見えない文字「読み込んでいます」・読み上げない回る印の
//     8 つの点
//   - M7-misc-18 のうち利用停止の表示（AdminSuspended）: role="alertdialog" の dialog（見出しを aria-labelledby、本文を aria-describedby
//     で結ぶ）に、見出し「利用停止中」・本文 2 行・「ログアウト」（.acc-logout）だけを置き、枠（サイドメニュー・上の帯・本文の入れ物・
//     読み込み中の表示）も本文も描かないこと。Esc でも暗幕でも閉じない設定（SUSPENDED_DIALOG_OPTIONS と escapeBehavior）で、ポップアップ
//     のフックをその設定で呼ぶこと
//   - ID なし: 枠（AdminShell）の HTML（標準の枠と結果詳細の枠。重ねて出すメニューにもサイドメニューと同じ current を渡すことは、
//     部品を差し替えて props を読む）と、renderAdminPage が認可を Suspense の外で済ませ、本文を Suspense（代わりの表示は
//     AdminPageLoader）の中で描き、その後ろに新機能のお知らせ（AnnouncementGate。部品は announcement-components.test.ts）を置くこと・
//     本文が投げたときに、流し込みの描画（renderToPipeableStream）の HTML にお知らせが残らないこと・403 を利用停止の表示にすること
//     （認可と getMe・転送を差し替える）
//   - ID なし: アイコン（shell-icons。枠の 8 つと認証の画面の 5 つ）の形が 11-8 §2.2.3 の表と同じで、共通の属性を持つこと。
//     サイドメニューの項目の並び（SidebarNav）・サイドメニュー（Sidebar）・上の帯と重ねて出すメニュー（MobileMenuBar）の閉じた形の
//     HTML と、枠の根（AdminShellRoot）の data-frame・data-menu。サーバの描画は、切り替えた形がモジュールにあっても初めの形
//     （data-menu="auto"・「メニューをたたむ」・aria-expanded="true"）で描き、ツールチップ（SidebarTooltip）を描かないこと。
//     onNavigateItem を渡すと、どの項目のリンク（next/link を差し替えて props を読む）にも onNavigate を渡し、項目の URL と今の
//     画面の項目かを添えて呼ぶこと。重ねて出すメニューがポップアップのフックを呼ぶ設定（フックを差し替えて引数を読む）。
//     折りたたみの状態（sidebar-state）の書き込み・読み出し・購読と購読の解除、今の形（useMenuMode の材料）を MENU_MEDIA の
//     メディアクエリ（matchMedia。ここでは偽物）と切り替えた形から決めること。ポップアップのフック（useModalDialog）の Esc の扱い
//     （escapeBehavior）と、cancel（Esc）・暗幕のクリックで onClose を呼ぶか
//   - 開いたあとの振る舞い（フォーカスの移動と戻り、Esc・外側・閉じるボタンで閉じる、項目で移って閉じる、ツールチップ、html の overflow、
//     折りたたみのボタンで形が変わること、利用停止の表示が開いて「ログアウト」に焦点が来て Esc で閉じないこと、読み込み中の表示が出る
//     間）は E2E（M7-misc-28〜32・44）。CSS の値（別表A の写し・動きを減らす設定）は admin-frame-layout-css.test.ts
import { readFileSync } from "node:fs";
import { PassThrough } from "node:stream";
import { finished } from "node:stream/promises";
import { fileURLToPath } from "node:url";

import type * as NextNavigationModule from "next/navigation";
import {
  Suspense,
  createElement,
  isValidElement,
  type ComponentType,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { renderToPipeableStream, renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 重ねて出すメニュー（MobileMenuBar）は、今の画面の項目で同じ URL へ移るために useAdminNavigate（useRouter）を使う。ここでは静的な
// HTML に描くだけで移らないので、ルーターの代わりを置く（ほかの書き出しは元のまま）
const ROUTER = {
  push: () => undefined,
  replace: () => undefined,
  refresh: () => undefined,
  back: () => undefined,
  forward: () => undefined,
  prefetch: () => undefined,
};
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof NextNavigationModule>()),
  useRouter: () => ROUTER,
}));

import type * as AdminPageModule from "@/components/admin/admin-page";
import { AdminShell, type AdminPadding } from "@/components/admin/AdminShell";
import type * as AdminShellModule from "@/components/admin/AdminShell";
import { AdminSuspended, SUSPENDED_DIALOG_OPTIONS } from "@/components/admin/AdminSuspended";
import type * as AdminSuspendedModule from "@/components/admin/AdminSuspended";
import type * as AnnouncementGateModule from "@/components/admin/announcements/AnnouncementGate";
import { AdminPageLoader } from "@/components/admin/shell/AdminPageLoader";
import type * as AdminPageLoaderModule from "@/components/admin/shell/AdminPageLoader";
import { AdminShellRoot } from "@/components/admin/shell/AdminShellRoot";
import { BrandLogo } from "@/components/admin/shell/BrandLogo";
import { MobileMenuBar } from "@/components/admin/shell/MobileMenuBar";
import {
  CloseIcon,
  EyeIcon,
  EyeOffIcon,
  FirstPageIcon,
  GridIcon,
  LastPageIcon,
  LayoutIcon,
  LockIcon,
  MailIcon,
  MailOutlineIcon,
  MenuIcon,
  UserIcon,
  UsersIcon,
  type ShellIconProps,
} from "@/components/admin/shell/shell-icons";
import { Sidebar } from "@/components/admin/shell/Sidebar";
import type * as SidebarState from "@/components/admin/shell/sidebar-state";
import { SidebarNav } from "@/components/admin/shell/SidebarNav";
import { SidebarTooltip } from "@/components/admin/shell/SidebarTooltip";
import {
  escapeBehavior,
  useModalDialog,
  type ModalDialogBindings,
  type ModalDialogOptions,
} from "@/components/ui/useModalDialog";
import type { AdminContext } from "@/lib/auth/admin-context";
import { ADMIN_FRAME_TEXTS } from "@/lib/presentation/admin-frame-texts";
import {
  ADMIN_NAV_ITEMS,
  MENU_MEDIA,
  type AdminNavItem,
  type AdminNavKey,
} from "@/lib/presentation/admin-navigation";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { BRAND } from "@/lib/presentation/brand";
import type { MeDto } from "@/lib/services/dto/admin";
import type * as ErrorsModule from "@/lib/services/errors";

import { heldRequest } from "./live-component";

// ---- HTML を読む補助（pdf-download-components.test.ts と同じ形）

/** marker を含む開きタグから、その要素の終わりまで */
function elementOf(html: string, marker: string, from = 0): string {
  const at = html.indexOf(marker, from);
  if (at < 0) throw new Error(`見つからない: ${marker}`);
  const start = html.lastIndexOf("<", at);
  const name = /^<([a-z0-9]+)/i.exec(html.slice(start))?.[1];
  if (!name) throw new Error(`タグが読めない: ${marker}`);
  const re = new RegExp(`<(/?)${name}\\b[^>]*?(/?)>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[1] === "/") depth -= 1;
    else if (m[2] !== "/") depth += 1;
    if (depth === 0) return html.slice(start, re.lastIndex);
  }
  throw new Error(`閉じタグが無い: ${marker}`);
}
/** 開きタグをすべて（要素名で） */
const tagsOf = (html: string, name: string): string[] =>
  html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
const attr = (tag: string, name: string): string | undefined =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
/** 開きタグの属性をすべて（名前 → 値） */
const attrsOf = (tag: string): Record<string, string> =>
  Object.fromEntries([...tag.matchAll(/\s([\w:-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
/** 最初の開きタグ */
const openTag = (element: string): string => element.slice(0, element.indexOf(">") + 1);
/** 文字だけ（タグを除き、React がエスケープした文字を戻す） */
const textOf = (fragment: string): string =>
  fragment
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
/** 子の要素を上から（直下だけ） */
function childElements(element: string): string[] {
  const inner = element.slice(element.indexOf(">") + 1, element.lastIndexOf("<"));
  const out: string[] = [];
  let pos = 0;
  while (pos < inner.length) {
    const lt = inner.indexOf("<", pos);
    if (lt < 0) break;
    const child = elementOf(inner, inner.slice(lt, inner.indexOf(">", lt) + 1), lt);
    out.push(child);
    pos = lt + child.length;
  }
  return out;
}
/** 要素の名前 */
const tagName = (element: string): string => /^<([a-z0-9]+)/i.exec(element)?.[1] ?? "";
/** 子の要素の開きタグの class を上から（直下だけ。class の無い要素は <要素の名前>） */
const childClasses = (element: string): string[] =>
  childElements(element).map((child) => attr(openTag(child), "class") ?? `<${tagName(child)}>`);
/** 兄弟で並ぶ要素（Fragment の描画）を上から */
const topLevel = (html: string): string[] => childElements(`<x>${html}</x>`);
/** aria-hidden="true" の要素（とその中）を除いた HTML（読み上げに残る文字を見るため） */
function withoutHidden(html: string): string {
  let out = html;
  for (
    let at = out.indexOf('aria-hidden="true"');
    at >= 0;
    at = out.indexOf('aria-hidden="true"')
  ) {
    const hidden = elementOf(out, 'aria-hidden="true"');
    const start = out.lastIndexOf("<", at);
    out = out.slice(0, start) + out.slice(start + hidden.length);
  }
  return out;
}
/** marker を含む要素（とその中）をすべて除いた HTML */
function withoutElements(html: string, marker: string): string {
  let out = html;
  for (let at = out.indexOf(marker); at >= 0; at = out.indexOf(marker)) {
    const element = elementOf(out, marker);
    const start = out.lastIndexOf("<", at);
    out = out.slice(0, start) + out.slice(start + element.length);
  }
  return out;
}

const render = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(component, props));

// ---- 11-8 の表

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

/** §2.2.3 の表の行（部品・元のアイコン・形） */
const SPEC_ICON_ROWS: ReadonlyMap<string, { readonly origin: string; readonly shape: string }> =
  new Map(
    [
      ...specSection("#### 2.2.3 ", "#### 2.2.4 ").matchAll(
        /^\| `(\w+Icon)` \| (.+?) \| (.+?) \|$/gm,
      ),
    ].map((m) => [m[1]!, { origin: m[2]!, shape: m[3]! }]),
  );

/** SVG の子の要素（要素の名前と属性） */
type Shape = readonly [name: string, attrs: Readonly<Record<string, string>>];

const NUM = String.raw`-?\d+(?:\.\d+)?`;
const POINT = String.raw`\((${NUM}), (${NUM})\)`;

/** §2.2.3 の表の「形」の文を、SVG の子の要素に読む */
function shapesOfSpec(text: string): Shape[] {
  const grid = new RegExp(`^(${NUM})×(${NUM}) の四角 (\\d+) つ（左上が (.+)）$`).exec(text);
  if (grid) {
    const points = [...grid[4]!.matchAll(new RegExp(POINT, "g"))];
    expect(points).toHaveLength(Number(grid[3]));
    return points.map((p) => ["rect", { x: p[1]!, y: p[2]!, width: grid[1]!, height: grid[2]! }]);
  }
  return text.split("、").map((part): Shape => {
    const path = /^path `([^`]+)`$/.exec(part);
    if (path) return ["path", { d: path[1]! }];
    const circle = new RegExp(`^円 ${POINT} 半径 (${NUM})$`).exec(part);
    if (circle) return ["circle", { cx: circle[1]!, cy: circle[2]!, r: circle[3]! }];
    const rect = new RegExp(`^四角 ${POINT}・(${NUM})×(${NUM})・角丸 (${NUM})$`).exec(part);
    if (rect) {
      return [
        "rect",
        { x: rect[1]!, y: rect[2]!, width: rect[3]!, height: rect[4]!, rx: rect[5]! },
      ];
    }
    const line = new RegExp(`^(?:線 )?${POINT}→${POINT}$`).exec(part);
    if (line) return ["line", { x1: line[1]!, y1: line[2]!, x2: line[3]!, y2: line[4]! }];
    const polyline = new RegExp(`^折れ線 (${POINT}(?:・${POINT})+)$`).exec(part);
    if (polyline) {
      const points = [...polyline[1]!.matchAll(new RegExp(POINT, "g"))];
      return ["polyline", { points: points.map((p) => `${p[1]!},${p[2]!}`).join(" ") }];
    }
    throw new Error(`読めない形: ${part}`);
  });
}

/** 描いた svg の子の要素 */
const shapesOfSvg = (svg: string): Shape[] =>
  childElements(svg).map((child) => [tagName(child), attrsOf(openTag(child))]);

type IconEntry = readonly [name: string, component: ComponentType<ShellIconProps>];

/** 線のアイコン（Feather） */
const LINE_ICONS: readonly IconEntry[] = [
  ["UsersIcon", UsersIcon],
  ["GridIcon", GridIcon],
  ["LayoutIcon", LayoutIcon],
  ["UserIcon", UserIcon],
  ["MenuIcon", MenuIcon],
  ["CloseIcon", CloseIcon],
  ["MailIcon", MailIcon],
  ["LockIcon", LockIcon],
  ["EyeIcon", EyeIcon],
  ["EyeOffIcon", EyeOffIcon],
];
/** 塗りのアイコン（Material） */
const FILL_ICONS: readonly IconEntry[] = [
  ["FirstPageIcon", FirstPageIcon],
  ["LastPageIcon", LastPageIcon],
  ["MailOutlineIcon", MailOutlineIcon],
];
const ICONS: readonly IconEntry[] = [...LINE_ICONS, ...FILL_ICONS];

/** 項目の icon（ADMIN_NAV_ITEMS）のアイコンの部品（§2.3.1 の表） */
const NAV_ICON: Readonly<Record<AdminNavItem["icon"], ComponentType<ShellIconProps>>> = {
  users: UsersIcon,
  grid: GridIcon,
  layout: LayoutIcon,
  user: UserIcon,
};

const NAV_KEYS: readonly AdminNavKey[] = ["results", "classification", "employment", "account"];

describe("（ID なし）アイコン（shell-icons。11-8 §2.2.3）", () => {
  it("§2.2.3 の表の 13 個（Feather 10・Material 3）が、表の形（path・円・四角・線・折れ線）を表の順に持つ", () => {
    expect(ICONS.map(([name]) => name)).toEqual([...SPEC_ICON_ROWS.keys()]);
    for (const [name, component] of ICONS) {
      const row = SPEC_ICON_ROWS.get(name);
      expect(row, name).toBeDefined();
      expect(shapesOfSvg(render(component, {})), name).toEqual(shapesOfSpec(row!.shape));
    }
    expect(ICONS.map(([name]) => SPEC_ICON_ROWS.get(name)!.origin)).toEqual([
      "Feather users",
      "Feather grid",
      "Feather layout",
      "Feather user",
      "Feather menu",
      "Feather x",
      "Feather mail",
      "Feather lock",
      "Feather eye",
      "Feather eye-off",
      "Material first_page",
      "Material last_page",
      "Material mail_outline",
    ]);
  });

  it("Feather の 10 個は viewBox 0 0 24 24・塗りなし・文字の色の線・端と角は丸・読み上げない（aria-hidden・focusable=false）。大きさと線の太さの属性は無い（CSS が決める）", () => {
    for (const [name, component] of LINE_ICONS) {
      expect(attrsOf(openTag(render(component, {}))), name).toEqual({
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "aria-hidden": "true",
        focusable: "false",
      });
    }
  });

  it("Material の 3 つは viewBox 0 0 24 24・文字の色の塗り・線なし・読み上げない。どのアイコンも className は svg の class になる", () => {
    for (const [name, component] of FILL_ICONS) {
      expect(attrsOf(openTag(render(component, {}))), name).toEqual({
        viewBox: "0 0 24 24",
        fill: "currentColor",
        "aria-hidden": "true",
        focusable: "false",
      });
    }
    for (const [name, component] of ICONS) {
      expect(attr(openTag(render(component, { className: "adm-nav__icon" })), "class"), name).toBe(
        "adm-nav__icon",
      );
    }
  });
});

describe("M7-misc-03 文字のロゴ（BrandLogo。11-8 §2.3.3。K-37）", () => {
  it("展開の形は span.adm-logo.adm-logo--full に文字「適性検査」（BRAND.name）を 1 行でじかに置く。見出し・リンクでなく、aria-label も無い", () => {
    const html = render(BrandLogo, { variant: "full" });
    expect(html).toBe('<span class="adm-logo adm-logo--full">適性検査</span>');
    expect(textOf(html)).toBe(BRAND.name);
    expect(html).not.toMatch(/<(a|h[1-6]|img)\b/);
    expect(html).not.toContain("aria-label");
  });

  it("折りたたみの形は、見えない文字「適性検査」と、読み上げない 2 行「適性」「検査」（BRAND.compactLines）。読み上げの名前は「適性検査」1 つ", () => {
    const html = render(BrandLogo, { variant: "compact" });
    expect(html).toBe(
      '<span class="adm-logo adm-logo--compact"><span class="adm-visually-hidden">適性検査</span>' +
        '<span class="adm-logo__line" aria-hidden="true">適性</span>' +
        '<span class="adm-logo__line" aria-hidden="true">検査</span></span>',
    );
    // 読み上げに残る文字（aria-hidden の 2 行を除く）
    expect(textOf(withoutHidden(html))).toBe(BRAND.name);
    // 見える 2 行
    const lines = childElements(html).filter(
      (child) => attr(openTag(child), "class") === "adm-logo__line",
    );
    expect(lines.map(textOf)).toEqual([...BRAND.compactLines]);
    expect(lines.map(textOf).join("")).toBe(BRAND.name);
    expect(html).not.toMatch(/<(a|h[1-6]|img)\b/);
    expect(html).not.toContain("aria-label");
  });

  it("BRAND.logo に画像のパスがあれば、文字の代わりに img（代替テキスト「適性検査」）を出す。片方だけのときは、その形だけが画像", () => {
    /** 描いた HTML（renderToStaticMarkup が先頭に置く画像の先読みの link を除く。Next.js のページでは head に入る） */
    const logoHtml = (props: Parameters<typeof BrandLogo>[0]): string => {
      const html = render(BrandLogo, props);
      const start = html.indexOf('<span class="adm-logo');
      expect(html.slice(0, start)).toMatch(/^(?:<link rel="preload" as="image" [^>]*>)*$/);
      return html.slice(start);
    };
    const logo = { full: "/brand/logo-full.png", compact: "/brand/logo-compact.png" };
    expect(logoHtml({ variant: "full", logo })).toBe(
      '<span class="adm-logo adm-logo--full"><img src="/brand/logo-full.png" alt="適性検査"/></span>',
    );
    expect(logoHtml({ variant: "compact", logo })).toBe(
      '<span class="adm-logo adm-logo--compact"><img src="/brand/logo-compact.png" alt="適性検査"/></span>',
    );
    const fullOnly = { full: "/brand/logo-full.png", compact: null };
    expect(logoHtml({ variant: "full", logo: fullOnly })).toBe(
      '<span class="adm-logo adm-logo--full"><img src="/brand/logo-full.png" alt="適性検査"/></span>',
    );
    expect(logoHtml({ variant: "compact", logo: fullOnly })).toBe(
      render(BrandLogo, { variant: "compact" }),
    );
    // 今は BRAND.logo が両方 null（文字を出す）
    expect(BRAND.logo).toEqual({ full: null, compact: null });
  });
});

describe("M7-misc-18 読み込み中の表示（AdminPageLoader。11-8 §2.6）の HTML", () => {
  const html = render(AdminPageLoader, {});

  it("div.adm-loader（role=status）の中に、読み上げない回る印 div.adm-roller（8 つの点の span）と、見えない文字「読み込んでいます」", () => {
    expect(html).toBe(
      '<div class="adm-loader" role="status"><div class="adm-roller" aria-hidden="true">' +
        "<span></span>".repeat(8) +
        '</div><span class="adm-visually-hidden">読み込んでいます</span></div>',
    );
    expect(attrsOf(openTag(html))).toEqual({ class: "adm-loader", role: "status" });
    const roller = elementOf(html, 'class="adm-roller"');
    expect(attr(openTag(roller), "aria-hidden")).toBe("true");
    expect(childElements(roller).map(tagName)).toEqual(Array(8).fill("span"));
    expect(textOf(withoutHidden(html))).toBe(ADMIN_FRAME_TEXTS.loading);
  });
});

describe("M7-misc-18 利用停止の表示（AdminSuspended。11-8 §2.7.2）の HTML と閉じ方", () => {
  const html = render(AdminSuspended, {});
  const page = elementOf(html, 'class="adm-suspended-page"');
  const dialog = elementOf(html, "<dialog");
  const dialogAttrs = attrsOf(openTag(dialog));

  it("地の div.adm-suspended-page の中は dialog.adm-popup-std.adm-suspended だけ。dialog は role=alertdialog で、見出しを aria-labelledby・本文を aria-describedby で結び、サーバの描画では閉じた形（open 属性なし。マウントのあとに showModal() で開く）", () => {
    expect(tagName(page)).toBe("div");
    expect(attrsOf(openTag(page))).toEqual({ class: "adm-suspended-page" });
    expect(childElements(page)).toEqual([dialog]);
    expect(dialogAttrs).toEqual({
      class: "adm-popup-std adm-suspended",
      role: "alertdialog",
      "aria-labelledby": dialogAttrs["aria-labelledby"],
      "aria-describedby": dialogAttrs["aria-describedby"],
    });
    expect(dialogAttrs["aria-labelledby"]).toMatch(/\S/);
    expect(dialogAttrs["aria-describedby"]).toMatch(/\S/);
    expect(dialogAttrs["aria-labelledby"]).not.toBe(dialogAttrs["aria-describedby"]);
    expect(openTag(dialog)).not.toMatch(/\sopen\b/);
  });

  it("dialog の中は上から、見出し p.adm-suspended__title「利用停止中」（id が aria-labelledby の先）、本文 p.adm-suspended__body の 2 行（id が aria-describedby の先。改行 1 つを CSS の white-space: pre-line が折り返す）、ボタンの欄 div.adm-suspended__actions。見出しの要素（h1〜h6）は使わない", () => {
    expect(childElements(dialog).map(tagName)).toEqual(["p", "p", "div"]);
    expect(childClasses(dialog)).toEqual([
      "adm-suspended__title",
      "adm-suspended__body",
      "adm-suspended__actions",
    ]);
    const [title, body] = childElements(dialog);
    expect(attrsOf(openTag(title!))).toEqual({
      id: dialogAttrs["aria-labelledby"],
      class: "adm-suspended__title",
    });
    expect(textOf(title!)).toBe("利用停止中");
    expect(attrsOf(openTag(body!))).toEqual({
      id: dialogAttrs["aria-describedby"],
      class: "adm-suspended__body",
    });
    expect(textOf(body!).split("\n")).toEqual([
      "現在アカウントが利用停止中です。",
      "詳細は、事務局にお問い合わせください。",
    ]);
    expect(html).not.toMatch(/<h[1-6]\b/);
  });

  it("「ログアウト」は欄の中の 1 つのボタン（type=button・class acc-logout。見た目は別表C の .acc-logout で、11-8 §2.9.9 のアカウント画面の「ログアウト」と同じ形）で、ダイアログの中で焦点を受ける要素はこれだけ（開いたときの最初のフォーカスが来る）", () => {
    const buttons = childElements(elementOf(dialog, 'class="adm-suspended__actions"'));
    expect(buttons).toHaveLength(1);
    expect(attrsOf(openTag(buttons[0]!))).toEqual({ type: "button", class: "acc-logout" });
    expect(textOf(buttons[0]!)).toBe("ログアウト");
    expect(ADMIN_FRAME_TEXTS.logout).toBe("ログアウト");
    expect(tagsOf(dialog, "button")).toHaveLength(1);
    for (const name of ["a", "input", "select", "textarea"]) {
      expect(tagsOf(dialog, name), name).toHaveLength(0);
    }
    expect(dialog).not.toMatch(/data-autofocus|tabindex/i);
  });

  it("枠も本文も描かない: 枠の根・サイドメニュー・上の帯・重ねて出すメニュー・nav・本文の入れ物（main）・読み込み中の表示・リンクが無い。地の後ろは、「ログアウト」の通信の失敗を知らせる通知の領域（ToastProvider）が空であるだけ", () => {
    expect(html).toBe(`${page}<div class="toast-region"></div>`);
    for (const marker of ["adm-shell", "adm-sidebar", "adm-mobile", "adm-content", "adm-loader"]) {
      expect(html, marker).not.toContain(marker);
    }
    for (const name of ["nav", "main", "a"]) {
      expect(tagsOf(html, name), name).toHaveLength(0);
    }
    expect(textOf(html)).toBe(
      "利用停止中現在アカウントが利用停止中です。\n詳細は、事務局にお問い合わせください。ログアウト",
    );
  });

  it("閉じ方（SUSPENDED_DIALOG_OPTIONS）は Esc でも暗幕のクリックでも閉じない。Esc の扱いは ignore（Esc の keydown を止め、閉じる要求を起こさない）", () => {
    expect(SUSPENDED_DIALOG_OPTIONS).toEqual({ closeOnEsc: false, closeOnBackdrop: false });
    expect(escapeBehavior(SUSPENDED_DIALOG_OPTIONS.closeOnEsc)).toBe("ignore");
  });

  it("ポップアップのフック（useModalDialog）を open=true と SUSPENDED_DIALOG_OPTIONS で 1 回呼び、onClose を渡さない（閉じる手段が無い）", async () => {
    const calls: ModalDialogOptions[] = [];
    vi.resetModules();
    vi.doMock("@/components/ui/useModalDialog", () => ({
      escapeBehavior,
      useModalDialog: (options: ModalDialogOptions): ModalDialogBindings => {
        calls.push(options);
        return useModalDialog(options);
      },
    }));
    try {
      const { AdminSuspended: Suspended } = await import("@/components/admin/AdminSuspended");
      expect(render(Suspended, {})).toBe(html);
    } finally {
      vi.doUnmock("@/components/ui/useModalDialog");
      vi.resetModules();
    }
    expect(calls).toEqual([{ open: true, closeOnEsc: false, closeOnBackdrop: false }]);
    expect(calls[0]).not.toHaveProperty("onClose");
  });
});

describe("（ID なし）サイドメニューの項目の並び（SidebarNav。11-8 §2.3.1・§2.3.2）", () => {
  const navHtml = (current: AdminNavKey): string => render(SidebarNav, { current, tooltip: true });

  it("nav.adm-sidebar__menu（読み上げの名前「メインメニュー」）の中に ul.adm-nav__list が 2 つ。1 つ目は上の並び 3 つ（li.adm-nav__row）、2 つ目はアカウント（li に class なし）", () => {
    const html = navHtml("results");
    expect(tagName(html)).toBe("nav");
    expect(attrsOf(openTag(html))).toEqual({
      class: "adm-sidebar__menu",
      "aria-label": ADMIN_FRAME_TEXTS.menuLabel,
    });
    expect(ADMIN_FRAME_TEXTS.menuLabel).toBe("メインメニュー");
    const lists = childElements(html);
    expect(lists.map(tagName)).toEqual(["ul", "ul"]);
    expect(childClasses(html)).toEqual(["adm-nav__list", "adm-nav__list"]);
    expect(childClasses(lists[0]!)).toEqual(["adm-nav__row", "adm-nav__row", "adm-nav__row"]);
    expect(childClasses(lists[1]!)).toEqual(["<li>"]);
    expect(lists.map((list) => tagsOf(list, "a").map((a) => attr(a, "href")))).toEqual([
      ["/admin", "/admin/classification", "/admin/employment"],
      ["/admin/account"],
    ]);
  });

  it("項目は ADMIN_NAV_ITEMS の順の 4 つのリンク（a.adm-nav__item）で、中はアイコン（svg.adm-nav__icon。表のアイコン）と項目名（span.adm-nav__label）。リンクの文字は項目名だけ", () => {
    const html = navHtml("results");
    const links = tagsOf(html, "a");
    expect(links.map((a) => attr(a, "href"))).toEqual(ADMIN_NAV_ITEMS.map((item) => item.href));
    ADMIN_NAV_ITEMS.forEach((item, i) => {
      const link = elementOf(html, `href="${item.href}"`);
      expect(attr(links[i]!, "class")).toBe("adm-nav__item");
      expect(childElements(link)).toEqual([
        render(NAV_ICON[item.icon], { className: "adm-nav__icon" }),
        `<span class="adm-nav__label">${ADMIN_TEXTS.nav[item.key]}</span>`,
      ]);
      expect(textOf(link)).toBe(ADMIN_TEXTS.nav[item.key]);
    });
    expect(links.map((a) => textOf(elementOf(html, a)))).toEqual([
      "回答一覧",
      "組織内分類",
      "在籍・退職",
      "アカウント",
    ]);
  });

  it.each(NAV_KEYS)(
    "今の画面が %s のとき、その項目のリンクだけに aria-current=page を付ける",
    (current) => {
      const links = tagsOf(navHtml(current), "a");
      const href = ADMIN_NAV_ITEMS.find((item) => item.key === current)!.href;
      expect(
        links.filter((a) => attr(a, "aria-current") === "page").map((a) => attr(a, "href")),
      ).toEqual([href]);
      expect(links.filter((a) => attr(a, "aria-current") !== undefined)).toHaveLength(1);
    },
  );

  it("サーバの描画ではツールチップ（.adm-tooltip）を描かない。tooltip・onNavigateItem は HTML を変えない", () => {
    const html = navHtml("account");
    expect(html).not.toContain("adm-tooltip");
    expect(render(SidebarNav, { current: "account", tooltip: false })).toBe(html);
    expect(
      render(SidebarNav, {
        current: "account",
        tooltip: false,
        onNavigateItem: () => undefined,
      }),
    ).toBe(html);
  });

  it("ツールチップの部品（SidebarTooltip）も、サーバの描画では何も描かない", () => {
    // 描く先（.admin-root）をマウントのあとに探すこと（水和で食い違わないこと）は、node に document が無いので、この単体テストでは
    // 見分けられない
    expect(render(SidebarTooltip, { label: "回答一覧", left: 36, top: 100 })).toBe("");
  });

  it("onNavigateItem（重ねて出すメニューが、リンクの遷移を止めて自分で移る）を渡すと、どの項目のリンク（next/link）にも onNavigate を渡し、呼ぶと同じ event と項目の URL と今の画面の項目か（今の画面の項目だけ真）で onNavigateItem を呼ぶ。渡さないときのリンクには onNavigate が無い。描いただけでは呼ばない", async () => {
    const links: Record<string, unknown>[] = [];
    vi.resetModules();
    vi.doMock("next/link", () => ({
      default: (props: Record<string, unknown>) => {
        links.push(props);
        return createElement("a", { href: props.href as string }, props.children as ReactNode);
      },
      // 項目のリンク（AdminNavLink）の中で、移る間を知らせる部品が読む
      useLinkStatus: () => ({ pending: false }),
    }));
    const onNavigateItem = vi.fn();
    try {
      const { SidebarNav: Nav } = await import("@/components/admin/shell/SidebarNav");
      renderToStaticMarkup(
        createElement(Nav, { current: "employment", tooltip: false, onNavigateItem }),
      );
      expect(links.map((props) => props.href)).toEqual(ADMIN_NAV_ITEMS.map((item) => item.href));
      expect(links.every((props) => typeof props.onNavigate === "function")).toBe(true);
      expect(onNavigateItem).not.toHaveBeenCalled();
      // 各項目のリンクの onNavigate を呼ぶと、同じ event・項目の URL・今の画面の項目か（在籍・退職だけ真）で onNavigateItem を呼ぶ（呼ば
      // れた側がリンクの遷移を止める。ここでは止めない）
      const events = links.map(() => ({ preventDefault: vi.fn() }));
      links.forEach((props, i) =>
        (props.onNavigate as (e: (typeof events)[number]) => void)(events[i]!),
      );
      expect(onNavigateItem.mock.calls).toEqual(
        ADMIN_NAV_ITEMS.map((item, i) => [events[i], item.href, item.key === "employment"]),
      );
      for (const event of events) expect(event.preventDefault).not.toHaveBeenCalled();
      onNavigateItem.mockClear();
      links.length = 0;
      renderToStaticMarkup(createElement(Nav, { current: "employment", tooltip: true }));
      expect(links).toHaveLength(ADMIN_NAV_ITEMS.length);
      expect(links.filter((props) => props.onNavigate !== undefined)).toEqual([]);
    } finally {
      vi.doUnmock("next/link");
      vi.resetModules();
    }
    expect(onNavigateItem).not.toHaveBeenCalled();
  });
});

describe("（ID なし）サイドメニュー（Sidebar。11-8 §2.3.2〜§2.3.4）の閉じた形", () => {
  const html = render(Sidebar, { current: "classification" });

  it("div.adm-sidebar（id あり）の中は上から、ロゴの欄・項目の並び・下部の欄", () => {
    expect(tagName(html)).toBe("div");
    expect(attr(openTag(html), "class")).toBe("adm-sidebar");
    expect(attr(openTag(html), "id")).toMatch(/\S/);
    expect(childClasses(html)).toEqual([
      "adm-sidebar__logo",
      "adm-sidebar__menu",
      "adm-sidebar__bottom",
    ]);
  });

  it("ロゴの欄は文字のロゴの展開と折りたたみの 2 つ（CSS が形に合う方を見せる）。項目の並びは SidebarNav と同じ（今の画面の項目に aria-current）", () => {
    const [logo, nav] = childElements(html);
    expect(childElements(logo!)).toEqual([
      render(BrandLogo, { variant: "full" }),
      render(BrandLogo, { variant: "compact" }),
    ]);
    expect(nav).toBe(render(SidebarNav, { current: "classification", tooltip: true }));
  });

  it("下部の欄の折りたたみのボタンは、サーバの描画で「メニューをたたむ」・aria-expanded=true・aria-controls がサイドメニューの id。中は first_page と last_page の 2 つのアイコンだけ", () => {
    const bottom = childElements(html)[2]!;
    const buttons = childElements(bottom);
    expect(buttons).toHaveLength(1);
    expect(attrsOf(openTag(buttons[0]!))).toEqual({
      type: "button",
      class: "adm-sidebar__toggle",
      "aria-label": ADMIN_FRAME_TEXTS.collapseMenu,
      "aria-expanded": "true",
      "aria-controls": attr(openTag(html), "id"),
    });
    expect(ADMIN_FRAME_TEXTS.collapseMenu).toBe("メニューをたたむ");
    expect(childElements(buttons[0]!)).toEqual([
      render(FirstPageIcon, { className: "adm-toggle__first" }),
      render(LastPageIcon, { className: "adm-toggle__last" }),
    ]);
    expect(textOf(buttons[0]!)).toBe("");
  });

  it("見出しの要素が無く、リンクは項目の 4 つだけ", () => {
    expect(html).not.toMatch(/<h[1-6]\b/);
    expect(tagsOf(html, "a")).toHaveLength(4);
  });
});

describe("（ID なし）枠の根（AdminShellRoot。11-8 §2.3.4・別表A の 2）", () => {
  it("div.adm-shell に data-frame（枠の種類）と data-menu（切り替えていなければ auto）を付け、中に children を置く", () => {
    expect(
      render(AdminShellRoot, { frame: "default", children: createElement("p", null, "本文") }),
    ).toBe('<div class="adm-shell" data-frame="default" data-menu="auto"><p>本文</p></div>');
    expect(
      render(AdminShellRoot, { frame: "detail", children: createElement("p", null, "本文") }),
    ).toBe('<div class="adm-shell" data-frame="detail" data-menu="auto"><p>本文</p></div>');
  });
});

describe("（ID なし）上の帯と重ねて出すメニュー（MobileMenuBar。11-8 §2.3.5）の閉じた形", () => {
  const html = render(MobileMenuBar, { current: "employment" });
  const [bar, dialog] = topLevel(html);

  it("上の帯 div.adm-mobile-bar と、その外に dialog.adm-mobile-menu を並べる", () => {
    expect(topLevel(html).map(tagName)).toEqual(["div", "dialog"]);
    expect(attr(openTag(bar!), "class")).toBe("adm-mobile-bar");
    expect(bar).not.toContain("<dialog");
  });

  it("帯は、メニューのボタン（「メニューを開く」・aria-expanded=false・aria-controls が dialog の id・中は MenuIcon）と文字のロゴ（展開の形）", () => {
    const [button, logo] = childElements(bar!);
    expect(attrsOf(openTag(button!))).toEqual({
      type: "button",
      class: "adm-mobile-bar__button",
      "aria-label": ADMIN_FRAME_TEXTS.openMenu,
      "aria-expanded": "false",
      "aria-controls": attr(openTag(dialog!), "id"),
    });
    expect(ADMIN_FRAME_TEXTS.openMenu).toBe("メニューを開く");
    expect(childElements(button!)).toEqual([render(MenuIcon, {})]);
    expect(logo).toBe(render(BrandLogo, { variant: "full" }));
    expect(childElements(bar!)).toHaveLength(2);
  });

  it("dialog は id・読み上げの名前「メニュー」を持ち、閉じた形（open 属性なし）で中身（板・外側の部分・nav）を描かない", () => {
    const attrs = attrsOf(openTag(dialog!));
    expect(attrs).toEqual({
      id: attrs.id,
      class: "adm-mobile-menu",
      "aria-label": ADMIN_FRAME_TEXTS.menuDialog,
    });
    expect(attrs.id).toMatch(/\S/);
    expect(ADMIN_FRAME_TEXTS.menuDialog).toBe("メニュー");
    expect(dialog).toBe(`${openTag(dialog!)}</dialog>`);
    expect(html).not.toContain("<nav");
    expect(html).not.toContain("adm-mobile-menu__panel");
  });

  it("ポップアップのフック（useModalDialog）を、閉じた形（open=false）・閉じる関数（onClose）・Esc で閉じる（closeOnEsc=true）・dialog 要素自身のクリックでは閉じない（closeOnBackdrop=false）で 1 回呼ぶ", async () => {
    const calls: ModalDialogOptions[] = [];
    vi.resetModules();
    vi.doMock("@/components/ui/useModalDialog", () => ({
      escapeBehavior,
      useModalDialog: (options: ModalDialogOptions): ModalDialogBindings => {
        calls.push(options);
        return useModalDialog(options);
      },
    }));
    try {
      const { MobileMenuBar: Bar } = await import("@/components/admin/shell/MobileMenuBar");
      expect(render(Bar, { current: "employment" })).toBe(html);
    } finally {
      vi.doUnmock("@/components/ui/useModalDialog");
      vi.resetModules();
    }
    expect(calls).toEqual([
      { open: false, onClose: expect.any(Function), closeOnEsc: true, closeOnBackdrop: false },
    ]);
  });
});

describe("（ID なし）枠の中のサイドメニューと上の帯（AdminShellRoot の中に Sidebar と MobileMenuBar を並べた形）", () => {
  const html = render(AdminShellRoot, {
    frame: "default",
    children: [
      createElement(Sidebar, { key: "s", current: "results" }),
      createElement(MobileMenuBar, { key: "m", current: "results" }),
    ],
  });

  it("名前「メインメニュー」の nav は 1 つ（重ねて出すメニューの中身は閉じていて描かない）。上の帯と dialog はサイドメニューの外", () => {
    const navs = tagsOf(html, "nav");
    expect(navs).toHaveLength(1);
    expect(attr(navs[0]!, "aria-label")).toBe("メインメニュー");
    expect(childClasses(html)).toEqual(["adm-sidebar", "adm-mobile-bar", "adm-mobile-menu"]);
    expect(elementOf(html, 'class="adm-sidebar"')).not.toContain("adm-mobile");
  });

  it("折りたたみのボタンとメニューのボタンの aria-controls は、それぞれサイドメニューと dialog の id（別の id）", () => {
    const sidebarId = attr(openTag(elementOf(html, 'class="adm-sidebar"')), "id");
    const dialogId = attr(openTag(elementOf(html, 'class="adm-mobile-menu"')), "id");
    expect(sidebarId).toBeDefined();
    expect(dialogId).toBeDefined();
    expect(sidebarId).not.toBe(dialogId);
    expect(attr(openTag(elementOf(html, 'class="adm-sidebar__toggle"')), "aria-controls")).toBe(
      sidebarId,
    );
    expect(attr(openTag(elementOf(html, 'class="adm-mobile-bar__button"')), "aria-controls")).toBe(
      dialogId,
    );
  });
});

describe("（ID なし）枠（AdminShell。11-8 §2.1.2・§2.4・§2.5、11-4 §3.6）の HTML", () => {
  const body = createElement("p", { id: "body" }, "本文");
  const shellHtml = (props: Omit<Parameters<typeof AdminShell>[0], "children">): string =>
    render(AdminShell, { ...props, children: body });
  /** 本文の入れ物（main）。1 つだけであることも確かめる */
  const mainOf = (html: string): string => {
    expect(tagsOf(html, "main")).toHaveLength(1);
    return elementOf(html, "<main");
  };

  describe('frame "default"（標準の枠）', () => {
    const html = shellHtml({ current: "classification" });

    it("根は div.adm-shell（data-frame=default・data-menu=auto）。中は上から、サイドメニュー・上の帯・重ねて出すメニュー（dialog）・本文の入れ物（main）・通知の領域", () => {
      expect(tagName(html)).toBe("div");
      expect(attrsOf(openTag(html))).toEqual({
        class: "adm-shell",
        "data-frame": "default",
        "data-menu": "auto",
      });
      expect(childClasses(html)).toEqual([
        "adm-sidebar",
        "adm-mobile-bar",
        "adm-mobile-menu",
        "adm-content",
        "toast-region",
      ]);
      expect(childElements(html).map(tagName)).toEqual(["div", "div", "dialog", "main", "div"]);
    });

    it("本文の入れ物は main.adm-content が 1 つで、data-padding は省くと default。中は children だけ", () => {
      const main = mainOf(html);
      expect(attrsOf(openTag(main))).toEqual({ class: "adm-content", "data-padding": "default" });
      expect(childElements(main)).toEqual([renderToStaticMarkup(body)]);
    });

    it.each<[AdminPadding, AdminPadding]>([
      ["default", "default"],
      ["classification", "classification"],
      ["account", "account"],
    ])("padding が %s のとき、main の data-padding は %s", (padding, expected) => {
      const main = mainOf(shellHtml({ current: "account", padding }));
      expect(attr(openTag(main), "data-padding")).toBe(expected);
      expect(attr(openTag(main), "class")).toBe("adm-content");
    });

    it("名前「メインメニュー」の nav は 1 つ（重ねて出すメニューの中身は閉じていて描かない）。リンクは ADMIN_NAV_ITEMS の 4 つで、順・href・リンクの文字（項目名だけ）が表のとおり", () => {
      const navs = tagsOf(html, "nav");
      expect(navs).toHaveLength(1);
      expect(attr(navs[0]!, "aria-label")).toBe("メインメニュー");
      const links = tagsOf(html, "a");
      expect(links.map((a) => attr(a, "href"))).toEqual([
        "/admin",
        "/admin/classification",
        "/admin/employment",
        "/admin/account",
      ]);
      expect(links.map((a) => attr(a, "href"))).toEqual(ADMIN_NAV_ITEMS.map((item) => item.href));
      expect(links.map((a) => textOf(elementOf(html, a)))).toEqual([
        "回答一覧",
        "組織内分類",
        "在籍・退職",
        "アカウント",
      ]);
      // リンクはどれもサイドメニューの項目の並びの中
      expect(tagsOf(elementOf(html, "<nav"), "a")).toEqual(links);
    });

    it.each(NAV_KEYS)(
      "current が %s のとき、その項目のリンクだけに aria-current=page を付ける",
      (current) => {
        const links = tagsOf(shellHtml({ current }), "a");
        const href = ADMIN_NAV_ITEMS.find((item) => item.key === current)!.href;
        expect(
          links.filter((a) => attr(a, "aria-current") === "page").map((a) => attr(a, "href")),
        ).toEqual([href]);
        expect(links.filter((a) => attr(a, "aria-current") !== undefined)).toHaveLength(1);
      },
    );

    it("折りたたみのボタン（「メニューをたたむ」・aria-expanded=true・aria-controls がサイドメニューの id）と、メニューのボタン（「メニューを開く」・aria-expanded=false・aria-controls が dialog の id）が 1 つずつ。ボタンはこの 2 つだけ", () => {
      const sidebarId = attr(openTag(elementOf(html, 'class="adm-sidebar"')), "id");
      const dialogId = attr(openTag(elementOf(html, 'class="adm-mobile-menu"')), "id");
      expect(sidebarId).toMatch(/\S/);
      expect(dialogId).toMatch(/\S/);
      expect(sidebarId).not.toBe(dialogId);
      const buttons = tagsOf(html, "button");
      expect(buttons.map((b) => attr(b, "class"))).toEqual([
        "adm-sidebar__toggle",
        "adm-mobile-bar__button",
      ]);
      expect(attrsOf(buttons[0]!)).toEqual({
        type: "button",
        class: "adm-sidebar__toggle",
        "aria-label": "メニューをたたむ",
        "aria-expanded": "true",
        "aria-controls": sidebarId,
      });
      expect(attrsOf(buttons[1]!)).toEqual({
        type: "button",
        class: "adm-mobile-bar__button",
        "aria-label": "メニューを開く",
        "aria-expanded": "false",
        "aria-controls": dialogId,
      });
    });

    it("重ねて出すメニュー（MobileMenuBar。閉じた形の HTML には項目が出ない）にも、サイドメニュー（Sidebar）と同じ current を渡す（2 つの部品を差し替えて props を読む）", async () => {
      const received: { sidebar: AdminNavKey[]; bar: AdminNavKey[] } = { sidebar: [], bar: [] };
      vi.resetModules();
      vi.doMock("@/components/admin/shell/Sidebar", () => ({
        Sidebar: (props: { readonly current: AdminNavKey }) => {
          received.sidebar.push(props.current);
          return null;
        },
      }));
      vi.doMock("@/components/admin/shell/MobileMenuBar", () => ({
        MobileMenuBar: (props: { readonly current: AdminNavKey }) => {
          received.bar.push(props.current);
          return null;
        },
      }));
      try {
        const { AdminShell: Shell } = await import("@/components/admin/AdminShell");
        for (const current of NAV_KEYS) render(Shell, { current, children: body });
      } finally {
        vi.doUnmock("@/components/admin/shell/Sidebar");
        vi.doUnmock("@/components/admin/shell/MobileMenuBar");
        vi.resetModules();
      }
      expect(received.sidebar).toEqual([...NAV_KEYS]);
      expect(received.bar).toEqual([...NAV_KEYS]);
    });

    it("共通ヘッダーと旧い枠が無い: header 要素・旧い枠のクラス（admin-shell・admin-sidebar・admin-header・admin-main・admin-content）・「ログアウト」が無く、サービス名「適性検査」は文字のロゴの中だけ（下部のサイト名が無い）", () => {
      expect(tagsOf(html, "header")).toHaveLength(0);
      expect(html).not.toMatch(/admin-(shell|sidebar|header|main|content)/);
      expect(textOf(html)).not.toContain("ログアウト");
      expect(html.split(BRAND.name).length - 1).toBeGreaterThan(0);
      expect(withoutElements(html, 'class="adm-logo ')).not.toContain(BRAND.name);
    });
  });

  describe('frame "detail"（結果詳細の枠）', () => {
    const html = shellHtml({ current: "results", frame: "detail" });

    it("根は div.adm-shell（data-frame=detail・data-menu=auto）。中は本文の入れ物 main.adm-content（data-padding=default）と通知の領域だけで、main の中は children だけ", () => {
      expect(attrsOf(openTag(html))).toEqual({
        class: "adm-shell",
        "data-frame": "detail",
        "data-menu": "auto",
      });
      expect(childClasses(html)).toEqual(["adm-content", "toast-region"]);
      const main = mainOf(html);
      expect(attrsOf(openTag(main))).toEqual({ class: "adm-content", "data-padding": "default" });
      expect(childElements(main)).toEqual([renderToStaticMarkup(body)]);
    });

    it("サイドメニュー・上の帯・重ねて出すメニュー・nav・ボタン・リンク・文字のロゴを描かない", () => {
      for (const marker of ["adm-sidebar", "adm-mobile", "adm-logo"]) {
        expect(html, marker).not.toContain(marker);
      }
      for (const name of ["nav", "dialog", "button", "a", "header"]) {
        expect(tagsOf(html, name), name).toHaveLength(0);
      }
    });

    it("padding を渡しても data-padding は default（結果詳細の枠は余白を付けない。別表A の 7）", () => {
      for (const padding of ["account", "classification"] as const) {
        const main = mainOf(shellHtml({ current: "results", frame: "detail", padding }));
        expect(attr(openTag(main), "data-padding"), padding).toBe("default");
      }
    });
  });
});

// ---- 折りたたみの状態（モジュールの変数なので、テストごとにモジュールを読み直す）

/** メディアクエリの文字（(min-width: Npx)・(max-width: Npx) を and でつないだもの）が、幅 width の画面に当たるか */
function mediaMatches(query: string, width: number): boolean {
  return query.split(" and ").every((part) => {
    const m = /^\((min|max)-width: (\d+(?:\.\d+)?)px\)$/.exec(part);
    if (m === null) throw new Error(`読めないメディアクエリ: ${part}`);
    const limit = Number(m[2]);
    return m[1] === "min" ? width >= limit : width <= limit;
  });
}

/**
 * 偽の画面（window.matchMedia だけを持つ。innerWidth は無い）。resize で幅を変えると、当たるかが変わったクエリの change の購読者を
 * 呼ぶ
 */
function fakeScreen(initialWidth: number) {
  let width = initialWidth;
  const lists: { query: string; matched: boolean; listeners: Set<() => void> }[] = [];
  const matchMedia = (query: string) => {
    const list = { query, matched: mediaMatches(query, width), listeners: new Set<() => void>() };
    lists.push(list);
    return {
      media: query,
      get matches() {
        return mediaMatches(query, width);
      },
      addEventListener: (type: string, listener: () => void) => {
        if (type === "change") list.listeners.add(listener);
      },
      removeEventListener: (type: string, listener: () => void) => {
        if (type === "change") list.listeners.delete(listener);
      },
    };
  };
  return {
    window: { matchMedia },
    resize(next: number): void {
      width = next;
      for (const list of lists) {
        const matched = mediaMatches(list.query, width);
        if (matched === list.matched) continue;
        list.matched = matched;
        for (const listener of [...list.listeners]) listener();
      }
    },
    /** matchMedia に渡されたクエリ（重複なし） */
    queries: (): string[] => [...new Set(lists.map((list) => list.query))],
    /** 今の change の購読者の数 */
    listenerCount: (): number => lists.reduce((n, list) => n + list.listeners.size, 0),
  };
}

describe("（ID なし）折りたたみの状態（sidebar-state。11-8 §2.3.4）", () => {
  let m: typeof SidebarState;

  beforeEach(async () => {
    vi.resetModules();
    m = await import("@/components/admin/shell/sidebar-state");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("初めは切り替えていない（null）。setMenuOverride で書いた値を getMenuOverride で読め、購読を外して付け直したあと（部品を外して付け直したあと）も残る", () => {
    expect(m.getMenuOverride()).toBeNull();
    const unsubscribe = m.subscribeMenuOverride(() => undefined);
    m.setMenuOverride("collapsed");
    expect(m.getMenuOverride()).toBe("collapsed");
    unsubscribe();
    const again = m.subscribeMenuOverride(() => undefined);
    expect(m.getMenuOverride()).toBe("collapsed");
    m.setMenuOverride("expanded");
    expect(m.getMenuOverride()).toBe("expanded");
    again();
  });

  it("書くたびに購読者に順に知らせ、外した購読者には知らせない", () => {
    const calls: string[] = [];
    const unsubscribeA = m.subscribeMenuOverride(() => calls.push(`a:${m.getMenuOverride()}`));
    const unsubscribeB = m.subscribeMenuOverride(() => calls.push(`b:${m.getMenuOverride()}`));
    m.setMenuOverride("collapsed");
    expect(calls).toEqual(["a:collapsed", "b:collapsed"]);
    unsubscribeB();
    m.setMenuOverride("expanded");
    expect(calls).toEqual(["a:collapsed", "b:collapsed", "a:expanded"]);
    unsubscribeA();
    m.setMenuOverride("collapsed");
    expect(calls).toHaveLength(3);
  });

  it("サーバの描画の値は、書き換えの後も切り替えていない形（getServerMenuOverride は null、getServerMenuMode は展開）。部品のフックもその値で描く", () => {
    m.setMenuOverride("collapsed");
    expect(m.getServerMenuOverride()).toBeNull();
    expect(m.getServerMenuMode()).toBe("expanded");
    function Probe() {
      return createElement("p", null, `${m.useMenuOverride() ?? "auto"}|${m.useMenuMode()}`);
    }
    expect(renderToStaticMarkup(createElement(Probe))).toBe("<p>auto|expanded</p>");
  });

  it("サーバの描画では、切り替えた形がモジュールにあっても、枠の根は data-menu=auto、折りたたみのボタンは「メニューをたたむ」・aria-expanded=true", async () => {
    const { AdminShellRoot: Root } = await import("@/components/admin/shell/AdminShellRoot");
    const { Sidebar: Side } = await import("@/components/admin/shell/Sidebar");
    m.setMenuOverride("collapsed");
    expect(m.getMenuOverride()).toBe("collapsed");
    const html = render(Root, {
      frame: "default",
      children: createElement(Side, { current: "results" }),
    });
    expect(attr(openTag(html), "data-menu")).toBe("auto");
    const toggle = openTag(elementOf(html, 'class="adm-sidebar__toggle"'));
    expect(attr(toggle, "aria-label")).toBe("メニューをたたむ");
    expect(attr(toggle, "aria-expanded")).toBe("true");
  });

  it("今の形（getMenuMode）は MENU_MEDIA の 3 つのメディアクエリ（matchMedia）と切り替えた形から決める（画面の幅の整数は見ない）", () => {
    const screen = fakeScreen(1440);
    vi.stubGlobal("window", screen.window);
    expect(m.getMenuMode()).toBe("expanded");
    expect(screen.queries().sort()).toEqual(Object.values(MENU_MEDIA).sort());
    screen.resize(1000);
    expect(m.getMenuMode()).toBe("collapsed");
    screen.resize(1099.99); // どの @media も当たらない幅（CSS は展開で描く）
    expect(m.getMenuMode()).toBe("expanded");
    screen.resize(699.99); // 同じく、どれも当たらない（狭い表示でも折りたたみでもない）
    expect(m.getMenuMode()).toBe("expanded");
    screen.resize(390);
    expect(m.getMenuMode()).toBe("narrow");
    m.setMenuOverride("collapsed");
    expect(m.getMenuMode()).toBe("narrow"); // 狭い表示が勝つ
    screen.resize(699.99);
    expect(m.getMenuMode()).toBe("expanded"); // 切り替えた形は 700px 以上でだけ効く
    screen.resize(1440);
    expect(m.getMenuMode()).toBe("collapsed");
    m.setMenuOverride("expanded");
    screen.resize(1000);
    expect(m.getMenuMode()).toBe("expanded");
  });

  it("subscribeMenuMode は 3 つのメディアクエリの change と切り替えた形の書き込みで知らせ、外すとどれも知らせない", () => {
    const screen = fakeScreen(1440);
    vi.stubGlobal("window", screen.window);
    const modes: string[] = [];
    const unsubscribe = m.subscribeMenuMode(() => modes.push(m.getMenuMode()));
    expect(screen.listenerCount()).toBe(3);
    screen.resize(1000); // collapsedByDefault だけが変わる
    expect(modes.at(-1)).toBe("collapsed");
    const afterCollapse = modes.length;
    screen.resize(699.99); // overridable と collapsedByDefault が変わる
    expect(modes.length).toBeGreaterThan(afterCollapse);
    expect(modes.at(-1)).toBe("expanded");
    const afterGap = modes.length;
    screen.resize(390); // narrow だけが変わる
    expect(modes.length).toBe(afterGap + 1);
    expect(modes.at(-1)).toBe("narrow");
    screen.resize(1440);
    m.setMenuOverride("collapsed");
    expect(modes.at(-1)).toBe("collapsed");
    const before = modes.length;
    unsubscribe();
    expect(screen.listenerCount()).toBe(0);
    screen.resize(1000);
    screen.resize(390);
    m.setMenuOverride("expanded");
    expect(modes).toHaveLength(before);
  });
});

describe("（ID なし）ポップアップのフック（useModalDialog。11-8 §2.2.4・§3.15）の Esc と暗幕の扱い", () => {
  /** サーバの描画でフックを呼び、返したもの（dialog 要素に付けるもの）を取り出す */
  function bindingsOf(options: ModalDialogOptions): ModalDialogBindings {
    const captured: { bindings?: ModalDialogBindings } = {};
    function Probe() {
      captured.bindings = useModalDialog(options);
      return null;
    }
    renderToStaticMarkup(createElement(Probe));
    if (captured.bindings === undefined) throw new Error("フックが呼ばれていない");
    return captured.bindings;
  }
  const cancelEvent = () => {
    const preventDefault = vi.fn();
    return {
      event: { preventDefault } as unknown as SyntheticEvent<HTMLDialogElement>,
      preventDefault,
    };
  };
  /** 暗幕（onSelf が偽なら中の要素）のクリック。detail は、続けて押した何回目か */
  const clickEvent = (onSelf: boolean, detail = 1) => {
    const self = {};
    return {
      target: onSelf ? self : {},
      currentTarget: self,
      detail,
    } as unknown as MouseEvent<HTMLDialogElement>;
  };

  it("escapeBehavior: closeOnEsc が真なら close（onClose で閉じる）、偽なら ignore（閉じる要求を起こさない）", () => {
    expect(escapeBehavior(true)).toBe("close");
    expect(escapeBehavior(false)).toBe("ignore");
  });

  it("dialog 要素に付けるのは ref・onCancel・onClick だけ（open 属性は付けない）。サーバの描画では ref は空", () => {
    const bindings = bindingsOf({ open: true, onClose: () => undefined });
    expect(Object.keys(bindings).sort()).toEqual(["onCancel", "onClick", "ref"]);
    expect(bindings.ref.current).toBeNull();
  });

  it("cancel（Esc）はいつも止め、closeOnEsc が真（既定）なら onClose を 1 回呼び、偽なら呼ばない", () => {
    for (const [closeOnEsc, expected] of [
      [undefined, 1],
      [true, 1],
      [false, 0],
    ] as const) {
      const onClose = vi.fn();
      const { event, preventDefault } = cancelEvent();
      bindingsOf({ open: true, onClose, closeOnEsc }).onCancel(event);
      expect(preventDefault, String(closeOnEsc)).toHaveBeenCalledTimes(1);
      expect(onClose, String(closeOnEsc)).toHaveBeenCalledTimes(expected);
    }
    // onClose を渡さないとき（利用停止の表示）も止めるだけで、例外にならない
    const { event, preventDefault } = cancelEvent();
    bindingsOf({ open: true, closeOnEsc: false, closeOnBackdrop: false }).onCancel(event);
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });

  it("暗幕（dialog 要素自身）のクリックは、closeOnBackdrop が真（既定）のときだけ onClose。中の要素のクリックと、続けて押した 2 回目から（detail が 2 以上。開くボタンのダブルクリックの 2 回目など）では呼ばない", () => {
    for (const [closeOnBackdrop, onSelf, expected] of [
      [undefined, true, 1],
      [true, true, 1],
      [true, false, 0],
      [false, true, 0],
      [false, false, 0],
    ] as const) {
      const onClose = vi.fn();
      bindingsOf({ open: true, onClose, closeOnBackdrop }).onClick(clickEvent(onSelf));
      expect(onClose, `${String(closeOnBackdrop)}・${String(onSelf)}`).toHaveBeenCalledTimes(
        expected,
      );
    }
    for (const detail of [2, 3]) {
      const onClose = vi.fn();
      bindingsOf({ open: true, onClose }).onClick(clickEvent(true, detail));
      expect(onClose, `${detail} 回目`).not.toHaveBeenCalled();
    }
  });
});

// ---- renderAdminPage（認可・getMe・ログイン画面への転送を差し替え、テストごとにモジュールを読み直す）

/** redirect() の代わりに投げるもの（Next.js の redirect() も例外で遷移する） */
class Redirected extends Error {
  constructor(readonly url: string) {
    super(`redirect: ${url}`);
  }
}

/** React の要素として読む（型と props） */
function asElement(node: unknown): ReactElement<Record<string, unknown>> {
  if (!isValidElement(node)) throw new Error("React の要素でない");
  return node as ReactElement<Record<string, unknown>>;
}

describe("（ID なし）renderAdminPage（11-8 §2.1.2）: 認可は Suspense の外、本文とお知らせは Suspense の中、403 は利用停止の表示", () => {
  const ctx = { organizationId: "org-test", role: "admin" } as unknown as AdminContext;
  const me = {
    name: "テストテスト",
    pendingAnnouncements: ["employment_analysis", "ai_recruitment"],
  } as unknown as MeDto;
  const requireAdminFromCookies = vi.fn<() => Promise<AdminContext>>();
  const getMe = vi.fn<(ctx: AdminContext) => Promise<MeDto>>();
  const redirect = vi.fn((url: string): never => {
    throw new Redirected(url);
  });
  const renderBody = vi.fn<(ctx: AdminContext, me: MeDto) => Promise<ReactNode>>(async () =>
    createElement("p", null, "本文"),
  );
  let page: typeof AdminPageModule;
  let shell: typeof AdminShellModule;
  let suspended: typeof AdminSuspendedModule;
  let announcements: typeof AnnouncementGateModule;
  let loader: typeof AdminPageLoaderModule;
  let errors: typeof ErrorsModule;

  beforeEach(async () => {
    requireAdminFromCookies.mockReset();
    getMe.mockReset();
    redirect.mockClear();
    renderBody.mockClear();
    vi.resetModules();
    vi.doMock("@/lib/auth/admin-context", () => ({ requireAdminFromCookies }));
    vi.doMock("@/lib/services/admin-account", () => ({ getMe }));
    vi.doMock("next/navigation", () => ({ redirect, useRouter: () => ROUTER }));
    page = await import("@/components/admin/admin-page");
    shell = await import("@/components/admin/AdminShell");
    suspended = await import("@/components/admin/AdminSuspended");
    announcements = await import("@/components/admin/announcements/AnnouncementGate");
    loader = await import("@/components/admin/shell/AdminPageLoader");
    errors = await import("@/lib/services/errors");
  });

  afterEach(() => {
    vi.doUnmock("@/lib/auth/admin-context");
    vi.doUnmock("@/lib/services/admin-account");
    // next/navigation は外さず、ファイルの先頭と同じ代わり（ほかの書き出しは元のまま、useRouter だけ ROUTER）に戻す。外すと、この
    // describe のあとに回るテスト（順を入れ替えて回したとき）が、読み直した MobileMenuBar から本物の useRouter を呼んで落ちる
    vi.doMock("next/navigation", async (importOriginal) => ({
      ...(await importOriginal<typeof NextNavigationModule>()),
      useRouter: () => ROUTER,
    }));
    vi.resetModules();
  });

  /** 枠の本文の入れ物の Suspense と、その中のただ 1 つの部品（async の Server Component。本文を待って描く） */
  function insideFrame(frame: ReactElement<Record<string, unknown>>) {
    const boundary = asElement(frame.props.children);
    expect(boundary.type).toBe(Suspense);
    const content = asElement(boundary.props.children);
    expect(typeof content.type).toBe("function");
    expect(content.type).not.toBe(shell.AdminShell);
    return { boundary, content };
  }
  /** Suspense の中の部品が返す、本文とお知らせ（getMe が返した未読のキーを渡した AnnouncementGate。本文のすぐ後ろ） */
  async function drawn(content: ReactElement<Record<string, unknown>>): Promise<ReactNode> {
    const draw = content.type as (props: unknown) => Promise<ReactNode>;
    const children = asElement(await draw(content.props)).props.children as readonly ReactNode[];
    expect(children).toHaveLength(2);
    const gate = asElement(children[1]);
    expect(gate.type).toBe(announcements.AnnouncementGate);
    expect(gate.props).toEqual({ pending: me.pendingAnnouncements });
    return children[0];
  }

  it("認可（requireAdminFromCookies → getMe）を済ませてから、枠（AdminShell）の本文の入れ物に Suspense（代わりの表示は AdminPageLoader）を置いて返す。本文の render は、Suspense の中の部品が描くときに初めて呼び、本文のすぐ後ろにお知らせ（AnnouncementGate。getMe の pendingAnnouncements を渡す）を置く", async () => {
    requireAdminFromCookies.mockResolvedValue(ctx);
    getMe.mockResolvedValue(me);
    const node = await page.renderAdminPage({
      path: "/admin/classification",
      current: "classification",
      padding: "classification",
      render: renderBody,
    });
    expect(requireAdminFromCookies).toHaveBeenCalledTimes(1);
    expect(getMe).toHaveBeenCalledTimes(1);
    expect(getMe).toHaveBeenCalledWith(ctx);
    expect(renderBody).not.toHaveBeenCalled();

    const frame = asElement(node);
    expect(frame.type).toBe(shell.AdminShell);
    expect(Object.keys(frame.props).sort()).toEqual(["children", "current", "frame", "padding"]);
    expect(frame.props).toMatchObject({
      current: "classification",
      frame: "default",
      padding: "classification",
    });
    const { boundary, content } = insideFrame(frame);
    expect(asElement(boundary.props.fallback).type).toBe(loader.AdminPageLoader);

    // 本文の部品（async の Server Component）は render を待ち、その結果を返す
    const out = await drawn(content);
    expect(renderBody).toHaveBeenCalledTimes(1);
    expect(renderBody).toHaveBeenCalledWith(ctx, me);
    expect(renderToStaticMarkup(asElement(out))).toBe("<p>本文</p>");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("frame・padding を省くと枠に default を渡す。結果詳細は frame detail と current results を渡す", async () => {
    requireAdminFromCookies.mockResolvedValue(ctx);
    getMe.mockResolvedValue(me);
    const list = asElement(
      await page.renderAdminPage({ path: "/admin", current: "results", render: renderBody }),
    );
    expect(list.props).toMatchObject({ current: "results", frame: "default", padding: "default" });
    const detail = asElement(
      await page.renderAdminPage({
        path: "/admin/results/r1",
        current: "results",
        frame: "detail",
        render: renderBody,
      }),
    );
    expect(detail.type).toBe(shell.AdminShell);
    expect(detail.props).toMatchObject({ current: "results", frame: "detail", padding: "default" });
    expect(renderBody).not.toHaveBeenCalled();
  });

  it.each<[string, Omit<Parameters<typeof AdminPageModule.renderAdminPage>[0], "render">]>([
    ["回答一覧", { path: "/admin", current: "results" }],
    [
      "組織内分類",
      { path: "/admin/classification", current: "classification", padding: "classification" },
    ],
    ["在籍・退職", { path: "/admin/employment", current: "employment", padding: "classification" }],
    ["アカウント", { path: "/admin/account", current: "account", padding: "account" }],
    ["結果詳細", { path: "/admin/results/r1", current: "results", frame: "detail" }],
  ])(
    "お知らせは、標準の枠と結果詳細の枠のどの画面でも、本文の後ろに置く（11-8 §2.8.1）: %s",
    async (_label, options) => {
      requireAdminFromCookies.mockResolvedValue(ctx);
      getMe.mockResolvedValue(me);
      const frame = asElement(await page.renderAdminPage({ ...options, render: renderBody }));
      await drawn(insideFrame(frame).content);
    },
  );

  it("本文を待つ間に届く HTML には、お知らせを入れない。本文が notFound() などを投げたら、そのあともどこにも残らず（隠れた要素としても）、本文ができたら、本文のすぐ後ろに入る", async () => {
    requireAdminFromCookies.mockResolvedValue(ctx);
    getMe.mockResolvedValue(me);
    /** 本文の入れ物（main）の HTML を流し、初めの分（代わりの表示）が届いてから、本文の結果を出す。届いた HTML の全部を返す */
    const streamed = async (answer: (body: ReturnType<typeof heldRequest<ReactNode>>) => void) => {
      const body = heldRequest<ReactNode>();
      renderBody.mockImplementationOnce(() => body.answered);
      const frame = asElement(
        await page.renderAdminPage({ path: "/admin", current: "results", render: renderBody }),
      );
      const main = createElement("main", null, frame.props.children as ReactNode);
      const out = new PassThrough({ encoding: "utf8" });
      let html = "";
      out.on("data", (chunk: string) => {
        if (html === "") answer(body);
        html += chunk;
      });
      const { pipe } = renderToPipeableStream(main, {
        onShellReady: () => pipe(out),
        onError: () => undefined, // 投げた例外を console に出さない
      });
      await finished(out);
      return html;
    };
    const failed = await streamed((body) => void body.fail(new Error("見つからない")));
    expect(failed).toContain('class="adm-loader"');
    expect(failed).not.toContain("ann-layer");
    const done = await streamed((body) => void body.succeed(createElement("p", null, "本文")));
    expect(done).toContain('class="adm-loader"');
    expect(done).toContain('<p>本文</p><dialog class="ann-layer"');
    expect(done.split("ann-layer")).toHaveLength(2);
  });

  it.each([
    ["本人の停止（requireAdminFromCookies の ADMIN_SUSPENDED）", "auth", "ADMIN_SUSPENDED"],
    ["未登録（requireAdminFromCookies の ADMIN_NOT_REGISTERED）", "auth", "ADMIN_NOT_REGISTERED"],
    ["組織の論理削除（getMe の ADMIN_SUSPENDED）", "me", "ADMIN_SUSPENDED"],
  ] as const)(
    "%s は、枠を描かずに利用停止の表示（AdminSuspended）だけを返す。お知らせも無い。本文の render は呼ばない",
    async (_label, where, code) => {
      const error =
        code === "ADMIN_SUSPENDED"
          ? errors.API_ERRORS.adminSuspended()
          : errors.API_ERRORS.adminNotRegistered();
      if (where === "auth") requireAdminFromCookies.mockRejectedValue(error);
      else {
        requireAdminFromCookies.mockResolvedValue(ctx);
        getMe.mockRejectedValue(error);
      }
      const node = asElement(
        await page.renderAdminPage({ path: "/admin", current: "results", render: renderBody }),
      );
      expect(node.type).toBe(suspended.AdminSuspended);
      expect(node.props).toEqual({});
      expect(renderToStaticMarkup(node)).not.toContain("ann-");
      expect(getMe).toHaveBeenCalledTimes(where === "auth" ? 0 : 1);
      expect(renderBody).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it("401 は、ログイン画面（戻り先は path）へ転送する（Suspense の外で、本文を流し始める前）。getMe と本文の render は呼ばない", async () => {
    requireAdminFromCookies.mockRejectedValue(errors.API_ERRORS.unauthenticated());
    const path = "/admin/results/r1?scope=team&teamCode=A";
    await expect(
      page.renderAdminPage({ path, current: "results", frame: "detail", render: renderBody }),
    ).rejects.toBeInstanceOf(Redirected);
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledWith(`/admin/login?next=${encodeURIComponent(path)}`);
    expect(getMe).not.toHaveBeenCalled();
    expect(renderBody).not.toHaveBeenCalled();
  });

  it("ほかの失敗（403 のほかのコード・予期しない例外）は投げ直す（利用停止の表示にも転送にもしない）", async () => {
    const roleRequired = errors.API_ERRORS.roleRequired();
    requireAdminFromCookies.mockRejectedValue(roleRequired);
    await expect(
      page.renderAdminPage({ path: "/admin", current: "results", render: renderBody }),
    ).rejects.toBe(roleRequired);
    const unexpected = new Error("想定外");
    requireAdminFromCookies.mockResolvedValue(ctx);
    getMe.mockRejectedValue(unexpected);
    await expect(
      page.renderAdminPage({ path: "/admin", current: "results", render: renderBody }),
    ).rejects.toBe(unexpected);
    expect(redirect).not.toHaveBeenCalled();
    expect(renderBody).not.toHaveBeenCalled();
  });
});
