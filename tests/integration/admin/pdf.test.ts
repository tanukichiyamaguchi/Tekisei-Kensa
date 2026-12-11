// M7-compare-29〜34（11-5 §5.2。I-45〜I-47・I-49 の改め）、M7-ai-35（11-6 §5.2）、M7-keinen-32（11-7 §5.2）: PDF の API
// （11-5 §3.4）と印刷トークン（§3.5）、印刷用ページのデータ（loadPrintData。§3.6、11-6 §3.7.8 の loadPrintAiArea）。
// 結合テストには Next のサーバが無く、Chromium が印刷用ページを開けないため、API の契約（見出し・ファイル名・トークン・監査ログ・
// ログ）は renderResultPdf を差し替えて確かめ、差し替えに渡ったトークンを印刷用ページのクエリ（buildPrintUrl）にして loadPrintData
// を呼ぶ。実際の PDF のバイト列と日本語は E2E で確かめる。ログは console を見張る（M7-ai-36 と同じ作り）。
// PDF_CHROMIUM_EXECUTABLE_PATH は結合テストの環境変数に無い（M7-compare-34 の前提）。API では作れない、結果が見えて受検者が見えない受験
// （受検者の deletedAt。M7-compare-29）は、08 D08-18 の例外として直接書き込みで作り、テスト名に書く
import { Timestamp } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getPdfRoute } from "@/app/api/v1/admin/results/[resultId]/pdf/route";
import { POST as postAiRoute } from "@/app/api/v1/admin/results/[resultId]/ai-analysis/[kind]/route";
import { GET as getComparisonRoute } from "@/app/api/v1/admin/results/[resultId]/comparison/route";
import { GET as getResultRoute } from "@/app/api/v1/admin/results/[resultId]/route";
import { buildAiAnalysisInput } from "@/lib/ai/input";
import { setAiProviderForTest } from "@/lib/ai/provider";
import { buildStubOutput, createStubProvider } from "@/lib/ai/providers/stub";
import { issuePdfToken, verifyPdfToken } from "@/lib/auth/pdf-token";
import { COLLECTIONS } from "@/lib/db/collections";
import * as aiAnalysesRepository from "@/lib/db/repositories/ai-analyses-repository";
import * as browserModule from "@/lib/pdf/browser";
import { buildPrintUrl } from "@/lib/pdf/print-url";
import * as renderModule from "@/lib/pdf/render-result-pdf";
import type { RenderResultPdfArgs } from "@/lib/pdf/types";
import type { PdfMode } from "@/lib/pdf/visibility";
import { buildResultDetailView } from "@/lib/presentation/result-detail-view";
import { DEFAULT_RESULT_VIEW_STATE } from "@/lib/presentation/result-view-state";
import { scoreAnswers } from "@/lib/scoring/score";
import type { ComparisonScope } from "@/lib/scoring/types";
import type { ComparisonDto, ResultDetailDto } from "@/lib/services/dto/result";
import { loadPrintData, type PrintQuery } from "@/lib/services/print-data";
import { filenameFromDisposition } from "@/lib/utils/admin-api";

import {
  createAdmin,
  createOrganizationWithOwner,
  cyclicAnswers,
  submitAnswerSet,
  uniformAnswers,
  type TestAdmin,
  type TestOrganization,
} from "../helpers/fixtures";
import { getDocForTest, listDocs, writeDocForTest } from "../helpers/firestore";
import { longitudinalApi, longitudinalExamOf, reexamLinkOf } from "../helpers/longitudinal";
import { callRoute, errorCode } from "../helpers/routes";

vi.mock("@/lib/pdf/render-result-pdf", async (importOriginal) => {
  const mod = await importOriginal<typeof renderModule>();
  return { ...mod, renderResultPdf: vi.fn(mod.renderResultPdf) };
});
vi.mock("@/lib/pdf/browser", async (importOriginal) => {
  const mod = await importOriginal<typeof browserModule>();
  return { ...mod, launchBrowser: vi.fn(mod.launchBrowser) };
});
// AI 解説の文書を読むかを数える（restricted と責任者の受験では読まない）
vi.mock("@/lib/db/repositories/ai-analyses-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof aiAnalysesRepository>();
  return { ...mod, getAiAnalysis: vi.fn(mod.getAiAnalysis) };
});

/** 1 KB を超える最小構成の PDF（renderResultPdf の差し替え用） */
const FAKE_PDF = new Uint8Array(
  Buffer.from(`%PDF-1.7\n${"% padding\n".repeat(150)}%%EOF\n`, "latin1"),
);

let org: TestOrganization;
let owner: TestAdmin;
let admin: TestAdmin;
let applicant: Awaited<ReturnType<typeof submitAnswerSet>>;
let executive: Awaited<ReturnType<typeof submitAnswerSet>>;
let manager: Awaited<ReturnType<typeof submitAnswerSet>>;
let otherOrgResult: Awaited<ReturnType<typeof submitAnswerSet>>;

