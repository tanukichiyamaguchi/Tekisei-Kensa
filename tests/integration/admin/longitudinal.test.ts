// M7-keinen-20〜26・30（11-7 §5.2）: 経年比較の組み合わせの API（GET …/longitudinal/candidates・POST …/longitudinal/link。11-7 §3.5.2・
// §3.5.3）。組み合わせのサーバの確かめ（11-7 §3.4 の I-M7-1・I-M7-2、11-6 §3.3 の I-ai-3）、表示制限（状態 1・7。§2.3）、前回の削除
// （K-39 Q-35。§2.2.3）、候補の条件と並び（§2.10.2）、監査ログとログ（§3.7）。M7-keinen-27・28 は result-detail.test.ts（I-35）、
// M7-keinen-29 は visibility.test.ts（I-20〜I-22）、M7-keinen-31 は indexes.test.ts（I-50）。
// つながりは受検者 API の再受験リンク（previousResultId）とこの API で作る。生成中は本番と同じリポジトリの関数
// （markAiGenerationStarted。開始の時刻を変えるときは Date.now のモック）で、作成済みのレポート（読めるレポート）は経年比較の
// 生成の API（スタブ。結合テストの環境変数 AI_LONGITUDINAL_PROMPT_VERSION=longitudinal-v1 で有効）で作る。直接の書き込みは 11-7 §5 の
// 例外（同じ日時・滞留・生成済みの状態だけ）と、受検者の文書が無い候補（M7-keinen-30）だけで、テスト名に例外と書く（08 D08-18）。
// トランザクションの中の受験日の前後の判定（I-M7-1 の守る所）と表示制限の確かめ直し（K-29）は、サービスが先に確かめて API からは
// 届かないので、組み合わせのリポジトリ関数を直接呼んで確かめる（直接の書き込みではない）
import { Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { DELETE as deleteRespondentRoute } from "@/app/api/v1/admin/respondents/[respondentId]/route";
import { setAiProviderForTest } from "@/lib/ai/provider";
import { createStubProvider } from "@/lib/ai/providers/stub";
import type { AiGenerationStatus, AiProvider } from "@/lib/ai/types";
import type { Viewer } from "@/lib/auth/claims";
import { COLLECTIONS } from "@/lib/db/collections";
import { markAiGenerationStarted } from "@/lib/db/repositories/ai-analyses-repository";
import { linkPreviousResult } from "@/lib/db/repositories/longitudinal-repository";
import { adminFirestore } from "@/lib/firebase/admin";
import { AI_STALE_AFTER_MS } from "@/lib/services/ai-analysis";
import type { AiKindResponse } from "@/lib/services/dto/ai";
import type { LongitudinalCandidatesDto } from "@/lib/services/dto/longitudinal";
import type { ResultDetailDto } from "@/lib/services/dto/result";
import { logger } from "@/lib/utils/logger";

import {
  createAdmin,
  createOrganizationWithOwner,
  cyclicAnswers,
  meta,
  submitAnswerSet,
  type TestAdmin,
  type TestOrganization,
} from "../helpers/fixtures";
import { countDocs, getDocForTest, listDocs, writeDocForTest } from "../helpers/firestore";
import {
  examRefOf,
  longitudinalApi as api,
  longitudinalExamOf,
  reexamLinkOf,
  stableLinks,
} from "../helpers/longitudinal";
import {
  registerViaApi,
  respondentApi,
  saveAllStepsViaApi,
  type SubmitOptions,
} from "../helpers/respondent-api";
import { callRoute, errorCode } from "../helpers/routes";

type Doc = Record<string, unknown>;
type Submitted = Awaited<ReturnType<typeof submitAnswerSet>>;
type LongitudinalResponse = Extract<AiKindResponse, { readonly kind: "longitudinal" }>;

/** 409 LONGITUDINAL_LINK_CONFLICT の message（11-7 §3.6） */
const CONFLICT_MESSAGE = "この受験は、すでに別の受験と組み合わされています。選び直してください。";

async function resultDoc(resultId: string): Promise<Doc> {
  return (await getDocForTest<Doc>(COLLECTIONS.results, resultId))!;
}

const docsOf = (list: readonly Submitted[]) => Promise.all(list.map((r) => resultDoc(r.resultId)));

const millis = (value: unknown) => (value as Timestamp).toMillis();

function omit(doc: Doc, keys: readonly string[]): Doc {
  return Object.fromEntries(Object.entries(doc).filter(([key]) => !keys.includes(key)));
}

/** 監査ログを書いた順（createdAt の順。Timestamp の valueOf は並べられる文字） */
const byCreatedAt = (a: Doc, b: Doc) => {
  const [x, y] = [(a.createdAt as Timestamp).valueOf(), (b.createdAt as Timestamp).valueOf()];
  if (x === y) return 0;
  return x < y ? -1 : 1;
};

async function auditLogs(action: string, targetId: string): Promise<Doc[]> {
  return (await listDocs(COLLECTIONS.auditLogs))
    .map((d) => d.data)
    .filter((d) => d.action === action && d.targetId === targetId)
    .sort(byCreatedAt);
}
/** 組み合わせの監査ログ（対象は新しい側 N。11-7 §3.7） */
const linkLogs = (targetId: string) => auditLogs("result.longitudinal_link", targetId);
/** 候補の監査ログ（対象は今回。11-7 §3.7） */
const candidateLogs = (targetId: string) => auditLogs("result.longitudinal_candidates", targetId);

async function okJson<T>(res: Response): Promise<T> {
  expect(res.status).toBe(200);
  return (await res.json()) as T;
}

/** 409 LONGITUDINAL_LINK_CONFLICT（details は英字の reason だけ。11-7 §3.6） */
async function expectConflict(res: Response, reason: string): Promise<void> {
  expect(res.status, reason).toBe(409);
  expect(await res.json()).toEqual({
    error: { code: "LONGITUDINAL_LINK_CONFLICT", message: CONFLICT_MESSAGE, details: { reason } },
  });
}

async function expectResultNotFound(res: Response): Promise<void> {
  expect(res.status).toBe(404);
  expect(await errorCode(res)).toBe("RESULT_NOT_FOUND");
}

/** 受験の論理削除（11-2 §3.7。DELETE /api/v1/admin/respondents/{respondentId}） */
async function deleteRespondent(admin: TestAdmin, respondentId: string): Promise<void> {
  const res = await callRoute(deleteRespondentRoute, {
    method: "DELETE",
    url: `/api/v1/admin/respondents/${respondentId}`,
    params: { respondentId },
    cookieHeader: admin.cookieHeader,
  });
  expect(res.status).toBe(204);
}

/** 同じ組織の、resultId を前回とする論理削除されていない結果の数（I-M7-2） */
function pointingTo(organizationId: string, resultId: string): Promise<number> {
  return countDocs(COLLECTIONS.results, [
    ["organizationId", "==", organizationId],
    ["previousResultId", "==", resultId],
    ["deletedAt", "==", null],
  ]);
}

/**
 * 例外的な直接書き込み（11-7 §5 の滞留・生成済み）: results の経年比較の状態を決めた値にする（分析の文書は作らない）。API では
 * 滞留した生成中（開始から 10 分以上）を作れない。読めるレポートのある生成済みは、生成の API（スタブ）で作る（generateReport）
 */
async function writeLongitudinalStateForTest(
  resultId: string,
  state: {
    readonly status: AiGenerationStatus;
    readonly startedAt?: Date | null;
    readonly latestId?: string | null;
  },
): Promise<void> {
  await writeDocForTest(COLLECTIONS.results, resultId, {
    longitudinalAiStatus: state.status,
    longitudinalAiStartedAt: state.startedAt ? Timestamp.fromDate(state.startedAt) : null,
    longitudinalAiError: null,
    latestLongitudinalAiAnalysisId: state.latestId ?? null,
  });
}

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000);

