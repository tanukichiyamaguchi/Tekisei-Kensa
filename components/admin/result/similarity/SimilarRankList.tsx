"use client";
// 右の枠「類似が高い順」（11-5 §2.3.9。見た目は別表A の「一覧」）: 見出しと人数（一覧に出している人の数）、1 位からのボタンの並び。ボタンは、
// 小さいレーダー（本人とその人）・順位・氏名（1 行。はみ出せば「…」）・段階の札・類似度で、押すとその人を左の比べる相手にする。選んでいる人は
// aria-pressed。類似度と並びは呼ぶ側（SimilarityDialog）が決めて渡し、段階は補正した後の境目 limits で決める。氏名は応答の文字を React の文字
// として描き、空なら「（名前なし）」（SIMILARITY_TEXTS.displayName）。
// 広い画面では、この枠は背景の層の上から 16px の位置に留まる（860px 以下は留めない。CSS）。留まった枠の下のほうのボタンにキーボードで焦点を
// 移したときと、相手が変わって左の枠の高さが変わったあと（留まる枠ごとボタンが動く）は、焦点のあるボタンを見える所へ出す（reveal-rank-button.ts）
import { useEffect, useRef } from "react";

import { revealRankButton } from "./reveal-rank-button";
import { SimilarityMiniRadarSvg } from "@/components/charts/SimilarityRadarSvg";
import { SIMILARITY_TEXTS } from "@/lib/presentation/similarity-texts";
import {
  similarityZone,
  traitValues,
  type SimilarityLimits,
} from "@/lib/presentation/similarity-view";
import type { TraitScores } from "@/lib/scoring/types";

/** 一覧の 1 人分（percent は呼ぶ側が計算した類似度） */
export interface SimilarRankPerson {
  readonly resultId: string;
  readonly name: string;
  readonly traits: TraitScores;
  readonly percent: number;
}

export function SimilarRankList(props: {
  /** 一覧に出す人（1 位から） */
  readonly listed: readonly SimilarRankPerson[];
  /** 本人の 16 の値 */
  readonly subjectTraits: TraitScores;
  /** 選んでいる相手の結果 ID */
  readonly partnerId: string;
  /** 類似の段階の境目（similarityLimits の値） */
  readonly limits: SimilarityLimits;
  /** 一覧の人を押した */
  readonly onPick: (resultId: string) => void;
}) {
  const t = SIMILARITY_TEXTS.list;
  const { listed, partnerId, limits, onPick } = props;
  const listRef = useRef<HTMLOListElement>(null);
  const subjectValues = traitValues(props.subjectTraits);

  // 相手が変わると、左の枠の高さ（氏名の折り返しなど）が変わり、留まる枠ごと、焦点のあるボタンが動くことがある
  useEffect(() => {
    const focused = listRef.current?.querySelector<HTMLElement>(":focus");
    if (focused) revealRankButton(focused);
  }, [partnerId]);

  return (
    <section className="panel side" aria-label={SIMILARITY_TEXTS.labels.listPanel}>
      <div className="listhead">
        <h2 className="ttl">{t.heading}</h2>
        <span>{t.people(listed.length)}</span>
      </div>
      <ol className="rank" ref={listRef} onFocus={(event) => revealRankButton(event.target)}>
        {listed.map((person, i) => {
          const zone = similarityZone(person.percent, limits);
          return (
            <li key={person.resultId}>
              <button
                type="button"
                className={`z-${zone.key}`}
                aria-pressed={person.resultId === partnerId}
                onClick={() => onPick(person.resultId)}
              >
                <SimilarityMiniRadarSvg
                  subject={subjectValues}
                  other={traitValues(person.traits)}
                />
                <span className="nm2">
                  <span className="rk">{t.rank(i + 1)}</span>
                  <span className="n">{SIMILARITY_TEXTS.displayName(person.name)}</span>
                  <span className="zbadge">{zone.label}</span>
                </span>
                <span className="pc">
                  {t.percent(person.percent)}
                  <small>{t.similarity}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
