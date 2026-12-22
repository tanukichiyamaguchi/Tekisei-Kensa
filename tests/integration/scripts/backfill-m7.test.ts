// scripts/backfill-m7.ts（11-2 §3.1、11-1 §3.6、11-6 §3.1、11-7 §3.1、11-8 §3.5）: M7-list-32、M7-exam-33、
// M7-ai-37 のバックフィルの分、M7-misc-20（既読の手順と、招待トークンの手順）。処理関数を import して Emulator に対して
// 実行し、最後に CLI（pnpm m7:backfill と同じ tsx 起動）を子プロセスで実行する（I-09 と同じ）。
// M7 より前の文書は、送信や作成で作った文書から M7 で足した項目を消して作る（例外的な直接書き込み。08 D08-18）
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { POST as postInvite } from "@/app/auth/invite/route";
import { hashInviteToken } from "@/lib/auth/invite-token";
import { COLLECTIONS, type CollectionName } from "@/lib/db/collections";
import { softDeleteAdminUser } from "@/lib/db/repositories/admin-users-repository";
import { rotateInviteToken } from "@/lib/db/repositories/organizations-repository";
import { softDeleteRespondent } from "@/lib/db/repositories/respondents-repository";
import { adminFirestore } from "@/lib/firebase/admin";

import { backfillFailure, backfillM7, type BackfillM7Counts } from "@/scripts/backfill-m7";
import {
  createAdmin,
  createOrganizationWithOwner,
  createTestOrganization,
  cyclicAnswers,
  meta,
  submitAnswerSet,
  TEST_PASSWORD,
  uniformAnswers,
  uniqueEmail,
  type TestAdmin,
  type TestOrganization,
} from "../helpers/fixtures";
import { getDocForTest, listDocs, writeDocForTest } from "../helpers/firestore";
import { callRoute } from "../helpers/routes";

type Doc = Record<string, unknown>;

const RESULT_M7_FIELDS = [
  "employmentStatus",
  "hiredOn",
  "leftOn",
  "staffRole",
  "previousResultId",
  "trainingAiStatus",
  "trainingAiStartedAt",
  "trainingAiError",
  "latestTrainingAiAnalysisId",
  "trainingContext",
  "longitudinalAiStatus",
  "longitudinalAiStartedAt",
  "longitudinalAiError",
  "latestLongitudinalAiAnalysisId",
] as const;

