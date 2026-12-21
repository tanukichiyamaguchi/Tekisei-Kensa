"use client";
// 印刷用ページの改ページ（11-5 §2.5.7〜§2.5.9・§3.6・§3.9 の PdfPaginator）。何も描かず、描いた直後に 1 回だけ、写す範囲 #pdf-src を
// 測って区切りを計算し、#pdf-pages にページの枠を組み立てて #pdf-src を隠し（hidden 属性。display: none）、html に
// data-print-ready="true" を付ける（lib/pdf/render-result-pdf.ts は、この印が付くのを待ってから page.pdf を呼ぶ。data-print-error なら
// pagination_failed。§3.4）。
// 待つ順（§2.5.9。(1) は 1.2 版）: (1) document.fonts.ready を待ち、同梱の Noto Sans JP の 400・700 と、Inter（数字・英字）の 400〜900
// を読み込む（lib/pdf/print-fonts.ts）。#pdf-src はそれまで隠したまま（PrintResultDocument が hidden で描く）にし、読み込んでから見せ、
// 配置を 1 回読んで document.fonts.ready をもう一度待つ（見せて初めて要る書体。Inter の latin のほかの字の範囲など）。隠すのは、本番の
// Chromium では字体の読み込みより前に描いた日本語が、書体の並びの先頭が system-ui の要素で字形の無いまま写るため（PrintResultDocument の
// 注記）。Inter を読み込んでから見せるのは、Inter は字の範囲ごとに描くときだけ取りに行くので、測ったあとに届くと字幅が変わって区切りが
// ずれるため。(2) #pdf-src の中のすべての img の読み込み（読み込み済み・失敗を含む）、(3) #pdf-src の高さを 300 ミリ秒ごとに測り、直前と
// 同じ値が 4 回続く（最短 1.2 秒）まで。8 秒を過ぎたら、失敗にせずに進む（参照元の「表示が落ち着くまで待つ」）。
// 区切り（§2.5.7）: 7 つのセクション（PDF_SECTION_IDS）の位置と、画面の状態のたたみ方（folded）から強制の区切りを求め（たたんでいる
// セクションの前と、非表示の PDF（skipOverview）の概要の前には入れない。K-46・K-47）、印を測り（pdf-pagination-dom.ts）、区切りと
// ページの切り出しを lib/pdf/page-breaks.ts で計算する。ページを組み立てたら、写しの中のすべての img を待ち、描画を 2 フレーム待ってから
// 印を付ける。途中の例外は html に data-print-error="pagination" を付ける（console には出さない）。
// 組み立てを始めるたびに、#pdf-src を隠し、#pdf-pages の中身・html の 2 つの印を外してから待ち始める（開発の StrictMode で effect が
// 2 回走るとき。本番の build では 1 回）。effect を片付けたあとは、何も変えない
import { useEffect } from "react";

import { buildPdfPages, measureBreakMarks } from "./pdf-pagination-dom";
import { PDF_PAGE_BOX_HEIGHT_PX, PDF_PAGE_HEIGHT_PX, PDF_SECTION_IDS } from "@/lib/pdf/layout";
import { computeCutPoints, forcedBreakPositions, pageSlices } from "@/lib/pdf/page-breaks";
import { PRINT_FONT_LOADS } from "@/lib/pdf/print-fonts";
import type { ResultSectionId } from "@/lib/presentation/result-view-state";

/** 写す範囲の高さを測る間隔・続けて同じなら進む回数・待つ上限（§2.5.9） */
const SETTLE_INTERVAL_MS = 300;
const SETTLE_REPEATS = 4;
const SETTLE_LIMIT_MS = 8_000;

const READY_ATTRIBUTE = "data-print-ready";
const ERROR_ATTRIBUTE = "data-print-error";

interface PaginationRun {
  cancelled: boolean;
}

const delay = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** root の中のすべての img が、読み込み済みか失敗になるまで待つ */
function imagesSettled(root: ParentNode): Promise<unknown> {
  return Promise.all(
    Array.from(root.querySelectorAll("img"), (img) =>
      img.complete
        ? undefined
        : new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          }),
    ),
  );
}

