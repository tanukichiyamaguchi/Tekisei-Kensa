"use client";
// 組み合わせ画面（11-7 §2.10。11-6 §2.6.1 の状態 3 のうち pick。参照元定義の HTML kh-app。見た目は別表A の .pk-* と 11-6 別表C の
// C.6 の .card・.warn）。経年比較のパネルが、ロック画面と専用リンク画面の「…前回として選ぶ」と、確認画面の「…選び直す」で開く。開く
// たびにパネルが作り直す（key）ので、選んだ候補・検索語・エラーは空から始まる。
// 読み込み: 描いた後に GET …/longitudinal/candidates（fetchLongitudinalCandidates）を呼ぶ（画面を閉じたら AbortController で止める）。
// 読み込み中は「読み込んでいます…」、失敗は「表示できませんでした。ページを再読み込みしてください。」、候補が無い（検索で絞った結果を
// 含む）ときは「組み合わせられる受験が見つかりません」（どれも .pk-0。一覧の中に置く）。
// カード .card に、上から次を並べる（§2.10.1）。
// 1. 見出し行: 「✦」の四角（SparkIcon。読み上げない）、見出し h2「{名字}さんの別の受験と組み合わせる」（tabIndex -1: パネルが焦点を
//    移す。§2.14）と説明。
// 2. いま開いている結果 .pk-here: 「いま開いている結果：」と太字の「{氏名}｜{受験日} 受験」（hereText。氏名が空なら「（氏名なし）」）。
//    受験日は、今回と読み込んだ候補の中に同じ日が 2 つ以上あれば「 HH:MM」を付ける（読み込む前は今回だけなので付かない）。
// 3. 検索欄 input.pk-find#kh-find: 読み上げの名前とプレースホルダーは「氏名で探す」（.sr の要素を増やさず aria-label で付ける。見えない
//    通知の領域はパネルの 1 つだけ）。入力欄は React で値を持たない（描き直さず、焦点と文字の位置を保つ）。日本語の変換中
//    （compositionstart〜compositionend）は検索語を変えず、変換が終わったときと、変換中でない入力のときに検索語にする。検索は
//    filterCandidates（半角・全角の空白を除いた部分一致。大文字小文字はそのまま）。
// 4. 候補の一覧 .pk-list（role="radiogroup"、読み上げの名前「組み合わせる受験」）: 候補の行は button.pk-row（role="radio"、
//    aria-checked。選んだ行は .on）。Tab で移り、Enter・Space か押して選ぶ（矢印のキーの操作は足さない）。中は、読み上げないラジオの
//    丸 .rd、氏名 .pn（空なら「（氏名なし）」）、札 .pr「この結果より後／前」、氏名が今回と違えば札 .pr.ng「氏名が違います」、右端に
//    「{受験日} 受験」.pd（同じ日が今回と候補の中に 2 つ以上あれば時刻を付ける）。選んだ候補は、検索で一覧から消えても resultId で保つ。
// 5. 候補を選んだとき（§2.10.3）: 確認の枠 .pk-cf に「この組み合わせで比較します」と前回・今回の 2 行（confirmPairOf。今回より後の候補
//    なら 前回 = 今回・今回 = 候補。札「前回」「今回」・氏名・「{受験日} 受験」（2 つが同じ日なら時刻）・いま開いている側に札「いま
//    開いている結果」）、後の候補なら注記「レポートは、新しいほうの受験（{候補の YYYY年M月D日}）のページで作成します。」。氏名が違えば、
//    確認の枠の下に警告（LongitudinalWarn。太字は「同じ人の受験か」）。
// 6. 主ボタン「この組み合わせで決定する」（候補を選ぶまでと、決定の処理中は押せない。処理中は「決定しています…」）、補足、決定の
//    エラー（.err。role="alert"）、文字のリンク「← 戻る」（onBack）。焦点のある主ボタンを押したら、押せなくなる前に、この画面の見出しへ
//    焦点を移す（preventScroll。押せなくなったボタンの焦点は body に落ち、押せるように戻っても戻らないため。成功したらパネルが新しい
//    画面の見出しへ移し、失敗したら見出しのまま。生成ボタンが消えるときにタブへ移す 11-6 §2.3.2 と同じ考え方）。
// 決定（§2.10.4）: POST …/longitudinal/link（linkLongitudinal）。成功は onLinked(応答)（パネルが状態を置き換え、画面を閉じ、読み上げと
// 焦点を行う）。処理中に画面を閉じた後に届いた成功も onLinked に渡す（失敗は、閉じた後なら何もしない）。失敗は linkFailureOf で分ける:
// 409・404 と 422（本文が正しくない。表に無いので同じ扱い）は「この受験は、すでに別の受験と
// 組み合わされています。選び直してください。」を出し、選択を空にして候補を読み直す（検索語は残す）。通信の失敗（status 0）と 500 以上
// （503 を含む）と表に無いそのほかは「反映に時間がかかっています。ページを再読み込みしてください。」を出し、選択はそのまま。401・403 は
// 管理画面の共通の扱い（adminFetch がログイン画面か再読み込みに移る。06 §10.4）で、文は出さない。
// 文字は React の文字としてだけ描く（K-31 ⑤。§2.13）
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

