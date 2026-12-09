"use client";
// 種類ごとの AI 解説の生成と状態（11-6 §3.9 の useAiGeneration。§2.3.4・§2.3.5、06 §3.5.9）。旧の AI 解説の領域の生成・読み直し・
// 失敗の扱いを種類ごとに一般化したもの。API を呼ぶために resultId を引数に足した（§3.9 は useAiGeneration(kind, initial)。名前と
// 引数は 11 総論 8.3 の 13 のとおり先に入るこの形に合わせ、後の仕様書を読み替える）。
// - generate(body?): 生成の要求（POST …/ai-analysis/{kind}。同期方式で最大 300 秒。ブラウザ側のタイムアウトは設けない）。body は種類の
//   要求の本文（§3.4。育成・定着は { context: 8 項目のコード }、経年比較は { previousResultId: 確認画面に出している前回の結果の ID }。
//   採用向けは本文なし）で、そのまま requestAiKind に渡す。この画面の要求・読み直しの最中、404 の後（locked）、生成済みのときは何も
//   しない（戻り値 false）。応答が届いたら、その内容で状態を置き換える（generating なら読み直しに移る）。失敗は classifyAiPostFailure
//   （§3.7.10）で分ける: 409 AI_ALREADY_GENERATING は生成中の表示で読み直し、502 は失敗の枠（理由は details.reason。failedHere を
//   立てる）、404 は通知（Toast）に応答の文を出して再読み込みまでボタンを押せなくし、通信の失敗と 5xx は GET で 1 回確かめ（generating
//   なら読み直し、確かめも失敗したら通知 T-33）、そのほか（409 AI_NOT_APPLICABLE・503 AI_KIND_DISABLED・422 など）は通知に応答の文を
//   出して状態を変えない。ただし 409 LONGITUDINAL_*（経年比較の前提。§3.4）と 503 AI_KIND_DISABLED は、options の onInlineError が
//   渡されていれば、通知を出さずに onInlineError に応答の status・code・message を渡す（経年比較の確認画面のエラーの枠に出す文。
//   §2.6.4 の表。結果詳細の読み直しもパネルが行う）。渡さない採用向けと育成・定着は、今のまま通知を出す。
// - 読み直し（§2.3.5）: 3 秒（AI_POLL_INTERVAL_MS）ごとに GET …/ai-analysis/{kind} を送り（ページを離れたら AbortController で
//   止める）、generating でなくなったら止める。10 分（AI_POLL_MAX_MS）たったら止めて pollingTimedOut を立てる（状態は generating の
//   まま。採用向けと育成・定着のパネルは T-29 を出し、経年比較のパネルは確認画面に戻して errors.slow を出す。§2.6.4）。打ち切りの後も
//   generate() は始められる（経年比較の作成のボタンを押せる。サーバは 10 分を過ぎた generating を滞留として作り直す。§3.5）。一時的な
//   失敗は読み直しを続ける。開いたときに generating（別の画面で始まっている）なら読み直しから始める。種類ごとに別々に読み直す（ほかの
//   種類の生成中を邪魔しない）。
// - startedHere は、この画面で生成を始めたか（一度真になると戻らない）。runningHere は、この画面で始めた作成の最中か（generate() が
//   始めてから、この画面の要求と読み直しが終わるまで。replace(dto) で始めた読み直しと、要求が 409 AI_ALREADY_GENERATING（別の画面で
//   始まった作成が進んでいる）で移った読み直しは含まない。経年比較の作成のボタンの押せる条件・1 年経過の帯の依頼を待つ条件・作成中の
//   本文の出し分け。11-7 §2.11.1・§2.9、11-6 §2.6.6）。failedHere は、今の failed がこの画面の
//   生成の要求の 502 によるものか（経年比較の失敗の文の出し分け。§2.6.4 の longitudinalErrorText。generate() と replace(dto) で偽に
//   戻す。開いたとき・読み直し・通信の失敗の確かめで failed になったときは偽）。
// - replace(dto)（11-7 §2.10.4）: 状態を dto に置き換える（経年比較の組み合わせの決定の応答と、409 LONGITUDINAL_* の後に読み直した
//   結果詳細の値）。dto が generating で、この画面の要求も読み直しも無ければ、読み直しを始める。読み直しの打ち切りの印
//   （pollingTimedOut）と failedHere は消す（置き換えた状態で決め直す）。
// - liveText（経年比較だけ。11-6 §2.6.4・11-7 §2.14）: 読み上げる文と、入れるたびに 1 ずつ増える番号（同じ文でも、パネルが通知の
//   領域をいったん空にしてから入れ直せるように）。generate() が作成を始めたら started、見えている状態（パネルが描く状態と同じ
//   shownLongitudinalStatus: この画面の要求の応答を待つ間は作成中として出すので generating、読み直しを 10 分で打ち切った後の generating
//   は確認画面に戻すので not_generated。§2.6.4 の「押したらすぐ出す」）が変わったら nextLongitudinalLive で elsewhere・done を入れる
//   （開いたときに generating なら elsewhere）。その startedHere には runningHere を渡す。ほかの種類はいつも null
// - 経年比較の表示制限の応答（access が hidden。11-6 §2.6.5・11-7 §2.3 の状態 1）は、状態を画面に出さない（表示制限の文だけ）ので、
//   generating でも読み直さず（読み直しの途中で表示制限の応答になったら止める）、読み上げのきっかけにもしない（K-29。既存スタッフの
//   受験との比較の作成中・完成を、オーナーでない管理者に伝えない）。サーバも、表示制限の応答と、オーナーでない管理者が見る、比べた
//   前回が無効になった受験の応答（access は visible で前回なし）の状態を、生成前の形で返す（11-6 1.4 版 §2.6.5）
import { useCallback, useEffect, useRef, useState } from "react";