/** provider を呼んだ回数を数える（中身は遅延なしの stub） */
function countingProvider(): { readonly provider: AiProvider; calls: () => number } {
  const base = createStubProvider({ delayMs: 0 });
  let count = 0;
  return {
    provider: {
      name: "stub",
      generate: (kind, input, options) => {
        count += 1;
        return base.generate(kind, input, options);
      },
    },
    calls: () => count,
  };
}

/** 経年比較のレポートを作る（生成の API。スタブ）。応答は作成済み（completed）で、読めるレポート（latest）がある */
async function generateReport(
  who: TestAdmin,
  resultId: string,
  previousResultId: string,
): Promise<LongitudinalResponse> {
  const body = await okJson<LongitudinalResponse>(
    await api.generate(who, resultId, previousResultId),
  );
  expect(body).toMatchObject({ status: "completed", latest: { previousResultId } });
  return body;
}

let org: TestOrganization;
let owner: TestAdmin;
let admin: TestAdmin;
let ownerViewer: Viewer;

beforeAll(async () => {
  ({ org, owner } = await createOrganizationWithOwner("経年比較テストサロン"));
  admin = await createAdmin(org, "admin");
  ownerViewer = { uid: owner.uid, organizationId: org.organizationId, role: "owner" };
});

afterEach(() => {
  setAiProviderForTest(null);
  vi.restoreAllMocks();
});

/** 受検者 API で受験を送信する（previousResultId を付けると再受験リンクの受験になり、既存スタッフ扱い。11-1 §2.2.8） */
const submit = (
  name: string,
  options: Omit<SubmitOptions, "name"> = {},
  target: TestOrganization = org,
) => submitAnswerSet(target, cyclicAnswers(), { name, ...options });

describe("M7-keinen-20 手動の組み合わせ（古い候補。I-M7-1）", () => {
  it("B の結果で古い A を選ぶと 200 で B の前回が A になり、A と B は updatedAt だけが変わる（B は前回も）。応答は B の経年比較の応答（previous が A、受験回が [A, B]）。監査ログ result.longitudinal_link は 1 件（対象 B・older・replaced と resetState は偽。details に ID・氏名が無い）。同じ要求の 2 回目は 200 で何も書かない", async () => {
    const a = await submit("見本 花子");
    const b = await submit("見本 花子");
    const aBefore = await resultDoc(a.resultId);
    const bBefore = await resultDoc(b.resultId);
    expect(millis(aBefore.submittedAt)).toBeLessThan(millis(bBefore.submittedAt));

    const body = await okJson<LongitudinalResponse>(
      await api.linkTo(owner, b.resultId, a.resultId),
    );
    const expected = {
      resultId: b.resultId,
      kind: "longitudinal",
      status: "not_generated",
      startedAt: null,
      error: null,
      enabled: true,
      access: "visible",
      current: await longitudinalExamOf(b.resultId),
      previous: await longitudinalExamOf(a.resultId),
      next: null,
      links: {
        exams: [await examRefOf(a.resultId), await examRefOf(b.resultId)],
        nextResultId: null,
        reexamLink: reexamLinkOf(org.organizationId, b.resultId),
      },
      latest: null,
    };
    expect({ ...body, links: stableLinks(body.links) }).toEqual(expected);

    const aAfter = await resultDoc(a.resultId);
    const bAfter = await resultDoc(b.resultId);
    expect(bAfter.previousResultId).toBe(a.resultId);
    expect(millis(aAfter.updatedAt)).toBeGreaterThan(millis(aBefore.updatedAt));
    expect(millis(bAfter.updatedAt)).toBeGreaterThan(millis(bBefore.updatedAt));
    expect(omit(aAfter, ["updatedAt"])).toEqual(omit(aBefore, ["updatedAt"]));
    expect(omit(bAfter, ["updatedAt", "previousResultId"])).toEqual(
      omit(bBefore, ["updatedAt", "previousResultId"]),
    );

    const logs = await linkLogs(b.resultId);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      organizationId: org.organizationId,
      actorKind: "admin",
      actorUid: owner.uid,
      actorRole: "owner",
      targetCollection: COLLECTIONS.results,
    });
    expect(logs[0]!.details).toEqual({ direction: "older", replaced: false, resetState: false });
    expect(await linkLogs(a.resultId)).toHaveLength(0);

    // 2 回目: N の前回がすでに O なので、何も書かない（11-7 §3.5.3 の 4 の 3）
    const again = await okJson<LongitudinalResponse>(
      await api.linkTo(owner, b.resultId, a.resultId),
    );
    expect({ ...again, links: stableLinks(again.links) }).toEqual(expected);
    expect(await resultDoc(a.resultId)).toEqual(aAfter);
    expect(await resultDoc(b.resultId)).toEqual(bAfter);
    expect(await linkLogs(b.resultId)).toHaveLength(1);
  });
});

