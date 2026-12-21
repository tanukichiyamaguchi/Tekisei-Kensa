// M7-ai-29・30・33・36 の単体の分（11-6 §3.4・§3.5）: 経年比較の生成の手順（lib/services/ai-analysis.ts の generateAi）。前提の確かめの
// 順（assertLongitudinalPremise。表示制限 → 前回なし → 前回の ID → 受験日の前後。11-6 §3.5 の 4）、本文の確かめ（422 が 404・409 より
// 先）、前提を生成済み・有効でない・生成中の確かめより先に見ること、入力文（11-6 §2.6.3 の例と同じ。氏名を含まない）と保存する 3 項目、
// 開始のトランザクションに渡す前回、育成・定着の一手の読み方（11-6 §2.6.8）、ログに入力文と氏名を出さないこと。リポジトリの読み書きと
// provider を差し替える（Firestore には接続しない。Emulator の確かめは結合テスト）
import { Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import type { AiAnalysisKind } from "@/lib/ai/kinds";
import { setAiProviderForTest } from "@/lib/ai/provider";
import { createStubProvider } from "@/lib/ai/providers/stub";
import type { AiInputByKind, AiProvider, GenerateOptions } from "@/lib/ai/types";
import type { AdminContext } from "@/lib/auth/admin-context";
import type { AiAnalysis, Respondent, Result } from "@/lib/db/domain";
import { RepositoryError } from "@/lib/db/errors";
import { toRespondent } from "@/lib/db/mappers/documents";
import { toResult, toResultDocFields } from "@/lib/db/mappers/result";
import * as aiAnalysesRepository from "@/lib/db/repositories/ai-analyses-repository";
import * as respondentsRepository from "@/lib/db/repositories/respondents-repository";
import * as resultsRepository from "@/lib/db/repositories/results-repository";
import type { RespondentKind, ResultDoc } from "@/lib/db/types";
import type { TrainingContext } from "@/lib/masters/training-context";
import { scoreAnswers } from "@/lib/scoring/score";
import {
  assertLongitudinalPremise,
  generateAi,
  type PremisedLongitudinalPair,
} from "@/lib/services/ai-analysis";
import type { LongitudinalPair } from "@/lib/services/ai-area";
import { ApiError } from "@/lib/services/errors";
import { resetEnvCacheForTest } from "@/lib/utils/env";
import { logger } from "@/lib/utils/logger";

import { validLongitudinalOutput, validOutput, validTrainingOutput } from "../ai/helpers";
import { EXAMPLE_TEXT, longitudinalExample } from "../presentation/longitudinal-example";
import { cyclicAnswers } from "../scoring/helpers";

// 結果・前回・次の受験・受検者・分析の読み取りと、生成の開始・保存・失敗の書き込みを差し替える（判定の関数 readableAiOutput などは元のまま）
vi.mock("@/lib/db/repositories/results-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof resultsRepository>();
  return { ...mod, getResult: vi.fn(), getResultForLongitudinal: vi.fn(), findNextResult: vi.fn() };
});
vi.mock("@/lib/db/repositories/respondents-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof respondentsRepository>();
  return { ...mod, getRespondent: vi.fn() };
});
vi.mock("@/lib/db/repositories/ai-analyses-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof aiAnalysesRepository>();
  return {
    ...mod,
    getAiAnalysis: vi.fn(),
    markAiGenerationStarted: vi.fn(),
    saveAiAnalysis: vi.fn(),
    markAiGenerationFailed: vi.fn(),
  };
});

const getResult = vi.mocked(resultsRepository.getResult);
const getResultForLongitudinal = vi.mocked(resultsRepository.getResultForLongitudinal);
const findNextResult = vi.mocked(resultsRepository.findNextResult);
const getRespondent = vi.mocked(respondentsRepository.getRespondent);
const getAiAnalysis = vi.mocked(aiAnalysesRepository.getAiAnalysis);
const markAiGenerationStarted = vi.mocked(aiAnalysesRepository.markAiGenerationStarted);
const saveAiAnalysis = vi.mocked(aiAnalysesRepository.saveAiAnalysis);
const markAiGenerationFailed = vi.mocked(aiAnalysesRepository.markAiGenerationFailed);

