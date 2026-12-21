// M7-misc-23 の単体の分（11-8 §3.6・§5.2。lib/auth/admin-context.ts の requireAdmin）: 責任者は本人の停止だけで判定して組織の
// 有効な責任者（Q-M7-2）を読まず、admin・super_admin は要求ごとに組織の ID で 1 回だけ読むこと。あわせて AdminContext の
// dismissedAnnouncements（11-8 §3.6）。セッション Cookie の検証・adminUsers の読み取り・監査ログを差し替える（Firestore と Auth には
// 接続しない。組織の停止の各場合を Emulator で確かめるのは tests/integration/auth/claims.test.ts）
import type { DecodedIdToken } from "firebase-admin/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireAdmin } from "@/lib/auth/admin-context";
import * as sessionCookie from "@/lib/auth/session-cookie";
import type { AdminUser } from "@/lib/db/domain";
import * as adminUsersRepository from "@/lib/db/repositories/admin-users-repository";
import type { AdminRole, AnnouncementKey } from "@/lib/db/types";
import * as audit from "@/lib/services/audit";
import { ApiError } from "@/lib/services/errors";

// Cookie の名前と検証、adminUsers の文書と組織の有効な責任者の読み取り、監査ログの書き込みを差し替える（ほかの関数は元のまま）
vi.mock("@/lib/auth/session-cookie", async (importOriginal) => {
  const mod = await importOriginal<typeof sessionCookie>();
  return { ...mod, sessionCookieName: () => "admin_session", verifyAdminSessionCookie: vi.fn() };
});
vi.mock("@/lib/db/repositories/admin-users-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof adminUsersRepository>();
  return { ...mod, getAdminUser: vi.fn(), listActiveOwners: vi.fn() };
});
vi.mock("@/lib/services/audit", async (importOriginal) => {
  const mod = await importOriginal<typeof audit>();
  return { ...mod, writeAuditLog: vi.fn() };
});

const verifyAdminSessionCookie = vi.mocked(sessionCookie.verifyAdminSessionCookie);
const getAdminUser = vi.mocked(adminUsersRepository.getAdminUser);
const listActiveOwners = vi.mocked(adminUsersRepository.listActiveOwners);
const writeAuditLog = vi.mocked(audit.writeAuditLog);

const ORGANIZATION_ID = "org1";
const NOW = new Date("2026-12-01T00:00:00Z");

/** adminUsers の文書（読み取りの形。11-8 §3.14） */
function adminUserOf(
  uid: string,
  role: AdminRole,
  overrides: Partial<Pick<AdminUser, "isSuspended" | "deletedAt" | "dismissedAnnouncements">> = {},
): AdminUser {
  return {
    id: uid,
    organizationId: ORGANIZATION_ID,
    role,
    displayName: "テストテスト 管理者",
    isSuspended: false,
    dismissedAnnouncements: new Map(),
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

/** ログイン中の管理者を決める: 検証済みのセッション Cookie の中身（クレームは文書と同じ組織・役割）と、その uid の文書 */
function signIn(user: AdminUser): void {
  verifyAdminSessionCookie.mockResolvedValue({
    uid: user.id,
    email: `${user.id}@example.com`,
    organizationId: user.organizationId,
    role: user.role,
  } as unknown as DecodedIdToken);
  getAdminUser.mockImplementation(async (uid) => (uid === user.id ? user : null));
}

const callRequireAdmin = () =>
  requireAdmin(
    new Request("http://localhost/api/v1/admin/me", { headers: { cookie: "admin_session=x" } }),
  );

/** 例外の ApiError の状態とコード */
async function apiErrorOf(promise: Promise<unknown>): Promise<{ status: number; code: string }> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return { status: (error as ApiError).status, code: (error as ApiError).code };
  }
  throw new Error("例外が投げられませんでした");
}

const SUSPENDED = { status: 403, code: "ADMIN_SUSPENDED" };
const suspendedOwner = adminUserOf("ownerStopped", "owner", { isSuspended: true });
const activeOwner = adminUserOf("ownerActive", "owner");

beforeEach(() => {
  vi.clearAllMocks();
  // 既定は「読めば組織が止まる」値（責任者の判定がこれを読まないことを確かめるため）
  listActiveOwners.mockResolvedValue([suspendedOwner]);
  writeAuditLog.mockResolvedValue(undefined);
});

