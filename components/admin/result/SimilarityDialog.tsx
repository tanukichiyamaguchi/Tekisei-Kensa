"use client";
// 類似分析のポップアップ（11-5 §2.3・§3.9。参照元定義の HTML J。見た目は別表A の similarity.css で、ここで読み込む。§3.10）。
// components/ui/Dialog の chrome="none" で、dialog 要素（背景の層 .sim-layer）の直下に本体 .sim-dialog を置く。呼ぶ側（SimilarityAction）は
// この部品をいつも描き、open だけを切り替える（閉じたときに「類似分析」のボタンへ焦点を戻すのは Dialog の働きで、部品ごと外すと戻らない）。
// 開いたときの焦点は Dialog の決まりで最初のボタンの「×」。「×」・暗い背景・Esc で閉じる（Dialog の既定。§2.3.1）。
// - 中身 SimilarityContent は、開いている間だけ描く。開くたびに、読み込み中から始めて API を 1 回呼ぶ。閉じたとき・別の人の結果に移った
//   とき（key が本人の結果 ID）は、要求を取り消し、あとから届いた応答も失敗も捨てる。応答は中身の状態にだけ置く（ほかの人の値をブラウザに
//   残さない。§2.3.10）。resultUiMemory に置くのは、入力の 6 つの値と、選んだ相手の結果 ID だけ
// - 本体 SimilarityBody は、応答の状態で置き換える（§2.3.11）。ヘッダー・説明の枠・操作の帯・注記は、どの状態でも出す
// - 書体の CSS は、開いたときに読む（一度読めば、開き直しても読み直さない。読めなかったときは、次に開いたときにまた読む。読み方の理由は
//   similarity-fonts.ts）。読めなくても、文字はほかの書体で出るので、何も知らせない
// 入力の読み方と相手の決め方は similarity-view.ts、文言は similarity-texts.ts にある。氏名は中の部品が React の文字として描く。氏名・16 の
// 値・相手の結果 ID を console に出さない（§2.3.13）
import "./similarity.css";

import { startTransition, useEffect, useId, useRef, useState } from "react";

import { resultUiMemory } from "./result-ui-memory";
import { PairPanel, type SimilarityTraitLabel } from "./similarity/PairPanel";
import { SimilarityControls } from "./similarity/SimilarityControls";
import { SimilarityHero, SimilarityHowto } from "./similarity/SimilarityHero";
import { SimilarRankList } from "./similarity/SimilarRankList";
import { Dialog } from "@/components/ui/Dialog";
import { SIMILARITY_TEXTS } from "@/lib/presentation/similarity-texts";
import {
  similarityLimits,
  similarityListed,
  similarityPartner,
  similarityPickAfterInput,
  traitValues,
  type SimilarityInputs,
} from "@/lib/presentation/similarity-view";
import { similarityPercent } from "@/lib/scoring/similarity";
import type { SimilarityDto } from "@/lib/services/dto/result";
import { fetchSimilarity } from "@/lib/utils/admin-api";

/**
 * 書体の CSS を読む。Next.js の受け口（_N_E_STYLE_LOAD）を、import() を呼ぶ間だけ外す。受け口が無ければ、CSS はページの head の link 要素で
 * 読まれ、画面の移動もほかの操作も待たされない（webpack の読み込みは、呼んだその場で受け口を見る。similarity-fonts.ts）
 */
function loadFonts(): void {
  const host = globalThis as { _N_E_STYLE_LOAD?: unknown };
  const styleLoad = host._N_E_STYLE_LOAD;
  host._N_E_STYLE_LOAD = undefined;
  void import("./similarity-fonts").catch(() => undefined);
  host._N_E_STYLE_LOAD = styleLoad;
}

export function SimilarityDialog({
  open,
  resultId,
  traits,
  onClose,
}: {
  readonly open: boolean;
  /** 本人の結果 ID（結果詳細で開いている受験） */
  readonly resultId: string;
  /** 特性の名前（項目順の 16 件） */
  readonly traits: readonly SimilarityTraitLabel[];
  /** 「×」・暗い背景・Esc（呼ぶ側が open を偽にする） */
  readonly onClose: () => void;
}) {
  const titleId = useId();
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // Dialog の効果（showModal と「×」への焦点）は、子なので先に済んでいる。背景の層は、前に閉じたときの位置のまま開くので、先頭に戻す
    frameRef.current?.parentElement?.scrollTo(0, 0);
    startTransition(loadFonts);
  }, [open]);

  return (
    <Dialog chrome="none" open={open} className="sim-layer" labelledBy={titleId} onClose={onClose}>
      <div className="sim-dialog" ref={frameRef}>
        {open ? (
          <SimilarityContent
            key={resultId}
            titleId={titleId}
            resultId={resultId}
            traits={traits}
            onClose={onClose}
          />
        ) : null}
      </div>
    </Dialog>
  );
}

