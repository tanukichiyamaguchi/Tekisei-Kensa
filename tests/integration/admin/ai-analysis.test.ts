// AI 解説の種類ごとの API（POST・GET …/ai-analysis/{kind}。11-6 §3.4・§3.5）。M7-ai-24〜34・36（11-6 §5.2。育成・定着と経年比較は
// 結合テストの環境変数 AI_TRAINING_PROMPT_VERSION=training-v1・AI_LONGITUDINAL_PROMPT_VERSION=longitudinal-v1 で有効で、無効のときの
// 確かめは vi.stubEnv で外す。経年比較の GET と生成の応答は、表示権限と今回・前回・次の受験と受験回のつながり（links。11-7 §3.5.1）と
// レポート（latest）を返す）と、今の I-40〜I-44・I-48 の観点（04 §5.9、§7.1、07 §6、§7.1、§4.8）。I-40・I-41 → M7-ai-24、
// I-42 → M7-ai-33、I-43・I-48 → M7-ai-36、I-44 → M7-ai-32。日次上限の 429 のテストは無かったので、上限が無いことを M7-ai-25 で
// 足した。AI_PROVIDER = stub。経年比較の前回と今回は、受検者 API の再受験リンクか組み合わせの API でつなぎ、生成済みはスタブの生成で
// 作る。直接の書き込みは、テスト名に例外と書いたもの（読めない出力・前回の受験日が後・前回がほかの組織など。08 D08-18、11-7 §5）
// だけ
import {
  type DocumentReference,
  FieldValue,
  Timestamp,
  WriteBatch,
} from "firebase-admin/firestore";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  DELETE as deleteRespondentRoute,
  PATCH as patchRespondentRoute,
} from "@/app/api/v1/admin/respondents/[respondentId]/route";
import {
  GET as getAiRoute,
  POST as postAiRoute,
} from "@/app/api/v1/admin/results/[resultId]/ai-analysis/[kind]/route";
import { GET as getResultRoute } from "@/app/api/v1/admin/results/[resultId]/route";
import { buildAiAnalysisInput } from "@/lib/ai/input";
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import { setAiProviderForTest } from "@/lib/ai/provider";
import { extractTrainingAction, LONGITUDINAL_V1_SYSTEM } from "@/lib/ai/prompts/longitudinal-v1";
import { RECRUITMENT_V1_SYSTEM } from "@/lib/ai/prompts/recruitment-v1";
import { TRAINING_V1_SYSTEM } from "@/lib/ai/prompts/training-v1";
import {
  buildLongitudinalStubOutput,
  buildStubOutput,
  buildTrainingStubOutput,
  createStubProvider,
  type StubProviderOptions,
} from "@/lib/ai/providers/stub";
import type {
  AiAnalysisInput,
  AiProvider,
  LongitudinalAiInput,
  TrainingAiInput,
} from "@/lib/ai/types";
import { COLLECTIONS } from "@/lib/db/collections";
import * as aiAnalysesRepository from "@/lib/db/repositories/ai-analyses-repository";
import { adminFirestore } from "@/lib/firebase/admin";
import {
  TRAINING_CONTEXT_KEYS,
  trainingContextLabel,
  type TrainingContext,
} from "@/lib/masters/training-context";
import { scoreAnswers } from "@/lib/scoring/score";
import type { AnswerMap } from "@/lib/scoring/types";
import { AI_STALE_AFTER_MS } from "@/lib/services/ai-analysis";
import type { AiKindResponse } from "@/lib/services/dto/ai";
import type { LongitudinalLinksDto } from "@/lib/services/dto/longitudinal";
import type { ResultDetailDto } from "@/lib/services/dto/result";
import { resetEnvCacheForTest } from "@/lib/utils/env";

import {
  createAdmin,
  createOrganizationWithOwner,
  cyclicAnswers,
  submitAnswerSet,
  uniformAnswers,
  type TestAdmin,
  type TestOrganization,
} from "../helpers/fixtures";
import { countDocs, getDocForTest, listDocs, writeDocForTest } from "../helpers/firestore";
import {
  examRefOf,
  longitudinalApi,
  longitudinalExamOf,
  longitudinalUserTextOf,
  reexamLinkOf,
  stableLinks,
} from "../helpers/longitudinal";
import { callRoute, type CallInit, errorCode } from "../helpers/routes";

// 経年比較の生成の開始（11-6 §3.5 の 8）の直前に前回を変えるため（M7-ai-33）、開始のリポジトリ関数を元の実装のまま包む（既定は
// 元の実装をそのまま呼ぶ）
vi.mock("@/lib/db/repositories/ai-analyses-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof aiAnalysesRepository>();
  return { ...mod, markAiGenerationStarted: vi.fn(mod.markAiGenerationStarted) };
});
const { countAiAnalysesSince, markAiGenerationStarted, toStoredAiOutput } = aiAnalysesRepository;

type Doc = Record<string, unknown>;
type LongitudinalResponse = Extract<AiKindResponse, { readonly kind: "longitudinal" }>;

/** 経年比較の応答（GET の応答か結果詳細の ai.longitudinal）の links から、呼ぶたびに変わる基準時刻（generatedAt）を除く */
function stableLongitudinal<T extends { readonly links: LongitudinalLinksDto }>(dto: T) {
  return { ...dto, links: stableLinks(dto.links) };
}

/** 要求の本文（body は JSON にして送る。rawBody はそのまま。contentType は本文があるときの Content-Type） */
type BodyInit = Pick<CallInit, "body" | "rawBody" | "contentType">;

const call = (
  handler: typeof postAiRoute,
  method: "POST" | "GET",
  admin: TestAdmin,
  id: string,
  kind: string,
  body: BodyInit = {},
) =>
  callRoute(handler, {
    method,
    url: `/api/v1/admin/results/${id}/ai-analysis/${kind}`,
    params: { resultId: id, kind },
    cookieHeader: admin.cookieHeader,
    ...body,
  });
const post = (admin: TestAdmin, id: string, kind: string = "recruitment", body: BodyInit = {}) =>
  call(postAiRoute, "POST", admin, id, kind, body);
const get = (admin: TestAdmin, id: string, kind: string = "recruitment") =>
  call(getAiRoute, "GET", admin, id, kind);

/**
 * 育成・定着の 8 項目の見本（11-6 §3.4）。ログに 8 項目の値が出ないことを確かめるため（M7-ai-36）、ほかの見本で使わない目立つ
 * コードにする
 */
const CONTEXT: TrainingContext = {
  tenure: "years_3_5",
  evaluation: "issues",
  expectedRole: "stock_equipment",
  recentState: "complaining",
  relationship: "isolated",
  wish: "reduce_load",
  changeSinceJoining: "less_proactive",
  concern: "late_absent",
};
/** CONTEXT と全項目の違う 8 項目（生成済みの後の POST と、作り直し） */
const OTHER_CONTEXT: TrainingContext = {
  tenure: "under_1y",
  evaluation: "above",
  expectedRole: "leader",
  recentState: "motivated",
  relationship: "good",
  wish: "skill_up",
  changeSinceJoining: "growing",
  concern: "none",
};
/** 育成・定着の POST（正しい本文 { context }） */
const postTraining = (admin: TestAdmin, id: string, context: TrainingContext = CONTEXT) =>
  post(admin, id, "training", { body: { context } });

async function detailOf(admin: TestAdmin, resultId: string): Promise<ResultDetailDto> {
  const res = await callRoute(getResultRoute, {
    method: "GET",
    url: `/api/v1/admin/results/${resultId}`,
    params: { resultId },
    cookieHeader: admin.cookieHeader,
  });
  expect(res.status).toBe(200);
  return (await res.json()) as ResultDetailDto;
}

async function aiAuditLogs(resultId: string) {
  return (await listDocs(COLLECTIONS.auditLogs))
    .map((d) => d.data)
    .filter((d) => d.action === "result.ai_generate" && d.targetId === resultId);
}

async function resultDoc(resultId: string): Promise<Doc> {
  return (await getDocForTest<Doc>(COLLECTIONS.results, resultId))!;
}

/** results の種類ごとの項目（11-6 §3.1） */
const RECRUITMENT_FIELDS = [
  "aiGenerationStatus",
  "aiGenerationStartedAt",
  "aiGenerationError",
  "latestAiAnalysisId",
] as const;
const TRAINING_FIELDS = [
  "trainingAiStatus",
  "trainingAiStartedAt",
  "trainingAiError",
  "latestTrainingAiAnalysisId",
  "trainingContext",
] as const;
const LONGITUDINAL_FIELDS = [
  "longitudinalAiStatus",
  "longitudinalAiStartedAt",
  "longitudinalAiError",
  "latestLongitudinalAiAnalysisId",
] as const;
const INITIAL_OTHER_KINDS = {
  trainingAiStatus: "not_generated",
  trainingAiStartedAt: null,
  trainingAiError: null,
  latestTrainingAiAnalysisId: null,
  trainingContext: null,
  longitudinalAiStatus: "not_generated",
  longitudinalAiStartedAt: null,
  longitudinalAiError: null,
  latestLongitudinalAiAnalysisId: null,
} as const;

function pick(doc: Doc, fields: readonly string[]): Doc {
  return Object.fromEntries(fields.map((f) => [f, doc[f]]));
}

/** provider を呼んだ回数を数え、受けた種類と入力を残す（中身は stub） */
function countingProvider(
  delayMs = 0,
  base: AiProvider = createStubProvider({ delayMs }),
): {
  readonly provider: AiProvider;
  calls: () => number;
  readonly received: { readonly kind: string; readonly input: unknown }[];
} {
  let count = 0;
  const received: { readonly kind: string; readonly input: unknown }[] = [];
  return {
    provider: {
      name: "stub",
      generate: (kind, input, options) => {
        count += 1;
        received.push({ kind, input });
        return base.generate(kind, input, options);
      },
    },
    calls: () => count,
    received,
  };
}

/**
 * release() を呼ぶまで、どの生成も終わらない provider（呼んだ回数も数える）。生成の間に起きることを、生成にかかる時間の長さに頼らずに
 * 見る（時間で待つと、同時の要求が同じ文書でぶつかって、片方のやり直しが生成より長く待たされたときに、結果が変わる）
 */
function heldProvider(
  options: StubProviderOptions = {},
): ReturnType<typeof countingProvider> & { readonly release: () => void } {
  const stub = createStubProvider({ delayMs: 0, ...options });
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const base: AiProvider = {
    name: "stub",
    generate: (kind, input, generateOptions) =>
      released.then(() => stub.generate(kind, input, generateOptions)),
  };
  return { ...countingProvider(0, base), release };
}

/** 同時に送った同じ種類の要求 2 つの、断られたほうが 409 AI_ALREADY_GENERATING で先に返ることを見てから、生成を終わらせて、残りを待つ */
async function expectOneConflict(
  requests: readonly Promise<Response>[],
  held: ReturnType<typeof heldProvider>,
): Promise<void> {
  // 生成は release() まで終わらないので、先に返るのは、断られたほうだけ
  const refused = await Promise.race(requests);
  expect(refused.status).toBe(409);
  expect(await errorCode(refused)).toBe("AI_ALREADY_GENERATING");
  held.release();
  expect((await Promise.all(requests)).map((r) => r.status).sort()).toEqual([200, 409]);
  expect(held.calls()).toBe(1);
}

/** console の出力をすべて捕まえる（ログに個人情報・プロンプト・出力の中身が出ないことを確かめる） */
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

function jsonLines(lines: readonly string[], message: string): Doc[] {
  return lines.filter((l) => l.includes(`"message":"${message}"`)).map((l) => JSON.parse(l) as Doc);
}

let org: TestOrganization;
let owner: TestAdmin;

beforeAll(async () => {
  ({ org, owner } = await createOrganizationWithOwner("AI解説テストサロン"));
});

afterEach(() => {
  setAiProviderForTest(null);
  vi.restoreAllMocks();
});

async function submit(name: string, answers: AnswerMap = cyclicAnswers()) {
  return submitAnswerSet(org, answers, { name });
}

/** 種類の生成を minutesAgo 分前に始めた状態にする（時刻のモックで作る。直接書き込みは使わない） */
async function startedMinutesAgo(
  resultId: string,
  kind: AiAnalysisKind,
  minutesAgo: number,
): Promise<void> {
  const spy = vi.spyOn(Date, "now").mockReturnValue(Date.now() - minutesAgo * 60 * 1000);
  try {
    await markAiGenerationStarted({
      resultId,
      viewer: { uid: owner.uid, organizationId: org.organizationId, role: "owner" },
      kind,
      staleAfterMs: AI_STALE_AFTER_MS,
    });
  } finally {
    spy.mockRestore();
  }
}

/** 受験の論理削除（11-2 §3.7。DELETE /api/v1/admin/respondents/{respondentId}。オーナー） */
async function deleteRespondent(respondentId: string): Promise<void> {
  const res = await callRoute(deleteRespondentRoute, {
    method: "DELETE",
    url: `/api/v1/admin/respondents/${respondentId}`,
    params: { respondentId },
    cookieHeader: owner.cookieHeader,
  });
  expect(res.status).toBe(204);
}

/**
 * 経年比較の前回と今回: 同じ氏名の求職者の 2 回の受験を、オーナーが組み合わせの API でつなぐ（11-7 §3.5.3。どちらも求職者なので、
 * オーナーでない管理者にも見える）
 */
async function linkedPair(name: string) {
  const previous = await submit(name);
  const current = await submit(name);
  expect((await longitudinalApi.linkTo(owner, current.resultId, previous.resultId)).status).toBe(
    200,
  );
  return { previous, current };
}

/** 経年比較の生成の前提の 409 と、その message（11-6 §3.4 の表の文のまま。details は空） */
const LONGITUDINAL_CONFLICTS = {
  LONGITUDINAL_PREVIOUS_REQUIRED: "前回の受験が見つかりません。ページを再読み込みしてください",
  LONGITUDINAL_PAIR_CHANGED: "比較する受験が変わりました。ページを再読み込みしてください",
  LONGITUDINAL_ORDER_INVALID:
    "前回の受験日が、今回より後になっています。組み合わせを選び直してください",
} as const;

async function expectLongitudinalConflict(
  res: Response,
  code: keyof typeof LONGITUDINAL_CONFLICTS,
): Promise<void> {
  expect(res.status, code).toBe(409);
  expect(await res.json(), code).toEqual({
    error: { code, message: LONGITUDINAL_CONFLICTS[code], details: {} },
  });
}

/** 経年比較の生成が何も書かなかったことを比べるための写し（結果の文書と、その結果の aiAnalyses の数・生成の監査ログの数） */
async function writesOf(resultIds: readonly string[]) {
  return Promise.all(
    resultIds.map(async (resultId) => ({
      result: await resultDoc(resultId),
      analyses: await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", resultId]]),
      auditLogs: (await aiAuditLogs(resultId)).length,
    })),
  );
}

