"use client";
// 結果詳細の見出しの「ダウンロード」（11-5 §2.4・§3.9。見た目と置き場所は 11-4 §2.3.2 の .rd-btn と丸の中の下向き矢印）。押すとダウンロードの
// ポップアップ（PdfDownloadDialog）を開き、「ダウンロードする」で作成中の表示（PdfProgressOverlay）を出して PDF を作り、保存する（§2.4.4）。
// ResultDetailPage が headActions.download に入れる（画面の形だけ。印刷の形の見出しの塊は描かない）。
// 描く順（ボタン → ポップアップ → 作成中の表示）は変えない: 「ダウンロードする」で同じ描画のうちにポップアップを閉じて作成中の表示を開くとき、
// Dialog の効果はこの順に走り、ポップアップが閉じてボタンへ焦点を戻してから作成中の表示が開く（作成中の表示が閉じたときに戻る先がボタンになる）。
// ポップアップと作成中の表示はいつも描き、open・phase だけを切り替える（部品ごと外すと、閉じたときにボタンへ焦点が戻らない。§2.4.1）。
// 状態の移り変わりは pdf-download-view.ts の nextPdfDownloadState（作成中・失敗の間は開く・作るを受け付けない）。ポップアップの選択は
// resultUiMemory.pdfMode に書き、開くたびにそこから選び直す（ブラウザのタブでページを読み込んでいる間、別の人の結果に移っても保つ。§2.4.1）。
// PDF の要求（§2.4.4 の 3）: 選んだ mode、比較組織は比較の状態の scope（未選択だけ null。読み込み中・失敗・0 人でも付ける。比較の状態は
// URL の scope・teamCode から作られる）、画面の状態は useResultViewState() の今の値（downloadPdf が encodeResultViewState でクエリにする）、
// 応答の見出しのファイル名が読めないときの名前は pdfFilename(氏名, mode)（§2.6）。同時に 2 つ作らない（作っている間の 2 つ目の押下は弾く）。
// 成功: 「保存しています」と棒 100% を描き、そのフレームが画面に出てから（afterNextPaint）保存し、表示を消す。失敗: 理由によらず失敗の表示
// （401・403 は downloadPdf の中の adminRequest がログイン画面へ移す・読み込み直す）。ポップアップと作成中・失敗の表示をすべて閉じたあと
// （「×」・Esc・背景・保存した・失敗の「閉じる」）は「ダウンロード」のボタンにも焦点を移す（Dialog の焦点の戻しに加えた守り。マウスで
// 押してもボタンに焦点を移さないブラウザでは、Dialog が戻す先が body になる）。氏名とファイル名をログに出さず、console に何も出さない。
// CSS: pdf-download.css（別表C）はここで読み込む（§3.10）。.dl-root h2 は admin.css の .admin-root h2 と詳細度が同じで、管理画面の layout が
// 読み込む admin.css より後に読み込まれて勝つ前提（計算された値は E2E の M7-compare-39 で確かめる）
import "./pdf-download.css";

import { useEffect, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { useComparison } from "./ComparisonProvider";
import { PdfDownloadDialog } from "./PdfDownloadDialog";
import { PdfProgressOverlay } from "./PdfProgressOverlay";
import { ResultIcon } from "./result-icons";
import { resultUiMemory } from "./result-ui-memory";
import { useResultViewState } from "./ResultViewStateContext";
import { pdfFilename } from "@/lib/pdf/filename";
import type { PdfMode } from "@/lib/pdf/visibility";
import { nextPdfDownloadState, PDF_DOWNLOAD_INITIAL } from "@/lib/presentation/pdf-download-view";
import { RESULT_DETAIL_TEXTS } from "@/lib/presentation/result-detail-texts";
import { downloadPdf } from "@/lib/utils/admin-api";

/** 応答の PDF をファイルとして保存する（a 要素の download） */
function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  // ダウンロードの開始後に解放する
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * 描き替えたフレームが画面に出るまで待つ（requestAnimationFrame を 2 回。1 回目の続きはそのフレームの描画の前に動くので、次のフレームまで
 * 待つ）。見えていないタブ（裏のタブ・最小化）では requestAnimationFrame が呼ばれないので、見えていないときは待たず、待っている間に
 * 見えなくなったときはそこで待ちを終える（保存を止めない）
 */
function afterNextPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (document.visibilityState === "hidden") {
      resolve();
      return;
    }
    const done = () => {
      document.removeEventListener("visibilitychange", done);
      resolve();
    };
    document.addEventListener("visibilitychange", done);
    requestAnimationFrame(() => requestAnimationFrame(done));
  });
}

export function DownloadAction(props: {
  readonly resultId: string;
  /** 受検者の氏名（応答の見出しが読めないときのファイル名に使う。ログに出さない） */
  readonly name: string;
}) {
  const comparison = useComparison();
  const viewState = useResultViewState();
  const [ui, dispatch] = useReducer(nextPdfDownloadState, PDF_DOWNLOAD_INITIAL);
  const [mode, setMode] = useState<PdfMode>(() => resultUiMemory.pdfMode);
  const buttonRef = useRef<HTMLButtonElement>(null);
  /** PDF を作っている間（2 つ目の「ダウンロードする」を弾く） */
  const working = useRef(false);
  /** ポップアップか作成中・失敗の表示を出していたか */
  const wasShowing = useRef(false);

  useEffect(() => {
    // ポップアップと作成中・失敗の表示をすべて閉じたあとは「ダウンロード」のボタンへ焦点を移す（Dialog が閉じて焦点を戻した後に走る。
    // §2.4.1・§2.4.4 の 4・§2.4.6）。「ダウンロードする」でポップアップを閉じて作成中の表示を出すときは、出したままなので移さない
    const showing = ui.popupOpen || ui.phase !== null;
    if (wasShowing.current && !showing) buttonRef.current?.focus();
    wasShowing.current = showing;
  }, [ui.popupOpen, ui.phase]);

  const open = () => {
    setMode(resultUiMemory.pdfMode);
    dispatch("open");
  };

  const changeMode = (next: PdfMode) => {
    resultUiMemory.pdfMode = next;
    setMode(next);
  };

  const submit = async () => {
    if (working.current) return;
    working.current = true;
    dispatch("submit");
    try {
      const pdf = await downloadPdf(props.resultId, {
        mode,
        scope: comparison.kind === "none" ? null : comparison.scope,
        view: viewState,
        fallbackFilename: pdfFilename(props.name, mode),
      });
      // 「保存しています」と棒 100% を描き、そのフレームが画面に出てから保存する（§2.4.4 の 4）。表示を消すときは、描き替えと dialog を
      // 閉じる Dialog の効果を次の描画の前にまとめて済ませる（作成中の表示は出していない間は初めの見え方で描くので、閉じる前の画面に
      // 初めの見え方が出ないように）
      flushSync(() => dispatch("received"));
      await afterNextPaint();
      saveBlob(pdf.blob, pdf.filename);
      flushSync(() => dispatch("saved"));
    } catch {
      dispatch("failed");
    } finally {
      working.current = false;
    }
  };

  return (
    <>
      <button ref={buttonRef} type="button" className="rd-btn" onClick={open}>
        <ResultIcon name="download" />
        {RESULT_DETAIL_TEXTS.download}
      </button>
      <PdfDownloadDialog
        open={ui.popupOpen}
        mode={mode}
        busy={ui.phase !== null}
        onModeChange={changeMode}
        onSubmit={() => void submit()}
        onClose={() => dispatch("closePopup")}
      />
      <PdfProgressOverlay phase={ui.phase} onClose={() => dispatch("dismiss")} />
    </>
  );
}
