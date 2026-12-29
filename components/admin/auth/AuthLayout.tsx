// 認証の画面（M-01 ログイン・M-02 管理者追加の登録・M-03 新しいパスワードの設定）の共通の形（11-8 §2.10。見た目は別表D の 1）。
// main.auth-layout の中に、文字のロゴの行と、入力のまとまり（children）を縦に並べる。サイドメニューも読み込み中の表示も出さない。
// ロゴはリンクにしない（参照元: 押すと受験者登録のページへ移る／アプリ: 移らない。受験者登録は回答リンクの q が無いと使えない画面の
// ため。K-20 (3)）。エラーと完了の通知は、ここに置く ToastProvider が出す
import type { ReactNode } from "react";

import { BrandLogo } from "@/components/admin/shell/BrandLogo";
import { ToastProvider } from "@/components/ui/Toast";

export function AuthLayout({ children }: { readonly children: ReactNode }) {
  return (
    <ToastProvider>
      <main className="auth-layout">
        <div className="auth-layout__inner">
          <div className="auth-layout__logo">
            <BrandLogo variant="full" />
          </div>
          <div className="auth-layout__box">{children}</div>
        </div>
      </main>
    </ToastProvider>
  );
}
