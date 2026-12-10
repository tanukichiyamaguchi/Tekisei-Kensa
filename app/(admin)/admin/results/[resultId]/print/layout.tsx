// PDF の印刷用ページのレイアウト（11-5 §3.6・§3.10、07 §9.4）。AdminShell（サイドメニュー・ヘッダー）を描かない最小のラッパーで、
// 印刷用の CSS（print.css。同梱の字体・A4 の用紙・管理画面の最小幅の解除・写す範囲とページの枠）だけを読み込む。認可はページ側の
// 印刷トークンで行う。タブの名前（題）は固定の文「診断結果（印刷用）」（個人情報を含まない。11-5 に定めが無いので今のまま）
import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./print.css";

export const metadata: Metadata = {
  title: "診断結果（印刷用）",
  robots: { index: false, follow: false },
};

export default function PrintLayout({ children }: { readonly children: ReactNode }) {
  return <div className="print-root">{children}</div>;
}
