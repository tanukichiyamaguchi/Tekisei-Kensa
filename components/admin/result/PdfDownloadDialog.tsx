"use client";
// ダウンロードのポップアップ「PDFでダウンロード」（11-5 §2.4.1〜§2.4.3。参照元定義の HTML ダウンロード。見た目は別表C の pdf-download.css で、
// DownloadAction が読み込む）。components/ui/Dialog の chrome="none" で、dialog 要素（背景の層 .dl-layer）の直下に本体 .dl-dialog > .dl-root を
// 置き、上から見出しの行（下向きの矢印のアイコンと「PDFでダウンロード」、右端に「×」）・説明・選択肢のカード 2 枚（ラジオ。全画面・非表示）・
// 「ダウンロードする」・注記を描く（§2.4.2）。呼ぶ側（DownloadAction）はこの部品をいつも描き、open だけを切り替える（閉じたときに
// 「ダウンロード」のボタンへ焦点を戻すのは Dialog の働きで、部品ごと外すと戻らない。§2.4.1）。開いたときの焦点は Dialog の決まりで最初の
// ボタンの「×」。「×」・暗い背景・Esc で閉じる（Dialog の既定）。選んでいるカードは input の checked で表し、見た目は別表C の
// .opt:has(input:checked)。カードの label は題と説明を包むので、ラジオの読み上げの名前は題 .ot だけを指し（aria-labelledby）、説明 .od は
// aria-describedby で結ぶ（名前に説明が重ならないように）。busy の間は「ダウンロードする」を押せない（§2.4.4 の 1）。文言は pdf-texts.ts の
// PDF_TEXTS（§2.7）。アイコンは別表C の線（viewBox 0 0 24 24、塗りなし、線は文字の色、端と角は丸。読み上げない）
import { useId } from "react";

import { Dialog } from "@/components/ui/Dialog";
import type { PdfMode } from "@/lib/pdf/visibility";
import { PDF_TEXTS } from "@/lib/presentation/pdf-texts";

/** 選択肢のカードの並び（上が全画面。§2.4.2） */
const MODES: readonly PdfMode[] = ["full", "restricted"];

/** 見出しとボタンの下向きの矢印、「×」の線（別表C） */
const ARROW_PATH = "M12 3v12M7 10l5 5 5-5M5 20h14";
const CROSS_PATH = "M6 6l12 12M18 6L6 18";

/** 別表C の線のアイコン。大きさは入れ物の CSS が決める（見出し 19px・「×」16px・ボタン 19px） */
function LineIcon(props: { readonly path: string; readonly strokeWidth: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={props.strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={props.path} />
    </svg>
  );
}

export function PdfDownloadDialog(props: {
  readonly open: boolean;
  /** 選んでいる選択肢 */
  readonly mode: PdfMode;
  /** 作成中・失敗の表示を出している間（「ダウンロードする」を押せない） */
  readonly busy: boolean;
  readonly onModeChange: (mode: PdfMode) => void;
  /** 「ダウンロードする」 */
  readonly onSubmit: () => void;
  /** 「×」・暗い背景・Esc */
  readonly onClose: () => void;
}) {
  const t = PDF_TEXTS.dialog;
  const titleId = useId();
  const optionId = useId();
  return (
    <Dialog
      chrome="none"
      open={props.open}
      className="dl-layer"
      labelledBy={titleId}
      onClose={props.onClose}
    >
      <div className="dl-dialog">
        <div className="dl-root">
          <div className="hd">
            <h2 id={titleId}>
              <span className="ic" aria-hidden="true">
                <LineIcon path={ARROW_PATH} strokeWidth={2.2} />
              </span>
              {t.title}
            </h2>
            <button type="button" className="x" aria-label={t.closeLabel} onClick={props.onClose}>
              <LineIcon path={CROSS_PATH} strokeWidth={2.6} />
            </button>
          </div>
          <p className="lead">{t.lead}</p>
          <div className="opts" role="radiogroup" aria-label={t.optionsLabel}>
            {MODES.map((mode) => {
              const option = t.options[mode];
              const otId = `${optionId}-${mode}-title`;
              const odId = `${optionId}-${mode}-description`;
              return (
                <label key={mode} className="opt">
                  <input
                    type="radio"
                    name="pdf-mode"
                    value={mode}
                    checked={props.mode === mode}
                    aria-labelledby={otId}
                    aria-describedby={odId}
                    onChange={() => props.onModeChange(mode)}
                  />
                  <span className="rd" aria-hidden="true" />
                  <span>
                    <span className="ot" id={otId}>
                      {option.title}
                    </span>
                    <span className="od" id={odId}>
                      {option.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <button type="button" className="go" disabled={props.busy} onClick={props.onSubmit}>
            <LineIcon path={ARROW_PATH} strokeWidth={2.4} />
            {t.submit}
          </button>
          <p className="ft">{t.note}</p>
        </div>
      </div>
    </Dialog>
  );
}