type Submitted = Awaited<ReturnType<typeof submitAnswerSet>>;

const NAME = "印刷 花子";

beforeAll(async () => {
  ({ org, owner } = await createOrganizationWithOwner("PDFテスト歯科"));
  admin = await createAdmin(org, "admin");
  applicant = await submitAnswerSet(org, cyclicAnswers(), { name: NAME });
  executive = await submitAnswerSet(org, uniformAnswers(4), {
    kind: "executive",
    name: "幹部 次郎",
  });
  const other = await createOrganizationWithOwner("別組織歯科");
  otherOrgResult = await submitAnswerSet(other.org, uniformAnswers(2), { name: "別組織 三郎" });
  // AI 解説を completed にしておく（full の印刷データに載る）
  const ai = await callRoute(postAiRoute, {
    method: "POST",
    url: `/api/v1/admin/results/${applicant.resultId}/ai-analysis/recruitment`,
    params: { resultId: applicant.resultId, kind: "recruitment" },
    cookieHeader: owner.cookieHeader,
  });
  expect(ai.status).toBe(200);
  // 責任者の受験（職業コード 10・役職は未設定）。採用向けの API は 409 で作れないので、生成済みの分析を保存用のリポジトリ関数
  // （02 §8.6）で作る（印刷で読まないことを確かめる。M7-ai-35）
  manager = await submitAnswerSet(org, cyclicAnswers(), {
    name: "テストテスト 責任者",
    occupationCode: 10,
  });
  const output = buildStubOutput(
    buildAiAnalysisInput({
      respondentName: "テストテスト 責任者",
      occupationCode: 10,
      score: scoreAnswers(cyclicAnswers()),
    }),
  );
  await aiAnalysesRepository.saveAiAnalysis({
    resultId: manager.resultId,
    viewer: { uid: owner.uid, organizationId: org.organizationId, role: "owner" },
    kind: "recruitment",
    generated: {
      output,
      rawText: JSON.stringify(output),
      model: "claude-opus-5",
      promptVersion: "recruitment-v1",
      analysisKind: "recruitment",
      usage: null,
      stopReason: "end_turn",
      requestId: null,
    },
    provider: "stub",
    reliability: 80,
    meta: { ipAddress: null, userAgent: "vitest" },
  });
});

beforeEach(() => {
  vi.mocked(renderModule.renderResultPdf).mockClear();
  vi.mocked(browserModule.launchBrowser).mockClear();
  vi.mocked(aiAnalysesRepository.getAiAnalysis).mockClear();
});

afterEach(() => {
  // console の見張り（vi.spyOn）だけを戻す（vi.mock の vi.fn は restoreAllMocks の対象外）
  vi.restoreAllMocks();
});

/** console に出たログの行を集める（logger は JSON の 1 行を console に出す。01 §8.6） */
function captureConsole(): string[] {
  const lines: string[] = [];
  const capture = (...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  };
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation(capture);
  }
  return lines;
}