describe("M7-ai-24（I-40・I-41） 採用向けの生成と保存済みの再表示", () => {
  it("POST recruitment で aiAnalyses 1 文書・results の採用向けの項目・監査ログ（kind 付き）がそろい、2 回目の POST は provider を呼ばずに保存済みを返す", async () => {
    const answers = cyclicAnswers();
    const target = await submit("テストテスト 01", answers);
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);

    const res = await post(owner, target.resultId);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AiKindResponse;
    expect(body).toMatchObject({
      resultId: target.resultId,
      kind: "recruitment",
      status: "completed",
      error: null,
      enabled: true,
    });
    expect(typeof body.startedAt).toBe("string");
    expect(counter.calls()).toBe(1);

    // provider の output と深い等価（付録D §2 のキーのまま）
    const expected = buildStubOutput(
      buildAiAnalysisInput({
        respondentName: "テストテスト 01",
        occupationCode: 2,
        score: scoreAnswers(answers),
      }),
    );
    const latest = body.kind === "recruitment" ? body.latest : null;
    expect(latest).not.toBeNull();
    expect(latest?.output).toEqual(expected);
    expect(latest).toMatchObject({
      provider: "stub",
      model: "claude-opus-5",
      promptVersion: "recruitment-v1",
      reliability: scoreAnswers(answers).reliability,
    });

    const aiDocs = (await listDocs(COLLECTIONS.aiAnalyses)).filter(
      (d) => d.data.resultId === target.resultId,
    );
    expect(aiDocs).toHaveLength(1);
    const doc = aiDocs[0]!;
    expect(doc.id).toBe(latest?.aiAnalysisId);
    expect(doc.data).toMatchObject({
      organizationId: org.organizationId,
      respondentId: target.respondentId,
      provider: "stub",
      model: "claude-opus-5",
      promptVersion: "recruitment-v1",
      analysisKind: "recruitment",
      rawText: JSON.stringify(expected),
      output: expected,
      usage: null,
      stopReason: "end_turn",
      status: "completed",
      generatedBy: owner.uid,
      trainingContext: null,
      previousResultId: null,
      usedTrainingAction: null,
    });

    const result = await resultDoc(target.resultId);
    expect(result).toMatchObject({
      aiGenerationStatus: "completed",
      latestAiAnalysisId: doc.id,
      aiGenerationError: null,
      // 育成・定着と経年比較の項目は変わらない
      ...INITIAL_OTHER_KINDS,
    });

    const logs = await aiAuditLogs(target.resultId);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.details).toEqual({
      status: "completed",
      kind: "recruitment",
      aiAnalysisId: doc.id,
      inputTokens: null,
      outputTokens: null,
    });

    // I-41: 再度 POST しても保存済みを返し、provider を呼ばず、aiAnalyses と監査ログが増えない
    const again = await post(owner, target.resultId);
    expect(again.status).toBe(200);
    const againBody = (await again.json()) as AiKindResponse;
    expect(againBody).toEqual(body);
    expect(counter.calls()).toBe(1);
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", target.resultId]])).toBe(1);
    expect(await aiAuditLogs(target.resultId)).toHaveLength(1);

    // GET も同じ形
    const got = await get(owner, target.resultId);
    expect(got.status).toBe(200);
    expect(await got.json()).toEqual(againBody);
  });

  it("GET recruitment: 未生成は not_generated・latest null・enabled true。存在しない結果は GET・POST とも 404 RESULT_NOT_FOUND", async () => {
    const target = await submit("テストテスト 02", uniformAnswers(3));
    const res = await get(owner, target.resultId);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      resultId: target.resultId,
      kind: "recruitment",
      status: "not_generated",
      startedAt: null,
      error: null,
      enabled: true,
      latest: null,
    });
    for (const [method, send] of [
      ["GET", get],
      ["POST", post],
    ] as const) {
      const missing = await send(owner, "AAAAAAAAAAAAAAAAAAAA");
      expect(missing.status, method).toBe(404);
      expect(await errorCode(missing), method).toBe("RESULT_NOT_FOUND");
    }
  });
});

describe("M7-ai-25 日次上限が無い（K-25。11-6 §2.10）", () => {
  it("同じ組織の当日の aiAnalyses が 200 件ある（例外的な直接書き込み: 今の API では一度に作れない）後でも、POST recruitment は 200・completed", async () => {
    const target = await submit("テストテスト 03");
    const now = Timestamp.now();
    const batch = adminFirestore().batch();
    for (let i = 0; i < 200; i += 1) {
      batch.set(adminFirestore().collection(COLLECTIONS.aiAnalyses).doc(), {
        organizationId: org.organizationId,
        resultId: "NoSuchResult00000000",
        analysisKind: "recruitment",
        createdAt: now,
        updatedAt: now,
      });
    }
    await batch.commit();
    // 廃止した日次上限（K-03 の 200 回）の数え方: Asia/Tokyo の当日 0 時（UTC+9 固定）からの件数
    const dayMs = 24 * 60 * 60 * 1000;
    const tokyoOffsetMs = 9 * 60 * 60 * 1000;
    const tokyoDayStart = new Date(
      Math.floor((Date.now() + tokyoOffsetMs) / dayMs) * dayMs - tokyoOffsetMs,
    );
    expect(
      await countAiAnalysesSince({ organizationId: org.organizationId, since: tokyoDayStart }),
    ).toBeGreaterThanOrEqual(200);

    const res = await post(owner, target.resultId);
    expect(res.status).toBe(200);
    expect(((await res.json()) as AiKindResponse).status).toBe("completed");
  });
});

