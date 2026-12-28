"use client";
// 「ログアウト」（DELETE /auth/session → /admin/login。11-8 §2.9.9）。アカウント画面と、利用停止のポップアップ（§2.7.2）が使う。通信の失敗では、
// ログインしたままなので、画面を移さずに通知（T-33）で知らせ、もう一度押せるようにする
import { useState } from "react";

import { useToast } from "@/components/ui/Toast";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { logout } from "@/lib/utils/admin-api";

export function LogoutButton({ className = "btn" }: { readonly className?: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      aria-disabled={busy ? "true" : undefined}
      onClick={async () => {
        if (busy) return;
        setBusy(true);
        toast.clear(); // 前の失敗の通知
        if (await logout()) {
          window.location.assign("/admin/login"); // 画面を移る間も押せない
          return;
        }
        setBusy(false);
        toast.show(ADMIN_TEXTS.networkError, "error");
      }}
    >
      {ADMIN_TEXTS.logout}
    </button>
  );
}