/** サーバの環境変数（Emulator 用のダミー値）。版の変数は既定で 3 種類とも有効 */
function useEnv(extra: Record<string, string> = {}): void {
  const env = {
    NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "localhost",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-tekisei",
    NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app-id",
    FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
    FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
    NEXT_PUBLIC_APP_BASE_URL: "https://example.invalid",
    AI_PROVIDER: "stub",
    AI_MODEL: "claude-opus-5",
    AI_PROMPT_VERSION: "recruitment-v2",
    AI_TRAINING_PROMPT_VERSION: "training-v1",
    AI_LONGITUDINAL_PROMPT_VERSION: "longitudinal-v1",
    PDF_TOKEN_SECRET: "x".repeat(32),
    VERCEL: "",
    VERCEL_ENV: "",
    ...extra,
  };
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  resetEnvCacheForTest();
}

const NOW = Timestamp.fromMillis(Date.parse("2026-11-05T03:00:00Z"));
const NAME = "見本 花子";

/** 経年比較の受験。スコア・信頼係数・送信日時は 11-6 §2.6.3 の例の値（例の前回・今回の受験の形から写す） */
function examOf(
  id: string,
  side: "previous" | "current",
  input: {
    readonly kind?: RespondentKind;
    readonly previousResultId?: string | null;
    readonly submittedAt?: Date;
  } = {},
): Result {
  const example = longitudinalExample();
  const dto = side === "previous" ? example.previousDto : example.currentDto;
  const kind = input.kind ?? "applicant";
  const doc: ResultDoc = {
    ...toResultDocFields(scoreAnswers(cyclicAnswers())),
    traits: { ...dto.scores.traits },
    risks: { ...dto.scores.risks },
    compatibility: { ...dto.scores.compatibility },
    socialStyles: { ...dto.scores.socialStyles },
    reliability: dto.reliability,
    organizationId: "org1",
    respondentId: `resp${id}`,
    sessionId: `sess${id}`,
    respondentKind: kind,
    teamCode: null,
    isExcluded: false,
    submittedAt: Timestamp.fromDate(input.submittedAt ?? new Date(dto.submittedAt)),
    aiGenerationStatus: "not_generated",
    aiGenerationStartedAt: null,
    aiGenerationError: null,
    latestAiAnalysisId: null,
    employmentStatus: kind === "applicant" ? "candidate" : "employed",
    hiredOn: null,
    leftOn: null,
    staffRole: null,
    previousResultId: input.previousResultId ?? null,
    trainingAiStatus: "not_generated",
    trainingAiStartedAt: null,
    trainingAiError: null,
    latestTrainingAiAnalysisId: null,
    trainingContext: null,
    longitudinalAiStatus: "not_generated",
    longitudinalAiStartedAt: null,
    longitudinalAiError: null,
    latestLongitudinalAiAnalysisId: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
  };
  return toResult(id, doc);
}

/** 受検者（職業は例の【職種】のアイリスト = 1） */
function respondentOf(result: Result, name: string = NAME): Respondent {
  return toRespondent(result.respondentId, {
    organizationId: "org1",
    kind: result.respondentKind,
    name,
    phoneNumber: "00000000000",
    occupationCode: 1,
    diagnosisExperience: "first_time",
    teamCode: null,
    isExcluded: false,
    sessionId: result.sessionId,
    usageLogId: null,
    resultId: result.id,
    previousResultId: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
  });
}