describe("M7-ai-26 育成・定着の 8 項目と生成・保存（11-6 §2.5.4・§3.4・§3.5）", () => {
  it("本文の検証: 本文なしは 415、壊れた JSON は 400、{}・欠け・範囲外・context の余分なキー・context が配列や文字は 422（details.issues に path はあるが送った値は出ない）。どれも状態を変えず provider を呼ばない。ログ（request.error）は要求ごとに状態とコード（422 はエラーの名前とコード）だけで、送った値と 8 項目のコード・表示名はどのログ行にも出ない", async () => {
    const target = await submit("テストテスト 30");
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const before = await resultDoc(target.resultId);
    const lines = captureConsole();

    const noBody = await post(owner, target.resultId, "training");
    expect(noBody.status).toBe(415);
    expect(await errorCode(noBody)).toBe("UNSUPPORTED_MEDIA_TYPE");
    const notJsonType = await post(owner, target.resultId, "training", {
      rawBody: JSON.stringify({ context: CONTEXT }),
      contentType: "text/plain",
    });
    expect(notJsonType.status).toBe(415);
    const broken = await post(owner, target.resultId, "training", { rawBody: '{"context": {' });
    expect(broken.status).toBe(400);
    expect(await errorCode(broken)).toBe("INVALID_JSON");

    const missing = Object.fromEntries(
      Object.entries(CONTEXT).filter(([key]) => key !== "concern"),
    );
    const invalidBodies: [string, unknown, string][] = [
      ["{}", {}, "context"],
      ["欠け", { context: missing }, "context.concern"],
      ["範囲外", { context: { ...CONTEXT, tenure: "zzz_out_of_range" } }, "context.tenure"],
      ["余分なキー", { context: { ...CONTEXT, zzzExtraKey: "zzz_extra_value" } }, "context"],
      ["配列", { context: [CONTEXT] }, "context"],
      ["文字", { context: "zzz_text_value" }, "context"],
      ["null", { context: null }, "context"],
      ["本文が配列", [{ context: CONTEXT }], ""],
    ];
    for (const [label, body, path] of invalidBodies) {
      const res = await post(owner, target.resultId, "training", { body });
      expect(res.status, label).toBe(422);
      const json = (await res.json()) as {
        error: { code: string; details: { issues: { path: string; message: string }[] } };
      };
      expect(json.error.code, label).toBe("VALIDATION_ERROR");
      expect(
        json.error.details.issues.map((i) => i.path),
        label,
      ).toContain(path);
      expect(JSON.stringify(json), label).not.toContain("zzz_out_of_range");
      expect(JSON.stringify(json), label).not.toContain("zzz_extra_value");
      expect(JSON.stringify(json), label).not.toContain("zzz_text_value");
    }
    expect(counter.calls()).toBe(0);
    expect(await resultDoc(target.resultId)).toEqual(before);
    expect(await aiAuditLogs(target.resultId)).toHaveLength(0);

    // ログ（11-6 §2.16、04 §2.3「入力値そのものは出さない」、01 §8.6）: handle の request.error は要求ごとに 1 行で、項目は状態と
    // コードと所要時間など。422（ZodError）はエラーの名前とコードを足すだけで、issues の文（余分なキーの名前や選択肢のコードを含む）は
    // 出さない。送った値（zzz_*）と 8 項目のコード・表示名は、どのログ行にも出ない
    const errorLogs = jsonLines(lines, "request.error");
    expect(errorLogs.map((l) => [l.status, l.code])).toEqual([
      [415, "UNSUPPORTED_MEDIA_TYPE"],
      [415, "UNSUPPORTED_MEDIA_TYPE"],
      [400, "INVALID_JSON"],
      ...invalidBodies.map(() => [422, "VALIDATION_ERROR"]),
    ]);
    const baseKeys = [
      "code",
      "durationMs",
      "level",
      "message",
      "method",
      "requestId",
      "route",
      "status",
      "time",
    ];
    for (const [i, log] of errorLogs.entries()) {
      const at = `request.error の ${i + 1} 行目`;
      const keys = log.status === 422 ? [...baseKeys, "errorCode", "errorName"] : baseKeys;
      expect(Object.keys(log).sort(), at).toEqual([...keys].sort());
      if (log.status === 422) {
        expect(log, at).toMatchObject({ errorName: "ZodError", errorCode: null });
      }
    }
    const joined = lines.join("\n");
    expect(joined).not.toContain("zzz");
    for (const key of TRAINING_CONTEXT_KEYS) {
      expect(joined, key).not.toContain(CONTEXT[key]);
      expect(joined, key).not.toContain(trainingContextLabel(key, CONTEXT[key]));
    }
  });

  it("採用向けは本文を読まない（壊れた JSON や text/plain の本文を付けても 200・completed。11-6 §3.4）", async () => {
    const target = await submit("テストテスト 36");
    const broken = await post(owner, target.resultId, "recruitment", { rawBody: '{"context": {' });
    expect(broken.status).toBe(200);
    expect(((await broken.json()) as AiKindResponse).status).toBe("completed");
    const other = await submit("テストテスト 37");
    const text = await post(owner, other.resultId, "recruitment", {
      rawBody: "text",
      contentType: "text/plain",
    });
    expect(text.status).toBe(200);
    expect(((await text.json()) as AiKindResponse).status).toBe("completed");
  });

  it("成功: aiAnalyses（training・training-v1・8 項目）と results の育成・定着の項目と 8 項目を書き、採用向けと経年比較の項目は変えない。外側の未知のキーは無視する。provider は 8 項目の入った入力を受ける", async () => {
    const answers = cyclicAnswers();
    const target = await submit("テストテスト 31", answers);
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const before = await resultDoc(target.resultId);

    // 書き込みを数える（下の「1 つのバッチ」の確かめ）。DocumentReference の create・set・update・delete は、中で WriteBatch を
    // 作って同じ名前のメソッドを呼び、commit する。トランザクションと BulkWriter の書き込みも WriteBatch の同じ名前のメソッドを通るが、
    // コミットは commit を通らない（中の _commit を直接呼ぶ）。トランザクションは試みのたびに中の WriteBatch を _reset するので、
    // 再試行で捨てた試みの書き込みは、最後の _reset より前の呼び出しとして数えない
    const commit = vi.spyOn(WriteBatch.prototype, "commit");
    const update = vi.spyOn(WriteBatch.prototype, "update");
    const create = vi.spyOn(WriteBatch.prototype, "create");
    const set = vi.spyOn(WriteBatch.prototype, "set");
    const del = vi.spyOn(WriteBatch.prototype, "delete");
    const reset = vi.spyOn(WriteBatch.prototype as unknown as { _reset: () => void }, "_reset");

    const res = await post(owner, target.resultId, "training", {
      body: { context: CONTEXT, unknownOuterKey: "無視される" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as AiKindResponse;
    expect(body).toMatchObject({
      resultId: target.resultId,
      kind: "training",
      status: "completed",
      error: null,
      enabled: true,
    });
    expect(typeof body.startedAt).toBe("string");
    expect(counter.calls()).toBe(1);

    // provider が受けた入力: 採用向けの入力に 8 項目のコードを足したもの（11-6 §3.5 の 9）
    const expectedInput: TrainingAiInput = {
      ...buildAiAnalysisInput({
        respondentName: "テストテスト 31",
        occupationCode: 2,
        score: scoreAnswers(answers),
      }),
      context: CONTEXT,
    };
    expect(counter.received).toEqual([{ kind: "training", input: expectedInput }]);
    const expected = buildTrainingStubOutput(expectedInput);
    const latest = body.kind === "training" ? body.latest : null;
    const context = body.kind === "training" ? body.context : null;
    expect(context).toEqual(CONTEXT);
    expect(latest).toMatchObject({
      provider: "stub",
      model: "claude-opus-5",
      promptVersion: "training-v1",
      reliability: scoreAnswers(answers).reliability,
      output: expected,
    });

    const aiDocs = (await listDocs(COLLECTIONS.aiAnalyses)).filter(
      (d) => d.data.resultId === target.resultId,
    );
    expect(aiDocs).toHaveLength(1);
    const doc = aiDocs[0]!;
    expect(doc.id).toBe(latest?.aiAnalysisId);
    expect(doc.data).toMatchObject({
      organizationId: org.organizationId,
      respondentId: target.respondentId,
      analysisKind: "training",
      promptVersion: "training-v1",
      provider: "stub",
      output: expected,
      rawText: JSON.stringify(expected),
      status: "completed",
      generatedBy: owner.uid,
      trainingContext: CONTEXT,
      previousResultId: null,
      usedTrainingAction: null,
    });

    const after = await resultDoc(target.resultId);
    expect(after).toMatchObject({
      trainingAiStatus: "completed",
      trainingAiError: null,
      latestTrainingAiAnalysisId: doc.id,
      trainingContext: CONTEXT,
    });
    expect(after.trainingAiStartedAt).toBeInstanceOf(Timestamp);
    // 採用向けと経年比較の項目は変わらない
    expect(pick(after, RECRUITMENT_FIELDS)).toEqual(pick(before, RECRUITMENT_FIELDS));
    expect(pick(after, LONGITUDINAL_FIELDS)).toEqual(pick(before, LONGITUDINAL_FIELDS));

    // 監査ログの details.kind は training（8 項目は入れない）
    const logs = await aiAuditLogs(target.resultId);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.details).toEqual({
      status: "completed",
      kind: "training",
      aiAnalysisId: doc.id,
      inputTokens: null,
      outputTokens: null,
    });

    // 成功の保存は 1 つのバッチ（11-6 §3.5 の 12、I-ai-2）: 要求のあいだの commit（DocumentReference の書き込みを含む。トランザクションと
    // BulkWriter のコミットは数えない）は 1 回だけで、そのバッチに aiAnalyses の作成・results の更新（8 項目を含む）・監査ログの作成が
    // そろう。DocumentReference や別のバッチで書き足すと 2 回目の commit になり、トランザクションや BulkWriter で書き足すと下の書き込みの
    // 数で落ちる
    expect(commit).toHaveBeenCalledTimes(1);
    const batch = commit.mock.contexts[0];
    const writesIn = (spy: { mock: { calls: unknown[][]; contexts: unknown[] } }) =>
      spy.mock.calls
        .filter((_, i) => spy.mock.contexts[i] === batch)
        .map(([ref, data]) => ({ path: (ref as DocumentReference).path, data }));
    expect(writesIn(set)).toEqual([]);
    expect(writesIn(update)).toEqual([
      {
        path: `${COLLECTIONS.results}/${target.resultId}`,
        data: expect.objectContaining({
          trainingAiStatus: "completed",
          latestTrainingAiAnalysisId: doc.id,
          trainingContext: CONTEXT,
        }),
      },
    ]);
    const created = writesIn(create);
    expect(created).toHaveLength(2);
    expect(created).toContainEqual({
      path: `${COLLECTIONS.aiAnalyses}/${doc.id}`,
      data: expect.objectContaining({ analysisKind: "training", trainingContext: CONTEXT }),
    });
    const auditIds = (await listDocs(COLLECTIONS.auditLogs))
      .filter((d) => d.data.action === "result.ai_generate" && d.data.targetId === target.resultId)
      .map((d) => d.id);
    expect(auditIds).toHaveLength(1);
    expect(created).toContainEqual({
      path: `${COLLECTIONS.auditLogs}/${auditIds[0]!}`,
      data: expect.objectContaining({ action: "result.ai_generate", targetId: target.resultId }),
    });
    // 要求のあいだの書き込み（再試行で捨てた試みを除く）は、データの形（項目名と値で渡す形・点の付いた項目名）によらず、生成の開始の
    // トランザクションの 1 件とそのバッチの 3 件だけ。開始の 1 件は results の種類の 3 項目と updatedAt だけで、8 項目を書かない
    const lastReset = new Map<unknown, number>();
    reset.mock.contexts.forEach((ctx, i) => lastReset.set(ctx, reset.mock.invocationCallOrder[i]!));
    const live = (spy: {
      mock: { calls: unknown[][]; contexts: unknown[]; invocationCallOrder: number[] };
    }) =>
      spy.mock.calls
        .map((call, i) => ({
          call,
          ctx: spy.mock.contexts[i],
          order: spy.mock.invocationCallOrder[i]!,
        }))
        .filter(({ ctx, order }) => order > (lastReset.get(ctx) ?? 0));
    const writes = [update, create, set, del].flatMap((spy) => live(spy));
    expect(writes).toHaveLength(4);
    const startWrites = live(update).filter(({ ctx }) => ctx !== batch);
    expect(startWrites).toHaveLength(1);
    // 開始の 1 件は BulkWriter の書き込み（BulkCommitBatch）でない。開始を 1 つのトランザクションで読み書きすることは M7-ai-33 が確かめる
    expect((startWrites[0]!.ctx as object).constructor).toBe(WriteBatch);
    const [startRef, ...startArgs] = startWrites[0]!.call;
    expect((startRef as DocumentReference).path).toBe(`${COLLECTIONS.results}/${target.resultId}`);
    expect(startArgs).toHaveLength(1);
    expect(Object.keys(startArgs[0] as object).sort()).toEqual([
      "trainingAiError",
      "trainingAiStartedAt",
      "trainingAiStatus",
      "updatedAt",
    ]);
    // 8 項目（データの上の段の trainingContext）を書くのは、aiAnalyses の作成と results の更新だけ（監査ログには入れない）
    expect(
      writes
        .filter(
          ({ call: [, data] }) =>
            typeof data === "object" && data !== null && "trainingContext" in data,
        )
        .map(({ call: [ref] }) => (ref as DocumentReference).path)
        .sort(),
    ).toEqual(
      [`${COLLECTIONS.aiAnalyses}/${doc.id}`, `${COLLECTIONS.results}/${target.resultId}`].sort(),
    );
  });

  it("生成の失敗（provider の失敗）は 502 で failed・理由を書き、8 項目は null のまま、aiAnalyses を作らない。GET も failed", async () => {
    const target = await submit("テストテスト 32");
    setAiProviderForTest(createStubProvider({ delayMs: 0, failWith: "provider_error" }));
    const res = await postTraining(owner, target.resultId);
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: { code: string; details: { reason: string } } };
    expect(body.error.code).toBe("AI_GENERATION_FAILED");
    expect(body.error.details.reason).toBe("provider_error");
    expect(await resultDoc(target.resultId)).toMatchObject({
      trainingAiStatus: "failed",
      trainingAiError: "provider_error",
      latestTrainingAiAnalysisId: null,
      trainingContext: null,
      aiGenerationStatus: "not_generated",
    });
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", target.resultId]])).toBe(0);
    expect(await (await get(owner, target.resultId, "training")).json()).toMatchObject({
      status: "failed",
      error: "provider_error",
      context: null,
      latest: null,
    });
  });

  it("生成済みの後に違う 8 項目で POST すると、provider を呼ばずに保存済みを返し、8 項目も変わらない（作り直さない）。GET training は completed・context・latest", async () => {
    const target = await submit("テストテスト 33");
    const first = await postTraining(owner, target.resultId);
    expect(first.status).toBe(200);
    const saved = (await first.json()) as AiKindResponse;
    const savedDoc = await resultDoc(target.resultId);

    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const again = await postTraining(owner, target.resultId, OTHER_CONTEXT);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(saved);
    expect(counter.calls()).toBe(0);
    expect(await resultDoc(target.resultId)).toEqual(savedDoc);
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", target.resultId]])).toBe(1);
    expect(await aiAuditLogs(target.resultId)).toHaveLength(1);

    const got = await get(owner, target.resultId, "training");
    expect(got.status).toBe(200);
    expect(await got.json()).toEqual(saved);
    expect(saved).toMatchObject({ status: "completed", context: CONTEXT });
    expect(saved.kind === "training" ? saved.latest?.aiAnalysisId : null).toBe(
      savedDoc.latestTrainingAiAnalysisId,
    );
  });
});

describe("M7-ai-27 責任者の受験（K-21。表示上の役職が責任者）", () => {
  const patchRespondent = (respondentId: string, body: unknown) =>
    callRoute(patchRespondentRoute, {
      method: "PATCH",
      url: `/api/v1/admin/respondents/${respondentId}`,
      params: { respondentId },
      body,
      cookieHeader: owner.cookieHeader,
    });

  it("役職を責任者にした受験と、役職が未設定で職業コード 10 の受験は、採用向け・育成・定着の POST（育成・定着は正しい本文）・GET が 409 AI_NOT_APPLICABLE。育成・定着の本文が不正なら 422 が先。経年比較の GET は 200（有効。表示権限・今回・前回・次の受験・受験回のつながりを含む応答）、前回が無いので POST（正しい本文）は 409 LONGITUDINAL_PREVIOUS_REQUIRED（AI_NOT_APPLICABLE にならない）。結果詳細のタブは経年比較だけ", async () => {
    // 役職を責任者にする前に採用向けを生成しておく（作った分析は消さずに残る）
    const byRole = await submit("テストテスト 04");
    expect((await post(owner, byRole.resultId)).status).toBe(200);
    const analysisId = (await resultDoc(byRole.resultId)).latestAiAnalysisId as string;
    expect((await patchRespondent(byRole.respondentId, { staffRole: "manager" })).status).toBe(200);
    const byOccupation = await submitAnswerSet(org, cyclicAnswers(), {
      name: "テストテスト 05",
      occupationCode: 10,
    });
    expect((await resultDoc(byOccupation.resultId)).staffRole).toBeNull();

    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    for (const target of [byRole, byOccupation]) {
      const requests = [
        ["POST recruitment", () => post(owner, target.resultId, "recruitment")],
        ["GET recruitment", () => get(owner, target.resultId, "recruitment")],
        ["POST training", () => postTraining(owner, target.resultId)],
        ["GET training", () => get(owner, target.resultId, "training")],
      ] as const;
      for (const [label, send] of requests) {
        const res = await send();
        expect(res.status, label).toBe(409);
        expect(((await res.json()) as { error: unknown }).error).toEqual({
          code: "AI_NOT_APPLICABLE",
          message: "この受験では、この AI 解説は使えません",
          details: {},
        });
      }
      // 本文の検証（11-6 §3.5 の 1）は責任者の判定（3）より先
      const invalid = await post(owner, target.resultId, "training", { body: { context: {} } });
      expect(invalid.status).toBe(422);
      expect(await errorCode(invalid)).toBe("VALIDATION_ERROR");
      const longitudinalGet = await get(owner, target.resultId, "longitudinal");
      expect(longitudinalGet.status).toBe(200);
      // 前回も次の受験も無いので、受験回は今回だけで再受験リンクがある（11-7 §3.5.1）
      const longitudinal = {
        status: "not_generated",
        startedAt: null,
        error: null,
        enabled: true,
        access: "visible",
        current: await longitudinalExamOf(target.resultId),
        previous: null,
        next: null,
        links: {
          exams: [await examRefOf(target.resultId)],
          nextResultId: null,
          reexamLink: reexamLinkOf(org.organizationId, target.resultId),
        },
        latest: null,
      };
      expect(stableLongitudinal((await longitudinalGet.json()) as LongitudinalResponse)).toEqual({
        resultId: target.resultId,
        kind: "longitudinal",
        ...longitudinal,
      });
      // 経年比較には責任者の判定（11-6 §3.5 の 3）を当てず、前提（4）で前回なしを拒む
      const other = target === byRole ? byOccupation : byRole;
      await expectLongitudinalConflict(
        await longitudinalApi.generate(owner, target.resultId, other.resultId),
        "LONGITUDINAL_PREVIOUS_REQUIRED",
      );

      // 結果詳細も採用向け・育成・定着を出さず、タブは経年比較だけ（11-6 §2.2、K-21）
      const { ai } = await detailOf(owner, target.resultId);
      expect({ ...ai, longitudinal: stableLongitudinal(ai.longitudinal) }).toEqual({
        visibleTabs: ["longitudinal"],
        recruitment: null,
        training: null,
        longitudinal,
      });
    }
    expect(counter.calls()).toBe(0);

    // 役職を責任者にする前に作った採用向けの分析は、文書も latestAiAnalysisId も残る（出さないだけ）
    expect(await resultDoc(byRole.resultId)).toMatchObject({
      staffRole: "manager",
      aiGenerationStatus: "completed",
      latestAiAnalysisId: analysisId,
    });
    expect(await getDocForTest(COLLECTIONS.aiAnalyses, analysisId)).not.toBeNull();
  });

  it("前回のある責任者の受験（求職者の 2 回をつないでから役職を責任者にした受験と、職業コード 10 の受験の再受験）は、経年比較の POST が 200・completed で、結果詳細のタブは経年比較だけのまま、レポート（latest）を返す（11-6 §2.2、K-21）", async () => {
    // 役職: つないだ 2 回の受験の受検者の役職を責任者にする（つながった受験すべてに書く。11-2 §3.11）
    const byRole = await linkedPair("テストテスト 38");
    expect(
      (await patchRespondent(byRole.current.respondentId, { staffRole: "manager" })).status,
    ).toBe(200);
    expect((await resultDoc(byRole.current.resultId)).staffRole).toBe("manager");
    // 職業: 職業コード 10 の受験と、その再受験リンクの受験
    const olderByOccupation = await submitAnswerSet(org, cyclicAnswers(), {
      name: "テストテスト 39",
      occupationCode: 10,
    });
    const byOccupation = {
      previous: olderByOccupation,
      current: await submitAnswerSet(org, cyclicAnswers(), {
        name: "テストテスト 39",
        occupationCode: 10,
        previousResultId: olderByOccupation.resultId,
      }),
    };

    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    for (const { previous, current } of [byRole, byOccupation]) {
      const res = await longitudinalApi.generate(owner, current.resultId, previous.resultId);
      expect(res.status).toBe(200);
      const body = (await res.json()) as LongitudinalResponse;
      expect(body).toMatchObject({
        kind: "longitudinal",
        status: "completed",
        latest: { previousResultId: previous.resultId },
      });
      const { ai } = await detailOf(owner, current.resultId);
      expect(ai.visibleTabs).toEqual(["longitudinal"]);
      expect(ai.longitudinal).toMatchObject({
        status: "completed",
        latest: { aiAnalysisId: body.latest?.aiAnalysisId, previousResultId: previous.resultId },
      });
    }
    expect(counter.received.map((r) => r.kind)).toEqual(["longitudinal", "longitudinal"]);
  });
});

describe("M7-ai-28 無効な種類（育成・定着・経年比較は版の環境変数が無いとき）と、パスの確かめ", () => {
  /** 種類の版の環境変数を外す（空は未設定と同じ。11-6 §2.7.4。本番の今の設定と同じ） */
  const disable = (
    ...names: readonly ("AI_TRAINING_PROMPT_VERSION" | "AI_LONGITUDINAL_PROMPT_VERSION")[]
  ) => {
    for (const name of names) vi.stubEnv(name, "");
    resetEnvCacheForTest();
  };
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCacheForTest();
  });

  it("育成・定着と経年比較の版が無いと、正しい本文の POST training と、前回のある結果の正しい本文の POST longitudinal は 503 AI_KIND_DISABLED で、状態は変わらず provider を呼ばない。経年比較の前提（11-6 §3.5 の 4）は無効の確かめ（6）より先で、前回の無い結果は 409 LONGITUDINAL_PREVIOUS_REQUIRED。GET は 200・enabled false・not_generated（経年比較は表示権限・今回・前回・次の受験・受験回のつながりを含む応答）", async () => {
    disable("AI_TRAINING_PROMPT_VERSION", "AI_LONGITUDINAL_PROMPT_VERSION");
    const target = await submit("テストテスト 06");
    const { previous, current } = await linkedPair("テストテスト 45");
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const ids = [target.resultId, previous.resultId, current.resultId];
    const before = await writesOf(ids);

    for (const [kind, send] of [
      ["training", () => postTraining(owner, target.resultId)],
      ["longitudinal", () => longitudinalApi.generate(owner, current.resultId, previous.resultId)],
    ] as const) {
      const res = await send();
      expect(res.status, kind).toBe(503);
      expect(((await res.json()) as { error: unknown }).error).toEqual({
        code: "AI_KIND_DISABLED",
        message: "この AI 解説は準備中です",
        details: {},
      });
    }
    await expectLongitudinalConflict(
      await longitudinalApi.generate(owner, target.resultId, previous.resultId),
      "LONGITUDINAL_PREVIOUS_REQUIRED",
    );
    expect(counter.calls()).toBe(0);
    expect(await writesOf(ids)).toEqual(before);

    const training = await get(owner, target.resultId, "training");
    expect(training.status).toBe(200);
    expect(await training.json()).toEqual({
      resultId: target.resultId,
      kind: "training",
      status: "not_generated",
      startedAt: null,
      error: null,
      enabled: false,
      context: null,
      latest: null,
    });
    const longitudinal = await get(owner, current.resultId, "longitudinal");
    expect(longitudinal.status).toBe(200);
    expect(stableLongitudinal((await longitudinal.json()) as LongitudinalResponse)).toEqual({
      resultId: current.resultId,
      kind: "longitudinal",
      status: "not_generated",
      startedAt: null,
      error: null,
      enabled: false,
      access: "visible",
      current: await longitudinalExamOf(current.resultId),
      previous: await longitudinalExamOf(previous.resultId),
      next: null,
      links: {
        exams: [await examRefOf(previous.resultId), await examRefOf(current.resultId)],
        nextResultId: null,
        reexamLink: reexamLinkOf(org.organizationId, current.resultId),
      },
      latest: null,
    });
  });

  it("有効なうちに生成した育成・定着と経年比較は、版を外した後も GET が 200 で保存済み（completed・latest。育成・定着は context も）を返し、POST も保存済みを返す（provider を呼ばない）", async () => {
    const target = await submit("テストテスト 29");
    const generated = await postTraining(owner, target.resultId);
    expect(generated.status).toBe(200);
    const saved = (await generated.json()) as AiKindResponse;
    expect(saved).toMatchObject({ kind: "training", status: "completed", enabled: true });
    expect(saved.kind === "training" ? saved.context : null).toEqual(CONTEXT);
    expect(saved.kind === "training" ? saved.latest : null).not.toBeNull();
    const { previous, current } = await linkedPair("テストテスト 46");
    const generatedLongitudinal = await longitudinalApi.generate(
      owner,
      current.resultId,
      previous.resultId,
    );
    expect(generatedLongitudinal.status).toBe(200);
    const savedLongitudinal = stableLongitudinal(
      (await generatedLongitudinal.json()) as LongitudinalResponse,
    );
    expect(savedLongitudinal).toMatchObject({ status: "completed", enabled: true });
    expect(savedLongitudinal.latest).not.toBeNull();

    disable("AI_TRAINING_PROMPT_VERSION", "AI_LONGITUDINAL_PROMPT_VERSION");
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const got = await get(owner, target.resultId, "training");
    expect(got.status).toBe(200);
    expect(await got.json()).toEqual({ ...saved, enabled: false });
    // 生成済みなら、無効（6）より先に保存済みを返す（11-6 §3.5 の 5。違う 8 項目でも作り直さない）
    const again = await postTraining(owner, target.resultId, OTHER_CONTEXT);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ ...saved, enabled: false });
    expect((await resultDoc(target.resultId)).trainingContext).toEqual(CONTEXT);
    // 結果詳細の ai.training も同じ（応答の resultId・kind を除いた形）
    expect({
      resultId: target.resultId,
      kind: "training",
      ...(await detailOf(owner, target.resultId)).ai.training,
    }).toEqual({ ...saved, enabled: false });
    // 経年比較も、前提（4）を確かめた後、無効（6）より先に保存済み（5）を返す
    const gotLongitudinal = await longitudinalApi.state(owner, current.resultId);
    expect(gotLongitudinal.status).toBe(200);
    expect(stableLongitudinal((await gotLongitudinal.json()) as LongitudinalResponse)).toEqual({
      ...savedLongitudinal,
      enabled: false,
    });
    const againLongitudinal = await longitudinalApi.generate(
      owner,
      current.resultId,
      previous.resultId,
    );
    expect(againLongitudinal.status).toBe(200);
    expect(stableLongitudinal((await againLongitudinal.json()) as LongitudinalResponse)).toEqual({
      ...savedLongitudinal,
      enabled: false,
    });
    expect(counter.calls()).toBe(0);
  });

  it("知らない kind と形の違う resultId は 404 NOT_FOUND、admin から見えない既存スタッフの結果は（本文が正しければ）404 RESULT_NOT_FOUND", async () => {
    const target = await submit("テストテスト 07");
    for (const kind of ["foo", "Recruitment", "ai-analysis"]) {
      for (const send of [post, get]) {
        const res = await send(owner, target.resultId, kind);
        expect(res.status, kind).toBe(404);
        expect(await errorCode(res)).toBe("NOT_FOUND");
      }
    }
    for (const send of [post, get]) {
      const res = await send(owner, "not-a-doc-id/x");
      expect(res.status).toBe(404);
      expect(await errorCode(res)).toBe("NOT_FOUND");
    }

    const admin = await createAdmin(org, "admin");
    const executive = await submitAnswerSet(org, uniformAnswers(4), {
      kind: "executive",
      name: "テストテスト 08",
    });
    for (const kind of ["recruitment", "training", "longitudinal"] as const) {
      const body: BodyInit = {
        recruitment: {},
        training: { body: { context: CONTEXT } },
        longitudinal: { body: { previousResultId: target.resultId } },
      }[kind];
      for (const res of [
        await post(admin, executive.resultId, kind, body),
        await get(admin, executive.resultId, kind),
      ]) {
        expect(res.status, kind).toBe(404);
        expect(await errorCode(res)).toBe("RESULT_NOT_FOUND");
      }
    }
    // オーナーには見える
    expect((await get(owner, executive.resultId)).status).toBe(200);
  });
});

