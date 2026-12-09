// M7-ai-01（11-6 §5.1）: visibleTabsOf（11-6 §2.2・§3.7.7、K-21）。表示上の役職が責任者の受験は採用向け・育成・定着を出さず、
// 経年比較のタブだけ（["longitudinal"]）。ほかは 3 つ。種類ごとの版と有効かどうか（promptVersionOf・isAiKindEnabled。11-6 §2.7.4・
// §3.7.7。育成・定着は AI_TRAINING_PROMPT_VERSION、経年比較は AI_LONGITUDINAL_PROMPT_VERSION があるときだけ有効）。
// loadLongitudinalPair（11-6 §2.6.5・§3.7.7）の前回の受検者が無いとき（前回なしとして扱い、warn longitudinal.respondent_missing は
// requestId と今回の resultId だけ）と表示制限（状態 1）。M7-ai-31・34 の単体の分（11-6 §3.6）: 経年比較の DTO（buildAiKind）の
// 表示制限の形（状態を生成前の形で返す。K-29）、最新の分析を読む条件と読めない出力（failed・internal_error とログ）、育成・定着の
// 一手の読み方（readTrainingAction。11-6 §2.6.8）。リポジトリの関数を差し替えて確かめる。buildAiArea は結合テスト（M7-ai-34）で
// 確かめる。Emulator 不要
import { Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AiAnalysisKind } from "@/lib/ai/kinds";
import type { Viewer } from "@/lib/auth/claims";
import type { AiAnalysis, Respondent, Result } from "@/lib/db/domain";
import { RepositoryError } from "@/lib/db/errors";
import { toRespondent } from "@/lib/db/mappers/documents";
import { toResult, toResultDocFields } from "@/lib/db/mappers/result";
import { MappingError } from "@/lib/db/mappers/timestamp";
import * as aiAnalysesRepository from "@/lib/db/repositories/ai-analyses-repository";
import * as respondentsRepository from "@/lib/db/repositories/respondents-repository";
import * as resultsRepository from "@/lib/db/repositories/results-repository";
import type { RespondentDoc, RespondentKind, ResultDoc, StaffRole } from "@/lib/db/types";
import type { TrainingContext } from "@/lib/masters/training-context";
import { scoreAnswers } from "@/lib/scoring/score";
import { isAiKindEnabled, promptVersionOf } from "@/lib/services/ai-analysis";
import {
  buildAiKind,
  loadLongitudinalPair,
  readTrainingAction,
  visibleTabsOf,
} from "@/lib/services/ai-area";
import type { LongitudinalAiDto } from "@/lib/services/dto/ai";
import { resetEnvCacheForTest } from "@/lib/utils/env";
import { logger } from "@/lib/utils/logger";

import { buildLongitudinalStubOutput } from "@/lib/ai/providers/stub";

import {
  longitudinalInput,
  validLongitudinalOutput,
  validOutput,
  validTrainingOutput,
} from "../ai/helpers";
import { cyclicAnswers } from "../scoring/helpers";

// 経年比較の前回・次の受験・前回の受検者の読み取りだけを差し替える（ほかの関数は元のまま。Firestore には接続しない）
vi.mock("@/lib/db/repositories/results-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof resultsRepository>();
  return { ...mod, getResultForLongitudinal: vi.fn(), findNextResult: vi.fn() };
});
vi.mock("@/lib/db/repositories/respondents-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof respondentsRepository>();
  return { ...mod, getRespondent: vi.fn() };
});
// 分析の文書の読み取りだけを差し替える（読めるかの判定 readableAiOutput は元のまま）
vi.mock("@/lib/db/repositories/ai-analyses-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof aiAnalysesRepository>();
  return { ...mod, getAiAnalysis: vi.fn() };
});

const NOW = Timestamp.fromMillis(1_790_000_000_000);

