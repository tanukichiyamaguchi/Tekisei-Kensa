"use client";
// 経年比較のタブの中身（11-7 §2.4・§3.9 の LongitudinalPanel。11-6 §2.6.1 の表の状態を選ぶ。参照元定義の HTML kh-app）。AI 解説の領域
// （11-6 の AiArea）が経年比較のタブのパネルの枠（div.ai-panel.ai-panel--longitudinal。role="tabpanel"）を描き、その中にこの部品を
// key={resultId} で置く（別の結果に移ると作り直し、操作の画面・選んだ候補・検索語を初めに戻す。§2.4）。根は div.kh（11-6 別表C の
// C.6 の #ai .kh。data-screen は描いた状態で、E2E の待ち合わせに使う。見た目に関わらない）。別表A の CSS（longitudinal.css）はここで
// 読み込む（11-6 の ai-area.css の後に読み込まれるよう、AiArea は ai-area.css をこの部品より先に読み込む。11-6 §3.10）。
// 状態（decideLongitudinalScreen。§2.4 の表の順）ごとに描くもの:
// - 表示制限（状態 1: access が hidden、状態 7: 前回が無く次の受験が見えない）: LongitudinalHiddenNotice だけ（受験回の切り替え・ボタンは
//   出さない。§2.3）。
// - 作成中（状態 2）・レポート（状態 4）: PR-7.11b（11-6 の LongitudinalGenerating・LongitudinalReport）まで何も描かない（PR-7.11a では、
//   経年比較の生成は有効でなく、レポート（latest）はいつも null）。
// - 組み合わせ画面（pick）・専用リンク画面（req。次の受験が無いときだけ）: 操作の画面（画面の中の状態 sub）。組み合わせ画面は開くたびに
//   番号を増やして作り直す。
// - 確認画面（状態 5）: 受験回の切り替え（並びが 2 件以上）、見える次の受験があればこの後の帯、LongitudinalReady。
// - 新しい受験の案内（状態 6）・ロック画面（状態 8）: 受験回の切り替え（2 件以上）と LongitudinalNewer・LongitudinalLock。
// 画面の形（variant="screen"）: 11-6 の useAiGeneration(…, "longitudinal") の今の値で描く（作成中の状態は、この画面の要求の応答を
// 待つ間も作成中とみなす。11-6 §2.6.4 の「押したらすぐ出す」）。見えない通知の領域（.sr。role="status"・aria-live="polite"）を根の中に
// 1 つだけ置き（経年比較のタブの中で 1 つ。11-6 の読み上げの文もここに入れる。総論 8.3 の 6）、いったん空にしてから 50 ミリ秒後に文を
// 入れる（同じ文でも読み上げる。参照元と同じ）。読み上げ（§2.14）:
// - 専用リンク画面を開いた「再受験のリンクを発行する画面です」、組み合わせ画面を開いた「別の受験を選ぶ画面です」、← 戻るで確認画面に
//   なった・タブを開いたときに確認画面だった「レポートを作成できる状態です」、組み合わせを決定した「組み合わせを決定しました」（決定で
//   確認画面になっても、決定の文だけ）。コピーの結果は専用リンク画面が入れる（announce）。
// - 11-6 のフックの読み上げの文（liveText。作成を押した・できた・別の画面で作成中）は、番号が変わるたびに入れる（表示制限の応答では
//   フックが文を返さない。K-29）。タブを開いたときにこの画面で始めていない作成中だったときも「別の画面でレポートを作成中です」を入れる
//   （隠れている間に入れた文は読まれないため）。
// 焦点と先頭まで戻す（§2.14）: パネルの中の操作（再受験を依頼する・前回として選ぶ・選び直す・← 戻る・決定）で画面が切り替わったら、
// 描いた後に新しい画面の見出し（h2。tabIndex -1）へ焦点を移し（preventScroll）、決定のほかは先頭まで戻す（scrollPanelIntoView）。
// 1 年経過の帯（§2.9・§3.9）: 帯の依頼の番号（useLongitudinalBridge の reexamRequest）が処理済みの番号より大きければ（パネルを作ったとき
// を含む）、この画面で始めた作成の最中でなければ、処理済みにしたうえで、表示制限でなく次の受験が無ければ専用リンク画面を開く（ほかの
// 操作の画面の状態は、閉じるので初めに戻る）。表示制限か次の受験があるときは何もしない（タブは AiArea が開く）。別の画面で作成中なら、
// 作成中の表示が終わってから専用リンク画面が出る（§2.4 の順）。タブの切り替え（AiArea）と専用リンク画面を開くことは別々の描画で起き、
// 選んでいないタブのパネルは hidden（display: none）で焦点も先頭まで戻すことも効かないので、パネルが見えてから（selected が真で根の
// getClientRects() があるとき）見出しへ焦点を移し、先頭まで戻し、読み上げる。
// 組み合わせの決定の処理中に、利用者がほかのタブへ切り替え、パネルが隠れている間に成功が届いたときは、状態だけを置き換え、利用者が
// 経年比較のタブへ戻したときに「組み合わせを決定しました」だけを読み上げる（焦点はタブの行から動かさない。タブを開いたときの
// 「レポートを作成できる状態です」は入れない。11-7 §2.10.4・§2.14 の 1.1 版）。
// 印刷の形（variant="print"。描くのは PR-7.12 の印刷用ページ）: フック（useAiGeneration は通知の Toast を使う）を使わず、渡された応答の
// 基本の状態だけを描く（操作の画面と通知の領域は描かない。§2.16）。根に data-variant="print" と inert（ボタンは画面と同じに描くが、
// 押せない）。文字は React の文字としてだけ描く（K-31 ⑤）
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";

