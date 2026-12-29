"use client";
// 組織内分類の集計カード（11-3 §2.6〜§2.8）: 人数（ラベルは対象で変わる）、割合（割合バーと凡例）、チーム（2 種類以上のときだけ）、
// 全員／在籍／退職。値は ClassificationView が summarizeClassification で計算して渡す（チームは正規化した値）。
// チームと対象の書き換えは view-state の setTeam・setMode（表示の状態。§2.18）。凡例を押すとその分類の詳細パネル（押した要素を渡す）。
// 1 段に入りきらない幅では、CSS がチームと全員／在籍／退職（div.ob-tools。アプリ）をまとめて次の段へ送る（§2.19）。1 段に入るかは、
// 今の人数と割合（div.ob-now。アプリ）と一緒に div.ob-main（アプリ）で包む、見えない見本の行で決める。凡例がどこまで入ってよいかは、隣が
// チームの欄かで違うので、欄があることを、div.ob-main の data-team で CSS に知らせる
import { setMode, setTeam } from "./view-state";
import { CLASSIFICATION_SCREEN_TEXTS } from "@/lib/presentation/classification-texts";
import {
  CLASSIFICATION_MODES,
  percentOf,
  QUADRANT_ORDER,
  QUADRANTS,
  teamLabelOf,
  type ClassificationMode,
  type ClassificationSummary as SummaryValues,
  type SummarySample,
  type TeamFilter,
} from "@/lib/presentation/classification-view";
import type { SocialStyleKey } from "@/lib/scoring/types";

export function ClassificationSummary(props: {
  readonly summary: SummaryValues;
  /** 1 段に入るかを決める、見本の行の値（summarySamples） */
  readonly samples: readonly SummarySample[];
  /** チームの選択肢（teamChoices。チームで絞る前の人の、使われているチーム） */
  readonly teamChoices: readonly Exclude<TeamFilter, "">[];
  /** 正規化したチーム（normalizeTeamFilter） */
  readonly team: TeamFilter;
  readonly mode: ClassificationMode;
  readonly onOpenQuadrant: (quadrant: SocialStyleKey, opener: HTMLElement) => void;
}) {
  const t = CLASSIFICATION_SCREEN_TEXTS.summary;
  const s = props.summary;
  const hasTeam = props.teamChoices.length >= 2;
  return (
    <div className="ob-sum">
      <div className="ob-main" data-team={hasTeam ? "" : undefined}>
        <div className="ob-now">
          <Total summary={s} testId="ob-count" />
          <div className="ob-bal">
            <div className="ob-bar" aria-hidden="true">
              {QUADRANT_ORDER.filter((key) => s.byQuadrant[key] > 0).map((key) => (
                <i
                  key={key}
                  style={{
                    width: `${(s.byQuadrant[key] / s.total) * 100}%`,
                    background: QUADRANTS[key].colors.main,
                  }}
                />
              ))}
            </div>
            <div className="ob-leg">
              {QUADRANT_ORDER.map((key) => (
                <button
                  key={key}
                  type="button"
                  data-testid={`ob-legend-${key}`}
                  onClick={(event) => props.onOpenQuadrant(key, event.currentTarget)}
                >
                  <LegendItem summary={s} quadrant={key} />
                </button>
              ))}
            </div>
          </div>
        </div>
        {props.samples.map((sample, index) => (
          <SampleRow key={index} sample={sample} />
        ))}
      </div>
      <div className="ob-tools">
        {hasTeam ? (
          <label className="ob-team">
            <span>{t.team}</span>
            <select
              value={props.team}
              onChange={(event) => setTeam(event.target.value as TeamFilter)}
            >
              <option value="">{t.teamAll}</option>
              {props.teamChoices.map((choice) => (
                <option key={choice} value={choice}>
                  {teamLabelOf(choice)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="ob-seg" role="group" aria-label={t.modesLabel}>
          {CLASSIFICATION_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={props.mode === mode}
              data-testid={`ob-seg-${mode}`}
              className={props.mode === mode ? "on" : undefined}
              onClick={() => setMode(mode)}
            >
              {t.modes[mode]} <b>{s.modeCounts[mode]}</b>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 人数（ラベル・数・「人」） */
function Total(props: { readonly summary: SummaryValues; readonly testId?: string }) {
  return (
    <div className="ob-total">
      <span className="l">{props.summary.totalLabel}</span>
      <b data-testid={props.testId}>{props.summary.total}</b>
      <span className="u">{CLASSIFICATION_SCREEN_TEXTS.summary.unit}</span>
    </div>
  );
}

/** 凡例の 1 項目の中身（色の四角・名前・人数・割合） */
function LegendItem(props: { readonly summary: SummaryValues; readonly quadrant: SocialStyleKey }) {
  const t = CLASSIFICATION_SCREEN_TEXTS.summary;
  const q = QUADRANTS[props.quadrant];
  const n = props.summary.byQuadrant[props.quadrant];
  return (
    <>
      <i className="dot" style={{ background: q.colors.main }} />
      <b>{q.katakana}</b>
      {t.count(n)}
      <em style={{ color: q.colors.text }}>{t.percent(percentOf(n, props.summary.total))}</em>
    </>
  );
}

/**
 * 見本の行（アプリ。§2.19）: 人数と凡例を画面と同じ字と大きさで並べた、見えず・読み上げず・押せず・高さの無い行。CSS は、いちばん広い
 * 見本が入る幅だけを 1 段にする。終わりの b は、チームを選んで減った、全員／在籍／退職の数の桁の分の数字
 */
function SampleRow(props: { readonly sample: SummarySample }) {
  const { summary, missingDigits } = props.sample;
  return (
    <div className="ob-widest" aria-hidden="true">
      <Total summary={summary} />
      <div className="ob-leg">
        {QUADRANT_ORDER.map((key) => (
          <span key={key}>
            <LegendItem summary={summary} quadrant={key} />
          </span>
        ))}
      </div>
      <b>{"0".repeat(missingDigits)}</b>
    </div>
  );
}
