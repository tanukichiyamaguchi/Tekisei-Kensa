// 管理画面の枠（11-8 §2.1.2・§2.3〜§2.5、11-4 §3.6）。renderAdminPage が認可のあとに使う（Server）ほか、失敗の画面（AdminErrorScreen。
// Client）も、ほかの画面へ移れるように使う。管理者の情報（MeDto）は受け取らない（共通ヘッダーは無く、組織名・管理者名を枠に出す場所は無い。
// §2.5）。枠の根は AdminShellRoot（Client。枠の種類の data-frame と、折りたたみのボタンで切り替えた形の data-menu）。
//   - frame "default"（標準）: 根の中に、サイドメニュー（Sidebar）、狭い表示の上の帯と重ねて出すメニュー（MobileMenuBar）、
//     ToastProvider の中の本文の入れ物 main.adm-content（data-padding は padding。省くと "default"。余白は別表A の 7・§2.4）を置く。
//     項目は lib/presentation/admin-navigation.ts の ADMIN_NAV_ITEMS（4 項目）で、今の画面の項目（current）に aria-current を付ける
//   - frame "detail"（結果詳細。11-4 §2.1）: サイドメニューと上の帯を描かず、ToastProvider と本文の入れ物（data-padding は "default"。
//     別表A の 7 が左の余白と内側の余白を外す。結果詳細の枠 #rd は 11-4 の部品が描き、画面に固定する）だけを置く。通知の領域は
//     ToastProvider が本文の入れ物の外（後ろ）に描く
// 読み込み中の表示（Suspense の代わりの表示）と本文は、renderAdminPage が children として渡し、本文の入れ物の中に置かれる（§2.1.2 の木）。
// サイドメニューの下部のサイト名・共通ヘッダー（組織名・管理者名・ログアウト）は無くなった（ログアウトはアカウント画面と利用停止の表示）
import type { ReactNode } from "react";

import { AdminShellRoot } from "./shell/AdminShellRoot";
import { MobileMenuBar } from "./shell/MobileMenuBar";
import { Sidebar } from "./shell/Sidebar";
import { ToastProvider } from "@/components/ui/Toast";
import type { AdminNavKey } from "@/lib/presentation/admin-navigation";

export type { AdminNavKey } from "@/lib/presentation/admin-navigation";

/** 枠の種類（11-8 §2.1.2）。"detail" は結果詳細の全画面の枠（11-4 §2.1） */
export type AdminFrame = "default" | "detail";

/**
 * 本文の入れ物の余白の指定（11-8 §2.1.2・§2.4）。"account" はアカウント画面（画面の幅 700px 未満の余白が違う）、"classification" は
 * 組織内分類と在籍・退職（画面の幅 992px 以上の余白が 30px）
 */
export type AdminPadding = "default" | "account" | "classification";

export function AdminShell(props: {
  /** サイドメニューで選ばれている項目（結果詳細は "results"。"detail" の枠では使わない） */
  readonly current: AdminNavKey;
  /** 枠の種類（省くと "default"） */
  readonly frame?: AdminFrame;
  /** 本文の入れ物の余白（省くと "default"。"detail" の枠では使わない） */
  readonly padding?: AdminPadding;
  readonly children: ReactNode;
}) {
  if (props.frame === "detail") {
    return (
      <AdminShellRoot frame="detail">
        <ToastProvider>
          <main className="adm-content" data-padding="default">
            {props.children}
          </main>
        </ToastProvider>
      </AdminShellRoot>
    );
  }
  return (
    <AdminShellRoot frame="default">
      <Sidebar current={props.current} />
      <MobileMenuBar current={props.current} />
      <ToastProvider>
        <main className="adm-content" data-padding={props.padding ?? "default"}>
          {props.children}
        </main>
      </ToastProvider>
    </AdminShellRoot>
  );
}
