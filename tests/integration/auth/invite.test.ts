// M7-misc-24 POST /auth/invite（招待リンクによる管理者追加。登録する人がパスワードを決める。I-33 の改め。
// 11-8 §3.11、04 §6.3、02 §9.7・D02-40）
import { Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeAll, describe, expect, expectTypeOf, it, vi } from "vitest";

import { GET as getMe } from "@/app/api/v1/admin/me/route";
import { POST as postInvite } from "@/app/auth/invite/route";
import type { completeAdminAccount, CreateAdminAccountInput } from "@/lib/auth/admin-accounts";
import { COLLECTIONS } from "@/lib/db/collections";
import { createAdminUser } from "@/lib/db/repositories/admin-users-repository";
import { rotateInviteToken } from "@/lib/db/repositories/organizations-repository";
import { adminAuth, adminFirestore } from "@/lib/firebase/admin";
import type { MeDto } from "@/lib/services/dto/admin";

import { signInWithPassword } from "../helpers/emulator";
import {
  createOrganizationWithOwner,
  createTestOrganization,
  loginAs,
  meta,
  TEST_PASSWORD,
  uniqueEmail,
  type TestOrganization,
} from "../helpers/fixtures";
import { getDocForTest, listDocs, writeDocForTest } from "../helpers/firestore";
import { callRoute, errorCode } from "../helpers/routes";

/** 登録する人が決めるパスワード（ほかのテストのデータと重ならない値） */
const PASSWORD = "invited-pass-2468";

/** 登録の要求。password を渡さなければ PASSWORD を送る（password: undefined なら、パスワードの無い本文になる） */
const invite = (body: Record<string, unknown>) =>
  callRoute(postInvite, {
    method: "POST",
    url: "/auth/invite",
    headers: { "x-forwarded-for": meta.ipAddress, "user-agent": meta.userAgent },
    body: { password: PASSWORD, ...body },
  });

const signupLogs = async (uid: string) =>
  (await listDocs(COLLECTIONS.auditLogs)).filter(
    (d) => d.data.action === "admin.signup" && d.data.targetId === uid,
  );

/** Firestore の全部の文書（監査ログを含む）を 1 つの文字列にする */
async function allDocuments(): Promise<string> {
  const collections = await adminFirestore().listCollections();
  const snapshots = await Promise.all(collections.map((c) => c.get()));
  return JSON.stringify(snapshots.flatMap((s) => s.docs.map((d) => d.data())));
}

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

const jsonLines = (lines: readonly string[], message: string): Record<string, unknown>[] =>
  lines
    .filter((l) => l.includes(`"message":"${message}"`))
    .map((l) => JSON.parse(l) as Record<string, unknown>);

let org: TestOrganization;

