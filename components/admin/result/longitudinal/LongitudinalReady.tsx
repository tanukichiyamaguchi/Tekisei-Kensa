"use client";
// 作成前の確認画面（11-7 §2.11。11-6 §2.6.1 の状態 5: 前回があり、レポートが無く、作成中でない。参照元定義の HTML kh-app。見た目は
// 別表A の .ih・.pair・.exam と 11-6 別表C の C.6 の .card・.warn）。受験回の切り替えと、この後に新しい受験があるときの帯は、経年比較の
// パネルが上に置く。カード .card に、上から次を並べる。
// 1. 見出し行: 左の四角に「✦」（11-6 §2.14 の SparkIcon。読み上げない）、見出し h2「AI 経年比較アドバイザー」（tabIndex -1: 画面が
//    切り替わったときにパネルが焦点を移す。§2.14）と説明。
// 2. 前回 → 今回の 2 つの箱 .pair: 「前回」・前回の受験日・「受験」と、読み上げない「→」と、「今回」・今回の受験日・「受験（前回から
//    {期間}）」（期間は 11-6 の spanWord）。受験日は formatExamDate で、2 つが同じ日なら「 HH:MM」を付ける。
// 3. 警告 .warn（readyWarnings の順。当てはまるものだけで、最後の 1 つはいつも出す）: 左の丸に読み上げない「！」、文は [前, 太字, 後]
//    で、太字は strong の要素（§2.13）。信頼係数と算出されていない項目は、11-6 の lowTrustText・blankNoteText を括弧の中に入れる。
// 4. 主ボタン「✦ 経年比較レポートを作成する」（「✦ 」は SparkIcon と空白で、読み上げない）。押せる条件は canPressGenerate（§2.11.1。
//    この画面で始めた作成の最中か（startedHere）と、生成の要求が 404 だった後か（locked）も渡す）で、押せないときは disabled（見た目は
//    .cta[disabled]）。押すと onGenerate（パネルが 11-6 のフックの generate({ previousResultId: 前回の resultId }) を呼び、作成中の
//    見出しへ焦点を移して先頭まで戻す。§2.11.1・§2.14）。
// 5. 経年比較が有効でない（応答の enabled が偽。§2.7.4 の依頼主の確認の前）ときは、ボタンの下に「この AI 解説は準備中です。」
//    （.kh-not-ready）。続けて補足（.sub-note。11-6 の longitudinal.readyNote。K-19）。
// 6. 生成の失敗の文（.err。error が null でないとき。文はパネルが 11-6 の longitudinalErrorText で決める。11-6 §2.6.4 の表）。画面の形は
//    role="alert"、印刷の形（variant="print"）は読み上げの要素を置かないので role を付けない（11-6 §2.12・§2.16）。
// 7. 文字のリンク「比較する受験が違う場合は、選び直す」（onPick: 組み合わせ画面）。
// 警告の箱（LongitudinalWarn）は組み合わせ画面の氏名の警告（§2.10.3）も使う。「！」と「→」は記号だけの印（§2.5。文字に添えた印で
// 読み上げない）で、§2.18 の文言に無いので、ここの定数に置く。文字は React の文字としてだけ描く（K-31 ⑤。§2.13）
import { SparkIcon } from "@/components/admin/result/ai/ai-icons";
import type { AiGenerationStatus } from "@/lib/ai/types";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import { spanWord } from "@/lib/presentation/longitudinal-calc";
import { KH_TEXTS, type KhEmphasis } from "@/lib/presentation/longitudinal-texts";
import {
  canPressGenerate,
  formatExamDate,
  readyWarnings,
  type ReadyWarning,
} from "@/lib/presentation/longitudinal-view";
import type { LongitudinalAiDto } from "@/lib/services/dto/ai";

/** 警告の左の丸の「！」（11-7 §2.5 の記号だけの印。読み上げない） */
const WARN_MARK = "！";
/** 前回の箱と今回の箱の間の「→」（§2.11 の 2。記号だけの印で、読み上げない） */
const PAIR_ARROW = "→";

