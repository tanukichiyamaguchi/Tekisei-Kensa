// M7-misc-22 PATCH /admin/me（I-34 の改め。11-8 §3.8）、M7-misc-21 GET /admin/me の links と招待リンクの作り直し（I-39 の改め。
// 11-8 §3.7・§3.9）、04 §10 (9) 管理者一覧（04 §5.1・§5.2・§5.11）
import { FieldValue } from "firebase-admin/firestore";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET as listAdminUsersRoute } from "@/app/api/v1/admin/admin-users/route";
import { GET as getMeRoute, PATCH as patchMeRoute } from "@/app/api/v1/admin/me/route";
import { POST as rotateInviteRoute } from "@/app/api/v1/admin/organization/invite-token/route";
import { hashInviteToken } from "@/lib/auth/invite-token";
import { COLLECTIONS } from "@/lib/db/collections";
import { adminAuth, adminFirestore } from "@/lib/firebase/admin";
import type {
  AdminUserListDto,
  InviteRotatedDto,
  MeDto,
  MeUpdatedDto,
} from "@/lib/services/dto/admin";

import { signInWithPassword, waitForNextSecond } from "../helpers/emulator";
import {
  createAdmin,
  createOrganizationWithOwner,
  loginAs,
  meta,
  TEST_PASSWORD,
  uniqueEmail,
  type TestAdmin,
} from "../helpers/fixtures";
import { getDocForTest, listDocs, writeDocForTest } from "../helpers/firestore";
import { callRoute, errorCode, setCookieLine } from "../helpers/routes";

const getMe = (cookieHeader: string) =>
  callRoute(getMeRoute, { method: "GET", url: "/api/v1/admin/me", cookieHeader });

const patchMe = (admin: TestAdmin, body: unknown) =>
  callRoute(patchMeRoute, {
    method: "PATCH",
    url: "/api/v1/admin/me",
    body,
    cookieHeader: admin.cookieHeader,
  });

const rotateInvite = (cookieHeader: string) =>
  callRoute(rotateInviteRoute, {
    method: "POST",
    url: "/api/v1/admin/organization/invite-token",
    headers: { "x-forwarded-for": meta.ipAddress, "user-agent": meta.userAgent },
    cookieHeader,
  });

/** 403 ROLE_REQUIRED と、責任者の権限が要ることの文（K-19。11-8 §3.13） */
async function expectRoleRequired(res: Response) {
  expect(res.status).toBe(403);
  expect(await res.json()).toEqual({
    error: { code: "ROLE_REQUIRED", message: "この操作には責任者の権限が必要です", details: {} },
  });
}

/** 422 VALIDATION_ERROR で、断った理由が 1 件だけ（欄 path と文。欄によらないときは path が空） */
async function expectValidationError(res: Response, path: string, message: string) {
  expect(res.status).toBe(422);
  expect(await res.json()).toEqual({
    error: {
      code: "VALIDATION_ERROR",
      message: "入力内容に誤りがあります",
      details: { issues: [{ path, message }] },
    },
  });
}

