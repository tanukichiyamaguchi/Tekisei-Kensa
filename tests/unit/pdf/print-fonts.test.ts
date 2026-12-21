// lib/pdf/print-fonts.ts（11-5 §2.5.9 の (1)。印刷用ページが写す範囲を見せる前に読み込む書体）: 同梱の Noto Sans JP の 400・700 と
// Inter の 400〜900 を、それぞれの字で読み込むこと。Noto Sans JP の太さは print.css の @font-face の太さと同じで、印刷用ページの CSS
// （11-5 §3.10 の print.css と、写す範囲に描く 11-4・11-6・11-7 の部品の CSS）の font-weight の値は、どれも Inter の太さ
// （PRINT_INTER_WEIGHTS）にあること（使う太さの Inter を、どれも見せる前に読み込む）。PdfPaginator の待つ順は、この単体テストでは
// 確かめない（DOM を動かさない）
import { describe, expect, it } from "vitest";

import { parseCssRules, readCss } from "../presentation/css-rules";
import { PRINT_FONT_LOADS, PRINT_INTER_WEIGHTS } from "@/lib/pdf/print-fonts";

const PRINT_CSS = "app/(admin)/admin/results/[resultId]/print/print.css";

/** 印刷用ページの CSS（11-5 §3.10 の print.css と、写す範囲に描く 11-4・11-6・11-7 の部品の CSS） */
const PRINT_PAGE_CSS = [
  PRINT_CSS,
  "components/admin/result/result-detail.css",
  "components/admin/result/ai/ai-area.css",
  "components/admin/result/longitudinal/longitudinal.css",
] as const;

/** font-weight の値を数にする（bold は 700、normal は 400。ほかの書き方は NaN） */
function weightOf(value: string): number {
  if (value === "bold") return 700;
  if (value === "normal") return 400;
  return /^\d+$/.test(value) ? Number(value) : Number.NaN;
}

const isFontFace = (selectors: readonly string[]) => selectors.includes("@font-face");

describe("印刷用ページが写す範囲を見せる前に読み込む書体（11-5 §2.5.9 の (1)）", () => {
  it("Noto Sans JP の 400・700 を字「あ」で、Inter の 400〜900 を字「0Aa」（数字と英字）で読み込む", () => {
    expect(PRINT_INTER_WEIGHTS).toEqual([400, 500, 600, 700, 800, 900]);
    expect(PRINT_FONT_LOADS).toEqual([
      ['400 16px "Noto Sans JP"', "あ"],
      ['700 16px "Noto Sans JP"', "あ"],
      ["400 16px Inter", "0Aa"],
      ["500 16px Inter", "0Aa"],
      ["600 16px Inter", "0Aa"],
      ["700 16px Inter", "0Aa"],
      ["800 16px Inter", "0Aa"],
      ["900 16px Inter", "0Aa"],
    ]);
  });

  it("Noto Sans JP の太さは、print.css の @font-face（同梱の Regular・Bold）の太さと同じ", () => {
    const faceWeights = parseCssRules(readCss(PRINT_CSS))
      .filter((rule) => isFontFace(rule.selectors))
      .filter((rule) => rule.declarations.get("font-family") === '"Noto Sans JP"')
      .map((rule) => weightOf(rule.declarations.get("font-weight") ?? ""));
    const loadWeights = PRINT_FONT_LOADS.filter(([font]) => font.endsWith('"Noto Sans JP"')).map(
      ([font]) => weightOf(font.split(" ")[0] ?? ""),
    );
    expect(faceWeights).toEqual([400, 700]);
    expect(loadWeights).toEqual(faceWeights);
  });

  it("印刷用ページの CSS の font-weight の値（bold は 700、normal は 400。@font-face の太さは除く）は、どれも Inter の太さ（PRINT_INTER_WEIGHTS）にある", () => {
    const covered = new Set<number>(PRINT_INTER_WEIGHTS);
    const found = PRINT_PAGE_CSS.flatMap((path) =>
      parseCssRules(readCss(path))
        .filter((rule) => !isFontFace(rule.selectors))
        .flatMap((rule) => {
          const value = rule.declarations.get("font-weight");
          return value === undefined ? [] : [{ path, selector: rule.selectors.join(", "), value }];
        }),
    );
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter(({ value }) => !covered.has(weightOf(value)))).toEqual([]);
  });

  it("同じ CSS の font の一括指定は inherit だけで、太さを書かない（上の font-weight の確かめから漏れる太さが無い）", () => {
    const shorthands = PRINT_PAGE_CSS.flatMap((path) =>
      parseCssRules(readCss(path)).flatMap((rule) => {
        const value = rule.declarations.get("font");
        return value === undefined ? [] : [{ path, selector: rule.selectors.join(", "), value }];
      }),
    );
    expect(shorthands.filter(({ value }) => value !== "inherit")).toEqual([]);
  });
});
