"use client";
// 経年比較のレポート（11-6 §2.6.7 の LongitudinalReport。参照元定義の HTML kh-app のレポート。見た目は別表C の C.6 の .kh のレポートの
// 部品）。経年比較のパネル（11-7 の LongitudinalPanel）が状態 4（前回があり、生成済みで保存した出力が読める）で描き、受験回の切り替えと
// この後の帯はパネルが上に置く（§2.6.1・11-7 §2.4）。根 div.rp に、§2.6.7 の表の順に次を並べる（要素名は C.6 の要素名に依る規則に
// 合わせる）。
// 1. 見出し帯 div.rp-head: 札 span.rp-span（期間の帯。spanText）、h2（headline。tabIndex -1: 作成中の表示が終わったときにパネルが焦点を
//    移す。11-7 §2.14）、p（summary）。
// 2. 注意書き p.disc（K-19）。
// 3. 警告 .warn（11-7 の LongitudinalWarn。信頼係数の低い回（lowTrustText）と算出されていないまとまり（blankNoteText）があるときだけ。
//    太字は strong）。
// 4. カード 3 つ div.chips: 変化の大きさ（.chip.n。changeSize と isShaky）、離職リスク（.chip.{n|good|bad}。riskChip。値の小さい文字は
//    span.c-from、目盛り div.c-seg の塗りと 4 項目の差の太字 b.up・b.dn）、これからの重点（.chip.k。focus と最優先の一手 div.c-act）。
// 5. 良い変化・注意したい変化 div.np（pickPanelItems。readings は title の空のものを除いてから渡す。差の書き方の丸札の地は
//    diffColor の pill）。
// 6. 育成・定着の反映 div.used（生成のときの 8 項目の写し latest.trainingContext があるときだけ。§2.6.8）。
// 7. 最優先の一手 div.today（label・scene・why・say・ref は空でなければ。say は quoteSay）。
// 8. 前回からの変化 section.sec（readings ごとに div.read.{a|b|c}。sign・ev は空でなければ。ev は normalizeEv）。
// 9. そのほかの接し方 section.sec > div.card.levs（levers のうち after か label が空でないものが 1 つ以上のとき）。
// 10. 次の面談（1対1）の進め方 section.sec（ask が空でない readings があるとき。理由の行 div.rz の「項目名 数→数」は splitEvidence で
//     分けて strong.nv。follow は 2 つ以上の文字を持つ組だけを使い、fwhy は follow の元の位置で対にする。答えの表の「→」は読み上げない）。
// 11. 前回と今回のスコア比較 section.sec（buildScoreComparison）。切り替えのボタン button.tgl（aria-controls は入れ物 div#kh-cmp、
//     aria-expanded は変化なしを出しているか）を押すと、入れ物の .show-flat を切り替え、画面の状態 aiKeinenFlat に書く（11-6 §3.7.6。
//     PDF が読む。URL は変えない）。初めの値は initialFlat（AiArea が画面の状態から渡す）。行の数値の前に読み上げ用の見えない文字
//     「前回 」「今回 」（span.sr）を置く。
// 12. 次回の受験で確かめること div.next（checks の空でないものが 1 つ以上のとき。見出しと下の文は nextCheckView。基準時刻は generatedAt）。
// 13. 末尾 p.foot。
// 表示の前に、出力のすべての文字の「{氏名}」を今回の受検者の名字に置き換える（replaceNamePlaceholder。保存した出力は変えない）。
// 「空でない」は trim しても空でないこと。intent は描かない（ai-M2）。見出しの段は h2 → h3 → h4。値で決まる位置・幅・色（スコア比較の
// 棒と丸の位置、変化の大きさの横棒の幅、離職リスクの目盛りの塗り、差の色）と、スコア比較の中央の縦線・目盛りの数字の位置
// （0%・50%・100%）は要素の style 属性で当てる（C.6 の 1.4 版の注記）。文字は React の文字としてだけ描く（K-31 ⑤。§2.11）。
// 印刷の形（variant="print"）も同じ要素を描く（押せないのはパネルの根の inert。§2.12）。切り替えのボタンは画面の形だけ状態に書く
import { Fragment, useState, type ReactNode } from "react";