const accountUpdateLogs = async (uid: string) =>
  (await listDocs(COLLECTIONS.auditLogs)).filter(
    (d) => d.data.action === "account.update" && d.data.actorUid === uid,
  );

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("M7-misc-22 PATCH /admin/me（I-34 の改め）", () => {
  it("(a) reauthIdToken なしのメール変更は 422 VALIDATION_ERROR", async () => {
    const { owner } = await createOrganizationWithOwner("アカウント歯科 a");
    const res = await patchMe(owner, { email: uniqueEmail("new") });
    await expectValidationError(res, "reauthIdToken", "現在のパスワードで再認証してください");
    expect((await adminAuth().getUser(owner.uid)).email).toBe(owner.email);
  });

  it("(b) 別ユーザーの ID トークンは 422 CURRENT_PASSWORD_MISMATCH", async () => {
    const { org, owner } = await createOrganizationWithOwner("アカウント歯科 b");
    const other = await createAdmin(org, "admin");
    const reauthIdToken = await signInWithPassword(other.email, TEST_PASSWORD);
    const res = await patchMe(owner, { email: uniqueEmail("new"), reauthIdToken });
    expect(res.status).toBe(422);
    expect(await errorCode(res)).toBe("CURRENT_PASSWORD_MISMATCH");
    expect((await adminAuth().getUser(owner.uid)).email).toBe(owner.email);
  });

  it("(c) auth_time が 5 分より前の ID トークンは 422 CURRENT_PASSWORD_MISMATCH", async () => {
    const { owner } = await createOrganizationWithOwner("アカウント歯科 c");
    const reauthIdToken = await signInWithPassword(owner.email, TEST_PASSWORD);
    // 時計を 6 分進める（ID トークンの exp は 1 時間後、セッション Cookie は 7 日のため、どちらも期限切れにはならない）
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(Date.now() + 6 * 60 * 1000);
    const res = await patchMe(owner, { email: uniqueEmail("new"), reauthIdToken });
    expect(res.status).toBe(422);
    expect(await errorCode(res)).toBe("CURRENT_PASSWORD_MISMATCH");
    expect((await adminAuth().getUser(owner.uid)).email).toBe(owner.email);
  });

  it("壊れた ID トークンも 422 CURRENT_PASSWORD_MISMATCH（401 にしない）", async () => {
    const { owner } = await createOrganizationWithOwner("アカウント歯科 壊れ");
    const res = await patchMe(owner, { email: uniqueEmail("new"), reauthIdToken: "a.b.c" });
    expect(res.status).toBe(422);
    expect(await errorCode(res)).toBe("CURRENT_PASSWORD_MISMATCH");
    expect((await adminAuth().getUser(owner.uid)).email).toBe(owner.email);
  });

  it("(d) 正しい reauthIdToken でメール変更 → 200・reloginRequired・全セッションの失効（監査ログを書いたあと）・Cookie 削除・旧 Cookie は 401", async () => {
    const { owner } = await createOrganizationWithOwner("アカウント歯科 d");
    const newEmail = uniqueEmail("changed");
    const reauthIdToken = await signInWithPassword(owner.email, TEST_PASSWORD);
    await waitForNextSecond();
    // サーバが全セッションを失効させたことは、呼び出しで見る。Auth Emulator はメールアドレスが変わるだけで前のログインを無効にする
    // ので、下の旧 Cookie の 401 だけでは見分けられない
    const auth = adminAuth();
    const revokeRefreshTokens = auth.revokeRefreshTokens.bind(auth);
    /** 失効させたときに、もう書いてあった監査ログの数（失効より前に書く。04 §5.1） */
    const logsAtRevoke: number[] = [];
    const revoke = vi.spyOn(auth, "revokeRefreshTokens").mockImplementation(async (uid) => {
      logsAtRevoke.push((await accountUpdateLogs(uid)).length);
      await revokeRefreshTokens(uid);
    });
    const res = await patchMe(owner, { email: newEmail, reauthIdToken });
    expect(res.status).toBe(200);
    expect(revoke.mock.calls).toEqual([[owner.uid]]);
    expect(logsAtRevoke).toEqual([1]);
    const body = (await res.json()) as MeUpdatedDto;
    expect(body.reloginRequired).toBe(true);
    expect(body.email).toBe(newEmail);
    const cookie = setCookieLine(res, "admin_session");
    expect(cookie).not.toBeNull();
    expect(cookie).toMatch(/^admin_session=;/);
    expect(cookie).toMatch(/Max-Age=0/i);

    const stale = await getMe(owner.cookieHeader);
    expect(stale.status).toBe(401);
    expect(await errorCode(stale)).toBe("UNAUTHENTICATED");

    expect((await adminAuth().getUser(owner.uid)).email).toBe(newEmail);
    const doc = await getDocForTest<Record<string, unknown>>(COLLECTIONS.adminUsers, owner.uid);
    expect(doc).not.toHaveProperty("email");
    expect(JSON.stringify(doc)).not.toContain(newEmail);

    // 新しいメールアドレスでログインし直せる
    const relogin = await getMe(await loginAs(newEmail));
    expect(relogin.status).toBe(200);
    expect(((await relogin.json()) as MeDto).email).toBe(newEmail);

    const [log] = await accountUpdateLogs(owner.uid);
    expect(log!.data.details).toEqual({ fields: ["email"] });
    expect(JSON.stringify(log!.data)).not.toContain(newEmail);
  });

  it("(e) password は受け付けない: password だけでは、正しい reauthIdToken があっても 422「変更する項目がありません」。お名前と一緒に送っても、お名前だけが変わる。どちらも、前のパスワードでログインできるままで、Cookie も使えるまま", async () => {
    const { owner } = await createOrganizationWithOwner("アカウント歯科 e");
    const password = "changed-pass-5678";
    const reauthIdToken = await signInWithPassword(owner.email, TEST_PASSWORD);
    await waitForNextSecond();
    for (const body of [{ password }, { password, reauthIdToken }]) {
      await expectValidationError(await patchMe(owner, body), "", "変更する項目がありません");
    }
    expect(await accountUpdateLogs(owner.uid)).toHaveLength(0);
    const named = await patchMe(owner, { name: "見本 花子", password, reauthIdToken });
    expect(named.status).toBe(200);
    expect((await named.json()) as MeUpdatedDto).toMatchObject({
      name: "見本 花子",
      reloginRequired: false,
    });
    expect((await accountUpdateLogs(owner.uid)).map((log) => log.data.details)).toEqual([
      { fields: ["name"] },
    ]);

    await expect(signInWithPassword(owner.email, password)).rejects.toThrow();
    await expect(signInWithPassword(owner.email, TEST_PASSWORD)).resolves.toBeTruthy();
    expect((await getMe(owner.cookieHeader)).status).toBe(200);
  });

  it("(f) name だけの変更は adminUsers.displayName に反映し reloginRequired: false、Cookie はそのまま", async () => {
    const { owner } = await createOrganizationWithOwner("アカウント歯科 f");
    const res = await patchMe(owner, { name: "  新しい 氏名  " });
    expect(res.status).toBe(200);
    const body = (await res.json()) as MeUpdatedDto;
    expect(body.reloginRequired).toBe(false);
    expect(body.name).toBe("新しい 氏名");
    expect(setCookieLine(res, "admin_session")).toBeNull();
    const doc = await getDocForTest<{ displayName: string }>(COLLECTIONS.adminUsers, owner.uid);
    expect(doc!.displayName).toBe("新しい 氏名");
    expect((await adminAuth().getUser(owner.uid)).displayName).toBe("新しい 氏名");
    expect((await getMe(owner.cookieHeader)).status).toBe(200);
    const [log] = await accountUpdateLogs(owner.uid);
    expect(log!.data.details).toEqual({ fields: ["name"] });
  });

  it("既に使われているメールアドレスは 409 EMAIL_ALREADY_REGISTERED で、氏名も変わらない", async () => {
    const { org, owner } = await createOrganizationWithOwner("アカウント歯科 重複");
    const other = await createAdmin(org, "admin");
    const before = await getDocForTest<{ displayName: string }>(COLLECTIONS.adminUsers, owner.uid);
    const reauthIdToken = await signInWithPassword(owner.email, TEST_PASSWORD);
    const res = await patchMe(owner, { name: "変更しない", email: other.email, reauthIdToken });
    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe("EMAIL_ALREADY_REGISTERED");
    const after = await getDocForTest<{ displayName: string }>(COLLECTIONS.adminUsers, owner.uid);
    expect(after!.displayName).toBe(before!.displayName);
    expect(await accountUpdateLogs(owner.uid)).toHaveLength(0);
    expect((await getMe(owner.cookieHeader)).status).toBe(200);
  });

  it("入力の不正（項目なし・空白だけの氏名・101 文字の氏名・メール形式）は 422 で、欄（path）と文を返す", async () => {
    const { owner } = await createOrganizationWithOwner("アカウント歯科 検証");
    for (const [body, path, message] of [
      [{}, "", "変更する項目がありません"],
      [{ name: "   " }, "name", "必須項目です"],
      [{ name: "あ".repeat(101) }, "name", "100 文字以内で入力してください"],
      [
        { email: "not-an-email", reauthIdToken: "x" },
        "email",
        "メールアドレスの形式が正しくありません",
      ],
    ] as const) {
      await expectValidationError(await patchMe(owner, body), path, message);
    }
  });
});

