"use client";
// サイドメニューの項目の並び（11-8 §2.3.1・§2.3.2・§2.3.6・§2.3.7）。サイドメニュー（Sidebar）と重ねて出すメニュー（MobileMenuBar）が
// 共用する。nav.adm-sidebar__menu（読み上げの名前「メインメニュー」）の中に、上の並び（li.adm-nav__row）と、項目の欄の下端に離して
// 置く項目（2 つ目の ul）を ADMIN_NAV_ITEMS の順に置く。項目は next/link のリンク（AdminNavLink。移る間は読み込み中の表示を出す。
// 今の画面の項目で同じ URL を開き直すときも同じ。§2.3.7）で、今の画面の項目に aria-current="page" を付ける。
// 中身はアイコン（読み上げない）と項目名（ADMIN_TEXTS.nav。リンクの文字は項目名だけ）。折りたたみのとき項目名は CSS が見えない文字に
// する（読み上げには残る。別表A の 5）。
// ツールチップ（tooltip が真のとき。サイドメニュー）: 折りたたみの形の間だけ、項目にマウスを載せるかフォーカスが来たら、アイコンの
// 左上から左 + 36px・上 − 23px に項目名の吹き出し（SidebarTooltip）を出し、外れたら消す（§2.3.6）。画面を移る間（読み込み中の表示が
// 画面全体を覆う間。§2.6）は出さない（吹き出しは読み込み中の表示より上に重なるので、キーボードで押した項目に焦点が残ると、読み込み中の
// 表示の上に出たままになるため。§2.3.6 の 1.2 版）。
// onNavigateItem（重ねて出すメニュー）: 項目でクライアントの遷移をするとき（next/link の onNavigate。Ctrl・⌘ を押したクリックでは
// 呼ばれない）、どの項目でも、onNavigate の event・項目の URL・今の画面の項目かを渡して呼ぶ。呼ばれた側は event.preventDefault() で
// リンクの遷移を止め、メニューを閉じても外れない自分の部品から移る（リンクのまま移ると、メニューを閉じたときにリンクの部品ごと外れて、
// 移る間の読み込み中の表示が消えるため。§2.3.5・§2.6 の 1.2 版）。サイドメニューでは渡さない（リンクのまま移る）
import type { LinkProps } from "next/link";
import { useState, type ComponentType, type FocusEvent, type MouseEvent } from "react";

import { AdminNavLink, useNavigationPending } from "./navigation-pending";
import { GridIcon, LayoutIcon, UserIcon, UsersIcon, type ShellIconProps } from "./shell-icons";
import { useMenuMode } from "./sidebar-state";
import { SidebarTooltip } from "./SidebarTooltip";
import { ADMIN_FRAME_TEXTS } from "@/lib/presentation/admin-frame-texts";
import {
  ADMIN_NAV_ITEMS,
  type AdminNavItem,
  type AdminNavKey,
} from "@/lib/presentation/admin-navigation";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";

/** 項目のアイコン（§2.3.1。ADMIN_NAV_ITEMS の icon から） */
const NAV_ICONS: Readonly<Record<AdminNavItem["icon"], ComponentType<ShellIconProps>>> = {
  users: UsersIcon,
  grid: GridIcon,
  layout: LayoutIcon,
  user: UserIcon,
};

/**
 * ツールチップの位置（アイコンの左上から）。参照元の吹き出しのまとまりの位置（左 20px・上 −35px）と、中の文字の箱の外側の余白
 * （左 16px・上 12px）の和（§2.3.6）
 */
const TOOLTIP_OFFSET = { left: 36, top: -23 } as const;

/** next/link の onNavigate が渡す event（preventDefault でリンクの遷移を止められる） */
type NavigateEvent = Parameters<NonNullable<LinkProps["onNavigate"]>>[0];

interface TooltipAt {
  readonly key: AdminNavKey;
  readonly left: number;
  readonly top: number;
}

export function SidebarNav(props: {
  /** 今の画面の項目 */
  readonly current: AdminNavKey;
  /** 折りたたみのときツールチップを出すか（サイドメニューは真、重ねて出すメニューは偽） */
  readonly tooltip: boolean;
  /**
   * 項目でクライアントの遷移をするとき（next/link の onNavigate の event と、項目の URL と、今の画面の項目か）。渡すと、どの項目でも
   * 呼ぶ（重ねて出すメニュー）
   */
  readonly onNavigateItem?: (event: NavigateEvent, href: string, current: boolean) => void;
}) {
  const mode = useMenuMode();
  const navigating = useNavigationPending();
  const [tip, setTip] = useState<TooltipAt | null>(null);
  const tooltipOn = props.tooltip && mode === "collapsed" && !navigating;

  const showTip =
    (key: AdminNavKey) =>
    (event: MouseEvent<HTMLAnchorElement> | FocusEvent<HTMLAnchorElement>): void => {
      if (!tooltipOn) return;
      const icon = event.currentTarget.querySelector(".adm-nav__icon");
      if (icon === null) return;
      const box = icon.getBoundingClientRect();
      setTip({ key, left: box.left + TOOLTIP_OFFSET.left, top: box.top + TOOLTIP_OFFSET.top });
    };
  const hideTip = (): void => setTip(null);

  const item = (navItem: AdminNavItem) => {
    const Icon = NAV_ICONS[navItem.icon];
    const isCurrent = navItem.key === props.current;
    const onNavigateItem = props.onNavigateItem;
    const onNavigate = onNavigateItem
      ? (event: NavigateEvent) => onNavigateItem(event, navItem.href, isCurrent)
      : undefined;
    return (
      <AdminNavLink
        href={navItem.href}
        className="adm-nav__item"
        aria-current={isCurrent ? "page" : undefined}
        {...(onNavigate ? { onNavigate } : {})}
        onMouseEnter={showTip(navItem.key)}
        onMouseLeave={hideTip}
        onFocus={showTip(navItem.key)}
        onBlur={hideTip}
      >
        <Icon className="adm-nav__icon" />
        <span className="adm-nav__label">{ADMIN_TEXTS.nav[navItem.key]}</span>
      </AdminNavLink>
    );
  };

  return (
    <nav className="adm-sidebar__menu" aria-label={ADMIN_FRAME_TEXTS.menuLabel}>
      <ul className="adm-nav__list">
        {ADMIN_NAV_ITEMS.filter((navItem) => navItem.placement === "top").map((navItem) => (
          <li key={navItem.key} className="adm-nav__row">
            {item(navItem)}
          </li>
        ))}
      </ul>
      <ul className="adm-nav__list">
        {ADMIN_NAV_ITEMS.filter((navItem) => navItem.placement === "bottom").map((navItem) => (
          <li key={navItem.key}>{item(navItem)}</li>
        ))}
      </ul>
      {tooltipOn && tip !== null ? (
        <SidebarTooltip label={ADMIN_TEXTS.nav[tip.key]} left={tip.left} top={tip.top} />
      ) : null}
    </nav>
  );
}