function resultOf(staffRole: StaffRole | null): Result {
  const doc: ResultDoc = {
    ...toResultDocFields(scoreAnswers(cyclicAnswers())),
    organizationId: "org1",
    respondentId: "resp1",
    sessionId: "sess1",
    respondentKind: staffRole === null ? "applicant" : "executive",
    teamCode: null,
    isExcluded: false,
    submittedAt: NOW,
    aiGenerationStatus: "not_generated",
    aiGenerationStartedAt: null,
    aiGenerationError: null,
    latestAiAnalysisId: null,
    employmentStatus: staffRole === null ? "candidate" : "employed",
    hiredOn: null,
    leftOn: null,
    staffRole,
    previousResultId: null,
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
  return toResult("res1", doc);
}

function respondentOf(occupationCode: number): Respondent {
  const doc: RespondentDoc = {
    organizationId: "org1",
    kind: "applicant",
    name: "テストテスト 01",
    phoneNumber: "00000000000",
    occupationCode,
    diagnosisExperience: "first_time",
    teamCode: null,
    isExcluded: false,
    sessionId: "sess1",
    usageLogId: "log1",
    resultId: "res1",
    previousResultId: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
  };
  return toRespondent("resp1", doc);
}

describe("M7-ai-01 visibleTabsOf", () => {
  it("表示上の役職が責任者の受験は経年比較のタブだけ（役職 manager、役職 null で職業コード 10）", () => {
    expect(visibleTabsOf(resultOf("manager"), respondentOf(1))).toEqual(["longitudinal"]);
    expect(visibleTabsOf(resultOf("manager"), respondentOf(10))).toEqual(["longitudinal"]);
    expect(visibleTabsOf(resultOf(null), respondentOf(10))).toEqual(["longitudinal"]);
  });

  it("ほか（役職 leader・staff、役職 null で職業コード 10 以外）は採用向け・育成・定着・経年比較の 3 つ。役職が保存されていれば職業より優先", () => {
    const all = ["recruitment", "training", "longitudinal"];
    for (const role of ["leader", "staff"] as const) {
      expect(visibleTabsOf(resultOf(role), respondentOf(1)), role).toEqual(all);
      // 職業が責任者でも、役職が保存されていれば役職で決まる（11-2 の effectiveStaffRole）
      expect(visibleTabsOf(resultOf(role), respondentOf(10)), `${role} 10`).toEqual(all);
    }
    for (const code of [1, 2, 7, 8, 9]) {
      expect(visibleTabsOf(resultOf(null), respondentOf(code)), String(code)).toEqual(all);
    }
  });
});

const OWNER: Viewer = { uid: "owner1", organizationId: "org1", role: "owner" };
const ADMIN: Viewer = { uid: "admin1", organizationId: "org1", role: "admin" };

/** 経年比較の受験（受検者区分・送信日時・前回の結果を決めた値にする） */
function examOf(
  id: string,
  input: {
    readonly kind: RespondentKind;
    readonly submittedAt: string;
    readonly previousResultId?: string | null;
  },
): Result {
  const base = resultOf(null);
  return {
    ...base,
    id,
    respondentId: `resp${id}`,
    respondentKind: input.kind,
    submittedAt: new Date(input.submittedAt),
    previousResultId: input.previousResultId ?? null,
  };
}

describe("loadLongitudinalPair（11-6 §2.6.5・§3.7.7、11-7 §2.3）", () => {
  const getResultForLongitudinal = vi.mocked(resultsRepository.getResultForLongitudinal);
  const findNextResult = vi.mocked(resultsRepository.findNextResult);
  const getRespondent = vi.mocked(respondentsRepository.getRespondent);

  const previous = examOf("ResPrev1", { kind: "applicant", submittedAt: "2025-09-12T01:00:00Z" });
  const current = examOf("ResNow1", {
    kind: "applicant",
    submittedAt: "2026-10-04T05:30:00Z",
    previousResultId: "ResPrev1",
  });

  beforeEach(() => {
    vi.clearAllMocks();
    getResultForLongitudinal.mockResolvedValue(previous);
    findNextResult.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("前回の受検者の文書が無いときは前回なし（previous が null・access は visible）で、warn longitudinal.respondent_missing の項目は requestId と今回の resultId だけ", async () => {
    getRespondent.mockResolvedValue(null);
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const pair = await loadLongitudinalPair(OWNER, current, { requestId: "req-1" });
    expect(pair).toEqual({ access: "visible", previous: null, next: null });
    expect(getResultForLongitudinal).toHaveBeenCalledWith({
      organizationId: "org1",
      resultId: "ResPrev1",
    });
    expect(getRespondent).toHaveBeenCalledWith({ respondentId: "respResPrev1", viewer: OWNER });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("longitudinal.respondent_missing", {
      requestId: "req-1",
      resultId: "ResNow1",
    });
  });

  it("前回の受検者があれば前回あり（ログを出さない）", async () => {
    const respondent = respondentOf(1);
    getRespondent.mockResolvedValue(respondent);
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const pair = await loadLongitudinalPair(OWNER, current, { requestId: "req-1" });
    expect(pair).toEqual({
      access: "visible",
      previous: { result: previous, respondent },
      next: null,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it("表示制限（状態 1。オーナーでない管理者で前回が既存スタッフ）: 前回の受検者を読まず previous は null。次の受験は求め、見てよいかは区分で決める", async () => {
    getResultForLongitudinal.mockResolvedValue(
      examOf("ResPrev1", { kind: "executive", submittedAt: "2025-09-12T01:00:00Z" }),
    );
    const next = examOf("ResNext1", {
      kind: "executive",
      submittedAt: "2026-11-01T00:00:00Z",
      previousResultId: "ResNow1",
    });
    findNextResult.mockResolvedValue(next);
    const pair = await loadLongitudinalPair(ADMIN, current, { requestId: "req-1" });
    expect(pair).toEqual({
      access: "hidden",
      previous: null,
      next: { result: next, visible: false },
    });
    expect(getRespondent).not.toHaveBeenCalled();
    expect(findNextResult).toHaveBeenCalledWith({ organizationId: "org1", resultId: "ResNow1" });
    // オーナーには同じ受験が見える
    getRespondent.mockResolvedValue(respondentOf(1));
    const ownerPair = await loadLongitudinalPair(OWNER, current, { requestId: "req-1" });
    expect(ownerPair.access).toBe("visible");
    expect(ownerPair.next).toEqual({ result: next, visible: true });
  });

  it("次の受験を見てよいのは、閲覧範囲の区分で、送信日時が今回より後のときだけ（11-7 §2.2.4）", async () => {
    getRespondent.mockResolvedValue(respondentOf(1));
    const sameTime = examOf("ResNext1", {
      kind: "applicant",
      submittedAt: "2026-10-04T05:30:00Z",
      previousResultId: "ResNow1",
    });
    findNextResult.mockResolvedValue(sameTime);
    expect((await loadLongitudinalPair(ADMIN, current, { requestId: null })).next).toEqual({
      result: sameTime,
      visible: false,
    });
    const later = { ...sameTime, submittedAt: new Date("2026-10-04T05:30:00.001Z") };
    findNextResult.mockResolvedValue(later);
    expect((await loadLongitudinalPair(ADMIN, current, { requestId: null })).next).toEqual({
      result: later,
      visible: true,
    });
  });

  it("前回が無い（previousResultId が null）ときは前回を読まない。前回が有効でない（getResultForLongitudinal が null）なら前回なし", async () => {
    const first = examOf("ResFirst", { kind: "applicant", submittedAt: "2026-01-01T00:00:00Z" });
    expect(await loadLongitudinalPair(ADMIN, first, { requestId: null })).toEqual({
      access: "visible",
      previous: null,
      next: null,
    });
    expect(getResultForLongitudinal).not.toHaveBeenCalled();
    getResultForLongitudinal.mockResolvedValue(null);
    expect((await loadLongitudinalPair(ADMIN, current, { requestId: null })).previous).toBeNull();
    expect(getRespondent).not.toHaveBeenCalled();
  });
});

/** サーバの環境変数（Emulator 用のダミー値）。育成・定着と経年比較の版を決めた値にする */
function useEnv(trainingVersion: string, longitudinalVersion = ""): void {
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
    PDF_TOKEN_SECRET: "x".repeat(32),
    AI_TRAINING_PROMPT_VERSION: trainingVersion,
    AI_LONGITUDINAL_PROMPT_VERSION: longitudinalVersion,
    VERCEL: "",
    VERCEL_ENV: "",
  };
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  resetEnvCacheForTest();
}

describe("promptVersionOf・isAiKindEnabled（11-6 §2.7.4・§3.7.7）", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCacheForTest();
  });

  it("AI_TRAINING_PROMPT_VERSION=training-v1・AI_LONGITUDINAL_PROMPT_VERSION=longitudinal-v1: 採用向けは AI_PROMPT_VERSION の版、育成・定着と経年比較はそれぞれの版で有効", () => {
    useEnv("training-v1", "longitudinal-v1");
    expect(promptVersionOf("recruitment")).toBe("recruitment-v2");
    expect(promptVersionOf("training")).toBe("training-v1");
    expect(promptVersionOf("longitudinal")).toBe("longitudinal-v1");
    expect(isAiKindEnabled("recruitment")).toBe(true);
    expect(isAiKindEnabled("training")).toBe(true);
    expect(isAiKindEnabled("longitudinal")).toBe(true);
  });

  it("AI_TRAINING_PROMPT_VERSION・AI_LONGITUDINAL_PROMPT_VERSION が空（未設定と同じ）: その種類は null で無効。採用向けは有効のまま", () => {
    useEnv("", "");
    expect(promptVersionOf("recruitment")).toBe("recruitment-v2");
    expect(promptVersionOf("training")).toBeNull();
    expect(promptVersionOf("longitudinal")).toBeNull();
    expect(isAiKindEnabled("recruitment")).toBe(true);
    expect(isAiKindEnabled("training")).toBe(false);
    expect(isAiKindEnabled("longitudinal")).toBe(false);
    // 片方だけ設定すれば、その種類だけが有効
    useEnv("", "longitudinal-v1");
    expect(isAiKindEnabled("training")).toBe(false);
    expect(isAiKindEnabled("longitudinal")).toBe(true);
  });

  it("AI_TRAINING_PROMPT_VERSION・AI_LONGITUDINAL_PROMPT_VERSION が無い: その種類は null で無効", () => {
    useEnv("training-v1", "longitudinal-v1");
    vi.stubEnv("AI_TRAINING_PROMPT_VERSION", undefined);
    vi.stubEnv("AI_LONGITUDINAL_PROMPT_VERSION", undefined);
    resetEnvCacheForTest();
    expect(promptVersionOf("training")).toBeNull();
    expect(isAiKindEnabled("training")).toBe(false);
    expect(promptVersionOf("longitudinal")).toBeNull();
    expect(isAiKindEnabled("longitudinal")).toBe(false);
  });
});

/** 分析の文書（読み取りの形。今回の結果 ResNow1 の分析） */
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

describe("readableAiOutput（読めるかの判定。生成の開始のトランザクションとサービスの読み取りが共用する。11-6 §3.5 の 5・8）", () => {
  const { readableAiOutput } = aiAnalysesRepository;
  const result = { ...resultOf(null), id: "ResNow1" };
  const report = analysisOf("AiLong1", {
    kind: "longitudinal",
    output: validLongitudinalOutput(),
    previousResultId: "ResPrev1",
    usedTrainingAction: false,
  });

  it("同じ結果・組織・種類で、出力が種類のスキーマに合えば確かめた出力を返す（経年比較は前回の結果の ID と一手の有無も要る）", () => {
    expect(readableAiOutput(report, result, "longitudinal")).toEqual(validLongitudinalOutput());
    const training = analysisOf("AiTrain1", {
      kind: "training",
      output: validTrainingOutput(),
      trainingContext: CONTEXT,
    });
    // 採用向け・育成・定着は前回の結果の ID と一手の有無を見ない（null のまま読める）
    expect(readableAiOutput(training, result, "training")).toEqual(validTrainingOutput());
    const recruitment = analysisOf("AiRec1", { kind: "recruitment", output: validOutput() });
    expect(readableAiOutput(recruitment, result, "recruitment")).toEqual(validOutput());
  });

  it("保存の形（配列の中の配列を包んだもの）を戻してから確かめる", () => {
    const output = aiAnalysesRepository.toStoredAiOutput(validLongitudinalOutput());
    expect(output).not.toEqual(validLongitudinalOutput());
    const stored = analysisOf("AiLong1", {
      kind: "longitudinal",
      output,
      previousResultId: "ResPrev1",
      usedTrainingAction: false,
    });
    expect(readableAiOutput(stored, result, "longitudinal")).toEqual(validLongitudinalOutput());
  });

  it("文書が無い・結果や組織や種類が合わない・経年比較の 2 項目が無い・スキーマに合わないときは null", () => {
    const cases: [string, AiAnalysis | null, AiAnalysisKind][] = [
      ["文書が無い", null, "longitudinal"],
      ["結果が違う", { ...report, resultId: "ResOther1" }, "longitudinal"],
      ["組織が違う", { ...report, organizationId: "org2" }, "longitudinal"],
      ["種類が違う（経年比較の文書を育成・定着として読む）", report, "training"],
      [
        "種類が違う（経年比較の出力の形の育成・定着の文書）",
        { ...report, analysisKind: "training" },
        "longitudinal",
      ],
      ["前回の結果の ID が無い", { ...report, previousResultId: null }, "longitudinal"],
      ["一手の有無が無い", { ...report, usedTrainingAction: null }, "longitudinal"],
      ["スキーマに合わない", { ...report, output: validOutput() }, "longitudinal"],
    ];
    for (const [label, analysis, kind] of cases) {
      expect(readableAiOutput(analysis, result, kind), label).toBeNull();
    }
  });
});

describe("aiAnalyses.output の保存の形（toStoredAiOutput・fromStoredAiOutput。Firestore は配列の中に配列を持てない）", () => {
  const { fromStoredAiOutput, STORED_NESTED_ARRAY_KEY, toStoredAiOutput } = aiAnalysesRepository;

  /** 値の中に、配列を直接の要素に持つ配列があるか */
  function hasNestedArray(value: unknown): boolean {
    if (Array.isArray(value)) {
      return value.some((item) => Array.isArray(item) || hasNestedArray(item));
    }
    if (value !== null && typeof value === "object")
      return Object.values(value).some(hasNestedArray);
    return false;
  }

  it("経年比較の follow の組を { items: [...] } に包み（配列の中の配列が無くなる）、戻すと元と同じ。1 つの文字の組も同じに戻る", () => {
    for (const output of [
      validLongitudinalOutput(),
      buildLongitudinalStubOutput(longitudinalInput()),
    ]) {
      expect(hasNestedArray(output)).toBe(true);
      const stored = toStoredAiOutput(output);
      expect(hasNestedArray(stored)).toBe(false);
      const readings = stored.readings as { follow: unknown[] }[];
      expect(readings[0]?.follow[0]).toEqual({
        [STORED_NESTED_ARRAY_KEY]: output.readings[0]?.follow[0],
      });
      expect(fromStoredAiOutput(stored)).toEqual(output);
      // 元の出力は変えない
      expect(hasNestedArray(output)).toBe(true);
    }
    expect(STORED_NESTED_ARRAY_KEY).toBe("items");
  });

  it("採用向け・育成・定着の出力（配列の中の配列が無い）は形が変わらない。戻しても同じ", () => {
    for (const output of [validOutput(), validTrainingOutput()]) {
      expect(toStoredAiOutput({ ...output })).toEqual(output);
      expect(fromStoredAiOutput(output)).toEqual(output);
    }
  });

  it("もっと深い入れ子の配列と空の配列も包んで戻せる。配列の外の items の map と、items のほかのキーを持つ map は戻さない", () => {
    const value = { a: [[["x"], []], []], b: { items: ["y"] }, c: [{ items: ["z"], other: 1 }] };
    const stored = toStoredAiOutput(value);
    expect(hasNestedArray(stored)).toBe(false);
    expect(stored).toEqual({
      a: [{ items: [{ items: ["x"] }, { items: [] }] }, { items: [] }],
      b: { items: ["y"] },
      c: [{ items: ["z"], other: 1 }],
    });
    expect(fromStoredAiOutput(stored)).toEqual(value);
  });
});

describe("経年比較の DTO（buildAiKind。11-6 §3.6・§2.6.5）", () => {
  const getResultForLongitudinal = vi.mocked(resultsRepository.getResultForLongitudinal);
  const findNextResult = vi.mocked(resultsRepository.findNextResult);
  const getRespondent = vi.mocked(respondentsRepository.getRespondent);
  const getAiAnalysis = vi.mocked(aiAnalysesRepository.getAiAnalysis);

  const previous = examOf("ResPrev1", { kind: "applicant", submittedAt: "2025-10-03T03:00:00Z" });
  const base = examOf("ResNow1", {
    kind: "applicant",
    submittedAt: "2026-10-20T03:00:00Z",
    previousResultId: "ResPrev1",
  });
  const report = analysisOf("AiLong1", {
    kind: "longitudinal",
    output: validLongitudinalOutput(),
    previousResultId: "ResPrev1",
    usedTrainingAction: true,
    trainingContext: CONTEXT,
  });
  /** 生成済み（completed）の今回 */
  const completed: Result = {
    ...base,
    longitudinalAiStatus: "completed",
    longitudinalAiStartedAt: new Date("2026-11-01T00:00:00Z"),
    latestLongitudinalAiAnalysisId: "AiLong1",
  };
  const longitudinalOf = async (viewer: Viewer, result: Result): Promise<LongitudinalAiDto> => {
    const dto = await buildAiKind({ viewer, result, respondent: respondentOf(1) }, "longitudinal", {
      now: new Date("2026-11-05T00:00:00Z"),
      requestId: "req-1",
    });
    if (dto === null) throw new Error("経年比較の DTO がありません");
    return dto;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useEnv("training-v1", "longitudinal-v1");
    getResultForLongitudinal.mockResolvedValue(previous);
    findNextResult.mockResolvedValue(null);
    getRespondent.mockResolvedValue(respondentOf(1));
    getAiAnalysis.mockResolvedValue(report);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetEnvCacheForTest();
  });

  it("表示制限（オーナーでない管理者で、前回が既存スタッフ）: 状態を生成前の形（not_generated・開始日時と理由が null）で返し、最新の分析を読まない。enabled と next はそのまま（K-29）", async () => {
    getResultForLongitudinal.mockResolvedValue({ ...previous, respondentKind: "executive" });
    const next = examOf("ResNext1", {
      kind: "applicant",
      submittedAt: "2026-11-02T00:00:00Z",
      previousResultId: "ResNow1",
    });
    findNextResult.mockResolvedValue(next);
    for (const stored of [
      completed,
      {
        ...base,
        longitudinalAiStatus: "generating" as const,
        longitudinalAiStartedAt: new Date("2026-11-04T23:59:00Z"),
      },
      { ...base, longitudinalAiStatus: "failed" as const, longitudinalAiError: "timeout" },
    ]) {
      const dto = await longitudinalOf(ADMIN, stored);
      expect(dto, stored.longitudinalAiStatus).toMatchObject({
        status: "not_generated",
        startedAt: null,
        error: null,
        enabled: true,
        access: "hidden",
        previous: null,
        latest: null,
        next: { visible: true, submittedAt: "2026-11-02T00:00:00.000Z" },
        links: { exams: [], nextResultId: null, reexamLink: null },
      });
    }
    expect(getAiAnalysis).not.toHaveBeenCalled();
    // 有効でないときの enabled もそのまま
    useEnv("training-v1", "");
    expect((await longitudinalOf(ADMIN, completed)).enabled).toBe(false);
    // オーナーには、同じ受験が生成済みのまま見える
    const owner = await longitudinalOf(OWNER, completed);
    expect(owner).toMatchObject({ access: "visible", status: "completed" });
    expect(owner.latest).not.toBeNull();
  });

  it("前回があり生成済みで読めれば latest に出力・前回の結果の ID・一手の有無・8 項目の写し（状態は completed のまま）", async () => {
    const dto = await longitudinalOf(OWNER, completed);
    expect(dto).toMatchObject({
      status: "completed",
      startedAt: "2026-11-01T00:00:00.000Z",
      error: null,
      access: "visible",
      previous: { resultId: "ResPrev1" },
    });
    expect(dto.latest).toEqual({
      aiAnalysisId: "AiLong1",
      provider: "stub",
      model: "claude-opus-5",
      promptVersion: "longitudinal-v1",
      generatedAt: NOW.toDate().toISOString(),
      reliability: 76.2,
      output: validLongitudinalOutput(),
      previousResultId: "ResPrev1",
      trainingContext: CONTEXT,
      usedTrainingAction: true,
    });
    expect(getAiAnalysis).toHaveBeenCalledWith({
      aiAnalysisId: "AiLong1",
      resultId: "ResNow1",
      organizationId: "org1",
      kind: "longitudinal",
    });
    // 8 項目の写しが無い分析（一手なし）
    getAiAnalysis.mockResolvedValue({
      ...report,
      trainingContext: null,
      usedTrainingAction: false,
    });
    expect((await longitudinalOf(OWNER, completed)).latest).toMatchObject({
      trainingContext: null,
      usedTrainingAction: false,
    });
  });

  it("生成済みなのに読めない（ID が無い・文書が無い・参照が合わない・必須の項目が無い・前回の結果の ID や一手の有無が無い・スキーマに合わない）は failed・internal_error・latest null とログ ai.output_unreadable", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const cases: [string, Result, () => void, string | null][] = [
      [
        "最新の分析の ID が無い",
        { ...completed, latestLongitudinalAiAnalysisId: null },
        () => undefined,
        null,
      ],
      ["文書が無い", completed, () => getAiAnalysis.mockResolvedValue(null), null],
      [
        "参照が合わない",
        completed,
        () => getAiAnalysis.mockRejectedValue(new RepositoryError("AI_ANALYSIS_MISMATCH", "x")),
        null,
      ],
      [
        "必須の項目が無い",
        completed,
        () =>
          getAiAnalysis.mockRejectedValue(new MappingError("aiAnalyses の必須の項目がありません")),
        null,
      ],
      [
        "前回の結果の ID が無い",
        completed,
        () => getAiAnalysis.mockResolvedValue({ ...report, previousResultId: null }),
        "longitudinal-v1",
      ],
      [
        "前回の結果の ID が文書 ID の形でない",
        completed,
        () => getAiAnalysis.mockResolvedValue({ ...report, previousResultId: "Res/Prev1" }),
        "longitudinal-v1",
      ],
      [
        "一手の有無が真偽でない",
        completed,
        () =>
          getAiAnalysis.mockResolvedValue({
            ...report,
            usedTrainingAction: "yes" as unknown as boolean,
          }),
        "longitudinal-v1",
      ],
      [
        "スキーマに合わない（採用向けの形）",
        completed,
        () => getAiAnalysis.mockResolvedValue({ ...report, output: validOutput() }),
        "longitudinal-v1",
      ],
    ];
    for (const [label, result, arrange, promptVersion] of cases) {
      getAiAnalysis.mockReset();
      warn.mockClear();
      arrange();
      const dto = await longitudinalOf(OWNER, result);
      expect(dto, label).toMatchObject({
        status: "failed",
        error: "internal_error",
        latest: null,
        access: "visible",
        previous: { resultId: "ResPrev1" },
      });
      expect(warn, label).toHaveBeenCalledWith("ai.output_unreadable", {
        resultId: "ResNow1",
        kind: "longitudinal",
        aiAnalysisId: result.latestLongitudinalAiAnalysisId,
        promptVersion,
      });
    }
  });

  it("前回が無い（つながりが無い・前回の結果が無い・前回の受検者が無い）ときは分析を読まず、状態は保存値のまま（latest null）", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const cases: [string, Result, () => void][] = [
      ["つながりが無い", { ...completed, previousResultId: null }, () => undefined],
      ["前回の結果が無い", completed, () => getResultForLongitudinal.mockResolvedValue(null)],
      ["前回の受検者が無い", completed, () => getRespondent.mockResolvedValue(null)],
    ];
    for (const [label, result, arrange] of cases) {
      vi.clearAllMocks();
      getResultForLongitudinal.mockResolvedValue(previous);
      getRespondent.mockResolvedValue(respondentOf(1));
      getAiAnalysis.mockResolvedValue(report);
      arrange();
      const dto = await longitudinalOf(OWNER, result);
      expect(dto, label).toMatchObject({
        status: "completed",
        error: null,
        previous: null,
        latest: null,
      });
      expect(getAiAnalysis, label).not.toHaveBeenCalled();
    }
  });

  it("オーナーでない管理者には、前回の ID があるのに前回が無い（前回の結果が無い・前回の受検者が無い）とき、生成済み・生成中・失敗のどれも状態を生成前の形（not_generated・開始日時と理由が null）で返し、分析を読まない（access は visible のまま。比べた前回が既存スタッフの受験だったかもしれないので見せすぎないほうに倒す。11-6 §2.6.5 の 1.4 版）。オーナーには保存値のまま。前回の ID が無いときと、前回があるときは、オーナーでない管理者にも保存値のまま", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const stored: Result[] = [
      completed,
      {
        ...base,
        longitudinalAiStatus: "generating",
        longitudinalAiStartedAt: new Date("2026-11-04T23:59:00Z"),
      },
      {
        ...base,
        longitudinalAiStatus: "failed",
        longitudinalAiStartedAt: new Date("2026-11-04T23:00:00Z"),
        longitudinalAiError: "timeout",
      },
    ];
    const lost: [string, () => void][] = [
      ["前回の結果が無い", () => getResultForLongitudinal.mockResolvedValue(null)],
      ["前回の受検者が無い", () => getRespondent.mockResolvedValue(null)],
    ];
    const savedOf = (result: Result) => ({
      status: result.longitudinalAiStatus,
      startedAt: result.longitudinalAiStartedAt?.toISOString() ?? null,
      error: result.longitudinalAiError,
    });
    for (const result of stored) {
      for (const [label, arrange] of lost) {
        const name = `${label}・${result.longitudinalAiStatus}`;
        vi.clearAllMocks();
        getResultForLongitudinal.mockResolvedValue(previous);
        getRespondent.mockResolvedValue(respondentOf(1));
        getAiAnalysis.mockResolvedValue(report);
        arrange();
        const owner = await longitudinalOf(OWNER, result);
        expect(owner, name).toMatchObject({ ...savedOf(result), access: "visible", latest: null });
        const admin = await longitudinalOf(ADMIN, result);
        // 状態のほか（表示権限・今回・前回・次の受験・受験回）はオーナーと同じ
        expect(admin, name).toEqual({
          ...owner,
          status: "not_generated",
          startedAt: null,
          error: null,
        });
        expect(admin, name).toMatchObject({ enabled: true, previous: null });
        expect(getAiAnalysis, name).not.toHaveBeenCalled();
      }
      // 前回の ID が無い（つながりが無い）なら、オーナーでない管理者にも保存値のまま
      vi.clearAllMocks();
      expect(
        await longitudinalOf(ADMIN, { ...result, previousResultId: null }),
        `つながりが無い・${result.longitudinalAiStatus}`,
      ).toMatchObject({ ...savedOf(result), access: "visible", previous: null, latest: null });
    }
    // 前回がある（求職者の前回）なら、オーナーでない管理者にも保存値と読めたレポート
    vi.clearAllMocks();
    getResultForLongitudinal.mockResolvedValue(previous);
    getRespondent.mockResolvedValue(respondentOf(1));
    getAiAnalysis.mockResolvedValue(report);
    const visible = await longitudinalOf(ADMIN, completed);
    expect(visible).toMatchObject({
      ...savedOf(completed),
      access: "visible",
      previous: { resultId: "ResPrev1" },
    });
    expect(visible.latest).not.toBeNull();
  });

  it("生成済みでない（生成前・生成中・失敗）ときは分析を読まず、状態は保存値のまま", async () => {
    for (const stored of [
      base,
      {
        ...base,
        longitudinalAiStatus: "generating" as const,
        longitudinalAiStartedAt: new Date("2026-11-04T23:59:00Z"),
        latestLongitudinalAiAnalysisId: "AiLong1",
      },
      {
        ...base,
        longitudinalAiStatus: "failed" as const,
        longitudinalAiError: "invalid_json",
        latestLongitudinalAiAnalysisId: "AiLong1",
      },
    ]) {
      const dto = await longitudinalOf(OWNER, stored);
      expect(dto.status).toBe(stored.longitudinalAiStatus);
      expect(dto.error).toBe(stored.longitudinalAiError);
      expect(dto.latest).toBeNull();
    }
    expect(getAiAnalysis).not.toHaveBeenCalled();
  });
});

