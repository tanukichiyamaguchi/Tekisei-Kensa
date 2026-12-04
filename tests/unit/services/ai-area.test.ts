// M7-ai-01（11-6 §5.1）: visibleTabsOf（11-6 §2.2・§3.7.7、K-21）。表示上の役職が責任者の受験は採用向け・育成・定着を出さず、
// 経年比較のタブだけ（["longitudinal"]）。ほかは 3 つ。種類ごとの版と有効かどうか（promptVersionOf・isAiKindEnabled。11-6 §2.7.4・
// §3.7.7。育成・定着は AI_TRAINING_PROMPT_VERSION があるときだけ有効）。loadLongitudinalPair（11-6 §2.6.5・§3.7.7）の前回の受検者が
// 無いとき（前回なしとして扱い、warn longitudinal.respondent_missing は requestId と今回の resultId だけ）と表示制限（状態 1）は、
// リポジトリの関数を差し替えて確かめる。buildAiArea は結合テスト（M7-ai-34）で確かめる。Emulator 不要
import { Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Viewer } from "@/lib/auth/claims";
import type { Respondent, Result } from "@/lib/db/domain";
import { toRespondent } from "@/lib/db/mappers/documents";
import { toResult, toResultDocFields } from "@/lib/db/mappers/result";
import * as respondentsRepository from "@/lib/db/repositories/respondents-repository";
import * as resultsRepository from "@/lib/db/repositories/results-repository";
import type { RespondentDoc, RespondentKind, ResultDoc, StaffRole } from "@/lib/db/types";
import { scoreAnswers } from "@/lib/scoring/score";
import { isAiKindEnabled, promptVersionOf } from "@/lib/services/ai-analysis";
import { loadLongitudinalPair, visibleTabsOf } from "@/lib/services/ai-area";
import { resetEnvCacheForTest } from "@/lib/utils/env";
import { logger } from "@/lib/utils/logger";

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

describe("promptVersionOf・isAiKindEnabled（11-6 §2.7.4・§3.7.7）", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCacheForTest();
  });

  const useEnv = (trainingVersion: string) => {
    const env = {
      NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "localhost",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-tekisei",
      NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app-id",
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      AI_PROVIDER: "stub",
      AI_MODEL: "claude-opus-5",
      AI_PROMPT_VERSION: "recruitment-v2",
      PDF_TOKEN_SECRET: "x".repeat(32),
      AI_TRAINING_PROMPT_VERSION: trainingVersion,
      VERCEL: "",
      VERCEL_ENV: "",
    };
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    resetEnvCacheForTest();
  };

  it("AI_TRAINING_PROMPT_VERSION=training-v1: 採用向けは AI_PROMPT_VERSION の版、育成・定着は training-v1 で有効。経年比較は版の環境変数がまだ無く null で無効（PR-7.11b）", () => {
    useEnv("training-v1");
    expect(promptVersionOf("recruitment")).toBe("recruitment-v2");
    expect(promptVersionOf("training")).toBe("training-v1");
    expect(promptVersionOf("longitudinal")).toBeNull();
    expect(isAiKindEnabled("recruitment")).toBe(true);
    expect(isAiKindEnabled("training")).toBe(true);
    expect(isAiKindEnabled("longitudinal")).toBe(false);
  });

  it("AI_TRAINING_PROMPT_VERSION が空（未設定と同じ）: 育成・定着は null で無効。採用向けは有効のまま", () => {
    useEnv("");
    expect(promptVersionOf("recruitment")).toBe("recruitment-v2");
    expect(promptVersionOf("training")).toBeNull();
    expect(promptVersionOf("longitudinal")).toBeNull();
    expect(isAiKindEnabled("recruitment")).toBe(true);
    expect(isAiKindEnabled("training")).toBe(false);
  });

  it("AI_TRAINING_PROMPT_VERSION が無い: 育成・定着は null で無効", () => {
    useEnv("training-v1");
    vi.stubEnv("AI_TRAINING_PROMPT_VERSION", undefined);
    resetEnvCacheForTest();
    expect(promptVersionOf("training")).toBeNull();
    expect(isAiKindEnabled("training")).toBe(false);
  });
});
