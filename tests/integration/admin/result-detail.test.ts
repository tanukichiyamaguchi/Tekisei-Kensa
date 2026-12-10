// I-35 結果詳細（04 §5.4）: results 1 + respondents 1 + 最新 aiAnalyses（採用向け・育成・定着の生成済みの分）と、経年比較の前回の結果と
// 受検者・次の受験の検索・受験回のたどり・経年比較の最新の分析（表示制限でなく、前回があり、作成済みのときだけ）（11-6 §3.5、11-7 §3.5.1）
// から作られ、指標キーが識別子のまま。AI 解説の領域は ai（AiAreaDto。11-6 §3.6。経年比較は links とレポート（latest）を含む）、1 年経過の
// 帯は reexamBadge（11-7 §3.5.4）。M7-keinen-27（links）・28（reexamBadge と読み取りの回数）。採用向け・育成・定着の応答と印刷用ページの
// データ（表示中のタブが採用向け）が経年比較の前回・次の受験・受験回を読まないこと（11-6 1.3 版 §3.7.7・§3.7.8 の buildAiKind）も、同じ
// 読み取りのスパイで確かめる。
// 経年比較は結合テストの環境変数（AI_LONGITUDINAL_PROMPT_VERSION=longitudinal-v1）で有効で、作成済みのレポートは生成の API（スタブ）で
// 作る。受験日を 1 年より前にするのは 11-7 §5 の例外の直接書き込み（テスト名に書く。08 D08-18）
import { Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getAiRoute } from "@/app/api/v1/admin/results/[resultId]/ai-analysis/[kind]/route";
import { GET as getResultRoute } from "@/app/api/v1/admin/results/[resultId]/route";
import { setAiProviderForTest } from "@/lib/ai/provider";
import { createStubProvider } from "@/lib/ai/providers/stub";
import type { AiAnalysisOutput } from "@/lib/ai/types";
import { issuePdfToken } from "@/lib/auth/pdf-token";
import { COLLECTIONS } from "@/lib/db/collections";
import * as aiAnalysesRepository from "@/lib/db/repositories/ai-analyses-repository";
import * as respondentsRepository from "@/lib/db/repositories/respondents-repository";
import * as resultsRepository from "@/lib/db/repositories/results-repository";
import type { AiKindResponse } from "@/lib/services/dto/ai";
import type { ResultDetailDto } from "@/lib/services/dto/result";
import { loadPrintData } from "@/lib/services/print-data";
import {
  APTITUDE_KEYS,
  APTITUDE_TYPE_KEYS,
  COMPATIBILITY_KEYS,
  RISK_KEYS,
  SOCIAL_STYLE_KEYS,
  TRAIT_KEYS,
} from "@/lib/scoring/types";
import { SCORING_VERSION } from "@/lib/scoring/version";

import {
  createAdmin,
  createOrganizationWithOwner,
  cyclicAnswers,
  meta,
  submitAnswerSet,
  uniformAnswers,
  type TestAdmin,
  type TestOrganization,
} from "../helpers/fixtures";
import { getDocForTest, listDocs, writeDocForTest } from "../helpers/firestore";
import {
  examRefOf,
  longitudinalApi,
  longitudinalExamOf,
  reexamLinkOf,
  stableLinks,
} from "../helpers/longitudinal";
import type { SubmitOptions } from "../helpers/respondent-api";
import { callRoute, errorCode } from "../helpers/routes";

// 読み取りの回数をリポジトリ関数のスパイで数える（08 I-35: getDocForTest の呼び出しではなく）。経年比較の前回と受験回の古い側
// （getResultForLongitudinal）、次の受験と受験回の新しい側（findNextResult）も数える（11-7 §3.5.1）
vi.mock("@/lib/db/repositories/results-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof resultsRepository>();
  return {
    ...mod,
    getResult: vi.fn(mod.getResult),
    getResultForLongitudinal: vi.fn(mod.getResultForLongitudinal),
    findNextResult: vi.fn(mod.findNextResult),
    listResults: vi.fn(mod.listResults),
    fetchPopulation: vi.fn(mod.fetchPopulation),
  };
});
vi.mock("@/lib/db/repositories/respondents-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof respondentsRepository>();
  return {
    ...mod,
    getRespondent: vi.fn(mod.getRespondent),
    getRespondentsByIds: vi.fn(mod.getRespondentsByIds),
  };
});
vi.mock("@/lib/db/repositories/ai-analyses-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof aiAnalysesRepository>();
  return { ...mod, getAiAnalysis: vi.fn(mod.getAiAnalysis) };
});