describe("M7-ai-29 経年比較の要求の本文と生成の前提（11-6 §3.4、§3.5 の 1・4）", () => {
  let admin: TestAdmin;
  beforeAll(async () => {
    admin = await createAdmin(org, "admin");
  });

  it("本文: 本文なし・JSON でない Content-Type は 415、壊れた JSON は 400、previousResultId が無い・文書 ID の形でない・文字でない・null と、本文が配列・文字は 422（details.issues に path はあるが送った値は出ない）。422 は 404・409 より先（オーナーでない管理者に見えない既存スタッフの受験と、前回の無い受験でも 422）。どれも状態を変えず provider を呼ばない。外側の未知のキーは無視して 200・completed", async () => {
    const { previous, current } = await linkedPair("テストテスト 47");
    const noPrevious = await submit("テストテスト 48");
    const executive = await submitAnswerSet(org, cyclicAnswers(), {
      kind: "executive",
      name: "テストテスト 49",
    });
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const ids = [previous.resultId, current.resultId, noPrevious.resultId, executive.resultId];
    const before = await writesOf(ids);
    const send = (init: BodyInit, who: TestAdmin = owner, id: string = current.resultId) =>
      post(who, id, "longitudinal", init);

    const noBody = await send({});
    expect(noBody.status).toBe(415);
    expect(await errorCode(noBody)).toBe("UNSUPPORTED_MEDIA_TYPE");
    const notJsonType = await send({
      rawBody: JSON.stringify({ previousResultId: previous.resultId }),
      contentType: "text/plain",
    });
    expect(notJsonType.status).toBe(415);
    const broken = await send({ rawBody: '{"previousResultId": ' });
    expect(broken.status).toBe(400);
    expect(await errorCode(broken)).toBe("INVALID_JSON");

    const invalidBodies: [string, unknown, string][] = [
      ["{}", {}, "previousResultId"],
      ["文書 ID の形でない", { previousResultId: "zzz-not-a-doc-id" }, "previousResultId"],
      ["空", { previousResultId: "" }, "previousResultId"],
      ["数", { previousResultId: 12345 }, "previousResultId"],
      ["null", { previousResultId: null }, "previousResultId"],
      ["本文が配列", [{ previousResultId: previous.resultId }], ""],
      ["本文が文字", "zzz_text_value", ""],
    ];
    for (const [label, body, path] of invalidBodies) {
      for (const [who, id, at] of [
        [owner, current.resultId, "前回あり"],
        [owner, noPrevious.resultId, "前回なし"],
        [admin, executive.resultId, "見えない既存スタッフ"],
      ] as const) {
        const res = await send({ body }, who, id);
        expect(res.status, `${label}・${at}`).toBe(422);
        const json = (await res.json()) as {
          error: { code: string; details: { issues: { path: string; message: string }[] } };
        };
        expect(json.error.code, label).toBe("VALIDATION_ERROR");
        expect(
          json.error.details.issues.map((i) => i.path),
          label,
        ).toContain(path);
        expect(JSON.stringify(json), label).not.toContain("zzz");
        expect(JSON.stringify(json), label).not.toContain("12345");
        expect(JSON.stringify(json), label).not.toContain(previous.resultId);
      }
    }
    expect(counter.calls()).toBe(0);
    expect(await writesOf(ids)).toEqual(before);

    // 外側の未知のキーは無視する（04 §2.3。例外にしない）
    const ok = await send({ body: { previousResultId: previous.resultId, zzzExtraKey: 1 } });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      status: "completed",
      latest: { previousResultId: previous.resultId },
    });
    expect(counter.calls()).toBe(1);
  });

  it("前回なし（ほかの受験の ID を送る）・前回が論理削除済み・前回がほかの組織（例外的な直接書き込み: 今回の前回の ID をほかの組織の結果にする。どちらも保存した前回の ID を送る）は 409 LONGITUDINAL_PREVIOUS_REQUIRED（論理削除済みとほかの組織の結果は前回として扱わないので、前回の受検者を読まず、ログ longitudinal.respondent_missing も出さない）、要求の前回が今の前回と違う（ほかの受験・今回の ID）と 409 LONGITUDINAL_PAIR_CHANGED。どれも状態・分析・監査ログを書かず provider を呼ばない", async () => {
    const noPrevious = await submit("テストテスト 50");
    const deleted = await linkedPair("テストテスト 51");
    await deleteRespondent(deleted.previous.respondentId);
    const otherOrg = await createOrganizationWithOwner("AI解説テストの他組織サロン");
    const elsewhere = await submitAnswerSet(otherOrg.org, cyclicAnswers(), {
      name: "テストテスト 52",
    });
    const pointsElsewhere = await submit("テストテスト 52");
    await writeDocForTest(COLLECTIONS.results, pointsElsewhere.resultId, {
      previousResultId: elsewhere.resultId,
    });
    const changed = await linkedPair("テストテスト 53");
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const ids = [
      noPrevious.resultId,
      deleted.current.resultId,
      deleted.previous.resultId,
      pointsElsewhere.resultId,
      changed.current.resultId,
      changed.previous.resultId,
    ];
    const before = await writesOf(ids);
    const lines = captureConsole();

    for (const [label, resultId, previousResultId, code] of [
      [
        "前回なし",
        noPrevious.resultId,
        changed.previous.resultId,
        "LONGITUDINAL_PREVIOUS_REQUIRED",
      ],
      [
        "前回が論理削除済み",
        deleted.current.resultId,
        deleted.previous.resultId,
        "LONGITUDINAL_PREVIOUS_REQUIRED",
      ],
      [
        "前回がほかの組織",
        pointsElsewhere.resultId,
        elsewhere.resultId,
        "LONGITUDINAL_PREVIOUS_REQUIRED",
      ],
      [
        "前回が違う（ほかの受験）",
        changed.current.resultId,
        noPrevious.resultId,
        "LONGITUDINAL_PAIR_CHANGED",
      ],
      [
        "前回が違う（今回）",
        changed.current.resultId,
        changed.current.resultId,
        "LONGITUDINAL_PAIR_CHANGED",
      ],
    ] as const) {
      const res = await longitudinalApi.generate(owner, resultId, previousResultId);
      expect(res.status, label).toBe(409);
      await expectLongitudinalConflict(res, code);
    }
    // 前回の結果があってその受検者が無いとき（11-6 §2.6.5 の 1.3 版）だけのログ。ここでは前回の結果そのものを前回としない
    expect(jsonLines(lines, "longitudinal.respondent_missing")).toEqual([]);
    expect(counter.calls()).toBe(0);
    expect(await writesOf(ids)).toEqual(before);
  });

  it("前回の送信日時が今回より後（例外的な直接書き込み: 前回の受験日を今回の 1 分後にする）は 409 LONGITUDINAL_ORDER_INVALID で何も書かず provider を呼ばない。要求の前回が違えば PAIR_CHANGED が先（同じ送信日時を後としないことは単体テスト）", async () => {
    const { previous, current } = await linkedPair("テストテスト 54");
    const other = await submit("テストテスト 55");
    const currentAt = (await resultDoc(current.resultId)).submittedAt as Timestamp;
    await writeDocForTest(COLLECTIONS.results, previous.resultId, {
      submittedAt: Timestamp.fromMillis(currentAt.toMillis() + 60 * 1000),
    });
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const ids = [previous.resultId, current.resultId];
    const before = await writesOf(ids);

    await expectLongitudinalConflict(
      await longitudinalApi.generate(owner, current.resultId, previous.resultId),
      "LONGITUDINAL_ORDER_INVALID",
    );
    await expectLongitudinalConflict(
      await longitudinalApi.generate(owner, current.resultId, other.resultId),
      "LONGITUDINAL_PAIR_CHANGED",
    );
    expect(counter.calls()).toBe(0);
    expect(await writesOf(ids)).toEqual(before);
  });

  it("前回が既存スタッフの受験（状態 1。オーナーが組み合わせた）なら、オーナーでない管理者の POST は 404 RESULT_NOT_FOUND（要求の前回が違っても 404 が先。表示制限を前回なし・前回の違いより先に見る）で何も書かず、オーナーの POST は 200・completed", async () => {
    const executive = await submitAnswerSet(org, cyclicAnswers(), {
      kind: "executive",
      name: "見本 花子",
    });
    const target = await submitAnswerSet(org, cyclicAnswers(), { name: "見本 花子" });
    expect((await longitudinalApi.linkTo(owner, target.resultId, executive.resultId)).status).toBe(
      200,
    );
    const other = await submit("テストテスト 56");
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const ids = [executive.resultId, target.resultId];
    const before = await writesOf(ids);

    for (const previousResultId of [executive.resultId, other.resultId]) {
      const res = await longitudinalApi.generate(admin, target.resultId, previousResultId);
      expect(res.status).toBe(404);
      expect(await errorCode(res)).toBe("RESULT_NOT_FOUND");
    }
    expect(counter.calls()).toBe(0);
    expect(await writesOf(ids)).toEqual(before);

    const ok = await longitudinalApi.generate(owner, target.resultId, executive.resultId);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      access: "visible",
      status: "completed",
      latest: { previousResultId: executive.resultId },
    });
    expect(counter.calls()).toBe(1);
  });
});