import { LongitudinalWarn } from "./LongitudinalReady";
import { SparkIcon } from "@/components/admin/result/ai/ai-icons";
import { formatYmd } from "@/lib/presentation/longitudinal-calc";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";
import {
  confirmPairOf,
  filterCandidates,
  formatExamDate,
  hereText,
  nameOrNone,
  shortName,
} from "@/lib/presentation/longitudinal-view";
import type { LongitudinalAiDto } from "@/lib/services/dto/ai";
import type { LongitudinalCandidateDto } from "@/lib/services/dto/longitudinal";
import {
  AdminApiError,
  fetchLongitudinalCandidates,
  linkLongitudinal,
} from "@/lib/utils/admin-api";

/** 候補の読み込みの状態（読み込み中・失敗・読み込んだ候補。候補は §2.10.2 の順） */
export type LongitudinalPickLoad =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "loaded"; readonly candidates: readonly LongitudinalCandidateDto[] };

/** 決定の失敗の扱い: 選び直し（conflict）・時間がかかっている（slow）・管理画面の共通の扱い（session） */
export type LongitudinalLinkFailure = "conflict" | "slow" | "session";

/**
 * 決定の失敗の分け方（11-7 §2.10.4 の表）。409 LONGITUDINAL_LINK_CONFLICT と 404（候補が見えなくなった・削除された）と、表に無い
 * 422（本文が正しくない）は conflict。401・403 は session（adminFetch が画面を移す）。通信の失敗（status 0）・500 以上と、表に無い
 * そのほかは slow
 */
export function linkFailureOf(error: unknown): LongitudinalLinkFailure {
  if (error instanceof AdminApiError) {
    if (error.status === 409 || error.status === 404 || error.status === 422) return "conflict";
    if (error.status === 401 || error.status === 403) return "session";
  }
  return "slow";
}

/** 検索欄（値は React で持たない。日本語の変換中は検索語を変えない。§2.10.1） */
function PickFind(props: { readonly onQuery: (query: string) => void }) {
  const composing = useRef(false);
  return (
    <input
      id="kh-find"
      className="pk-find"
      type="text"
      aria-label={KH_TEXTS.pickFind}
      placeholder={KH_TEXTS.pickFind}
      defaultValue=""
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={(event) => {
        composing.current = false;
        props.onQuery(event.currentTarget.value);
      }}
      onChange={(event) => {
        if (!composing.current) props.onQuery(event.currentTarget.value);
      }}
    />
  );
}

/**
 * 組み合わせ画面の描画（状態はすべて props で受ける。LongitudinalPick が状態を持って描き、部品の単体テストは状態ごとに描く）
 */