beforeAll(async () => {
  ({ org } = await createOrganizationWithOwner("招待テスト歯科"));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("M7-misc-24 POST /auth/invite", () => {
  it("無効なトークン（形式は正しいが存在しない）は 404 INVITE_TOKEN_INVALID、形式不正は 422。どちらも利用者を作らない", async () => {
    const email = uniqueEmail("x");
    const res = await invite({ inviteToken: "A".repeat(43), name: "テスト", email });
    expect(res.status).toBe(404);
    expect(await errorCode(res)).toBe("INVITE_TOKEN_INVALID");
    const bad = await invite({ inviteToken: "short", name: "テスト", email });
    expect(bad.status).toBe(422);
    await expect(adminAuth().getUserByEmail(email)).rejects.toMatchObject({
      code: "auth/user-not-found",
    });
  });

  it("有効なトークンで Auth ユーザー（emailVerified は偽）・クレーム・adminUsers・admin.signup ができ、入力のパスワードでそのままログインできる", async () => {
    const email = uniqueEmail("invited");
    const res = await invite({ inviteToken: org.inviteToken, name: "テスト 招待", email });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email, nextUrl: "/admin" }); // organizationName は無い

    const user = await adminAuth().getUserByEmail(email);
    expect(user.emailVerified).toBe(false);
    expect(user.displayName).toBe("テスト 招待");
    expect(user.providerData.map((p) => p.providerId)).toContain("password");
    expect(user.customClaims).toEqual({ organizationId: org.organizationId, role: "admin" });
    const doc = await getDocForTest(COLLECTIONS.adminUsers, user.uid);
    expect(doc).toMatchObject({
      organizationId: org.organizationId,
      role: "admin",
      displayName: "テスト 招待",
      isSuspended: false,
      deletedAt: null,
    });
    expect(doc?.dismissedAnnouncements).toEqual({});
    expect((await signupLogs(user.uid)).map((log) => log.data)).toEqual([
      {
        organizationId: org.organizationId,
        actorKind: "admin",
        actorUid: user.uid,
        actorRole: "admin",
        action: "admin.signup",
        targetCollection: COLLECTIONS.adminUsers,
        targetId: user.uid,
        details: { role: "admin" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        createdAt: expect.any(Timestamp) as Timestamp,
        updatedAt: expect.any(Timestamp) as Timestamp,
      },
    ]);

    const me = await callRoute(getMe, {
      method: "GET",
      url: "/api/v1/admin/me",
      cookieHeader: await loginAs(email, PASSWORD),
    });
    expect(me.status).toBe(200);
    expect((await me.json()) as MeDto).toMatchObject({
      adminUserId: user.uid,
      name: "テスト 招待",
      email,
      role: "admin",
    });

    // 同じメールで 2 回目は 409。監査ログは増えず、先に登録した人のお名前とパスワードは変わらない
    const again = await invite({
      inviteToken: org.inviteToken,
      name: "別の人",
      email,
      password: "another-pass-1357",
    });
    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe("EMAIL_ALREADY_REGISTERED");
    expect(await signupLogs(user.uid)).toHaveLength(1);
    expect((await adminAuth().getUser(user.uid)).displayName).toBe("テスト 招待");
    await expect(signInWithPassword(email, "another-pass-1357")).rejects.toThrow();
    await expect(signInWithPassword(email, PASSWORD)).resolves.toBeTruthy();
  });

  it("パスワードの無い要求は 422 で、path が password の文を返し、利用者を作らない（乱数のパスワードで作らない）", async () => {
    const email = uniqueEmail("no-password");
    const res = await invite({
      inviteToken: org.inviteToken,
      name: "パスワードなし",
      email,
      password: undefined,
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "入力内容に誤りがあります",
        details: {
          issues: [{ path: "password", message: "パスワードは 8 文字以上で入力してください" }],
        },
      },
    });
    await expect(adminAuth().getUserByEmail(email)).rejects.toMatchObject({
      code: "auth/user-not-found",
    });
  });

  it("規則に合わないパスワードは 422 で、path が password の文を返し、利用者を作らない", async () => {
    const email = uniqueEmail("weak");
    for (const [password, message] of [
      ["abc1234", "パスワードは 8 文字以上で入力してください"],
      [`a1${"x".repeat(71)}`, "パスワードは 72 文字以内で入力してください"],
      ["abcdefghij", "パスワードには英字と数字を含めてください"],
      ["1234567890", "パスワードには英字と数字を含めてください"],
    ] as const) {
      const res = await invite({ inviteToken: org.inviteToken, name: "弱い", email, password });
      expect(res.status, password).toBe(422);
      const text = await res.text();
      expect(JSON.parse(text), password).toMatchObject({
        error: { code: "VALIDATION_ERROR", details: { issues: [{ path: "password", message }] } },
      });
      expect(text).not.toContain(password);
    }
    await expect(adminAuth().getUserByEmail(email)).rejects.toMatchObject({
      code: "auth/user-not-found",
    });
  });

  it("トークンは使い回せる（別のメールで 2 人目も追加できる）", async () => {
    const res = await invite({
      inviteToken: org.inviteToken,
      name: "二人目",
      email: uniqueEmail("second"),
    });
    expect(res.status).toBe(200);
  });

  it("途中失敗の回復: Auth ユーザーだけがある状態から同じメールで要求すると 200 でクレーム・文書が補完され、パスワードとお名前が入力の値になる", async () => {
    const email = uniqueEmail("partial");
    const partial = await adminAuth().createUser({
      email,
      displayName: "前の お名前",
      emailVerified: true,
      password: TEST_PASSWORD,
    });
    const res = await invite({ inviteToken: org.inviteToken, name: "回復 太郎", email });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email, nextUrl: "/admin" });
    const user = await adminAuth().getUser(partial.uid);
    expect(user.customClaims).toEqual({ organizationId: org.organizationId, role: "admin" });
    expect(user.displayName).toBe("回復 太郎");
    expect(await getDocForTest(COLLECTIONS.adminUsers, partial.uid)).toMatchObject({
      role: "admin",
      displayName: "回復 太郎",
    });
    expect(await signupLogs(partial.uid)).toHaveLength(1);
    await expect(signInWithPassword(email, TEST_PASSWORD)).rejects.toThrow();
    await expect(loginAs(email, PASSWORD)).resolves.toBeTruthy();
    // 回復後の再要求は 409（クレームと文書がそろったため回復対象外）
    const again = await invite({ inviteToken: org.inviteToken, name: "回復 太郎", email });
    expect(again.status).toBe(409);
  });

  it("別組織のクレームを持つ既存ユーザーのメールは回復せず 409 で、その人のお名前とパスワードは変わらない", async () => {
    const { owner } = await createOrganizationWithOwner("他院");
    const before = await adminAuth().getUser(owner.uid);
    const res = await invite({ inviteToken: org.inviteToken, name: "横取り", email: owner.email });
    expect(res.status).toBe(409);
    const user = await adminAuth().getUser(owner.uid);
    expect(user.customClaims?.role).toBe("owner");
    expect(user.customClaims?.organizationId).not.toBe(org.organizationId);
    expect(user.displayName).toBe(before.displayName);
    await expect(signInWithPassword(owner.email, PASSWORD)).rejects.toThrow();
    await expect(signInWithPassword(owner.email, TEST_PASSWORD)).resolves.toBeTruthy();
  });

  it.each([
    { only: "クレーム", hasClaims: true },
    { only: "adminUsers の文書", hasClaims: false },
  ])(
    "$only だけがある既存ユーザーのメールも回復せず 409 で、その人のクレーム・文書・お名前・パスワードは変わらない（回復は、どちらも無いときだけ。02 D02-40）",
    async ({ hasClaims }) => {
      const { organizationId } = await createTestOrganization("他院");
      const email = uniqueEmail("half");
      const displayName = "先の人";
      const { uid } = await adminAuth().createUser({ email, displayName, password: TEST_PASSWORD });
      if (hasClaims) await adminAuth().setCustomUserClaims(uid, { organizationId, role: "owner" });
      else await createAdminUser({ uid, organizationId, role: "owner", displayName });
      const state = async () => {
        const user = await adminAuth().getUser(uid);
        const doc = await getDocForTest(COLLECTIONS.adminUsers, uid);
        return { claims: user.customClaims ?? {}, displayName: user.displayName, doc };
      };
      const before = await state();
      const res = await invite({ inviteToken: org.inviteToken, name: "横取り", email });
      expect(res.status).toBe(409);
      expect(await errorCode(res)).toBe("EMAIL_ALREADY_REGISTERED");
      expect(await state()).toEqual(before);
      expect(await signupLogs(uid)).toHaveLength(0);
      await expect(signInWithPassword(email, PASSWORD)).rejects.toThrow();
      await expect(signInWithPassword(email, TEST_PASSWORD)).resolves.toBeTruthy();
    },
  );

  it("登録済みのメールで、その利用者を確かめられなかったとき（通信の失敗など）は、409 と取り違えずに 500。もう一度登録できる", async () => {
    const email = uniqueEmail("unknown");
    const { uid } = await adminAuth().createUser({ email, password: TEST_PASSWORD });
    vi.spyOn(adminAuth(), "getUserByEmail").mockRejectedValueOnce(
      Object.assign(new Error("確かめられない"), { code: "auth/internal-error" }),
    );
    const input = { inviteToken: org.inviteToken, name: "確かめ 太郎", email };
    const res = await invite(input);
    expect(res.status).toBe(500);
    expect(await errorCode(res)).toBe("INTERNAL_ERROR");
    expect(await signupLogs(uid)).toHaveLength(0);
    expect((await invite(input)).status).toBe(200);
    expect(await signupLogs(uid)).toHaveLength(1);
  });

  it("論理削除した組織のトークンは 404 INVITE_TOKEN_INVALID で、利用者を作らない（例外的な直接書き込み: 組織を論理削除する関数は無い。02 §9.9）", async () => {
    const deleted = await createTestOrganization("削除済み歯科");
    await writeDocForTest(COLLECTIONS.organizations, deleted.organizationId, {
      deletedAt: Timestamp.now(),
    });
    const email = uniqueEmail("deleted-org");
    const res = await invite({ inviteToken: deleted.inviteToken, name: "テスト", email });
    expect(res.status).toBe(404);
    expect(await errorCode(res)).toBe("INVITE_TOKEN_INVALID");
    await expect(adminAuth().getUserByEmail(email)).rejects.toMatchObject({
      code: "auth/user-not-found",
    });
  });

  it("招待トークンを作り直すと、前のトークンは 404、新しいトークンは有効", async () => {
    const { org: org2 } = await createOrganizationWithOwner("再発行歯科");
    const rotated = await rotateInviteToken({
      organizationId: org2.organizationId,
      actor: { kind: "system" },
      meta: null,
    });
    const old = await invite({
      inviteToken: org2.inviteToken,
      name: "旧",
      email: uniqueEmail("old"),
    });
    expect(old.status).toBe(404);
    expect(await errorCode(old)).toBe("INVITE_TOKEN_INVALID");
    const fresh = await invite({
      inviteToken: rotated.inviteToken,
      name: "新",
      email: uniqueEmail("new"),
    });
    expect(fresh.status).toBe(200);
  });
});

