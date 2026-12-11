// ダウンロードのポップアップと作成中・失敗の表示の状態（11-5 §2.4.1・§2.4.4〜§2.4.6）。結果詳細の「ダウンロード」の部品
// （DownloadAction）が持つ状態の移り変わり（nextPdfDownloadState）と、作成中・失敗の表示の見え方（pdfProgressView）の純関数。
// React・DOM に触れない（操作による状態の変わり方を Node の単体テストで確かめる。11-5 §5 冒頭）。文言は持たない（部品が
// pdf-texts.ts の PDF_TEXTS で描く）

/** 作成中・失敗の表示の段階: 応答を待つ間（preparing）・応答が届いて保存する間（saving）・失敗の表示（failed） */
export type PdfProgressPhase = "preparing" | "saving" | "failed";

export interface PdfDownloadUiState {
  readonly popupOpen: boolean; // ダウンロードのポップアップ（§2.4.2）を開いているか
  readonly phase: PdfProgressPhase | null; // 作成中・失敗の表示（§2.4.5・§2.4.6）。null は出していない
}

/** 初め: ポップアップも作成中の表示も出していない */
export const PDF_DOWNLOAD_INITIAL: PdfDownloadUiState = Object.freeze({
  popupOpen: false,
  phase: null,
});

/**
 * 状態を変える出来事: open（見出しの「ダウンロード」を押した）、closePopup（「×」・暗い背景・Esc）、submit（「ダウンロードする」を
 * 押した）、received（応答の PDF が届いた）、saved（保存した）、failed（作成か保存に失敗した）、dismiss（失敗の表示の「閉じる」）
 */
export type PdfDownloadEvent =
  "open" | "closePopup" | "submit" | "received" | "saved" | "failed" | "dismiss";

function uiState(popupOpen: boolean, phase: PdfProgressPhase | null): PdfDownloadUiState {
  return Object.freeze({ popupOpen, phase });
}

/**
 * 状態の移り変わり（§2.4.1・§2.4.4〜§2.4.6）。作成中・失敗の表示の間はポップアップを開かず、「ダウンロードする」も受け付けない
 * （同時に 2 つ作らない。§2.4.4）。当てはまらない組み合わせは、受け取った state をそのまま返す
 * - open: 表示が無いときだけポップアップを開く
 * - closePopup: ポップアップを閉じる
 * - submit: ポップアップを開いていて表示が無いときだけ、ポップアップを閉じて作成中（preparing）にする（§2.4.4 の 1・2）
 * - received: preparing → saving（「保存しています」と棒 100%。§2.4.4 の 4）
 * - saved: saving → 表示を消す（§2.4.4 の 4）
 * - failed: preparing か saving → 失敗の表示（§2.4.4 の 5・§2.4.6）
 * - dismiss: 失敗の表示 → 表示を消す（もう一度ダウンロードできる。§2.4.6）
 */
export function nextPdfDownloadState(
  state: PdfDownloadUiState,
  event: PdfDownloadEvent,
): PdfDownloadUiState {
  switch (event) {
    case "open":
      return state.phase === null && !state.popupOpen ? uiState(true, null) : state;
    case "closePopup":
      return state.popupOpen ? uiState(false, state.phase) : state;
    case "submit":
      return state.popupOpen && state.phase === null ? uiState(false, "preparing") : state;
    case "received":
      return state.phase === "preparing" ? uiState(state.popupOpen, "saving") : state;
    case "saved":
      return state.phase === "saving" ? uiState(state.popupOpen, null) : state;
    case "failed":
      return state.phase === "preparing" || state.phase === "saving"
        ? uiState(state.popupOpen, "failed")
        : state;
    case "dismiss":
      return state.phase === "failed" ? uiState(state.popupOpen, null) : state;
  }
}

/**
 * 作成中・失敗の表示の見え方（§2.4.5・§2.4.6）。failed は失敗の表示（題「PDFの作成に失敗しました」と「閉じる」。回る輪と棒を
 * 出さない）、detail は 2 行目の文（preparing: 準備しています…、saving: 保存しています、failure: 通信状況をご確認のうえ、もう一度
 * お試しください。）、percent は棒の塗りの幅（%。失敗の表示は棒が無いので null）
 */
export interface PdfProgressView {
  readonly failed: boolean;
  readonly detail: "preparing" | "saving" | "failure";
  readonly percent: number | null;
}

const PROGRESS_VIEWS: Readonly<Record<PdfProgressPhase, PdfProgressView>> = Object.freeze({
  preparing: Object.freeze({ failed: false, detail: "preparing", percent: 0 }),
  saving: Object.freeze({ failed: false, detail: "saving", percent: 100 }),
  failed: Object.freeze({ failed: true, detail: "failure", percent: null }),
});

export function pdfProgressView(phase: PdfProgressPhase): PdfProgressView {
  return PROGRESS_VIEWS[phase];
}
