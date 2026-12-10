// PDF 生成の失敗（11-5 §3.4・§3.8）。reason は 500 PDF_GENERATION_FAILED の details.reason と、ログ pdf.export に載る。
// page_ready_timeout は区切りの計算とページの組み立ての待ちの時間切れ（旧 chart_timeout を改名）、pagination_failed は印刷用ページが
// data-print-error を付けたとき
export const PDF_FAILURE_REASONS = [
  "browser_launch_failed",
  "print_page_unavailable",
  "page_ready_timeout",
  "pagination_failed",
  "pdf_timeout",
  "aborted",
] as const;
export type PdfFailureReason = (typeof PDF_FAILURE_REASONS)[number];

/** message に印刷用 URL（トークンを含む）や氏名を載せない */
export class PdfGenerationError extends Error {
  override readonly name = "PdfGenerationError";

  constructor(
    readonly reason: PdfFailureReason,
    message: string,
  ) {
    super(message);
  }
}