describe("POST /auth/invite は、ログ・応答・文書にパスワードを出さない（ログにはメールアドレス・お名前・招待トークンも出さない。K-17。ID なし）", () => {
  /** ログの 1 行の、毎回変わる項目（時刻・要求 ID）を確かめて除く */
  const stableLog = (line: Record<string, unknown>, res: Response): Record<string, unknown> => {
    const { time, requestId, ...fields } = line;
    expect(typeof time).toBe("string");
    expect(requestId).toBe(res.headers.get("X-Request-Id"));
    return fields;
  };

  it("登録できたとき: ログは組織 ID と uid だけ。どの文書（監査ログを含む）にもパスワードとメールアドレスが無い", async () => {
    const lines = captureConsole();
    const email = uniqueEmail("quiet");
    const name = "見本 花子";
    const res = await invite({ inviteToken: org.inviteToken, name, email });
    expect(res.status).toBe(200);
    expect(await res.text()).not.toContain(PASSWORD);
    const { uid } = await adminAuth().getUserByEmail(email);
    expect(jsonLines(lines, "invite.accepted").map((l) => stableLog(l, res))).toEqual([
      {
        level: "info",
        message: "invite.accepted",
        organizationId: org.organizationId,
        adminUid: uid,
      },
    ]);
    const log = lines.join("\n");
    for (const value of [PASSWORD, email, name, org.inviteToken]) expect(log).not.toContain(value);
    const documents = await allDocuments();
    expect(documents).toContain(uid); // 作った文書を読めている
    for (const value of [PASSWORD, email]) expect(documents).not.toContain(value);
  });

  it("途中で失敗したとき: 500 の応答とログに値が出ず、ログは ID とエラーコードだけ。もう一度登録すると、最後の入力のパスワードとお名前になる", async () => {
    const lines = captureConsole();
    const email = uniqueEmail("failed");
    const first = { name: "一回目 太郎", password: "first-pass-1111" };
    const second = { name: "二回目 太郎", password: "second-pass-2222" };
    const third = { name: "三回目 太郎", password: "third-pass-3333" };
    const last = { name: "四回目 太郎", password: "last-pass-4444" };
    const inputs = [first, second, third, last];
    const attempt = (input: typeof first) =>
      invite({ inviteToken: org.inviteToken, email, ...input });
    // 例外の文に入力の値を入れておき、文がログにも応答にも出ないことを見る
    const failure = () =>
      Object.assign(new Error([email, ...inputs.flatMap((i) => [i.name, i.password])].join(" ")), {
        code: "auth/internal-error",
      });

    // 1 回目: 利用者を作ったあと、クレームで失敗する
    vi.spyOn(adminAuth(), "setCustomUserClaims").mockRejectedValueOnce(failure());
    const failedFirst = await attempt(first);
    const { uid } = await adminAuth().getUserByEmail(email);
    // 2 回目: 回復で、パスワードとお名前を書き換えるところで失敗する
    vi.spyOn(adminAuth(), "updateUser").mockRejectedValueOnce(failure());
    const failedSecond = await attempt(second);
    // 3 回目: 回復で、書き換えたあと、クレームで失敗する
    vi.spyOn(adminAuth(), "setCustomUserClaims").mockRejectedValueOnce(failure());
    const failedThird = await attempt(third);

    for (const res of [failedFirst, failedSecond, failedThird]) {
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        error: { code: "INTERNAL_ERROR", message: "サーバ内部でエラーが発生しました", details: {} },
      });
    }
    const errorFields = { errorName: "Error", errorCode: "auth/internal-error" };
    expect(jsonLines(lines, "invite.create_failed").map((l) => stableLog(l, failedFirst))).toEqual([
      {
        level: "error",
        message: "invite.create_failed",
        organizationId: org.organizationId,
        ...errorFields,
      },
    ]);
    const completeFailed = jsonLines(lines, "invite.complete_failed");
    expect(completeFailed).toHaveLength(2);
    for (const [i, res] of [failedSecond, failedThird].entries()) {
      expect(stableLog(completeFailed[i]!, res)).toEqual({
        level: "error",
        message: "invite.complete_failed",
        uid,
        ...errorFields,
      });
    }
    // まだ管理者になっていない
    expect((await adminAuth().getUser(uid)).customClaims ?? {}).toEqual({});
    expect(await getDocForTest(COLLECTIONS.adminUsers, uid)).toBeNull();
    expect(await signupLogs(uid)).toHaveLength(0);

    expect((await attempt(last)).status).toBe(200);
    expect((await adminAuth().getUser(uid)).displayName).toBe(last.name);
    expect(await getDocForTest(COLLECTIONS.adminUsers, uid)).toMatchObject({
      displayName: last.name,
    });
    expect(await signupLogs(uid)).toHaveLength(1);
    for (const { password } of [first, second, third]) {
      await expect(signInWithPassword(email, password), password).rejects.toThrow();
    }
    await expect(signInWithPassword(email, last.password)).resolves.toBeTruthy();

    const passwords = inputs.map((i) => i.password);
    const log = lines.join("\n");
    for (const value of [email, org.inviteToken, ...passwords, ...inputs.map((i) => i.name)]) {
      expect(log).not.toContain(value);
    }
    const documents = await allDocuments();
    for (const value of [email, ...passwords]) expect(documents).not.toContain(value);
  });

  it("断ったとき（規則に合わないパスワードの 422・使えないトークンの 404・登録済みのメールの 409）も、ログに値が出ない", async () => {
    const input = {
      inviteToken: org.inviteToken,
      name: "見本 花子",
      email: uniqueEmail("refused"),
      password: PASSWORD,
    };
    expect((await invite(input)).status).toBe(200);
    const lines = captureConsole();
    const weak = { ...input, password: "weak-password-only-letters" };
    const unknown = { ...input, inviteToken: "B".repeat(43) };
    expect((await invite(weak)).status).toBe(422);
    expect((await invite(unknown)).status).toBe(404);
    expect((await invite(input)).status).toBe(409);
    expect(jsonLines(lines, "request.error")).toHaveLength(3); // 3 つの要求のログを見ている
    const log = lines.join("\n");
    for (const value of [input, weak, unknown].flatMap((body) => Object.values(body))) {
      expect(log).not.toContain(value);
    }
  });

  it("クレーム・文書・監査ログを書く completeAdminAccount は、パスワードを持つ値を型で受け取らない（落ちるのは型検査。実行では何も確かめない）", () => {
    type Input = Parameters<typeof completeAdminAccount>[0];
    type WithUid<T> = T & { readonly uid: string };
    expectTypeOf<WithUid<Omit<CreateAdminAccountInput, "password">>>().toExtend<Input>();
    expectTypeOf<WithUid<CreateAdminAccountInput>>().not.toExtend<Input>();
  });
});
