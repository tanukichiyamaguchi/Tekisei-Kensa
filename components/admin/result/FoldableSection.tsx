"use client";
// 折りたためるセクション（11-4 §2.16・§2.2）。section#{id}.sec（たたんでいれば .sec.fold）に、見出しの行 .sec-h（h2・説明・たたむボタン）と
// 中身を置く。見出しの行のどこを押しても 1 回だけ開閉する（ボタンには処理を付けず、押すと見出しの行の処理で切り替わる。Enter・Space も
// ボタンの click として届く）。ボタンは type="button"・aria-label「この項目を開閉」・aria-expanded で、中身は「たたむ」「ひらく」と
// 矢印（見せ分けとたたんだときの隠し方・回し方は CSS。別表D の 5）。印刷の形は onToggle を渡さず、同じ位置と見た目で描くだけ（§2.18）。
// 矢印は、画面の形は文字の「▴」（§2.16）。印刷の形は、同じ大きさの上向きの三角の SVG（FoldMark）にする（依頼主の確認で決めた:
// PDF だけ図形にする。2026-12-09）。PDF の書体（同梱の Noto Sans JP と、本番の Chromium に付く書体）に「▴」の字形が無く、欠けた字形で
// 写るため。SVG は i の中に置き、たたんだときの 180° の回転（#rs2 .rs-fold i）がそのまま効く。大きさと位置は、画面の 14px の「▴」の字形
// （幅と高さが約 7px の三角で、送り幅も約 7px。底辺は字の基準線）に合わせ、幅と高さ 7px の SVG を、文字と同じく基準線に置く
import type { ReactNode } from "react";

import type { ResultDetailVariant } from "./ResultViewStateContext";
import { RESULT_DETAIL_TEXTS } from "@/lib/presentation/result-detail-texts";
import type { ResultSectionId } from "@/lib/presentation/result-view-state";

/** 印刷の形の矢印（上向きの三角。幅と高さ 7px で、底辺が基準線に載る。色は文字の色、読み上げない） */
function FoldMark() {
  return (
    <svg viewBox="0 0 7 7" width="7" height="7" aria-hidden="true" focusable="false">
      <path d="M3.5 0L7 7H0Z" fill="currentColor" />
    </svg>
  );
}

export function FoldableSection(props: {
  readonly id: ResultSectionId;
  readonly title: string;
  readonly description: string;
  readonly folded: boolean;
  /** 画面の形か印刷の形か（矢印の描き方を変える） */
  readonly variant: ResultDetailVariant;
  /** 見出しの行を押したとき（印刷の形は渡さない） */
  readonly onToggle?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  const t = RESULT_DETAIL_TEXTS.fold;
  return (
    <section id={props.id} className={props.folded ? "sec fold" : "sec"}>
      <div className="sec-h" onClick={props.onToggle}>
        <h2>{props.title}</h2>
        <p>{props.description}</p>
        <button
          type="button"
          className="rs-fold"
          aria-label={t.label}
          aria-expanded={!props.folded}
        >
          <span className="t-c">{t.close}</span>
          <span className="t-o">{t.open}</span>
          <i>{props.variant === "print" ? <FoldMark /> : t.mark}</i>
        </button>
      </div>
      {props.children}
    </section>
  );
}