describe("M7-ai-30 経年比較の生成と保存（11-6 §2.6.3・§2.6.4・§2.6.8・§3.2・§3.5）", () => {
  it("成功（育成・定着なし）: provider は前回と今回の比べる値から作った入力文（§2.6.3。氏名を入れない）を受け、aiAnalyses（longitudinal・longitudinal-v1・今回の信頼係数・前回の結果の ID・8 項目は null・一手なし。出力は「{氏名}」のまま、保存の形（配列の中の配列を包む）で書く）と results の経年比較の項目を書き、採用向けと育成・定着の項目と前回の文書は変えない（育成・定着の分析の ID が null なので一手を読まず、ログ ai.output_unreadable も出さない）。応答はレポート（latest）を含む経年比較の応答で、GET と結果詳細も同じ。監査ログは 1 件で details に前回の結果の ID が無い。2 回目の POST は provider を呼ばずに保存済みを返す", async () => {
    const { previous, current } = await linkedPair("テストテスト 57");
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const before = await resultDoc(current.resultId);
    const previousBefore = await resultDoc(previous.resultId);
    const lines = captureConsole();

    const res = await longitudinalApi.generate(owner, current.resultId, previous.resultId);
    expect(res.status).toBe(200);
    expect(jsonLines(lines, "ai.output_unreadable")).toEqual([]);
    vi.restoreAllMocks();
    const body = (await res.json()) as LongitudinalResponse;

    // provider が受けた入力（11-6 §3.5 の 9）: 前回と今回の保存値から作った入力文。8 項目と一手が無いので 18・19 の行が無い
    const input: LongitudinalAiInput = {
      userText: await longitudinalUserTextOf({
        previousResultId: previous.resultId,
        resultId: current.resultId,
        trainingAction: null,
      }),
    };
    expect(counter.received).toEqual([{ kind: "longitudinal", input }]);
    expect(input.userText).not.toContain("テストテスト");
    expect(input.userText).not.toContain("【育成・定着AIの入力】");
    expect(input.userText).not.toContain("【育成・定着AIの一手】");
    const expected = buildLongitudinalStubOutput(input);
    // 「{氏名}」は置き換えずに保存し、そのまま返す（置き換えは表示。11-6 §3.2・§2.6.7）
    expect(expected.headline).toContain("{氏名}");

    const after = await resultDoc(current.resultId);
    const analysisId = after.latestLongitudinalAiAnalysisId as string;
    const analysis = (await getDocForTest<Doc>(COLLECTIONS.aiAnalyses, analysisId))!;
    expect(stableLongitudinal(body)).toEqual({
      resultId: current.resultId,
      kind: "longitudinal",
      status: "completed",
      startedAt: (after.longitudinalAiStartedAt as Timestamp).toDate().toISOString(),
      error: null,
      enabled: true,
      access: "visible",
      current: await longitudinalExamOf(current.resultId),
      previous: await longitudinalExamOf(previous.resultId),
      next: null,
      links: {
        exams: [await examRefOf(previous.resultId), await examRefOf(current.resultId)],
        nextResultId: null,
        reexamLink: reexamLinkOf(org.organizationId, current.resultId),
      },
      latest: {
        aiAnalysisId: analysisId,
        provider: "stub",
        model: "claude-opus-5",
        promptVersion: "longitudinal-v1",
        generatedAt: (analysis.createdAt as Timestamp).toDate().toISOString(),
        reliability: before.reliability,
        output: expected,
        previousResultId: previous.resultId,
        trainingContext: null,
        usedTrainingAction: false,
      },
    });

    const aiDocs = (await listDocs(COLLECTIONS.aiAnalyses)).filter(
      (d) => d.data.resultId === current.resultId,
    );
    expect(aiDocs.map((d) => d.id)).toEqual([analysisId]);
    expect(analysis).toMatchObject({
      organizationId: org.organizationId,
      respondentId: current.respondentId,
      analysisKind: "longitudinal",
      provider: "stub",
      model: "claude-opus-5",
      promptVersion: "longitudinal-v1",
      // 保存の形（Firestore は配列の中に配列を持てないので、readings[].follow の組を { items } に包む）。rawText は応答の文字のまま
      output: toStoredAiOutput(expected),
      rawText: JSON.stringify(expected),
      usage: null,
      stopReason: "end_turn",
      status: "completed",
      reliability: before.reliability,
      generatedBy: owner.uid,
      previousResultId: previous.resultId,
      trainingContext: null,
      usedTrainingAction: false,
    });
    expect(analysis.output).not.toEqual(expected);

    expect(after).toMatchObject({
      longitudinalAiStatus: "completed",
      longitudinalAiError: null,
      latestLongitudinalAiAnalysisId: analysisId,
      previousResultId: previous.resultId,
    });
    expect(after.longitudinalAiStartedAt).toBeInstanceOf(Timestamp);
    // 採用向けと育成・定着の項目（8 項目を含む）は変わらない。前回の文書も変えない
    expect(pick(after, RECRUITMENT_FIELDS)).toEqual(pick(before, RECRUITMENT_FIELDS));
    expect(pick(after, TRAINING_FIELDS)).toEqual(pick(before, TRAINING_FIELDS));
    expect(await resultDoc(previous.resultId)).toEqual(previousBefore);

    // 監査ログは今回に 1 件。details は 5 つの項目だけで、前回の結果の ID を入れない（11-6 §2.16）
    const logs = await aiAuditLogs(current.resultId);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.details).toEqual({
      status: "completed",
      kind: "longitudinal",
      aiAnalysisId: analysisId,
      inputTokens: null,
      outputTokens: null,
    });
    expect(await aiAuditLogs(previous.resultId)).toHaveLength(0);

    // 2 回目の POST: 保存済みを返し、provider を呼ばず、aiAnalyses と監査ログが増えない（作り直さない。11-6 §2.6.4）
    const again = await longitudinalApi.generate(owner, current.resultId, previous.resultId);
    expect(again.status).toBe(200);
    const saved = stableLongitudinal(body);
    expect(stableLongitudinal((await again.json()) as LongitudinalResponse)).toEqual(saved);
    expect(counter.calls()).toBe(1);
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", current.resultId]])).toBe(1);
    expect(await aiAuditLogs(current.resultId)).toHaveLength(1);

    // GET と結果詳細の ai.longitudinal も同じ（結果詳細は応答の resultId・kind を除いた形）
    const got = await get(owner, current.resultId, "longitudinal");
    expect(got.status).toBe(200);
    expect(stableLongitudinal((await got.json()) as LongitudinalResponse)).toEqual(saved);
    const { ai } = await detailOf(owner, current.resultId);
    expect({
      resultId: current.resultId,
      kind: "longitudinal",
      ...stableLongitudinal(ai.longitudinal),
    }).toEqual(saved);
  });

  it("成功（育成・定着を生成済み）: 入力文に今回の 8 項目（18 の行）と、最新の育成・定着の分析から取り出した一手（19 の行）が入り、分析に 8 項目の写しと一手ありを書く（top.ref が入る）。results.trainingContext と育成・定着・採用向けの項目は変えない（I-ai-2）", async () => {
    const { previous, current } = await linkedPair("テストテスト 58");
    const training = await postTraining(owner, current.resultId);
    expect(training.status).toBe(200);
    const trainingBody = (await training.json()) as AiKindResponse;
    const trainingOutput = trainingBody.kind === "training" ? trainingBody.latest?.output : null;
    expect(trainingOutput).toBeTruthy();
    // 一手は、最新の育成・定着の分析の出力から取り出したもの（11-6 §2.6.8）
    const trainingAction = extractTrainingAction(trainingOutput!);
    expect(trainingAction).not.toBeNull();
    const before = await resultDoc(current.resultId);
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);

    const res = await longitudinalApi.generate(owner, current.resultId, previous.resultId);
    expect(res.status).toBe(200);
    const body = (await res.json()) as LongitudinalResponse;
    const input: LongitudinalAiInput = {
      userText: await longitudinalUserTextOf({
        previousResultId: previous.resultId,
        resultId: current.resultId,
        trainingAction,
      }),
    };
    expect(counter.received).toEqual([{ kind: "longitudinal", input }]);
    expect(input.userText).toContain("\n\n【育成・定着AIの入力】");
    expect(input.userText).toContain("\n\n【育成・定着AIの一手】");
    expect(input.userText).not.toContain("テストテスト");
    const expected = buildLongitudinalStubOutput(input);
    expect(expected.top.ref).not.toBe("");
    expect(body.latest).toMatchObject({
      output: expected,
      previousResultId: previous.resultId,
      trainingContext: CONTEXT,
      usedTrainingAction: true,
    });

    const after = await resultDoc(current.resultId);
    expect(
      await getDocForTest<Doc>(
        COLLECTIONS.aiAnalyses,
        after.latestLongitudinalAiAnalysisId as string,
      ),
    ).toMatchObject({
      analysisKind: "longitudinal",
      previousResultId: previous.resultId,
      trainingContext: CONTEXT,
      usedTrainingAction: true,
    });
    expect(pick(after, TRAINING_FIELDS)).toEqual(pick(before, TRAINING_FIELDS));
    expect(pick(after, RECRUITMENT_FIELDS)).toEqual(pick(before, RECRUITMENT_FIELDS));
  });

  it("最新の育成・定着の分析が読めない（例外的な直接書き込み: 育成・定着の出力を壊す）ときは、一手なし（19 の行なし。8 項目の 18 の行はある）で生成を続け、分析に一手なしと 8 項目の写しを書く。ログ ai.output_unreadable（kind training。項目は 4 つだけ）を 1 行出す", async () => {
    const { previous, current } = await linkedPair("テストテスト 59");
    expect((await postTraining(owner, current.resultId)).status).toBe(200);
    const trainingId = (await resultDoc(current.resultId)).latestTrainingAiAnalysisId as string;
    await adminFirestore()
      .collection(COLLECTIONS.aiAnalyses)
      .doc(trainingId)
      .update({ output: { verdict: "テスト用の読めない出力" } });
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const lines = captureConsole();

    const res = await longitudinalApi.generate(owner, current.resultId, previous.resultId);
    expect(res.status).toBe(200);
    const body = (await res.json()) as LongitudinalResponse;
    const input: LongitudinalAiInput = {
      userText: await longitudinalUserTextOf({
        previousResultId: previous.resultId,
        resultId: current.resultId,
        trainingAction: null,
      }),
    };
    expect(counter.received).toEqual([{ kind: "longitudinal", input }]);
    expect(input.userText).toContain("\n\n【育成・定着AIの入力】");
    expect(input.userText).not.toContain("【育成・定着AIの一手】");
    expect(body.latest).toMatchObject({
      output: buildLongitudinalStubOutput(input),
      trainingContext: CONTEXT,
      usedTrainingAction: false,
    });
    expect(body.latest?.output.top.ref).toBe("");
    const logs = jsonLines(lines, "ai.output_unreadable");
    expect(logs).toHaveLength(1);
    const { level, time, message, ...fields } = logs[0]!;
    expect([level, message, typeof time]).toEqual(["warn", "ai.output_unreadable", "string"]);
    expect(fields).toEqual({
      resultId: current.resultId,
      kind: "training",
      aiAnalysisId: trainingId,
      promptVersion: "training-v1",
    });
    // 育成・定着の状態と 8 項目は変えない（壊れた分析を指したまま。作り直せる）
    expect(await resultDoc(current.resultId)).toMatchObject({
      trainingAiStatus: "completed",
      latestTrainingAiAnalysisId: trainingId,
      trainingContext: CONTEXT,
      longitudinalAiStatus: "completed",
    });
  });
});

describe("M7-ai-31 経年比較の GET の表示権限と次の受験（11-6 §2.6.5・§3.6、11-7 §2.3・§3.5.1）", () => {
  let admin: TestAdmin;
  beforeAll(async () => {
    admin = await createAdmin(org, "admin");
  });

  /** 経年比較の GET（200 を確かめて応答を返す） */
  async function longitudinalOf(who: TestAdmin, resultId: string): Promise<LongitudinalResponse> {
    const res = await get(who, resultId, "longitudinal");
    expect(res.status).toBe(200);
    return (await res.json()) as LongitudinalResponse;
  }

  it("オーナーでない管理者は、前回が既存スタッフの受験（状態 1）で、オーナーがレポートを作成済み（スタブの生成。読めるレポート）でも、access が hidden・状態は生成前の形（not_generated・開始日時と理由が null）・previous と latest が null・links が空（GET と結果詳細の ai.longitudinal とも）。このときも next は次の受験の有無と見てよいかを返し（無ければ null、既存スタッフの再受験なら visible が偽で送信日時は null）、オーナーには作成済みの状態とレポート・前回・次の受験・受験回が見える", async () => {
    const executive = await submitAnswerSet(org, cyclicAnswers(), {
      name: "見本 花子",
      kind: "executive",
    });
    const target = await submitAnswerSet(org, cyclicAnswers(), { name: "見本 花子" });
    // オーナーが求職者の受験の前回に既存スタッフの受験を組み合わせ（11-7 §3.5.3）、レポートを作る
    expect((await longitudinalApi.linkTo(owner, target.resultId, executive.resultId)).status).toBe(
      200,
    );
    const generated = await longitudinalApi.generate(owner, target.resultId, executive.resultId);
    expect(generated.status).toBe(200);
    const report = (await generated.json()) as LongitudinalResponse;
    expect(report).toMatchObject({ access: "visible", status: "completed" });
    expect(report.latest).not.toBeNull();

    // 表示制限の応答は生成前の形（K-29。既存スタッフの受験との比較の作成中・完成と時刻を伝えない。11-6 §2.6.5）
    const hiddenDto = {
      status: "not_generated",
      startedAt: null,
      error: null,
      enabled: true,
      access: "hidden",
      current: await longitudinalExamOf(target.resultId),
      previous: null,
      next: null,
      links: { exams: [], nextResultId: null, reexamLink: null },
      latest: null,
    };
    const hidden = { resultId: target.resultId, kind: "longitudinal", ...hiddenDto };
    expect(stableLongitudinal(await longitudinalOf(admin, target.resultId))).toEqual(hidden);
    // 結果詳細の ai.longitudinal も同じ（応答の resultId・kind を除いた形）
    expect(stableLongitudinal((await detailOf(admin, target.resultId)).ai.longitudinal)).toEqual(
      hiddenDto,
    );

    // 次の受験（既存スタッフの再受験）ができても表示制限のまま。next は見てはいけない次の受験
    const next = await submitAnswerSet(org, cyclicAnswers(), {
      name: "見本 花子",
      previousResultId: target.resultId,
    });
    expect(stableLongitudinal(await longitudinalOf(admin, target.resultId))).toEqual({
      ...hidden,
      next: { visible: false, submittedAt: null },
    });

    // オーナーには見える（作成済みの状態とレポート）
    expect(stableLongitudinal(await longitudinalOf(owner, target.resultId))).toEqual({
      ...hidden,
      status: "completed",
      startedAt: report.startedAt,
      access: "visible",
      previous: await longitudinalExamOf(executive.resultId),
      next: { visible: true, submittedAt: (await examRefOf(next.resultId)).submittedAt },
      links: {
        exams: [
          await examRefOf(executive.resultId),
          await examRefOf(target.resultId),
          await examRefOf(next.resultId),
        ],
        nextResultId: next.resultId,
        reexamLink: null,
      },
      latest: report.latest,
    });
  });

  it("表示制限（状態 1）の応答は、生成中（本番と同じリポジトリの関数で始める）と失敗（スタブの失敗）のときも生成前の形（not_generated・開始日時と理由が null）で、オーナーには保存した状態が見える", async () => {
    // 前回にする既存スタッフの受験 2 つ（古い順）と、それぞれを前回にする求職者の受験
    const executive = await submitAnswerSet(org, cyclicAnswers(), {
      name: "見本 花子",
      kind: "executive",
    });
    const executive2 = await submitAnswerSet(org, cyclicAnswers(), {
      name: "見本 花子",
      kind: "executive",
    });
    const generating = await submitAnswerSet(org, cyclicAnswers(), { name: "見本 花子" });
    const failed = await submitAnswerSet(org, cyclicAnswers(), { name: "見本 花子" });
    expect(
      (await longitudinalApi.linkTo(owner, generating.resultId, executive.resultId)).status,
    ).toBe(200);
    expect((await longitudinalApi.linkTo(owner, failed.resultId, executive2.resultId)).status).toBe(
      200,
    );
    await markAiGenerationStarted({
      resultId: generating.resultId,
      viewer: { uid: owner.uid, organizationId: org.organizationId, role: "owner" },
      kind: "longitudinal",
      staleAfterMs: AI_STALE_AFTER_MS,
      expectedPreviousResultId: executive.resultId,
    });
    setAiProviderForTest(createStubProvider({ delayMs: 0, failWith: "provider_error" }));
    expect(
      (await longitudinalApi.generate(owner, failed.resultId, executive2.resultId)).status,
    ).toBe(502);

    for (const [target, status, error] of [
      [generating, "generating", null],
      [failed, "failed", "provider_error"],
    ] as const) {
      const saved = await resultDoc(target.resultId);
      expect(saved).toMatchObject({ longitudinalAiStatus: status, longitudinalAiError: error });
      const pre = { status: "not_generated", startedAt: null, error: null, latest: null };
      expect(await longitudinalOf(admin, target.resultId)).toMatchObject({
        access: "hidden",
        ...pre,
      });
      expect((await detailOf(admin, target.resultId)).ai.longitudinal).toMatchObject({
        access: "hidden",
        ...pre,
      });
      expect(await longitudinalOf(owner, target.resultId)).toMatchObject({
        access: "visible",
        status,
        startedAt: (saved.longitudinalAiStartedAt as Timestamp).toDate().toISOString(),
        error,
      });
    }
  });

  it("比べた前回（既存スタッフの受験）が論理削除された後: オーナーが求職者の受験の前回に既存スタッフの受験を組み合わせてレポートを作成済み（スタブの生成）にしてから、その既存スタッフの受検者を削除すると、オーナーでない管理者の GET と結果詳細の ai.longitudinal は前回なし（access は visible、previous と latest が null）で、状態は生成前の形（not_generated・開始日時と理由が null。11-6 §2.6.5 の 1.4 版）。表示権限・今回・次の受験・受験回はオーナーと同じで、オーナーには保存した状態（completed・開始日時）が見える。結果の文書の状態は変えない", async () => {
    const executive = await submitAnswerSet(org, cyclicAnswers(), {
      name: "見本 花子",
      kind: "executive",
    });
    const target = await submitAnswerSet(org, cyclicAnswers(), { name: "見本 花子" });
    expect((await longitudinalApi.linkTo(owner, target.resultId, executive.resultId)).status).toBe(
      200,
    );
    const generated = await longitudinalApi.generate(owner, target.resultId, executive.resultId);
    expect(generated.status).toBe(200);
    const report = (await generated.json()) as LongitudinalResponse;
    expect(report).toMatchObject({ access: "visible", status: "completed" });
    // 削除の前は表示制限（状態 1）の生成前の形
    expect(await longitudinalOf(admin, target.resultId)).toMatchObject({
      access: "hidden",
      status: "not_generated",
      startedAt: null,
    });

    // オーナーが比べた前回の受検者を削除する（11-2 §3.7。前回の結果も論理削除され、今回の前回の ID は書き換えない。K-04）
    await deleteRespondent(executive.respondentId);
    const pre = { status: "not_generated", startedAt: null, error: null };
    const ownerState = stableLongitudinal(await longitudinalOf(owner, target.resultId));
    expect(ownerState).toMatchObject({
      status: "completed",
      startedAt: report.startedAt,
      error: null,
      access: "visible",
      previous: null,
      latest: null,
    });
    expect(stableLongitudinal(await longitudinalOf(admin, target.resultId))).toEqual({
      ...ownerState,
      ...pre,
    });
    // 結果詳細の ai.longitudinal も同じ
    const ownerDetail = stableLongitudinal(
      (await detailOf(owner, target.resultId)).ai.longitudinal,
    );
    expect(ownerDetail).toMatchObject({ status: "completed", startedAt: report.startedAt });
    expect(stableLongitudinal((await detailOf(admin, target.resultId)).ai.longitudinal)).toEqual({
      ...ownerDetail,
      ...pre,
    });
    expect(await resultDoc(target.resultId)).toMatchObject({
      longitudinalAiStatus: "completed",
      previousResultId: executive.resultId,
    });
  });

  it("前回が無く、次の受験が既存スタッフの受験（状態 7）なら、オーナーでない管理者には access は visible のまま next.visible が偽・送信日時が null で、links は空", async () => {
    const target = await submitAnswerSet(org, cyclicAnswers(), { name: "見本 花子" });
    await submitAnswerSet(org, cyclicAnswers(), {
      name: "見本 花子",
      previousResultId: target.resultId,
    });
    expect(stableLongitudinal(await longitudinalOf(admin, target.resultId))).toMatchObject({
      access: "visible",
      previous: null,
      next: { visible: false, submittedAt: null },
      links: { exams: [], nextResultId: null, reexamLink: null },
      latest: null,
    });
  });
});