/** 応答の状態（読み込み中・失敗・届いた応答）。失敗は理由を分けない（401・403 の画面の移動は adminFetch がする。§2.3.11） */
export type SimilarityLoad =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "ready"; readonly data: SimilarityDto };

/** 開いている間の中身（応答・入力・選んだ相手を持つ） */
function SimilarityContent(props: {
  /** 題の id（dialog の名前） */
  readonly titleId: string;
  readonly resultId: string;
  readonly traits: readonly SimilarityTraitLabel[];
  readonly onClose: () => void;
}) {
  const { resultId } = props;
  const [load, setLoad] = useState<SimilarityLoad>({ kind: "loading" });
  // 入力と選んだ相手は、保っている値から始め、変えるたびに保つ値も書く（§2.3.10 の「保つ範囲」）
  const [inputs, setInputs] = useState(() => resultUiMemory.similarityInputs);
  const [picked, setPicked] = useState(() => resultUiMemory.similarityPick.get(resultId) ?? null);

  useEffect(() => {
    const controller = new AbortController();
    fetchSimilarity(resultId, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setLoad({ kind: "ready", data });
      },
      () => {
        // 取り消した要求も失敗として届くので、先に signal を見る（例外の種類では分けない）
        if (!controller.signal.aborted) setLoad({ kind: "failed" });
      },
    );
    return () => controller.abort();
  }, [resultId]);

  /** 比べる相手を選ぶ（null は選択を消す。相手は 1 位になる） */
  const pick = (partnerId: string | null) => {
    if (partnerId === null) resultUiMemory.similarityPick.delete(resultId);
    else resultUiMemory.similarityPick.set(resultId, partnerId);
    setPicked(partnerId);
  };
  const change = (patch: Partial<SimilarityInputs>) => {
    const next = { ...inputs, ...patch };
    resultUiMemory.similarityInputs = next;
    setInputs(next);
    pick(similarityPickAfterInput(patch, picked));
  };

  return (
    <div className="sim-root">
      <div className="wrap">
        <SimilarityHero titleId={props.titleId} onClose={props.onClose} />
        <SimilarityHowto />
        <SimilarityControls inputs={inputs} onChange={change} />
        <SimilarityBody
          load={load}
          inputs={inputs}
          picked={picked}
          traits={props.traits}
          onChange={change}
          onPick={pick}
        />
        <p className="note">{SIMILARITY_TEXTS.note}</p>
      </div>
    </div>
  );
}

/** 本体（§2.3.11 の 3 つの表示と、2 列の枠）。描くものは props だけで決まる */
export function SimilarityBody(props: {
  readonly load: SimilarityLoad;
  readonly inputs: SimilarityInputs;
  /** 選んだ相手の結果 ID（選んでいなければ null） */
  readonly picked: string | null;
  readonly traits: readonly SimilarityTraitLabel[];
  readonly onChange: (change: Partial<SimilarityInputs>) => void;
  /** 一覧の人を押した */
  readonly onPick: (resultId: string) => void;
}) {
  const { load, inputs } = props;
  if (load.kind === "loading") {
    return (
      <section className="panel">
        {/* 見出しが無いので、.note.left の上の余白 6px は付けない（§2.3.11） */}
        <p className="note left" style={{ marginTop: 0 }}>
          {SIMILARITY_TEXTS.loading}
        </p>
      </section>
    );
  }
  if (load.kind === "failed") return <MessagePanel {...SIMILARITY_TEXTS.failed} />;

  const { subject, candidates } = load.data;
  const people = candidates.map(({ resultId, name, traits, distance }) => ({
    resultId,
    name,
    traits,
    percent: similarityPercent(distance),
  }));
  const listed = similarityListed(people, inputs.topN);
  const partner = similarityPartner(listed, props.picked);
  if (partner === null) return <MessagePanel {...SIMILARITY_TEXTS.empty} />;

  const others = inputs.showAll ? listed.filter((person) => person !== partner) : [];
  return (
    <div className="main">
      <PairPanel
        traits={props.traits}
        subject={subject}
        partner={partner}
        percent={partner.percent}
        others={others.map((person) => traitValues(person.traits))}
        inputs={inputs}
        onChange={props.onChange}
      />
      <SimilarRankList
        listed={listed}
        subjectTraits={subject.traits}
        partnerId={partner.resultId}
        limits={similarityLimits(inputs.highMin, inputs.midMin)}
        onPick={props.onPick}
      />
    </div>
  );
}

/** 失敗と 0 人の表示（白い枠に、見出しと説明） */
function MessagePanel(props: { readonly heading: string; readonly body: string }) {
  return (
    <section className="panel">
      <h2 className="ttl">{props.heading}</h2>
      <p className="note left">{props.body}</p>
    </section>
  );
}
