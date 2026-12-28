// 枠の無い、見出しと 1 文だけの画面。いちばん外の失敗の画面（app/global-error.tsx）と、無いアドレスの画面（app/not-found.tsx）が使う。
// "use client" を付けない純表示部品で、Server・Client の両方から使う。
// CSS のファイルを読み込まない。どちらの画面も、Next.js がほかの全部のページに組み込むので、読み込むと、その CSS を先に取りに行く指定（preload）が
// 全部のページに入る。見た目は、管理画面の失敗の画面と同じ値（admin.css の .admin-root・.admin-unavailable と見出し）を style で書く
import type { CSSProperties } from "react";

/** 画面の地と文字。画面の全体を占める要素（body など）に付け、その中に PlainScreen を置く */
export const PLAIN_SCREEN_STYLE: CSSProperties = {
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
/** 文。画面の幅に入りきらないときは、行の長さをそろえて折り返す（携帯の幅で、終わりの 1〜3 字だけが次の行に落ちないように） */
const TEXT: CSSProperties = { margin: 0, textWrap: "balance" };

export function PlainScreen({ title, text }: { readonly title: string; readonly text: string }) {
  return (
    <main>
      <div style={MESSAGE} role="alert">
        <h1 style={{ margin: 0, fontSize: "20px" }}>{title}</h1>
        <p style={TEXT}>{text}</p>
      </div>
    </main>
  );
}