import { useToast } from "@/components/ui/Toast";
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import type { AiGenerationStatus } from "@/lib/ai/types";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import {
  AI_POLL_INTERVAL_MS,
  classifyAiPostFailure,
  pollingExpired,
} from "@/lib/presentation/ai-analysis-view";
import { nextLongitudinalLive, type LongitudinalInlineError } from "@/lib/presentation/ai-area";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import { shownLongitudinalStatus } from "@/lib/presentation/longitudinal-view";
import type { AiKindResponse } from "@/lib/services/dto/ai";
import { AdminApiError, fetchAiKind, requestAiKind } from "@/lib/utils/admin-api";

/** 種類の状態（GET・POST …/ai-analysis/{kind} の応答から resultId と kind を除いた形。採用向けは RecruitmentAiDto と同じ） */
export type AiKindDto<K extends AiAnalysisKind> = Omit<
  Extract<AiKindResponse, { readonly kind: K }>,
  "resultId" | "kind"
>;

/** この画面の要求の状態: なし・生成の要求の応答待ち・読み直しの最中 */
export type AiGenerationBusy = "idle" | "requesting" | "polling";

/** 読み上げる文（経年比較。11-6 §2.6.4）。seq は文を入れるたびに 1 ずつ増える（同じ文でも増える） */
export interface AiLiveText {
  readonly text: string;
  readonly seq: number;
}

export interface AiGeneration<K extends AiAnalysisKind> {
  readonly state: AiKindDto<K>;
  readonly busy: AiGenerationBusy;
  /** 404 の後は再読み込みまでボタンを押せない（06 §3.5.9） */
  readonly locked: boolean;
  /** 読み直しが 10 分たっても generating のままだった（T-29） */
  readonly pollingTimedOut: boolean;
  /** この画面で生成を始めたか（一度真になると戻らない） */
  readonly startedHere: boolean;
  /**
   * この画面で始めた作成の最中か（generate() が始めてから、この画面の要求と読み直しが終わるまで。replace(dto) で始めた読み直しと、
   * 要求が 409 AI_ALREADY_GENERATING で移った読み直し（別の画面で始まった作成）は含まない）
   */
  readonly runningHere: boolean;
  /** 今の failed が、この画面の生成の要求の 502 によるものか（generate() と replace(dto) で偽に戻す） */
  readonly failedHere: boolean;
  /**
   * 生成を始める（body は要求の本文。育成・定着の 8 項目、経年比較の前回の結果の ID）。始めなかったとき（要求・読み直しの最中、404 の
   * 後、生成済み）は false
   */
  readonly generate: (body?: unknown) => boolean;
  /**
   * 状態を置き換える（11-7 §2.10.4 の組み合わせの決定の応答と、409 LONGITUDINAL_* の後に読み直した結果詳細の値）。dto が generating
   * で、この画面の要求も読み直しも無ければ読み直しを始める
   */
  readonly replace: (dto: AiKindDto<K>) => void;
  /** 読み上げる文（経年比較だけ。パネルが通知の領域に入れる。11-7 §2.14）。まだ無いときと、ほかの種類は null */
  readonly liveText: AiLiveText | null;
}

