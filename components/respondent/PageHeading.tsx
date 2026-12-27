"use client";
// 各画面の h1（11-1 §2.1.7）。表示されたらフォーカスを移す（tabIndex -1。輪郭は出さない）。ただし、入力の部品にフォーカスがあるときは
// 移さない: サーバで描いた画面では、JS が動き出す前に打ち始められる・選べるので、そこから取ると、打っている途中の字が入らず、画面のキー
// ボードが閉じ、欄が空の値として検査される。前の画面の部品にフォーカスがあったまま画面が替わるときは、その部品はもう無く、フォーカスは
// body に落ちているので、見出しに移る。
// 大きさは画面ごとのクラス（23px の見出し .exam-title、受験画面の「Step n」.exam-step__heading）
import { useEffect, useRef, type ReactNode } from "react";

export interface PageHeadingProps {
  readonly children: ReactNode;
  readonly className?: string | undefined;
}

export function PageHeading({ children, className = "exam-title" }: PageHeadingProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (document.activeElement?.matches("input, select, textarea")) return;
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h1 ref={ref} tabIndex={-1} className={className}>
      {children}
    </h1>
  );
}