function jsonLines(lines: readonly string[], message: string): Record<string, unknown>[] {
  return lines
    .filter((l) => l.includes(`"message":"${message}"`))
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

const getPdf = (who: TestAdmin, resultId: string, query: string) =>
  callRoute(getPdfRoute, {
    method: "GET",
    url: `/api/v1/admin/results/${resultId}/pdf?${query}`,
    params: { resultId },
    cookieHeader: who.cookieHeader,
  });

/** appBaseUrl（結合テストの環境変数 NEXT_PUBLIC_APP_BASE_URL）と違うオリジン（要求の URL・Host・X-Forwarded-Host に使う） */
const OTHER_ORIGIN_HOST = "other-host.example";

/** getPdf と同じ要求を、appBaseUrl と違うオリジンの URL と Host・X-Forwarded-Host で送る */
const getPdfFromOtherHost = (who: TestAdmin, resultId: string, query: string) =>
  callRoute(getPdfRoute, {
    method: "GET",
    url: `http://${OTHER_ORIGIN_HOST}/api/v1/admin/results/${resultId}/pdf?${query}`,
    params: { resultId },
    cookieHeader: who.cookieHeader,
    headers: { host: OTHER_ORIGIN_HOST, "x-forwarded-host": OTHER_ORIGIN_HOST },
  });

/** 監査ログ result.pdf_export（文書 ID つき。テストの前後の差で新しい分を見る） */
async function pdfExportLogs(resultId: string) {
  return (await listDocs(COLLECTIONS.auditLogs)).filter(
    (d) => d.data.action === "result.pdf_export" && d.data.targetId === resultId,
  );
}

/** renderResultPdf（差し替え）が受けた引数（その要求の分） */
function renderedArgs(): RenderResultPdfArgs {
  const calls = vi.mocked(renderModule.renderResultPdf).mock.calls;
  expect(calls).toHaveLength(1);
  return calls[0]![0];
}

function mockRendered(): void {
  vi.mocked(renderModule.renderResultPdf).mockResolvedValueOnce({
    bytes: FAKE_PDF,
    pageCount: 1,
    elapsedMs: 1,
  });
}

/** 印刷用ページのクエリ（Chromium が開く URL の buildPrintUrl の形。mode・scope・teamCode・token） */
function printQueryOf(mode: PdfMode, scope: ComparisonScope | null, token: string): PrintQuery {
  return Object.fromEntries(
    new URL(buildPrintUrl("http://localhost:3000", "unused", mode, scope, token)).searchParams,
  );
}

type TokenInput = Parameters<typeof issuePdfToken>[0];

/** 印刷トークンの既定（オーナー・applicant・全画面・組織全体・画面の状態は既定（view は空の文字）） */
const tokenInput = (overrides: Partial<TokenInput> = {}): TokenInput => ({
  resultId: applicant.resultId,
  organizationId: org.organizationId,
  adminUid: owner.uid,
  role: "owner",
  mode: "full",
  scope: { kind: "organization" },
  view: "",
  ...overrides,
});

/** トークンを発行し、同じ mode・scope・teamCode のクエリで印刷用ページのデータを読む（now はトークンの発行と読み取りの時刻） */
async function loadWith(overrides: Partial<TokenInput> = {}, now: Date = new Date()) {
  const input = tokenInput(overrides);
  const token = issuePdfToken(input, now);
  return loadPrintData({
    resultId: input.resultId,
    query: printQueryOf(input.mode, input.scope, token),
    now,
  });
}

/** AI 解説の文書の読み取り（getAiAnalysis）の種類（呼ばれた順） */
function aiReads(): string[] {
  return vi
    .mocked(aiAnalysesRepository.getAiAnalysis)
    .mock.calls.map(([input]) => (input as { kind: string }).kind);
}

describe("M7-compare-34（I-49） PDF_CHROMIUM_EXECUTABLE_PATH 未設定", () => {
  it("PDF は 500 PDF_GENERATION_FAILED（browser_launch_failed）。結果詳細・比較・AI 生成は動く。失敗のログ pdf.export に理由と比較組織の種類（scope）があり、氏名・ファイル名が無い", async () => {
    const auditBefore = (await pdfExportLogs(applicant.resultId)).length;
    const lines = captureConsole();
    const res = await getPdf(owner, applicant.resultId, "mode=full");
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: { code: string; details: { reason: string } } };
    expect(body.error.code).toBe("PDF_GENERATION_FAILED");
    expect(body.error.details.reason).toBe("browser_launch_failed");
    expect(await pdfExportLogs(applicant.resultId)).toHaveLength(auditBefore);
    // 比較組織ありでも同じ失敗。失敗のログにも scope（種類）を入れる（11-5 §3.4。成功のログと同じ項目）
    const withScope = await getPdf(owner, applicant.resultId, "mode=restricted&scope=organization");
    expect(withScope.status).toBe(500);
    expect(jsonLines(lines, "pdf.export")).toEqual([
      expect.objectContaining({
        level: "error",
        resultId: applicant.resultId,
        organizationId: org.organizationId,
        mode: "full",
        scope: null,
        status: "failed",
        reason: "browser_launch_failed",
      }),
      expect.objectContaining({
        level: "error",
        mode: "restricted",
        scope: "organization",
        status: "failed",
        reason: "browser_launch_failed",
      }),
    ]);
    const joined = lines.join("\n");
    for (const secret of [NAME, encodeURIComponent(NAME), "様_診断結果"]) {
      expect(joined).not.toContain(secret);
    }
    vi.restoreAllMocks();

    const detail = await callRoute(getResultRoute, {
      method: "GET",
      url: `/api/v1/admin/results/${applicant.resultId}`,
      params: { resultId: applicant.resultId },
      cookieHeader: owner.cookieHeader,
    });
    expect(detail.status).toBe(200);
    const comparison = await callRoute(getComparisonRoute, {
      method: "GET",
      url: `/api/v1/admin/results/${applicant.resultId}/comparison?scope=organization`,
      params: { resultId: applicant.resultId },
      cookieHeader: owner.cookieHeader,
    });
    expect(comparison.status).toBe(200);
  });
});

