// 再受験と経年比較のサービスの純関数と受験回のつながり（11-7 §5.1）: M7-keinen-07 buildReexamLink、M7-keinen-08 isReexamBandShown、
// M7-keinen-09 selectCandidates（と滞留の判定 isLongitudinalBusy）、M7-keinen-10 buildLongitudinalLinks（results-repository の
// getResultForLongitudinal・findNextResult を差し替える）。組み合わせの本文のスキーマ（11-7 §3.5.3）。組み合わせの相手の受験の
// 確かめ直し（04 §5 冒頭の 2・3。リポジトリの読み取りとトランザクションを差し替える）。Emulator 不要
import { Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminContext } from "@/lib/auth/admin-context";
import type { Viewer } from "@/lib/auth/claims";
import type { Respondent, Result } from "@/lib/db/domain";
import { toRespondent } from "@/lib/db/mappers/documents";
import { toResult, toResultDocFields } from "@/lib/db/mappers/result";
import * as longitudinalRepository from "@/lib/db/repositories/longitudinal-repository";
import * as respondentsRepository from "@/lib/db/repositories/respondents-repository";
import * as resultsRepository from "@/lib/db/repositories/results-repository";
import type { RespondentKind, ResultDoc } from "@/lib/db/types";
import { scoreAnswers } from "@/lib/scoring/score";
import { AI_STALE_AFTER_MS } from "@/lib/services/ai-analysis";
import type { LongitudinalPair } from "@/lib/services/ai-area";
import {
  buildLongitudinalLinks,
  buildReexamLink,
  isLongitudinalBusy,
  isReexamBandShown,
  linkLongitudinalPrevious,
  selectCandidates,
  type LinkCandidateExam,
} from "@/lib/services/longitudinal";
import { linkLongitudinalInputSchema } from "@/lib/services/schemas/admin-longitudinal";
import { addOneYearInTokyo } from "@/lib/utils/tokyo-time";
import { resetEnvCacheForTest } from "@/lib/utils/env";

import { cyclicAnswers } from "../scoring/helpers";

// 受験回のたどりと、組み合わせの今回・相手の読み取りだけを差し替える（ほかの関数は元のまま。Firestore には接続しない）
vi.mock("@/lib/db/repositories/results-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof resultsRepository>();
  return { ...mod, getResult: vi.fn(), getResultForLongitudinal: vi.fn(), findNextResult: vi.fn() };
});
// 組み合わせのトランザクション（Firestore を読み書きする）と、組み合わせた後の応答が読む受検者を差し替える
vi.mock("@/lib/db/repositories/longitudinal-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof longitudinalRepository>();
  return { ...mod, linkPreviousResult: vi.fn() };
});
vi.mock("@/lib/db/repositories/respondents-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof respondentsRepository>();
  return { ...mod, getRespondent: vi.fn() };
});

const BASE_URL = "https://example.invalid";

/** サーバの環境変数（Emulator 用のダミー値。appBaseUrl() が NEXT_PUBLIC_APP_BASE_URL を読む） */
function useEnv(appBaseUrl: string): void {
  const env = {
    NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "localhost",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-tekisei",
    NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app-id",
    FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
    FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
    NEXT_PUBLIC_APP_BASE_URL: appBaseUrl,
    AI_PROVIDER: "stub",
    AI_MODEL: "claude-opus-5",
    AI_PROMPT_VERSION: "recruitment-v2",
    PDF_TOKEN_SECRET: "x".repeat(32),
    VERCEL: "",
    VERCEL_ENV: "",
  };
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  resetEnvCacheForTest();
}

function restoreEnv(): void {
  vi.unstubAllEnvs();
  resetEnvCacheForTest();
}

const NOW = Timestamp.fromMillis(Date.parse("2026-11-05T03:00:00Z"));

