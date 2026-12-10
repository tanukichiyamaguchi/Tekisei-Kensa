// lib/pdf/layout.ts（11-5 §2.5.2・§2.5.7・§3.8）: 用紙・余白・縮尺の定数と、改ページの規則が使う要素の id。縮尺の幅が 190mm に
// 入ること、1 ページの高さと枠の高さ。id は 11-5 §2.5.7 の (2) の 7 つのセクションと (1) の印 8 の行を読んで比べ、セクションの id は
// 結果詳細の RESULT_SECTION_IDS（11-4 §2.1）と同じ並びであること（11-5 §4.4 の (6)）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  PDF_CONTENT_HEIGHT_MM,
  PDF_CONTENT_WIDTH_MM,
  PDF_KEEP_TOGETHER_IDS,
  PDF_LAYOUT_WIDTH_PX,
  PDF_MARGIN_MM,
  PDF_PAGE_BOX_HEIGHT_PX,
  PDF_PAGE_HEIGHT_PX,
  PDF_SCALE,
  PDF_SECTION_IDS,
} from "@/lib/pdf/layout";
import { RESULT_SECTION_IDS } from "@/lib/presentation/result-view-state";

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-5_比較・類似分析・PDF.md", import.meta.url),
  ),
  "utf8",
);

/** start の位置から end の手前まで（仕様書の節を切り出す） */
function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`見つからない: ${start}`);
  return text.slice(from, to);
}

/** 節の中で prefix で始まる行の、`rs-…` の id（書かれた順） */
function idsInLine(section: string, prefix: string): string[] {
  const line = section.split("\n").find((l) => l.startsWith(prefix));
  if (line === undefined) throw new Error(`行が無い: ${prefix}`);
  return [...line.matchAll(/`(rs-[a-z0-9]+)`/g)].map((m) => m[1]!);
}

const SECTION_2_5_7 = between(SPEC, "#### 2.5.7 ", "#### 2.5.8 ");

/** CSS の px（1in = 96px = 25.4mm）→ mm */
const pxToMm = (px: number) => (px * 25.4) / 96;

describe("PDF の用紙・余白・縮尺（11-5 §2.5.2）", () => {
  it("写す範囲の幅 1200px・190 × 277mm（A4 縦 210 × 297mm から上下左右 10mm を除いた大きさ）・縮尺 0.598", () => {
    expect(PDF_LAYOUT_WIDTH_PX).toBe(1200);
    expect(PDF_CONTENT_WIDTH_MM).toBe(190);
    expect(PDF_CONTENT_HEIGHT_MM).toBe(277);
    expect(PDF_MARGIN_MM).toBe(10);
    expect(PDF_CONTENT_WIDTH_MM + PDF_MARGIN_MM * 2).toBe(210);
    expect(PDF_CONTENT_HEIGHT_MM + PDF_MARGIN_MM * 2).toBe(297);
    expect(PDF_SCALE).toBe(0.598);
  });

  it("1 ページの高さは 1200 × 277 ÷ 190 = 1749.47…px、ページの枠の高さはその小数を切り捨てた 1749px（× 0.598 で 276.7mm）", () => {
    expect(PDF_PAGE_HEIGHT_PX).toBeCloseTo(1749.4737, 4);
    expect(PDF_PAGE_BOX_HEIGHT_PX).toBe(1749);
    expect(pxToMm(PDF_PAGE_BOX_HEIGHT_PX * PDF_SCALE)).toBeCloseTo(276.7, 1);
    expect(pxToMm(PDF_PAGE_BOX_HEIGHT_PX * PDF_SCALE)).toBeLessThanOrEqual(PDF_CONTENT_HEIGHT_MM);
  });

  it("縮尺 0.598 で、幅 1200px（717.6px）が 190mm（718.11px）に入る（右に 0.1mm 余る）", () => {
    const scaledWidth = PDF_LAYOUT_WIDTH_PX * PDF_SCALE;
    const contentWidth = (PDF_CONTENT_WIDTH_MM * 96) / 25.4;
    expect(scaledWidth).toBeCloseTo(717.6, 6);
    expect(contentWidth).toBeCloseTo(718.11, 2);
    expect(scaledWidth).toBeLessThanOrEqual(contentWidth);
    expect(PDF_CONTENT_WIDTH_MM - pxToMm(scaledWidth)).toBeCloseTo(0.1, 1);
  });
});

describe("改ページの規則が使う要素の id（11-5 §2.5.7）", () => {
  it("新しいページから始める 7 つのセクションは §2.5.7 の (2) の並びで、結果詳細の RESULT_SECTION_IDS と同じ並び", () => {
    expect(PDF_SECTION_IDS).toEqual(idsInLine(SECTION_2_5_7, "(2) 新しいページから始める位置"));
    expect(PDF_SECTION_IDS).toEqual(RESULT_SECTION_IDS);
  });

  it("ひとまとまり（印 8）の 11 の要素は §2.5.7 の (1) の表の印 8 の行の並び", () => {
    expect(PDF_KEEP_TOGETHER_IDS).toEqual(idsInLine(SECTION_2_5_7, "| 8 ひとまとまり |"));
    expect(PDF_KEEP_TOGETHER_IDS).toHaveLength(11);
  });
});