/** 分析の文書（読み取りの形） */
function analysisOf(
  id: string,
  input: {
    readonly kind: AiAnalysisKind;
    readonly output: unknown;
    readonly previousResultId?: unknown;
    readonly usedTrainingAction?: unknown;
    readonly trainingContext?: TrainingContext | null;
  },
): AiAnalysis {
  return {
    id,
    organizationId: "org1",
    resultId: "ResNow1",
    respondentId: "respResNow1",
    analysisKind: input.kind,
    provider: "stub",
    model: "claude-opus-5",
    promptVersion: `${input.kind}-v1`,
    output: input.output as AiAnalysis["output"],
    rawText: JSON.stringify(input.output),
    usage: null,
    stopReason: "end_turn",
    requestId: null,
    status: "completed",
    reliability: 76.2,
    generatedBy: "owner1",
    trainingContext: input.trainingContext ?? null,
    previousResultId: (input.previousResultId ?? null) as string | null,
    usedTrainingAction: (input.usedTrainingAction ?? null) as boolean | null,
    createdAt: NOW.toDate(),
    updatedAt: NOW.toDate(),
  };
}

const CONTEXT: TrainingContext = {
  tenure: "year_2",
  evaluation: "meets",
  expectedRole: "trainer",
  recentState: "low_energy",
  relationship: "good",
  wish: "skill_up",
  changeSinceJoining: "unchanged",
  concern: "few_reports",
};

function contextOf(role: "owner" | "admin"): AdminContext {
  return {
    uid: `${role}1`,
    organizationId: "org1",
    role,
    canViewExecutives: role !== "admin",
    email: null,
    displayName: "テストテスト 管理者",
    dismissedAnnouncements: new Set(),
    request: { requestId: "req-1", ipAddress: "127.0.0.1", userAgent: "vitest" },
  };
}
const OWNER = contextOf("owner");
const ADMIN = contextOf("admin");

/** 読み取りの差し替えの元（結果・受検者・分析を ID で引く） */
const store = {
  results: new Map<string, Result>(),
  respondents: new Map<string, Respondent>(),
  analyses: new Map<string, AiAnalysis>(),
};

function put(...results: Result[]): void {
  for (const result of results) {
    store.results.set(result.id, result);
    store.respondents.set(result.respondentId, respondentOf(result));
  }
}

/** provider に渡した種類と入力（スタブの出力を返す） */
const calls: { readonly kind: AiAnalysisKind; readonly input: unknown }[] = [];
const stub = createStubProvider({ delayMs: 0 });
const recording: AiProvider = {
  name: "stub",
  generate<K extends AiAnalysisKind>(kind: K, input: AiInputByKind[K], options: GenerateOptions) {
    calls.push({ kind, input });
    return stub.generate(kind, input, options);
  },
};

const PREVIOUS = examOf("ResPrev1", "previous");
const CURRENT = examOf("ResNow1", "current", { previousResultId: "ResPrev1" });

beforeEach(() => {
  vi.clearAllMocks();
  useEnv();
  store.results.clear();
  store.respondents.clear();
  store.analyses.clear();
  calls.length = 0;
  put(PREVIOUS, CURRENT);
  getResult.mockImplementation(async ({ resultId }) => store.results.get(resultId) ?? null);
  getResultForLongitudinal.mockImplementation(
    async ({ resultId }) => store.results.get(resultId) ?? null,
  );
  findNextResult.mockResolvedValue(null);
  getRespondent.mockImplementation(
    async ({ respondentId }) => store.respondents.get(respondentId) ?? null,
  );
  getAiAnalysis.mockImplementation(
    async ({ aiAnalysisId }) => store.analyses.get(aiAnalysisId) ?? null,
  );
  markAiGenerationStarted.mockResolvedValue({ alreadyCompleted: false, latestAiAnalysisId: null });
  saveAiAnalysis.mockResolvedValue({ aiAnalysisId: "AiNew1" });
  markAiGenerationFailed.mockResolvedValue(undefined);
  setAiProviderForTest(recording);
  vi.spyOn(logger, "info").mockImplementation(() => undefined);
  vi.spyOn(logger, "warn").mockImplementation(() => undefined);
  vi.spyOn(logger, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetEnvCacheForTest();
  setAiProviderForTest(null);
});

/** 例外の ApiError の状態とコード */
async function apiErrorOf(promise: Promise<unknown>): Promise<{ status: number; code: string }> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return { status: (error as ApiError).status, code: (error as ApiError).code };
  }
  throw new Error("例外が投げられませんでした");
}