/** 経年比較の受験（受検者区分・送信日時・前回の結果だけを決めた値にする。ほかは架空の保存値） */
function examOf(
  id: string,
  input: {
    readonly kind?: RespondentKind;
    readonly submittedAt: string;
    readonly previousResultId?: string | null;
  },
): Result {
  const kind = input.kind ?? "applicant";
  const doc: ResultDoc = {
    ...toResultDocFields(scoreAnswers(cyclicAnswers())),
    organizationId: "org1",
    respondentId: `resp${id}`,
    sessionId: `sess${id}`,
    respondentKind: kind,
    teamCode: null,
    isExcluded: false,
    submittedAt: Timestamp.fromDate(new Date(input.submittedAt)),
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

function respondentOf(result: Result): Respondent {
  return toRespondent(result.respondentId, {
    organizationId: "org1",
    kind: result.respondentKind,
    name: "テストテスト 経年",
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

const OWNER: Viewer = { uid: "owner1", organizationId: "org1", role: "owner" };
const ADMIN: Viewer = { uid: "admin1", organizationId: "org1", role: "admin" };

describe("M7-keinen-07 buildReexamLink（11-7 §2.8・§3.5.1、11-1 §2.2.8）", () => {
  afterEach(restoreEnv);

  it("{アプリの URL}/exam?q={組織}&p=executives&prev={結果}", () => {
    expect(buildReexamLink("OrgExample0000000001", "ResExampleNow0000001", BASE_URL)).toBe(
      "https://example.invalid/exam?q=OrgExample0000000001&p=executives&prev=ResExampleNow0000001",
    );
  });

  it("organizationId と resultId を encodeURIComponent する（/ や & を含む値）", () => {
    expect(buildReexamLink("org/1&p=user", "res/2&q=x", BASE_URL)).toBe(
      "https://example.invalid/exam?q=org%2F1%26p%3Duser&p=executives&prev=res%2F2%26q%3Dx",
    );
  });

  it("既定のアプリの URL は NEXT_PUBLIC_APP_BASE_URL（末尾の / を除く）", () => {
    useEnv("https://example.invalid/");
    expect(buildReexamLink("Org1", "Res1")).toBe(
      "https://example.invalid/exam?q=Org1&p=executives&prev=Res1",
    );
  });
});

describe("M7-keinen-08 isReexamBandShown（11-7 §2.9・§3.5.4。11-6 の isOneYearPassed と同じ「<」）", () => {
  it("受験日に 1 年を足した日時ちょうどは偽、1 ミリ秒後は真（1 ミリ秒前も偽）", () => {
    const submittedAt = new Date("2025-10-13T03:21:09.456Z");
    const oneYear = addOneYearInTokyo(submittedAt).getTime();
    expect(isReexamBandShown(submittedAt, false, new Date(oneYear - 1))).toBe(false);
    expect(isReexamBandShown(submittedAt, false, new Date(oneYear))).toBe(false);
    expect(isReexamBandShown(submittedAt, false, new Date(oneYear + 1))).toBe(true);
  });

  it("東京 2024-02-29 00:30 の受験は、東京 2025-03-01 00:30 の後から真", () => {
    const submittedAt = new Date("2024-02-28T15:30:00.000Z"); // 東京 2024-02-29 00:30
    expect(isReexamBandShown(submittedAt, false, new Date("2025-02-28T15:30:00.000Z"))).toBe(false);
    expect(isReexamBandShown(submittedAt, false, new Date("2025-02-28T15:30:00.001Z"))).toBe(true);
  });

  it("次の受験（見えない受験も含む）があれば、1 年が過ぎても偽", () => {
    const submittedAt = new Date("2024-01-01T00:00:00.000Z");
    const now = new Date("2026-01-01T00:00:00.000Z");
    expect(isReexamBandShown(submittedAt, false, now)).toBe(true);
    expect(isReexamBandShown(submittedAt, true, now)).toBe(false);
  });
});

describe("M7-keinen-09 selectCandidates（11-7 §2.10.2）", () => {
  const at = (iso: string) => new Date(iso);
  const T = "2026-06-01T00:00:00.000Z";

  /** 候補（今回より前・後の送信日時と、前回・状態を決めた値にする） */
  const exam = (
    resultId: string,
    submittedAt: string,
    extra: Partial<LinkCandidateExam & { readonly name: string }> = {},
  ): LinkCandidateExam & { readonly name: string } => ({
    resultId,
    submittedAt: at(submittedAt),
    name: "見本 花子",
    previousResultId: null,
    longitudinalBusy: false,
    ...extra,
  });

  const current = {
    resultId: "ResNow",
    submittedAt: at(T),
    name: "見本 花子",
    previousResultId: "ResPrev",
    longitudinalBusy: false,
    hasNext: false,
  };
  const liveResultIds = new Set([
    "ResNow",
    "ResPrev",
    "ResSame",
    "ResNewValidPrev",
    "ResNewDeletedPrev",
    "ResNewBusy",
    "ResOldLinked",
    "ResOld",
    "ResLinker",
    "ResSomeone",
  ]);
  // ResOldLinked はほかの受験（閲覧範囲の外の受験を含む）の前回になっている。条件 2（今回の有効な前回）を単独で確かめるため、
  // 今回が指す ResPrev はこの集合に入れない（実際の組織では今回から指されるので入る）
  const linkedPreviousIds = new Set(["ResOldLinked"]);
  const visible = [
    exam("ResNow", T),
    exam("ResPrev", "2025-06-01T00:00:00.000Z"),
    exam("ResSame", T),
    exam("ResNewValidPrev", "2026-07-01T00:00:00.000Z", { previousResultId: "ResSomeone" }),
    exam("ResNewDeletedPrev", "2026-08-01T00:00:00.000Z", { previousResultId: "ResDeleted" }),
    exam("ResNewBusy", "2026-09-01T00:00:00.000Z", { longitudinalBusy: true }),
    exam("ResOldLinked", "2026-03-01T00:00:00.000Z"),
    exam("ResOld", "2026-02-01T00:00:00.000Z"),
  ];

  it("5 つの条件で外れる（今回・今回の有効な前回・同じ受験日・新しい候補の前回あり／生成中か生成済み・古い候補でほかの前回）", () => {
    const ids = selectCandidates({ current, visible, linkedPreviousIds, liveResultIds }).map(
      (c) => c.resultId,
    );
    expect(ids.sort()).toEqual(["ResNewDeletedPrev", "ResOld"].sort());
  });

  it("今回に次の受験（見えない受験も含む）があれば新しい候補が、今回が生成中・生成済みなら古い候補が外れる", () => {
    expect(
      selectCandidates({
        current: { ...current, hasNext: true },
        visible,
        linkedPreviousIds,
        liveResultIds,
      }).map((c) => c.resultId),
    ).toEqual(["ResOld"]);
    expect(
      selectCandidates({
        current: { ...current, longitudinalBusy: true },
        visible,
        linkedPreviousIds,
        liveResultIds,
      }).map((c) => c.resultId),
    ).toEqual(["ResNewDeletedPrev"]);
  });

  it("滞留した生成中（開始から AI_STALE_AFTER_MS 以上・開始日時なし）は生成中とみなさず外さない。生成中（未満）と生成済みは外す", () => {
    const now = at("2026-06-10T00:00:00.000Z");
    const startedAgo = (ms: number) => new Date(now.getTime() - ms);
    expect(isLongitudinalBusy({ status: "completed", startedAt: null }, now)).toBe(true);
    expect(
      isLongitudinalBusy(
        { status: "generating", startedAt: startedAgo(AI_STALE_AFTER_MS - 1) },
        now,
      ),
    ).toBe(true);
    expect(
      isLongitudinalBusy({ status: "generating", startedAt: startedAgo(AI_STALE_AFTER_MS) }, now),
    ).toBe(false);
    expect(isLongitudinalBusy({ status: "generating", startedAt: null }, now)).toBe(false);
    expect(isLongitudinalBusy({ status: "failed", startedAt: startedAgo(1) }, now)).toBe(false);
    expect(isLongitudinalBusy({ status: "not_generated", startedAt: null }, now)).toBe(false);

    // 滞留した生成中の新しい候補は出る。滞留していない生成中の新しい候補は出ない
    const staleBusy = isLongitudinalBusy(
      { status: "generating", startedAt: startedAgo(AI_STALE_AFTER_MS) },
      now,
    );
    const freshBusy = isLongitudinalBusy(
      { status: "generating", startedAt: startedAgo(AI_STALE_AFTER_MS - 1) },
      now,
    );
    const candidates = selectCandidates({
      current: { ...current, previousResultId: null },
      visible: [
        exam("ResStale", "2026-07-01T00:00:00.000Z", { longitudinalBusy: staleBusy }),
        exam("ResFresh", "2026-07-02T00:00:00.000Z", { longitudinalBusy: freshBusy }),
      ],
      linkedPreviousIds: new Set(),
      liveResultIds: new Set(["ResNow", "ResStale", "ResFresh"]),
    });
    expect(candidates.map((c) => c.resultId)).toEqual(["ResStale"]);
  });

  it("並び: 同じ氏名（空白を除いた完全一致）→ 受験日の差の小さい順 → 受験日の新しい順 → resultId の昇順（文字の < で比べる）", () => {
    const base = { ...current, previousResultId: null, name: "見本　花子 " };
    const list = [
      exam("ResOtherNear", "2026-05-31T00:00:00.000Z", { name: "別人 一郎" }), // 差 1 日・違う氏名
      exam("ResSameFar", "2025-06-01T00:00:00.000Z", { name: "見本花子" }), // 差 1 年・同じ氏名
      exam("ResSameEarlier", "2026-05-29T00:00:00.000Z"), // 差 3 日（前）
      exam("ResSameLater", "2026-06-04T00:00:00.000Z"), // 差 3 日（後。ID の昇順とは逆の並びになる）
      exam("a1", "2026-05-20T00:00:00.000Z"), // 差 12 日（同じ日時が 2 つ）
      exam("B1", "2026-05-20T00:00:00.000Z"),
      exam("ResSameNear", "2026-05-30T00:00:00.000Z", { name: " 見本 花子" }), // 差 2 日
    ];
    const ids = selectCandidates({
      current: base,
      visible: list,
      linkedPreviousIds: new Set(),
      liveResultIds: new Set(["ResNow", ...list.map((c) => c.resultId)]),
    }).map((c) => c.resultId);
    expect(ids).toEqual([
      "ResSameNear",
      "ResSameLater",
      "ResSameEarlier",
      "B1",
      "a1",
      "ResSameFar",
      "ResOtherNear",
    ]);
  });

  it("項目は resultId・name・submittedAt（ISO）・later・sameName の 5 つだけ（電話番号などは入れない）", () => {
    const withExtra = [
      {
        ...exam("ResLater", "2026-07-01T00:00:00.000Z", { name: "別人 一郎" }),
        respondentId: "resp1",
        phoneNumber: "00000000000",
      },
      { ...exam("ResEarlier", "2026-05-01T00:00:00.000Z"), respondentId: "resp2" },
    ];
    const candidates = selectCandidates({
      current: { ...current, previousResultId: null },
      visible: withExtra,
      linkedPreviousIds: new Set(),
      liveResultIds: new Set(["ResNow", "ResLater", "ResEarlier"]),
    });
    expect(candidates).toEqual([
      {
        resultId: "ResEarlier",
        name: "見本 花子",
        submittedAt: "2026-05-01T00:00:00.000Z",
        later: false,
        sameName: true,
      },
      {
        resultId: "ResLater",
        name: "別人 一郎",
        submittedAt: "2026-07-01T00:00:00.000Z",
        later: true,
        sameName: false,
      },
    ]);
    for (const candidate of candidates) {
      expect(Object.keys(candidate).sort()).toEqual(
        ["later", "name", "resultId", "sameName", "submittedAt"].sort(),
      );
    }
  });
});

describe("M7-keinen-10 buildLongitudinalLinks（11-7 §2.2.4・§3.5.1。リポジトリを差し替える）", () => {
  const getResultForLongitudinal = vi.mocked(resultsRepository.getResultForLongitudinal);
  const findNextResult = vi.mocked(resultsRepository.findNextResult);
  const now = new Date("2026-11-05T03:00:00.000Z");

  /** 架空の組織の受験を ID で引く（前回は ID で、次の受験は previousResultId で探す。Q-M7-1 と同じ） */
  function useResults(results: readonly Result[]): void {
    const byId = new Map(results.map((r) => [r.id, r]));
    getResultForLongitudinal.mockImplementation(async ({ resultId }) => byId.get(resultId) ?? null);
    findNextResult.mockImplementation(
      async ({ resultId }) => results.find((r) => r.previousResultId === resultId) ?? null,
    );
  }

  /** loadLongitudinalPair と同じ形の pair（前回は表示制限でないときだけ。次の受験の見てよいかは区分と送信日時） */
  function pairOf(viewer: Viewer, result: Result, results: readonly Result[]): LongitudinalPair {
    const previousResult = results.find((r) => r.id === result.previousResultId) ?? null;
    const nextResult = results.find((r) => r.previousResultId === result.id) ?? null;
    const canView = viewer.role !== "admin";
    const hidden =
      !canView &&
      (result.respondentKind === "executive" || previousResult?.respondentKind === "executive");
    return {
      access: hidden ? "hidden" : "visible",
      previous:
        hidden || previousResult === null
          ? null
          : { result: previousResult, respondent: respondentOf(previousResult) },
      next:
        nextResult === null
          ? null
          : {
              result: nextResult,
              visible:
                (nextResult.respondentKind === "applicant" || canView) &&
                nextResult.submittedAt > result.submittedAt,
            },
    };
  }

  const ids = (links: Awaited<ReturnType<typeof buildLongitudinalLinks>>) =>
    links.exams.map((e) => e.resultId);
  const readIds = (mock: typeof getResultForLongitudinal | typeof findNextResult) =>
    mock.mock.calls.map(([input]) => input.resultId);

  beforeEach(() => {
    vi.clearAllMocks();
    useEnv(BASE_URL);
  });
  afterEach(restoreEnv);

  // 1 回目（求職者）← 2 回目（求職者。オーナーが組み合わせた）← 3 回目（既存スタッフの再受験）
  const first = examOf("ResFirst", { submittedAt: "2025-09-12T01:00:00.000Z" });
  const second = examOf("ResSecond", {
    submittedAt: "2026-03-04T05:30:00.000Z",
    previousResultId: "ResFirst",
  });
  const third = examOf("ResThird", {
    kind: "executive",
    submittedAt: "2026-10-04T05:30:00.000Z",
    previousResultId: "ResSecond",
  });
  const chain = [first, second, third];

  it("オーナーが 3 回のつながりの真ん中を開く: exams が古い順に 3 件、nextResultId が 3 回目、reexamLink が null。前回と次の受験は読み直さない", async () => {
    useResults(chain);
    const links = await buildLongitudinalLinks({
      viewer: OWNER,
      result: second,
      pair: pairOf(OWNER, second, chain),
      forPrint: false,
      now,
    });
    expect(links).toEqual({
      exams: [
        { resultId: "ResFirst", submittedAt: "2025-09-12T01:00:00.000Z" },
        { resultId: "ResSecond", submittedAt: "2026-03-04T05:30:00.000Z" },
        { resultId: "ResThird", submittedAt: "2026-10-04T05:30:00.000Z" },
      ],
      nextResultId: "ResThird",
      reexamLink: null,
      generatedAt: "2026-11-05T03:00:00.000Z",
    });
    // 前回（1 回目）と次の受験（3 回目）は pair の値を使う。読むのは 3 回目の次の受験の検索だけ
    expect(readIds(getResultForLongitudinal)).toEqual([]);
    expect(readIds(findNextResult)).toEqual(["ResThird"]);
  });

  it("5 回のつながりの真ん中: 古い側は pair の前回の前から、新しい側は pair の次の受験の次から読む", async () => {
    const r1 = examOf("R1", { submittedAt: "2022-01-01T00:00:00.000Z" });
    const r2 = examOf("R2", { submittedAt: "2023-01-01T00:00:00.000Z", previousResultId: "R1" });
    const r3 = examOf("R3", { submittedAt: "2024-01-01T00:00:00.000Z", previousResultId: "R2" });
    const r4 = examOf("R4", { submittedAt: "2025-01-01T00:00:00.000Z", previousResultId: "R3" });
    const r5 = examOf("R5", { submittedAt: "2026-01-01T00:00:00.000Z", previousResultId: "R4" });
    const results = [r1, r2, r3, r4, r5];
    useResults(results);
    const links = await buildLongitudinalLinks({
      viewer: OWNER,
      result: r3,
      pair: pairOf(OWNER, r3, results),
      forPrint: false,
      now,
    });
    expect(ids(links)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
    expect(links.nextResultId).toBe("R4");
    expect(readIds(getResultForLongitudinal)).toEqual(["R1"]);
    expect(readIds(findNextResult)).toEqual(["R4", "R5"]);
  });

  it("オーナーでない管理者: 並びは既存スタッフの受験で止まり、見えない次の受験の nextResultId は null（reexamLink も null）", async () => {
    useResults(chain);
    const links = await buildLongitudinalLinks({
      viewer: ADMIN,
      result: second,
      pair: pairOf(ADMIN, second, chain),
      forPrint: false,
      now,
    });
    expect(links).toEqual({
      exams: [
        { resultId: "ResFirst", submittedAt: "2025-09-12T01:00:00.000Z" },
        { resultId: "ResSecond", submittedAt: "2026-03-04T05:30:00.000Z" },
      ],
      nextResultId: null,
      reexamLink: null,
      generatedAt: "2026-11-05T03:00:00.000Z",
    });
    expect(findNextResult).not.toHaveBeenCalled();

    // 古い側も既存スタッフの受験で止まる（その前は読まない）
    const x0 = examOf("X0", { submittedAt: "2023-01-01T00:00:00.000Z" });
    const x1 = examOf("X1", {
      kind: "executive",
      submittedAt: "2024-01-01T00:00:00.000Z",
      previousResultId: "X0",
    });
    const x2 = examOf("X2", { submittedAt: "2025-01-01T00:00:00.000Z", previousResultId: "X1" });
    const x3 = examOf("X3", { submittedAt: "2026-01-01T00:00:00.000Z", previousResultId: "X2" });
    const older = [x0, x1, x2, x3];
    vi.clearAllMocks();
    useResults(older);
    const adminLinks = await buildLongitudinalLinks({
      viewer: ADMIN,
      result: x3,
      pair: pairOf(ADMIN, x3, older),
      forPrint: false,
      now,
    });
    expect(ids(adminLinks)).toEqual(["X2", "X3"]);
    expect(readIds(getResultForLongitudinal)).toEqual(["X1"]);
    // オーナーには既存スタッフの受験も並ぶ
    const ownerLinks = await buildLongitudinalLinks({
      viewer: OWNER,
      result: x3,
      pair: pairOf(OWNER, x3, older),
      forPrint: false,
      now,
    });
    expect(ids(ownerLinks)).toEqual(["X0", "X1", "X2", "X3"]);
  });

  it("オーナーでない管理者: 新しい側も、見える次の受験のさらに次が既存スタッフの受験ならそこで止まる（その受験の ID と受験日を並べない。K-29）", async () => {
    // 1 回目（求職者）← 2 回目（求職者）← 3 回目（既存スタッフの再受験）の 1 回目を開く
    const y1 = examOf("Y1", { submittedAt: "2024-01-01T00:00:00.000Z" });
    const y2 = examOf("Y2", { submittedAt: "2025-01-01T00:00:00.000Z", previousResultId: "Y1" });
    const y3 = examOf("Y3", {
      kind: "executive",
      submittedAt: "2026-01-01T00:00:00.000Z",
      previousResultId: "Y2",
    });
    const newer = [y1, y2, y3];
    useResults(newer);
    const adminLinks = await buildLongitudinalLinks({
      viewer: ADMIN,
      result: y1,
      pair: pairOf(ADMIN, y1, newer),
      forPrint: false,
      now,
    });
    expect(ids(adminLinks)).toEqual(["Y1", "Y2"]);
    expect(adminLinks.nextResultId).toBe("Y2");
    expect(adminLinks.reexamLink).toBeNull();
    // 見える次の受験（2 回目）の次を 1 回だけ探し、既存スタッフの 3 回目で止まる
    expect(readIds(findNextResult)).toEqual(["Y2"]);
    // オーナーには既存スタッフの受験も並ぶ
    vi.clearAllMocks();
    useResults(newer);
    const ownerLinks = await buildLongitudinalLinks({
      viewer: OWNER,
      result: y1,
      pair: pairOf(OWNER, y1, newer),
      forPrint: false,
      now,
    });
    expect(ids(ownerLinks)).toEqual(["Y1", "Y2", "Y3"]);
  });

  it("表示制限（状態 1・7）は exams が []、nextResultId・reexamLink が null で、受験回をたどらない", async () => {
    useResults(chain);
    const empty = {
      exams: [],
      nextResultId: null,
      reexamLink: null,
      generatedAt: now.toISOString(),
    };
    // 状態 1: オーナーでない管理者が、前回が既存スタッフの受験を開いた
    const prevExecutive = examOf("ResExecFirst", {
      kind: "executive",
      submittedAt: "2025-01-01T00:00:00.000Z",
    });
    const afterExecutive = examOf("ResAfterExec", {
      submittedAt: "2026-01-01T00:00:00.000Z",
      previousResultId: "ResExecFirst",
    });
    const state1 = pairOf(ADMIN, afterExecutive, [prevExecutive, afterExecutive]);
    expect(state1.access).toBe("hidden");
    expect(
      await buildLongitudinalLinks({
        viewer: ADMIN,
        result: afterExecutive,
        pair: state1,
        forPrint: false,
        now,
      }),
    ).toEqual(empty);
    // 状態 7: 前回が無く、次の受験が見えない（既存スタッフ）
    const lone = examOf("ResLone", { submittedAt: "2025-01-01T00:00:00.000Z" });
    const executiveNext = examOf("ResExecNext", {
      kind: "executive",
      submittedAt: "2026-01-01T00:00:00.000Z",
      previousResultId: "ResLone",
    });
    const state7 = pairOf(ADMIN, lone, [lone, executiveNext]);
    expect(state7).toMatchObject({ access: "visible", previous: null, next: { visible: false } });
    expect(
      await buildLongitudinalLinks({
        viewer: ADMIN,
        result: lone,
        pair: state7,
        forPrint: false,
        now,
      }),
    ).toEqual(empty);
    expect(getResultForLongitudinal).not.toHaveBeenCalled();
    expect(findNextResult).not.toHaveBeenCalled();
  });

  it("前回も次の受験も無い: exams は今回だけで、reexamLink が再受験リンク。forPrint なら reexamLink が null", async () => {
    const lone = examOf("ResLone", { submittedAt: "2025-01-01T00:00:00.000Z" });
    useResults([lone]);
    const pair = pairOf(ADMIN, lone, [lone]);
    expect(
      await buildLongitudinalLinks({ viewer: ADMIN, result: lone, pair, forPrint: false, now }),
    ).toEqual({
      exams: [{ resultId: "ResLone", submittedAt: "2025-01-01T00:00:00.000Z" }],
      nextResultId: null,
      reexamLink: "https://example.invalid/exam?q=org1&p=executives&prev=ResLone",
      generatedAt: "2026-11-05T03:00:00.000Z",
    });
    expect(
      (await buildLongitudinalLinks({ viewer: ADMIN, result: lone, pair, forPrint: true, now }))
        .reexamLink,
    ).toBeNull();
    // 前回だけがある受験でも、次の受験が無ければ再受験リンクを作る（印刷では作らない）
    const after = examOf("ResAfter", {
      submittedAt: "2026-01-01T00:00:00.000Z",
      previousResultId: "ResLone",
    });
    useResults([lone, after]);
    const afterPair = pairOf(OWNER, after, [lone, after]);
    const screen = await buildLongitudinalLinks({
      viewer: OWNER,
      result: after,
      pair: afterPair,
      forPrint: false,
      now,
    });
    expect(screen.reexamLink).toBe(
      "https://example.invalid/exam?q=org1&p=executives&prev=ResAfter",
    );
    expect(ids(screen)).toEqual(["ResLone", "ResAfter"]);
    const print = await buildLongitudinalLinks({
      viewer: OWNER,
      result: after,
      pair: afterPair,
      forPrint: true,
      now,
    });
    expect(print).toEqual({ ...screen, reexamLink: null });
  });

  it("見えない次の受験（閲覧範囲の区分でも送信日時が今回より後でない。I-M7-1 により起きない守り）は並びに足さず、たどらない", async () => {
    const prev = examOf("ResGuardPrev", { submittedAt: "2025-01-01T00:00:00.000Z" });
    const current = examOf("ResGuardNow", {
      submittedAt: "2026-01-01T00:00:00.000Z",
      previousResultId: "ResGuardPrev",
    });
    const notLater = examOf("ResGuardNext", {
      submittedAt: "2026-01-01T00:00:00.000Z",
      previousResultId: "ResGuardNow",
    });
    useResults([prev, current, notLater]);
    const pair = pairOf(OWNER, current, [prev, current, notLater]);
    expect(pair.next).toEqual({ result: notLater, visible: false });
    const links = await buildLongitudinalLinks({
      viewer: OWNER,
      result: current,
      pair,
      forPrint: false,
      now,
    });
    expect(ids(links)).toEqual(["ResGuardPrev", "ResGuardNow"]);
    expect(links.nextResultId).toBeNull();
    // 次の受験はある（見えないだけ）ので、再受験リンクは作らない
    expect(links.reexamLink).toBeNull();
    expect(findNextResult).not.toHaveBeenCalled();
  });

  it("輪のある並び（I-M7-1 により起きない守り）: すでに並びにある受験で止まる", async () => {
    // 古い側: 今回 C の前回 B、B の前回 A、A の前回が B（輪）
    const a = examOf("CycA", { submittedAt: "2024-01-01T00:00:00.000Z", previousResultId: "CycB" });
    const b = examOf("CycB", { submittedAt: "2025-01-01T00:00:00.000Z", previousResultId: "CycA" });
    const c = examOf("CycC", { submittedAt: "2026-01-01T00:00:00.000Z", previousResultId: "CycB" });
    useResults([a, b, c]);
    findNextResult.mockResolvedValue(null);
    const older = await buildLongitudinalLinks({
      viewer: OWNER,
      result: c,
      pair: {
        access: "visible",
        previous: { result: b, respondent: respondentOf(b) },
        next: null,
      },
      forPrint: false,
      now,
    });
    expect(ids(older)).toEqual(["CycA", "CycB", "CycC"]);
    expect(readIds(getResultForLongitudinal)).toEqual(["CycA"]);

    // 新しい側: 今回 P の次の受験 Q、Q の次の受験として P が返る（輪）
    vi.clearAllMocks();
    const p = examOf("CycP", { submittedAt: "2025-01-01T00:00:00.000Z" });
    const q = examOf("CycQ", { submittedAt: "2026-01-01T00:00:00.000Z", previousResultId: "CycP" });
    findNextResult.mockResolvedValue(p);
    const newer = await buildLongitudinalLinks({
      viewer: OWNER,
      result: p,
      pair: { access: "visible", previous: null, next: { result: q, visible: true } },
      forPrint: false,
      now,
    });
    expect(ids(newer)).toEqual(["CycP", "CycQ"]);
    expect(readIds(findNextResult)).toEqual(["CycQ"]);
  });

  it("古い側の読み取りは 50 回まで（pair の前回は数えない）。新しい側は pair の次の受験を含めて 20 件まで（検索は 19 回）", async () => {
    // 古い側: R0 ← R1 ← … ← R59 ← R60（今回）
    const olderChain = Array.from({ length: 61 }, (_, i) =>
      examOf(`Old${i}`, {
        submittedAt: new Date(Date.UTC(2020, 0, 1 + i)).toISOString(),
        previousResultId: i === 0 ? null : `Old${i - 1}`,
      }),
    );
    const current = olderChain[60]!;
    useResults(olderChain);
    const older = await buildLongitudinalLinks({
      viewer: OWNER,
      result: current,
      pair: pairOf(OWNER, current, olderChain),
      forPrint: false,
      now,
    });
    expect(getResultForLongitudinal).toHaveBeenCalledTimes(50);
    // pair の前回（Old59）と読んだ 50 件（Old58〜Old9）と今回
    expect(ids(older)).toEqual(olderChain.slice(9).map((r) => r.id));
    expect(older.exams).toHaveLength(52);

    // 新しい側: N0（今回）→ N1 → … → N30
    vi.clearAllMocks();
    const newerChain = Array.from({ length: 31 }, (_, i) =>
      examOf(`New${i}`, {
        submittedAt: new Date(Date.UTC(2024, 0, 1 + i)).toISOString(),
        previousResultId: i === 0 ? null : `New${i - 1}`,
      }),
    );
    const head = newerChain[0]!;
    useResults(newerChain);
    const newer = await buildLongitudinalLinks({
      viewer: OWNER,
      result: head,
      pair: pairOf(OWNER, head, newerChain),
      forPrint: false,
      now,
    });
    expect(findNextResult).toHaveBeenCalledTimes(19);
    expect(ids(newer)).toEqual(newerChain.slice(0, 21).map((r) => r.id));
    expect(newer.nextResultId).toBe("New1");
  });
});

describe("組み合わせの本文のスキーマ（11-7 §3.5.3。strictObject）", () => {
  it("otherResultId は文書 ID の形。余分なキー・形の違う値・欠けは拒む", () => {
    expect(linkLongitudinalInputSchema.parse({ otherResultId: "ResExampleOld0000001" })).toEqual({
      otherResultId: "ResExampleOld0000001",
    });
    for (const bad of [
      { otherResultId: "ResExampleOld0000001", extra: 1 },
      { otherResultId: "res/1" },
      { otherResultId: "" },
      { otherResultId: 1 },
      {},
      null,
    ]) {
      expect(linkLongitudinalInputSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("（ID なし）組み合わせの相手の受験の確かめ直し（04 §5 冒頭の 2・3。11-7 §3.5.3 の手順 1）", () => {
  const getResult = vi.mocked(resultsRepository.getResult);
  const findNextResult = vi.mocked(resultsRepository.findNextResult);
  const linkPreviousResult = vi.mocked(longitudinalRepository.linkPreviousResult);
  const getRespondent = vi.mocked(respondentsRepository.getRespondent);

  const contextOf = (viewer: Viewer): AdminContext => ({
    uid: viewer.uid,
    organizationId: viewer.organizationId,
    role: viewer.role,
    canViewExecutives: viewer.role !== "admin",
    email: null,
    displayName: "テストテスト 管理者",
    dismissedAnnouncements: new Set(),
    request: { requestId: "req-1", ipAddress: "127.0.0.1", userAgent: "vitest" },
  });

  beforeEach(() => {
    useEnv(BASE_URL);
    getResult.mockReset();
    findNextResult.mockReset().mockResolvedValue(null);
    linkPreviousResult.mockReset().mockResolvedValue({ changed: true, resetState: false });
    getRespondent
      .mockReset()
      .mockImplementation(async ({ respondentId }) =>
        respondentOf(
          examOf(respondentId.replace(/^resp/, ""), { submittedAt: "2026-10-04T05:30:00Z" }),
        ),
      );
  });
  afterEach(restoreEnv);

  it("リポジトリが閲覧範囲の外の相手（他組織・論理削除済み・オーナーでない管理者に既存スタッフ）を返しても、サービスでも確かめ直して 404 RESULT_NOT_FOUND にし、組み合わせを書かない（今回は見える受験）", async () => {
    const current = examOf("Now1", { submittedAt: "2026-10-04T05:30:00Z" });
    const base = examOf("Old1", { submittedAt: "2025-10-03T01:00:00Z" });
    for (const [label, viewer, other] of [
      ["他組織", OWNER, { ...base, organizationId: "org2" }],
      ["論理削除済み", OWNER, { ...base, deletedAt: new Date("2026-10-05T00:00:00Z") }],
      ["既存スタッフ（オーナーでない管理者）", ADMIN, { ...base, respondentKind: "executive" }],
    ] as const) {
      getResult.mockImplementation(async ({ resultId }) =>
        resultId === current.id ? current : other,
      );
      await expect(
        linkLongitudinalPrevious(contextOf(viewer), current.id, { otherResultId: other.id }),
        label,
      ).rejects.toMatchObject({ status: 404, code: "RESULT_NOT_FOUND" });
      expect(linkPreviousResult, label).not.toHaveBeenCalled();
    }
  });

  it("対照: 見える相手なら組み合わせのトランザクションへ進み、今回の経年比較の応答を返す", async () => {
    const current = examOf("Now1", { submittedAt: "2026-10-04T05:30:00Z" });
    const other = examOf("Old1", { submittedAt: "2025-10-03T01:00:00Z" });
    getResult.mockImplementation(async ({ resultId }) =>
      resultId === current.id ? current : other,
    );
    const body = await linkLongitudinalPrevious(contextOf(ADMIN), current.id, {
      otherResultId: other.id,
    });
    expect(linkPreviousResult).toHaveBeenCalledTimes(1);
    expect(linkPreviousResult.mock.calls[0]![0]).toMatchObject({
      newerResultId: current.id,
      olderResultId: other.id,
      viewedResultId: current.id,
    });
    expect(body).toMatchObject({ resultId: current.id, kind: "longitudinal", access: "visible" });
  });
});
