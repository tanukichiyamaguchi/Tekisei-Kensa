// PDF 生成の入出力（11-5 §3.4）。Chromium の設定と待ち時間は render-result-pdf.ts
import type { PdfMode } from "./visibility";
import type { ComparisonScope } from "@/lib/scoring/types";

export interface RenderResultPdfArgs {
  readonly origin: string; // 自分自身の公開オリジン。appBaseUrl()（01 §4.3）の値（07 §9.13）
  readonly resultId: string;
  readonly mode: PdfMode;
  readonly scope: ComparisonScope | null;
  readonly token: string; // issuePdfToken の戻り値（04 §7.2）
  readonly signal?: AbortSignal; // 全体の打ち切り（サービスが 90 秒で発火。11-5 §3.4）
}

export interface RenderedPdf {
  readonly bytes: Uint8Array;
  readonly pageCount: number | null; // 取得できる場合のみ
  readonly elapsedMs: number;
}
