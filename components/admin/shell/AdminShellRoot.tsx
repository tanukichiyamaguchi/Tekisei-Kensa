"use client";
// 管理画面の枠の根（11-8 §2.3.4・別表A の 2）。div.adm-shell に、枠の種類（data-frame）と、折りたたみのボタンで切り替えた形（data-menu。
// 切り替えていなければ "auto"）を付ける。初めの形は CSS のメディアクエリが data-menu="auto" で決め、切り替えたときだけ "expanded"・
// "collapsed" で上書きする（別表A の 5）。切り替えた形は sidebar-state のモジュールの変数を useSyncExternalStore で読むので、画面を
// 移った先の枠も最初の描画から同じ形になる（サーバの描画では "auto"）。AdminShell（Server）が枠の中身（サイドメニュー・上の帯・
// 本文）を children で渡す。枠の中から画面を移る間は、中身の後ろに読み込み中の表示を重ねる（NavigationPendingProvider。§2.6 の 1.2 版）
import type { ReactNode } from "react";

import { NavigationPendingProvider } from "./navigation-pending";
import { useMenuOverride } from "./sidebar-state";
import type { AdminFrame } from "@/components/admin/AdminShell";

export function AdminShellRoot(props: {
  readonly frame: AdminFrame;
  readonly children: ReactNode;
}) {
  const override = useMenuOverride();
  return (
    <div className="adm-shell" data-frame={props.frame} data-menu={override ?? "auto"}>
      <NavigationPendingProvider>{props.children}</NavigationPendingProvider>
    </div>
  );
}
