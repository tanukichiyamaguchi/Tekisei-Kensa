"use client";
// 管理者を追加するリンクの作り直しの確認（11-8 §2.9.4。K-30。アプリの追加）。アカウント画面の「リンクを作り直す」（責任者の権限だけ）から
// 開く。見た目は標準のポップアップ（.adm-popup-std。別表A の 11）と別表C の 4。呼ぶ側（AccountPage）が .acc-root の外・.admin-root の中に
// 置く（.acc-root の中では、別表C の 1 の .acc-root * が箱の余白を消す）。
// 開閉・元の要素（「リンクを作り直す」）へ戻す・Esc は useModalDialog。焦点は、開いたら「キャンセル」。「キャンセル」と Esc で閉じ、暗幕の
// クリックでは閉じない。送信中（busy）は、2 つのボタンを押せず（aria-disabled）、Esc でも閉じない。作り直しの要求と通知は呼ぶ側
import { useId } from "react";

import { useModalDialog } from "@/components/ui/useModalDialog";
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";

export function RotateInviteDialog({
  open,
  busy,
  onCancel,
  onConfirm,
}: {
  readonly open: boolean;
  /** 作り直しの要求の応答を待っている */
  readonly busy: boolean;
  /** 「キャンセル」と Esc（呼ぶ側が open を偽にする） */
  readonly onCancel: () => void;
  /** 「作り直す」 */
  readonly onConfirm: () => void;
}) {
  const titleId = useId();
  const bodyId = useId();
  const dialog = useModalDialog({
    open,
    onClose: onCancel,
    closeOnEsc: !busy,
    closeOnBackdrop: false,
  });
  const disabled = busy ? "true" : undefined;
  return (
    <dialog
      ref={dialog.ref}
      className="adm-popup-std acc-confirm"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={dialog.onCancel}
      onClick={dialog.onClick}
    >
      <h2 id={titleId}>{ACCOUNT_TEXTS.rotateTitle}</h2>
      <p id={bodyId}>{ACCOUNT_TEXTS.rotateBody}</p>
      <div className="acc-confirm__actions">
        <button
          type="button"
          className="acc-confirm__cancel"
          data-autofocus
          aria-disabled={disabled}
          onClick={() => {
            if (!busy) onCancel();
          }}
        >
          {ACCOUNT_TEXTS.rotateCancel}
        </button>
        <button
          type="button"
          className="acc-confirm__ok"
          aria-disabled={disabled}
          onClick={() => {
            if (!busy) onConfirm();
          }}
        >
          {ACCOUNT_TEXTS.rotateConfirm}
        </button>
      </div>
    </dialog>
  );
}