export function LongitudinalPickView(props: {
  /** 今回の受検者の氏名（応答の current.respondentName） */
  readonly respondentName: string;
  /** 今回の受験日（current.submittedAt） */
  readonly submittedAt: string;
  readonly load: LongitudinalPickLoad;
  /** 検索語（入力欄の値。変換中は前の値のまま） */
  readonly query: string;
  /** 選んだ候補の ID（無ければ null） */
  readonly selectedId: string | null;
  /** 決定の処理中か */
  readonly deciding: boolean;
  /** 決定のエラーの文（無ければ null） */
  readonly error: string | null;
  readonly onQuery: (query: string) => void;
  readonly onSelect: (resultId: string) => void;
  readonly onDecide: (event: MouseEvent<HTMLButtonElement>) => void;
  readonly onBack: () => void;
}) {
  const { load } = props;
  const who = shortName(props.respondentName);
  const candidates = load.kind === "loaded" ? load.candidates : [];
  const current = { name: props.respondentName, submittedAt: props.submittedAt };
  const currentDate = new Date(props.submittedAt);
  // 受験日に時刻を付けるかは、今回と読み込んだ候補（検索で絞る前）の中で決める
  const dates = [currentDate, ...candidates.map((candidate) => new Date(candidate.submittedAt))];
  const shown = filterCandidates(candidates, props.query);
  const selected = candidates.find((candidate) => candidate.resultId === props.selectedId) ?? null;
  const pair = selected === null ? null : confirmPairOf(current, selected);

  let list: ReactNode;
  if (load.kind === "loading") list = <div className="pk-0">{KH_TEXTS.loading}</div>;
  else if (load.kind === "failed") list = <div className="pk-0">{KH_TEXTS.loadFailed}</div>;
  else if (shown.length === 0) list = <div className="pk-0">{KH_TEXTS.pickNone}</div>;
  else {
    list = shown.map((candidate) => {
      const on = candidate.resultId === props.selectedId;
      return (
        <button
          key={candidate.resultId}
          type="button"
          role="radio"
          aria-checked={on}
          className={on ? "pk-row on" : "pk-row"}
          onClick={() => props.onSelect(candidate.resultId)}
        >
          <span className="rd" aria-hidden="true" />
          <span className="pn">{nameOrNone(candidate.name)}</span>
          <span className="pr">{candidate.later ? KH_TEXTS.later : KH_TEXTS.earlier}</span>
          {candidate.sameName ? null : <span className="pr ng">{KH_TEXTS.nameDiffers}</span>}
          <span className="pd">
            {KH_TEXTS.examOn(formatExamDate(new Date(candidate.submittedAt), dates))}
          </span>
        </button>
      );
    });
  }

  /** 確認の枠の 1 行（前回か今回） */
  const confirmRow = (
    side: { readonly name: string; readonly submittedAt: string },
    isNow: boolean,
  ) => {
    if (pair === null) return null;
    const pairDates = [new Date(pair.prev.submittedAt), new Date(pair.now.submittedAt)];
    const here = isNow ? !pair.hereIsPrev : pair.hereIsPrev;
    return (
      <div className={isNow ? "cf-r is-n" : "cf-r"}>
        <span className="cf-l">{isNow ? KH_TEXTS.now : KH_TEXTS.prev}</span>
        <span className="cf-n">{nameOrNone(side.name)}</span>
        <span className="cf-x">
          <span className="cf-d">
            {KH_TEXTS.examOn(formatExamDate(new Date(side.submittedAt), pairDates))}
          </span>
          {here ? <span className="cf-me">{KH_TEXTS.here}</span> : null}
        </span>
      </div>
    );
  };

  return (
    <div className="card">
      <div className="ih">
        <span className="ih-sp" aria-hidden="true">
          <SparkIcon />
        </span>
        <div>
          <h2 className="ih-t" tabIndex={-1}>
            {KH_TEXTS.pickTitle(who)}
          </h2>
          <p className="ih-s">{KH_TEXTS.pickLead}</p>
        </div>
      </div>
      <div className="pk-here">
        {KH_TEXTS.pickHere}
        <b>{hereText(props.respondentName, formatExamDate(currentDate, dates))}</b>
      </div>
      <PickFind onQuery={props.onQuery} />
      <div className="pk-list" role="radiogroup" aria-label={KH_TEXTS.pickAria}>
        {list}
      </div>
      {selected !== null && pair !== null ? (
        <>
          <div className="pk-cf">
            <div className="cf-k">{KH_TEXTS.confirmHead}</div>
            {confirmRow(pair.prev, false)}
            {confirmRow(pair.now, true)}
            {selected.later ? (
              <div className="cf-note">
                {KH_TEXTS.confirmNewer(formatYmd(new Date(selected.submittedAt)))}
              </div>
            ) : null}
          </div>
          {selected.sameName ? null : <LongitudinalWarn text={KH_TEXTS.nameMismatch} />}
        </>
      ) : null}
      <button
        type="button"
        className="cta"
        disabled={selected === null || props.deciding}
        onClick={props.onDecide}
      >
        {props.deciding ? KH_TEXTS.deciding : KH_TEXTS.decide}
      </button>
      <p className="sub-note">{KH_TEXTS.decideNote}</p>
      {props.error !== null ? (
        <div className="err" role="alert">
          {props.error}
        </div>
      ) : null}
      <button type="button" className="lk" onClick={props.onBack}>
        {KH_TEXTS.back}
      </button>
    </div>
  );
}