import { useResultViewActions } from "@/components/admin/result/ResultViewStateContext";
import { LongitudinalWarn } from "@/components/admin/result/longitudinal/LongitudinalReady";
import {
  TRAINING_CONTEXT_ITEMS,
  trainingContextLabel,
  type TrainingContext,
  type TrainingContextKey,
} from "@/lib/masters/training-context";
import { replaceNamePlaceholder } from "@/lib/presentation/ai-area";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import {
  RISK_LEVEL_LABELS,
  blankNoteText,
  buildScoreComparison,
  changeSize,
  diffColor,
  familyName,
  isShaky,
  lowTrustText,
  nextCheckView,
  normalizeEv,
  pickPanelItems,
  quoteSay,
  riskChip,
  signedText,
  spanText,
  splitEvidence,
  toComparableExam,
  trustText,
  valueText,
  type ComparableExam,
  type NextCheckView,
  type PanelItem,
  type ScoreCompareGroup,
  type ScoreCompareRow,
} from "@/lib/presentation/longitudinal-calc";
import type { LongitudinalAiDto, LongitudinalExamDto } from "@/lib/services/dto/ai";

const t = AI_TEXTS.longitudinal.report;

/** 生成済みのレポート（応答の latest。生成に使った前回・8 項目の写し・一手を入れたか） */
type LongitudinalLatest = NonNullable<LongitudinalAiDto["latest"]>;
type Output = LongitudinalLatest["output"];
type Reading = Output["readings"][number];

/** 反映の帯に出す写しの 4 項目と並び（§2.6.8: 今後期待する役割・本人の希望・気になっていること・最近の様子） */
const USED_KEYS: readonly TrainingContextKey[] = ["expectedRole", "wish", "concern", "recentState"];
/** 変化の大きさの横棒の分母（性格特性 16 項目。§2.6.7） */
const TRAIT_COUNT = 16;
/** 離職リスクの目盛りのマス（5 段階。§2.6.7） */
const RISK_SEGMENTS = [0, 1, 2, 3, 4] as const;
/** スコア比較の入れ物の id（切り替えのボタンの aria-controls） */
const COMPARE_ID = "kh-cmp";
/** 全角の空白（まとまりの見出しの名前と目盛りの説明の間。§2.6.7） */
const IDEOGRAPHIC_SPACE = "　";

/** 空でない（前後の空白を除いても文字がある。§2.6.7 の表示の条件） */
const filled = (s: string): boolean => s.trim() !== "";

/** 離職リスクの段階の名前（0〜4。RISK_LEVEL_LABELS） */
const levelName = (level: number): string => RISK_LEVEL_LABELS[level] ?? "";

