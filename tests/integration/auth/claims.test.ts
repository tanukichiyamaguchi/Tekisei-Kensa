// I-05（クレーム不備）、I-06（adminUsers 文書なし・クレーム不一致）、adminUsers の停止・削除の即時反映（04 §2.5.1、02 §9.2）と、
// M7-misc-23 組織の停止（責任者の全員停止。11-8 §2.7.1・§3.6）、AdminContext.dismissedAnnouncements（11-8 §3.6）
import { Timestamp } from "firebase-admin/firestore";
import { beforeAll, describe, expect, it } from "vitest";

import { GET as getMe } from "@/app/api/v1/admin/me/route";
import {
  completeAdminAccount,
  deleteAdminAccount,
  setAdminSuspended,
} from "@/lib/auth/admin-accounts";
import { requireAdmin } from "@/lib/auth/admin-context";
import {
  createAdminUser,
  isAlreadyExistsError,
  markAnnouncementDismissed,
} from "@/lib/db/repositories/admin-users-repository";
import { adminAuth } from "@/lib/firebase/admin";

import {
  createAdmin,
  createOrganizationWithOwner,
  createTestOrganization,
  loginAs,
  TEST_PASSWORD,
  uniqueEmail,
  type TestOrganization,
} from "../helpers/fixtures";
import { countDocs, getDocForTest, writeDocForTest } from "../helpers/firestore";
import { callRoute, errorCode } from "../helpers/routes";

const callMe = (cookieHeader: string) =>
  callRoute(getMe, { method: "GET", url: "/api/v1/admin/me", cookieHeader });

async function expectForbidden(cookieHeader: string, code: string) {
  const res = await callMe(cookieHeader);
  expect(res.status).toBe(403);
  expect(await errorCode(res)).toBe(code);
}

/** Admin SDK で Auth ユーザーだけを作り（任意のクレーム）、POST /auth/session で Cookie を得る（D04-54: クレームは検査しない） */
async function cookieForRawUser(
  claims: Record<string, unknown> | null,
): Promise<{ uid: string; cookieHeader: string }> {
  const email = uniqueEmail("raw");
  const user = await adminAuth().createUser({
    email,
    password: TEST_PASSWORD,
    emailVerified: true,
  });
  if (claims) await adminAuth().setCustomUserClaims(user.uid, claims);
  return { uid: user.uid, cookieHeader: await loginAs(email) };
}

let org: TestOrganization;

beforeAll(async () => {
  ({ org } = await createOrganizationWithOwner("クレームテスト歯科"));
});

describe("I-05 クレーム不備は 403 ADMIN_NOT_REGISTERED", () => {
  it.each<[string, (organizationId: string) => Record<string, unknown> | null]>([
    ["クレームなし", () => null],
    ["organizationId なし", () => ({ role: "owner" })],
    ["role が 3 値以外", (organizationId) => ({ organizationId, role: "manager" })],
    ["organizationId の形式不正", () => ({ organizationId: "a/b", role: "owner" })],
  ])("%s", async (_, claims) => {
    const { cookieHeader } = await cookieForRawUser(claims(org.organizationId));
    await expectForbidden(cookieHeader, "ADMIN_NOT_REGISTERED");
  });
});

describe("I-06 adminUsers 文書なし・クレーム不一致", () => {
  it("正しいクレームがあっても adminUsers 文書が無ければ 403（監査ログは書かない）", async () => {
    const { cookieHeader } = await cookieForRawUser({
      organizationId: org.organizationId,
      role: "admin",
    });
    await expectForbidden(cookieHeader, "ADMIN_NOT_REGISTERED");
    expect(await countDocs("auditLogs", [["action", "==", "admin.claims_mismatch"]])).toBe(0);
  });

  it("文書の role がクレームと異なる（例外書き込み）→ 403 + admin.claims_mismatch 1 件", async () => {
    const admin = await createAdmin(org, "admin");
    await writeDocForTest("adminUsers", admin.uid, { role: "owner" });
    await expectForbidden(admin.cookieHeader, "ADMIN_NOT_REGISTERED");
    expect(
      await countDocs("auditLogs", [
        ["action", "==", "admin.claims_mismatch"],
        ["targetId", "==", admin.uid],
        ["actorKind", "==", "system"],
      ]),
    ).toBe(1);
  });

  it("文書の organizationId がクレームと異なる（例外書き込み）→ 403 + admin.claims_mismatch 1 件", async () => {
    const other = await createTestOrganization("別組織");
    const admin = await createAdmin(org, "admin");
    await writeDocForTest("adminUsers", admin.uid, { organizationId: other.organizationId });
    await expectForbidden(admin.cookieHeader, "ADMIN_NOT_REGISTERED");
    expect(
      await countDocs("auditLogs", [
        ["action", "==", "admin.claims_mismatch"],
        ["targetId", "==", admin.uid],
      ]),
    ).toBe(1);
  });
});

describe("adminUsers の停止・削除・組織の削除は Cookie が有効でも即時に 403 ADMIN_SUSPENDED", () => {
  it("isSuspended == true（文書のみ。Auth は有効なまま）", async () => {
    const admin = await createAdmin(org, "admin");
    expect((await callMe(admin.cookieHeader)).status).toBe(200);
    await writeDocForTest("adminUsers", admin.uid, { isSuspended: true });
    await expectForbidden(admin.cookieHeader, "ADMIN_SUSPENDED");
  });

  it("deletedAt が設定済み（文書のみ）", async () => {
    const admin = await createAdmin(org, "admin");
    await writeDocForTest("adminUsers", admin.uid, { deletedAt: Timestamp.now() });
    await expectForbidden(admin.cookieHeader, "ADMIN_SUSPENDED");
  });

  it("所属組織が論理削除済み（GET /me）", async () => {
    const { org: doomed, owner } = await createOrganizationWithOwner("削除予定歯科");
    await writeDocForTest("organizations", doomed.organizationId, { deletedAt: Timestamp.now() });
    await expectForbidden(owner.cookieHeader, "ADMIN_SUSPENDED");
  });
});

