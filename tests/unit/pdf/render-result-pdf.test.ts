// M7-compare-17（11-5 §5.1。U-17 を改めた）: lib/pdf/render-result-pdf.ts。launchBrowser を vi.mock で差し替える（11-5 §3.4）。
// ビューポート（幅 1200・高さ 1750・deviceScaleFactor 2）、開く前の emulateMediaType("print")、組み立ての終わりの印
// （data-print-ready か data-print-error）の待ちと、page.pdf の引数（A4・余白 10mm・printBackground・preferCSSPageSize・縮尺 0.598・
// ヘッダーとフッターなし・20 秒）。印刷用ページの html の属性は、渡された関数をそのまま実行して見立てる（data-print-error →
// pagination_failed、どちらの印も付かない → page_ready_timeout）。どの場合も browser.close が 1 回（中断を除く）で、ログと例外の
// message に URL（トークン）を出さない
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PdfGenerationError } from "@/lib/pdf/errors";
import type { RenderResultPdfArgs } from "@/lib/pdf/types";

vi.mock("@/lib/pdf/browser", () => ({ launchBrowser: vi.fn() }));
vi.mock("@/lib/pdf/protection-bypass", () => ({ protectionBypassHeaders: () => ({}) }));

const { launchBrowser } = await import("@/lib/pdf/browser");
const { renderResultPdf, PRINT_SETTLED_SELECTOR } = await import("@/lib/pdf/render-result-pdf");

const PDF_BYTES = Buffer.from(
  "%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n2 0 obj << /Type /Pages >> endobj",
);
const TOKEN = "secret-token.signature";

interface FakeOptions {
  readonly status?: number;
  readonly waitFails?: boolean;
  /** 印刷用ページの html の data-print-error の値（付けないときは null） */
  readonly printError?: string | null;
  readonly pdfFails?: boolean;
  readonly gotoHangs?: boolean;
}

function fakeBrowser(options: FakeOptions = {}) {
  // puppeteer はブラウザを閉じると進行中のナビゲーションを失敗させる
  let rejectPending: (error: Error) => void = () => undefined;
  const closed = new Promise<never>((_resolve, reject) => {
    rejectPending = reject;
  });
  closed.catch(() => undefined);
  /** 印刷用ページの html（PdfPaginator が付ける属性。失敗のときは data-print-error だけ、成功のときは data-print-ready だけ） */
  const printError = options.printError ?? null;
  const html = {
    getAttribute: (name: string): string | null => {
      if (name === "data-print-error") return printError;
      return name === "data-print-ready" && printError === null ? "true" : null;
    },
  };
  const page = {
    setViewport: vi.fn(async () => undefined),
    setExtraHTTPHeaders: vi.fn(async () => undefined),
    emulateMediaType: vi.fn(async () => undefined),
    goto: vi.fn(async () => {
      if (options.gotoHangs) await closed;
      return { ok: () => (options.status ?? 200) < 400, status: () => options.status ?? 200 };
    }),
    waitForSelector: vi.fn(async () => {
      if (options.waitFails) throw new Error("Waiting for selector timed out");
      return {};
    }),
    // ページの中で実行される関数を、html の属性を見立てた document でそのまま実行する
    evaluate: vi.fn(async (fn: () => unknown) => {
      vi.stubGlobal("document", { documentElement: html });
      try {
        return fn();
      } finally {
        vi.unstubAllGlobals();
      }
    }),
    pdf: vi.fn(async () => {
      if (options.pdfFails) throw new Error("Timed out after 20000 ms");
      return PDF_BYTES;
    }),
  };
  const browser = {
    newPage: vi.fn(async () => page),
    close: vi.fn(async () => {
      rejectPending(new Error("Navigating frame was detached"));
    }),
  };
  vi.mocked(launchBrowser).mockResolvedValue(browser as never);
  return { browser, page };
}

const args = (overrides: Partial<RenderResultPdfArgs> = {}): RenderResultPdfArgs => ({
  origin: "http://localhost:3000",
  resultId: "Res1",
  mode: "full",
  scope: { kind: "organization" },
  token: TOKEN,
  ...overrides,
});

async function failure(promise: Promise<unknown>): Promise<PdfGenerationError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(PdfGenerationError);
    return error as PdfGenerationError;
  }
  throw new Error("例外が投げられませんでした");
}

const logged: string[] = [];
beforeEach(() => {
  logged.length = 0;
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...a: unknown[]) => {
      logged.push(a.map(String).join(" "));
    });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.mocked(launchBrowser).mockReset();
});

/** 失敗の理由・browser.close が 1 回・例外の message とログに URL（トークン）が無い */
async function expectFailure(
  browser: { readonly close: ReturnType<typeof vi.fn> },
  reason: PdfGenerationError["reason"],
): Promise<PdfGenerationError> {
  const error = await failure(renderResultPdf(args()));
  expect(error.reason).toBe(reason);
  expect(error.message).not.toContain(TOKEN);
  expect(error.message).not.toContain("http");
  expect(browser.close).toHaveBeenCalledTimes(1);
  expect(logged.join("\n")).not.toContain(TOKEN);
  return error;
}

