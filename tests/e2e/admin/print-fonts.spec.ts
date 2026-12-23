// 印刷用ページの書体の待ち（11-5 §2.5.9 の (1)。components/pdf/PdfPaginator.tsx・lib/pdf/print-fonts.ts）と、11-8 §5.4 M7-misc-43 のうち
// 「印刷用ページでも Inter が使える」の機械の確かめ（ID なし）。印刷用ページ（07 §9.4、11-5 §3.6）を、PDF を作る Chromium と同じ幅
// 1200px・高さ 1750・印刷の媒体（11-5 §3.4）で、印刷トークンで直接開く（ログインは要らない。トークンの有効は 120 秒なので、開く直前に作る）。
// - 同梱の Inter（11-8 §2.2.2。同じオリジンの /_next/static/media/ の inter-*.woff2）の応答を 2.5 秒遅らせて開き、印 data-print-ready が
//   付いた時点で Inter が読み込み済みで、区切りが遅らせないときと同じことを見る。2.5 秒は高さの安定の待ち（最短 1.2 秒。§2.5.9 の (3)）
//   より長いので、Inter を待たずに測る形では、印が付いた時点で Inter が読み込み中のまま（区切りを Inter の届く前の字幅で測る）になる。
// - 書体の状態と区切り（#pdf-pages のページの数と、各ページの .pdf-shift の上の余白・.pdf-slice の高さ。pdf-pagination-dom.ts の
//   buildPdfPages）は、印が付いたその時に読む（html の属性の変化を MutationObserver で受ける）。印のあとに届いた書体で通らないように。
// - Inter が読み込み済みかは、同梱の Inter の FontFace（その字を unicode-range に含み、その太さのもの）の status で見る。
//   document.fonts.check は、端末に同じ名前の書体（Inter）があると、同梱の書体が読み込み中でも真を返す（Chromium）ので使わない。
// - #pdf-src を見せる前に読み込む Inter は字「0Aa」の範囲（latin）だけなので、ほかの範囲（latin-ext）の字を含む氏名の受験で、#pdf-src を
//   見せたあとの document.fonts.ready が、見せて初めて要る書体の読み込みを待つことも見る。
// - 文字を描いた書体は、Chromium の DevTools プロトコル（CSS.getPlatformFontsForNode）で読む。端末に同じ名前の書体があっても、同梱の書体
//   （Web フォント）で描いたことを見分けられる。
// - 類似分析のポップアップだけが使う書体（11-5 §2.3.5。Outfit と、"Sim Noto Sans JP" の名前の Noto Sans JP）は、結果詳細と同じ部品を描く
//   印刷用ページでも読まない。CSS が入っていないことは document.fonts に名前が無いことで、書体のファイルは要求の名前で見る。
// 時計は止めない
import type { Page } from "@playwright/test";

import {
  expect,
  fileNameOf,
  fontFamiliesOf,
  isSimilarityFontFile,
  printPagePathForE2e,
  seedExam,
  SIMILARITY_FONTS,
  submitNamed,
  test,
  type AdminOrg,
} from "../support/admin-ui";
import { PDF_LAYOUT_WIDTH_PX } from "@/lib/pdf/layout";

/** PDF を作る Chromium の画面の大きさ（11-5 §3.4。幅は写す範囲の幅） */
const PRINT_VIEWPORT = { width: PDF_LAYOUT_WIDTH_PX, height: 1750 } as const;
/** Inter の応答を遅らせる時間（高さの安定の待ちの最短 1.2 秒より長く、印を待つ上限より十分に短い） */
const INTER_DELAY_MS = 2_500;
/** 印（data-print-ready・data-print-error）を待つ上限（PDF を作る Chromium の待ちと同じ。11-5 §3.4） */
const PRINT_READY_TIMEOUT_MS = 20_000;

/** 同梱の Inter の書体のファイル（同じオリジンの /_next/static/media/{書体}-{字の範囲}-{太さ}-normal.{ハッシュ}.woff2） */
const isInterFile = (url: URL): boolean =>
  url.pathname.startsWith("/_next/static/media/") &&
  fileNameOf(url).includes("inter") &&
  fileNameOf(url).endsWith(".woff2");

