"use client";
// いちばん外の失敗の画面。ほかの error.tsx（管理画面の admin/error.tsx と、受験者の画面の exam/error.tsx）が受けない例外で、html ごと置き換わる:
// サイトのトップ / の受験者登録、レイアウト（いちばん外・受験者側・管理画面）、error.tsx の画面そのものの失敗。出すのは見出しと 1 文だけで、
// エラーの中身は出さない（props の error を受け取らない）。見た目は PlainScreen（CSS のファイルを読み込まない）。
// メタデータ（題・画面の幅）も、レイアウトのものは残らないので、ここで書く
import { PLAIN_SCREEN_STYLE, PlainScreen } from "@/components/ui/PlainScreen";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { BRAND } from "@/lib/presentation/brand";

export default function GlobalError() {
  return (
    <html lang="ja">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{BRAND.name}</title>
      </head>
      <body style={PLAIN_SCREEN_STYLE}>
        <PlainScreen
          title={ADMIN_TEXTS.unexpectedErrorTitle}
          text={ADMIN_TEXTS.unexpectedErrorBody}
        />
      </body>
    </html>
  );
}
