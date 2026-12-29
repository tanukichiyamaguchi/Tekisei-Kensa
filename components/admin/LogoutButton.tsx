"use client";
// 「ログアウト」（DELETE /auth/session → /admin/login。11-8 §2.9.9）。アカウント画面と、利用停止のポップアップ（§2.7.2）が使う
import { useState } from "react";

import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { logout } from "@/lib/utils/admin-api";

export function LogoutButton({ className = "btn" }: { readonly className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      aria-disabled={busy ? "true" : undefined}
      onClick={async () => {
        if (busy) return;
        setBusy(true);
        await logout();
        window.location.assign("/admin/login");
      }}
    >
      {ADMIN_TEXTS.logout}
    </button>
  );
}