import { ExamSwitcher } from "./ExamSwitcher";
import { useLongitudinalBridge } from "./longitudinal-bridge";
import { LongitudinalLock } from "./LongitudinalLock";
import { LongitudinalNewer } from "./LongitudinalNewer";
import { LongitudinalPick } from "./LongitudinalPick";
import { LongitudinalReady } from "./LongitudinalReady";
import { LongitudinalRequest } from "./LongitudinalRequest";
import { NextExamBar } from "./NextExamBar";
import { LongitudinalHiddenNotice } from "@/components/admin/result/ai/LongitudinalHiddenNotice";
import { useAiGeneration } from "@/components/admin/result/ai/use-ai-generation";
import type { AiGenerationStatus } from "@/lib/ai/types";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";
import {
  decideLongitudinalScreen,
  isLongitudinalHidden,
  type LongitudinalScreen,
  type LongitudinalSubView,
} from "@/lib/presentation/longitudinal-view";
import type { LongitudinalAiDto } from "@/lib/services/dto/ai";

import "./longitudinal.css";

/** 通知の領域を空にしてから文を入れるまでの時間（§2.14。参照元は 50 ミリ秒後に入れる） */
const LIVE_DELAY_MS = 50;
/** 先頭まで戻すかを決める、スクロールする領域の見えている高さの割合（§2.14） */
const SCROLL_LIMIT_RATIO = 0.6;

/**
 * 先頭まで戻す（11-7 §2.14 の scrollPanelIntoView）。パネルの根の上端が、スクロールする領域 .rd-scroll の上端（内側の余白の下。
 * 11-4 §2.1）より上にあるか、見えている高さの 60% より下にあれば、scrollIntoView({ block: "start" }) で先頭に合わせる（根の
 * scroll-margin-top 90px で目次の下に来る。C.6）。スクロールする領域の外（印刷用ページなど）では何もしない
 */
export function scrollPanelIntoView(root: HTMLElement): void {
  const scroller = root.closest<HTMLElement>(".rd-scroll");
  if (scroller === null) return;
  const style = getComputedStyle(scroller);
  const box = scroller.getBoundingClientRect();
  const top = box.top + (Number.parseFloat(style.paddingTop) || 0);
  const bottom = box.bottom - (Number.parseFloat(style.paddingBottom) || 0);
  const rootTop = root.getBoundingClientRect().top;
  if (rootTop < top || rootTop > top + (bottom - top) * SCROLL_LIMIT_RATIO) {
    root.scrollIntoView({ block: "start" });
  }
}

/** パネルの中の操作（画面の形。印刷の形は何もしない関数） */
export interface LongitudinalPanelActions {
  /** ロック画面の「再受験を依頼する」（専用リンク画面を開く） */
  readonly onRequest: () => void;
  /** 「…前回として選ぶ」「…選び直す」（組み合わせ画面を開く） */
  readonly onPick: () => void;
  /** 操作の画面の「← 戻る」（基本の状態に戻る） */
  readonly onBack: () => void;
  /** 組み合わせの決定の成功（応答で状態を置き換えて基本の状態に戻る） */
  readonly onLinked: (dto: LongitudinalAiDto) => void;
  /** 通知の領域に文を入れる（専用リンク画面のコピーの結果） */
  readonly announce: (text: string) => void;
}