describe("M7-misc-21 GET /admin/me の links と招待リンクの作り直し（I-39 の改め）", () => {
  const base = process.env.NEXT_PUBLIC_APP_BASE_URL;
  const adminInviteOf = async (cookieHeader: string) =>
    ((await (await getMe(cookieHeader)).json()) as MeDto).links.adminInvite;

  it("links は NEXT_PUBLIC_APP_BASE_URL 基準の 3 つだけ（adminInviteIssuedAt は無い）。adminInvite は組織の招待トークンのリンクで、owner・admin・super_admin に同じものを no-store で返す", async () => {
    const { org, owner } = await createOrganizationWithOwner("リンク歯科");
    const orgDoc = await getDocForTest<{ inviteToken: string }>(
      COLLECTIONS.organizations,
      org.organizationId,
    );
    expect(orgDoc!.inviteToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    for (const [role, admin] of [
      ["owner", owner],
      ["admin", await createAdmin(org, "admin")],
      ["super_admin", await createAdmin(org, "super_admin")],
    ] as const) {
      const res = await getMe(admin.cookieHeader);
      expect(res.status, role).toBe(200);
      expect(res.headers.get("Cache-Control"), role).toBe("no-store");
      const me = (await res.json()) as MeDto;
      expect(me.links, role).toEqual({
        applicant: `${base}/exam?q=${org.organizationId}&p=user`,
        executive: `${base}/exam?q=${org.organizationId}&p=executives`,
        adminInvite: `${base}/admin/signup?q=${orgDoc!.inviteToken}`,
      });
      expect(me).toMatchObject({
        adminUserId: admin.uid,
        email: admin.email,
        role,
        canViewExecutives: role !== "admin",
        organization: { organizationId: org.organizationId, name: "リンク歯科" },
      });
    }
  });

  it("招待トークンの平文が無い組織（例外的な直接書き込み: M7 より前の形にするため inviteToken を消す）は、adminInvite が null。責任者が作り直すと、その組織の管理者に新しいリンクが出る", async () => {
    const { org, owner } = await createOrganizationWithOwner("移行前サロン");
    const admin = await createAdmin(org, "admin");
    await writeDocForTest(COLLECTIONS.organizations, org.organizationId, {
      inviteToken: FieldValue.delete(),
    });
    expect(await adminInviteOf(owner.cookieHeader)).toBeNull();
    expect(await adminInviteOf(admin.cookieHeader)).toBeNull();

    const { adminInvite } = (await (
      await rotateInvite(owner.cookieHeader)
    ).json()) as InviteRotatedDto;
    expect(adminInvite).toMatch(/\/admin\/signup\?q=[A-Za-z0-9_-]{43}$/);
    expect(await adminInviteOf(owner.cookieHeader)).toBe(adminInvite);
    expect(await adminInviteOf(admin.cookieHeader)).toBe(adminInvite);
  });

  it("owner の作り直しは 200 で adminInvite と rotatedAt を返し、平文とハッシュを置き換えて監査ログを書く。平文は organizations.inviteToken にだけあり、以後の GET /me は全員に新しいリンクを返す", async () => {
    const { org, owner } = await createOrganizationWithOwner("再発行歯科");
    const admin = await createAdmin(org, "admin");
    const before = await adminInviteOf(owner.cookieHeader);
    const res = await rotateInvite(owner.cookieHeader);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as InviteRotatedDto;
    const match = new RegExp(`^${base}/admin/signup\\?q=([A-Za-z0-9_-]{43})$`).exec(
      body.adminInvite,
    );
    expect(match).not.toBeNull();
    const token = match![1]!;
    expect(token).not.toBe(org.inviteToken);

    const orgDoc = await getDocForTest<{
      inviteToken: string;
      inviteTokenHash: string;
      inviteTokenIssuedAt: { toDate(): Date };
    }>(COLLECTIONS.organizations, org.organizationId);
    expect(orgDoc!.inviteToken).toBe(token);
    expect(orgDoc!.inviteTokenHash).toBe(hashInviteToken(token));
    expect(body.rotatedAt).toBe(orgDoc!.inviteTokenIssuedAt.toDate().toISOString());

    const logs = (await listDocs(COLLECTIONS.auditLogs)).filter(
      (d) =>
        d.data.action === "organization.rotate_invite_token" &&
        d.data.organizationId === org.organizationId,
    );
    expect(logs).toHaveLength(1);
    expect(logs[0]!.data).toMatchObject({
      actorKind: "admin",
      actorUid: owner.uid,
      actorRole: "owner",
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    expect(logs[0]!.data.details).toEqual({});

    // 平文は organizations.inviteToken にだけ保存し（K-30。11-8 §3.2）、ほかの文書（監査ログを含む）には無い
    for (const collection of await adminFirestore().listCollections()) {
      const snap = await collection.get();
      for (const doc of snap.docs) {
        const data = doc.data();
        if (collection.id === COLLECTIONS.organizations && doc.id === org.organizationId) {
          const { inviteToken, ...rest } = data;
          expect(inviteToken).toBe(token);
          expect(JSON.stringify(rest)).not.toContain(token);
        } else {
          expect(JSON.stringify(data)).not.toContain(token);
        }
      }
    }

    // 作り直したあとの GET /me は、作り直した責任者にも、ほかの管理者にも新しいリンクを返す
    expect(before).toBe(`${base}/admin/signup?q=${org.inviteToken}`);
    for (const who of [owner, admin]) {
      expect(await adminInviteOf(who.cookieHeader)).toBe(body.adminInvite);
    }
  });

  it("PATCH /me の応答にも同じリンクが no-store で入る。GET /me・PATCH /me・作り直しのログには招待トークンが出ない（K-17）", async () => {
    const { org, owner } = await createOrganizationWithOwner("ログ確認サロン");
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => undefined),
    );
    expect((await getMe(owner.cookieHeader)).status).toBe(200);
    const patched = await patchMe(owner, { name: "見本 花子" });
    expect(patched.headers.get("Cache-Control")).toBe("no-store");
    expect(((await patched.json()) as MeUpdatedDto).links.adminInvite).toBe(
      `${base}/admin/signup?q=${org.inviteToken}`,
    );
    const rotated = (await (await rotateInvite(owner.cookieHeader)).json()) as InviteRotatedDto;
    const output = JSON.stringify(spies.map((spy) => spy.mock.calls));
    expect(output.match(/request\.end/g)).toHaveLength(3); // 3 つの要求のログを見ている
    for (const token of [org.inviteToken, new URL(rotated.adminInvite).searchParams.get("q")!]) {
      expect(output).not.toContain(token);
    }
  });

  it("admin の作り直しは 403 ROLE_REQUIRED（文は「責任者の権限」）で、リンクもハッシュも変わらない", async () => {
    const { org } = await createOrganizationWithOwner("再発行権限歯科");
    const admin = await createAdmin(org, "admin");
    const before = await getDocForTest(COLLECTIONS.organizations, org.organizationId);
    await expectRoleRequired(await rotateInvite(admin.cookieHeader));
    expect(await getDocForTest(COLLECTIONS.organizations, org.organizationId)).toEqual(before);
  });
});

describe("GET /admin/admin-users（04 §5.11、§10 (9)）", () => {
  it("admin は 403 ROLE_REQUIRED、owner は削除済みを除く同一組織の全員を email 付きで返す", async () => {
    const { org, owner } = await createOrganizationWithOwner("管理者一覧歯科");
    const admin = await createAdmin(org, "admin", "一般 管理者");
    const removed = await createAdmin(org, "admin", "削除済み 管理者");
    // 例外的な直接書き込み: 管理者の削除 API は無い（運用スクリプトで行う）ため、deletedAt を直接設定する
    await writeDocForTest(COLLECTIONS.adminUsers, removed.uid, {
      deletedAt: new Date(),
    });
    await createOrganizationWithOwner("別組織歯科");

    const forbidden = await callRoute(listAdminUsersRoute, {
      method: "GET",
      url: "/api/v1/admin/admin-users",
      cookieHeader: admin.cookieHeader,
    });
    await expectRoleRequired(forbidden);

    const res = await callRoute(listAdminUsersRoute, {
      method: "GET",
      url: "/api/v1/admin/admin-users",
      cookieHeader: owner.cookieHeader,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as AdminUserListDto;
    expect(body.total).toBe(2);
    expect(body.items.map((i) => [i.adminUserId, i.email, i.role, i.isSuspended])).toEqual([
      [owner.uid, owner.email, "owner", false],
      [admin.uid, admin.email, "admin", false],
    ]);
    expect(body.items[1]!.name).toBe("一般 管理者");
  });
});