describe("M7-keinen-21 手動の組み合わせ（新しい候補・範囲。I-M7-1）", () => {
  it("A の結果で新しい B を選ぶと 200 で B の前回が A になる。A の応答は next が見え（送信日時あり）、links.nextResultId が B、受験回が [A, B]、再受験リンクは null。監査ログは対象 B・newer", async () => {
    const a = await submit("見本 花子");
    const b = await submit("見本 花子");
    const body = await okJson<LongitudinalResponse>(
      await api.linkTo(owner, a.resultId, b.resultId),
    );
    expect({ ...body, links: stableLinks(body.links) }).toEqual({
      resultId: a.resultId,
      kind: "longitudinal",
      status: "not_generated",
      startedAt: null,
      error: null,
      enabled: true,
      access: "visible",
      current: await longitudinalExamOf(a.resultId),
      previous: null,
      next: { visible: true, submittedAt: (await examRefOf(b.resultId)).submittedAt },
      links: {
        exams: [await examRefOf(a.resultId), await examRefOf(b.resultId)],
        nextResultId: b.resultId,
        reexamLink: null,
      },
      latest: null,
    });
    expect((await resultDoc(b.resultId)).previousResultId).toBe(a.resultId);
    expect((await resultDoc(a.resultId)).previousResultId).toBeNull();
    expect((await linkLogs(b.resultId)).map((l) => l.details)).toEqual([
      { direction: "newer", replaced: false, resetState: false },
    ]);
  });

  it("相手が他組織の受験・論理削除済み・存在しない ID なら 404 RESULT_NOT_FOUND。otherResultId がパスと同じ・形が違う・本文の形が違う（余分なキーを含む）と 422、JSON でない本文は 415、壊れた JSON は 400。どの失敗でも前回と経年比較の状態を書かず、監査ログも無い", async () => {
    const x = await submit("見本 花子");
    const y = await submit("見本 花子");
    const other = await createOrganizationWithOwner("経年比較の他組織サロン");
    const z = await submitAnswerSet(other.org, cyclicAnswers(), { name: "見本 花子" });
    const deleted = await submit("見本 花子");
    await deleteRespondent(owner, deleted.respondentId);
    const targets = [x, y, z, deleted];
    const before = await docsOf(targets);

    for (const otherResultId of [z.resultId, deleted.resultId, "NoSuchResult00000000"]) {
      await expectResultNotFound(await api.linkTo(owner, x.resultId, otherResultId));
    }
    const same = await api.linkTo(owner, x.resultId, x.resultId);
    expect(same.status).toBe(422);
    expect(await same.json()).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "入力内容に誤りがあります",
        details: { issues: [{ path: "otherResultId", message: "値が不正です" }] },
      },
    });
    for (const body of [
      { otherResultId: "a/b" },
      { otherResultId: 1 },
      {},
      { otherResultId: y.resultId, previousResultId: y.resultId },
      [y.resultId],
      y.resultId,
    ]) {
      const res = await api.link(owner, x.resultId, { body });
      expect(res.status, JSON.stringify(body)).toBe(422);
      expect(await errorCode(res)).toBe("VALIDATION_ERROR");
    }
    const notJson = await api.link(owner, x.resultId, {
      rawBody: `otherResultId=${y.resultId}`,
      contentType: "text/plain",
    });
    expect(notJson.status).toBe(415);
    expect(await errorCode(notJson)).toBe("UNSUPPORTED_MEDIA_TYPE");
    const broken = await api.link(owner, x.resultId, { rawBody: "{" });
    expect(broken.status).toBe(400);
    expect(await errorCode(broken)).toBe("INVALID_JSON");

    expect(await docsOf(targets)).toEqual(before);
    for (const r of targets) expect(await linkLogs(r.resultId)).toHaveLength(0);
  });

  it("受験日が同じ 2 つ（例外的な直接書き込み: 受験日を同じ日時にする。11-7 §5）は、どちらの結果から選んでも 409 same_time で、前回と経年比較の状態を書かない", async () => {
    const p = await submit("見本 花子");
    const q = await submit("見本 花子");
    await writeDocForTest(COLLECTIONS.results, q.resultId, {
      submittedAt: (await resultDoc(p.resultId)).submittedAt,
    });
    const before = await docsOf([p, q]);
    await expectConflict(await api.linkTo(owner, p.resultId, q.resultId), "same_time");
    await expectConflict(await api.linkTo(owner, q.resultId, p.resultId), "same_time");
    expect(await docsOf([p, q])).toEqual(before);
    expect(await linkLogs(p.resultId)).toHaveLength(0);
    expect(await linkLogs(q.resultId)).toHaveLength(0);
  });
});

describe("M7-keinen-21 トランザクションの中の受験日の前後（I-M7-1 の守る所。11-7 §3.4・§3.5.3 の 1.1 版）", () => {
  /** 組み合わせのトランザクションをオーナーとして直接呼ぶ（サービスは送信日時で前後を決めるので、API からはこの判定に届かない） */
  const linkInTransaction = (
    newerResultId: string,
    olderResultId: string,
    viewedResultId: string,
  ) =>
    linkPreviousResult({
      newerResultId,
      olderResultId,
      viewedResultId,
      viewer: ownerViewer,
      staleAfterMs: AI_STALE_AFTER_MS,
      meta,
    });

  it("新しい側と古い側を逆に渡すと（新しい側の受験日が古い側より前）、トランザクションの中で LONGITUDINAL_LINK_CONFLICT（same_time）にし、2 つの文書と監査ログを変えない", async () => {
    const older = await submit("見本 花子");
    const newer = await submit("見本 花子");
    const before = await docsOf([older, newer]);
    for (const viewed of [older, newer]) {
      await expect(
        linkInTransaction(older.resultId, newer.resultId, viewed.resultId),
      ).rejects.toMatchObject({
        name: "RepositoryError",
        code: "LONGITUDINAL_LINK_CONFLICT",
        details: { reason: "same_time" },
      });
    }
    expect(await docsOf([older, newer])).toEqual(before);
    expect(await linkLogs(older.resultId)).toHaveLength(0);
    expect(await linkLogs(newer.resultId)).toHaveLength(0);
  });

  it("受験日が同じ 2 つ（例外的な直接書き込み: 受験日を同じ日時にする。11-7 §5）も、トランザクションの中で same_time にして書かない。対照: 正しい向きなら書く", async () => {
    const p = await submit("見本 花子");
    const q = await submit("見本 花子");
    const r = await submit("見本 花子");
    await writeDocForTest(COLLECTIONS.results, q.resultId, {
      submittedAt: (await resultDoc(p.resultId)).submittedAt,
    });
    const before = await docsOf([p, q]);
    await expect(linkInTransaction(q.resultId, p.resultId, q.resultId)).rejects.toMatchObject({
      code: "LONGITUDINAL_LINK_CONFLICT",
      details: { reason: "same_time" },
    });
    expect(await docsOf([p, q])).toEqual(before);
    expect(await linkLogs(q.resultId)).toHaveLength(0);

    await expect(linkInTransaction(r.resultId, p.resultId, r.resultId)).resolves.toEqual({
      changed: true,
      resetState: false,
    });
    expect((await resultDoc(r.resultId)).previousResultId).toBe(p.resultId);
  });
});