/** 印が付いたその時の書体の状態と区切り */
interface PrintSnapshot {
  readonly ready: string | null;
  readonly error: string | null;
  /** 字「0」を描く 400・700 の同梱の Inter が読み込み済み */
  readonly inter400: boolean;
  readonly inter700: boolean;
  /** 1 ページ目の見出し 1（「{氏名}様の診断結果」）の字のうち Inter が描く字の、見出しの太さの同梱の Inter が読み込み済み */
  readonly titleInter: boolean;
  /** 読み込み中の Inter（太さと字の範囲の初め） */
  readonly loadingInter: readonly string[];
  /** ページごとの .pdf-shift の上の余白と .pdf-slice の高さ（px） */
  readonly pages: ReadonlyArray<{ readonly marginTop: number; readonly height: number }>;
}

/** 印が付いたその時に、書体の状態と区切りを window.__printSnapshot に書く（ページを開く前に呼ぶ） */
async function recordAtPrintReady(page: Page): Promise<void> {
  await page.addInitScript(() => {
    /** 同梱の Inter の FontFace（@fontsource/inter の字の範囲ごとの @font-face） */
    const interFaces = (): FontFace[] => {
      const faces: FontFace[] = [];
      document.fonts.forEach((face) => {
        if (face.family.replace(/["']/g, "") === "Inter") faces.push(face);
      });
      return faces;
    };
    /** face の unicode-range（「U+0-FF, U+131, …」の形）が字 char を含む */
    const covers = (face: FontFace, char: string): boolean => {
      const code = char.codePointAt(0) ?? -1;
      return face.unicodeRange.split(",").some((part) => {
        const [from = "", to = from] = part.trim().replace(/^U\+/i, "").split("-");
        return code >= Number.parseInt(from, 16) && code <= Number.parseInt(to, 16);
      });
    };
    /** text の字のうち太さ weight の Inter が描く字があり、その字を含む FontFace がどれも読み込み済み */
    const interLoaded = (weight: string, text: string): boolean => {
      let drawn = 0;
      for (const char of text) {
        const faces = interFaces().filter((face) => face.weight === weight && covers(face, char));
        if (faces.length === 0) continue;
        drawn += 1;
        if (faces.some((face) => face.status !== "loaded")) return false;
      }
      return drawn > 0;
    };
    const record = (): void => {
      const html = document.documentElement;
      const title = document.querySelector("#pdf-pages .rd-title");
      const snapshot: PrintSnapshot = {
        ready: html.getAttribute("data-print-ready"),
        error: html.getAttribute("data-print-error"),
        inter400: interLoaded("400", "0"),
        inter700: interLoaded("700", "0"),
        titleInter:
          title !== null &&
          interLoaded(getComputedStyle(title).fontWeight, title.textContent ?? ""),
        loadingInter: interFaces()
          .filter((face) => face.status === "loading")
          .map((face) => `${face.weight} ${face.unicodeRange.split(",")[0] ?? ""}`),
        pages: Array.from(document.querySelectorAll("#pdf-pages .pdf-page"), (pdfPage) => ({
          marginTop: Number.parseFloat(
            pdfPage.querySelector<HTMLElement>(".pdf-shift")?.style.marginTop ?? "",
          ),
          height: Number.parseFloat(
            pdfPage.querySelector<HTMLElement>(".pdf-slice")?.style.height ?? "",
          ),
        })),
      };
      (window as unknown as { __printSnapshot?: PrintSnapshot }).__printSnapshot = snapshot;
    };
    new MutationObserver(() => {
      const html = document.documentElement;
      if (
        html.getAttribute("data-print-ready") === "true" ||
        html.hasAttribute("data-print-error")
      ) {
        record();
      }
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-print-ready", "data-print-error"],
    });
  });
}

interface OpenedPrintPage {
  readonly snapshot: PrintSnapshot;
  /** 応答を遅らせた Inter のファイルの名前 */
  readonly delayed: readonly string[];
  /** 書体のファイルの要求 */
  readonly fontRequests: readonly URL[];
}

/**
 * 結果 resultId の全画面の印刷用ページを page で開き、印を待って、印が付いたその時の状態を返す。delayInter なら、Inter の書体の応答を
 * INTER_DELAY_MS 遅らせてから返す（page.route を張ったページは HTTP のキャッシュを使わないので、前に開いたページで読んだ書体も遅れる）
 */
async function openPrintPage(
  page: Page,
  org: AdminOrg,
  resultId: string,
  delayInter: boolean,
): Promise<OpenedPrintPage> {
  const delayed: string[] = [];
  const fontRequests: URL[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font") fontRequests.push(new URL(request.url()));
  });
  if (delayInter) {
    await page.route(isInterFile, async (route) => {
      delayed.push(fileNameOf(new URL(route.request().url())));
      await new Promise((resolve) => setTimeout(resolve, INTER_DELAY_MS));
      await route.continue();
    });
  }
  await recordAtPrintReady(page);
  await page.setViewportSize(PRINT_VIEWPORT);
  await page.emulateMedia({ media: "print" });
  const response = await page.goto(printPagePathForE2e(org, resultId, "full"));
  expect(response?.status()).toBe(200);
  await expect(page.locator('html[data-print-ready="true"], html[data-print-error]')).toBeAttached({
    timeout: PRINT_READY_TIMEOUT_MS,
  });
  const snapshot = await page.evaluate(
    () => (window as unknown as { __printSnapshot?: PrintSnapshot }).__printSnapshot,
  );
  if (snapshot === undefined) throw new Error("印が付いたその時の記録がありません");
  return { snapshot, delayed, fontRequests };
}

/** 印が付いた時点で、区切りの失敗が無く、Inter（400・700 の数字と、見出し 1 の字に要る太さ）が読み込み済みで、読み込み中の Inter が無い */
function expectInterReadyAtPrintReady(snapshot: PrintSnapshot, label: string): void {
  expect(snapshot.error, `${label}: data-print-error`).toBeNull();
  expect(snapshot.ready, `${label}: data-print-ready`).toBe("true");
  expect(snapshot.inter400, `${label}: 字「0」を描く 400 の同梱の Inter`).toBe(true);
  expect(snapshot.inter700, `${label}: 字「0」を描く 700 の同梱の Inter`).toBe(true);
  expect(snapshot.titleInter, `${label}: 見出し 1 の字に要る Inter`).toBe(true);
  expect(snapshot.loadingInter, `${label}: 読み込み中の Inter`).toEqual([]);
}

/** 区切りが同じ（ページの数が同じで、各ページの .pdf-shift の上の余白と .pdf-slice の高さの差が 1px 以内） */
function expectSamePages(
  actual: PrintSnapshot["pages"],
  expected: PrintSnapshot["pages"],
  label: string,
): void {
  expect(expected.length, "遅らせないときのページの数").toBeGreaterThan(0);
  expect(actual.length, `${label}: ページの数`).toBe(expected.length);
  expected.forEach((want, index) => {
    const got = actual[index];
    if (got === undefined) throw new Error(`${label}: ${index + 1} ページ目がありません`);
    expect(
      Math.abs(got.marginTop - want.marginTop),
      `${label}: ${index + 1} ページ目の .pdf-shift の上の余白（${got.marginTop}・${want.marginTop}）`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(got.height - want.height),
      `${label}: ${index + 1} ページ目の .pdf-slice の高さ（${got.height}・${want.height}）`,
    ).toBeLessThanOrEqual(1);
  });
}

/**
 * selector の最初の要素の文字を描いた書体（CSS.getPlatformFontsForNode。familyName は書体のファイルの中の名前、isCustomFont は Web フォント、
 * glyphCount はその書体で描いた字形の数）
 */
async function drawnFontsOf(
  page: Page,
  selector: string,
): Promise<
  ReadonlyArray<{
    readonly familyName: string;
    readonly isCustomFont: boolean;
    readonly glyphCount: number;
  }>
> {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    return fonts;
  } finally {
    await cdp.detach();
  }
}

test("ID なし 印刷用ページの書体の待ち（11-5 §2.5.9）: Inter の応答を 2.5 秒遅らせても、data-print-ready の時点で Inter（400・700 の数字と見出しの字）が読み込み済みで読み込み中の Inter が無く、区切り（ページの数・各ページの位置と高さ）が遅らせないときと同じ。印刷用ページの書体の要求は同じオリジンで、見出しの数字と空白は同梱の Inter で描く（11-8 §5.4 M7-misc-43 の印刷用ページの分）。類似分析だけが使う書体（Outfit・Sim Noto Sans JP）は、CSS にもファイルの要求にも無い（11-5 §2.3.5）", async ({
  page,
  context,
  adminOrg,
  baseURL,
}) => {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  const { resultId } = seedExam(adminOrg, 1);

  // (a) そのまま開く
  const plain = await openPrintPage(page, adminOrg, resultId, false);
  expectInterReadyAtPrintReady(plain.snapshot, "(a) 遅らせない");
  // 見出し 1「テストテスト 01様の診断結果」の Latin-1 の字（空白と数字）は、どれも同梱の Inter（Web フォント）で描く（日本語は
  // Noto Sans JP）。Inter の字形の数が、見出しの Latin-1 の字の数と同じ
  const titleText = (await page.locator("#pdf-pages .rd-title").first().textContent()) ?? "";
  const latinChars = Array.from(titleText).filter((char) => (char.codePointAt(0) ?? 0) <= 0xff);
  expect(latinChars.length, titleText).toBeGreaterThan(0);
  const titleFonts = await drawnFontsOf(page, "#pdf-pages .rd-title");
  const interGlyphs = titleFonts
    .filter((font) => font.isCustomFont && font.familyName.startsWith("Inter"))
    .reduce((sum, font) => sum + font.glyphCount, 0);
  expect(interGlyphs, JSON.stringify(titleFonts)).toBe(latinChars.length);

  // (b) 新しいページで、Inter の応答を遅らせて開く
  const delayedPage = await context.newPage();
  const slow = await openPrintPage(delayedPage, adminOrg, resultId, true);
  // 遅らせた要求に、字「0」の範囲（latin）の 400・700 の Inter がある（同じオリジンの /_next/static/media/。page.route が効いた）
  for (const weight of [400, 700]) {
    expect(
      slow.delayed.some((name) => name.startsWith(`inter-latin-${weight}-normal.`)),
      `遅らせた Inter: ${slow.delayed.join(" ")}`,
    ).toBe(true);
  }
  expectInterReadyAtPrintReady(slow.snapshot, "(b) Inter を遅らせた");
  expectSamePages(slow.snapshot.pages, plain.snapshot.pages, "(b) Inter を遅らせた");

  // 書体の要求はどれも同じオリジン（Inter は /_next/static/media/、Noto Sans JP は /fonts/。11-8 §2.2.2・11-5 §2.5.9）
  const fontRequests = [...plain.fontRequests, ...slow.fontRequests];
  expect(fontRequests.length).toBeGreaterThan(0);
  for (const url of fontRequests) {
    expect(url.origin, url.pathname).toBe(origin);
    expect(url.pathname).toMatch(/^\/(?:_next\/static\/media|fonts)\//);
  }

  // 類似分析のポップアップだけが使う書体（11-5 §2.3.5）は、CSS にもファイルの要求にも無い。日本語は /fonts/ の Noto Sans JP のまま
  expect(fontRequests.map(fileNameOf)).toContain("NotoSansJP-Regular.woff2");
  const families = await fontFamiliesOf(page);
  expect(families).toContain("Noto Sans JP");
  for (const { family } of SIMILARITY_FONTS) expect(families).not.toContain(family);
  expect(fontRequests.filter(isSimilarityFontFile).map(fileNameOf)).toEqual([]);
});

test("ID なし 印刷用ページの書体の待ち（11-5 §2.5.9）: 見せる前に読み込まない字の範囲の Inter（氏名の「ł」の latin-ext）の応答も 2.5 秒遅らせて、data-print-ready の時点で見出し 1 の字に要る Inter と 400・700 の数字の Inter が読み込み済みで、読み込み中の Inter が無い", async ({
  page,
  adminOrg,
}) => {
  // 氏名に latin-ext の字（ł。U+0142）を含む受験。見せる前に読み込む Inter は latin だけ（lib/pdf/print-fonts.ts の字「0Aa」）なので、
  // 見出し 1 の太さの latin-ext の Inter は、#pdf-src を見せて配置したときに初めて取りに行く。印までに読み込み済みなら、見せたあとの
  // document.fonts.ready（11-5 §2.5.9 の (1)）が、その読み込みを待った
  // ł は分解できない字なので、前後の字によらず latin-ext のファイルで描く（Ō（U+014C）は O と結合記号（どちらも latin の範囲）に分解でき、
  // すぐあとが空白だと、Chromium が latin のファイルだけで描いて latin-ext を取りに行かないことがある）
  const { resultId } = submitNamed(adminOrg.organizationId, "テストテスト ł");
  const slow = await openPrintPage(page, adminOrg, resultId, true);
  expect(
    slow.delayed.some((name) => name.startsWith("inter-latin-ext-")),
    `遅らせた Inter: ${slow.delayed.join(" ")}`,
  ).toBe(true);
  expectInterReadyAtPrintReady(slow.snapshot, "latin-ext の字の見出し");
});