export function LongitudinalPick(props: {
  /** 今回の結果の ID（パスの resultId） */
  readonly resultId: string;
  /** 今回の受検者の氏名（応答の current.respondentName） */
  readonly respondentName: string;
  /** 今回の受験日（current.submittedAt） */
  readonly submittedAt: string;
  /** 「← 戻る」（操作の画面を閉じて基本の状態に戻る） */
  readonly onBack: () => void;
  /** 決定の成功（応答は今回の組み合わせた後の経年比較の応答） */
  readonly onLinked: (dto: LongitudinalAiDto) => void;
}) {
  const [load, setLoad] = useState<LongitudinalPickLoad>({ kind: "loading" });
  // 候補を読み直す番号（決定を拒まれたら 1 つ増やす）
  const [loadSeq, setLoadSeq] = useState(0);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 押した直後の描画の前にもう一度押されても、2 回送らない
  const decidingRef = useRef(false);
  const mounted = useRef(true);
  const onLinkedRef = useRef(props.onLinked);
  onLinkedRef.current = props.onLinked;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchLongitudinalCandidates(props.resultId, { signal: controller.signal }).then(
      (dto) => {
        if (!controller.signal.aborted) setLoad({ kind: "loaded", candidates: dto.candidates });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ kind: "failed" });
      },
    );
    return () => controller.abort();
  }, [props.resultId, loadSeq]);

  const decide = async (button: HTMLButtonElement) => {
    const candidate =
      load.kind === "loaded"
        ? (load.candidates.find((item) => item.resultId === selectedId) ?? null)
        : null;
    if (candidate === null || decidingRef.current) return;
    // 押せなくなる前に、焦点をこの画面の見出しへ移す（body に落とさない）
    if (document.activeElement === button) {
      button
        .closest(".card")
        ?.querySelector<HTMLElement>('h2[tabindex="-1"]')
        ?.focus({ preventScroll: true });
    }
    decidingRef.current = true;
    setDeciding(true);
    setError(null);
    try {
      const dto = await linkLongitudinal(props.resultId, candidate.resultId);
      // 処理中に画面を閉じた（「← 戻る」や 1 年経過の帯）後に届いた成功も渡す（サーバは組み合わせを書いたので、パネルの基本の状態を
      // 応答と食い違わせない。§2.10.4 の 1.1 版）
      onLinkedRef.current(dto);
    } catch (caught) {
      if (!mounted.current) return;
      switch (linkFailureOf(caught)) {
        case "conflict":
          setError(KH_TEXTS.linkConflict);
          setSelectedId(null);
          setLoad({ kind: "loading" });
          setLoadSeq((n) => n + 1);
          break;
        case "slow":
          setError(KH_TEXTS.linkSlow);
          break;
        case "session":
          break;
      }
    } finally {
      decidingRef.current = false;
      if (mounted.current) setDeciding(false);
    }
  };

  return (
    <LongitudinalPickView
      respondentName={props.respondentName}
      submittedAt={props.submittedAt}
      load={load}
      query={query}
      selectedId={selectedId}
      deciding={deciding}
      error={error}
      onQuery={setQuery}
      onSelect={setSelectedId}
      onDecide={(event) => void decide(event.currentTarget)}
      onBack={props.onBack}
    />
  );
}