/** 付録D §2 のスキーマに合う出力（保存した出力は読むときにスキーマで確かめる。11-6 §2.3.4） */
const output: AiAnalysisOutput = {
  summary: "テスト用の要約",
  verdict: { sokusenryoku: "高い", teichaku_risk: "低い", sougou: "推奨" },
  strengths: ["強み 1"],
  cautions: ["注意点 1"],
  questions: [{ q: "質問 1", intent: "意図 1" }],
  retention: {
    levers: [
      { label: "関わり方", text: "関わり方の文" },
      { label: "任せ方", text: "任せ方の文" },
      { label: "認め方", text: "認め方の文" },
      { label: "伸ばし方", text: "伸ばし方の文" },
    ],
    sign: "兆候",
    action: "対応",
  },
};

const getDetail = (admin: TestAdmin, resultId: string) =>
  callRoute(getResultRoute, {
    method: "GET",
    url: `/api/v1/admin/results/${resultId}`,
    params: { resultId },
    cookieHeader: admin.cookieHeader,
  });

async function detailBody(admin: TestAdmin, resultId: string): Promise<ResultDetailDto> {
  const res = await getDetail(admin, resultId);
  expect(res.status).toBe(200);
  return (await res.json()) as ResultDetailDto;
}

/** 結果詳細 1 回の読み取り（リポジトリ関数の呼び出しの回数） */
async function detailWithReads(admin: TestAdmin, resultId: string) {
  vi.clearAllMocks();
  const body = await detailBody(admin, resultId);
  const count = (fn: unknown) => vi.mocked(fn as () => unknown).mock.calls.length;
  return {
    body,
    reads: {
      getResult: count(resultsRepository.getResult),
      getRespondent: count(respondentsRepository.getRespondent),
      getAiAnalysis: count(aiAnalysesRepository.getAiAnalysis),
      getResultForLongitudinal: count(resultsRepository.getResultForLongitudinal),
      findNextResult: count(resultsRepository.findNextResult),
      listResults: count(resultsRepository.listResults),
      fetchPopulation: count(resultsRepository.fetchPopulation),
      getRespondentsByIds: count(respondentsRepository.getRespondentsByIds),
    },
  };
}

/** 結果 1・受検者 1・次の受験の検索 1（前回なし・生成前） */
const BASE_READS = {
  getResult: 1,
  getRespondent: 1,
  getAiAnalysis: 0,
  getResultForLongitudinal: 0,
  findNextResult: 1,
  listResults: 0,
  fetchPopulation: 0,
  getRespondentsByIds: 0,
} as const;

/** 経年比較のレポートを作る（生成の API。遅延なしのスタブ）。応答は作成済みで、読めるレポートがある */
async function generateReport(
  who: TestAdmin,
  resultId: string,
  previousResultId: string,
): Promise<void> {
  setAiProviderForTest(createStubProvider({ delayMs: 0 }));
  const res = await longitudinalApi.generate(who, resultId, previousResultId);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ status: "completed", latest: { previousResultId } });
}

let org: TestOrganization;
let owner: TestAdmin;
let admin: TestAdmin;
let withAi: Awaited<ReturnType<typeof submitAnswerSet>>;
let withoutAi: Awaited<ReturnType<typeof submitAnswerSet>>;
let aiAnalysisId: string;

/** 受検者 API で受験を送信する（previousResultId を付けると再受験リンクの受験になり、既存スタッフ扱い。11-1 §2.2.8） */
const submit = (options: SubmitOptions = {}) =>
  submitAnswerSet(org, cyclicAnswers(), { name: "見本 花子", ...options });