describe("M7-ai-32（I-44） 種類ごとの生成中の滞留（10 分超）", () => {
  it("採用向けの generating（開始から 11 分）は GET で failed・timeout に戻り、監査ログが残る。育成・定着と経年比較の項目は変わらない", async () => {
    const target = await submit("テストテスト 09");
    await startedMinutesAgo(target.resultId, "recruitment", 11);
    expect((await resultDoc(target.resultId)).aiGenerationStatus).toBe("generating");

    const res = await get(owner, target.resultId);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      kind: "recruitment",
      status: "failed",
      error: "timeout",
      latest: null,
    });
    const logs = await aiAuditLogs(target.resultId);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.details).toEqual({ status: "failed", kind: "recruitment", reason: "timeout" });
    const after = await resultDoc(target.resultId);
    expect(after).toMatchObject({ aiGenerationStatus: "failed", aiGenerationError: "timeout" });
    expect(pick(after, [...TRAINING_FIELDS, ...LONGITUDINAL_FIELDS])).toEqual(INITIAL_OTHER_KINDS);
  });

  it("育成・定着の generating（開始から 11 分）は GET training で failed・timeout に戻り、採用向けの項目は変わらない", async () => {
    const target = await submit("テストテスト 10");
    await startedMinutesAgo(target.resultId, "training", 11);
    const before = await resultDoc(target.resultId);
    expect(before.trainingAiStatus).toBe("generating");
    const startedAt = (before.trainingAiStartedAt as Timestamp).toDate().toISOString();

    const res = await get(owner, target.resultId, "training");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      resultId: target.resultId,
      kind: "training",
      status: "failed",
      startedAt,
      error: "timeout",
      enabled: true,
      context: null,
      latest: null,
    });
    const logs = await aiAuditLogs(target.resultId);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.details).toEqual({ status: "failed", kind: "training", reason: "timeout" });
    const after = await resultDoc(target.resultId);
    expect(after).toMatchObject({ trainingAiStatus: "failed", trainingAiError: "timeout" });
    expect(pick(after, RECRUITMENT_FIELDS)).toEqual(pick(before, RECRUITMENT_FIELDS));
    expect(pick(after, LONGITUDINAL_FIELDS)).toEqual(pick(before, LONGITUDINAL_FIELDS));
  });

  it("開始から 10 分たっていない generating は GET で変わらない（生成中のまま）", async () => {
    const target = await submit("テストテスト 11");
    await startedMinutesAgo(target.resultId, "recruitment", 9);
    const res = await get(owner, target.resultId);
    expect(((await res.json()) as AiKindResponse).status).toBe("generating");
    expect(await aiAuditLogs(target.resultId)).toHaveLength(0);
  });

  it("滞留した採用向けの generating に直接 POST しても再開始され、completed になる", async () => {
    const target = await submit("テストテスト 12");
    await startedMinutesAgo(target.resultId, "recruitment", 11);
    const restarted = await post(owner, target.resultId);
    expect(restarted.status).toBe(200);
    expect(((await restarted.json()) as AiKindResponse).status).toBe("completed");
  });
});

describe("M7-ai-33（I-42） 同じ種類の同時の要求", () => {
  it("同じ結果に POST recruitment を 2 つ同時に送ると片方が 409 AI_ALREADY_GENERATING で、provider は 1 回", async () => {
    const target = await submit("テストテスト 13");
    const held = heldProvider();
    setAiProviderForTest(held.provider);

    await expectOneConflict([post(owner, target.resultId), post(owner, target.resultId)], held);
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", target.resultId]])).toBe(1);
  });

  it("採用向けと育成・定着の POST を同時に送ると、どちらも 200・completed で provider は 2 回。種類の項目は互いに混ざらない", async () => {
    const target = await submit("テストテスト 34");
    const counter = countingProvider(500);
    setAiProviderForTest(counter.provider);

    const [recruitment, training] = await Promise.all([
      post(owner, target.resultId, "recruitment"),
      postTraining(owner, target.resultId),
    ]);
    expect([recruitment.status, training.status]).toEqual([200, 200]);
    expect((await recruitment.json()) as AiKindResponse).toMatchObject({
      kind: "recruitment",
      status: "completed",
    });
    expect((await training.json()) as AiKindResponse).toMatchObject({
      kind: "training",
      status: "completed",
      context: CONTEXT,
    });
    expect(counter.calls()).toBe(2);
    expect(counter.received.map((r) => r.kind).sort()).toEqual(["recruitment", "training"]);

    const doc = await resultDoc(target.resultId);
    expect(doc).toMatchObject({
      aiGenerationStatus: "completed",
      aiGenerationError: null,
      trainingAiStatus: "completed",
      trainingAiError: null,
      trainingContext: CONTEXT,
    });
    expect(doc.latestAiAnalysisId).not.toBe(doc.latestTrainingAiAnalysisId);
    expect(
      await getDocForTest<Doc>(COLLECTIONS.aiAnalyses, doc.latestAiAnalysisId as string),
    ).toMatchObject({ analysisKind: "recruitment", trainingContext: null });
    expect(
      await getDocForTest<Doc>(COLLECTIONS.aiAnalyses, doc.latestTrainingAiAnalysisId as string),
    ).toMatchObject({ analysisKind: "training", trainingContext: CONTEXT });
    expect(pick(doc, LONGITUDINAL_FIELDS)).toEqual(pick(INITIAL_OTHER_KINDS, LONGITUDINAL_FIELDS));
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", target.resultId]])).toBe(2);
  });

  it("生成中（開始から 10 分未満）に POST すると 409", async () => {
    const target = await submit("テストテスト 14");
    const held = heldProvider();
    setAiProviderForTest(held.provider);
    const first = post(owner, target.resultId);
    // 1 本目が generating に移るのを待つ
    await vi.waitFor(async () => {
      expect((await resultDoc(target.resultId)).aiGenerationStatus).toBe("generating");
    });
    const second = await post(owner, target.resultId);
    expect(second.status).toBe(409);
    expect(await errorCode(second)).toBe("AI_ALREADY_GENERATING");
    held.release();
    expect((await first).status).toBe(200);
  });

  it("同じ結果に経年比較の POST を 2 つ同時に送ると片方が 409 AI_ALREADY_GENERATING で、provider は 1 回", async () => {
    const { previous, current } = await linkedPair("テストテスト 60");
    const held = heldProvider();
    setAiProviderForTest(held.provider);

    await expectOneConflict(
      [
        longitudinalApi.generate(owner, current.resultId, previous.resultId),
        longitudinalApi.generate(owner, current.resultId, previous.resultId),
      ],
      held,
    );
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", current.resultId]])).toBe(1);
  });

  it("採用向けと経年比較の POST を同時に送ると、どちらも 200・completed で provider は 2 回。種類の項目は互いに混ざらず、育成・定着の項目は変わらない", async () => {
    const { previous, current } = await linkedPair("テストテスト 76");
    const counter = countingProvider(500);
    setAiProviderForTest(counter.provider);

    const [recruitment, longitudinal] = await Promise.all([
      post(owner, current.resultId, "recruitment"),
      longitudinalApi.generate(owner, current.resultId, previous.resultId),
    ]);
    expect([recruitment.status, longitudinal.status]).toEqual([200, 200]);
    expect(await recruitment.json()).toMatchObject({ kind: "recruitment", status: "completed" });
    expect(await longitudinal.json()).toMatchObject({
      kind: "longitudinal",
      status: "completed",
      latest: { previousResultId: previous.resultId },
    });
    expect(counter.received.map((r) => r.kind).sort()).toEqual(["longitudinal", "recruitment"]);

    const doc = await resultDoc(current.resultId);
    expect(doc).toMatchObject({
      aiGenerationStatus: "completed",
      aiGenerationError: null,
      longitudinalAiStatus: "completed",
      longitudinalAiError: null,
    });
    expect(doc.latestAiAnalysisId).not.toBe(doc.latestLongitudinalAiAnalysisId);
    expect(
      await getDocForTest<Doc>(COLLECTIONS.aiAnalyses, doc.latestAiAnalysisId as string),
    ).toMatchObject({ analysisKind: "recruitment", previousResultId: null });
    expect(
      await getDocForTest<Doc>(
        COLLECTIONS.aiAnalyses,
        doc.latestLongitudinalAiAnalysisId as string,
      ),
    ).toMatchObject({ analysisKind: "longitudinal", previousResultId: previous.resultId });
    expect(pick(doc, TRAINING_FIELDS)).toEqual(pick(INITIAL_OTHER_KINDS, TRAINING_FIELDS));
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", current.resultId]])).toBe(2);
  });

  it("経年比較の生成の開始のトランザクションの間に前回が変わる（サービスが前提（11-6 §3.5 の 4）を確かめた後、開始のトランザクションの直前に、オーナーが今回 N の前回を A から A2 に組み合わせ直す）と、サービスが渡した前回（expectedPreviousResultId）と違うので 409 LONGITUDINAL_PAIR_CHANGED で、経年比較の状態・分析・生成の監査ログを書かず provider を呼ばない。組み合わせ直した後は、前の前回 A の POST が 409、今の前回 A2 の POST が 200", async () => {
    const a = await submit("テストテスト 61");
    const a2 = await submit("テストテスト 61");
    const n = await submit("テストテスト 61");
    expect((await longitudinalApi.linkTo(owner, n.resultId, a.resultId)).status).toBe(200);
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const before = await resultDoc(n.resultId);

    const start = vi.mocked(markAiGenerationStarted);
    const original = start.getMockImplementation()!;
    start.mockClear();
    start.mockImplementationOnce(async (input) => {
      // 今回は生成前なので、組み合わせの API が受け付ける（前回の置き換え。11-7 §3.5.3）
      expect((await longitudinalApi.linkTo(owner, n.resultId, a2.resultId)).status).toBe(200);
      return original(input);
    });
    try {
      await expectLongitudinalConflict(
        await longitudinalApi.generate(owner, n.resultId, a.resultId),
        "LONGITUDINAL_PAIR_CHANGED",
      );
      expect(start).toHaveBeenCalledTimes(1);
      expect(start).toHaveBeenCalledWith(
        expect.objectContaining({
          resultId: n.resultId,
          kind: "longitudinal",
          expectedPreviousResultId: a.resultId,
        }),
      );
    } finally {
      start.mockReset();
    }
    const after = await resultDoc(n.resultId);
    expect(after.previousResultId).toBe(a2.resultId);
    expect(pick(after, LONGITUDINAL_FIELDS)).toEqual(pick(before, LONGITUDINAL_FIELDS));
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", n.resultId]])).toBe(0);
    expect(await aiAuditLogs(n.resultId)).toHaveLength(0);
    expect(counter.calls()).toBe(0);

    await expectLongitudinalConflict(
      await longitudinalApi.generate(owner, n.resultId, a.resultId),
      "LONGITUDINAL_PAIR_CHANGED",
    );
    const ok = await longitudinalApi.generate(owner, n.resultId, a2.resultId);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      status: "completed",
      latest: { previousResultId: a2.resultId },
    });
    expect(counter.calls()).toBe(1);
  });

  it("生成の開始のトランザクション（11-6 §3.5 の 8・§3.7.9。リポジトリの関数を直接呼ぶ）: 経年比較で expectedPreviousResultId が今の前回と違えば、生成済みで読めても、生成中（開始から 10 分未満）でも LONGITUDINAL_PAIR_CHANGED で何も書かない（前回の一致は状態の確かめより先）。同じ前回なら、読める生成済みは alreadyCompleted で何も書かず（省いても同じ）、生成中は AI_ALREADY_GENERATING", async () => {
    const viewer = { uid: owner.uid, organizationId: org.organizationId, role: "owner" } as const;
    const start = (resultId: string, expectedPreviousResultId?: string) =>
      markAiGenerationStarted({
        resultId,
        viewer,
        kind: "longitudinal",
        staleAfterMs: AI_STALE_AFTER_MS,
        ...(expectedPreviousResultId === undefined ? {} : { expectedPreviousResultId }),
      });
    const other = await submit("テストテスト 62");

    // 生成済み（スタブの生成。読めるレポート）
    const completed = await linkedPair("テストテスト 63");
    expect(
      (
        await longitudinalApi.generate(
          owner,
          completed.current.resultId,
          completed.previous.resultId,
        )
      ).status,
    ).toBe(200);
    const completedBefore = await resultDoc(completed.current.resultId);
    await expect(start(completed.current.resultId, other.resultId)).rejects.toMatchObject({
      name: "RepositoryError",
      code: "LONGITUDINAL_PAIR_CHANGED",
    });
    for (const expected of [completed.previous.resultId, undefined]) {
      expect(await start(completed.current.resultId, expected)).toEqual({
        alreadyCompleted: true,
        latestAiAnalysisId: completedBefore.latestLongitudinalAiAnalysisId,
      });
    }
    expect(await resultDoc(completed.current.resultId)).toEqual(completedBefore);

    // 生成中（開始から 10 分未満）
    const generating = await linkedPair("テストテスト 64");
    await start(generating.current.resultId, generating.previous.resultId);
    const generatingBefore = await resultDoc(generating.current.resultId);
    expect(generatingBefore.longitudinalAiStatus).toBe("generating");
    await expect(start(generating.current.resultId, other.resultId)).rejects.toMatchObject({
      code: "LONGITUDINAL_PAIR_CHANGED",
    });
    await expect(
      start(generating.current.resultId, generating.previous.resultId),
    ).rejects.toMatchObject({
      code: "AI_ALREADY_GENERATING",
    });
    expect(await resultDoc(generating.current.resultId)).toEqual(generatingBefore);
  });
});

