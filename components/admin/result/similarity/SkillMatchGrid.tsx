"use client";
// 左の枠の「スキル別の一致」（11-5 §2.3.8。見た目は別表A の「スキル別の一致」）: 見出しと段階ごとの件数、一致の境目の入力 2 つ（最小 0・
// 最大 30・0.5 刻み）、16の特性のチップ（項目順）。チップは、右下に特性のアイコン（別表B）、1 段目に特性名と段階の札、2 段目に 2 人の値の位置の
// 線（値は 3 段目の文字で読めるので読み上げない）、3 段目に本人の値・相手の値・差。段階・件数・線の位置は similarity-view.ts の
// similarityMatches・similarityChipTrack、値と差の表示は小数第 1 位の formatOneDecimal。入力欄の文字は変えず、変えた項目だけを onChange に渡す
import { SkillIcon } from "./skill-icons";
import { formatOneDecimal } from "@/lib/presentation/rounding";
import { SIMILARITY_TEXTS } from "@/lib/presentation/similarity-texts";
import {
  matchThresholds,
  similarityChipTrack,
  similarityMatches,
  type SimilarityInputs,
  type SimilarityZoneKey,
} from "@/lib/presentation/similarity-view";
import type { TraitKey, TraitScores } from "@/lib/scoring/types";

/** 件数の並び（高・中・低） */
const LEVEL_ORDER: readonly SimilarityZoneKey[] = ["ok", "yel", "red"];

/** 線の丸のクラス（本人・相手・2 人分を 1 つにした丸） */
const MARKER_CLASSES = { subject: "mk a", other: "mk b", both: "mk ab" } as const;

export function SkillMatchGrid(props: {
  /** 特性の名前（項目順の 16 件） */
  readonly traits: ReadonlyArray<{ readonly key: TraitKey; readonly label: string }>;
  /** 本人の 16 の値 */
  readonly subject: TraitScores;
  /** 相手の 16 の値 */
  readonly other: TraitScores;
  readonly inputs: SimilarityInputs;
  /** 入力を変えた（変えた項目だけを渡す） */
  readonly onChange: (change: Partial<SimilarityInputs>) => void;
}) {
  const t = SIMILARITY_TEXTS.skills;
  const { inputs, onChange } = props;
  const labels = new Map(props.traits.map((trait) => [trait.key, trait.label]));
  const { items, counts } = similarityMatches(
    props.subject,
    props.other,
    matchThresholds(inputs.matchHigh, inputs.matchMid),
  );
  return (
    <div className="skills">
      <div className="sk-head">
        <h3>{t.heading}</h3>
        <div className="sk-sum">
          {LEVEL_ORDER.map((key) => (
            <span key={key} className={`z-${key}`}>
              {t.count(SIMILARITY_TEXTS.levels[key], counts[key])}
            </span>
          ))}
        </div>
      </div>
      <div className="zin">
        <label>
          {t.high}
          <input
            type="number"
            min={0}
            max={30}
            step={0.5}
            value={inputs.matchHigh}
            onChange={(event) => onChange({ matchHigh: event.target.value })}
          />
          {t.unit}
        </label>
        <label>
          {t.mid}
          <input
            type="number"
            min={0}
            max={30}
            step={0.5}
            value={inputs.matchMid}
            onChange={(event) => onChange({ matchMid: event.target.value })}
          />
          {t.unit}
        </label>
      </div>
      <div className="sk-grid">
        {items.map((item) => {
          const { range, markers } = similarityChipTrack(item.subject, item.other);
          return (
            <div key={item.key} className={`chip z-${item.level.key}`}>
              <SkillIcon trait={item.key} />
              <div className="ct">
                <span className="tn">{labels.get(item.key)}</span>
                <span className="lvp">{item.level.label}</span>
              </div>
              <div className="trk" aria-hidden="true">
                <i className="rng" style={{ left: `${range.left}%`, width: `${range.width}%` }} />
                {markers.map((marker) => (
                  <i
                    key={marker.kind}
                    className={MARKER_CLASSES[marker.kind]}
                    style={{ left: `${marker.left}%` }}
                  />
                ))}
              </div>
              <div className="sc">
                <b className="a">{formatOneDecimal(item.subject)}</b>
                <b className="b">{formatOneDecimal(item.other)}</b>
                <span>{t.diff(formatOneDecimal(item.diff))}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
