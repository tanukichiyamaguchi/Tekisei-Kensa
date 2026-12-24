// お知らせだけが使うアイコン 2 つ（11-8 §2.8.6。K-05）。お知らせ D の項目 1 の的（TargetIcon）と項目 4 の握手（HandshakeIcon）で、参照元の
// 絵文字の代わりに描く自作の SVG。人・吹き出し・芽と、使い方の文の星は、11-6 のアイコン（components/admin/result/ai/ai-icons.tsx の
// UserIcon・ChatIcon・SproutIcon・SparkIcon）を使う。描き方は 11-6 の線のアイコンと同じ（viewBox 0 0 24 24・幅と高さ 1em・塗りなし・文字の色の
// 線・線の太さ 2・端と角は丸・読み上げない）。大きさと色は置き場所の CSS（別表B の .ann-ic の文字の大きさ 19px と、お知らせごとの主の色）が
// 決めるので、クラスは付けない。フックを使わないので Server でも Client でも描ける
import type { ReactNode } from "react";

/** 線のアイコン（ai-icons.tsx の線のアイコンと同じ属性。線の太さは 2 だけ） */
function LineIcon(props: { readonly children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {props.children}
    </svg>
  );
}

/** 的（同心の円 3 つ。絵文字の的の代わり）。お知らせ D の項目 1 */
export function TargetIcon() {
  return (
    <LineIcon>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </LineIcon>
  );
}

/** 握手（絵文字の握手の代わり）。お知らせ D の項目 4 */
export function HandshakeIcon() {
  return (
    <LineIcon>
      <path d="M3 11 L7 7 L11 9 L14 7 L21 11" />
      <path d="M7 13 L10 16 C10.8 16.8 12 16.8 12.8 16 L17 12" />
      <path d="M3 11 V15 L6 15" />
      <path d="M21 11 V15 L18 15" />
    </LineIcon>
  );
}
