"use client";
// 左の枠の「類似度ゲージ」と、類似の境目の入力 2 つ（11-5 §2.3.7。見た目は別表A の「ゲージ」）。帯は左から低・中・高で、幅は境目の %。
// 帯の上のピンが 2 人の類似度、帯の下が段階の名前（帯のまん中）と目盛の数字（0・中の境目・高の境目・100。両端は CSS が端に揃える）。
// 位置と、目盛の文字は similarity-view.ts の similarityGauge が決める（limits は補正した後の境目）。入力欄の文字は補正せず、変えた項目だけを
// onChange に渡す（最小 1・最大 100）。目盛は、高の境目が 100 のとき「100」が 2 つ並ぶので、key に文字を使わない
import { SIMILARITY_TEXTS } from "@/lib/presentation/similarity-texts";
import {
  similarityGauge,
  type SimilarityInputs,
  type SimilarityLimits,
} from "@/lib/presentation/similarity-view";

export function SimilarityGauge(props: {
  /** 2 人の類似度（%） */
  readonly percent: number;
  /** 類似の段階の境目（similarityLimits(inputs.highMin, inputs.midMin)） */
  readonly limits: SimilarityLimits;
  readonly inputs: SimilarityInputs;
  /** 入力を変えた（変えた項目だけを渡す） */
  readonly onChange: (change: Partial<SimilarityInputs>) => void;
}) {
  const t = SIMILARITY_TEXTS.gauge;
  const { percent, inputs, onChange } = props;
  const { segments, labels, ticks, pinLeft } = similarityGauge(percent, props.limits);
  const [low, middle, high] = segments;
  return (
    <div className="zone">
      <h3>{t.heading}</h3>
      <div className="gwrap">
        <div className="pin" style={{ left: `${pinLeft}%` }}>
          <b>{t.percent(percent)}</b>
          <i aria-hidden="true" />
        </div>
        <div className="gauge">
          <span className="seg l" style={{ width: `${low}%` }} />
          <span className="seg m" style={{ width: `${middle}%` }} />
          <span className="seg h" style={{ width: `${high}%` }} />
        </div>
        <div className="glab">
          {labels.map((label) => (
            <span
              key={label.zone}
              className={`nm z-${label.zone}`}
              style={{ left: `${label.left}%` }}
            >
              {label.text}
            </span>
          ))}
          {ticks.map((tick, i) =>
            tick.left === 0 || tick.left === null ? (
              // 「0」と「100」は、CSS が左端と右端に揃える
              <span key={i} className={tick.left === 0 ? "tk first" : "tk last"}>
                {tick.text}
              </span>
            ) : (
              <span key={i} className="tk" style={{ left: `${tick.left}%` }}>
                {tick.text}
              </span>
            ),
          )}
        </div>
      </div>
      <div className="zin">
        <label>
          {t.high}
          <input
            type="number"
            min={1}
            max={100}
            value={inputs.highMin}
            onChange={(event) => onChange({ highMin: event.target.value })}
          />
          {t.unit}
        </label>
        <label>
          {t.mid}
          <input
            type="number"
            min={1}
            max={100}
            value={inputs.midMin}
            onChange={(event) => onChange({ midMin: event.target.value })}
          />
          {t.unit}
        </label>
      </div>
    </div>
  );
}