const noop = () => undefined;
const NO_ACTIONS: LongitudinalPanelActions = {
  onRequest: noop,
  onPick: noop,
  onBack: noop,
  onLinked: noop,
  announce: noop,
};

/**
 * パネルの描画（状態は props で受ける。画面の形と印刷の形が使い、部品の単体テストは状態ごとに描く）。印刷の形は通知の領域と操作の画面
 * （pick・req）を描かない
 */
export function LongitudinalPanelView(props: {
  readonly variant: "screen" | "print";
  /** decideLongitudinalScreen の値 */
  readonly screen: LongitudinalScreen;
  /** 経年比較の応答（画面の形はフックの今の値） */
  readonly dto: LongitudinalAiDto;
  /** 今の状態（作成のボタンの押せる条件） */
  readonly status: AiGenerationStatus;
  /** この画面で始めた作成の最中か（作成のボタンの押せる条件） */
  readonly startedHere: boolean;
  readonly resultId: string;
  /** 今回の受検者の氏名（名字の「{名字}さん」に使う） */
  readonly respondentName: string;
  /** 通知の領域の文（画面の形） */
  readonly live: string;
  /** 組み合わせ画面を作り直す番号（開くたびに増やす） */
  readonly pickKey: number;
  readonly actions: LongitudinalPanelActions;
  readonly rootRef?: Ref<HTMLDivElement>;
}) {
  const { dto, screen, actions } = props;
  const print = props.variant === "print";
  const exams = dto.links.exams;
  const switcher =
    exams.length >= 2 ? (
      <ExamSwitcher exams={exams} currentResultId={dto.current.resultId} />
    ) : null;
  // 見える次の受験（links.nextResultId と next.submittedAt。見えないときはどちらも無い）
  const nextId = dto.links.nextResultId;
  const nextAt = dto.next !== null && dto.next.visible ? dto.next.submittedAt : null;
  const visibleNext = nextId !== null && nextAt !== null ? { id: nextId, at: nextAt } : null;

  let content: ReactNode;
  switch (screen) {
    case "hidden":
    case "hiddenNext":
      content = <LongitudinalHiddenNotice />;
      break;
    case "pick":
      content = print ? null : (
        <LongitudinalPick
          key={props.pickKey}
          resultId={props.resultId}
          respondentName={props.respondentName}
          submittedAt={dto.current.submittedAt}
          onBack={actions.onBack}
          onLinked={actions.onLinked}
        />
      );
      break;
    case "req":
      content = print ? null : (
        <LongitudinalRequest
          respondentName={props.respondentName}
          reexamLink={dto.links.reexamLink}
          onBack={actions.onBack}
          onPick={actions.onPick}
          announce={actions.announce}
        />
      );
      break;
    case "ready":
      content = (
        <>
          {switcher}
          {visibleNext !== null ? (
            <NextExamBar
              exams={exams}
              nextResultId={visibleNext.id}
              nextSubmittedAt={visibleNext.at}
            />
          ) : null}
          <LongitudinalReady
            dto={dto}
            status={props.status}
            startedHere={props.startedHere}
            onPick={actions.onPick}
          />
        </>
      );
      break;
    case "newer":
      content = (
        <>
          {switcher}
          {visibleNext !== null ? (
            <LongitudinalNewer
              exams={exams}
              nextResultId={visibleNext.id}
              nextSubmittedAt={visibleNext.at}
            />
          ) : null}
        </>
      );
      break;
    case "lock":
      content = (
        <>
          {switcher}
          <LongitudinalLock
            respondentName={props.respondentName}
            submittedAt={dto.current.submittedAt}
            generatedAt={dto.links.generatedAt}
            onRequest={actions.onRequest}
            onPick={actions.onPick}
          />
        </>
      );
      break;
    case "generating":
    case "report":
      // 11-6 の作成中とレポートの部品は PR-7.11b
      content = null;
      break;
  }

  return (
    <div
      className="kh"
      ref={props.rootRef}
      data-screen={screen}
      data-variant={print ? "print" : undefined}
      inert={print ? true : undefined}
    >
      {print ? null : (
        <div className="sr" role="status" aria-live="polite">
          {props.live}
        </div>
      )}
      {content}
    </div>
  );
}