export interface AiGenerationOptions {
  /**
   * 生成の要求の 409 LONGITUDINAL_*・503 AI_KIND_DISABLED を、通知（Toast）の代わりに受ける（経年比較の確認画面のエラーの枠。
   * 11-6 §2.6.4・§3.7.10）。応答の status・code・message を渡す。状態は変えない。渡さなければ通知を出す
   */
  readonly onInlineError?: ((error: LongitudinalInlineError) => void) | undefined;
}

/**
 * 状態を画面に出す応答か。経年比較の表示制限の応答（access が hidden。11-6 §2.6.5）は状態を出さない（K-29）。ほかの種類はいつも真
 */
function showsState(dto: object): boolean {
  return !("access" in dto && dto.access === "hidden");
}

/** 読み直す応答か（generating で、状態を画面に出す応答。11-6 §2.3.5） */
const pollsFor = (dto: { readonly status: AiGenerationStatus }): boolean =>
  dto.status === "generating" && showsState(dto);

/**
 * 確認画面のエラーの枠に出す失敗か（11-6 §2.6.4 の表の 409 LONGITUDINAL_PAIR_CHANGED・LONGITUDINAL_PREVIOUS_REQUIRED・
 * LONGITUDINAL_ORDER_INVALID と 503 AI_KIND_DISABLED。longitudinalErrorText が文にする組と同じ）
 */
const isInlineFailure = (status: number, code: string): boolean =>
  (status === 409 && code.startsWith("LONGITUDINAL_")) ||
  (status === 503 && code === "AI_KIND_DISABLED");

