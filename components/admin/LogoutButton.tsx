"use client";
// 「ログアウト」（DELETE /auth/session → /admin/login。11-8 §2.9.9）。アカウント画面と、利用停止のポップアップ（§2.7.2）が使う。失敗したとき（通信の
// 失敗と、204 でない応答）は、ログインしたままなので、画面を移さずに通知で知らせ、もう一度押せるようにする（失敗が続く間に Enter を押し続けても、
// 送るのは 1 回だけ）。通知は画面の下の中央に出て、アカウント画面ではページの下の端のこのボタンに重なるので、このボタンをよけて出す
import { useState } from "react";

import { ignoreEnterRepeat } from "@/components/ui/repeated-presses";
import { useToast } from "@/components/ui/Toast";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { AdminApiError, logout } from "@/lib/utils/admin-api";

export function LogoutButton({ className = "btn" }: { readonly className?: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      aria-disabled={busy ? "true" : undefined}
      onKeyDown={ignoreEnterRepeat}
      onClick={async (event) => {
        if (busy) return;
        const button = event.currentTarget; // 待ったあとは、event から読めない
        setBusy(true);
        toast.clear(); // 前の失敗の通知
        try {
          await logout();
        } catch (error) {
          setBusy(false);
          toast.show(error instanceof AdminApiError ? error.message : ADMIN_TEXTS.networkError, {
            kind: "error",
            avoid: button,
          });
          return;
        }
        window.location.assign("/admin/login"); // 画面を移る間も押せない
      }}
    >
      {ADMIN_TEXTS.logout}
    </button>
  );
}