describe("M7-keinen-22 1 つの前回に 1 つまで（I-M7-2）", () => {
  it("A を前回とする C（再受験リンク）があると、B から A を選んでも 409 already_linked で書かない。C を論理削除すると B から A を選べ、C の前回は書き換えない（K-04）", async () => {
    const a = await submit("見本 花子");
    const b = await submit("見本 花子");
    const c = await submit("見本 花子", { previousResultId: a.resultId });
    expect(await resultDoc(c.resultId)).toMatchObject({
      previousResultId: a.resultId,
      respondentKind: "executive",
    });
    const before = await docsOf([a, b, c]);
    await expectConflict(await api.linkTo(owner, b.resultId, a.resultId), "already_linked");
    expect(await docsOf([a, b, c])).toEqual(before);
    expect(await linkLogs(b.resultId)).toHaveLength(0);

    await deleteRespondent(owner, c.respondentId);
    expect((await api.linkTo(owner, b.resultId, a.resultId)).status).toBe(200);
    expect((await resultDoc(b.resultId)).previousResultId).toBe(a.resultId);
    expect((await resultDoc(c.resultId)).previousResultId).toBe(a.resultId);
    expect(await pointingTo(org.organizationId, a.resultId)).toBe(1);
  });

  it("A を前回とする受験が無いとき、B と D の 2 つから同時に A を選ぶと 1 つだけ 200、もう 1 つは 409 already_linked で、A を前回とする論理削除されていない結果は 1 つ", async () => {
    const a = await submit("見本 花子");
    const b = await submit("見本 花子");
    const d = await submit("見本 花子");
    const responses = await Promise.all([
      api.linkTo(owner, b.resultId, a.resultId),
      api.linkTo(owner, d.resultId, a.resultId),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    await expectConflict(
      responses.find((r) => r.status === 409)!,
      "already_linked",
    );
    const [winner, loser] = responses[0]!.status === 200 ? [b, d] : [d, b];
    expect((await resultDoc(winner.resultId)).previousResultId).toBe(a.resultId);
    expect((await resultDoc(loser.resultId)).previousResultId).toBeNull();
    expect(await pointingTo(org.organizationId, a.resultId)).toBe(1);
    expect(await linkLogs(winner.resultId)).toHaveLength(1);
    expect(await linkLogs(loser.resultId)).toHaveLength(0);
  });

  it("A を前回の候補にした再受験の送信（11-1 §2.7.3）と、B から A への組み合わせを同時に行っても、A を前回とする論理削除されていない結果は 1 つ（先に終えた方がつなぎ、後の方は送信なら前回なし・組み合わせなら 409 already_linked）", async () => {
    const a = await submit("見本 花子");
    const b = await submit("見本 花子");
    const reexam = await registerViaApi({
      organizationId: org.organizationId,
      name: "見本 花子",
      previousResultId: a.resultId,
    });
    expect((await respondentApi.start(reexam.sessionId, reexam.cookieHeader)).status).toBe(200);
    await saveAllStepsViaApi(reexam.sessionId, reexam.cookieHeader, cyclicAnswers());

    const [submitted, linked] = await Promise.all([
      respondentApi.submit(reexam.sessionId, reexam.cookieHeader),
      api.linkTo(owner, b.resultId, a.resultId),
    ]);
    expect(submitted.status).toBe(200);
    expect(await pointingTo(org.organizationId, a.resultId)).toBe(1);
    const session = await getDocForTest<{ resultId: string }>(
      COLLECTIONS.assessmentSessions,
      reexam.sessionId,
    );
    const reexamResult = await resultDoc(session!.resultId);
    if (linked.status === 200) {
      expect(reexamResult.previousResultId).toBeNull();
      expect((await resultDoc(b.resultId)).previousResultId).toBe(a.resultId);
    } else {
      await expectConflict(linked, "already_linked");
      expect(reexamResult.previousResultId).toBe(a.resultId);
      expect((await resultDoc(b.resultId)).previousResultId).toBeNull();
    }
  });
});

describe("M7-keinen-23 経年比較の状態と組み合わせ（11-6 §3.3 の I-ai-3、11-7 §3.2）", () => {
  it("新しい側 N が生成中（開始から 10 分未満。本番と同じリポジトリの関数で始める）なら 409 generating、生成済み（例外的な直接書き込み: 経年比較の状態を completed にする。11-7 §5）なら 409 completed。N と O のどちらの結果から選んでも同じで、どれも書かない", async () => {
    const o = await submit("見本 花子");
    const generating = await submit("見本 花子");
    const completed = await submit("見本 花子");
    await markAiGenerationStarted({
      resultId: generating.resultId,
      viewer: ownerViewer,
      kind: "longitudinal",
      staleAfterMs: AI_STALE_AFTER_MS,
    });
    await writeLongitudinalStateForTest(completed.resultId, {
      status: "completed",
      startedAt: minutesAgo(1),
      latestId: "KeepThisAnalysis0001",
    });
    const targets = [o, generating, completed];
    const before = await docsOf(targets);

    await expectConflict(await api.linkTo(owner, generating.resultId, o.resultId), "generating");
    await expectConflict(await api.linkTo(owner, o.resultId, generating.resultId), "generating");
    await expectConflict(await api.linkTo(owner, completed.resultId, o.resultId), "completed");
    await expectConflict(await api.linkTo(owner, o.resultId, completed.resultId), "completed");
    expect(await docsOf(targets)).toEqual(before);
    for (const r of targets) expect(await linkLogs(r.resultId)).toHaveLength(0);
  });

  it("滞留した生成中（例外的な直接書き込み: 開始から 11 分の generating。11-7 §5）の N は 200 で生成前（not_generated・開始日時と理由が null）に戻り、最新の分析の ID は変えない。監査ログの resetState が真で、生成の監査ログ result.ai_generate は書かない", async () => {
    const o = await submit("見本 花子");
    const n = await submit("見本 花子");
    await writeLongitudinalStateForTest(n.resultId, {
      status: "generating",
      startedAt: minutesAgo(11),
      latestId: "KeepThisAnalysis0002",
    });
    const body = await okJson<LongitudinalResponse>(
      await api.linkTo(owner, n.resultId, o.resultId),
    );
    expect(body).toMatchObject({
      resultId: n.resultId,
      status: "not_generated",
      startedAt: null,
      error: null,
      previous: await longitudinalExamOf(o.resultId),
      latest: null,
    });
    expect(await resultDoc(n.resultId)).toMatchObject({
      previousResultId: o.resultId,
      longitudinalAiStatus: "not_generated",
      longitudinalAiStartedAt: null,
      longitudinalAiError: null,
      latestLongitudinalAiAnalysisId: "KeepThisAnalysis0002",
    });
    expect((await linkLogs(n.resultId)).map((l) => l.details)).toEqual([
      { direction: "older", replaced: false, resetState: true },
    ]);
    expect(await auditLogs("result.ai_generate", n.resultId)).toHaveLength(0);
    expect(await auditLogs("result.ai_generate", o.resultId)).toHaveLength(0);
  });

  it("失敗（理由あり。滞留した生成中（例外的な直接書き込み）を GET …/ai-analysis/longitudinal が failed・timeout にしたもの）の N も、O の結果から選ぶと 200 で生成前に戻り、最新の分析の ID は変えない。そのあとの GET の status は not_generated", async () => {
    const o = await submit("見本 花子");
    const n = await submit("見本 花子");
    await writeLongitudinalStateForTest(n.resultId, {
      status: "generating",
      startedAt: minutesAgo(11),
      latestId: "KeepThisAnalysis0003",
    });
    expect(await okJson<LongitudinalResponse>(await api.state(owner, n.resultId))).toMatchObject({
      status: "failed",
      error: "timeout",
    });
    expect(await resultDoc(n.resultId)).toMatchObject({
      longitudinalAiStatus: "failed",
      longitudinalAiError: "timeout",
      latestLongitudinalAiAnalysisId: "KeepThisAnalysis0003",
    });

    const body = await okJson<LongitudinalResponse>(
      await api.linkTo(owner, o.resultId, n.resultId),
    );
    expect(body).toMatchObject({
      resultId: o.resultId,
      next: { visible: true, submittedAt: (await examRefOf(n.resultId)).submittedAt },
      links: { nextResultId: n.resultId, reexamLink: null },
    });
    expect(await resultDoc(n.resultId)).toMatchObject({
      previousResultId: o.resultId,
      longitudinalAiStatus: "not_generated",
      longitudinalAiStartedAt: null,
      longitudinalAiError: null,
      latestLongitudinalAiAnalysisId: "KeepThisAnalysis0003",
    });
    expect((await linkLogs(n.resultId)).map((l) => l.details)).toEqual([
      { direction: "newer", replaced: false, resetState: true },
    ]);
    expect(await okJson<LongitudinalResponse>(await api.state(owner, n.resultId))).toMatchObject({
      status: "not_generated",
      startedAt: null,
      error: null,
      previous: await longitudinalExamOf(o.resultId),
    });
  });

  it("レポートを作成済み（生成の API とスタブで作った、読めるレポート）の N（前回 P）は、N の結果から古い候補 O を選ぶと 409 completed（O の結果から N を選ぶと、N に有効な前回 P があるので 409 has_previous）で前回を書き換えない。作り直しもしない（同じ前回 P の生成の POST は provider を呼ばずに保存済みを返し、違う前回 O の POST は 409 LONGITUDINAL_PAIR_CHANGED）。O・P・N の文書と分析の文書は変わらず、組み合わせの監査ログも無い", async () => {
    const o = await submit("見本 花子");
    const p = await submit("見本 花子");
    const n = await submit("見本 花子", { previousResultId: p.resultId });
    const counter = countingProvider();
    setAiProviderForTest(counter.provider);
    const report = await generateReport(owner, n.resultId, p.resultId);
    expect(counter.calls()).toBe(1);
    const targets = [o, p, n];
    const before = await docsOf(targets);
    const analysisId = before[2]!.latestLongitudinalAiAnalysisId as string;
    const analysisBefore = await getDocForTest<Doc>(COLLECTIONS.aiAnalyses, analysisId);
    expect(analysisBefore).toMatchObject({ previousResultId: p.resultId });

    await expectConflict(await api.linkTo(owner, n.resultId, o.resultId), "completed");
    await expectConflict(await api.linkTo(owner, o.resultId, n.resultId), "has_previous");
    const again = await okJson<LongitudinalResponse>(
      await api.generate(owner, n.resultId, p.resultId),
    );
    expect({ ...again, links: stableLinks(again.links) }).toEqual({
      ...report,
      links: stableLinks(report.links),
    });
    const changed = await api.generate(owner, n.resultId, o.resultId);
    expect(changed.status).toBe(409);
    expect(await errorCode(changed)).toBe("LONGITUDINAL_PAIR_CHANGED");
    expect(counter.calls()).toBe(1);

    expect(await docsOf(targets)).toEqual(before);
    expect(await getDocForTest<Doc>(COLLECTIONS.aiAnalyses, analysisId)).toEqual(analysisBefore);
    for (const r of targets) expect(await linkLogs(r.resultId)).toHaveLength(0);
    expect(await okJson<LongitudinalResponse>(await api.state(owner, n.resultId))).toMatchObject({
      status: "completed",
      previous: await longitudinalExamOf(p.resultId),
      latest: { aiAnalysisId: analysisId, previousResultId: p.resultId },
    });
  });
});

describe("M7-keinen-24 ほかの拒む条件（has_previous・hidden）", () => {
  it("新しい候補 B に有効な前回 P があると 409 has_previous で書かない。P を論理削除すると 200 で B の前回が A に置き換わる（監査ログの replaced は真）", async () => {
    const p = await submit("見本 花子");
    const a = await submit("見本 花子");
    const b = await submit("見本 花子", { previousResultId: p.resultId });
    expect((await resultDoc(b.resultId)).previousResultId).toBe(p.resultId);
    const before = await docsOf([p, a, b]);
    await expectConflict(await api.linkTo(owner, a.resultId, b.resultId), "has_previous");
    expect(await docsOf([p, a, b])).toEqual(before);
    expect(await linkLogs(b.resultId)).toHaveLength(0);

    await deleteRespondent(owner, p.respondentId);
    const body = await okJson<LongitudinalResponse>(
      await api.linkTo(owner, a.resultId, b.resultId),
    );
    expect(body).toMatchObject({
      resultId: a.resultId,
      previous: null,
      next: { visible: true, submittedAt: (await examRefOf(b.resultId)).submittedAt },
      links: { nextResultId: b.resultId },
    });
    expect((await resultDoc(b.resultId)).previousResultId).toBe(a.resultId);
    expect((await linkLogs(b.resultId)).map((l) => l.details)).toEqual([
      { direction: "newer", replaced: true, resetState: false },
    ]);
  });

  it("オーナーでない管理者は、前回が既存スタッフの受験（状態 1）の結果からも、前回が無く次の受験が既存スタッフ（状態 7）の結果からも 409 hidden で書かない（相手が見えない既存スタッフの受験なら 404 RESULT_NOT_FOUND が先）", async () => {
    // 状態 1: オーナーが求職者 X の前回に既存スタッフ E を組み合わせた
    const e = await submit("見本 花子", { kind: "executive" });
    const x = await submit("見本 花子");
    expect((await api.linkTo(owner, x.resultId, e.resultId)).status).toBe(200);
    // 状態 7: 求職者 K と、その再受験 R（既存スタッフ）
    const k = await submit("見本 花子");
    const r = await submit("見本 花子", { previousResultId: k.resultId });
    const y = await submit("見本 花子");
    const targets = [e, x, k, r, y];
    const before = await docsOf(targets);
    const logsBefore = await Promise.all(targets.map((t) => linkLogs(t.resultId)));

    await expectConflict(await api.linkTo(admin, x.resultId, y.resultId), "hidden");
    await expectConflict(await api.linkTo(admin, k.resultId, y.resultId), "hidden");
    await expectResultNotFound(await api.linkTo(admin, x.resultId, e.resultId));
    await expectResultNotFound(await api.linkTo(admin, k.resultId, r.resultId));
    expect(await docsOf(targets)).toEqual(before);
    expect(await Promise.all(targets.map((t) => linkLogs(t.resultId)))).toEqual(logsBefore);
  });

  it("確かめる順（11-7 §3.5.3 の 1.1 版）: パスと同じ相手の 422 は今回の 404 より先（オーナーでない管理者に見えない既存スタッフの受験・無い ID でも 422）。表示制限の 409 hidden は受験日が同じ 409 same_time より先（例外的な直接書き込み: 相手の受験日を今回と同じ日時にする。11-7 §5）。対照: オーナーでは同じ組が same_time。どれも書かない", async () => {
    // 状態 1（オーナーでない管理者）: オーナーが求職者 X の前回に既存スタッフ E を組み合わせた。相手 S は X と同じ受験日の求職者
    const e = await submit("見本 花子", { kind: "executive" });
    const x = await submit("見本 花子");
    expect((await api.linkTo(owner, x.resultId, e.resultId)).status).toBe(200);
    const sameTime = await submit("見本 花子");
    await writeDocForTest(COLLECTIONS.results, sameTime.resultId, {
      submittedAt: (await resultDoc(x.resultId)).submittedAt,
    });
    const targets = [e, x, sameTime];
    const before = await docsOf(targets);
    const logsBefore = await Promise.all(targets.map((t) => linkLogs(t.resultId)));

    for (const resultId of [e.resultId, "NoSuchResult00000000"]) {
      const same = await api.linkTo(admin, resultId, resultId);
      expect(same.status, resultId).toBe(422);
      expect(await errorCode(same)).toBe("VALIDATION_ERROR");
    }
    await expectConflict(await api.linkTo(admin, x.resultId, sameTime.resultId), "hidden");
    await expectConflict(await api.linkTo(owner, x.resultId, sameTime.resultId), "same_time");
    expect(await docsOf(targets)).toEqual(before);
    expect(await Promise.all(targets.map((t) => linkLogs(t.resultId)))).toEqual(logsBefore);
  });

  it("トランザクションの中でも表示制限を確かめ直す（11-7 §3.5.3 の 1.1 版。K-29）: サービスの確かめの後にオーナーが N の前回を既存スタッフ E に組み合わせた形で、組み合わせのリポジトリ関数をオーナーでない管理者として直接呼ぶ。N から古い候補 O を選ぶと hidden で書かず（E へのつながりは残り、監査ログも書かない）、O から新しい候補 N を選ぶと区分を出さず has_previous。対照: オーナーなら E を O に置き換える（replaced は真）", async () => {
    const e = await submit("見本 花子", { kind: "executive" });
    const o = await submit("見本 花子");
    const n = await submit("見本 花子");
    expect((await api.linkTo(owner, n.resultId, e.resultId)).status).toBe(200);
    expect((await resultDoc(n.resultId)).previousResultId).toBe(e.resultId);
    const adminViewer: Viewer = {
      uid: admin.uid,
      organizationId: org.organizationId,
      role: "admin",
    };
    const linkAs = (viewer: Viewer, viewedResultId: string) =>
      linkPreviousResult({
        newerResultId: n.resultId,
        olderResultId: o.resultId,
        viewedResultId,
        viewer,
        staleAfterMs: AI_STALE_AFTER_MS,
        meta,
      });
    const targets = [e, o, n];
    const before = await docsOf(targets);
    const logsBefore = await linkLogs(n.resultId);

    await expect(linkAs(adminViewer, n.resultId)).rejects.toMatchObject({
      name: "RepositoryError",
      code: "LONGITUDINAL_LINK_CONFLICT",
      details: { reason: "hidden" },
    });
    await expect(linkAs(adminViewer, o.resultId)).rejects.toMatchObject({
      name: "RepositoryError",
      code: "LONGITUDINAL_LINK_CONFLICT",
      details: { reason: "has_previous" },
    });
    expect(await docsOf(targets)).toEqual(before);
    expect(await linkLogs(n.resultId)).toEqual(logsBefore);

    await expect(linkAs(ownerViewer, n.resultId)).resolves.toEqual({
      changed: true,
      resetState: false,
    });
    expect((await resultDoc(n.resultId)).previousResultId).toBe(o.resultId);
    expect((await linkLogs(n.resultId)).map((l) => l.details)).toEqual([
      ...logsBefore.map((l) => l.details),
      { direction: "older", replaced: true, resetState: false },
    ]);
  });
});

describe("M7-keinen-25 前回の削除（K-39 Q-35。11-7 §2.2.3）", () => {
  it("レポートを作成済み（生成の API とスタブで作った、読めるレポート）の B の前回 A を論理削除すると、B の応答（GET と結果詳細）は前回なし（previous・latest が null、受験回は B だけ、再受験リンクあり）で、状態は保存した completed のまま。B の文書（状態・前回の ID）と分析の文書は変わらず、B の候補に古い受験 A2 が出ない", async () => {
    const created = await createOrganizationWithOwner("経年比較の削除サロン");
    const a = await submit("見本 花子", {}, created.org);
    await submit("見本 花子", {}, created.org); // A2（古い受験。B が生成前なら候補に出る: 次のテスト）
    const b = await submit("見本 花子", { previousResultId: a.resultId }, created.org);
    setAiProviderForTest(createStubProvider({ delayMs: 0 }));
    const report = await generateReport(created.owner, b.resultId, a.resultId);
    // 削除の前は前回とレポートあり（受験回は [A, B]）
    const linked = await okJson<LongitudinalResponse>(await api.state(created.owner, b.resultId));
    expect(linked.previous?.resultId).toBe(a.resultId);
    expect(linked.latest).not.toBeNull();
    expect(linked.latest).toEqual(report.latest);
    expect(stableLinks(linked.links).exams).toEqual([
      await examRefOf(a.resultId),
      await examRefOf(b.resultId),
    ]);
    const bBefore = await resultDoc(b.resultId);
    const analysisId = bBefore.latestLongitudinalAiAnalysisId as string;
    const analysisBefore = await getDocForTest<Doc>(COLLECTIONS.aiAnalyses, analysisId);
    expect(analysisBefore).toMatchObject({ previousResultId: a.resultId });

    await deleteRespondent(created.owner, a.respondentId);
    const expected = {
      status: "completed",
      startedAt: (bBefore.longitudinalAiStartedAt as Timestamp).toDate().toISOString(),
      error: null,
      enabled: true,
      access: "visible",
      current: await longitudinalExamOf(b.resultId),
      previous: null,
      next: null,
      links: {
        exams: [await examRefOf(b.resultId)],
        nextResultId: null,
        reexamLink: reexamLinkOf(created.org.organizationId, b.resultId),
      },
      latest: null,
    };
    const body = await okJson<LongitudinalResponse>(await api.state(created.owner, b.resultId));
    expect({ ...body, links: stableLinks(body.links) }).toEqual({
      resultId: b.resultId,
      kind: "longitudinal",
      ...expected,
    });
    const detail = await okJson<ResultDetailDto>(await api.detail(created.owner, b.resultId));
    expect({
      ...detail.ai.longitudinal,
      links: stableLinks(detail.ai.longitudinal.links),
    }).toEqual(expected);
    // 削除ではほかの受験の前回の ID を書き換えず（K-04）、状態と分析も消さない
    expect(await resultDoc(b.resultId)).toEqual(bBefore);
    expect(bBefore.previousResultId).toBe(a.resultId);
    expect(await getDocForTest<Doc>(COLLECTIONS.aiAnalyses, analysisId)).toEqual(analysisBefore);
    // 古い候補 A2 は、B が生成済みなので出ない（11-7 §2.10.2 の 5）
    const candidates = await okJson<LongitudinalCandidatesDto>(
      await api.candidates(created.owner, b.resultId),
    );
    expect(candidates.candidates).toEqual([]);
  });

  it("生成前の B なら、前回 A を論理削除した後に古い受験 A2 が候補に出て、選ぶと 200 で前回が A2 になる（previous が A2・latest が null の確認画面の応答）。監査ログの replaced は真", async () => {
    const created = await createOrganizationWithOwner("経年比較の選び直しサロン");
    const a = await submit("見本 花子", {}, created.org);
    const a2 = await submit("見本 花子", {}, created.org);
    const b = await submit("見本 花子", { previousResultId: a.resultId }, created.org);
    await deleteRespondent(created.owner, a.respondentId);

    const candidates = await okJson<LongitudinalCandidatesDto>(
      await api.candidates(created.owner, b.resultId),
    );
    expect(candidates.candidates.map((c) => c.resultId)).toEqual([a2.resultId]);
    const body = await okJson<LongitudinalResponse>(
      await api.linkTo(created.owner, b.resultId, a2.resultId),
    );
    expect(body).toMatchObject({
      access: "visible",
      status: "not_generated",
      previous: await longitudinalExamOf(a2.resultId),
      latest: null,
    });
    expect(stableLinks(body.links)).toEqual({
      exams: [await examRefOf(a2.resultId), await examRefOf(b.resultId)],
      nextResultId: null,
      reexamLink: reexamLinkOf(created.org.organizationId, b.resultId),
    });
    expect((await resultDoc(b.resultId)).previousResultId).toBe(a2.resultId);
    expect((await linkLogs(b.resultId)).map((l) => l.details)).toEqual([
      { direction: "older", replaced: true, resetState: false },
    ]);
  });

  it("次の受験 B を論理削除すると、A の応答の next が null になり再受験リンクが出る。削除では B の前回の ID を書き換えない（K-04）", async () => {
    const a = await submit("見本 花子");
    const b = await submit("見本 花子", { previousResultId: a.resultId });
    const before = await okJson<LongitudinalResponse>(await api.state(owner, a.resultId));
    expect(before.next).toEqual({
      visible: true,
      submittedAt: (await examRefOf(b.resultId)).submittedAt,
    });
    expect(stableLinks(before.links)).toEqual({
      exams: [await examRefOf(a.resultId), await examRefOf(b.resultId)],
      nextResultId: b.resultId,
      reexamLink: null,
    });

    await deleteRespondent(owner, b.respondentId);
    const after = await okJson<LongitudinalResponse>(await api.state(owner, a.resultId));
    expect(after.next).toBeNull();
    expect(stableLinks(after.links)).toEqual({
      exams: [await examRefOf(a.resultId)],
      nextResultId: null,
      reexamLink: reexamLinkOf(org.organizationId, a.resultId),
    });
    expect((await resultDoc(b.resultId)).previousResultId).toBe(a.resultId);
  });
});

describe("M7-keinen-26 組み合わせの候補（11-7 §2.10.2・§3.5.2）", () => {
  let org26: TestOrganization;
  let owner26: TestAdmin;
  let admin26: TestAdmin;
  /** 候補に出る受験（オーナーの期待の並び）と、出ない受験 */
  const r: Record<
    "o1" | "o3" | "o4" | "same" | "x" | "n1" | "n3" | "n2" | "n4" | "n5" | "n6",
    Submitted
  > = {} as never;

  /** 経年比較の生成を minutes 分前に始めた状態にする（本番と同じリポジトリの関数。時刻のモックで作り、直接書き込みは使わない） */
  async function startedMinutesAgo(resultId: string, minutes: number): Promise<void> {
    const spy = vi.spyOn(Date, "now").mockReturnValue(Date.now() - minutes * 60 * 1000);
    try {
      await markAiGenerationStarted({
        resultId,
        viewer: { uid: owner26.uid, organizationId: org26.organizationId, role: "owner" },
        kind: "longitudinal",
        staleAfterMs: AI_STALE_AFTER_MS,
      });
    } finally {
      spy.mockRestore();
    }
  }

  async function candidateOf(resultId: string, sameName: boolean) {
    const name = (
      await getDocForTest<{ name: string }>(
        COLLECTIONS.respondents,
        (await resultDoc(resultId)).respondentId as string,
      )
    )?.name;
    const ref = await examRefOf(resultId);
    const x = await examRefOf(r.x.resultId);
    return {
      resultId,
      name,
      submittedAt: ref.submittedAt,
      later: ref.submittedAt > x.submittedAt,
      sameName,
    };
  }

  beforeAll(async () => {
    ({ org: org26, owner: owner26 } = await createOrganizationWithOwner("経年比較の候補サロン"));
    admin26 = await createAdmin(org26, "admin");
    const at = (name: string, options: Omit<SubmitOptions, "name"> = {}) =>
      submit(name, options, org26);
    // 送信の順（受験日の古い順）。今回は X（見本 花子。前回なし・生成前）
    r.o1 = await at("見本 花子");
    r.o3 = await at("見本 花子");
    r.o4 = await at("見本　花子", { previousResultId: r.o3.resultId }); // O3 の再受験（既存スタッフ。全角の空白の同じ氏名）
    r.same = await at("見本 花子");
    r.x = await at("見本 花子");
    r.n1 = await at("別人 一郎");
    r.n3 = await at("別人 二郎");
    r.n2 = await at("別人 二郎", { previousResultId: r.n3.resultId }); // N3 の再受験（有効な前回あり）
    r.n4 = await at("別人 三郎");
    r.n5 = await at("別人 四郎");
    r.n6 = await at("別人 五郎");
    // 例外的な直接書き込み（11-7 §5 の同じ日時・生成済み）: 受験日を X と同じ日時にする、経年比較の状態を completed にする
    await writeDocForTest(COLLECTIONS.results, r.same.resultId, {
      submittedAt: (await resultDoc(r.x.resultId)).submittedAt,
    });
    await writeLongitudinalStateForTest(r.n4.resultId, {
      status: "completed",
      startedAt: minutesAgo(1),
      latestId: "KeepThisAnalysis0004",
    });
    // 滞留した生成中（開始から 11 分）と、生成中（開始から 1 分）
    await startedMinutesAgo(r.n5.resultId, 11);
    await startedMinutesAgo(r.n6.resultId, 1);
  });

  it("オーナー: X・受験日が同じ受験（例外的な直接書き込み）・ほかの受験の前回になっている古い受験（O3）・有効な前回を持つ新しい受験（N2）・生成済み（例外的な直接書き込み）と生成中（開始から 10 分未満）の新しい受験は出ず、滞留した生成中（N5）を含むそれ以外が出る。並びは同じ氏名（空白を除いた一致）→ 受験日の差が小さい順で、項目は 5 つだけ（電話番号を返さない）。監査ログ result.longitudinal_candidates の details は件数だけ", async () => {
    // このテストが書いた監査ログだけを見る（同じ今回 X をほかのテストも読む。走らせる順に頼らない）
    const logsBefore = (await candidateLogs(r.x.resultId)).length;
    const res = await api.candidates(owner26, r.x.resultId);
    const body = await okJson<LongitudinalCandidatesDto>(res);
    expect(Object.keys(body).sort()).toEqual(["candidates", "current", "resultId"]);
    expect(body.resultId).toBe(r.x.resultId);
    expect(body.current).toEqual({
      name: "見本 花子",
      submittedAt: (await examRefOf(r.x.resultId)).submittedAt,
    });
    expect(body.candidates).toEqual([
      await candidateOf(r.o4.resultId, true),
      await candidateOf(r.o1.resultId, true),
      await candidateOf(r.n1.resultId, false),
      await candidateOf(r.n3.resultId, false),
      await candidateOf(r.n5.resultId, false),
    ]);
    expect(body.candidates.map((c) => [c.later, c.sameName])).toEqual([
      [false, true],
      [false, true],
      [true, false],
      [true, false],
      [true, false],
    ]);
    // 受検者 API の既定の電話番号（registrationBody）を返さない
    expect(JSON.stringify(body)).not.toContain("090-0000-0000");

    const logs = (await candidateLogs(r.x.resultId)).slice(logsBefore);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      organizationId: org26.organizationId,
      actorKind: "admin",
      actorUid: owner26.uid,
      actorRole: "owner",
      targetCollection: COLLECTIONS.results,
    });
    expect(logs[0]!.details).toEqual({ count: 5 });
  });

  it("オーナーでない管理者には、既存スタッフの受験（O4）が出ない", async () => {
    const body = await okJson<LongitudinalCandidatesDto>(
      await api.candidates(admin26, r.x.resultId),
    );
    expect(body.candidates).toEqual([
      await candidateOf(r.o1.resultId, true),
      await candidateOf(r.n1.resultId, false),
      await candidateOf(r.n3.resultId, false),
      await candidateOf(r.n5.resultId, false),
    ]);
    expect((await candidateLogs(r.x.resultId)).at(-1)).toMatchObject({
      actorUid: admin26.uid,
      actorRole: "admin",
      details: { count: 4 },
    });
  });

  it("今回 X に次の受験（再受験 R。既存スタッフ）ができると新しい候補が出ず（オーナーでない管理者には状態 7 なので空）、さらに X が生成済み（例外的な直接書き込み: 経年比較の状態）になると古い候補も出ない（後片付けで R を論理削除し、X の状態を生成前に戻す。ほかのテストの今回 X を変えたままにしない）", async () => {
    const logsBefore = (await candidateLogs(r.x.resultId)).length;
    const reexam = await submit("見本 花子", { previousResultId: r.x.resultId }, org26);
    try {
      const withNext = await okJson<LongitudinalCandidatesDto>(
        await api.candidates(owner26, r.x.resultId),
      );
      expect(withNext.candidates).toEqual([
        await candidateOf(r.o4.resultId, true),
        await candidateOf(r.o1.resultId, true),
      ]);
      const hidden = await okJson<LongitudinalCandidatesDto>(
        await api.candidates(admin26, r.x.resultId),
      );
      expect(hidden.candidates).toEqual([]);

      await writeLongitudinalStateForTest(r.x.resultId, {
        status: "completed",
        startedAt: minutesAgo(1),
        latestId: "KeepThisAnalysis0005",
      });
      const completed = await okJson<LongitudinalCandidatesDto>(
        await api.candidates(owner26, r.x.resultId),
      );
      expect(completed.candidates).toEqual([]);
      expect((await candidateLogs(r.x.resultId)).slice(logsBefore).map((l) => l.details)).toEqual([
        { count: 2 },
        { count: 0 },
        { count: 0 },
      ]);
    } finally {
      await deleteRespondent(owner26, reexam.respondentId);
      await writeLongitudinalStateForTest(r.x.resultId, { status: "not_generated" });
    }
  });

  it("表示制限（状態 1: 前回が既存スタッフ、状態 7: 前回が無く次の受験が既存スタッフ）のときは、オーナーでない管理者への候補が空で、監査ログの count は 0", async () => {
    const e = await submit("見本 花子", { kind: "executive" });
    const h = await submit("見本 花子");
    expect((await api.linkTo(owner, h.resultId, e.resultId)).status).toBe(200);
    const k = await submit("見本 花子");
    await submit("見本 花子", { previousResultId: k.resultId });
    for (const target of [h, k]) {
      const body = await okJson<LongitudinalCandidatesDto>(
        await api.candidates(admin, target.resultId),
      );
      expect(body).toEqual({
        resultId: target.resultId,
        current: { name: "見本 花子", submittedAt: (await examRefOf(target.resultId)).submittedAt },
        candidates: [],
      });
      expect((await candidateLogs(target.resultId)).map((l) => l.details)).toEqual([{ count: 0 }]);
    }
    // オーナーには表示制限が無く、候補が出る
    expect(
      (await okJson<LongitudinalCandidatesDto>(await api.candidates(owner, h.resultId))).candidates
        .length,
    ).toBeGreaterThan(0);
  });
});

