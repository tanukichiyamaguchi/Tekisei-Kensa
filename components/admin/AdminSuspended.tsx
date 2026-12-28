"use client";
// 利用停止の表示（11-8 §2.7.2。参照元定義の Popup - 利用停止）。renderAdminPage が 403 ADMIN_SUSPENDED（本人の停止・削除、組織の有効な
// 責任者の全員の停止、組織の論理削除。§2.7.1）・ADMIN_NOT_REGISTERED（未登録の管理者。同じ表示: K-20 (1)）を受けたとき、枠（サイド
// メニュー・上の帯・本文の入れ物・読み込み中の表示）の代わりに描く（参照元: 裏に管理画面の中身／アプリ: 中身を読み込まず、ページの地と
// 利用停止のポップアップだけ（K-20 (2)））。
// 地の div.adm-suspended-page の中に、標準のポップアップの形の dialog（role="alertdialog"。見出しを aria-labelledby、本文を
// aria-describedby で結ぶ）を置き、見出し「利用停止中」・本文 2 行（CSS の white-space: pre-line で改行）・「ログアウト」を並べる
// （見た目は別表A の 11。「ログアウト」はアカウント画面の「ログアウト」（§2.9.9）と同じ .acc-logout。焦点は管理画面に共通の
// 焦点の枠）。見出しは p にする（h1・h2 にすると .admin-root h1・h2 の指定が勝ち、21px・余白 0 にならない。名前は
// aria-labelledby で付く）。
// 開閉は useModalDialog: サーバの描画では閉じた形（open 属性なし）で描き、マウントのあとに showModal() で開いて、ダイアログの中の
// 最初のボタン「ログアウト」へフォーカスを移す。閉じる手段は無く、Esc でも暗幕のクリックでも閉じない（SUSPENDED_DIALOG_OPTIONS）。
// 「ログアウト」は今の LogoutButton（ログアウトして /admin/login へ。参照元: ボタンなし／アプリ: 「ログアウト」（K-20 (3)））。枠が無いので、
// 通信の失敗の通知を出す ToastProvider を、認証の画面（AuthLayout）と同じようにここに置く（通知は、開いているポップアップの中に描かれる）
import { useId } from "react";

import { LogoutButton } from "./LogoutButton";
import { ToastProvider } from "@/components/ui/Toast";
import { useModalDialog } from "@/components/ui/useModalDialog";
import { ADMIN_FRAME_TEXTS } from "@/lib/presentation/admin-frame-texts";

/** 利用停止のポップアップの閉じ方（§2.7.2。Esc でも暗幕のクリックでも閉じない） */
export const SUSPENDED_DIALOG_OPTIONS = { closeOnEsc: false, closeOnBackdrop: false } as const;

export function AdminSuspended() {
  const titleId = useId();
  const bodyId = useId();
  const dialog = useModalDialog({ open: true, ...SUSPENDED_DIALOG_OPTIONS });
  return (
    <ToastProvider>
      <div className="adm-suspended-page">
        <dialog
          ref={dialog.ref}
          className="adm-popup-std adm-suspended"
          role="alertdialog"
          aria-labelledby={titleId}
          aria-describedby={bodyId}
          onCancel={dialog.onCancel}
          onClick={dialog.onClick}
        >
          <p id={titleId} className="adm-suspended__title">
            {ADMIN_FRAME_TEXTS.suspendedTitle}
          </p>
          <p id={bodyId} className="adm-suspended__body">
            {ADMIN_FRAME_TEXTS.suspendedBody}
          </p>
          <div className="adm-suspended__actions">
            <LogoutButton className="acc-logout" />
          </div>
        </dialog>
      </div>
    </ToastProvider>
  );
}