const AI_INITIAL = {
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

/** 例外的な直接書き込み: M7 で足した項目を消して、M7 より前の形の文書にする */
async function stripFields(collection: CollectionName, id: string, fields: readonly string[]) {
  await adminFirestore()
    .collection(collection)
    .doc(id)
    .update(Object.fromEntries(fields.map((f) => [f, FieldValue.delete()])));
}

/** コレクションの全文書（ID → 中身） */
async function snapshotOf(collection: CollectionName): Promise<Map<string, Doc>> {
  return new Map((await listDocs(collection)).map((d) => [d.id, d.data]));
}

async function snapshotAll(): Promise<Record<string, Map<string, Doc>>> {
  const out: Record<string, Map<string, Doc>> = {};
  for (const name of Object.values(COLLECTIONS)) out[name] = await snapshotOf(name);
  return out;
}

function capture() {
  const lines: string[] = [];
  return { lines, print: (line: string) => lines.push(line) };
}

const ZERO: BackfillM7Counts = {
  resultsEmployment: 0,
  resultsPreviousResult: 0,
  resultsAi: 0,
  resultsWritten: 0,
  adminUsersAnnouncements: 0,
  organizationsInviteToken: 0,
};

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** 招待トークンの作り直しで書き換える、組織の文書の項目（11-8 §3.5） */
const ROTATED_FIELDS = ["inviteToken", "inviteTokenHash", "inviteTokenIssuedAt", "updatedAt"];
const omit = (doc: Doc, fields: readonly string[]): Doc =>
  Object.fromEntries(Object.entries(doc).filter(([name]) => !fields.includes(name)));

/** 組織の文書の、今の招待トークン（平文） */
async function storedToken({ organizationId }: TestOrganization): Promise<unknown> {
  return (await getDocForTest(COLLECTIONS.organizations, organizationId))!.inviteToken;
}

/** 管理者を追加するリンクからの登録（POST /auth/invite）の応答の状態。使えないリンクは 404 */
async function register(inviteToken: string): Promise<number> {
  const body = {
    inviteToken,
    name: "移行 追加管理者",
    email: uniqueEmail("m7-invite"),
    password: TEST_PASSWORD,
  };
  return (await callRoute(postInvite, { method: "POST", url: "/auth/invite", body })).status;
}

let org: TestOrganization;
let owner: TestAdmin;
type Submitted = Awaited<ReturnType<typeof submitAnswerSet>>;
/** M7 より前の求職者の結果・既存スタッフの結果・論理削除した結果 */
let legacyApplicant: Submitted;
let legacyExecutive: Submitted;
let legacyDeleted: Submitted;
/** 区分などの値を持つ結果（触らない） */
let withValues: Submitted;
/** 区分だけがあり、ほかの M7 の項目が無い結果 */
let employmentOnly: Submitted;
/** M7 の項目がそろった結果（触らない） */
let fresh: Submitted;
let legacyAdmin: TestAdmin;
let deletedAdmin: TestAdmin;
let readAdmin: TestAdmin;
let freshAdmin: TestAdmin;
/** 招待トークンの平文の無い組織（M7 より前の形）と、平文の形が違う組織。inviteToken は、移行の前に配ったリンクのトークン */
let legacyOrg: TestOrganization;
let malformedOrg: TestOrganization;
/** 平文の無い、論理削除した組織（触らない） */
let deletedOrg: TestOrganization;
let initial: Record<string, Map<string, Doc>>;

beforeAll(async () => {
  ({ org, owner } = await createOrganizationWithOwner("移行サロン"));
  legacyApplicant = await submitAnswerSet(org, cyclicAnswers(), { name: "移行 太郎" });
  legacyExecutive = await submitAnswerSet(org, uniformAnswers(4), {
    kind: "executive",
    name: "移行 次郎",
  });
  legacyDeleted = await submitAnswerSet(org, uniformAnswers(2), { name: "移行 三郎" });
  withValues = await submitAnswerSet(org, uniformAnswers(3), { name: "移行 四郎" });
  employmentOnly = await submitAnswerSet(org, uniformAnswers(5), { name: "移行 五郎" });
  fresh = await submitAnswerSet(org, uniformAnswers(1), { name: "移行 六郎" });
  for (const r of [legacyApplicant, legacyExecutive, legacyDeleted]) {
    await stripFields(COLLECTIONS.results, r.resultId, RESULT_M7_FIELDS);
  }
  await softDeleteRespondent({
    respondentId: legacyDeleted.respondentId,
    viewer: { uid: owner.uid, organizationId: org.organizationId, role: "owner" },
    meta,
  });
  // 例外的な直接書き込み: 退職・前回の結果・生成済みなどの値を持つ結果にする
  await adminFirestore().collection(COLLECTIONS.results).doc(withValues.resultId).update({
    employmentStatus: "left",
    hiredOn: "2024-04-01",
    leftOn: "2026-03-31",
    staffRole: "leader",
    previousResultId: legacyApplicant.resultId,
    trainingAiStatus: "completed",
    longitudinalAiStatus: "failed",
    longitudinalAiError: "timeout",
  });
  await stripFields(
    COLLECTIONS.results,
    employmentOnly.resultId,
    RESULT_M7_FIELDS.filter((f) => f !== "employmentStatus"),
  );
  await adminFirestore()
    .collection(COLLECTIONS.results)
    .doc(employmentOnly.resultId)
    .update({ employmentStatus: "employed" });

  legacyAdmin = owner;
  deletedAdmin = await createAdmin(org, "admin", "削除 管理者");
  readAdmin = await createAdmin(org, "admin", "既読 管理者");
  freshAdmin = await createAdmin(org, "super_admin", "新規 管理者");
  for (const a of [legacyAdmin, deletedAdmin]) {
    await stripFields(COLLECTIONS.adminUsers, a.uid, ["dismissedAnnouncements"]);
  }
  await softDeleteAdminUser({ uid: deletedAdmin.uid });
  await adminFirestore()
    .collection(COLLECTIONS.adminUsers)
    .doc(readAdmin.uid)
    .update({ "dismissedAnnouncements.ai_training": Timestamp.fromMillis(1_790_000_000_000) });

  legacyOrg = await createTestOrganization("移行前サロン");
  malformedOrg = await createTestOrganization("移行前サロン（形違い）");
  deletedOrg = await createTestOrganization("移行前サロン（削除済み）");
  await stripFields(COLLECTIONS.organizations, legacyOrg.organizationId, ["inviteToken"]);
  await stripFields(COLLECTIONS.organizations, deletedOrg.organizationId, ["inviteToken"]);
  // 例外的な直接書き込み: 42 文字の平文と、組織の論理削除（組織を論理削除する関数は無い。02 §9.9）
  await writeDocForTest(COLLECTIONS.organizations, malformedOrg.organizationId, {
    inviteToken: malformedOrg.inviteToken.slice(1),
  });
  await writeDocForTest(COLLECTIONS.organizations, deletedOrg.organizationId, {
    deletedAt: Timestamp.now(),
  });
  // 平文が無くても、移行の前は、配ったリンクで登録できる（照合はハッシュ）
  expect(await register(legacyOrg.inviteToken)).toBe(200);

  initial = await snapshotAll();
});

describe("backfill-m7 --dry-run", () => {
  it("書き込まずに、書いたときと同じ件数だけを出す（2 件ずつのページ）", async () => {
    const out = capture();
    const counts = await backfillM7({ dryRun: true, pageSize: 2 }, { print: out.print });
    expect(counts).toEqual({
      resultsEmployment: 3,
      resultsPreviousResult: 4,
      resultsAi: 4,
      resultsWritten: 4,
      adminUsersAnnouncements: 2, // 項目を消したオーナーと削除済みの管理者
      organizationsInviteToken: 2, // 平文の無い組織と、形の違う組織
    });
    expect(await snapshotAll()).toEqual(initial);
    expect(out.lines).toEqual([
      "--dry-run: 書き込まずに件数だけを出します",
      "results の区分・入社日・退職日・役職: 3 件",
      "results の前回の結果（previousResultId）: 4 件",
      "results の AI の 3 系統: 4 件",
      "adminUsers のお知らせの既読: 2 件",
      "organizations の招待トークン: 2 件",
      "書く予定の文書: results 4 件、adminUsers 2 件、organizations 2 件",
    ]);
  });
});

describe("backfill-m7（書き込み）", () => {
  let counts: BackfillM7Counts;
  let lines: string[];
  /** 実行の始めと終わりの時刻（ミリ秒） */
  let ranAt: readonly [number, number];
  let after: Record<string, Map<string, Doc>>;

  beforeAll(async () => {
    const out = capture();
    lines = out.lines;
    const startedAt = Date.now();
    counts = await backfillM7({ dryRun: false, pageSize: 2 }, { print: out.print });
    ranAt = [startedAt, Date.now()];
    after = await snapshotAll();
  });

  it("件数は --dry-run と同じ", () => {
    expect(counts).toEqual({
      resultsEmployment: 3,
      resultsPreviousResult: 4,
      resultsAi: 4,
      resultsWritten: 4,
      adminUsersAnnouncements: 2,
      organizationsInviteToken: 2,
    });
  });

  it("M7-list-32: 項目の無い結果に受検者区分どおりの区分と null を書く（論理削除済みを含む）", async () => {
    const results = after[COLLECTIONS.results]!;
    expect(results.get(legacyApplicant.resultId)).toMatchObject({
      employmentStatus: "candidate",
      hiredOn: null,
      leftOn: null,
      staffRole: null,
    });
    expect(results.get(legacyExecutive.resultId)).toMatchObject({
      employmentStatus: "employed",
      hiredOn: null,
      leftOn: null,
      staffRole: null,
    });
    const deleted = results.get(legacyDeleted.resultId)!;
    expect(deleted.deletedAt).not.toBeNull();
    expect(deleted).toMatchObject({ employmentStatus: "candidate", hiredOn: null });
    // updatedAt を書く
    const before = initial[COLLECTIONS.results]!.get(legacyApplicant.resultId)!;
    expect(
      (results.get(legacyApplicant.resultId)!.updatedAt as Timestamp).toMillis() >
        (before.updatedAt as Timestamp).toMillis(),
    ).toBe(true);
  });

  it("M7-exam-33: M7 より前の results に previousResultId: null が入る", () => {
    const results = after[COLLECTIONS.results]!;
    for (const r of [legacyApplicant, legacyExecutive, legacyDeleted]) {
      const doc = results.get(r.resultId)!;
      expect(Object.hasOwn(doc, "previousResultId")).toBe(true);
      expect(doc.previousResultId).toBeNull();
    }
  });

  it("M7-ai-37: 項目の無い結果に AI の 9 項目の作成時の値を書き、採用向けの 4 項目は変わらない", () => {
    const results = after[COLLECTIONS.results]!;
    for (const r of [legacyApplicant, legacyExecutive, legacyDeleted]) {
      const doc = results.get(r.resultId)!;
      const before = initial[COLLECTIONS.results]!.get(r.resultId)!;
      expect(doc).toMatchObject(AI_INITIAL);
      for (const f of [
        "aiGenerationStatus",
        "aiGenerationStartedAt",
        "aiGenerationError",
        "latestAiAnalysisId",
      ]) {
        expect(doc[f], f).toEqual(before[f]);
      }
    }
  });

  it("項目のある文書は変わらない（退職などの値、文書 ID の previousResultId、生成済みの状態）。区分だけある文書は区分に触らない", () => {
    const results = after[COLLECTIONS.results]!;
    expect(results.get(withValues.resultId)).toEqual(
      initial[COLLECTIONS.results]!.get(withValues.resultId),
    );
    expect(results.get(fresh.resultId)).toEqual(initial[COLLECTIONS.results]!.get(fresh.resultId));
    const partial = results.get(employmentOnly.resultId)!;
    expect(partial.employmentStatus).toBe("employed");
    // employmentStatus がある文書は、ほかの 3 つが無くても触らない（11-2 §3.1）
    for (const f of ["hiredOn", "leftOn", "staffRole"]) expect(partial, f).not.toHaveProperty(f);
    expect(partial).toMatchObject({ previousResultId: null, ...AI_INITIAL });
  });

  it("M7-misc-20 のうち既読の手順: dismissedAnnouncements の無い管理者（削除済みを含む）に {} を書き、既読のある管理者は変わらない", () => {
    const users = after[COLLECTIONS.adminUsers]!;
    expect(users.get(legacyAdmin.uid)!.dismissedAnnouncements).toEqual({});
    const deleted = users.get(deletedAdmin.uid)!;
    expect(deleted.deletedAt).not.toBeNull();
    expect(deleted.dismissedAnnouncements).toEqual({});
    expect(users.get(readAdmin.uid)).toEqual(initial[COLLECTIONS.adminUsers]!.get(readAdmin.uid));
    expect(users.get(freshAdmin.uid)).toEqual(initial[COLLECTIONS.adminUsers]!.get(freshAdmin.uid));
  });

  it("M7-misc-20 招待トークンの手順: 平文の無い（形の違うものを含む）有効な組織に、新しいトークンの平文・ハッシュ・発行日時（実行の時刻）と、監査ログを 1 件書く。組織のほかの項目は変わらない", () => {
    const before = initial[COLLECTIONS.auditLogs]!;
    const logs = [...after[COLLECTIONS.auditLogs]!].filter(([id]) => !before.has(id));
    for (const { organizationId, inviteToken: distributed } of [legacyOrg, malformedOrg]) {
      const doc = after[COLLECTIONS.organizations]!.get(organizationId)!;
      expect(doc.inviteToken).toMatch(TOKEN);
      expect(doc.inviteToken).not.toBe(distributed);
      expect(doc.inviteTokenHash).toBe(hashInviteToken(doc.inviteToken as string));
      const issuedAt = (doc.inviteTokenIssuedAt as Timestamp).toMillis();
      expect(issuedAt).toBeGreaterThanOrEqual(ranAt[0]);
      expect(issuedAt).toBeLessThanOrEqual(ranAt[1]);
      expect(omit(doc, ROTATED_FIELDS)).toEqual(
        omit(initial[COLLECTIONS.organizations]!.get(organizationId)!, ROTATED_FIELDS),
      );
      expect(logs.map(([, log]) => log).filter((log) => log.targetId === organizationId)).toEqual([
        {
          organizationId,
          actorKind: "system",
          actorUid: null,
          actorRole: null,
          action: "organization.rotate_invite_token",
          targetCollection: COLLECTIONS.organizations,
          targetId: organizationId,
          details: { reason: "m7_backfill" },
          ipAddress: null,
          userAgent: null,
          // 組織の文書と同じバッチなので、同じ時刻になる
          createdAt: doc.updatedAt,
          updatedAt: doc.updatedAt,
        },
      ]);
    }
    expect(logs).toHaveLength(2);
  });

  it("M7-misc-20 招待トークンの手順: 新しいリンクで登録でき、移行の前に配ったリンクは使えない（404）。平文のある組織のリンクは使えるまま", async () => {
    for (const { organizationId, inviteToken: distributed } of [legacyOrg, malformedOrg]) {
      const { inviteToken } = after[COLLECTIONS.organizations]!.get(organizationId)!;
      expect(await register(inviteToken as string)).toBe(200);
      expect(await register(distributed)).toBe(404);
    }
    expect(await register(org.inviteToken)).toBe(200);
  });

  it("平文のある組織と論理削除した組織、respondents・assessmentSessions・usageLogs・aiAnalyses、前からの監査ログは変えない", () => {
    const targets = [legacyOrg, malformedOrg].map((o) => o.organizationId);
    const others = (all: Record<string, Map<string, Doc>>) =>
      [...all[COLLECTIONS.organizations]!].filter(([id]) => !targets.includes(id));
    expect(others(initial).map(([id]) => id)).toEqual(
      expect.arrayContaining([org.organizationId, deletedOrg.organizationId]),
    );
    expect(others(after)).toEqual(others(initial));
    for (const name of [
      COLLECTIONS.respondents,
      COLLECTIONS.assessmentSessions,
      COLLECTIONS.usageLogs,
      COLLECTIONS.aiAnalyses,
    ]) {
      expect(after[name], name).toEqual(initial[name]);
    }
    for (const [id, log] of initial[COLLECTIONS.auditLogs]!) {
      expect(after[COLLECTIONS.auditLogs]!.get(id)).toEqual(log);
    }
  });

  it("出力は手順ごとの件数だけで、文書 ID・氏名・組織名・メールアドレス・招待トークンが無い", () => {
    expect(lines).toEqual([
      "results の区分・入社日・退職日・役職: 3 件",
      "results の前回の結果（previousResultId）: 4 件",
      "results の AI の 3 系統: 4 件",
      "adminUsers のお知らせの既読: 2 件",
      "organizations の招待トークン: 2 件",
      "書いた文書: results 4 件、adminUsers 2 件、organizations 2 件",
    ]);
    const text = lines.join("\n");
    const ids = Object.values(after).flatMap((docs) => [...docs.keys()]);
    const tokens = [
      ...[org, legacyOrg, malformedOrg, deletedOrg].map((o) => o.inviteToken),
      ...[legacyOrg, malformedOrg].map(
        (o) => after[COLLECTIONS.organizations]!.get(o.organizationId)!.inviteToken as string,
      ),
    ];
    for (const secret of [...ids, ...tokens, "移行", "@example.com", "/admin/signup"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("2 回目の実行では何も書かない（updatedAt も変わらず、監査ログも増えない）。件数は 0", async () => {
    const before = await snapshotAll();
    const out = capture();
    expect(await backfillM7({ dryRun: false }, { print: out.print })).toEqual(ZERO);
    expect(await snapshotAll()).toEqual(before);
    expect(out.lines.at(-1)).toBe("書いた文書: results 0 件、adminUsers 0 件、organizations 0 件");
    expect(await backfillM7({ dryRun: true, pageSize: 1 }, { print: () => undefined })).toEqual(
      ZERO,
    );
  });

  it("ページの大きさは 1〜400", async () => {
    for (const pageSize of [0, 401, 1.5]) {
      await expect(
        backfillM7({ dryRun: true, pageSize }, { print: () => undefined }),
      ).rejects.toThrow(RangeError);
    }
  });
});

/** 平文の無い組織を新しく作る。ほかの文書は先に移行しておき、件数が、ここで作った組織だけになるようにする */
async function createLegacyOrganizations(count: number): Promise<readonly TestOrganization[]> {
  await backfillM7({ dryRun: false }, { print: () => undefined });
  const created: TestOrganization[] = [];
  for (let i = 0; i < count; i += 1) {
    const organization = await createTestOrganization("移行前サロン");
    await stripFields(COLLECTIONS.organizations, organization.organizationId, ["inviteToken"]);
    created.push(organization);
  }
  return created;
}

/** 組織の、招待トークンの作り直しの監査ログ */
async function rotationsOf({ organizationId }: TestOrganization) {
  return (await listDocs(COLLECTIONS.auditLogs))
    .map(({ data }) => data)
    .filter((d) => d.targetId === organizationId)
    .filter((d) => d.action === "organization.rotate_invite_token")
    .map(({ actorKind, details }) => ({ actorKind, details }));
}
const BY_BACKFILL = { actorKind: "system", details: { reason: "m7_backfill" } };
const BY_OWNER = { actorKind: "admin", details: {} };

describe("backfill-m7 の招待トークンの手順のページと、書く前に変わった組織（11-8 §3.5）", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([1, 2, 5])(
    "ページの大きさが %i でも（organizations はその半分ずつ、最小 1）、全部の組織に、別々のトークンと監査ログを 1 回ずつ書く",
    async (pageSize) => {
      const organizations = await createLegacyOrganizations(3);
      expect(await backfillM7({ dryRun: false, pageSize }, { print: () => undefined })).toEqual({
        ...ZERO,
        organizationsInviteToken: 3,
      });
      const tokens = await Promise.all(organizations.map(storedToken));
      for (const token of tokens) expect(token).toMatch(TOKEN);
      expect(new Set(tokens).size).toBe(3);
      for (const o of organizations) expect(await rotationsOf(o)).toEqual([BY_BACKFILL]);
    },
  );

  it("読んでから書くまでに責任者がリンクを作り直した組織は、上書きせずに失敗する（同じバッチの、ほかの組織も監査ログも書かない）。もう一度動かすと、残りの組織だけを書く", async () => {
    const [changed, waiting] = (await createLegacyOrganizations(2)) as [
      TestOrganization,
      TestOrganization,
    ];
    // 組織を読んだあとの、書く直前（最初の commit。results と adminUsers には書くものが無い）に、責任者の作り直しを挟む
    const firestore = adminFirestore();
    const createBatch = firestore.batch.bind(firestore);
    let rotated: string | null = null;
    vi.spyOn(firestore, "batch").mockImplementation(() => {
      const batch = createBatch();
      const commit = batch.commit.bind(batch);
      batch.commit = async () => {
        vi.restoreAllMocks(); // 挟む作り直しのバッチには、もう挟まない
        const { inviteToken } = await rotateInviteToken({
          organizationId: changed.organizationId,
          actor: { kind: "admin", uid: owner.uid, role: "owner" },
          meta,
        });
        rotated = inviteToken;
        return commit();
      };
      return batch;
    });

    const error = await backfillM7({ dryRun: false }, { print: () => undefined }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(backfillFailure(error, { dryRun: false })).toMatchObject({
      message:
        "読んだあとに変わった組織がありました。もう一度動かしてください（残りだけを書きます）",
      code: "failed-precondition",
    });
    expect(rotated).toMatch(TOKEN);
    expect(await storedToken(changed)).toBe(rotated);
    expect(await rotationsOf(changed)).toEqual([BY_OWNER]);
    expect(await storedToken(waiting)).toBeUndefined();
    expect(await rotationsOf(waiting)).toEqual([]);

    expect(await backfillM7({ dryRun: false }, { print: () => undefined })).toEqual({
      ...ZERO,
      organizationsInviteToken: 1,
    });
    expect(await storedToken(changed)).toBe(rotated);
    expect(await rotationsOf(changed)).toEqual([BY_OWNER]);
    expect(await storedToken(waiting)).toMatch(TOKEN);
    expect(await rotationsOf(waiting)).toEqual([BY_BACKFILL]);
  });
});

describe("backfill-m7 の CLI（子プロセス）", () => {
  /** firebase-ops と同じに pnpm -s で動かす。Node 自身の警告を、標準エラーに混ぜない */
  const cli = (...args: readonly string[]) =>
    promisify(execFile)("pnpm", ["-s", "m7:backfill", ...args], {
      env: { ...process.env, NODE_NO_WARNINGS: "1" },
      timeout: 60_000,
    });
  const failureOf = (...args: readonly string[]) =>
    cli(...args).then(
      () => null,
      (e: unknown) => e as { code: number; stdout: string; stderr: string },
    );
  const CONNECTED = "接続先: Firebase Emulator demo-tekisei";

  it("pnpm m7:backfill は、--dry-run なら書き込まず、付けなければ書く。標準出力は接続先と件数の行だけで、標準エラーには何も出さない", async () => {
    const [organization] = (await createLegacyOrganizations(1)) as [TestOrganization];
    const before = await snapshotAll();
    const countLines = [
      "results の区分・入社日・退職日・役職: 0 件",
      "results の前回の結果（previousResultId）: 0 件",
      "results の AI の 3 系統: 0 件",
      "adminUsers のお知らせの既読: 0 件",
      "organizations の招待トークン: 1 件",
    ];
    expect(await cli("--dry-run")).toEqual({
      stdout: [
        CONNECTED,
        "--dry-run: 書き込まずに件数だけを出します",
        ...countLines,
        "書く予定の文書: results 0 件、adminUsers 0 件、organizations 1 件\n",
      ].join("\n"),
      stderr: "",
    });
    expect(await snapshotAll()).toEqual(before);

    expect(await cli()).toEqual({
      stdout: [
        CONNECTED,
        ...countLines,
        "書いた文書: results 0 件、adminUsers 0 件、organizations 1 件\n",
      ].join("\n"),
      stderr: "",
    });
    expect(await storedToken(organization)).toMatch(TOKEN);
  });

  it("途中で失敗すると、決めた文と誤りのコードだけを標準エラーに出し（元の誤りの文を出さない）、終了コード 1 で終わる。知らない引数も失敗する", async () => {
    // 例外的な直接書き込み: 監査ログの検証に通らない文書 ID の組織を置き、書く途中で失敗させる（採番した ID は英数字だけ）
    const id = "m7-backfill-failure";
    await writeDocForTest(COLLECTIONS.organizations, id, { deletedAt: null });
    try {
      expect(await failureOf()).toMatchObject({
        code: 1,
        stdout: `${CONNECTED}\n`,
        stderr:
          "失敗しました（VALIDATION_ERROR）: 途中で止まりました。もう一度動かすと、残りだけを書きます\n",
      });
    } finally {
      await adminFirestore().collection(COLLECTIONS.organizations).doc(id).delete();
    }
    expect((await failureOf("--force"))?.code).toBe(1);
  });
});
