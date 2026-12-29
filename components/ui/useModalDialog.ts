// dialog 要素のポップアップの開閉のフック（11-8 §2.2.4・§3.15）。11-8 の独自の形のポップアップ（重ねて出すメニュー・利用停止・お知らせ・
// パスワード再設定・管理者を追加するリンクの作り直しの確認）が、見出しや枠を持たない dialog 要素に ref・onCancel・onClick を付けて使う。
// 振る舞いは components/ui/Dialog.tsx（06 §2.4、11-2 §3.12）と同じ:
//   - open が真になったとき: そのときフォーカスのあった要素を覚えて showModal() し、[data-autofocus] か、最初の button（aria-disabled
//     でないもの）・a[href]・input・select・textarea（文書の順で最初のもの）へフォーカスを移す
//   - open が偽になったとき: close() し、覚えた要素へフォーカスを戻す（その要素が文書から外れていれば戻さない）。部品が外れるとき
//     （画面を移って枠が入れ替わるときなど）は、フォーカスを移さない（移った先の画面のフォーカスを奪わない）
//   - Esc: dialog の cancel はいつも止め、閉じるかは呼ぶ側に任せる（closeOnEsc（既定 true）なら onClose）。closeOnEsc が偽なら、
//     開いている間は Escape の keydown を capture で止め、閉じる要求そのものを起こさない（Chrome は cancel を止めても、間に利用者の
//     操作が無い 2 回目の Esc では止められずに閉じるため）
//   - 暗幕（dialog 要素自身）のクリック: closeOnBackdrop（既定 true）なら onClose
//   - 開け閉めする操作を続けて押した分・押し続けた分は、開いた・閉じたあとの画面に届かせない（repeated-presses.ts。暗幕の続けて押した 2 回目から
//     のクリックと、中から暗幕まで引きずって離した分でも閉じない）。開いたまま部品が外れたとき（重ねて出すメニューの項目で、ほかの画面へ移った
//     とき）の、移った先の画面にも
// ポップアップを開くボタンの onClick は openFromButton で包む（閉じたあとの焦点の戻り先を、そのボタンにする）。
// dialog 要素は使う側の位置に描く（createPortal で外へ移さない。.admin-root の指定が効くように。11-8 §2.2.6）。サーバの描画では open
// 属性を付けずに描き、マウントのあとに showModal() で開く（open 付きで描くと showModal() が InvalidStateError になる）。
// Dialog.tsx は既存の画面と HTML のテストがあるので、このフックを使う形には変えず、同じ規則をこのフックにも持たせる
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type RefObject,
  type SyntheticEvent,
} from "react";

import { closeModal, openModal, popupClosed, pressedBackdrop } from "./repeated-presses";

/** 開いたときにフォーカスを移す要素（Dialog.tsx と同じ。文書の順で最初のもの） */
const FIRST_FOCUS =
  "[data-autofocus], button:not([aria-disabled='true']), a[href], input, select, textarea";

/** Esc を押したときの扱い。close は呼ぶ側の onClose で閉じる、ignore は閉じる要求を起こさない（closeOnEsc が偽のとき） */
export function escapeBehavior(closeOnEsc: boolean): "close" | "ignore" {
  return closeOnEsc ? "close" : "ignore";
}

/**
 * ポップアップを開くボタンの onClick。押したボタンに焦点を移してから開く。Safari は、クリックしたボタンに焦点を移さないので、そのままでは、
 * 閉じたときの焦点の戻り先が body になる
 */
export const openFromButton =
  (open: () => void) =>
  (event: MouseEvent<HTMLButtonElement>): void => {
    event.currentTarget.focus();
    open();
  };

export interface ModalDialogOptions {
  /** 開いているか（真で showModal()、偽で close()） */
  readonly open: boolean;
  /** Esc・暗幕のクリックで閉じるとき（呼ぶ側が open を偽にする） */
  readonly onClose?: (() => void) | undefined;
  /** Esc で閉じるか（既定 true） */
  readonly closeOnEsc?: boolean | undefined;
  /** 暗幕（dialog 要素自身）のクリックで閉じるか（既定 true） */
  readonly closeOnBackdrop?: boolean | undefined;
}

/** dialog 要素に付けるもの */
export interface ModalDialogBindings {
  readonly ref: RefObject<HTMLDialogElement | null>;
  readonly onCancel: (event: SyntheticEvent<HTMLDialogElement>) => void;
  readonly onClick: (event: MouseEvent<HTMLDialogElement>) => void;
}

export function useModalDialog({
  open,
  onClose,
  closeOnEsc = true,
  closeOnBackdrop = true,
}: ModalDialogOptions): ModalDialogBindings {
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<Element | null>(null);
  const escCloses = escapeBehavior(closeOnEsc) === "close";

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocus.current = document.activeElement;
      openModal(dialog);
      dialog.querySelector<HTMLElement>(FIRST_FOCUS)?.focus();
    } else if (!open && dialog.open) {
      closeModal(dialog);
      const target = returnFocus.current;
      returnFocus.current = null;
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    }
  }, [open]);

  // 開いたまま部品が外れると、上の effect は閉じない。移った先の画面が見えるのと同時に効くように、useLayoutEffect の片付けで知らせる
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => {
      if (dialog?.open) popupClosed();
    };
  }, []);

  useEffect(() => {
    if (!open || escCloses) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open, escCloses]);

  const onCancel = (event: SyntheticEvent<HTMLDialogElement>): void => {
    event.preventDefault();
    if (escCloses) onClose?.();
  };
  const onClick = (event: MouseEvent<HTMLDialogElement>): void => {
    if (closeOnBackdrop && pressedBackdrop(event)) onClose?.();
  };
  return { ref, onCancel, onClick };
}
