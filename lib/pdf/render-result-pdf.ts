// 印刷用ページを Chromium で開いて A4 縦の PDF にする（11-5 §3.4）。幅 1200px・印刷の媒体で開き、印刷用ページが区切りを計算して
// ページを組み立て終えるのを待ち（§2.5.9）、余白 10mm・縮尺 0.598・ヘッダーとフッターなしで page.pdf を呼ぶ
import type { Browser } from "puppeteer-core";

import { launchBrowser } from "./browser";
import { PdfGenerationError, type PdfFailureReason } from "./errors";
import { PDF_LAYOUT_WIDTH_PX, PDF_MARGIN_MM, PDF_SCALE } from "./layout";
import { buildPrintUrl } from "./print-url";
import { protectionBypassHeaders } from "./protection-bypass";
import type { RenderedPdf, RenderResultPdfArgs } from "./types";

export const NAVIGATION_TIMEOUT_MS = 30_000;
/** 区切りの計算とページの組み立ての待ちの上限（時間切れは page_ready_timeout） */
export const PRINT_READY_TIMEOUT_MS = 20_000;
export const PDF_TIMEOUT_MS = 20_000;
/** 印刷用ページ（PdfPaginator）がページを組み立て終えた（data-print-ready="true"）か、失敗した（data-print-error）ことを示す属性 */
export const PRINT_SETTLED_SELECTOR = 'html[data-print-ready="true"], html[data-print-error]';

/** 幅は写す範囲の幅（1200px）、高さ 1750、deviceScaleFactor 2（11-5 §3.4） */
const VIEWPORT = { width: PDF_LAYOUT_WIDTH_PX, height: 1750, deviceScaleFactor: 2 } as const;
/** 上下左右 10mm */
const MARGIN = `${PDF_MARGIN_MM}mm`;

async function step<T>(reason: PdfFailureReason, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof PdfGenerationError) throw error;
    const name = error instanceof Error ? error.constructor.name : typeof error;
    throw new PdfGenerationError(reason, `${reason}: ${name}`);
  }
}

function countPages(bytes: Uint8Array): number | null {
  // PDF のページオブジェクト（/Type /Page）の数。取得できない場合は null
  const text = Buffer.from(bytes).toString("latin1");
  const matches = text.match(/\/Type\s*\/Page(?![s\w])/g);
  return matches ? matches.length : null;
}

export async function renderResultPdf(args: RenderResultPdfArgs): Promise<RenderedPdf> {
  const startedAt = Date.now();
  if (args.signal?.aborted) throw new PdfGenerationError("aborted", "aborted before launch");
  const browser: Browser = await launchBrowser();
  const onAbort = () => {
    void browser.close();
  };
  args.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const run = async (): Promise<RenderedPdf> => {
      const page = await step("print_page_unavailable", () => browser.newPage());
      await step("print_page_unavailable", async () => {
        await page.setViewport(VIEWPORT);
        await page.setExtraHTTPHeaders(protectionBypassHeaders());
        // 開く前に印刷の媒体にする（区切りを測るときと PDF にするときの見え方をそろえる）
        await page.emulateMediaType("print");
      });
      const url = buildPrintUrl(args.origin, args.resultId, args.mode, args.scope, args.token);
      const res = await step("print_page_unavailable", () =>
        page.goto(url, { waitUntil: "networkidle0", timeout: NAVIGATION_TIMEOUT_MS }),
      );
      if (!res || !res.ok()) {
        throw new PdfGenerationError(
          "print_page_unavailable",
          `print page status ${res?.status() ?? "none"}`,
        );
      }
      // 字体・画像・高さの安定は印刷用ページの PdfPaginator が待つ（§2.5.9）。ここではその終わりの印だけを待つ
      await step("page_ready_timeout", async () => {
        await page.waitForSelector(PRINT_SETTLED_SELECTOR, { timeout: PRINT_READY_TIMEOUT_MS });
        const printError = await page.evaluate(() =>
          document.documentElement.getAttribute("data-print-error"),
        );
        if (printError !== null) {
          throw new PdfGenerationError("pagination_failed", "pagination_failed: data-print-error");
        }
      });
      const pdf = await step("pdf_timeout", () =>
        page.pdf({
          format: "A4",
          printBackground: true,
          preferCSSPageSize: true,
          margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
          scale: PDF_SCALE,
          displayHeaderFooter: false,
          timeout: PDF_TIMEOUT_MS,
        }),
      );
      const bytes = new Uint8Array(pdf);
      return { bytes, pageCount: countPages(bytes), elapsedMs: Date.now() - startedAt };
    };
    try {
      return await run();
    } catch (error) {
      // 中断でブラウザを閉じた場合は、途中の段階の失敗ではなく aborted として返す
      if (args.signal?.aborted) throw new PdfGenerationError("aborted", "aborted");
      throw error;
    }
  } finally {
    args.signal?.removeEventListener("abort", onAbort);
    // 関数の再利用時にプロセスを残さない
    await browser.close().catch(() => undefined);
  }
}
