"use client";
// いちばん外の失敗の画面。ほかの error.tsx（管理画面の admin/error.tsx と、受験者の画面の exam/error.tsx）が受けない例外で、html ごと置き換わる:
// サイトのトップ / の受験者登録、レイアウト（いちばん外・受験者側・管理画面）、error.tsx の画面そのものの失敗。出すのは見出しと 1 文だけで、
// エラーの中身は出さない（props の error を受け取らない）。
// CSS のファイルを読み込まない。読み込むと、失敗していないページでも、その CSS を先に取りに行く指定（preload）が全部のページに入るため。見た目は、
// 管理画面の失敗の画面と同じ値（admin.css の .admin-root・.admin-unavailable と見出し）を style で書く。
// メタデータ（題・画面の幅）も、レイアウトのものは残らないので、ここで書く
import type { CSSProperties } from "react";

import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { BRAND } from "@/lib/presentation/brand";

const BODY: CSSProperties = {
  margin: 0,
  minHeight: "100vh",
  background: "#f7f9fc",
  color: "#4c4b4b",
  fontFamily:
    '"Inter", "Noto Sans JP", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", system-ui, sans-serif',
  fontSize: "14px",
  lineHeight: 1.6,
  colorScheme: "light",
};
const MESSAGE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: "16px",
  padding: "64px 16px",
  textAlign: "center",
};

export default function GlobalError() {
  return (
    <html lang="ja">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{BRAND.name}</title>
      </head>
      <body style={BODY}>
        <main>
          <div style={MESSAGE} role="alert">
            <h1 style={{ margin: 0, fontSize: "20px" }}>{ADMIN_TEXTS.unexpectedErrorTitle}</h1>
            <p style={{ margin: 0 }}>{ADMIN_TEXTS.unexpectedErrorBody}</p>
          </div>
        </main>
      </body>
    </html>
  );
}