describe("M7-compare-17 renderResultPdf（11-5 §3.4）", () => {
  it("成功: ビューポート 1200×1750・倍率 2、開く前に印刷の媒体、組み立ての終わりの印を 20 秒待ち、page.pdf は A4・余白 10mm・縮尺 0.598・ヘッダーなし。browser.close 1 回、URL をログに出さない", async () => {
    const { browser, page } = fakeBrowser();
    const rendered = await renderResultPdf(args());
    expect(Buffer.from(rendered.bytes).toString("latin1").startsWith("%PDF-")).toBe(true);
    expect(rendered.pageCount).toBe(1);
    expect(page.setViewport).toHaveBeenCalledWith({
      width: 1200,
      height: 1750,
      deviceScaleFactor: 2,
    });
    expect(page.emulateMediaType).toHaveBeenCalledTimes(1);
    expect(page.emulateMediaType).toHaveBeenCalledWith("print");
    // 媒体は開く前に設定する（測るときと PDF にするときの見え方をそろえる）
    expect(page.emulateMediaType.mock.invocationCallOrder[0]!).toBeLessThan(
      page.goto.mock.invocationCallOrder[0]!,
    );
    const [url, gotoOptions] = page.goto.mock.calls[0] as unknown as [string, object];
    expect(url).toBe(
      `http://localhost:3000/admin/results/Res1/print?mode=full&scope=organization&token=${TOKEN}`,
    );
    expect(gotoOptions).toEqual({ waitUntil: "networkidle0", timeout: 30_000 });
    expect(PRINT_SETTLED_SELECTOR).toBe('html[data-print-ready="true"], html[data-print-error]');
    expect(page.waitForSelector).toHaveBeenCalledWith(PRINT_SETTLED_SELECTOR, { timeout: 20_000 });
    expect(page.waitForSelector.mock.invocationCallOrder[0]!).toBeLessThan(
      page.pdf.mock.invocationCallOrder[0]!,
    );
    expect(page.pdf).toHaveBeenCalledTimes(1);
    // 指定するのはこの 7 つだけ（tagged などは既定のまま。11-5 §3.4 の表）
    expect((page.pdf.mock.calls[0] as unknown as [Record<string, unknown>])[0]).toEqual({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" },
      scale: 0.598,
      displayHeaderFooter: false,
      timeout: 20_000,
    });
    expect(browser.close).toHaveBeenCalledTimes(1);
    expect(logged.join("\n")).not.toContain(TOKEN);
  });

  it("印刷用ページが data-print-error を付けた → pagination_failed（page.pdf を呼ばない）", async () => {
    const { browser, page } = fakeBrowser({ printError: "pagination" });
    const error = await expectFailure(browser, "pagination_failed");
    expect(error.message).toBe("pagination_failed: data-print-error");
    expect(page.evaluate).toHaveBeenCalledTimes(1);
    expect(page.pdf).not.toHaveBeenCalled();
  });

  it("data-print-ready も data-print-error も付かない → page_ready_timeout（page.pdf を呼ばない）", async () => {
    const { browser, page } = fakeBrowser({ waitFails: true });
    await expectFailure(browser, "page_ready_timeout");
    expect(page.pdf).not.toHaveBeenCalled();
  });

  it("印刷用ページが 500 → print_page_unavailable", async () => {
    const { browser } = fakeBrowser({ status: 500 });
    await expectFailure(browser, "print_page_unavailable");
  });

  it("page.pdf のタイムアウト → pdf_timeout", async () => {
    const { browser } = fakeBrowser({ pdfFails: true });
    await expectFailure(browser, "pdf_timeout");
  });

  it("signal の発火 → aborted（処理中・開始前）", async () => {
    const { browser } = fakeBrowser({ gotoHangs: true });
    const controller = new AbortController();
    const pending = renderResultPdf(args({ signal: controller.signal }));
    setTimeout(() => controller.abort(), 10);
    expect((await failure(pending)).reason).toBe("aborted");
    expect(browser.close).toHaveBeenCalled();

    const aborted = new AbortController();
    aborted.abort();
    vi.mocked(launchBrowser).mockClear();
    expect((await failure(renderResultPdf(args({ signal: aborted.signal })))).reason).toBe(
      "aborted",
    );
    expect(launchBrowser).not.toHaveBeenCalled();
  });

  it("起動失敗 → browser_launch_failed をそのまま返す", async () => {
    vi.mocked(launchBrowser).mockRejectedValue(
      new PdfGenerationError("browser_launch_failed", "PDF_CHROMIUM_EXECUTABLE_PATH is not set"),
    );
    expect((await failure(renderResultPdf(args()))).reason).toBe("browser_launch_failed");
  });
});
