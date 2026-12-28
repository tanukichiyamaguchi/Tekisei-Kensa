// 無いアドレスを開いたとき（どのページにも当たらない URL。HTTP 404）の画面。無いと、Next.js の英語の画面になる。受験者の側でも管理画面でも
// 出て、戻る先が違うので、ボタンやリンクは付けない。ある URL の中で見つからないとき（notFound()）は、近くの not-found.tsx（結果詳細と
// 印刷用ページ・受験の画面）が出る。題・タブの絵・検索避けは、いちばん外のレイアウト（app/layout.tsx）のもの。
// 見た目は、いちばん外の失敗の画面と同じ（PlainScreen）。この画面は、描いた形で、ほかの全部のページの応答に入る（Next.js が、notFound() に備えて
// 入れる）ので、CSS のファイルや画面の部品（"use client"）を足さない
import { PLAIN_SCREEN_STYLE, PlainScreen } from "@/components/ui/PlainScreen";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";

export default function NotFound() {
  return (
    <div style={PLAIN_SCREEN_STYLE}>
      {/* body（レイアウトのもの）に、ブラウザがはじめから付ける余白を消す */}
      <style>{"body{margin:0}"}</style>
      <PlainScreen title={ADMIN_TEXTS.pageNotFoundTitle} text={ADMIN_TEXTS.pageNotFoundBody} />
    </div>
  );
}
