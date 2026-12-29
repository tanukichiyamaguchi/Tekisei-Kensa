"use client";
// 類似分析のポップアップの上の 2 つの部分（11-5 §2.3.4。見た目は別表A の「ヘッダー」「説明」）。どの状態（読み込み中・失敗・0 人）でも
// 同じ形で出す（§2.3.11）。
// SimilarityHero: ヘッダー。飾りの 2 つの輪、右上の「×」、小見出し・題・説明。「×」はポップアップの最初の操作の部品で、開いたときの焦点が
// 移る先（components/ui/Dialog の決まり。§2.3.1）。題 h2 は dialog の読み上げの名前になる（id は呼ぶ側が渡す。§2.3.13）。
// SimilarityHowto: 説明の枠「類似分析とは」と箇条書き 4 行（太字の部分は b）。境目を画面で変えても、この文は変えない。
// 文言は similarity-texts.ts の SIMILARITY_TEXTS
import { Fragment } from "react";

import { SIMILARITY_TEXTS } from "@/lib/presentation/similarity-texts";

/** 「×」の線（別表A の後書き。viewBox 0 0 24 24、太さ 2.6・端は丸） */
const CROSS_PATH = "M6 6l12 12M18 6L6 18";

export function SimilarityHero(props: {
  /** 題 h2 の id（dialog の aria-labelledby が指す） */
  readonly titleId: string;
  /** 「×」 */
  readonly onClose: () => void;
}) {
  const t = SIMILARITY_TEXTS;
  return (
    <div className="hero">
      <span className="ring1" aria-hidden="true" />
      <span className="ring2" aria-hidden="true" />
      <button type="button" className="close" aria-label={t.labels.close} onClick={props.onClose}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.6}
          strokeLinecap="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d={CROSS_PATH} />
        </svg>
      </button>
      <p className="eyebrow">{t.eyebrow}</p>
      <h2 className="title" id={props.titleId}>
        {t.title}
      </h2>
      <p>{t.lead}</p>
    </div>
  );
}

export function SimilarityHowto() {
  const t = SIMILARITY_TEXTS.howto;
  return (
    <div className="howto">
      <h3>{t.heading}</h3>
      <ul>
        {t.items.map((parts, i) => (
          <li key={i}>
            {parts.map((part, j) =>
              part.strong ? <b key={j}>{part.text}</b> : <Fragment key={j}>{part.text}</Fragment>,
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
