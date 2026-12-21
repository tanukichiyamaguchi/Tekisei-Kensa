// 管理画面の URL の組み立て・検証（06 §1.3）と、サイドメニューの項目と形の決め方（11-8 §2.3）。純関数。回答一覧の絞り込みの
// 状態は URL に持たない（11-2 §2.21。result-list-view.ts）。項目名はここに持たず、ADMIN_TEXTS.nav（admin-texts.ts）を使う

/** ログイン後の遷移先。/admin で始まるパスだけを許可する（オープンリダイレクト防止。06 §1.3） */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/admin")) return "/admin";
  // //example.com や /admin\… のようなブラウザが別オリジンと解釈し得る形を拒否する
  if (next.startsWith("//") || next.includes("\\")) return "/admin";
  let url: URL;
  try {
    url = new URL(next, "http://localhost");
  } catch {
    return "/admin";
  }
  if (url.origin !== "http://localhost") return "/admin";
  if (url.pathname !== "/admin" && !url.pathname.startsWith("/admin/")) return "/admin";
  // 認証画面自身には戻さない
  if (/^\/admin\/(login|signup|password-reset)(\/|$)/.test(url.pathname)) return "/admin";
  return url.pathname + url.search;
}

export function loginPath(next?: string): string {
  return next ? `/admin/login?next=${encodeURIComponent(next)}` : "/admin/login";
}

/** サイドメニューの項目のキー（11-8 §2.1.2・§3.14）。結果詳細は "results"（サイドメニューを出さないが、型は同じ） */
export type AdminNavKey = "results" | "classification" | "employment" | "account";

/** サイドメニューの項目（11-8 §2.3.1）。項目名は ADMIN_TEXTS.nav[key] */
export interface AdminNavItem {
  readonly key: AdminNavKey;
  readonly href: string;
  /** アイコン（11-8 §2.2.3。users は UsersIcon、grid は GridIcon、layout は LayoutIcon、user は UserIcon） */
  readonly icon: "users" | "grid" | "layout" | "user";
  /** 置き場所（top は上の並び、bottom は項目の欄の下端。上の並びと離す） */
  readonly placement: "top" | "bottom";
}

const navItem = (
  key: AdminNavKey,
  href: string,
  icon: AdminNavItem["icon"],
  placement: AdminNavItem["placement"],
): AdminNavItem => Object.freeze({ key, href, icon, placement });

/**
 * サイドメニューと重ねて出すメニューの項目（11-8 §2.3.1 の順。全管理者に同じ 4 項目）。参照元のマニュアルとソーシャルスタイルは
 * 出さない（K-38）
 */
export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = Object.freeze([
  navItem("results", "/admin", "users", "top"),
  navItem("classification", "/admin/classification", "grid", "top"),
  navItem("employment", "/admin/employment", "layout", "top"),
  navItem("account", "/admin/account", "user", "bottom"),
]);

/** サイドメニューの形（11-8 §2.3.4・§2.3.5）。展開・折りたたみ・狭い表示（画面の幅 700px 未満） */
export type MenuMode = "expanded" | "collapsed" | "narrow";

/**
 * 形を決める 3 つのメディアクエリ（11-8 別表A の 2・3・5・7・8 の @media と同じ文字。部品の matchMedia と CSS のテストが共用する）。
 * narrow は狭い表示、overridable は折りたたみのボタンで切り替えた形が効く幅、collapsedByDefault は切り替えていないときに折りたたむ幅。
 * 部品は画面の幅の整数（window.innerWidth）でなくこの文字で決める（拡大率で幅が小数のとき、699.98〜700px・1099.98〜1100px の間で
 * CSS とずれないように）
 */
export const MENU_MEDIA = {
  narrow: "(max-width: 699.98px)",
  overridable: "(min-width: 700px)",
  collapsedByDefault: "(min-width: 700px) and (max-width: 1099.98px)",
} as const;

/**
 * MENU_MEDIA の 3 つが当たるかと、折りたたみのボタンで切り替えた形（切り替えていなければ null）から、今の形を決める（11-8 §2.3.4。
 * 別表A と同じ規則）。狭い表示が勝ち、切り替えた形は overridable のときだけ効く（CSS の上書きの規則が (min-width: 700px) の中に
 * あるため）。切り替えていなければ、collapsedByDefault のとき折りたたみ、ほかは展開
 */
export function resolveMenuModeFromMedia(
  media: {
    readonly narrow: boolean;
    readonly overridable: boolean;
    readonly collapsedByDefault: boolean;
  },
  override: "expanded" | "collapsed" | null,
): MenuMode {
  if (media.narrow) return "narrow";
  if (media.overridable && override !== null) return override;
  return media.collapsedByDefault ? "collapsed" : "expanded";
}

/**
 * 画面の幅（整数の CSS ピクセル）と切り替えた形から、今の形を決める（11-8 §3.14）。700 未満は狭い表示、切り替えていればその形、
 * 1100 以上は展開、ほかは折りたたみ。resolveMenuModeFromMedia と同じ規則を整数の幅で表したもの
 */
export function resolveMenuMode(
  viewportWidth: number,
  override: "expanded" | "collapsed" | null,
): MenuMode {
  return resolveMenuModeFromMedia(
    {
      narrow: viewportWidth < 700,
      overridable: viewportWidth >= 700,
      collapsedByDefault: viewportWidth >= 700 && viewportWidth < 1100,
    },
    override,
  );
}