describe("M7-compare-29（I-45 の改め） GET …/pdf の契約", () => {
  it.each([
    [
      "full",
      "mode=full&scope=organization",
      { kind: "organization" } as ComparisonScope,
      `${NAME}様_診断結果.pdf`,
    ],
    ["restricted", "mode=restricted", null, `${NAME}様_診断結果（評価・リスクなし）.pdf`],
  ] as const)(
    'mode=%s: application/pdf。見出しは 11-5 §3.4 の 5 つ（Content-Length は本文の長さ、X-Request-Id は request.end のログの requestId）。Content-Disposition は ASCII だけで filename="result.pdf" と filename*（戻すと氏名入りのファイル名）。印刷用ページのオリジンは appBaseUrl（要求の URL・Host・X-Forwarded-Host のオリジンでない）。トークンの view は空の文字、監査ログ 1 件の details は mode・scope・teamCode だけ。どのログの行にも氏名・ファイル名・その符号化が無い',
    async (mode, query, scope, filename) => {
      mockRendered();
      const before = new Set((await pdfExportLogs(applicant.resultId)).map((l) => l.id));
      const lines = captureConsole();
      const res = await getPdfFromOtherHost(owner, applicant.resultId, query);
      vi.restoreAllMocks();
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/pdf");
      expect(res.headers.get("cache-control")).toBe("no-store");
      const disposition = res.headers.get("content-disposition") ?? "";
      expect(disposition).toMatch(/^attachment; filename="result\.pdf"; filename\*=UTF-8''\S+$/);
      expect(disposition).toMatch(/^[\x20-\x7E]+$/);
      expect(filenameFromDisposition(disposition, "x")).toBe(filename);
      const bytes = Buffer.from(await res.arrayBuffer());
      expect(bytes.length).toBeGreaterThan(1024);
      expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
      expect(res.headers.get("content-length")).toBe(String(bytes.length));
      const requestEnd = jsonLines(lines, "request.end");
      expect(requestEnd).toHaveLength(1);
      expect(res.headers.get("x-request-id")).toEqual(expect.any(String));
      expect(res.headers.get("x-request-id")).toBe(requestEnd[0]?.requestId);

      // 印刷トークン: 自分自身のオリジン（appBaseUrl。要求の URL・Host・X-Forwarded-Host の other-host.example ではない）、対象・mode・
      // scope・発行者と、画面の状態 view（既定だけなので空）が入る
      const args = renderedArgs();
      expect(args.origin).toBe("http://localhost:3000");
      expect(new URL(buildPrintUrl(args.origin, args.resultId, mode, scope, args.token)).host).toBe(
        "localhost:3000",
      );
      expect(args.mode).toBe(mode);
      expect(args.scope).toEqual(scope);
      expect(verifyPdfToken(args.token, new Date())).toEqual({
        resultId: applicant.resultId,
        organizationId: org.organizationId,
        adminUid: owner.uid,
        role: "owner",
        mode,
        scope,
        view: "",
        exp: expect.any(Number),
      });

      // 監査ログ: この要求の分の 1 件だけが増え、details は mode・scope・teamCode だけ（氏名・ファイル名・画面の状態が無い）
      const added = (await pdfExportLogs(applicant.resultId)).filter((l) => !before.has(l.id));
      expect(added).toHaveLength(1);
      expect(added[0]?.data.details).toEqual({
        mode,
        scope: scope?.kind ?? null,
        teamCode: null,
      });
      expect(JSON.stringify(added[0]?.data)).not.toContain(NAME);

      // ログ: 成功の pdf.export（11-5 §3.4 の項目）と request.end を見張れていて、どの行にも氏名・ファイル名・その符号化が無い
      expect(jsonLines(lines, "pdf.export")).toEqual([
        expect.objectContaining({
          level: "info",
          resultId: applicant.resultId,
          organizationId: org.organizationId,
          mode,
          scope: scope?.kind ?? null,
          status: "completed",
          pageCount: 1,
          bytes: FAKE_PDF.byteLength,
        }),
      ]);
      expect(jsonLines(lines, "request.end")).toEqual([
        expect.objectContaining({ route: "/api/v1/admin/results/[resultId]/pdf", status: 200 }),
      ]);
      const joined = lines.join("\n");
      for (const secret of [
        NAME,
        filename,
        encodeURIComponent(NAME),
        encodeURIComponent(filename),
        disposition.slice(disposition.indexOf("UTF-8''") + "UTF-8''".length),
      ]) {
        expect(joined).not.toContain(secret);
      }
    },
  );

  it("mode=x・mode なしは 422、他組織・admin から見た幹部は 404（Chromium を起動せず、renderResultPdf も呼ばない）", async () => {
    const invalid = await getPdf(owner, applicant.resultId, "mode=x");
    expect(invalid.status).toBe(422);
    expect(await errorCode(invalid)).toBe("VALIDATION_ERROR");
    const missing = await getPdf(owner, applicant.resultId, "");
    expect(missing.status).toBe(422);
    const other = await getPdf(owner, otherOrgResult.resultId, "mode=full");
    expect(other.status).toBe(404);
    const exec = await getPdf(admin, executive.resultId, "mode=full");
    expect(exec.status).toBe(404);
    expect(await errorCode(exec)).toBe("RESULT_NOT_FOUND");
    expect(browserModule.launchBrowser).not.toHaveBeenCalled();
    expect(renderModule.renderResultPdf).not.toHaveBeenCalled();
  });

  it("例外（直接書き込み: 受検者の deletedAt。受検者だけを論理削除する API は無い。08 D08-18）: 結果が見えても受検者が見えないと 404 RESULT_NOT_FOUND（11-5 §3.4 の処理 (2)）。Chromium を起動せず、renderResultPdf も呼ばず、監査ログ result.pdf_export は増えない", async () => {
    // 共有の組織を変えないよう、別の組織で作る
    const lostOrg = await createOrganizationWithOwner("PDF受検者なしサロン");
    const lost = await submitAnswerSet(lostOrg.org, uniformAnswers(3), {
      name: "テストテスト 受検者なし",
    });
    await writeDocForTest(COLLECTIONS.respondents, lost.respondentId, {
      deletedAt: Timestamp.now(),
    });
    const auditBefore = (await pdfExportLogs(lost.resultId)).length;
    const res = await getPdf(lostOrg.owner, lost.resultId, "mode=full");
    expect(res.status).toBe(404);
    expect(await errorCode(res)).toBe("RESULT_NOT_FOUND");
    expect(browserModule.launchBrowser).not.toHaveBeenCalled();
    expect(renderModule.renderResultPdf).not.toHaveBeenCalled();
    expect(await pdfExportLogs(lost.resultId)).toHaveLength(auditBefore);
  });
});

