"use client";
// 管理画面のページの予期しない例外（/admin の下のどの画面でも。印刷用ページを含む）。画面は AdminErrorScreen。HTTP の状態は変わらない: 認可など、
// 本文より前の失敗と、印刷用ページの失敗は 500（PDF の作成は、この状態で失敗と分かる）、本文の失敗は、ページの頭を送ったあとなので 200。
// サーバのログは Next.js が残す（この画面を置く前と同じ）
import { AdminErrorScreen } from "@/components/admin/AdminErrorScreen";

export default function AdminError(props: { readonly error: unknown; readonly reset: () => void }) {
  return <AdminErrorScreen error={props.error} reset={props.reset} />;
}
