// M7-compare-19（11-5 §5.1）のうち状態の変わり方の分: ダウンロードのポップアップと作成中・失敗の表示の状態
// lib/presentation/pdf-download-view.ts（11-5 §2.4.1・§2.4.4〜§2.4.6）。「ダウンロードする」でポップアップが閉じて作成中の表示、
// 応答が届くと「保存しています」と棒 100% の見え方、保存で消える、失敗で失敗の表示の見え方（輪と棒を出さず「閉じる」を出す印）、
// 作成中は開く・作るを受け付けない。見え方の値で部品が描く文言と HTML は pdf-download-components.test.ts、実際のクリックと焦点の
// 移動は E2E（M7-compare-39・43）
import { describe, expect, it } from "vitest";

import {
  nextPdfDownloadState,
  PDF_DOWNLOAD_INITIAL,
  pdfProgressView,
  type PdfDownloadEvent,
  type PdfDownloadUiState,
  type PdfProgressPhase,
} from "@/lib/presentation/pdf-download-view";

const EVENTS: readonly PdfDownloadEvent[] = [
  "open",
  "closePopup",
  "submit",
  "received",
  "saved",
  "failed",
  "dismiss",
];
const PHASES: readonly (PdfProgressPhase | null)[] = [null, "preparing", "saving", "failed"];

const state = (popupOpen: boolean, phase: PdfProgressPhase | null): PdfDownloadUiState => ({
  popupOpen,
  phase,
});

/** 出来事を順に当てた状態の並び（初めの状態を含まない） */
function run(from: PdfDownloadUiState, events: readonly PdfDownloadEvent[]): PdfDownloadUiState[] {
  const states: PdfDownloadUiState[] = [];
  let current = from;
  for (const event of events) {
    current = nextPdfDownloadState(current, event);
    states.push(current);
  }
  return states;
}

describe("M7-compare-19 ダウンロードのポップアップと作成中・失敗の表示の状態（11-5 §2.4.4〜§2.4.6）", () => {
  it("初めはポップアップも作成中の表示も出していない（凍結）", () => {
    expect(PDF_DOWNLOAD_INITIAL).toEqual({ popupOpen: false, phase: null });
    expect(Object.isFrozen(PDF_DOWNLOAD_INITIAL)).toBe(true);
  });

  it("「ダウンロード」で開き、「×」・暗い背景・Esc（closePopup）で閉じる。閉じたあともう一度開ける", () => {
    expect(run(PDF_DOWNLOAD_INITIAL, ["open", "closePopup", "open"])).toEqual([
      state(true, null),
      state(false, null),
      state(true, null),
    ]);
  });

  it("「ダウンロードする」でポップアップが閉じて作成中（preparing）になり、見え方は「準備しています…」の文と棒 0%", () => {
    const opened = nextPdfDownloadState(PDF_DOWNLOAD_INITIAL, "open");
    const preparing = nextPdfDownloadState(opened, "submit");
    expect(preparing).toEqual(state(false, "preparing"));
    expect(pdfProgressView("preparing")).toEqual({
      failed: false,
      detail: "preparing",
      percent: 0,
    });
  });

  it("応答が届くと saving で、見え方は「保存しています」の文と棒 100%。保存したら作成中の表示を消す（もう一度開ける）", () => {
    expect(
      run(PDF_DOWNLOAD_INITIAL, ["open", "submit", "received", "saved", "open"]).slice(2),
    ).toEqual([state(false, "saving"), state(false, null), state(true, null)]);
    expect(pdfProgressView("saving")).toEqual({ failed: false, detail: "saving", percent: 100 });
  });

  it("失敗すると失敗の表示（見え方は失敗の印と説明の文で、棒の幅なし）。応答を待つ間でも保存の間でも同じで、「閉じる」で消える", () => {
    const preparing = run(PDF_DOWNLOAD_INITIAL, ["open", "submit"])[1]!;
    expect(run(preparing, ["failed", "dismiss", "open"])).toEqual([
      state(false, "failed"),
      state(false, null),
      state(true, null),
    ]);
    const saving = nextPdfDownloadState(preparing, "received");
    expect(nextPdfDownloadState(saving, "failed")).toEqual(state(false, "failed"));
    expect(pdfProgressView("failed")).toEqual({ failed: true, detail: "failure", percent: null });
  });

  it("作成中・失敗の表示の間は、開く・「ダウンロードする」を受け付けない（同時に 2 つ作らない。同じ状態を返す）", () => {
    for (const phase of ["preparing", "saving", "failed"] as const) {
      const busy = state(false, phase);
      expect(nextPdfDownloadState(busy, "open"), phase).toBe(busy);
      expect(nextPdfDownloadState(busy, "submit"), phase).toBe(busy);
    }
  });

  it("ポップアップを開いていないときの「ダウンロードする」は受け付けない", () => {
    expect(nextPdfDownloadState(PDF_DOWNLOAD_INITIAL, "submit")).toBe(PDF_DOWNLOAD_INITIAL);
  });

  it("すべての状態と出来事の組み合わせ: 決まった移り変わりのほかは、受け取った状態をそのまま返す", () => {
    /** 決まった移り変わり（ポップアップ・表示 → 出来事 → 次）。ここに無い組み合わせは変わらない */
    const changes = new Map<string, PdfDownloadUiState>([
      ["false null open", state(true, null)],
      ["true null closePopup", state(false, null)],
      ["true null submit", state(false, "preparing")],
      ["false preparing received", state(false, "saving")],
      ["false saving saved", state(false, null)],
      ["false preparing failed", state(false, "failed")],
      ["false saving failed", state(false, "failed")],
      ["false failed dismiss", state(false, null)],
      // 開いたまま作成中の表示になることは無いが、出来事は表示だけを変え、ポップアップの開閉を保つ
      ["true preparing closePopup", state(false, "preparing")],
      ["true saving closePopup", state(false, "saving")],
      ["true failed closePopup", state(false, "failed")],
      ["true preparing received", state(true, "saving")],
      ["true saving saved", state(true, null)],
      ["true preparing failed", state(true, "failed")],
      ["true saving failed", state(true, "failed")],
      ["true failed dismiss", state(true, null)],
    ]);
    let changed = 0;
    for (const popupOpen of [false, true]) {
      for (const phase of PHASES) {
        for (const event of EVENTS) {
          const from = Object.freeze(state(popupOpen, phase));
          const next = nextPdfDownloadState(from, event);
          const key = `${popupOpen} ${phase} ${event}`;
          const expected = changes.get(key);
          if (expected === undefined) {
            expect(next, key).toBe(from);
          } else {
            changed += 1;
            expect(next, key).toEqual(expected);
            expect(Object.isFrozen(next), key).toBe(true);
          }
        }
      }
    }
    expect(changed).toBe(changes.size);
  });

  it("見え方の値は 3 つの段階ごとに決まっている（作成中は棒 0% と 100%、失敗は失敗の印で棒の幅なし。凍結）", () => {
    const views = (["preparing", "saving", "failed"] as const).map(pdfProgressView);
    expect(views.map((view) => [view.failed, view.detail, view.percent])).toEqual([
      [false, "preparing", 0],
      [false, "saving", 100],
      [true, "failure", null],
    ]);
    expect(views.every((view) => Object.isFrozen(view))).toBe(true);
  });
});