describe("M7-compare-30（I-46 の改め） 比較組織の母集団 0 人", () => {
  it("scope=team&teamCode=C（0 人）は 409 にならず 200。renderResultPdf が 1 回呼ばれ、トークンの scope がチーム C。そのトークンで開いた印刷用ページのデータの比較は 0 人の状態（empty）", async () => {
    mockRendered();
    const res = await getPdf(owner, applicant.resultId, "mode=full&scope=team&teamCode=C");
    expect(res.status).toBe(200);
    const args = renderedArgs();
    expect(args.scope).toEqual({ kind: "team", teamCode: "C" });
    expect(verifyPdfToken(args.token, new Date()).scope).toEqual({ kind: "team", teamCode: "C" });

    const data = await loadPrintData({
      resultId: applicant.resultId,
      query: printQueryOf(args.mode, args.scope, args.token),
      now: new Date(),
    });
    expect(data?.comparison).toEqual({ kind: "empty", scope: { kind: "team", teamCode: "C" } });
  });
});

describe("M7-compare-31 PDF のトークンと画面の状態", () => {
  it("クエリの画面の状態がトークンの view（encodeResultViewState の形）に入り、loadPrintData の viewState で戻る。知らない値（help=zzz・ai=nope）は既定", async () => {
    mockRendered();
    const res = await getPdf(
      owner,
      applicant.resultId,
      "mode=full&fold=rs-tr,rs-rk&sort=diff&viewer=amiable&help=zzz&ai=nope",
    );
    expect(res.status).toBe(200);
    const args = renderedArgs();
    expect(verifyPdfToken(args.token, new Date()).view).toBe(
      "fold=rs-tr%2Crs-rk&sort=diff&viewer=amiable",
    );

    const data = await loadPrintData({
      resultId: applicant.resultId,
      query: printQueryOf(args.mode, args.scope, args.token),
      now: new Date(),
    });
    expect(data?.viewState).toEqual({
      folded: ["rs-tr", "rs-rk"],
      traitSort: "diff",
      traitHelp: null,
      secondOpen: false,
      viewerStyle: "amiable",
      aiTab: "recruitment",
      aiKeinenFlat: false,
    });
    // 印刷用ページは画面の状態をクエリから読まない（トークンの view だけ。11-5 §3.5）
    const withQueryState = await loadPrintData({
      resultId: applicant.resultId,
      query: { ...printQueryOf(args.mode, args.scope, args.token), sort: "def", ai: "training" },
      now: new Date(),
    });
    expect(withQueryState?.viewState).toEqual(data?.viewState);
  });
});

