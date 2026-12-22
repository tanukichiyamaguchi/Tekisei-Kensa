// 管理画面のレイアウト（06 §1.3 D06-27）。認証チェックも AdminShell も持たず、スタイルと書体（Inter・Montserrat。実行時に外部へ
// 取りに行かない。11-8 §2.2.2）の読み込みとルート要素だけを担う。認証不要パス（M-01〜M-03）と 07 の印刷用ページもこの内側に置かれるため
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/inter/900.css";
import "@fontsource/montserrat/400.css";
import "@fontsource/montserrat/500.css";
import "@fontsource/montserrat/700.css";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import "../admin.css";

export const metadata: Metadata = {
  title: "適性検査",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { readonly children: ReactNode }) {
  return <div className="admin-root">{children}</div>;
}