describe("M7-ai-34 結果詳細の ai と、保存した出力が読めないときの作り直し", () => {
  it("結果詳細の ai: visibleTabs は 3 つ（採用向け・育成・定着・経年比較）、3 つとも有効で、経年比較は表示権限・今回・前回・次の受験・受験回のつながりを含む（前回が無いのでレポートは null）", async () => {
    const target = await submit("テストテスト 15");
    const { ai } = await detailOf(owner, target.resultId);
    expect({ ...ai, longitudinal: stableLongitudinal(ai.longitudinal) }).toEqual({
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
        current: await longitudinalExamOf(target.resultId),
        previous: null,
        next: null,
        links: {
          exams: [await examRefOf(target.resultId)],
          nextResultId: null,
          reexamLink: reexamLinkOf(org.organizationId, target.resultId),
        },
        latest: null,
      },
    });
  });

  it("経年比較の読めない出力（例外的な直接書き込み: 出力をスキーマに合わない形にする・前回の結果の ID を消す・前回の結果の ID を文書 ID の形でない値にする・一手の有無を真偽でない値にする）は、結果詳細と GET で failed・internal_error・latest null（前回はそのまま）になり、ログ ai.output_unreadable（kind longitudinal）を出す。保存はせず（results は completed と前の分析のまま）、その後の同じ前回の POST で作り直す（開始のトランザクションも読めないものとして開始する）", async () => {
    const breakers: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
      ["出力がスキーマに合わない", { output: { headline: "テスト用の読めない出力" } }],
      ["前回の結果の ID が無い", { previousResultId: FieldValue.delete() }],
      ["前回の結果の ID が文書 ID の形でない", { previousResultId: "not-a-doc-id/x" }],
      ["一手の有無が真偽でない", { usedTrainingAction: "true" }],
    ];
    let n = 65;
    for (const [label, broken] of breakers) {
      const { previous, current } = await linkedPair(`テストテスト ${n}`);
      n += 1;
      expect(
        (await longitudinalApi.generate(owner, current.resultId, previous.resultId)).status,
        label,
      ).toBe(200);
      const oldId = (await resultDoc(current.resultId)).latestLongitudinalAiAnalysisId as string;
      await adminFirestore().collection(COLLECTIONS.aiAnalyses).doc(oldId).update(broken);
      const before = await resultDoc(current.resultId);

      const lines = captureConsole();
      const unreadable = {
        status: "failed",
        error: "internal_error",
        enabled: true,
        access: "visible",
        previous: await longitudinalExamOf(previous.resultId),
        latest: null,
      };
      expect((await detailOf(owner, current.resultId)).ai.longitudinal, label).toMatchObject(
        unreadable,
      );
      const got = await get(owner, current.resultId, "longitudinal");
      expect(got.status, label).toBe(200);
      expect(await got.json(), label).toMatchObject({
        resultId: current.resultId,
        kind: "longitudinal",
        ...unreadable,
      });
      expect(await resultDoc(current.resultId), label).toEqual(before);
      const logs = jsonLines(lines, "ai.output_unreadable");
      expect(logs, label).toHaveLength(2);
      for (const log of logs) {
        const { level, time, message, ...fields } = log;
        expect([level, message, typeof time], label).toEqual([
          "warn",
          "ai.output_unreadable",
          "string",
        ]);
        expect(fields, label).toEqual({
          resultId: current.resultId,
          kind: "longitudinal",
          aiAnalysisId: oldId,
          promptVersion: "longitudinal-v1",
        });
      }
      vi.restoreAllMocks();

      // 作り直し: 同じ前回で provider を呼び、新しい分析で completed（最新の分析の ID が変わる）
      const counter = countingProvider();
      setAiProviderForTest(counter.provider);
      const regenerated = await longitudinalApi.generate(
        owner,
        current.resultId,
        previous.resultId,
      );
      expect(regenerated.status, label).toBe(200);
      const body = (await regenerated.json()) as LongitudinalResponse;
      expect(counter.calls(), label).toBe(1);
      const newId = (await resultDoc(current.resultId)).latestLongitudinalAiAnalysisId as string;
      expect(newId, label).not.toBe(oldId);
      expect(body, label).toMatchObject({
        status: "completed",
        error: null,
        latest: { aiAnalysisId: newId, previousResultId: previous.resultId },
      });
    }
  });

  it("育成・定着の読めない出力（例外的な直接書き込み: 出力を壊す）は、結果詳細と GET で failed・internal_error・latest null・context null になり、ログ ai.output_unreadable に 8 項目は出ない。作り直しの生成中と失敗のあいだ results.trainingContext は前の分析と同じ値のままで、成功すると新しい値になる（I-ai-2）", async () => {
    const target = await submit("テストテスト 35");
    expect((await postTraining(owner, target.resultId)).status).toBe(200);
    const oldId = (await resultDoc(target.resultId)).latestTrainingAiAnalysisId as string;
    await adminFirestore()
      .collection(COLLECTIONS.aiAnalyses)
      .doc(oldId)
      .update({ output: { verdict: "テスト用の読めない出力" } });

    const lines = captureConsole();
    const unreadable = {
      status: "failed",
      error: "internal_error",
      enabled: true,
      context: null,
      latest: null,
    };
    expect((await detailOf(owner, target.resultId)).ai.training).toMatchObject(unreadable);
    const got = await get(owner, target.resultId, "training");
    expect(got.status).toBe(200);
    expect(await got.json()).toMatchObject({ kind: "training", ...unreadable });
    // 保存はしない（results は completed と前の分析・前の 8 項目のまま）
    expect(await resultDoc(target.resultId)).toMatchObject({
      trainingAiStatus: "completed",
      latestTrainingAiAnalysisId: oldId,
      trainingContext: CONTEXT,
    });
    const logs = jsonLines(lines, "ai.output_unreadable");
    expect(logs).toHaveLength(2);
    for (const log of logs) {
      const { level, time, message, ...fields } = log;
      expect([level, message, typeof time]).toEqual(["warn", "ai.output_unreadable", "string"]);
      expect(fields).toEqual({
        resultId: target.resultId,
        kind: "training",
        aiAnalysisId: oldId,
        promptVersion: "training-v1",
      });
    }
    const joined = lines.join("\n");
    for (const key of TRAINING_CONTEXT_KEYS) {
      expect(joined, key).not.toContain(CONTEXT[key]);
      expect(joined, key).not.toContain(trainingContextLabel(key, CONTEXT[key]));
    }
    vi.restoreAllMocks();

    // 作り直しの生成中と失敗: 前の分析と前の 8 項目が対で残る
    const held = heldProvider({ failWith: "provider_error" });
    setAiProviderForTest(held.provider);
    const failing = postTraining(owner, target.resultId, OTHER_CONTEXT);
    await vi.waitFor(async () => {
      expect((await resultDoc(target.resultId)).trainingAiStatus).toBe("generating");
    });
    expect(await resultDoc(target.resultId)).toMatchObject({
      latestTrainingAiAnalysisId: oldId,
      trainingContext: CONTEXT,
    });
    held.release();
    expect((await failing).status).toBe(502);
    expect(await resultDoc(target.resultId)).toMatchObject({
      trainingAiStatus: "failed",
      trainingAiError: "provider_error",
      latestTrainingAiAnalysisId: oldId,
      trainingContext: CONTEXT,
    });

    // 作り直しの成功: 新しい分析と新しい 8 項目（results.trainingContext は最新の分析の 8 項目と同じ）
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const regenerated = await postTraining(owner, target.resultId, OTHER_CONTEXT);
    expect(regenerated.status).toBe(200);
    const body = (await regenerated.json()) as AiKindResponse;
    expect(body).toMatchObject({ status: "completed", context: OTHER_CONTEXT });
    expect(counter.calls()).toBe(1);
    const after = await resultDoc(target.resultId);
    const newId = after.latestTrainingAiAnalysisId as string;
    expect(newId).not.toBe(oldId);
    expect(after).toMatchObject({ trainingAiStatus: "completed", trainingContext: OTHER_CONTEXT });
    expect((await getDocForTest<Doc>(COLLECTIONS.aiAnalyses, newId))!.trainingContext).toEqual(
      after.trainingContext,
    );
    // 採用向けの項目は触らない
    expect(pick(after, RECRUITMENT_FIELDS)).toEqual({
      aiGenerationStatus: "not_generated",
      aiGenerationStartedAt: null,
      aiGenerationError: null,
      latestAiAnalysisId: null,
    });
  });

  it("スキーマに合わない出力（例外的な直接書き込み）は、結果詳細と GET で failed・internal_error・latest null になり、ログ ai.output_unreadable を出す。その後の POST で作り直す", async () => {
    const target = await submit("テストテスト 16");
    expect((await post(owner, target.resultId)).status).toBe(200);
    const oldId = (await resultDoc(target.resultId)).latestAiAnalysisId as string;
    await adminFirestore()
      .collection(COLLECTIONS.aiAnalyses)
      .doc(oldId)
      .update({ output: { summary: "テスト用の読めない出力" } });

    const lines = captureConsole();
    const unreadable = {
      status: "failed",
      error: "internal_error",
      enabled: true,
      latest: null,
    };
    expect((await detailOf(owner, target.resultId)).ai.recruitment).toMatchObject(unreadable);
    const got = await get(owner, target.resultId);
    expect(got.status).toBe(200);
    expect(await got.json()).toMatchObject({
      resultId: target.resultId,
      kind: "recruitment",
      ...unreadable,
    });
    // 保存はしない（results は completed と前の分析のまま）
    expect(await resultDoc(target.resultId)).toMatchObject({
      aiGenerationStatus: "completed",
      latestAiAnalysisId: oldId,
    });
    const logs = jsonLines(lines, "ai.output_unreadable");
    expect(logs).toHaveLength(2);
    for (const log of logs) {
      const { level, time, message, ...fields } = log;
      expect(level).toBe("warn");
      expect(message).toBe("ai.output_unreadable");
      expect(typeof time).toBe("string");
      expect(fields).toEqual({
        resultId: target.resultId,
        kind: "recruitment",
        aiAnalysisId: oldId,
        promptVersion: "recruitment-v1",
      });
    }
    vi.restoreAllMocks();

    // 作り直し: provider を呼び、新しい分析で completed
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const regenerated = await post(owner, target.resultId);
    expect(regenerated.status).toBe(200);
    const body = (await regenerated.json()) as AiKindResponse;
    expect(body.status).toBe("completed");
    expect(counter.calls()).toBe(1);
    const newId = (await resultDoc(target.resultId)).latestAiAnalysisId as string;
    expect(newId).not.toBe(oldId);
    expect(body.kind === "recruitment" ? body.latest?.aiAnalysisId : null).toBe(newId);
  });

  it("最新の分析の文書が無い・種類の違う文書を指す（例外的な直接書き込み: 文書を消す・種類を書き換える）ときも failed・internal_error（読めた文書が無いのでログの promptVersion は null）", async () => {
    const missing = await submit("テストテスト 17");
    expect((await post(owner, missing.resultId)).status).toBe(200);
    const missingId = (await resultDoc(missing.resultId)).latestAiAnalysisId as string;
    await adminFirestore().collection(COLLECTIONS.aiAnalyses).doc(missingId).delete();

    const wrongKind = await submit("テストテスト 18");
    expect((await post(owner, wrongKind.resultId)).status).toBe(200);
    const wrongKindId = (await resultDoc(wrongKind.resultId)).latestAiAnalysisId as string;
    await adminFirestore()
      .collection(COLLECTIONS.aiAnalyses)
      .doc(wrongKindId)
      .update({ analysisKind: "training" });

    const lines = captureConsole();
    for (const target of [missing, wrongKind]) {
      expect(await (await get(owner, target.resultId)).json()).toMatchObject({
        status: "failed",
        error: "internal_error",
        latest: null,
      });
    }
    const logs = jsonLines(lines, "ai.output_unreadable");
    expect(logs.map((l) => [l.aiAnalysisId, l.promptVersion])).toEqual([
      [missingId, null],
      [wrongKindId, null],
    ]);
  });

  it("生成済みなのに最新の分析の ID が無い（例外的な直接書き込み: ID を null にする）ときも、結果詳細と GET は failed・internal_error（ログの aiAnalysisId と promptVersion は null）。その後の POST で作り直す", async () => {
    const target = await submit("テストテスト 20");
    expect((await post(owner, target.resultId)).status).toBe(200);
    await adminFirestore()
      .collection(COLLECTIONS.results)
      .doc(target.resultId)
      .update({ latestAiAnalysisId: null });

    const lines = captureConsole();
    const unreadable = { status: "failed", error: "internal_error", enabled: true, latest: null };
    expect((await detailOf(owner, target.resultId)).ai.recruitment).toMatchObject(unreadable);
    expect(await (await get(owner, target.resultId)).json()).toMatchObject({
      resultId: target.resultId,
      kind: "recruitment",
      ...unreadable,
    });
    const logs = jsonLines(lines, "ai.output_unreadable");
    expect(logs.map((l) => [l.resultId, l.kind, l.aiAnalysisId, l.promptVersion])).toEqual([
      [target.resultId, "recruitment", null, null],
      [target.resultId, "recruitment", null, null],
    ]);
    vi.restoreAllMocks();

    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const regenerated = await post(owner, target.resultId);
    expect(regenerated.status).toBe(200);
    const body = (await regenerated.json()) as AiKindResponse;
    expect(body.status).toBe("completed");
    expect(counter.calls()).toBe(1);
    const newId = (await resultDoc(target.resultId)).latestAiAnalysisId as string;
    expect(typeof newId).toBe("string");
    expect(body.kind === "recruitment" ? body.latest?.aiAnalysisId : null).toBe(newId);
  });

  it("最新の分析の文書に必須の項目が無い（例外的な直接書き込み: output を消す）ときも 500 にせず、結果詳細と GET は failed・internal_error（ログの promptVersion は null）。その後の POST で作り直す", async () => {
    const target = await submit("テストテスト 21");
    expect((await post(owner, target.resultId)).status).toBe(200);
    const oldId = (await resultDoc(target.resultId)).latestAiAnalysisId as string;
    await adminFirestore()
      .collection(COLLECTIONS.aiAnalyses)
      .doc(oldId)
      .update({ output: FieldValue.delete() });

    const lines = captureConsole();
    const unreadable = { status: "failed", error: "internal_error", enabled: true, latest: null };
    expect((await detailOf(owner, target.resultId)).ai.recruitment).toMatchObject(unreadable);
    const got = await get(owner, target.resultId);
    expect(got.status).toBe(200);
    expect(await got.json()).toMatchObject(unreadable);
    const logs = jsonLines(lines, "ai.output_unreadable");
    expect(logs.map((l) => [l.aiAnalysisId, l.promptVersion])).toEqual([
      [oldId, null],
      [oldId, null],
    ]);
    vi.restoreAllMocks();

    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const regenerated = await post(owner, target.resultId);
    expect(regenerated.status).toBe(200);
    expect(((await regenerated.json()) as AiKindResponse).status).toBe("completed");
    expect(counter.calls()).toBe(1);
    expect((await resultDoc(target.resultId)).latestAiAnalysisId).not.toBe(oldId);
  });

  it("生成の開始のトランザクション（11-6 §3.5 の 8。リポジトリの関数を直接呼ぶ）: 生成済みで読めるなら何も書かずに alreadyCompleted。読めない生成済み（例外的な直接書き込み: 出力を壊す・種類を書き換える・必須の項目を消す・ID を文書 ID の形でない値や null にする）は generating にして、最新の分析の ID は前の値のまま", async () => {
    const viewer = { uid: owner.uid, organizationId: org.organizationId, role: "owner" } as const;
    const start = (resultId: string) =>
      markAiGenerationStarted({
        resultId,
        viewer,
        kind: "recruitment",
        staleAfterMs: AI_STALE_AFTER_MS,
      });

    // 読める生成済み: 何も書かない（状態・開始日時・updatedAt も変わらない）
    const readable = await submit("テストテスト 22");
    expect((await post(owner, readable.resultId)).status).toBe(200);
    const before = await resultDoc(readable.resultId);
    expect(await start(readable.resultId)).toEqual({
      alreadyCompleted: true,
      latestAiAnalysisId: before.latestAiAnalysisId,
    });
    expect(await resultDoc(readable.resultId)).toEqual(before);

    // 読めない生成済み: 開始する（最新の分析の ID は前の値のまま。I-ai-1・11-6 §3.5 の 1.1 版の注記）
    const breakers: ReadonlyArray<
      readonly [string, (resultId: string, analysisId: string) => Promise<unknown>]
    > = [
      [
        "出力がスキーマに合わない",
        (_, id) =>
          adminFirestore()
            .collection(COLLECTIONS.aiAnalyses)
            .doc(id)
            .update({ output: { summary: "テスト用の読めない出力" } }),
      ],
      [
        "種類が違う",
        (_, id) =>
          adminFirestore()
            .collection(COLLECTIONS.aiAnalyses)
            .doc(id)
            .update({ analysisKind: "training" }),
      ],
      [
        "必須の項目が無い",
        (_, id) =>
          adminFirestore()
            .collection(COLLECTIONS.aiAnalyses)
            .doc(id)
            .update({ output: FieldValue.delete() }),
      ],
      [
        "文書が無い",
        (_, id) => adminFirestore().collection(COLLECTIONS.aiAnalyses).doc(id).delete(),
      ],
      [
        "ID が文書 ID の形でない",
        (resultId) =>
          adminFirestore()
            .collection(COLLECTIONS.results)
            .doc(resultId)
            .update({ latestAiAnalysisId: "not-a-doc-id/x" }),
      ],
      [
        "ID が null",
        (resultId) =>
          adminFirestore()
            .collection(COLLECTIONS.results)
            .doc(resultId)
            .update({ latestAiAnalysisId: null }),
      ],
    ];
    let n = 23;
    for (const [label, breakIt] of breakers) {
      const target = await submit(`テストテスト ${n}`);
      n += 1;
      expect((await post(owner, target.resultId)).status, label).toBe(200);
      await breakIt(
        target.resultId,
        (await resultDoc(target.resultId)).latestAiAnalysisId as string,
      );
      const latestId = (await resultDoc(target.resultId)).latestAiAnalysisId;
      expect(await start(target.resultId), label).toEqual({
        alreadyCompleted: false,
        latestAiAnalysisId: latestId,
      });
      expect(await resultDoc(target.resultId), label).toMatchObject({
        aiGenerationStatus: "generating",
        aiGenerationError: null,
        latestAiAnalysisId: latestId,
      });
    }
  });

  it("M7 より前の形（新しい 3 項目の無い）aiAnalyses も読める（例外的な直接書き込み: 3 項目を消す）", async () => {
    const target = await submit("テストテスト 19");
    expect((await post(owner, target.resultId)).status).toBe(200);
    const id = (await resultDoc(target.resultId)).latestAiAnalysisId as string;
    await adminFirestore().collection(COLLECTIONS.aiAnalyses).doc(id).update({
      trainingContext: FieldValue.delete(),
      previousResultId: FieldValue.delete(),
      usedTrainingAction: FieldValue.delete(),
    });
    const body = (await (await get(owner, target.resultId)).json()) as AiKindResponse;
    expect(body.status).toBe("completed");
    expect(body.kind === "recruitment" ? body.latest?.aiAnalysisId : null).toBe(id);
    expect((await detailOf(owner, target.resultId)).ai.recruitment?.status).toBe("completed");
  });
});

