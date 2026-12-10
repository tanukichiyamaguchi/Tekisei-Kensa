// lib/presentation/pdf-texts.ts の PDF_TEXTS（11-5 §2.7。ID なし）: §2.7 の表の pdf-texts.ts の行（19 の文を「／」で区切ったもの）を
// 読み、同じ並びの 19 の値と比べる（「（読み上げの名前）」は仕様書の注記で、文言に含めない）。PDF_TEXTS の文はこの 19 だけで、どの
// 階層も凍結されていること。「準備しています…」の末尾が 3 点リーダー 1 字（U+2026。§2.7）であること
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { PDF_TEXTS } from "@/lib/presentation/pdf-texts";

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-5_比較・類似分析・PDF.md", import.meta.url),
  ),
  "utf8",
);

/** 読み上げの名前を示す仕様書の注記 */
const ARIA_NOTE = "（読み上げの名前）";

/** §2.7 の表の pdf-texts.ts の行の文（注記を除いた 19 の文）と、注記の付いた文の位置 */
const SPEC_ROW = (() => {
  const m = /^\| `lib\/presentation\/pdf-texts\.ts`（新設） \| (.+) \|$/m.exec(SPEC);
  if (m === null) throw new Error("§2.7 の表に pdf-texts.ts の行が無い");
  const cells = m[1]!.split("／");
  return {
    texts: cells.map((cell) =>
      cell.endsWith(ARIA_NOTE) ? cell.slice(0, -ARIA_NOTE.length) : cell,
    ),
    ariaIndexes: cells.flatMap((cell, i) => (cell.endsWith(ARIA_NOTE) ? [i] : [])),
  };
})();

/** PDF_TEXTS の 19 の値（§2.7 の行の並び） */
const IN_SPEC_ORDER = [
  PDF_TEXTS.dialog.title,
  PDF_TEXTS.dialog.lead,
  PDF_TEXTS.dialog.optionsLabel, // 読み上げの名前
  PDF_TEXTS.dialog.options.full.title,
  PDF_TEXTS.dialog.options.full.description,
  PDF_TEXTS.dialog.options.restricted.title,
  PDF_TEXTS.dialog.options.restricted.description,
  PDF_TEXTS.dialog.submit,
  PDF_TEXTS.dialog.note,
  PDF_TEXTS.dialog.closeLabel, // 読み上げの名前
  PDF_TEXTS.progress.title,
  PDF_TEXTS.progress.preparing,
  PDF_TEXTS.progress.saving,
  PDF_TEXTS.failure.title,
  PDF_TEXTS.failure.detail,
  PDF_TEXTS.failure.close,
  PDF_TEXTS.filename.suffix,
  PDF_TEXTS.filename.restricted,
  PDF_TEXTS.filename.fallback,
];

/** オブジェクトの葉の文字（深さ優先） */
function leaves(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return Object.values(value as Record<string, unknown>).flatMap(leaves);
}

/** オブジェクトと、その中のオブジェクトがすべて凍結されているか */
function deeplyFrozen(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return true;
  return Object.isFrozen(value) && Object.values(value).every(deeplyFrozen);
}

describe("PDF_TEXTS（11-5 §2.7）", () => {
  it("§2.7 の表の 19 の文と、同じ並びで同じ値（読み上げの名前は「出力する内容」と「閉じる」）", () => {
    expect(SPEC_ROW.texts).toHaveLength(19);
    expect(IN_SPEC_ORDER).toEqual(SPEC_ROW.texts);
    expect(SPEC_ROW.ariaIndexes).toEqual([2, 9]);
  });

  it("文はこの 19 だけで、どの階層も凍結されている", () => {
    expect(leaves(PDF_TEXTS).sort()).toEqual([...IN_SPEC_ORDER].sort());
    expect(deeplyFrozen(PDF_TEXTS)).toBe(true);
  });

  it("「準備しています…」の末尾は 3 点リーダー 1 字（U+2026）で、ピリオドを並べた形でない", () => {
    expect(PDF_TEXTS.progress.preparing).toBe("準備しています\u2026");
    expect([...PDF_TEXTS.progress.preparing].at(-1)).toBe("\u2026");
    expect(PDF_TEXTS.progress.preparing).not.toContain(".");
  });
});