// 共用の org の責任者は止めず、組み合わせごとに組織を作る。停止と解除は本番と同じ setAdminSuspended（Auth の無効化・失効・文書・
// 監査ログ）で行う。責任者本人を組織の判定から外す（クエリを省く）ことは、結合では見分けられない（有効な責任者は自分が有効な責任者に
// 入り、停止した責任者は本人の停止で止まる）ため、単体（tests/unit/auth/admin-context.test.ts）で確かめる
describe("M7-misc-23 組織の停止（責任者の全員停止。11-8 §2.7.1・§3.6）", () => {
  it("責任者 1 人を停止 → 同じ組織の admin・super_admin は 403 ADMIN_SUSPENDED、停止した責任者本人は 401（Auth の無効化と失効）。別の組織の admin は 200", async () => {
    const { org: stopped, owner } = await createOrganizationWithOwner("停止テスト組織");
    const admin = await createAdmin(stopped, "admin");
    const superAdmin = await createAdmin(stopped, "super_admin");
    const { org: other } = await createOrganizationWithOwner("別のテスト組織");
    const otherAdmin = await createAdmin(other, "admin");
    expect((await callMe(admin.cookieHeader)).status).toBe(200);
    expect((await callMe(superAdmin.cookieHeader)).status).toBe(200);

    await setAdminSuspended({ uid: owner.uid, isSuspended: true });
    await expectForbidden(admin.cookieHeader, "ADMIN_SUSPENDED");
    await expectForbidden(superAdmin.cookieHeader, "ADMIN_SUSPENDED");
    const ownerRes = await callMe(owner.cookieHeader);
    expect(ownerRes.status).toBe(401);
    expect(await errorCode(ownerRes)).toBe("UNAUTHENTICATED");
    expect((await callMe(otherAdmin.cookieHeader)).status).toBe(200);
  });

  it("責任者 2 人のうち 1 人だけ停止 → admin と停止していない責任者は 200。2 人とも停止 → admin は 403 ADMIN_SUSPENDED", async () => {
    const { org: twoOwners, owner: first } = await createOrganizationWithOwner("停止テスト組織");
    const second = await createAdmin(twoOwners, "owner");
    const admin = await createAdmin(twoOwners, "admin");

    await setAdminSuspended({ uid: first.uid, isSuspended: true });
    expect((await callMe(admin.cookieHeader)).status).toBe(200);
    expect((await callMe(second.cookieHeader)).status).toBe(200);

    await setAdminSuspended({ uid: second.uid, isSuspended: true });
    await expectForbidden(admin.cookieHeader, "ADMIN_SUSPENDED");
  });

  it("有効な責任者が 0 人の組織は止めない（停止中のただ 1 人の責任者を論理削除すると、admin は 200 に戻る）", async () => {
    const { org: noOwner, owner } = await createOrganizationWithOwner("停止テスト組織");
    const admin = await createAdmin(noOwner, "admin");
    await setAdminSuspended({ uid: owner.uid, isSuspended: true });
    await expectForbidden(admin.cookieHeader, "ADMIN_SUSPENDED");

    await deleteAdminAccount({ uid: owner.uid });
    expect((await callMe(admin.cookieHeader)).status).toBe(200);
  });

  it("責任者の停止を解く → 同じ admin の Cookie ですぐ 200（admin のログインは無効にしていない）", async () => {
    const { org: resumed, owner } = await createOrganizationWithOwner("停止テスト組織");
    const admin = await createAdmin(resumed, "admin");
    await setAdminSuspended({ uid: owner.uid, isSuspended: true });
    await expectForbidden(admin.cookieHeader, "ADMIN_SUSPENDED");

    await setAdminSuspended({ uid: owner.uid, isSuspended: false });
    expect((await callMe(admin.cookieHeader)).status).toBe(200);
  });
});

describe("（ID なし）AdminContext.dismissedAnnouncements（11-8 §3.6）", () => {
  it("作った直後は空、markAnnouncementDismissed のあとはそのキーだけを含む（adminUsers の文書から作る）", async () => {
    const admin = await createAdmin(org, "admin");
    const dismissedOf = async () => {
      const ctx = await requireAdmin(
        new Request("http://localhost/api/v1/admin/me", {
          headers: { cookie: admin.cookieHeader },
        }),
      );
      return [...ctx.dismissedAnnouncements];
    };
    expect(await dismissedOf()).toEqual([]);
    await markAnnouncementDismissed(admin.uid, "employment_analysis");
    expect(await dismissedOf()).toEqual(["employment_analysis"]);
  });
});

describe("adminUsers の作成は create()（09 §6.4 の 21）", () => {
  it("既存文書への create() は ALREADY_EXISTS で拒否され、completeAdminAccount の再実行は成功扱い（冪等）", async () => {
    const admin = await createAdmin(org, "admin", "最初の名前");
    const error = await createAdminUser({
      uid: admin.uid,
      organizationId: org.organizationId,
      role: "owner",
      displayName: "上書きされない",
    }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(isAlreadyExistsError(error)).toBe(true);
    await completeAdminAccount({
      uid: admin.uid,
      displayName: "上書きされない",
      organizationId: org.organizationId,
      role: "admin",
      actorKind: "system",
    });
    expect(await getDocForTest("adminUsers", admin.uid)).toMatchObject({
      role: "admin",
      displayName: "最初の名前",
    });
  });
});