describe("M7-misc-23 責任者は本人の停止だけで判定する（組織の有効な責任者を読まない。11-8 §3.6 の手順 5）", () => {
  it("責任者（有効）: listActiveOwners を呼ばずに AdminContext を返す（読めば全員停止になる差し替えでも止まらない）", async () => {
    signIn(adminUserOf("owner1", "owner"));
    const ctx = await callRequireAdmin();
    expect(ctx).toMatchObject({
      uid: "owner1",
      organizationId: ORGANIZATION_ID,
      role: "owner",
      canViewExecutives: true,
      email: "owner1@example.com",
      displayName: "テストテスト 管理者",
    });
    expect(verifyAdminSessionCookie).toHaveBeenCalledWith("x");
    expect(listActiveOwners).not.toHaveBeenCalled();
  });

  it("責任者（本人が停止）: 403 ADMIN_SUSPENDED で、listActiveOwners を呼ばない", async () => {
    signIn(adminUserOf("owner2", "owner", { isSuspended: true }));
    listActiveOwners.mockResolvedValue([activeOwner]);
    expect(await apiErrorOf(callRequireAdmin())).toEqual(SUSPENDED);
    expect(listActiveOwners).not.toHaveBeenCalled();
  });
});

describe("M7-misc-23 admin・super_admin は要求ごとに組織の有効な責任者を組織の ID で 1 回だけ読む（11-8 §3.6）", () => {
  it.each<[AdminRole, string, Partial<Pick<AdminUser, "isSuspended" | "deletedAt">>]>([
    ["admin", "停止", { isSuspended: true }],
    ["super_admin", "停止", { isSuspended: true }],
    ["admin", "論理削除", { deletedAt: NOW }],
  ])(
    "%s で本人が%s: 組織の有効な責任者を読む前に 403 ADMIN_SUSPENDED（本人の判定が先）",
    async (role, _, overrides) => {
      signIn(adminUserOf("self1", role, overrides));
      listActiveOwners.mockResolvedValue([activeOwner]);
      expect(await apiErrorOf(callRequireAdmin())).toEqual(SUSPENDED);
      expect(listActiveOwners).not.toHaveBeenCalled();
    },
  );

  it.each<AdminRole>(["admin", "super_admin"])(
    "%s: 有効な責任者が全員停止 → 403 ADMIN_SUSPENDED（監査ログは書かない）",
    async (role) => {
      signIn(adminUserOf("member1", role));
      listActiveOwners.mockResolvedValue([suspendedOwner]);
      expect(await apiErrorOf(callRequireAdmin())).toEqual(SUSPENDED);
      expect(listActiveOwners).toHaveBeenCalledTimes(1);
      expect(listActiveOwners).toHaveBeenCalledWith(ORGANIZATION_ID);
      expect(writeAuditLog).not.toHaveBeenCalled();
    },
  );

  it.each<AdminRole>(["admin", "super_admin"])(
    "%s: 停止と有効の責任者 → AdminContext を返す",
    async (role) => {
      signIn(adminUserOf("member2", role));
      listActiveOwners.mockResolvedValue([suspendedOwner, activeOwner]);
      expect(await callRequireAdmin()).toMatchObject({ uid: "member2", role });
      expect(listActiveOwners).toHaveBeenCalledTimes(1);
      expect(listActiveOwners).toHaveBeenCalledWith(ORGANIZATION_ID);
    },
  );

  it("admin: 有効な責任者が 0 人 → AdminContext を返す（11-8 §2.7.1 の 2）", async () => {
    signIn(adminUserOf("member3", "admin"));
    listActiveOwners.mockResolvedValue([]);
    expect(await callRequireAdmin()).toMatchObject({ uid: "member3", role: "admin" });
    expect(listActiveOwners).toHaveBeenCalledTimes(1);
    expect(listActiveOwners).toHaveBeenCalledWith(ORGANIZATION_ID);
  });
});

describe("（ID なし）AdminContext.dismissedAnnouncements（11-8 §3.6）", () => {
  it("adminUsers の文書の既読のキーの Set で、文書は 1 回だけ読む（読み直さない）", async () => {
    const at = new Date("2026-12-10T00:00:00Z");
    const dismissed = new Map<AnnouncementKey, Date>([
      ["employment_analysis", at],
      ["ai_recruitment", at],
    ]);
    signIn(adminUserOf("member4", "admin", { dismissedAnnouncements: dismissed }));
    listActiveOwners.mockResolvedValue([activeOwner]);
    const ctx = await callRequireAdmin();
    expect(ctx.dismissedAnnouncements).toBeInstanceOf(Set);
    expect([...ctx.dismissedAnnouncements]).toEqual(["employment_analysis", "ai_recruitment"]);
    expect(getAdminUser).toHaveBeenCalledTimes(1);
    expect(getAdminUser).toHaveBeenCalledWith("member4");
  });

  it("既読が無ければ空の Set", async () => {
    signIn(adminUserOf("owner2", "owner"));
    const ctx = await callRequireAdmin();
    expect(ctx.dismissedAnnouncements).toBeInstanceOf(Set);
    expect(ctx.dismissedAnnouncements.size).toBe(0);
  });
});