/** 画面を切り替えた後に行うこと（§2.14）。target の画面が描かれ、パネルが見えたら、見出しへの焦点・先頭まで戻す・読み上げを行う */
interface PendingSwitch {
  /** 待つ画面（base は基本の状態。組み合わせ画面・専用リンク画面でない状態） */
  readonly target: "pick" | "req" | "base";
  /** 見出しへ焦点を移すか（組み合わせの成功がパネルの隠れている間に届いたときは移さない。利用者がタブで戻したときの焦点を動かさない） */
  readonly focus: boolean;
  /** 先頭まで戻すか（決定のときは戻さない。§2.14） */
  readonly scroll: boolean;
  /** 読み上げる文（無ければ null） */
  readonly live: string | null;
  /** 基本の状態が確認画面なら「レポートを作成できる状態です」を読み上げる（← 戻る） */
  readonly liveIfReady: boolean;
}

const reachedTarget = (screen: LongitudinalScreen, target: PendingSwitch["target"]): boolean =>
  target === "base" ? screen !== "pick" && screen !== "req" : screen === target;

/** 画面の形（11-6 のフックで状態を持つ） */
function LongitudinalScreenPanel(props: {
  readonly resultId: string;
  readonly initial: LongitudinalAiDto;
  readonly respondentName: string;
  readonly selected: boolean;
}) {
  const { selected } = props;
  const gen = useAiGeneration(props.resultId, "longitudinal", props.initial);
  const dto = gen.state;
  // 見えている状態: この画面の要求の応答を待つ間は作成中（11-6 §2.6.4。フックの読み上げのきっかけと同じ）
  const status: AiGenerationStatus = gen.busy === "requesting" ? "generating" : dto.status;
  // この画面で始めた作成の最中か（作成のボタンの押せる条件と、帯の依頼を待つ条件。§2.11.1・§2.9）
  const startedHere = gen.startedHere && gen.busy !== "idle";
  const [sub, setSub] = useState<LongitudinalSubView>(null);
  const [pickKey, setPickKey] = useState(0);
  const [live, setLive] = useState("");
  const screen = decideLongitudinalScreen({ dto, status, sub });
  const rootRef = useRef<HTMLDivElement>(null);
  const liveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<PendingSwitch | null>(null);
  // パネルが見えているか（組み合わせの成功が届いたときに確かめる。処理中に閉じた組み合わせ画面から呼ばれても今の値を読む）
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  // この描画の後に、残した切り替えの文を読み上げたか（タブを開いたときの読み上げと重ねない）
  const announcedByJob = useRef(false);
  // タブを開いたときの読み上げは、開いたときの値で決める
  const now = useRef({ screen, startedHere });
  now.current = { screen, startedHere };

  /** 通知の領域をいったん空にし、50 ミリ秒後に文を入れる（続けて呼ぶと、最後の文だけを入れる） */
  const announce = useCallback((text: string) => {
    if (liveTimer.current !== undefined) clearTimeout(liveTimer.current);
    setLive("");
    liveTimer.current = setTimeout(() => {
      liveTimer.current = undefined;
      setLive(text);
    }, LIVE_DELAY_MS);
  }, []);

  useEffect(
    () => () => {
      if (liveTimer.current !== undefined) clearTimeout(liveTimer.current);
    },
    [],
  );

  /** 操作の画面を切り替え、描いた後に行うことを残す */
  const switchTo = useCallback((next: LongitudinalSubView, job: PendingSwitch) => {
    pending.current = job;
    setSub(next);
  }, []);

  // 画面を切り替えた後（描いた後。パネルが見えていて、待つ画面になったとき）: 見出しへ焦点（画面を動かさない）→ 先頭まで戻す → 読み上げ
  useLayoutEffect(() => {
    announcedByJob.current = false;
    const job = pending.current;
    const root = rootRef.current;
    if (job === null || root === null) return;
    if (!selected || root.getClientRects().length === 0) return;
    if (!reachedTarget(screen, job.target)) return;
    pending.current = null;
    if (job.focus) {
      root.querySelector<HTMLElement>('h2[tabindex="-1"]')?.focus({ preventScroll: true });
    }
    if (job.scroll) scrollPanelIntoView(root);
    const text = job.live ?? (job.liveIfReady && screen === "ready" ? KH_TEXTS.live.ready : null);
    if (text !== null) {
      announce(text);
      announcedByJob.current = true;
    }
  });

  // 11-6 のフックの読み上げの文（作成を押した・できた・別の画面で作成中）
  const liveText = gen.liveText;
  useEffect(() => {
    if (liveText !== null) announce(liveText.text);
  }, [announce, liveText]);

  // タブを開いたとき（初めから開いているときを含む）: 確認画面なら「レポートを作成できる状態です」、この画面で始めていない作成中なら
  // 「別の画面でレポートを作成中です」
  useEffect(() => {
    if (!selected) return;
    // 同じ描画で残した切り替えの文（隠れている間に届いた組み合わせの成功など）を入れたときは、そちらだけを読み上げる
    if (announcedByJob.current) return;
    const { screen: shown, startedHere: here } = now.current;
    if (shown === "ready") announce(KH_TEXTS.live.ready);
    else if (shown === "generating" && !here) announce(AI_TEXTS.longitudinal.live.elsewhere);
  }, [announce, selected]);

  // 1 年経過の帯の依頼（§2.9・§3.9）
  const { reexamRequest, handledReexamRequest, markReexamHandled } = useLongitudinalBridge();
  const reqClosed = isLongitudinalHidden(dto) || dto.next !== null;
  useEffect(() => {
    if (reexamRequest <= handledReexamRequest || startedHere) return;
    markReexamHandled(reexamRequest);
    if (reqClosed) return;
    switchTo("req", {
      target: "req",
      focus: true,
      scroll: true,
      live: KH_TEXTS.live.req,
      liveIfReady: false,
    });
  }, [reexamRequest, handledReexamRequest, startedHere, reqClosed, markReexamHandled, switchTo]);

  const actions: LongitudinalPanelActions = {
    onRequest: () =>
      switchTo("req", {
        target: "req",
        focus: true,
        scroll: true,
        live: KH_TEXTS.live.req,
        liveIfReady: false,
      }),
    onPick: () => {
      setPickKey((n) => n + 1);
      switchTo("pick", {
        target: "pick",
        focus: true,
        scroll: true,
        live: KH_TEXTS.live.pick,
        liveIfReady: false,
      });
    },
    onBack: () =>
      switchTo(null, { target: "base", focus: true, scroll: true, live: null, liveIfReady: true }),
    onLinked: (next) => {
      // 結果詳細は読み直さない（応答で経年比較の状態だけを置き換える）。組み合わせ画面を処理中に閉じた後に届いた成功も同じに扱う
      // （開いている操作の画面を閉じて基本の状態に戻し、見出しへ焦点を移して読み上げる。基本の状態が変わって焦点が body に落ちない）。
      // パネルが隠れている間（処理中にほかのタブへ切り替えた）に届いたときは、焦点を移さず、タブへ戻したときに読み上げだけを行う
      const root = rootRef.current;
      const visible = selectedRef.current && root !== null && root.getClientRects().length > 0;
      gen.replace(next);
      switchTo(null, {
        target: "base",
        focus: visible,
        scroll: false,
        live: KH_TEXTS.live.linked,
        liveIfReady: false,
      });
    },
    announce,
  };

  return (
    <LongitudinalPanelView
      variant="screen"
      screen={screen}
      dto={dto}
      status={status}
      startedHere={startedHere}
      resultId={props.resultId}
      respondentName={props.respondentName}
      live={live}
      pickKey={pickKey}
      actions={actions}
      rootRef={rootRef}
    />
  );
}

export function LongitudinalPanel(props: {
  readonly resultId: string;
  /** 経年比較の応答（AiAreaDto.longitudinal。links を含む） */
  readonly initial: LongitudinalAiDto;
  /** 今回の受検者の氏名（応答の current.respondentName。名字の「{名字}さん」に使う） */
  readonly respondentName: string;
  readonly variant: "screen" | "print";
  /** 経年比較のタブを選んでいるか（画面の形。省くと選んでいるとみなす） */
  readonly selected?: boolean;
}) {
  if (props.variant === "print") {
    const screen = decideLongitudinalScreen({
      dto: props.initial,
      status: props.initial.status,
      sub: null,
    });
    return (
      <LongitudinalPanelView
        variant="print"
        screen={screen}
        dto={props.initial}
        status={props.initial.status}
        startedHere={false}
        resultId={props.resultId}
        respondentName={props.respondentName}
        live=""
        pickKey={0}
        actions={NO_ACTIONS}
      />
    );
  }
  return (
    <LongitudinalScreenPanel
      resultId={props.resultId}
      initial={props.initial}
      respondentName={props.respondentName}
      selected={props.selected ?? true}
    />
  );
}