/** 警告の箱（.warn。11-6 別表C の C.6）。左の丸に「！」（aria-hidden）、文は [前, 太字, 後] で、太字は strong（§2.13） */
export function LongitudinalWarn(props: { readonly text: KhEmphasis }) {
  const [before, strong, after] = props.text;
  return (
    <div className="warn">
      <span className="warn-i" aria-hidden="true">
        {WARN_MARK}
      </span>
      <span>
        {before}
        <strong>{strong}</strong>
        {after}
      </span>
    </div>
  );
}

/** 確認画面の警告の文（11-7 §2.11 の 3。文言は §2.18） */
function warningText(warning: ReadyWarning): KhEmphasis {
  switch (warning.kind) {
    case "order":
      return KH_TEXTS.warnOrder;
    case "name":
      return KH_TEXTS.warnName(warning.prevName);
    case "trust":
      return KH_TEXTS.warnTrust(warning.text);
    case "blank":
      return KH_TEXTS.warnBlank(warning.text);
    case "final":
      return KH_TEXTS.warnFinal;
  }
}

export function LongitudinalReady(props: {
  /** 経年比較の応答（11-6 の useAiGeneration の今の値。previous が null のときは何も描かない） */
  readonly dto: LongitudinalAiDto;
  /** 今の状態（11-6 のフックの値。作成のボタンの押せる条件に使う） */
  readonly status: AiGenerationStatus;
  /** この画面で始めた作成の最中か（canPressGenerate の startedHere。11-6 のフックの runningHere。11-7 §2.11.1） */
  readonly startedHere: boolean;
  /** この画面の生成の要求が 404 だった後か（canPressGenerate の locked。11-6 のフックの locked。11-6 §2.6.4） */
  readonly locked: boolean;
  /** 生成の失敗の文（.err。無ければ null。11-6 §2.6.4） */
  readonly error: string | null;
  readonly variant: "screen" | "print";
  /** 「✦ 経年比較レポートを作成する」（11-6 の生成を始める。11-7 §2.11.1） */
  readonly onGenerate: () => void;
  /** 「比較する受験が違う場合は、選び直す」（組み合わせ画面を開く） */
  readonly onPick: () => void;
}) {
  const { dto } = props;
  const previous = dto.previous;
  if (previous === null) return null;
  const prevDate = new Date(previous.submittedAt);
  const nowDate = new Date(dto.current.submittedAt);
  const dates = [prevDate, nowDate];
  const canPress = canPressGenerate({
    dto,
    status: props.status,
    startedHere: props.startedHere,
    locked: props.locked,
  });
  return (
    <div className="card">
      <div className="ih">
        <span className="ih-sp" aria-hidden="true">
          <SparkIcon />
        </span>
        <div>
          <h2 className="ih-t" tabIndex={-1}>
            {KH_TEXTS.readyTitle}
          </h2>
          <p className="ih-s">{KH_TEXTS.readyLead}</p>
        </div>
      </div>
      <div className="pair">
        <div className="exam">
          <div className="e-k">{KH_TEXTS.prev}</div>
          <div className="e-d">{formatExamDate(prevDate, dates)}</div>
          <div className="e-s">{KH_TEXTS.exam}</div>
        </div>
        <div className="arrow" aria-hidden="true">
          {PAIR_ARROW}
        </div>
        <div className="exam now">
          <div className="e-k">{KH_TEXTS.now}</div>
          <div className="e-d">{formatExamDate(nowDate, dates)}</div>
          <div className="e-s">{KH_TEXTS.examSince(spanWord(prevDate, nowDate))}</div>
        </div>
      </div>
      {readyWarnings({ previous, current: dto.current }).map((warning) => (
        <LongitudinalWarn key={warning.kind} text={warningText(warning)} />
      ))}
      <button type="button" className="cta" disabled={!canPress} onClick={props.onGenerate}>
        <span aria-hidden="true">
          <SparkIcon />{" "}
        </span>
        {KH_TEXTS.generate}
      </button>
      {dto.enabled ? null : <div className="kh-not-ready">{AI_TEXTS.notReady}</div>}
      <p className="sub-note">{AI_TEXTS.longitudinal.readyNote}</p>
      {props.error !== null ? (
        <div className="err" role={props.variant === "screen" ? "alert" : undefined}>
          {props.error}
        </div>
      ) : null}
      <button type="button" className="lk" onClick={props.onPick}>
        {KH_TEXTS.repick}
      </button>
    </div>
  );
}
