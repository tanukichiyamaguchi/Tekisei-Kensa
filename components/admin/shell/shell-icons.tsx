// 管理画面の枠のアイコン（11-8 §2.2.3）。サイドメニューの項目、上の帯のメニューのボタン、重ねて出すメニューの閉じるボタン、
// 折りたたみのボタンのアイコン。形は 11-8 §2.2.3 の表のとおりで、どれも飾り（aria-hidden・focusable="false"）。大きさと線の太さは
// 呼ぶ側の CSS が決める（.adm-nav__icon・.adm-sidebar__toggle svg・.adm-mobile-bar__button svg・.adm-mobile-menu__x svg・
// .adm-mobile-menu__close svg。11-8 別表A）ので、width・height・stroke-width の属性は付けない。受け取るのは class だけ。
// フックを使わないので Server でも Client でも描ける。認証の画面のアイコン（MailIcon ほか）は PR-7.13b が足す。
//
// - 線のアイコン（UsersIcon・GridIcon・LayoutIcon・UserIcon・MenuIcon・CloseIcon）は Feather Icons（MIT License）の形を写したもの。
//   Feather Icons: Copyright (c) 2013-2017 Cole Bemis. MIT License（https://github.com/feathericons/feather）
// - 塗りのアイコン（FirstPageIcon・LastPageIcon）は Material Icons（Apache License 2.0）の形を写したもの。
//   Material Icons: Google. Apache License 2.0（https://github.com/google/material-design-icons）
import type { ReactNode } from "react";

/** アイコンの props（大きさ・線の太さ・色は CSS が決める） */
export interface ShellIconProps {
  readonly className?: string;
}

/** 線のアイコン（Feather Icons。viewBox 0 0 24 24・塗りなし・文字の色の線・端と角は丸） */
function LineIcon(props: ShellIconProps & { readonly children: ReactNode }) {
  return (
    <svg
      className={props.className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {props.children}
    </svg>
  );
}

/** 塗りのアイコン（Material Icons。viewBox 0 0 24 24・文字の色の塗り・線なし） */
function FillIcon(props: ShellIconProps & { readonly children: ReactNode }) {
  return (
    <svg
      className={props.className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {props.children}
    </svg>
  );
}

/** 回答一覧（Feather「users」） */
export function UsersIcon(props: ShellIconProps) {
  return (
    <LineIcon {...props}>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </LineIcon>
  );
}

/** 組織内分類（Feather「grid」） */
export function GridIcon(props: ShellIconProps) {
  return (
    <LineIcon {...props}>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
    </LineIcon>
  );
}

/** 在籍・退職（Feather「layout」） */
export function LayoutIcon(props: ShellIconProps) {
  return (
    <LineIcon {...props}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <line x1="3" y1="9" x2="21" y2="9" />
      <line x1="9" y1="21" x2="9" y2="9" />
    </LineIcon>
  );
}

/** アカウント（Feather「user」） */
export function UserIcon(props: ShellIconProps) {
  return (
    <LineIcon {...props}>
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </LineIcon>
  );
}

/** 上の帯のメニューのボタン（Feather「menu」） */
export function MenuIcon(props: ShellIconProps) {
  return (
    <LineIcon {...props}>
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="18" x2="21" y2="18" />
    </LineIcon>
  );
}

/** 重ねて出すメニューの 2 つの閉じるボタン（Feather「x」） */
export function CloseIcon(props: ShellIconProps) {
  return (
    <LineIcon {...props}>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </LineIcon>
  );
}

/** 折りたたみのボタン（展開のとき。Material「first_page」） */
export function FirstPageIcon(props: ShellIconProps) {
  return (
    <FillIcon {...props}>
      <path d="M18.41 16.59L13.82 12l4.59-4.59L17 6l-6 6 6 6zM6 6h2v12H6z" />
    </FillIcon>
  );
}

/** 折りたたみのボタン（折りたたみのとき。Material「last_page」） */
export function LastPageIcon(props: ShellIconProps) {
  return (
    <FillIcon {...props}>
      <path d="M5.59 7.41L10.18 12l-4.59 4.59L7 18l6-6-6-6zM16 6h2v12h-2z" />
    </FillIcon>
  );
}
