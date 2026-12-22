"use client";
// 折りたたみのときのツールチップ（11-8 §2.3.6。参照元定義の re sidebar-tooltip-icon）。項目名の吹き出しを、画面に固定した
// div.adm-tooltip（別表A の 6）として .admin-root の直下に描く（createPortal。サイドメニューの入れ物のはみ出しで切れず、.admin-root の
// 書体の変数が効くように）。位置（left・top）は SidebarNav がアイコンの位置から決める。読み上げない（aria-hidden。項目のリンクに
// 項目名が残る）。マウスは通す（CSS の pointer-events: none）。描く先はマウントのあとに探し、.admin-root が無ければ描かない
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export function SidebarTooltip(props: {
  readonly label: string;
  readonly left: number;
  readonly top: number;
}) {
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => {
    setHost(document.querySelector(".admin-root"));
  }, []);
  if (host === null) return null;
  return createPortal(
    <div className="adm-tooltip" aria-hidden="true" style={{ left: props.left, top: props.top }}>
      {props.label}
    </div>,
    host,
  );
}