beforeAll(async () => {
  const created = await createOrganizationWithOwner("詳細テスト歯科");
  owner = created.owner;
  org = created.org;
  admin = await createAdmin(org, "admin");
  withAi = await submitAnswerSet(org, uniformAnswers(2), { name: "詳細 太郎" });
  withoutAi = await submitAnswerSet(org, uniformAnswers(4), { name: "詳細 花子" });
  // AI 解説の生成は M5。ここでは保存用のリポジトリ関数（02 §8.6）で 1 件作る
  ({ aiAnalysisId } = await aiAnalysesRepository.saveAiAnalysis({
    resultId: withAi.resultId,
    viewer: { uid: owner.uid, organizationId: org.organizationId, role: "owner" },
    kind: "recruitment",
    generated: {
      output,
      rawText: JSON.stringify(output),
      model: "stub-model",
      promptVersion: "recruitment-v1",
      analysisKind: "recruitment",
      usage: null,
      stopReason: null,
      requestId: null,
    },
    provider: "stub",
    reliability: 80,
    meta,
  }));
});

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  setAiProviderForTest(null);
});

describe("I-35 GET /admin/results/{resultId}", () => {
  it("results・respondents・採用向けの最新 aiAnalyses を 1 回ずつ読み、経年比較は次の受験を 1 回だけ探して（前回が無いので前回を読まず、次の受験も無いので受験回をたどらない）、ResultDetailDto の形（reexamBadge と経年比較の links を含む）で返す", async () => {
    const res = await getDetail(owner, withAi.resultId);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ResultDetailDto;

    expect(vi.mocked(resultsRepository.getResult)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(respondentsRepository.getRespondent)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(aiAnalysesRepository.getAiAnalysis)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(aiAnalysesRepository.getAiAnalysis)).toHaveBeenCalledWith(
      expect.objectContaining({ aiAnalysisId, resultId: withAi.resultId, kind: "recruitment" }),
    );
    expect(vi.mocked(resultsRepository.getResultForLongitudinal)).not.toHaveBeenCalled();
    expect(vi.mocked(resultsRepository.findNextResult)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(resultsRepository.findNextResult)).toHaveBeenCalledWith({
      organizationId: org.organizationId,
      resultId: withAi.resultId,
    });
    expect(vi.mocked(resultsRepository.listResults)).not.toHaveBeenCalled();
    expect(vi.mocked(resultsRepository.fetchPopulation)).not.toHaveBeenCalled();
    expect(vi.mocked(respondentsRepository.getRespondentsByIds)).not.toHaveBeenCalled();

    expect(Object.keys(body).sort()).toEqual(
      [
        "ai",
        "reexamBadge",
        "respondent",
        "resultId",
        "scores",
        "scoringVersion",
        "submittedAt",
      ].sort(),
    );
    expect(body.resultId).toBe(withAi.resultId);
    // 受験から 1 年たっていない（11-7 §3.5.4）
    expect(body.reexamBadge).toBe(false);
    expect(body.scoringVersion).toBe(SCORING_VERSION);
    expect(body.respondent).toEqual({
      respondentId: withAi.respondentId,
      name: "詳細 太郎",
      occupationCode: 2,
      kind: "applicant",
      diagnosisExperience: "first_time",
      teamCode: null,
      isExcluded: false,
    });
    // 電話番号は詳細に含めない（04 §5.4）
    expect(JSON.stringify(body)).not.toContain("090-0000-0000");

    // 指標キーは識別子のまま（04 D04-28）
    expect(Object.keys(body.scores.traits).sort()).toEqual([...TRAIT_KEYS].sort());
    expect(Object.keys(body.scores.compatibility).sort()).toEqual([...COMPATIBILITY_KEYS].sort());
    expect(Object.keys(body.scores.aptitudes).sort()).toEqual([...APTITUDE_KEYS].sort());
    expect(Object.keys(body.scores.risks).sort()).toEqual([...RISK_KEYS].sort());
    expect(Object.keys(body.scores.aptitudeTypeScores).sort()).toEqual(
      [...APTITUDE_TYPE_KEYS].sort(),
    );
    expect(Object.keys(body.scores.socialStyles).sort()).toEqual([...SOCIAL_STYLE_KEYS].sort());
    const stored = await getDocForTest<{ traits: Record<string, number> }>(
      COLLECTIONS.results,
      withAi.resultId,
    );
    expect(body.scores.traits).toEqual(stored!.traits);

    expect(Object.keys(body.ai).sort()).toEqual(
      ["longitudinal", "recruitment", "training", "visibleTabs"].sort(),
    );
    expect(body.ai.visibleTabs).toEqual(["recruitment", "training", "longitudinal"]);
    expect(body.ai.recruitment).toMatchObject({ status: "completed", error: null, enabled: true });
    expect(body.ai.recruitment?.latest).toMatchObject({
      aiAnalysisId,
      provider: "stub",
      model: "stub-model",
      promptVersion: "recruitment-v1",
      reliability: 80,
      output,
    });
    expect(Object.keys(body.ai.recruitment ?? {})).not.toContain("resultId");
    // 育成・定着は結合テストの環境変数（AI_TRAINING_PROMPT_VERSION）で有効。生成前なので 8 項目は null
    expect(body.ai.training).toEqual({
      status: "not_generated",
      startedAt: null,
      error: null,
      enabled: true,
      context: null,
      latest: null,
    });
    // 経年比較は結合テストの環境変数で有効（enabled true）。前回も次の受験も無いので、受験回は今回だけで再受験リンクがあり、レポートは
    // 読まない（11-7 §3.5.1、11-6 §3.6）
    expect({
      ...body.ai.longitudinal,
      links: stableLinks(body.ai.longitudinal.links),
    }).toEqual({
      status: "not_generated",
      startedAt: null,
      error: null,
      enabled: true,
      access: "visible",
      current: await longitudinalExamOf(withAi.resultId),
      previous: null,
      next: null,
      links: {
        exams: [await examRefOf(withAi.resultId)],
        nextResultId: null,
        reexamLink: reexamLinkOf(org.organizationId, withAi.resultId),
      },
      latest: null,
    });
  });

  it("AI 解説が未生成なら aiAnalyses を読まず latest = null", async () => {
    const res = await getDetail(owner, withoutAi.resultId);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ResultDetailDto;
    expect(vi.mocked(aiAnalysesRepository.getAiAnalysis)).not.toHaveBeenCalled();
    expect({
      ...body.ai,
      longitudinal: { ...body.ai.longitudinal, links: stableLinks(body.ai.longitudinal.links) },
    }).toEqual({
      visibleTabs: ["recruitment", "training", "longitudinal"],
      recruitment: {
        status: "not_generated",
        startedAt: null,
        error: null,
        enabled: true,
        latest: null,
      },
      training: {
        status: "not_generated",
        startedAt: null,
        error: null,
        enabled: true,
        context: null,
        latest: null,
      },
      longitudinal: {
        status: "not_generated",
        startedAt: null,
        error: null,
        enabled: true,
        access: "visible",
        current: await longitudinalExamOf(withoutAi.resultId),
        previous: null,
        next: null,
        links: {
          exams: [await examRefOf(withoutAi.resultId)],
          nextResultId: null,
          reexamLink: reexamLinkOf(org.organizationId, withoutAi.resultId),
        },
        latest: null,
      },
    });
  });

  it("閲覧ごとに result.view を 1 件記録する（details は空、氏名を含まない）", async () => {
    const before = (await listDocs(COLLECTIONS.auditLogs)).filter(
      (d) => d.data.action === "result.view" && d.data.targetId === withoutAi.resultId,
    ).length;
    await getDetail(owner, withoutAi.resultId);
    const logs = (await listDocs(COLLECTIONS.auditLogs)).filter(
      (d) => d.data.action === "result.view" && d.data.targetId === withoutAi.resultId,
    );
    expect(logs).toHaveLength(before + 1);
    expect(logs.at(-1)!.data.details).toEqual({});
  });

  it("K-19 より前に保存された旧職業コード 9（その他）の受検者も表示できる（例外的な直接書き込みで旧データを再現）", async () => {
    await writeDocForTest(COLLECTIONS.respondents, withoutAi.respondentId, { occupationCode: 9 });
    const res = await getDetail(owner, withoutAi.resultId);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ResultDetailDto;
    expect(body.respondent.occupationCode).toBe(9);
  });

  it("経年比較のレポートを作成済み（生成の API とスタブ。前回あり・表示制限でない）の結果は、経年比較の最新の分析も 1 回読む（読み取りは 11-6 §3.5 の回数: 結果 1・受検者 2（今回と前回）・前回 1・次の受験の検索 1・経年比較の最新の分析 1。前回に前回が無いので受験回はそれ以上たどらない）。ai.longitudinal はレポート（latest）を含み、GET …/ai-analysis/longitudinal と同じ（オーナーとオーナーでない管理者とも）", async () => {
    const a = await submit();
    const b = await submit();
    expect((await longitudinalApi.linkTo(owner, b.resultId, a.resultId)).status).toBe(200);
    await generateReport(owner, b.resultId, a.resultId);
    const analysisId = (await getDocForTest<{ latestLongitudinalAiAnalysisId: string }>(
      COLLECTIONS.results,
      b.resultId,
    ))!.latestLongitudinalAiAnalysisId;

    for (const who of [owner, admin]) {
      const { body, reads } = await detailWithReads(who, b.resultId);
      expect(reads).toEqual({
        ...BASE_READS,
        getRespondent: 2,
        getResultForLongitudinal: 1,
        getAiAnalysis: 1,
      });
      expect(vi.mocked(aiAnalysesRepository.getAiAnalysis)).toHaveBeenCalledWith(
        expect.objectContaining({
          aiAnalysisId: analysisId,
          resultId: b.resultId,
          kind: "longitudinal",
        }),
      );
      expect(body.ai.longitudinal).toMatchObject({
        access: "visible",
        status: "completed",
        previous: await longitudinalExamOf(a.resultId),
        latest: {
          aiAnalysisId: analysisId,
          previousResultId: a.resultId,
          usedTrainingAction: false,
        },
      });
      const stateRes = await longitudinalApi.state(who, b.resultId);
      expect(stateRes.status).toBe(200);
      const state = (await stateRes.json()) as Extract<
        AiKindResponse,
        { readonly kind: "longitudinal" }
      >;
      expect({
        resultId: b.resultId,
        kind: "longitudinal",
        ...body.ai.longitudinal,
        links: stableLinks(body.ai.longitudinal.links),
      }).toEqual({ ...state, links: stableLinks(state.links) });
    }
  });

  it("文書 ID の形式でなければ 404 NOT_FOUND、存在しなければ 404 RESULT_NOT_FOUND", async () => {
    const bad = await getDetail(owner, "not/a/doc");
    expect(bad.status).toBe(404);
    expect(await errorCode(bad)).toBe("NOT_FOUND");
    const missing = await getDetail(owner, "NoSuchResult00000000");
    expect(missing.status).toBe(404);
    expect(await errorCode(missing)).toBe("RESULT_NOT_FOUND");
  });
});