export function useAiGeneration<K extends AiAnalysisKind>(
  resultId: string,
  kind: K,
  initial: AiKindDto<K>,
  options?: AiGenerationOptions,
): AiGeneration<K> {
  const toast = useToast();
  const [state, setState] = useState<AiKindDto<K>>(initial);
  const [busy, setBusy] = useState<AiGenerationBusy>(pollsFor(initial) ? "polling" : "idle");
  const [locked, setLocked] = useState(false);
  const [pollingTimedOut, setPollingTimedOut] = useState(false);
  const [startedHere, setStartedHere] = useState(false);
  // generate() が始めた作成か（この画面の要求・読み直しの最中だけ意味を持つ。replace(dto) で始めた読み直しは偽）
  const [ownRun, setOwnRun] = useState(false);
  const [failedHere, setFailedHere] = useState(false);
  const [liveText, setLiveText] = useState<AiLiveText | null>(null);
  // generate の判定は最新の値で行う（押した直後の描画の前に、もう一度押されても 2 回送らない）
  const latest = useRef({ busy, locked, status: state.status });
  latest.current = { busy, locked, status: state.status };
  // 応答が届いたときに、そのときの onInlineError を呼ぶ（パネルが描くたびに作り直す関数でも、generate を作り直さない）
  const onInlineError = useRef(options?.onInlineError);
  onInlineError.current = options?.onInlineError;

  /** 読み上げる文を入れる（経年比較だけ。同じ文でも番号を増やす） */
  const announce = useCallback((key: keyof typeof AI_TEXTS.longitudinal.live) => {
    setLiveText((current) => ({
      text: AI_TEXTS.longitudinal.live[key],
      seq: (current?.seq ?? 0) + 1,
    }));
  }, []);

  // 経年比較の読み上げのきっかけ（11-6 §2.6.4）。見えている状態はパネルが描く状態と同じ（この画面の要求の応答を待つ間は作成中、
  // 読み直しを 10 分で打ち切った後の generating は確認画面）。表示制限の応答では状態を出さないので、きっかけにしない（後で状態を出す
  // 応答になったら、そのときを開いたときとみなす）
  const shown: AiGenerationStatus | null = !showsState(state)
    ? null
    : shownLongitudinalStatus({
        status: state.status,
        requesting: busy === "requesting",
        pollingTimedOut,
      });
  const runningHere = ownRun && busy !== "idle";
  const prevShown = useRef<AiGenerationStatus | null>(null);
  useEffect(() => {
    if (kind !== "longitudinal") return;
    if (shown === null) {
      prevShown.current = null;
      return;
    }
    const key = nextLongitudinalLive(prevShown.current, shown, runningHere);
    prevShown.current = shown;
    if (key !== null) announce(key);
  }, [announce, kind, runningHere, shown]);

  // 生成中の読み直し（3 秒ごと、最大 10 分）
  useEffect(() => {
    if (busy !== "polling") return;
    const controller = new AbortController();
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const dto = await fetchAiKind(resultId, kind, controller.signal);
        if (controller.signal.aborted) return;
        setState(dto);
        if (!pollsFor(dto)) {
          setBusy("idle");
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
        // 一時的な失敗は読み直しを続ける（上限で打ち切る）
      }
      if (pollingExpired(Date.now() - startedAt)) {
        setPollingTimedOut(true);
        setBusy("idle");
        return;
      }
      timer = setTimeout(() => void tick(), AI_POLL_INTERVAL_MS);
    };
    timer = setTimeout(() => void tick(), AI_POLL_INTERVAL_MS);
    return () => {
      controller.abort();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [busy, kind, resultId]);

  /** 生成の要求の応答が届かなかったとき（通信の失敗・5xx）に、GET で 1 回確かめる */
  const checkState = useCallback(async () => {
    try {
      const dto = await fetchAiKind(resultId, kind);
      setState(dto);
      setBusy(pollsFor(dto) ? "polling" : "idle");
    } catch {
      toast.show(ADMIN_TEXTS.networkError, "error");
      setBusy("idle");
    }
  }, [kind, resultId, toast]);

  const generate = useCallback(
    (body?: unknown): boolean => {
      const now = latest.current;
      if (now.busy !== "idle" || now.locked || now.status === "completed") return false;
      latest.current = { ...now, busy: "requesting" };
      setStartedHere(true);
      setOwnRun(true);
      setPollingTimedOut(false);
      setFailedHere(false);
      setBusy("requesting");
      if (kind === "longitudinal") announce("started");
      void (async () => {
        try {
          const dto = await requestAiKind(resultId, kind, body);
          setState(dto);
          setBusy(pollsFor(dto) ? "polling" : "idle");
        } catch (error) {
          if (!(error instanceof AdminApiError)) {
            await checkState();
            return;
          }
          const action = classifyAiPostFailure(error);
          switch (action.kind) {
            case "poll":
              // 409 AI_ALREADY_GENERATING: サーバはこの画面の作成を始めず、別の画面で始まった作成が進んでいる。その読み直しは、この画面で
              // 始めた作成ではない（runningHere を偽にする。経年比較の作成中の本文は別の画面の旨。11-6 §2.6.6 の 1.4 版）
              setState((s) => ({ ...s, status: "generating" }));
              setOwnRun(false);
              setBusy("polling");
              break;
            case "failed":
              setState((s) => ({ ...s, status: "failed", error: action.reason }));
              setFailedHere(true);
              setBusy("idle");
              break;
            case "notFound":
              toast.show(action.message, "error");
              setLocked(true);
              setBusy("idle");
              break;
            case "check":
              await checkState();
              break;
            case "error": {
              // 経年比較の 409 LONGITUDINAL_*・503 AI_KIND_DISABLED は、受け手があれば確認画面のエラーの枠に出す（通知を出さない）
              const inline = onInlineError.current;
              if (inline !== undefined && isInlineFailure(error.status, action.code)) {
                inline({ status: error.status, code: action.code, message: action.message });
              } else {
                toast.show(action.message, "error");
              }
              setBusy("idle");
              break;
            }
          }
        }
      })();
      return true;
    },
    [announce, checkState, kind, resultId, toast],
  );

  const replace = useCallback((dto: AiKindDto<K>) => {
    const now = latest.current;
    const poll = pollsFor(dto) && now.busy === "idle";
    latest.current = { ...now, busy: poll ? "polling" : now.busy, status: dto.status };
    setState(dto);
    setPollingTimedOut(false);
    setFailedHere(false);
    if (poll) {
      setOwnRun(false);
      setBusy("polling");
    }
  }, []);

  return {
    state,
    busy,
    locked,
    pollingTimedOut,
    startedHere,
    runningHere,
    failedHere,
    generate,
    replace,
    liveText,
  };
}