/** 高さが直前と同じ値で SETTLE_REPEATS 回続くまで待つ。SETTLE_LIMIT_MS を過ぎたら待つのをやめる（失敗にしない） */
async function heightSettled(source: HTMLElement, run: PaginationRun): Promise<void> {
  const deadline = performance.now() + SETTLE_LIMIT_MS;
  let previous = source.getBoundingClientRect().height;
  let repeats = 0;
  while (repeats < SETTLE_REPEATS && performance.now() < deadline) {
    await delay(SETTLE_INTERVAL_MS);
    if (run.cancelled) return;
    const height = source.getBoundingClientRect().height;
    repeats = height === previous ? repeats + 1 : 0;
    previous = height;
  }
}

async function paginate(
  folded: readonly ResultSectionId[],
  skipOverview: boolean,
  run: PaginationRun,
): Promise<void> {
  const html = document.documentElement;
  try {
    const source = document.getElementById("pdf-src");
    const target = document.getElementById("pdf-pages");
    if (source === null || target === null) throw new Error("#pdf-src か #pdf-pages がありません");
    // やり直しの片付け（字体を読み込むまで #pdf-src は隠しておく）
    source.hidden = true;
    target.replaceChildren();
    html.removeAttribute(READY_ATTRIBUTE);
    html.removeAttribute(ERROR_ATTRIBUTE);

    // (1) 字体。同梱の Noto Sans JP と Inter を読み込んでから写す範囲を見せ、見せて初めて要る書体も待つ
    await document.fonts.ready;
    await Promise.all(PRINT_FONT_LOADS.map(([font, text]) => document.fonts.load(font, text)));
    if (run.cancelled) return;
    source.hidden = false;
    source.getBoundingClientRect(); // 配置を決めて、見せた字が要る書体の読み込みを始めさせる
    await document.fonts.ready;
    if (run.cancelled) return;
    // (2) 画像
    await imagesSettled(source);
    if (run.cancelled) return;
    // (3) 高さの安定
    await heightSettled(source, run);
    if (run.cancelled) return;

    // 区切りの計算（§2.5.7）
    const sourceTop = source.getBoundingClientRect().top;
    const sections = PDF_SECTION_IDS.map((id) => {
      const rect = source.querySelector(`#${id}`)?.getBoundingClientRect();
      return {
        id,
        top: rect === undefined ? 0 : rect.top - sourceTop,
        height: rect?.height ?? 0,
        folded: folded.includes(id),
      };
    });
    const forced = forcedBreakPositions(sections, { skipOverview });
    const marks = measureBreakMarks(source, PDF_PAGE_HEIGHT_PX, forced);
    const cuts = computeCutPoints(marks, PDF_PAGE_HEIGHT_PX);
    // ページの組み立て（§2.5.8）。測り終えた #pdf-src は隠す
    buildPdfPages(source, target, pageSlices(cuts, PDF_PAGE_BOX_HEIGHT_PX));
    source.hidden = true;

    // 写しの画像と、描画の 2 フレーム
    await imagesSettled(target);
    await nextFrame();
    await nextFrame();
    if (run.cancelled) return;
    html.setAttribute(READY_ATTRIBUTE, "true");
  } catch {
    if (!run.cancelled) html.setAttribute(ERROR_ATTRIBUTE, "pagination");
  }
}

export function PdfPaginator(props: {
  /** たたんでいるセクション（画面の状態の folded。その前では改ページしない。K-46） */
  readonly folded: readonly ResultSectionId[];
  /** 非表示の PDF（概要の前で改ページしない。K-47） */
  readonly skipOverview: boolean;
}) {
  useEffect(() => {
    const run: PaginationRun = { cancelled: false };
    void paginate(props.folded, props.skipOverview, run);
    return () => {
      run.cancelled = true;
    };
    // 描いた直後に 1 回だけ（印刷用ページの props は変わらない）
  }, []);
  return null;
}
