"use client";
// 左の枠「波形の重ね合わせ」（11-5 §2.3.4・§2.3.6〜§2.3.8。見た目は別表A の「本体」「類似度のカード」）: 見出し、2 人の行（本人と相手の
// 氏名。前の丸は飾り）、類似度のカード（輪と %、段階の帯・大きい文・説明）、大きいレーダー、類似度ゲージ、スキル別の一致。
// 相手・類似度・レーダーに重ねるほかの人は呼ぶ側（SimilarityDialog）が決めて渡し、段階は境目の入力から決める（similarityLimits・
// similarityZone）。氏名は応答の文字を React の文字として描き、空なら「（名前なし）」（SIMILARITY_TEXTS.displayName）。輪は読み上げない
// （% と「類似度」の文字を読む。§2.3.13）。状態を持たず、API も resultUiMemory も使わない
import { SimilarityGauge } from "./SimilarityGauge";
import { SkillMatchGrid } from "./SkillMatchGrid";
import { SimilarityRadarSvg } from "@/components/charts/SimilarityRadarSvg";
import { SIMILARITY_TEXTS } from "@/lib/presentation/similarity-texts";
import {
  similarityLimits,
  similarityRingDash,
  similarityZone,
  traitValues,
  type SimilarityInputs,
} from "@/lib/presentation/similarity-view";
import type { TraitKey, TraitScores } from "@/lib/scoring/types";

/** 特性の名前（項目順の 16 件。結果詳細の view.traits から作って渡す） */
export interface SimilarityTraitLabel {
  readonly key: TraitKey;
  readonly label: string;
}

/** 比べる 2 人の 1 人分（応答の氏名と 16 の値） */
export interface SimilarityPerson {
  readonly name: string;
  readonly traits: TraitScores;
}

/** 類似度の輪の円（viewBox 0 0 130 130。半径 56 は similarityRingDash の円周と同じ） */
const RING = { cx: 65, cy: 65, r: 56 } as const;

export function PairPanel(props: {
  readonly traits: readonly SimilarityTraitLabel[];
  /** 本人（開いている受験の人） */
  readonly subject: SimilarityPerson;
  /** 比べる相手 */
  readonly partner: SimilarityPerson;
  /** 2 人の類似度（%。0〜100 の整数） */
  readonly percent: number;
  /** レーダーに重ねるほかの人の値（1 人が項目順の 16 個。重ねないときは空） */
  readonly others: readonly (readonly number[])[];
  readonly inputs: SimilarityInputs;
  /** 境目の入力を変えた（変えた項目だけを渡す） */
  readonly onChange: (change: Partial<SimilarityInputs>) => void;
}) {
  const t = SIMILARITY_TEXTS.pair;
  const { traits, subject, partner, percent, inputs, onChange } = props;
  const limits = similarityLimits(inputs.highMin, inputs.midMin);
  const zone = similarityZone(percent, limits);
  const subjectName = SIMILARITY_TEXTS.displayName(subject.name);
  const partnerName = SIMILARITY_TEXTS.displayName(partner.name);
  return (
    <section className="panel" aria-label={SIMILARITY_TEXTS.labels.pairPanel}>
      <h2 className="ttl">{t.heading}</h2>
      <div className="pairline">
        <span className="who">
          <i className="a" aria-hidden="true" />
          {subjectName}
        </span>
        <span className="vs">{t.versus}</span>
        <span className="who">
          <i className="b" aria-hidden="true" />
          {partnerName}
        </span>
      </div>
      <div className={`simcard z-${zone.key}`}>
        <div className="ringwrap">
          <svg viewBox="0 0 130 130" aria-hidden="true" focusable="false">
            <circle className="rtrack" {...RING} />
            <circle
              className="rval"
              {...RING}
              strokeDasharray={similarityRingDash(percent)}
              transform={`rotate(-90 ${RING.cx} ${RING.cy})`}
            />
          </svg>
          <div className="rnum">
            <span className="v">
              <b>{percent}</b>
              <em>{t.percentSign}</em>
            </span>
            <small>{t.similarity}</small>
          </div>
        </div>
        <div className="stxt">
          <span className="slv">{zone.label}</span>
          <div className="shead">{zone.heading}</div>
          <div className="sdesc">
            <b>{subjectName}</b>
            {t.between}
            <b>{partnerName}</b>
            {t.after}
          </div>
        </div>
      </div>
      <SimilarityRadarSvg
        labels={traits.map((trait) => trait.label)}
        subject={traitValues(subject.traits)}
        other={traitValues(partner.traits)}
        others={props.others}
      />
      <SimilarityGauge percent={percent} limits={limits} inputs={inputs} onChange={onChange} />
      <SkillMatchGrid
        traits={traits}
        subject={subject.traits}
        other={partner.traits}
        inputs={inputs}
        onChange={onChange}
      />
    </section>
  );
}