describe("M7-compare-32 loadPrintData", () => {
  it("比較の 3 状態: トークンの scope が無ければ未選択（none）、組織全体は比較あり（ready。比較 API と同じ値で、計算の時刻は now）、0 人のチーム C は 0 人（empty）", async () => {
    const now = new Date();
    expect((await loadWith({ scope: null }, now))?.comparison).toEqual({ kind: "none" });

    const api = await callRoute(getComparisonRoute, {
      method: "GET",
      url: `/api/v1/admin/results/${applicant.resultId}/comparison?scope=organization`,
      params: { resultId: applicant.resultId },
      cookieHeader: owner.cookieHeader,
    });
    expect(api.status).toBe(200);
    const comparison = (await api.json()) as ComparisonDto;
    expect(comparison.populationSize).toBeGreaterThan(0);
    expect((await loadWith({ scope: { kind: "organization" } }, now))?.comparison).toEqual({
      kind: "ready",
      scope: { kind: "organization" },
      comparison: { ...comparison, computedAt: now.toISOString() },
    });

    expect((await loadWith({ scope: { kind: "team", teamCode: "C" } }, now))?.comparison).toEqual({
      kind: "empty",
      scope: { kind: "team", teamCode: "C" },
    });
  });

  it("full: 結果詳細と同じ表示用データ（view）・全表示・既定の画面の状態・AI 解説の領域（表示中のタブは採用向け）を返し、項目は 6 つ", async () => {
    const detail = await callRoute(getResultRoute, {
      method: "GET",
      url: `/api/v1/admin/results/${applicant.resultId}`,
      params: { resultId: applicant.resultId },
      cookieHeader: owner.cookieHeader,
    });
    expect(detail.status).toBe(200);
    vi.mocked(aiAnalysesRepository.getAiAnalysis).mockClear();

    const data = await loadWith({ scope: null });
    expect(data).not.toBeNull();
    expect(Object.keys(data ?? {}).sort()).toEqual(
      ["ai", "comparison", "mode", "view", "viewState", "visibility"].sort(),
    );
    expect(data?.view).toEqual(buildResultDetailView((await detail.json()) as ResultDetailDto));
    expect(data?.view.name).toBe(NAME);
    expect(data?.mode).toBe("full");
    expect(data?.visibility).toEqual({
      showGrade: true,
      showMatchScore: true,
      showRisks: true,
      showPosition: true,
      showAiAnalysis: true,
    });
    expect(data?.viewState).toEqual(DEFAULT_RESULT_VIEW_STATE);
    expect(data?.ai?.activeTab).toBe("recruitment");
    expect(data?.ai?.panel).toMatchObject({ kind: "recruitment", state: { status: "completed" } });
    expect(data?.ai?.panel.state.latest).not.toBeNull();
    expect(aiReads()).toEqual(["recruitment"]);
  });

  it("restricted: 評価・合致度・リスク・AI 解説を非表示（11-5 §2.5.5）にし、ai は null で AI 解説の文書を読まない", async () => {
    const data = await loadWith({ mode: "restricted", scope: null, view: "ai=training" });
    expect(data).not.toBeNull();
    expect(data?.mode).toBe("restricted");
    expect(data?.visibility).toEqual({
      showGrade: false,
      showMatchScore: false,
      showRisks: false,
      showPosition: true,
      showAiAnalysis: false,
    });
    expect(data?.ai).toBeNull();
    expect(aiReads()).toEqual([]);
    expect(data?.comparison).toEqual({ kind: "none" });
  });
});