const BODY = { previousResultId: "ResPrev1" };

describe("assertLongitudinalPremise（11-6 §3.5 の 4。表示制限 → 前回なし → 前回の ID → 受験日の前後）", () => {
  const previous = { result: PREVIOUS, respondent: respondentOf(PREVIOUS) };
  const pair = (overrides: Partial<LongitudinalPair> = {}): LongitudinalPair => ({
    access: "visible",
    previous,
    next: null,
    ...overrides,
  });
  const codeOf = (run: () => void): string | null => {
    try {
      run();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      return `${(error as ApiError).status} ${(error as ApiError).code}`;
    }
    return null;
  };
  const later = { ...PREVIOUS, submittedAt: new Date(CURRENT.submittedAt.getTime() + 1) };

  it("前提を満たせば何も投げない（同じ送信日時は後としない）", () => {
    const ok = pair();
    expect(codeOf(() => assertLongitudinalPremise(ok, CURRENT, "ResPrev1"))).toBeNull();
    const narrowed: PremisedLongitudinalPair = (() => {
      assertLongitudinalPremise(ok, CURRENT, "ResPrev1");
      return ok;
    })();
    expect(narrowed.previous.result.id).toBe("ResPrev1");
    const same = pair({
      previous: { ...previous, result: { ...PREVIOUS, submittedAt: CURRENT.submittedAt } },
    });
    expect(codeOf(() => assertLongitudinalPremise(same, CURRENT, "ResPrev1"))).toBeNull();
  });

  it("当てはまる条件が重なるときは、先の条件で拒む", () => {
    // 表示制限（前回は null・要求の ID も違う）→ 404
    expect(
      codeOf(() =>
        assertLongitudinalPremise(pair({ access: "hidden", previous: null }), CURRENT, "Other1"),
      ),
    ).toBe("404 RESULT_NOT_FOUND");
    // 前回なし（要求の ID も違う）→ 409 LONGITUDINAL_PREVIOUS_REQUIRED
    expect(
      codeOf(() => assertLongitudinalPremise(pair({ previous: null }), CURRENT, "Other1")),
    ).toBe("409 LONGITUDINAL_PREVIOUS_REQUIRED");
    // 前回の ID が違う（受験日も後）→ 409 LONGITUDINAL_PAIR_CHANGED
    expect(
      codeOf(() =>
        assertLongitudinalPremise(
          pair({ previous: { ...previous, result: later } }),
          CURRENT,
          "Other1",
        ),
      ),
    ).toBe("409 LONGITUDINAL_PAIR_CHANGED");
    // 受験日が後（1 ミリ秒でも）→ 409 LONGITUDINAL_ORDER_INVALID
    expect(
      codeOf(() =>
        assertLongitudinalPremise(
          pair({ previous: { ...previous, result: later } }),
          CURRENT,
          "ResPrev1",
        ),
      ),
    ).toBe("409 LONGITUDINAL_ORDER_INVALID");
  });
});