describe("readTrainingAction（経年比較の入力の育成・定着の一手。11-6 §2.6.8）", () => {
  const getAiAnalysis = vi.mocked(aiAnalysesRepository.getAiAnalysis);
  const source = {
    viewer: OWNER,
    result: { ...resultOf(null), id: "ResNow1" },
    respondent: respondentOf(1),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("ID が null なら読まず、ログも出さない（一手なし）", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    expect(await readTrainingAction(source, null)).toBeNull();
    expect(getAiAnalysis).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("読める育成・定着の分析は、urgent から一手を取り出す（育成・定着の種類で読む）", async () => {
    getAiAnalysis.mockResolvedValue(
      analysisOf("AiTrain1", {
        kind: "training",
        output: validTrainingOutput(),
        trainingContext: CONTEXT,
      }),
    );
    expect(await readTrainingAction(source, "AiTrain1")).toEqual({
      why: validTrainingOutput().urgent.why,
      actions: [
        "今週：10 分の面談で最近の様子を聞く。",
        "聞き方：責めずに、困っていることから聞く。",
        "報告の型を一緒に決める。",
      ],
    });
    expect(getAiAnalysis).toHaveBeenCalledWith({
      aiAnalysisId: "AiTrain1",
      resultId: "ResNow1",
      organizationId: "org1",
      kind: "training",
    });
  });

  it("読めない（文書が無い・参照が合わない・必須の項目が無い・スキーマに合わない）ときは一手なしにして、ログ ai.output_unreadable（kind は training）", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const arrangements: [() => void, string | null][] = [
      [() => getAiAnalysis.mockResolvedValue(null), null],
      [
        () => getAiAnalysis.mockRejectedValue(new RepositoryError("AI_ANALYSIS_MISMATCH", "x")),
        null,
      ],
      [() => getAiAnalysis.mockRejectedValue(new MappingError("x")), null],
      [
        () =>
          getAiAnalysis.mockResolvedValue(
            analysisOf("AiTrain1", { kind: "training", output: validLongitudinalOutput() }),
          ),
        "training-v1",
      ],
    ];
    for (const [arrange, promptVersion] of arrangements) {
      getAiAnalysis.mockReset();
      warn.mockClear();
      arrange();
      expect(await readTrainingAction(source, "AiTrain1")).toBeNull();
      expect(warn).toHaveBeenCalledWith("ai.output_unreadable", {
        resultId: "ResNow1",
        kind: "training",
        aiAnalysisId: "AiTrain1",
        promptVersion,
      });
    }
  });

  it("そのほかの例外は投げ直す（生成は failed・internal_error になる）", async () => {
    getAiAnalysis.mockRejectedValue(new Error("firestore unavailable"));
    await expect(readTrainingAction(source, "AiTrain1")).rejects.toThrow("firestore unavailable");
  });
});