describe("M7-keinen-27 経年比較の応答の links（11-7 §3.5.1）", () => {
  async function longitudinalState(admin: TestAdmin, resultId: string) {
    const res = await longitudinalApi.state(admin, resultId);
    expect(res.status).toBe(200);
    return (await res.json()) as Extract<AiKindResponse, { readonly kind: "longitudinal" }>;
  }

  it("前回も次の受験も無い受験は、受験回が今回だけで、再受験リンクが {NEXT_PUBLIC_APP_BASE_URL}/exam?q={組織}&p=executives&prev={今回}。結果詳細と GET …/ai-analysis/longitudinal の links は同じで、generatedAt はそれぞれの基準時刻（応答を作った時刻）", async () => {
    const a = await submit();
    const from = Date.now();
    const detail = await detailBody(owner, a.resultId);
    const state = await longitudinalState(owner, a.resultId);
    const to = Date.now();
    const expected = {
      exams: [await examRefOf(a.resultId)],
      nextResultId: null,
      reexamLink: reexamLinkOf(org.organizationId, a.resultId),
    };
    expect(stableLinks(detail.ai.longitudinal.links)).toEqual(expected);
    expect(stableLinks(state.links)).toEqual(expected);
    for (const generatedAt of [detail.ai.longitudinal.links.generatedAt, state.links.generatedAt]) {
      expect(Date.parse(generatedAt)).toBeGreaterThanOrEqual(from);
      expect(Date.parse(generatedAt)).toBeLessThanOrEqual(to);
    }
  });

  it("オーナーが組み合わせた求職者 2 回（A・B）の B に既存スタッフの再受験 C があると、オーナーでない管理者が開く B は受験回が [A, B]・nextResultId が null・next が見えない・再受験リンクが null。オーナーでは受験回が [A, B, C]・nextResultId が C。どちらも結果詳細と GET の links が同じ", async () => {
    const a = await submit();
    const b = await submit();
    expect((await longitudinalApi.linkTo(owner, b.resultId, a.resultId)).status).toBe(200);
    const c = await submit({ previousResultId: b.resultId });
    expect(await getDocForTest(COLLECTIONS.results, c.resultId)).toMatchObject({
      previousResultId: b.resultId,
      respondentKind: "executive",
    });

    const byAdmin = await detailBody(admin, b.resultId);
    expect(byAdmin.ai.longitudinal).toMatchObject({
      access: "visible",
      previous: await longitudinalExamOf(a.resultId),
      next: { visible: false, submittedAt: null },
    });
    expect(stableLinks(byAdmin.ai.longitudinal.links)).toEqual({
      exams: [await examRefOf(a.resultId), await examRefOf(b.resultId)],
      nextResultId: null,
      reexamLink: null,
    });
    expect(stableLinks((await longitudinalState(admin, b.resultId)).links)).toEqual(
      stableLinks(byAdmin.ai.longitudinal.links),
    );

    const byOwner = await detailBody(owner, b.resultId);
    expect(byOwner.ai.longitudinal.next).toEqual({
      visible: true,
      submittedAt: (await examRefOf(c.resultId)).submittedAt,
    });
    expect(stableLinks(byOwner.ai.longitudinal.links)).toEqual({
      exams: [
        await examRefOf(a.resultId),
        await examRefOf(b.resultId),
        await examRefOf(c.resultId),
      ],
      nextResultId: c.resultId,
      reexamLink: null,
    });
    expect(stableLinks((await longitudinalState(owner, b.resultId)).links)).toEqual(
      stableLinks(byOwner.ai.longitudinal.links),
    );
  });
});