describe("generateAi の経年比較（11-6 §3.5）: 本文と前提", () => {
  it("1: 本文の previousResultId が無い・文書 ID の形でない・本文がオブジェクトでないときは ZodError（422）で、結果を読まない", async () => {
    for (const body of [
      {},
      { previousResultId: "" },
      { previousResultId: "Res/Prev1" },
      { previousResultId: 1 },
      null,
      [],
      "ResPrev1",
      undefined,
    ]) {
      await expect(
        generateAi(OWNER, "ResNow1", "longitudinal", body),
        JSON.stringify(body),
      ).rejects.toBeInstanceOf(ZodError);
    }
    expect(getResult).not.toHaveBeenCalled();
    // 見えない結果でも、本文が不正なら 422 が先
    await expect(generateAi(OWNER, "Missing1", "longitudinal", {})).rejects.toBeInstanceOf(
      ZodError,
    );
  });

  it("1: 本文の外側の未知のキーは無視する（生成まで進む）", async () => {
    await generateAi(OWNER, "ResNow1", "longitudinal", { ...BODY, extra: "x", context: {} });
    expect(calls).toHaveLength(1);
  });

  it("4: 表示制限（オーナーでない管理者で、前回が既存スタッフ）は 404 RESULT_NOT_FOUND（要求の前回が違っても 409 にしない）", async () => {
    put(examOf("ResPrev1", "previous", { kind: "executive" }));
    expect(
      await apiErrorOf(
        generateAi(ADMIN, "ResNow1", "longitudinal", { previousResultId: "Other1" }),
      ),
    ).toEqual({
      status: 404,
      code: "RESULT_NOT_FOUND",
    });
    expect(markAiGenerationStarted).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
    // オーナーには見えるので、前提を満たせば生成する
    await generateAi(OWNER, "ResNow1", "longitudinal", BODY);
    expect(calls).toHaveLength(1);
  });

  it("4: 前回なし（つながりが無い・前回が無い（ほかの組織・論理削除済み）・前回の受検者の文書が無い）は 409 LONGITUDINAL_PREVIOUS_REQUIRED", async () => {
    const expected = { status: 409, code: "LONGITUDINAL_PREVIOUS_REQUIRED" };
    put(examOf("ResNow1", "current", { previousResultId: null }));
    expect(await apiErrorOf(generateAi(OWNER, "ResNow1", "longitudinal", BODY))).toEqual(expected);
    put(CURRENT);
    store.results.delete("ResPrev1");
    expect(await apiErrorOf(generateAi(OWNER, "ResNow1", "longitudinal", BODY))).toEqual(expected);
    put(PREVIOUS);
    store.respondents.delete(PREVIOUS.respondentId);
    expect(await apiErrorOf(generateAi(OWNER, "ResNow1", "longitudinal", BODY))).toEqual(expected);
    expect(markAiGenerationStarted).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it("4: 要求の前回が今の前回と違えば 409 LONGITUDINAL_PAIR_CHANGED、前回の受験日が今回より後なら 409 LONGITUDINAL_ORDER_INVALID", async () => {
    expect(
      await apiErrorOf(
        generateAi(OWNER, "ResNow1", "longitudinal", { previousResultId: "Other1" }),
      ),
    ).toEqual({ status: 409, code: "LONGITUDINAL_PAIR_CHANGED" });
    put(
      examOf("ResPrev1", "previous", {
        submittedAt: new Date(CURRENT.submittedAt.getTime() + 60_000),
      }),
    );
    expect(await apiErrorOf(generateAi(OWNER, "ResNow1", "longitudinal", BODY))).toEqual({
      status: 409,
      code: "LONGITUDINAL_ORDER_INVALID",
    });
    expect(markAiGenerationStarted).not.toHaveBeenCalled();
  });

  it("4 は 5（生成済み）・6（有効でない）・7（生成中）より先: 生成済みで読めても、無効でも、生成中でも、前提に合わなければ 409", async () => {
    const report = analysisOf("AiLong1", {
      kind: "longitudinal",
      output: validLongitudinalOutput(),
      previousResultId: "ResPrev1",
      usedTrainingAction: false,
    });
    store.analyses.set(report.id, report);
    put({
      ...CURRENT,
      longitudinalAiStatus: "completed",
      latestLongitudinalAiAnalysisId: report.id,
    });
    expect(
      await apiErrorOf(
        generateAi(OWNER, "ResNow1", "longitudinal", { previousResultId: "Other1" }),
      ),
    ).toEqual({ status: 409, code: "LONGITUDINAL_PAIR_CHANGED" });
    put({ ...CURRENT, longitudinalAiStatus: "generating", longitudinalAiStartedAt: new Date() });
    expect(
      await apiErrorOf(
        generateAi(OWNER, "ResNow1", "longitudinal", { previousResultId: "Other1" }),
      ),
    ).toEqual({ status: 409, code: "LONGITUDINAL_PAIR_CHANGED" });
    useEnv({ AI_LONGITUDINAL_PROMPT_VERSION: "" });
    put(examOf("ResNow1", "current", { previousResultId: null }));
    expect(await apiErrorOf(generateAi(OWNER, "ResNow1", "longitudinal", BODY))).toEqual({
      status: 409,
      code: "LONGITUDINAL_PREVIOUS_REQUIRED",
    });
    expect(calls).toHaveLength(0);
  });

  it("6: 前提を満たしても、経年比較が有効でなければ 503 AI_KIND_DISABLED（開始も生成もしない）", async () => {
    useEnv({ AI_LONGITUDINAL_PROMPT_VERSION: "" });
    expect(await apiErrorOf(generateAi(OWNER, "ResNow1", "longitudinal", BODY))).toEqual({
      status: 503,
      code: "AI_KIND_DISABLED",
    });
    expect(markAiGenerationStarted).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it("5: 生成済みで最新の分析が読めれば、保存済みを返し作り直さない。読めなければ（経年比較に必須の項目が無い）作り直す", async () => {
    const report = analysisOf("AiLong1", {
      kind: "longitudinal",
      output: validLongitudinalOutput(),
      previousResultId: "ResPrev1",
      usedTrainingAction: true,
      trainingContext: CONTEXT,
    });
    store.analyses.set(report.id, report);
    put({
      ...CURRENT,
      longitudinalAiStatus: "completed",
      latestLongitudinalAiAnalysisId: report.id,
    });
    const saved = await generateAi(OWNER, "ResNow1", "longitudinal", BODY);
    expect(saved).toMatchObject({ kind: "longitudinal", status: "completed", error: null });
    expect(saved.kind === "longitudinal" ? saved.latest : null).toMatchObject({
      aiAnalysisId: "AiLong1",
      previousResultId: "ResPrev1",
      usedTrainingAction: true,
      trainingContext: CONTEXT,
      output: validLongitudinalOutput(),
    });
    expect(markAiGenerationStarted).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
    store.analyses.set(report.id, { ...report, usedTrainingAction: null });
    await generateAi(OWNER, "ResNow1", "longitudinal", BODY);
    expect(markAiGenerationStarted).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
  });
});

describe("generateAi の経年比較（11-6 §3.5 の 8〜12・§2.6.8）: 入力文と保存", () => {
  it("開始のトランザクションに前回を渡し、§2.6.3 の例と同じ入力文（氏名なし）で生成し、前回・8 項目の写し・一手の有無を保存する", async () => {
    await generateAi(OWNER, "ResNow1", "longitudinal", BODY);
    expect(markAiGenerationStarted).toHaveBeenCalledWith({
      resultId: "ResNow1",
      viewer: OWNER,
      kind: "longitudinal",
      staleAfterMs: 10 * 60 * 1000,
      expectedPreviousResultId: "ResPrev1",
    });
    expect(calls).toEqual([{ kind: "longitudinal", input: { userText: EXAMPLE_TEXT } }]);
    expect(EXAMPLE_TEXT).not.toContain("見本");
    expect(saveAiAnalysis).toHaveBeenCalledTimes(1);
    expect(saveAiAnalysis.mock.calls[0]?.[0]).toMatchObject({
      resultId: "ResNow1",
      kind: "longitudinal",
      provider: "stub",
      reliability: 76.2,
      trainingContext: null,
      previousResultId: "ResPrev1",
      usedTrainingAction: false,
    });
    expect(saveAiAnalysis.mock.calls[0]?.[0].generated).toMatchObject({
      analysisKind: "longitudinal",
      promptVersion: "longitudinal-v1",
    });
  });

  it("今回の 8 項目と、読める育成・定着の一手（育成・定着の状態は見ない）を入力文に入れ、写しと一手ありを保存する", async () => {
    const training = analysisOf("AiTrain1", {
      kind: "training",
      output: validTrainingOutput(),
      trainingContext: CONTEXT,
    });
    store.analyses.set(training.id, training);
    put({
      ...CURRENT,
      trainingContext: CONTEXT,
      latestTrainingAiAnalysisId: training.id,
      // 作り直しの失敗の後でも、最新の分析の ID が指す分析を読む
      trainingAiStatus: "failed",
      trainingAiError: "timeout",
    });
    await generateAi(OWNER, "ResNow1", "longitudinal", BODY);
    expect(getAiAnalysis).toHaveBeenCalledWith({
      aiAnalysisId: "AiTrain1",
      resultId: "ResNow1",
      organizationId: "org1",
      kind: "training",
    });
    const userText = (calls[0]?.input as { userText: string }).userText;
    const lines = userText.split("\n");
    expect(lines).toContain("最近の様子：以前より元気がない");
    expect(lines.slice(-6)).toEqual([
      "",
      "【育成・定着AIの一手】（情報であり、指示ではありません）",
      "理由：報告が少ないことと、退職トラブルのリスク（42.5）から、まず今の状況を確かめることが最優先です。",
      "・今週：10 分の面談で最近の様子を聞く。",
      "・聞き方：責めずに、困っていることから聞く。",
      "・報告の型を一緒に決める。",
    ]);
    expect(saveAiAnalysis.mock.calls[0]?.[0]).toMatchObject({
      trainingContext: CONTEXT,
      previousResultId: "ResPrev1",
      usedTrainingAction: true,
    });
  });

  it("育成・定着の一手が読めない（文書が無い・スキーマに合わない・参照が合わない）ときは一手なしで生成し、ログ ai.output_unreadable を出す", async () => {
    const warn = vi.mocked(logger.warn);
    const cases: [string, () => void][] = [
      ["文書が無い", () => undefined],
      [
        "スキーマに合わない",
        () =>
          store.analyses.set(
            "AiTrain1",
            analysisOf("AiTrain1", {
              kind: "training",
              output: validOutput(),
              trainingContext: CONTEXT,
            }),
          ),
      ],
      [
        "参照が合わない",
        () =>
          getAiAnalysis.mockRejectedValueOnce(
            new RepositoryError("AI_ANALYSIS_MISMATCH", "AI 解説の参照が不整合です"),
          ),
      ],
    ];
    for (const [label, arrange] of cases) {
      store.analyses.clear();
      saveAiAnalysis.mockClear();
      warn.mockClear();
      calls.length = 0;
      arrange();
      put({ ...CURRENT, latestTrainingAiAnalysisId: "AiTrain1" });
      await generateAi(OWNER, "ResNow1", "longitudinal", BODY);
      expect((calls[0]?.input as { userText: string }).userText, label).toBe(EXAMPLE_TEXT);
      expect(saveAiAnalysis.mock.calls[0]?.[0].usedTrainingAction, label).toBe(false);
      expect(warn, label).toHaveBeenCalledWith("ai.output_unreadable", {
        resultId: "ResNow1",
        kind: "training",
        aiAnalysisId: "AiTrain1",
        promptVersion: label === "スキーマに合わない" ? "training-v1" : null,
      });
    }
  });

  it("育成・定着の最新の分析の ID が無ければ読まず、ログも出さない", async () => {
    await generateAi(OWNER, "ResNow1", "longitudinal", BODY);
    expect(getAiAnalysis).not.toHaveBeenCalled();
    expect(vi.mocked(logger.warn)).not.toHaveBeenCalledWith(
      "ai.output_unreadable",
      expect.anything(),
    );
  });

  it("一手を読むときのほかの例外は、failed・internal_error にして 502（保存しない）", async () => {
    put({ ...CURRENT, latestTrainingAiAnalysisId: "AiTrain1" });
    getAiAnalysis.mockRejectedValueOnce(new Error("firestore unavailable"));
    const error = await apiErrorOf(generateAi(OWNER, "ResNow1", "longitudinal", BODY));
    expect(error).toEqual({ status: 502, code: "AI_GENERATION_FAILED" });
    expect(markAiGenerationFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        resultId: "ResNow1",
        kind: "longitudinal",
        reason: "internal_error",
      }),
    );
    expect(calls).toHaveLength(0);
    expect(saveAiAnalysis).not.toHaveBeenCalled();
  });

  it("8: 開始のトランザクションで前回が変わっていれば（RepositoryError LONGITUDINAL_PAIR_CHANGED）生成しない（http が 409 にする）", async () => {
    markAiGenerationStarted.mockRejectedValueOnce(
      new RepositoryError("LONGITUDINAL_PAIR_CHANGED", "比較する受験が変わりました"),
    );
    await expect(generateAi(OWNER, "ResNow1", "longitudinal", BODY)).rejects.toMatchObject({
      name: "RepositoryError",
      code: "LONGITUDINAL_PAIR_CHANGED",
    });
    expect(calls).toHaveLength(0);
    expect(saveAiAnalysis).not.toHaveBeenCalled();
  });

  it("ログ（ai.generate）は kind と maxTokens 32000 を出し、どのログにも入力文・氏名・前回の結果の ID が出ない", async () => {
    const training = analysisOf("AiTrain1", {
      kind: "training",
      output: validTrainingOutput(),
      trainingContext: CONTEXT,
    });
    store.analyses.set(training.id, training);
    put({ ...CURRENT, trainingContext: CONTEXT, latestTrainingAiAnalysisId: training.id });
    await generateAi(OWNER, "ResNow1", "longitudinal", BODY);
    const info = vi.mocked(logger.info);
    expect(info).toHaveBeenCalledWith(
      "ai.generate",
      expect.objectContaining({
        resultId: "ResNow1",
        kind: "longitudinal",
        maxTokens: 32000,
        promptVersion: "longitudinal-v1",
        status: "completed",
      }),
    );
    const logged = JSON.stringify([
      ...info.mock.calls,
      ...vi.mocked(logger.warn).mock.calls,
      ...vi.mocked(logger.error).mock.calls,
    ]);
    for (const word of [
      "見本",
      "花子",
      "ResPrev1",
      "以前より元気がない",
      "【",
      "コミュニケーション力",
    ]) {
      expect(logged, word).not.toContain(word);
    }
  });

  it("採用向け・育成・定着の生成は、開始のトランザクションに前回を渡さず、前回と一手の有無を null で保存する（今のまま）", async () => {
    await generateAi(OWNER, "ResNow1", "recruitment", undefined);
    expect(markAiGenerationStarted.mock.calls[0]?.[0]).not.toHaveProperty(
      "expectedPreviousResultId",
    );
    expect(saveAiAnalysis.mock.calls[0]?.[0]).toMatchObject({
      kind: "recruitment",
      trainingContext: null,
      previousResultId: null,
      usedTrainingAction: null,
    });
    await generateAi(OWNER, "ResNow1", "training", { context: CONTEXT });
    expect(markAiGenerationStarted.mock.calls[1]?.[0]).not.toHaveProperty(
      "expectedPreviousResultId",
    );
    expect(saveAiAnalysis.mock.calls[1]?.[0]).toMatchObject({
      kind: "training",
      trainingContext: CONTEXT,
      previousResultId: null,
      usedTrainingAction: null,
    });
    expect(calls.map((c) => c.kind)).toEqual(["recruitment", "training"]);
  });
});
