"use client";
// 狭い表示（画面の幅 700px 未満）の上の帯と、重ねて出すメニュー（11-8 §2.3.5。K-22・K-20 (3)）。標準の枠で、サイドメニュー
// （.adm-sidebar）の外に置く（折りたたみの CSS はサイドメニューの中だけに当たる）。見た目と、狭い表示のときだけ帯が見えることは
// CSS（別表A の 8・9）。
//   - 上の帯 div.adm-mobile-bar: メニューのボタン（「メニューを開く」。aria-expanded と、aria-controls は dialog の id）と文字のロゴ
//     （展開の形）
//   - 重ねて出すメニュー dialog.adm-mobile-menu（読み上げの名前「メニュー」）: いつも描き（aria-controls の先）、中身（左の板と右の
//     外側の部分）は開いている間だけ描く（閉じていると、名前「メインメニュー」の nav はサイドメニューの 1 つだけ）。板はロゴの欄
//     （文字のロゴと閉じるボタン）と項目の並び（SidebarNav。ツールチップなし）で、下部の欄は無い。開閉・最初のフォーカス（板の閉じる
//     ボタン）・元の要素へ戻す・Esc は useModalDialog（暗幕は外側の部分が受けるので、dialog 要素自身のクリックでは閉じない）
// 閉じ方: 2 つの閉じるボタン・外側の部分のクリック・Esc は close()（フォーカスはメニューのボタンへ戻る）。今の画面の項目は、同じ URL へ
// 移るときに close()（同じ URL では枠が作り直されないため）。このとき、閉じると項目のリンクごと外れ、リンクの遷移の間を知らせる部品も
// 外れて読み込み中の表示が出ないので、リンクの遷移を止め（onNavigate の preventDefault）、外れないこの部品から useAdminNavigate で
// 同じ URL へ移る（移る間は枠の根が読み込み中の表示を重ねる。§2.6・§2.3.7 の 1.2 版）。ほかの項目では閉じず、移った先の画面の枠に
// 入れ替わるときに、この部品が外れて閉じる（「行き先へ移ってから閉じる」。フォーカスは移った先の画面の既定に任せ、メニューのボタンへは
// 戻さない）。メニューを開いたまま移る間は、メニュー（最上層の dialog）の中にも読み込み中の表示を重ねる（枠の根が重ねる表示は dialog の
// 下になるため。§2.6 の 1.2 版）。
// 開いている間は html の overflow を hidden にしてページを縦に動かさず、閉じたときと部品が外れたとき（移った先の画面のスクロールより
// 前の useLayoutEffect の片付け）に元の値へ戻す。開いている間に狭い表示でなくなったら（帯が消える幅になったら）閉じる
import { useCallback, useEffect, useId, useLayoutEffect, useState, type MouseEvent } from "react";

import { AdminPageLoader } from "./AdminPageLoader";
import { BrandLogo } from "./BrandLogo";
import { useAdminNavigate, useNavigationPending } from "./navigation-pending";
import { CloseIcon, MenuIcon } from "./shell-icons";
import { SidebarNav } from "./SidebarNav";
import { useModalDialog } from "@/components/ui/useModalDialog";
import { ADMIN_FRAME_TEXTS } from "@/lib/presentation/admin-frame-texts";
import { MENU_MEDIA, type AdminNavKey } from "@/lib/presentation/admin-navigation";

export function MobileMenuBar(props: { readonly current: AdminNavKey }) {
  const [open, setOpen] = useState(false);
  const navigating = useNavigationPending();
  const menuId = useId();
  const close = useCallback(() => setOpen(false), []);
  const navigate = useAdminNavigate();
  // 今の画面の項目（同じ URL）: リンクの遷移を止め、メニューを閉じてから、この部品から同じ URL へ移る（上の「閉じ方」）
  const reopen = useCallback(
    (event: { readonly preventDefault: () => void }, href: string) => {
      event.preventDefault();
      close();
      navigate(href);
    },
    [close, navigate],
  );
  const dialog = useModalDialog({
    open,
    onClose: close,
    closeOnEsc: true,
    closeOnBackdrop: false,
  });

  useLayoutEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // 狭い表示（帯が見える幅。CSS と同じメディアクエリ）でなくなったら閉じる
    const query = window.matchMedia(MENU_MEDIA.narrow);
    if (!query.matches) {
      close();
      return;
    }
    const onChange = () => {
      if (!query.matches) close();
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [open, close]);

  const clickExit = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget) close();
  };

  return (
    <>
      <div className="adm-mobile-bar">
        <button
          type="button"
          className="adm-mobile-bar__button"
          aria-label={ADMIN_FRAME_TEXTS.openMenu}
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen(true)}
        >
          <MenuIcon />
        </button>
        <BrandLogo variant="full" />
      </div>
      <dialog
        ref={dialog.ref}
        id={menuId}
        className="adm-mobile-menu"
        aria-label={ADMIN_FRAME_TEXTS.menuDialog}
        onCancel={dialog.onCancel}
        onClick={dialog.onClick}
      >
        {open ? (
          <>
            <div className="adm-mobile-menu__panel">
              <div className="adm-sidebar__logo">
                <BrandLogo variant="full" />
                <button
                  type="button"
                  className="adm-mobile-menu__x"
                  aria-label={ADMIN_FRAME_TEXTS.closeMenu}
                  data-autofocus
                  onClick={close}
                >
                  <CloseIcon />
                </button>
              </div>
              <SidebarNav current={props.current} tooltip={false} onNavigateCurrent={reopen} />
            </div>
            <div className="adm-mobile-menu__exit" onClick={clickExit}>
              <button
                type="button"
                className="adm-mobile-menu__close"
                aria-label={ADMIN_FRAME_TEXTS.closeMenu}
                onClick={close}
              >
                <CloseIcon />
              </button>
            </div>
            {navigating ? <AdminPageLoader /> : null}
          </>
        ) : null}
      </dialog>
    </>
  );
}