describe("M7-keinen-28 1 年経過の帯（reexamBadge。11-7 §2.9・§3.5.4）と結果詳細の読み取りの回数", () => {
  const TOKYO_OFFSET_MS = 9 * 60 * 60 * 1000;

  /** Asia/Tokyo の暦で at の 1 年前（年だけを 1 つ戻す。前の年に無い 2 月 29 日は 2 月 28 日にする） */
  function oneYearBeforeInTokyo(at: Date): Date {
    const tokyo = new Date(at.getTime() + TOKYO_OFFSET_MS);
    const year = tokyo.getUTCFullYear() - 1;
    const month = tokyo.getUTCMonth();
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(
      Date.UTC(
        year,
        month,
        Math.min(tokyo.getUTCDate(), lastDay),
        tokyo.getUTCHours(),
        tokyo.getUTCMinutes(),
        tokyo.getUTCSeconds(),
        tokyo.getUTCMilliseconds(),
      ) - TOKYO_OFFSET_MS,
    );
  }

  /** 例外的な直接書き込み（11-7 §5 の 1 年経過）: 受験日を 1 年 1 分前（1 年を足すと今の 1 分前）にする */
  async function backdateOneYearAndOneMinute(resultId: string): Promise<void> {
    await writeDocForTest(COLLECTIONS.results, resultId, {
      submittedAt: Timestamp.fromDate(oneYearBeforeInTokyo(new Date(Date.now() - 60 * 1000))),
    });
  }

  it("受験日を 1 年 1 分前にした結果（例外的な直接書き込み）は reexamBadge が真、1 年未満は偽。次の受験（オーナーでない管理者に見えない既存スタッフの再受験でも）があれば偽。読み取りは結果 1・受検者 1・次の受験の検索 1（オーナーには次の受験が見えるので、受験回の新しい側のたどり 1 を足す）で、帯の判定では増えない", async () => {
    const fresh = await submit();
    const old = await submit();
    await backdateOneYearAndOneMinute(old.resultId);

    expect((await detailWithReads(owner, fresh.resultId)).body.reexamBadge).toBe(false);
    for (const who of [owner, admin]) {
      const { body, reads } = await detailWithReads(who, old.resultId);
      expect(body.reexamBadge).toBe(true);
      expect(body.ai.longitudinal.next).toBeNull();
      expect(reads).toEqual(BASE_READS);
    }

    // 既存スタッフの再受験（次の受験。オーナーでない管理者には見えない）
    await submit({ previousResultId: old.resultId });
    const byAdmin = await detailWithReads(admin, old.resultId);
    expect(byAdmin.body.reexamBadge).toBe(false);
    expect(byAdmin.body.ai.longitudinal.next).toEqual({ visible: false, submittedAt: null });
    expect(byAdmin.reads).toEqual(BASE_READS);
    const byOwner = await detailWithReads(owner, old.resultId);
    expect(byOwner.body.reexamBadge).toBe(false);
    expect(byOwner.body.ai.longitudinal.next?.visible).toBe(true);
    expect(byOwner.reads).toEqual({ ...BASE_READS, findNextResult: 2 });
  });

  it("表示制限（状態 1: オーナーでない管理者が開いた、前回が既存スタッフの受験）でも応答の next で決まり、次の受験が無く 1 年たてば真、次の受験ができると偽（受験日は例外的な直接書き込み。前回にする既存スタッフの受験を 2 年前、今回を 1 年 1 分前にする）。読み取りは結果 1・受検者 1（前回の受検者は読まない）・前回 1・次の受験の検索 1 で増えない", async () => {
    const executive = await submit({ kind: "executive" });
    const x = await submit();
    await writeDocForTest(COLLECTIONS.results, executive.resultId, {
      submittedAt: Timestamp.fromDate(oneYearBeforeInTokyo(oneYearBeforeInTokyo(new Date()))),
    });
    await backdateOneYearAndOneMinute(x.resultId);
    expect((await longitudinalApi.linkTo(owner, x.resultId, executive.resultId)).status).toBe(200);

    const hidden = await detailWithReads(admin, x.resultId);
    expect(hidden.body.ai.longitudinal).toMatchObject({
      access: "hidden",
      previous: null,
      next: null,
    });
    expect(hidden.body.reexamBadge).toBe(true);
    expect(hidden.reads).toEqual({ ...BASE_READS, getResultForLongitudinal: 1 });

    await submit({ previousResultId: x.resultId });
    const withNext = await detailWithReads(admin, x.resultId);
    expect(withNext.body.ai.longitudinal).toMatchObject({
      access: "hidden",
      previous: null,
      next: { visible: false, submittedAt: null },
    });
    expect(withNext.body.reexamBadge).toBe(false);
    expect(withNext.reads).toEqual(hidden.reads);
  });

  it("表示制限（状態 1）の結果に、オーナーがレポートを作成済み（生成の API とスタブ）でも、オーナーでない管理者の結果詳細は経年比較の分析を読まず（読み取りは結果 1・受検者 1・前回 1・次の受験の検索 1 で、表示制限のときと同じ）、状態は生成前の形で latest が null。オーナーの読み取りは、前回の受検者 1 と経年比較の最新の分析 1 を足したもの（11-6 §3.5 の回数）", async () => {
    const executive = await submit({ kind: "executive" });
    const x = await submit();
    expect((await longitudinalApi.linkTo(owner, x.resultId, executive.resultId)).status).toBe(200);
    await generateReport(owner, x.resultId, executive.resultId);

    const hidden = await detailWithReads(admin, x.resultId);
    expect(hidden.body.ai.longitudinal).toMatchObject({
      access: "hidden",
      status: "not_generated",
      startedAt: null,
      error: null,
      previous: null,
      next: null,
      latest: null,
    });
    expect(hidden.reads).toEqual({ ...BASE_READS, getResultForLongitudinal: 1 });

    const byOwner = await detailWithReads(owner, x.resultId);
    expect(byOwner.body.ai.longitudinal).toMatchObject({
      access: "visible",
      status: "completed",
      previous: { resultId: executive.resultId },
      latest: { previousResultId: executive.resultId },
    });
    expect(byOwner.reads).toEqual({
      ...BASE_READS,
      getRespondent: 2,
      getResultForLongitudinal: 1,
      getAiAnalysis: 1,
    });
  });
});