describe("M7-compare-33（I-47 の改め） 印刷用ページの認可（loadPrintData）", () => {
  const now = new Date();
  const tokenFor = (overrides: Partial<TokenInput> = {}, issuedAt: Date = now) =>
    issuePdfToken(tokenInput(overrides), issuedAt);
  const load = (resultId: string, query: PrintQuery) => loadPrintData({ resultId, query, now });
  const validQuery = (token: string): PrintQuery => ({
    mode: "full",
    scope: "organization",
    token,
  });

  it("(a)〜(h) はすべて null（ページは 404）。(i) 本文の view を書き換えて元の署名のままのトークンも null", async () => {
    const valid = tokenFor();
    expect(await load(applicant.resultId, validQuery(valid))).not.toBeNull();
    const [body, signature] = valid.split(".");
    const tampered = `${body}.${signature?.slice(0, -2)}xx`;
    const expired = tokenFor({}, new Date(now.getTime() - 121_000));

    // (a) トークンなし、(h) 管理者 Cookie だけ（トークンなし）も同じ
    expect(await load(applicant.resultId, { mode: "full", scope: "organization" })).toBeNull();
    // (b) 署名改ざん
    expect(await load(applicant.resultId, validQuery(tampered))).toBeNull();
    // (c) 期限切れ
    expect(await load(applicant.resultId, validQuery(expired))).toBeNull();
    // (d) 他組織の resultId を含むトークン（組織 ID は自組織）
    const otherToken = tokenFor({ resultId: otherOrgResult.resultId });
    expect(await load(otherOrgResult.resultId, validQuery(otherToken))).toBeNull();
    // (e) パスの resultId とトークンの resultId の不一致
    expect(await load(executive.resultId, validQuery(valid))).toBeNull();
    // (f) mode・scope・teamCode とクエリの不一致
    expect(await load(applicant.resultId, { ...validQuery(valid), mode: "restricted" })).toBeNull();
    expect(await load(applicant.resultId, { mode: "full", token: valid })).toBeNull();
    expect(
      await load(applicant.resultId, { mode: "full", scope: "team", teamCode: "A", token: valid }),
    ).toBeNull();
    // (g) admin の role を持つトークンで幹部の resultId（adminUsers は再読しない）
    const adminToken = tokenFor({
      resultId: executive.resultId,
      adminUid: admin.uid,
      role: "admin",
    });
    expect(await load(executive.resultId, validQuery(adminToken))).toBeNull();
    // owner の role なら幹部も開ける
    const ownerExecToken = tokenFor({ resultId: executive.resultId });
    expect(await load(executive.resultId, validQuery(ownerExecToken))).not.toBeNull();
    // (i) 本文の JSON の view だけを書き換えて、元の署名のまま
    const payload = JSON.parse(Buffer.from(body!, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    expect(payload.view).toBe("");
    const forgedBody = Buffer.from(JSON.stringify({ ...payload, view: "fold=rs-ov" })).toString(
      "base64url",
    );
    expect(await load(applicant.resultId, validQuery(`${forgedBody}.${signature}`))).toBeNull();
  });
});

describe("印刷の AI 解説の領域（loadPrintAiArea。11-6 §2.12・§3.7.8、11-7 §2.16）", () => {
  /** 採用向けと育成・定着が生成済みの求職者の受験 */
  let both: Submitted;
  /** 経年比較: 前回 A のある B（B は再受験リンクの受験で、既存スタッフ。次の受験なし） */
  let examA: Submitted;
  let examB: Submitted;
  /**
   * 表示制限（11-7 §2.3・§2.4 の状態 1）: 求職者の受験 T の前回に、オーナーが組み合わせの API で既存スタッフの受験 E をつなぎ（§3.5.3）、
   * オーナーがレポートを作成済み。再受験リンク（previousResultId）で受けた受験は既存スタッフになり、オーナーでない管理者には受験
   * そのものが見えないので、表示制限の形は組み合わせで作る
   */
  let staffE: Submitted;
  let target: Submitted;

  beforeAll(async () => {
    setAiProviderForTest(createStubProvider({ delayMs: 0 }));
    both = await submitAnswerSet(org, cyclicAnswers(), { name: "テストテスト 印刷育成" });
    for (const [kind, body] of [
      ["recruitment", undefined],
      [
        "training",
        {
          context: {
            tenure: "year_2",
            evaluation: "meets",
            expectedRole: "trainer",
            recentState: "stable",
            relationship: "good",
            wish: "skill_up",
            changeSinceJoining: "growing",
            concern: "none",
          },
        },
      ],
    ] as const) {
      const res = await callRoute(postAiRoute, {
        method: "POST",
        url: `/api/v1/admin/results/${both.resultId}/ai-analysis/${kind}`,
        params: { resultId: both.resultId, kind },
        cookieHeader: owner.cookieHeader,
        ...(body === undefined ? {} : { body }),
      });
      expect(res.status, kind).toBe(200);
    }

    examA = await submitAnswerSet(org, uniformAnswers(2), { name: "テストテスト 経年" });
    examB = await submitAnswerSet(org, cyclicAnswers(), {
      name: "テストテスト 経年",
      previousResultId: examA.resultId,
    });

    staffE = await submitAnswerSet(org, uniformAnswers(3), {
      name: "テストテスト 表示制限",
      kind: "executive",
    });
    target = await submitAnswerSet(org, cyclicAnswers(), { name: "テストテスト 表示制限" });
    expect((await longitudinalApi.linkTo(owner, target.resultId, staffE.resultId)).status).toBe(
      200,
    );
    expect((await longitudinalApi.generate(owner, target.resultId, staffE.resultId)).status).toBe(
      200,
    );
  });

  afterAll(() => {
    setAiProviderForTest(null);
  });

  describe("M7-ai-35 印刷の表示中のタブと読む文書", () => {
    it("求職者の受験（採用向けと育成・定着が生成済み）: view の ai=training なら表示中のタブは育成・定着で、育成・定着の最新の分析だけを読む。view が空なら採用向けだけを読む", async () => {
      const training = await loadWith({
        resultId: both.resultId,
        scope: null,
        view: "ai=training",
      });
      expect(training?.ai?.visibleTabs).toEqual(["recruitment", "training", "longitudinal"]);
      expect(training?.ai?.activeTab).toBe("training");
      expect(training?.ai?.panel).toMatchObject({
        kind: "training",
        state: { status: "completed", context: { tenure: "year_2" } },
      });
      expect(training?.ai?.panel.state.latest).not.toBeNull();
      expect(aiReads()).toEqual(["training"]);

      vi.mocked(aiAnalysesRepository.getAiAnalysis).mockClear();
      const recruitment = await loadWith({ resultId: both.resultId, scope: null, view: "" });
      expect(recruitment?.ai?.activeTab).toBe("recruitment");
      expect(recruitment?.ai?.panel).toMatchObject({
        kind: "recruitment",
        state: { status: "completed" },
      });
      expect(recruitment?.ai?.panel.state.latest).not.toBeNull();
      expect(aiReads()).toEqual(["recruitment"]);
    });

    it("責任者の受験（職業コード 10）: view が空でも ai=training でも、タブは経年比較だけで表示中のタブは経年比較。生成済みの採用向けがあっても AI 解説の文書を読まない（K-21）", async () => {
      expect(
        (await getDocForTest<{ aiGenerationStatus: string }>(COLLECTIONS.results, manager.resultId))
          ?.aiGenerationStatus,
      ).toBe("completed");
      for (const view of ["", "ai=training", "ai=recruitment"]) {
        vi.mocked(aiAnalysesRepository.getAiAnalysis).mockClear();
        const data = await loadWith({ resultId: manager.resultId, scope: null, view });
        expect(data?.ai?.visibleTabs, view).toEqual(["longitudinal"]);
        expect(data?.ai?.activeTab, view).toBe("longitudinal");
        expect(data?.ai?.panel.kind, view).toBe("longitudinal");
        expect(data?.visibility.showGrade, view).toBe(true);
        expect(aiReads(), view).toEqual([]);
      }
    });

    it("restricted: 育成・定着のタブを表示していても ai は null で、AI 解説の文書を読まない", async () => {
      const data = await loadWith({
        resultId: both.resultId,
        mode: "restricted",
        scope: null,
        view: "ai=training",
      });
      expect(data).not.toBeNull();
      expect(data?.ai).toBeNull();
      expect(aiReads()).toEqual([]);
    });

    it("経年比較の表示制限は印刷トークンの役割で判定する: オーナーでない管理者のトークン（view が ai=longitudinal）で T は access hidden・links が空・状態は生成前の形で、経年比較の分析を読まない。オーナーのトークンでは作成済みのレポートと前回が見える", async () => {
      const now = new Date();
      const hidden = await loadWith(
        {
          resultId: target.resultId,
          adminUid: admin.uid,
          role: "admin",
          scope: null,
          view: "ai=longitudinal",
        },
        now,
      );
      expect(hidden?.ai).toEqual({
        visibleTabs: ["recruitment", "training", "longitudinal"],
        activeTab: "longitudinal",
        panel: {
          kind: "longitudinal",
          state: {
            status: "not_generated",
            startedAt: null,
            error: null,
            enabled: true,
            access: "hidden",
            current: await longitudinalExamOf(target.resultId),
            previous: null,
            next: null,
            links: {
              exams: [],
              nextResultId: null,
              reexamLink: null,
              generatedAt: now.toISOString(),
            },
            latest: null,
          },
        },
      });
      expect(aiReads()).toEqual([]);

      const byOwner = await loadWith(
        { resultId: target.resultId, scope: null, view: "ai=longitudinal" },
        now,
      );
      expect(byOwner?.ai?.panel).toMatchObject({
        kind: "longitudinal",
        state: {
          access: "visible",
          status: "completed",
          previous: { resultId: staffE.resultId },
          latest: { previousResultId: staffE.resultId },
          links: { nextResultId: null, reexamLink: null },
        },
      });
      expect(aiReads()).toEqual(["longitudinal"]);
    });
  });

  describe("M7-keinen-32 経年比較のタブの印刷のデータ（links）", () => {
    it("オーナーのトークン（view が ai=longitudinal）で前回 A のある B（次の受験なし）: links があり、reexamLink は null、exams は画面（GET …/results/{B}）と同じ。画面の側の reexamLink は null でない。links のほかと経年比較の DTO のほかの項目も画面と同じ", async () => {
      const res = await longitudinalApi.detail(owner, examB.resultId);
      expect(res.status).toBe(200);
      const screen = ((await res.json()) as ResultDetailDto).ai.longitudinal;
      expect(screen.links.exams.map((e) => e.resultId)).toEqual([examA.resultId, examB.resultId]);
      expect(screen.links.reexamLink).toBe(reexamLinkOf(org.organizationId, examB.resultId));

      const now = new Date();
      const data = await loadWith(
        { resultId: examB.resultId, scope: null, view: "ai=longitudinal" },
        now,
      );
      expect(data?.ai?.activeTab).toBe("longitudinal");
      expect(data?.ai?.panel).toEqual({
        kind: "longitudinal",
        state: {
          ...screen,
          links: { ...screen.links, reexamLink: null, generatedAt: now.toISOString() },
        },
      });
    });

    it("オーナーでない管理者のトークンで、前回が既存スタッフの T（オーナーがつないだ求職者の受験）は access hidden・links が空", async () => {
      const data = await loadWith({
        resultId: target.resultId,
        adminUid: admin.uid,
        role: "admin",
        scope: null,
        view: "ai=longitudinal",
      });
      expect(data?.ai?.panel).toMatchObject({
        kind: "longitudinal",
        state: {
          access: "hidden",
          previous: null,
          latest: null,
          links: { exams: [], nextResultId: null, reexamLink: null },
        },
      });
    });
  });
});