describe("M7-keinen-30 監査ログとログ（11-7 §2.13・§3.7）", () => {
  it("候補で result.longitudinal_candidates、組み合わせで result.longitudinal_link が 1 件ずつで、ほかの監査ログは増えない。経年比較のタブを開いても（結果詳細の result.view のほかに）増えない。details に氏名・電話番号・受験の ID が無い。受検者の文書が無い候補（例外的な直接書き込み: 受検者の文書を消す）は除き、warn longitudinal.respondent_missing は requestId と今回の resultId だけ", async () => {
    const created = await createOrganizationWithOwner("経年比較の監査サロン");
    const a = await submit("見本 花子", {}, created.org);
    const b = await submit("見本 花子", {}, created.org);
    const c = await submit("別人 一郎", {}, created.org);
    await adminFirestore().collection(COLLECTIONS.respondents).doc(c.respondentId).delete();
    const ids = [a.resultId, b.resultId, c.resultId];
    const orgLogs = async () =>
      (await listDocs(COLLECTIONS.auditLogs)).filter(
        (d) => d.data.organizationId === created.org.organizationId,
      );
    /** before の後に書いた組織の監査ログ（書いた順） */
    const added = async (before: ReadonlySet<string>) =>
      (await orgLogs())
        .filter((d) => !before.has(d.id))
        .map((d) => d.data)
        .sort(byCreatedAt);
    const snapshot = async () => new Set((await orgLogs()).map((d) => d.id));
    const warn = vi.spyOn(logger, "warn");

    // 候補（C は受検者が無いので除く）
    let before = await snapshot();
    const res = await api.candidates(created.owner, b.resultId);
    const body = await okJson<LongitudinalCandidatesDto>(res);
    expect(body.candidates.map((x) => x.resultId)).toEqual([a.resultId]);
    const missing = warn.mock.calls.filter(
      ([message]) => message === "longitudinal.respondent_missing",
    );
    expect(missing).toHaveLength(1);
    expect(missing[0]![1]).toEqual({
      requestId: res.headers.get("X-Request-Id"),
      resultId: b.resultId,
    });
    let logs = await added(before);
    expect(logs.map((l) => [l.action, l.targetId, l.details])).toEqual([
      ["result.longitudinal_candidates", b.resultId, { count: 1 }],
    ]);
    const details = [logs[0]!.details];

    // 組み合わせ
    before = await snapshot();
    expect((await api.linkTo(created.owner, b.resultId, a.resultId)).status).toBe(200);
    logs = await added(before);
    expect(logs.map((l) => [l.action, l.targetId, l.details])).toEqual([
      [
        "result.longitudinal_link",
        b.resultId,
        { direction: "older", replaced: false, resetState: false },
      ],
    ]);
    details.push(logs[0]!.details);

    // 結果詳細（経年比較のタブの中身もこの応答で描く）は result.view だけ、経年比較の読み直しは書かない
    before = await snapshot();
    expect((await api.detail(created.owner, b.resultId)).status).toBe(200);
    expect((await added(before)).map((l) => l.action)).toEqual(["result.view"]);
    before = await snapshot();
    expect((await api.state(created.owner, b.resultId)).status).toBe(200);
    expect(await added(before)).toEqual([]);

    const text = JSON.stringify(details);
    for (const value of [...ids, "見本 花子", "別人 一郎", "090-0000-0000"]) {
      expect(text).not.toContain(value);
    }
  });
});