describe("（11-6 1.3 版 §3.7.7・§3.7.8、11-7 1.1 版 §3.5.1）採用向け・育成・定着の応答と、表示中のタブが採用向けの印刷用ページのデータは、経年比較を読まない", () => {
  const longitudinalReads = () => ({
    getResultForLongitudinal: vi.mocked(resultsRepository.getResultForLongitudinal).mock.calls
      .length,
    findNextResult: vi.mocked(resultsRepository.findNextResult).mock.calls.length,
  });

  it("前回 A と次の受験 C がある B（採用向けは生成済み）で、GET …/ai-analysis/recruitment・training と loadPrintData（全画面。画面の状態は既定で、表示中のタブは採用向け）は、経年比較の前回の読み取り（getResultForLongitudinal）も次の受験の検索（findNextResult）もしない。比べ: GET …/ai-analysis/longitudinal は両方を読む", async () => {
    const a = await submit();
    const b = await submit({ previousResultId: a.resultId });
    await submit({ previousResultId: b.resultId });
    await aiAnalysesRepository.saveAiAnalysis({
      resultId: b.resultId,
      viewer: { uid: owner.uid, organizationId: org.organizationId, role: "owner" },
      kind: "recruitment",
      generated: {
        output,
        rawText: JSON.stringify(output),
        model: "stub-model",
        promptVersion: "recruitment-v1",
        analysisKind: "recruitment",
        usage: null,
        stopReason: null,
        requestId: null,
      },
      provider: "stub",
      reliability: 80,
      meta,
    });

    for (const kind of ["recruitment", "training"] as const) {
      vi.clearAllMocks();
      const res = await callRoute(getAiRoute, {
        method: "GET",
        url: `/api/v1/admin/results/${b.resultId}/ai-analysis/${kind}`,
        params: { resultId: b.resultId, kind },
        cookieHeader: owner.cookieHeader,
      });
      expect(res.status, kind).toBe(200);
      expect(((await res.json()) as AiKindResponse).kind, kind).toBe(kind);
      expect(longitudinalReads(), kind).toEqual({ getResultForLongitudinal: 0, findNextResult: 0 });
    }

    vi.clearAllMocks();
    const now = new Date();
    const token = issuePdfToken(
      {
        resultId: b.resultId,
        organizationId: org.organizationId,
        adminUid: owner.uid,
        role: "owner",
        mode: "full",
        scope: null,
        view: "",
      },
      now,
    );
    const print = await loadPrintData({
      resultId: b.resultId,
      query: { mode: "full", token },
      now,
    });
    expect(print?.ai?.activeTab).toBe("recruitment");
    expect(print?.ai?.panel).toMatchObject({ kind: "recruitment", state: { status: "completed" } });
    expect(print?.ai?.panel.state.latest).not.toBeNull();
    expect(longitudinalReads()).toEqual({ getResultForLongitudinal: 0, findNextResult: 0 });

    vi.clearAllMocks();
    expect((await longitudinalApi.state(owner, b.resultId)).status).toBe(200);
    const reads = longitudinalReads();
    expect(reads.getResultForLongitudinal).toBeGreaterThanOrEqual(1);
    expect(reads.findNextResult).toBeGreaterThanOrEqual(1);
  });
});