describe("M7-ai-36（I-43・I-48） 生成の失敗（stub の不正 JSON）と作り直し、ログと監査", () => {
  it("502 invalid_json で failed になり aiAnalyses を作らない。作り直すと completed。ログに kind・maxTokens があり、氏名・出力・プロンプト・API キーが出ない", async () => {
    const target = await submit("__INVALID_JSON__");
    const lines = captureConsole();

    const res = await post(owner, target.resultId);
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: { code: string; details: { reason: string } } };
    expect(body.error.code).toBe("AI_GENERATION_FAILED");
    expect(body.error.details.reason).toBe("invalid_json");

    expect(await resultDoc(target.resultId)).toMatchObject({
      aiGenerationStatus: "failed",
      aiGenerationError: "invalid_json",
      latestAiAnalysisId: null,
      ...INITIAL_OTHER_KINDS,
    });
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", target.resultId]])).toBe(0);
    const failedLogs = await aiAuditLogs(target.resultId);
    expect(failedLogs).toHaveLength(1);
    expect(failedLogs[0]!.details).toEqual({
      status: "failed",
      kind: "recruitment",
      reason: "invalid_json",
    });

    // GET も failed を返す
    const got = (await (await get(owner, target.resultId)).json()) as AiKindResponse;
    expect(got).toMatchObject({ status: "failed", error: "invalid_json" });

    // 作り直し: 受検者名は変えられないため、氏名を差し替える provider で成功させる（08 I-43）
    const base = createStubProvider({ delayMs: 0 });
    const renamed: AiProvider = {
      name: "stub",
      generate: (kind, input, options) =>
        base.generate(
          kind,
          { ...(input as AiAnalysisInput), respondentName: "テストテスト 再試行" } as typeof input,
          options,
        ),
    };
    setAiProviderForTest(renamed);
    const retry = await post(owner, target.resultId);
    expect(retry.status).toBe(200);
    const retryBody = (await retry.json()) as AiKindResponse;
    expect(retryBody).toMatchObject({ status: "completed", error: null });
    const summary = retryBody.kind === "recruitment" ? retryBody.latest?.output.summary : null;
    expect(summary).toContain("テストテスト 再試行");

    // ログに受検者名・出力の文・プロンプトの文・応答の文字・API キーが含まれない
    const joined = lines.join("\n");
    expect(joined).not.toContain("__INVALID_JSON__");
    expect(joined).not.toContain("テストテスト 再試行");
    expect(joined).not.toContain(summary ?? "summary");
    expect(joined).not.toContain("（スタブ）");
    expect(joined).not.toContain("```json");
    expect(joined).not.toContain(RECRUITMENT_V1_SYSTEM.split("\n")[0]!);
    expect(joined).not.toContain("【氏名】");
    expect(joined).not.toContain("sk-ant");

    // ai.generate は失敗・成功の 1 行ずつ。kind と maxTokens（採用向けは 16000）を持つ
    const aiLines = jsonLines(lines, "ai.generate");
    expect(aiLines).toHaveLength(2);
    const [failedLine, okLine] = aiLines;
    expect(failedLine).toMatchObject({
      level: "warn",
      resultId: target.resultId,
      organizationId: org.organizationId,
      kind: "recruitment",
      provider: "stub",
      model: "claude-opus-5",
      promptVersion: "recruitment-v1",
      maxTokens: 16000,
      status: "failed",
      reason: "invalid_json",
    });
    expect(okLine).toMatchObject({
      level: "info",
      resultId: target.resultId,
      kind: "recruitment",
      provider: "stub",
      model: "claude-opus-5",
      promptVersion: "recruitment-v1",
      maxTokens: 16000,
      status: "completed",
      stopReason: "end_turn",
    });
    expect(typeof okLine!.elapsedMs).toBe("number");

    const okLogs = (await aiAuditLogs(target.resultId)).filter(
      (l) => (l.details as { status: string }).status === "completed",
    );
    expect(okLogs).toHaveLength(1);
    expect(okLogs[0]!.details).toEqual({
      status: "completed",
      kind: "recruitment",
      aiAnalysisId: (await resultDoc(target.resultId)).latestAiAnalysisId,
      inputTokens: null,
      outputTokens: null,
    });
  });

  it("育成・定着: 不正な JSON（氏名 __INVALID_JSON__）は 502 invalid_json・failed で aiAnalyses を作らず、8 項目も書かない。作り直すと completed。ai.generate に kind training・maxTokens 16000。どのログ行にも氏名・プロンプト・入力文・出力の文・8 項目のコードと表示名が無い。監査ログの details.kind は training", async () => {
    const target = await submit("__INVALID_JSON__");
    const lines = captureConsole();

    const res = await postTraining(owner, target.resultId);
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: { code: string; details: { reason: string } } };
    expect(body.error.code).toBe("AI_GENERATION_FAILED");
    expect(body.error.details.reason).toBe("invalid_json");
    expect(await resultDoc(target.resultId)).toMatchObject({
      trainingAiStatus: "failed",
      trainingAiError: "invalid_json",
      latestTrainingAiAnalysisId: null,
      trainingContext: null,
      aiGenerationStatus: "not_generated",
      latestAiAnalysisId: null,
    });
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", target.resultId]])).toBe(0);
    const failedLogs = await aiAuditLogs(target.resultId);
    expect(failedLogs).toHaveLength(1);
    expect(failedLogs[0]!.details).toEqual({
      status: "failed",
      kind: "training",
      reason: "invalid_json",
    });

    // 作り直し: 受検者名は変えられないため、氏名を差し替える provider で成功させる（08 I-43）
    const base = createStubProvider({ delayMs: 0 });
    const renamed: AiProvider = {
      name: "stub",
      generate: (kind, input, options) =>
        base.generate(
          kind,
          { ...(input as TrainingAiInput), respondentName: "テストテスト 再試行" } as typeof input,
          options,
        ),
    };
    setAiProviderForTest(renamed);
    const retry = await postTraining(owner, target.resultId);
    expect(retry.status).toBe(200);
    const retryBody = (await retry.json()) as AiKindResponse;
    expect(retryBody).toMatchObject({ status: "completed", error: null, context: CONTEXT });
    const output = retryBody.kind === "training" ? retryBody.latest?.output : null;
    expect(output).toBeTruthy();

    // ログに受検者名・プロンプトの文・入力文・出力の文・応答の文字・8 項目（コードと表示名）が含まれない
    const joined = lines.join("\n");
    expect(joined).not.toContain("__INVALID_JSON__");
    expect(joined).not.toContain("テストテスト 再試行");
    for (const line of TRAINING_V1_SYSTEM.split("\n").slice(0, 3)) {
      expect(joined).not.toContain(line);
    }
    expect(joined).not.toContain("【氏名】");
    expect(joined).not.toContain("【責任者・幹部の入力】");
    expect(joined).not.toContain(output?.urgent.why ?? "urgent.why");
    expect(joined).not.toContain("（スタブ）");
    expect(joined).not.toContain("```json");
    for (const key of TRAINING_CONTEXT_KEYS) {
      expect(joined, key).not.toContain(CONTEXT[key]);
      expect(joined, key).not.toContain(trainingContextLabel(key, CONTEXT[key]));
    }

    // ai.generate は失敗・成功の 1 行ずつ。kind と maxTokens（育成・定着は 16000）を持つ
    const aiLines = jsonLines(lines, "ai.generate");
    expect(aiLines).toHaveLength(2);
    const [failedLine, okLine] = aiLines;
    expect(failedLine).toMatchObject({
      level: "warn",
      resultId: target.resultId,
      kind: "training",
      provider: "stub",
      promptVersion: "training-v1",
      maxTokens: 16000,
      status: "failed",
      reason: "invalid_json",
    });
    expect(okLine).toMatchObject({
      level: "info",
      resultId: target.resultId,
      kind: "training",
      provider: "stub",
      promptVersion: "training-v1",
      maxTokens: 16000,
      status: "completed",
    });

    const okLogs = (await aiAuditLogs(target.resultId)).filter(
      (l) => (l.details as { status: string }).status === "completed",
    );
    expect(okLogs).toHaveLength(1);
    expect(okLogs[0]!.details).toEqual({
      status: "completed",
      kind: "training",
      aiAnalysisId: (await resultDoc(target.resultId)).latestTrainingAiAnalysisId,
      inputTokens: null,
      outputTokens: null,
    });
  });

  it("経年比較: provider の失敗（スタブの invalid_json）は 502 invalid_json・failed で aiAnalyses を作らず、監査ログの details は status・kind・reason だけ。作り直すと completed。ai.generate は失敗・成功の 1 行ずつで kind longitudinal・maxTokens 32000。どのログ行にも氏名・前回の結果の ID・プロンプト・入力文・出力の文が無く、監査ログの details にも前回の結果の ID と氏名が無い", async () => {
    const { previous, current } = await linkedPair("経年 記録太郎");
    const lines = captureConsole();
    setAiProviderForTest(createStubProvider({ delayMs: 0, failWith: "invalid_json" }));

    const res = await longitudinalApi.generate(owner, current.resultId, previous.resultId);
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: { code: string; details: { reason: string } } };
    expect(body.error.code).toBe("AI_GENERATION_FAILED");
    expect(body.error.details.reason).toBe("invalid_json");
    expect(await resultDoc(current.resultId)).toMatchObject({
      longitudinalAiStatus: "failed",
      longitudinalAiError: "invalid_json",
      latestLongitudinalAiAnalysisId: null,
      aiGenerationStatus: "not_generated",
      trainingAiStatus: "not_generated",
    });
    expect(await countDocs(COLLECTIONS.aiAnalyses, [["resultId", "==", current.resultId]])).toBe(0);
    // GET も failed（前回はそのまま、レポートは無い）
    expect(await (await get(owner, current.resultId, "longitudinal")).json()).toMatchObject({
      status: "failed",
      error: "invalid_json",
      previous: { resultId: previous.resultId },
      latest: null,
    });

    // 作り直し
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const retry = await longitudinalApi.generate(owner, current.resultId, previous.resultId);
    expect(retry.status).toBe(200);
    const retryBody = (await retry.json()) as LongitudinalResponse;
    expect(retryBody).toMatchObject({ status: "completed", error: null });
    expect(counter.calls()).toBe(1);
    const userText = (counter.received[0]!.input as LongitudinalAiInput).userText;
    const output = retryBody.latest?.output;
    expect(output).toBeTruthy();

    // ログに氏名・前回の結果の ID・プロンプトの文・入力文・出力の文・応答の文字が含まれない
    const joined = lines.join("\n");
    for (const value of ["経年 記録太郎", "記録太郎", previous.resultId]) {
      expect(joined, value).not.toContain(value);
    }
    for (const line of LONGITUDINAL_V1_SYSTEM.split("\n").slice(0, 3)) {
      expect(joined).not.toContain(line);
    }
    for (const line of ["【職種】", "【計算済み】", "【前回→今回のスコア】", userText]) {
      expect(joined).not.toContain(line);
    }
    expect(joined).not.toContain(output?.headline ?? "headline");
    expect(joined).not.toContain("（スタブ）");
    expect(joined).not.toContain("{氏名}");

    // ai.generate は失敗・成功の 1 行ずつ。kind と maxTokens（経年比較は 32000）を持つ
    const aiLines = jsonLines(lines, "ai.generate");
    expect(aiLines).toHaveLength(2);
    const [failedLine, okLine] = aiLines;
    expect(failedLine).toMatchObject({
      level: "warn",
      resultId: current.resultId,
      organizationId: org.organizationId,
      kind: "longitudinal",
      provider: "stub",
      model: "claude-opus-5",
      promptVersion: "longitudinal-v1",
      maxTokens: 32000,
      status: "failed",
      reason: "invalid_json",
    });
    expect(okLine).toMatchObject({
      level: "info",
      resultId: current.resultId,
      kind: "longitudinal",
      provider: "stub",
      promptVersion: "longitudinal-v1",
      maxTokens: 32000,
      status: "completed",
      stopReason: "end_turn",
    });

    // 監査ログ（書いた順）: 失敗は status・kind・reason、成功は 5 つの項目だけ（前回の結果の ID と氏名を入れない。11-6 §2.16）
    const logs = (await aiAuditLogs(current.resultId)).sort(
      (a, b) => (a.createdAt as Timestamp).toMillis() - (b.createdAt as Timestamp).toMillis(),
    );
    expect(logs.map((l) => l.details)).toEqual([
      { status: "failed", kind: "longitudinal", reason: "invalid_json" },
      {
        status: "completed",
        kind: "longitudinal",
        aiAnalysisId: (await resultDoc(current.resultId)).latestLongitudinalAiAnalysisId,
        inputTokens: null,
        outputTokens: null,
      },
    ]);
    const details = JSON.stringify(logs.map((l) => l.details));
    expect(details).not.toContain(previous.resultId);
    expect(details).not.toContain("記録太郎");
    expect(await aiAuditLogs(previous.resultId)).toHaveLength(0);
  });
});
