"use client";
// 作成中・失敗の表示（11-5 §2.4.5・§2.4.6。見た目は別表C の .dl-progress）。components/ui/Dialog の chrome="none" で dialog 要素を showModal で
// 開いて画面全体を覆い、Esc と背景では閉じない（同時に 2 つ作らない。§2.4.4）。phase が null の間は閉じる。preparing・saving は作成中の表示
// （回る輪・「PDFを作成しています」・進み具合の文・棒）、failed は失敗の表示（「PDFの作成に失敗しました」・説明・「閉じる」。輪と棒を出さない）で、
// 見え方は pdf-download-view.ts の pdfProgressView、文言は pdf-texts.ts の PDF_TEXTS（§2.7）。閉じている間は作成中の初めの見え方で描いておく
// （開いたときに中身が替わらない）。箱に role="status" を付けず、dialog の名前を見出し（.t1）、説明を進み具合の文（.t2）にし、文の変化は
// aria-live="polite" で伝える（§2.4.5）。呼ぶ側（DownloadAction）はこの部品をいつも描き、phase だけを替える（閉じたときに「ダウンロード」の
// ボタンへ焦点を戻すのは Dialog の働き）。失敗に替わったら「閉じる」へ焦点を移す（dialog は開いたままなので、Dialog の焦点の移しは走らない。
// §2.4.6）。失敗の理由は出さず、console にも何も出さない（理由はサーバのログ pdf.export に残る）
import { useEffect, useId, useRef } from "react";

import { Dialog } from "@/components/ui/Dialog";
import { popupOpened } from "@/components/ui/repeated-presses";
import {
  pdfProgressView,
  type PdfProgressPhase,
  type PdfProgressView,
} from "@/lib/presentation/pdf-download-view";
import { PDF_TEXTS } from "@/lib/presentation/pdf-texts";

/** 2 行目の文（作成中の進み具合と、失敗の説明） */
const DETAIL_TEXTS: Readonly<Record<PdfProgressView["detail"], string>> = {
  preparing: PDF_TEXTS.progress.preparing,
  saving: PDF_TEXTS.progress.saving,
  failure: PDF_TEXTS.failure.detail,
};

export function PdfProgressOverlay(props: {
  /** 表示の段階（null は出さない） */
  readonly phase: PdfProgressPhase | null;
  /** 失敗の表示の「閉じる」 */
  readonly onClose: () => void;
}) {
  const titleId = useId();
  const detailId = useId();
  const okRef = useRef<HTMLButtonElement>(null);
  const view = pdfProgressView(props.phase ?? "preparing");

  useEffect(() => {
    // 失敗の表示に替わったら「閉じる」へ（dialog は開いたまま。§2.4.6）。作成中から Enter を押し続けた分（キーの自動の繰り返し）は、「閉じる」に
    // 効かせない（そのままだと、失敗の知らせを読まないうちに消える。repeated-presses.ts）
    if (!view.failed) return;
    popupOpened(); // 中身を切り替えた
    okRef.current?.focus();
  }, [view.failed]);

  return (
    <Dialog
      chrome="none"
      open={props.phase !== null}
      className="dl-progress"
      labelledBy={titleId}
      describedBy={detailId}
      closeOnEsc={false}
      closeOnBackdrop={false}
      onClose={props.onClose}
    >
      <div className="bx">
        {view.failed ? null : <div className="sp" aria-hidden="true" />}
        <div className="t1" id={titleId}>
          {view.failed ? PDF_TEXTS.failure.title : PDF_TEXTS.progress.title}
        </div>
        <div className="t2" id={detailId} aria-live="polite">
          {DETAIL_TEXTS[view.detail]}
        </div>
        {view.percent === null ? null : (
          <div className="bar" aria-hidden="true">
            <i style={{ width: `${view.percent}%` }} />
          </div>
        )}
        {view.failed ? (
          <button ref={okRef} type="button" className="ok" onClick={props.onClose}>
            {PDF_TEXTS.failure.close}
          </button>
        ) : null}
      </div>
    </Dialog>
  );
}
