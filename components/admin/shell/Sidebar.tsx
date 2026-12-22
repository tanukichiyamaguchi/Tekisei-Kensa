"use client";
// サイドメニュー（11-8 §2.3。参照元定義の FG - Side Nav とサイドメニューの部品）。標準の枠（frame: "default"）で、画面の左に固定する
// div.adm-sidebar（id は折りたたみのボタンの aria-controls の先）の中に、ロゴの欄（文字のロゴの展開と折りたたみの 2 つ。CSS が形に
// 合う方を見せる）、項目の並び（SidebarNav。折りたたみのときツールチップを出す）、下部の欄の折りたたみのボタンを置く。幅・形・
// 狭い表示で隠すことは CSS（別表A の 2〜5）。
// 折りたたみのボタン（§2.3.4）: 押すと今の形の反対（折りたたみなら展開、ほかは折りたたみ）を sidebar-state に書き、枠の根の data-menu
// が変わる（同じタブの中で画面を移っても保つ）。アイコンは first_page と last_page の両方を置き、CSS が形に合う方を見せる。読み上げの
// 名前は展開のとき「メニューをたたむ」、折りたたみのとき「メニューを広げる」で、aria-expanded は折りたたみでないとき true。名前と
// aria-expanded は useMenuMode（CSS と同じメディアクエリと切り替えた形）で決める（サーバの描画では「メニューをたたむ」・true）。
// 幅の切り替えの動き（transition）と体験版の案内は付けない（参照元に無い）
import { useId } from "react";

import { BrandLogo } from "./BrandLogo";
import { FirstPageIcon, LastPageIcon } from "./shell-icons";
import { setMenuOverride, useMenuMode } from "./sidebar-state";
import { SidebarNav } from "./SidebarNav";
import { ADMIN_FRAME_TEXTS } from "@/lib/presentation/admin-frame-texts";
import type { AdminNavKey } from "@/lib/presentation/admin-navigation";

export function Sidebar(props: { readonly current: AdminNavKey }) {
  const id = useId();
  const collapsed = useMenuMode() === "collapsed";
  return (
    <div className="adm-sidebar" id={id}>
      <div className="adm-sidebar__logo">
        <BrandLogo variant="full" />
        <BrandLogo variant="compact" />
      </div>
      <SidebarNav current={props.current} tooltip />
      <div className="adm-sidebar__bottom">
        <button
          type="button"
          className="adm-sidebar__toggle"
          aria-label={collapsed ? ADMIN_FRAME_TEXTS.expandMenu : ADMIN_FRAME_TEXTS.collapseMenu}
          aria-expanded={!collapsed}
          aria-controls={id}
          onClick={() => setMenuOverride(collapsed ? "expanded" : "collapsed")}
        >
          <FirstPageIcon className="adm-toggle__first" />
          <LastPageIcon className="adm-toggle__last" />
        </button>
      </div>
    </div>
  );
}