/** 理由の行（qwhy・fwhy・ngwhy・goalwhy。空なら出さない）。札「理由」と文。文の中の「項目名 数→数」は strong.nv（§2.6.7・§2.11） */
function Reason(props: { readonly text: string }) {
  if (!filled(props.text)) return null;
  return (
    <div className="rz">
      <span className="rz-k">{t.interview.why}</span>
      {splitEvidence(props.text).map((part, i) =>
        part.strong ? (
          <strong key={i} className="nv">
            {part.text}
          </strong>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </div>
  );
}

/** 変化の大きさのカード（§2.6.7。白 .chip.n） */
function SizeChip(props: { readonly prev: ComparableExam; readonly now: ComparableExam }) {
  const size = changeSize(props.prev, props.now);
  if (size.na) {
    return (
      <div className="chip n">
        <div className="c-k">{t.size.title}</div>
        <div className="c-v">{t.na}</div>
        <div className="c-mean">{t.size.naNote}</div>
      </div>
    );
  }
  const note = isShaky(props.prev, props.now)
    ? t.size.shaky
    : size.moved >= 6
      ? t.size.review
      : size.moved >= 3
        ? t.size.partly
        : t.size.keep;
  return (
    <div className="chip n">
      <div className="c-k">{t.size.title}</div>
      <div className="c-v">
        {size.label}
        <span className="c-from">{t.size.movedOf16(size.moved)}</span>
      </div>
      <div className="c-bar">
        <span style={{ width: `${(size.moved / TRAIT_COUNT) * 100}%` }} />
      </div>
      <div className="c-mean">{note}</div>
    </div>
  );
}

/** 離職リスクのカード（§2.6.7 のカードの規則。riskChip） */
function RiskChip(props: {
  readonly prev: ComparableExam;
  readonly now: ComparableExam;
  readonly context: TrainingContext | null;
}) {
  const chip = riskChip(props.prev, props.now, props.context);
  if (chip.na) {
    return (
      <div className="chip n">
        <div className="c-k">{t.risk.title}</div>
        <div className="c-v">{t.na}</div>
        <div className="c-mean">{t.risk.naNote}</div>
      </div>
    );
  }
  const { p, s, n } = chip.levels;
  // 前回の言い方（fromTxt）: 同じ段階なら「前回と変わらず」、ほぼ同じなら「前回とほぼ同じ」、それ以外は「{前回の段階の名前} →」
  const sameOrNear = chip.fromKind === "same" ? t.risk.same : t.risk.near;
  // 値: 上げなら今回のサインを加味した段階と「最近の様子を加味」、前回と同じ名前かほぼ同じなら今回の段階と前回の言い方、それ以外は
  // 前回の言い方に続けて今回の段階
  const value: ReactNode = chip.bump ? (
    <>
      {levelName(n)}
      <span className="c-from">{t.risk.bumped}</span>
    </>
  ) : chip.fromKind === "arrow" ? (
    <>
      <span className="c-from">{t.risk.arrow(levelName(p))}</span>
      {levelName(s)}
    </>
  ) : (
    <>
      {levelName(s)}
      <span className="c-from">{sameOrNear}</span>
    </>
  );
  // 上げのときの説明の前置きの括弧の中（前回と同じ名前・ほぼ同じ・「前回は「{前回の段階の名前}」」）
  const scoreFrom = chip.fromKind === "arrow" ? t.risk.prevWas(levelName(p)) : sameOrNear;
  return (
    <div className={`chip ${chip.tone}`}>
      <div className="c-k">{t.risk.title}</div>
      <div className="c-v">{value}</div>
      <div className="c-seg">
        {RISK_SEGMENTS.map((i) => (
          <span key={i} style={i <= chip.main ? { background: chip.fill } : undefined} />
        ))}
      </div>
      <div className="c-mean">
        {chip.bump ? (
          <>
            {t.risk.scoreOnly(levelName(s), scoreFrom)}
            <br />
          </>
        ) : null}
        {chip.moves.length > 0
          ? chip.moves.map((move) => (
              <span key={move.label} className="nw">
                {t.risk.moveLabel(move.label)}
                <b className={move.dir}>{move.text}</b>
              </span>
            ))
          : t.risk.calm}
      </div>
      {chip.avg.p !== null && chip.avg.s !== null ? (
        <div className="c-sub">{t.risk.average(chip.avg.p, chip.avg.s)}</div>
      ) : null}
    </div>
  );
}

/** 良い変化・注意したい変化のカード（§2.6.7 の 5） */
function PanelCard(props: {
  readonly kind: "good" | "watch";
  readonly items: readonly PanelItem[];
}) {
  const text = t.panels[props.kind];
  return (
    <div className={props.kind === "good" ? "np-c np-g" : "np-c np-w"}>
      <div className="np-h">
        <h3 className="np-t">{text.title}</h3>
        <span className="np-n">{t.panels.count(props.items.length)}</span>
      </div>
      <p className="np-d">{text.note}</p>
      {props.items.length === 0 ? (
        <div className="nl-0">{t.panels.none}</div>
      ) : (
        props.items.map((item) => (
          <div key={item.label} className="nl-r">
            <span className="nl-nm">
              {item.label}
              {item.isRisk ? <i>{t.panels.risk}</i> : null}
            </span>
            <span className="nl-v">
              {t.panels.fromTo(valueText(item.prev), valueText(item.now))}
            </span>
            <b style={{ background: diffColor(item.d, item.isRisk, false, "pill") }}>
              {signedText(item.d)}
            </b>
          </div>
        ))
      )}
    </div>
  );
}

/** 次の面談の 1 つ（§2.6.7 の 10）。no は 1 から */
function Interview(props: { readonly reading: Reading; readonly no: number }) {
  const { reading } = props;
  // follow は 2 つ以上の文字を持つ組だけ（1 つ目と 2 つ目）。理由は follow の元の位置の fwhy
  const follows = reading.follow
    .map((pair, i) => ({ pair, why: reading.fwhy[i] ?? "" }))
    .filter(({ pair }) => pair.length >= 2);
  return (
    <div className="q">
      <div className="q-h">
        <span className="q-no">{props.no}</span>
        <span className={`qt ${reading.type}`}>{t.interview.check(reading.tag)}</span>
      </div>
      <div className="q-l">{t.interview.ask}</div>
      <div className="qq">{quoteSay(reading.ask)}</div>
      <Reason text={reading.qwhy} />
      {follows.length > 0 ? (
        <>
          <div className="q-l">{t.interview.follow}</div>
          <div className="fw">
            {follows.map(({ pair, why }, i) => (
              <div key={i} className="fw-r">
                <span className="fw-if">{pair[0]}</span>
                <span className="fw-ar" aria-hidden="true">
                  {t.interview.arrow}
                </span>
                <div>
                  <div className="fw-say">{pair[1]}</div>
                  <Reason text={why} />
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <div className="q-b">
        <div className="q-ng">
          <b>{t.interview.ng}</b>
          {reading.ng}
          <Reason text={reading.ngwhy} />
        </div>
        <div className="q-go">
          <b>{t.interview.goal}</b>
          {reading.goal}
          <Reason text={reading.goalwhy} />
        </div>
      </div>
    </div>
  );
}

/** スコア比較の 1 行（§2.6.7 の 11。位置と色は style 属性） */
function CompareRow(props: { readonly row: ScoreCompareRow }) {
  const { row } = props;
  const left = Math.min(row.prevPos, row.nowPos);
  const width = Math.abs(row.nowPos - row.prevPos);
  return (
    <div className={row.flat ? "row flat" : "row"}>
      <span className="nm">{row.label}</span>
      <div className="trk">
        <span className="mid" style={{ left: "50%" }} />
        <span
          className="bar"
          style={{ left: `${left}%`, width: `${width}%`, background: row.color }}
        />
        <span className="p" style={{ left: `${row.prevPos}%` }} />
        <span className="n" style={{ left: `${row.nowPos}%`, background: row.color }} />
      </div>
      <div className="dl">
        <span className="vv">
          <span className="sr">{t.compare.srPrev}</span>
          {valueText(row.prev)}
          {t.compare.arrow}
          <span className="sr">{t.compare.srNow}</span>
          {valueText(row.now)}
        </span>
        <span className="dp" style={{ background: row.pill }}>
          {row.text}
        </span>
      </div>
    </div>
  );
}

/** スコア比較の 1 つのまとまり（§2.6.7 の 11。すべて比較できなければ見出しの行と文だけ。D27） */
function CompareGroup(props: { readonly group: ScoreCompareGroup }) {
  const { group } = props;
  const text = t.compare.groups[group.group];
  return (
    <div className="grp">
      <div className="grp-t">
        <span>
          {text.name}
          {IDEOGRAPHIC_SPACE}
          <small>{text.scale}</small>
        </span>
        {group.allNa ? null : (
          <div className="cnt">
            {group.showCounts ? (
              <>
                <span>{text.up(group.counts.up)}</span>
                <span>{text.down(group.counts.down)}</span>
              </>
            ) : null}
            <span>{t.compare.flat(group.counts.flat)}</span>
          </div>
        )}
      </div>
      {group.allNa ? (
        <div className="none na">{t.compare.allNa}</div>
      ) : (
        <>
          <div className="axis">
            <span />
            <div className="ax">
              <i style={{ left: "0%" }}>0</i>
              <i style={{ left: "50%" }}>{group.max / 2}</i>
              <i style={{ left: "100%" }}>{group.max}</i>
            </div>
            <span />
          </div>
          {group.rows.map((row) => (
            <CompareRow key={row.label} row={row} />
          ))}
          {group.showCounts ? null : <div className="none">{t.compare.none}</div>}
        </>
      )}
    </div>
  );
}

/** 次回の受験で確かめることの見出しと下の文（§2.6.7 の 12。nextCheckView の種類ごと。n は checks の数） */
function nextTexts(
  view: NextCheckView,
  n: number,
): { readonly heading: string; readonly body: string } {
  const heading = view.heading === "plain" ? t.next.plain : t.next.withYm(view.ym);
  switch (view.body.kind) {
    case "nextVisible":
      return { heading, body: t.next.nextVisible(view.body.ymd, n) };
    case "nextHidden":
      return { heading, body: t.next.nextHidden(n) };
    case "passed":
      return { heading, body: t.next.passed(view.ym, n) };
    case "notYet":
      return { heading, body: t.next.notYet(n) };
  }
}

export function LongitudinalReport(props: {
  /** 前回の受験（応答の previous） */
  readonly previous: LongitudinalExamDto;
  /** 今回の受験（応答の current） */
  readonly current: LongitudinalExamDto;
  /** 生成済みのレポート（応答の latest） */
  readonly latest: LongitudinalLatest;
  /** 次の受験の有無と見てよいか（応答の next） */
  readonly next: LongitudinalAiDto["next"];
  /** 今回の受検者の氏名（応答の current.respondentName。「{氏名}」を名字に置き換える） */
  readonly respondentName: string;
  /** 基準時刻（応答の links.generatedAt。次回の見出しと文の「1 年が過ぎた」に使う） */
  readonly generatedAt: string;
  readonly variant: "screen" | "print";
  /** スコア比較で変化なしも出すか（初めの値。画面の状態の aiKeinenFlat） */
  readonly initialFlat: boolean;
}) {
  const { setAiKeinenFlat } = useResultViewActions();
  const [flat, setFlat] = useState(props.initialFlat);
  const prev = toComparableExam(props.previous);
  const now = toComparableExam(props.current);
  const output = replaceNamePlaceholder(props.latest.output, familyName(props.respondentName));
  const context = props.latest.trainingContext;
  const { top } = output;

  // 出力の読み方（§2.6.7）: title の空の readings・after と label が空の levers・空の checks を除く
  const readings = output.readings.filter((reading) => filled(reading.title));
  const levers = output.levers.filter((lever) => filled(lever.after) || filled(lever.label));
  const checks = output.checks.filter(filled);
  const asks = readings.filter((reading) => filled(reading.ask));

  const lowTrust = lowTrustText(prev, now);
  const blank = blankNoteText(prev, now);
  const compare = buildScoreComparison(prev, now);
  const next = nextTexts(
    nextCheckView({
      current: { submittedAt: now.submittedAt },
      next: props.next,
      now: new Date(props.generatedAt),
    }),
    checks.length,
  );

  const toggle = () => {
    const shown = !flat;
    setFlat(shown);
    setAiKeinenFlat(shown);
  };

  return (
    <div className="rp">
      <div className="rp-head">
        <span className="rp-span">{spanText(prev.submittedAt, now.submittedAt)}</span>
        <h2 tabIndex={-1}>{output.headline}</h2>
        <p>{output.summary}</p>
      </div>
      <p className="disc">{t.disc}</p>
      {lowTrust !== "" ? <LongitudinalWarn text={t.warnTrust(lowTrust)} /> : null}
      {blank !== "" ? <LongitudinalWarn text={t.warnBlank(blank)} /> : null}
      <div className="chips">
        <SizeChip prev={prev} now={now} />
        <RiskChip prev={prev} now={now} context={context} />
        <div className="chip k">
          <div className="c-k">{t.focus.title}</div>
          <div className="c-v">{output.focus}</div>
          <div className="c-act">
            <span>{t.focus.top}</span>
            {top.action}
          </div>
        </div>
      </div>
      <div className="np">
        <PanelCard kind="good" items={pickPanelItems(prev, now, readings, "a")} />
        <PanelCard kind="watch" items={pickPanelItems(prev, now, readings, "b")} />
      </div>
      {context !== null ? (
        <div className="used">
          <span className="used-k">{t.used.tag}</span>
          {USED_KEYS.map((key) => (
            <span key={key} className="used-i">
              {t.used.item(TRAINING_CONTEXT_ITEMS[key].label)}
              <b>{trainingContextLabel(key, context[key])}</b>
            </span>
          ))}
        </div>
      ) : null}
      <div className="today">
        <div className="t-k">
          {t.today.title}
          {filled(top.label) ? <span className="t-lb">{top.label}</span> : null}
        </div>
        <div className="t-t">{top.action}</div>
        {filled(top.scene) ? (
          <div className="t-s">
            <b>{t.today.scene}</b>
            <span>{top.scene}</span>
          </div>
        ) : null}
        {filled(top.why) ? (
          <div className="t-w">
            <b>{t.today.why}</b>
            <span>{top.why}</span>
          </div>
        ) : null}
        {filled(top.say) ? <div className="say">{quoteSay(top.say)}</div> : null}
        {filled(top.ref) ? <div className="t-ref">{top.ref}</div> : null}
      </div>
      <section className="sec">
        <h3 className="sec-t">{t.readings.title}</h3>
        <p className="sec-d">{t.readings.note}</p>
        {readings.map((reading, i) => (
          <div key={i} className={`read ${reading.type}`}>
            <span className="tg">{reading.tag}</span>
            <h4>{reading.title}</h4>
            <p>{reading.text}</p>
            {filled(reading.sign) ? (
              <div className="sg">
                <b>{t.readings.sign}</b>
                {reading.sign}
              </div>
            ) : null}
            {filled(reading.ev) ? (
              <div className="ev">
                {t.readings.ev}
                {normalizeEv(reading.ev)}
              </div>
            ) : null}
          </div>
        ))}
      </section>
      {levers.length > 0 ? (
        <section className="sec">
          <h3 className="sec-t">{t.levers.title}</h3>
          <p className="sec-d">{t.levers.note}</p>
          <div className="card levs">
            {levers.map((lever, i) => (
              <div key={i} className="lev">
                <span className="lb">{lever.label}</span>
                <div>
                  <span className={lever.mode === "続ける" ? "md keep" : "md chg"}>
                    {filled(lever.mode) ? lever.mode : t.levers.defaultMode}
                  </span>
                  <span className="now">{lever.after}</span>
                  {filled(lever.why) ? <div className="why">{lever.why}</div> : null}
                  {filled(lever.say) ? <div className="say">{quoteSay(lever.say)}</div> : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      {asks.length > 0 ? (
        <section className="sec">
          <h3 className="sec-t">{t.interview.title}</h3>
          <p className="sec-d">{t.interview.note}</p>
          {asks.map((reading, i) => (
            <Interview key={i} reading={reading} no={i + 1} />
          ))}
        </section>
      ) : null}
      <section className="sec">
        <h3 className="sec-t">{t.compare.title}</h3>
        <p className="sec-d">{flat ? t.compare.noteAll : t.compare.noteChanged}</p>
        <div className="legend">
          <span>
            <span className="dot-p" />
            {t.compare.legendPrev}
          </span>
          <span>
            <span className="dot-n" />
            {t.compare.legendNow}
          </span>
        </div>
        <button
          type="button"
          className="tgl"
          aria-controls={COMPARE_ID}
          aria-expanded={flat}
          onClick={props.variant === "screen" ? toggle : undefined}
        >
          {flat ? t.compare.hideFlat : t.compare.showFlat(compare.flatTotal)}
        </button>
        <div id={COMPARE_ID} className={flat ? "show-flat" : undefined}>
          {compare.groups.map((group) => (
            <CompareGroup key={group.group} group={group} />
          ))}
        </div>
      </section>
      {checks.length > 0 ? (
        <div className="next">
          <h3 className="n-t">{next.heading}</h3>
          <ol className="n-l" role="list">
            {checks.map((check, i) => (
              <li key={i}>{check}</li>
            ))}
          </ol>
          <p className="n-d">{next.body}</p>
        </div>
      ) : null}
      <p className="foot">
        {`${t.foot.trust(trustText(props.previous.reliability), trustText(props.current.reliability))}${
          context !== null ? t.foot.withContext : t.foot.scoreOnly
        }${t.foot.tail}`}
      </p>
    </div>
  );
}
