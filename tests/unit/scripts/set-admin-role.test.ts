// scripts/set-admin-role の組織の停止の知らせ（11-8 §2.7.4。ID なし）。adminUsers の読み書きと Auth の操作をメモリ上の文書に差し替え、
// 対象の人・ほかの責任者・操作の全部の組で、出力の行が、操作の前と後の文書から別に数えた組織の停止と合うことを確かめる
// （Firestore と Auth には接続しない。Emulator で操作して管理者 API の応答と比べるのは tests/integration/scripts/scripts.test.ts）。
// あわせて、止めた・削除したあとにリンクの作り直しを勧める文（02 §9.9.1）、--email で引くときに、登録が無いことと通信などの失敗を分けること、
// 対象の指定の誤りと、削除した人への --unsuspend を止めること
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminUser } from "@/lib/db/domain";
import type { AdminRole } from "@/lib/db/types";
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { UsageError } from "@/scripts/lib/cli";
import {
  type AdminRoleAction,
  INVITE_LINK_NOTICE,
  ORGANIZATION_RESUMED_NOTICE,
  ORGANIZATION_STOPPED_NOTICE,
  setAdminRole,
} from "@/scripts/set-admin-role";

type Claims = Pick<AdminUser, "organizationId" | "role">;

const world = vi.hoisted(() => ({
  users: new Map<string, unknown>(),
  claims: null as unknown,
  /** 文書を書く前（Auth の段）か、書いたあと（監査ログの段）で操作を失敗させる */
  failAt: null as "auth" | "audit" | null,
  /** 有効な責任者の一覧の読み取りを失敗させる */
  failOwners: false,
}));
const getUserByEmail = vi.hoisted(() => vi.fn());
const users = world.users as Map<string, AdminUser>;

vi.mock("@/lib/db/repositories/admin-users-repository", () => ({
  getAdminUser: async (uid: string) => users.get(uid) ?? null,
  listActiveOwners: async (organizationId: string) => {
    if (world.failOwners) throw new Error("責任者を読めない");
    return activeOwners(organizationId);
  },
}));
vi.mock("@/lib/auth/admin-accounts", () => {
  const write = (uid: string, patch: Partial<AdminUser>) => {
    if (world.failAt === "auth") throw new Error("Auth の失敗");
    users.set(uid, { ...users.get(uid)!, ...patch });
    if (world.failAt === "audit") throw new Error("監査ログの失敗");
  };
  return {
    changeAdminRole: async ({ uid, role }: { uid: string; role: AdminRole }) =>
      write(uid, { role }),
    setAdminSuspended: async ({ uid, isSuspended }: { uid: string; isSuspended: boolean }) =>
      write(uid, { isSuspended }),
    deleteAdminAccount: async ({ uid }: { uid: string }) => write(uid, { deletedAt: NOW }),
    syncAdminUserFromClaims: async ({ uid }: { uid: string }) => {
      const claims = world.claims as Claims;
      const user = users.get(uid)!;
      if (claims.organizationId === user.organizationId && claims.role === user.role)
        return { changed: false };
      write(uid, claims);
      return { changed: true };
    },
  };
});
vi.mock("@/lib/firebase/admin", () => ({ adminAuth: () => ({ getUserByEmail }) }));

const ORG = "org1";
const NEXT_ORG = "org2";
const TARGET = "target";
const NOW = new Date("2026-12-01T00:00:00Z");
const ROLES: readonly AdminRole[] = ["owner", "admin", "super_admin"];

function activeOwners(organizationId: string): AdminUser[] {
  return [...users.values()].filter(
    (u) => u.organizationId === organizationId && u.role === "owner" && u.deletedAt === null,
  );
}

/** 組織の停止（11-8 §2.7.1 の 2）を、テストの側で文書から数える */
function isStopped(organizationId: string): boolean {
  const owners = activeOwners(organizationId);
  return owners.length > 0 && owners.every((u) => u.isSuspended);
}

type State = Pick<AdminUser, "role" | "isSuspended" | "deletedAt">;

function put(id: string, organizationId: string, state: State): void {
  users.set(id, {
    id,
    organizationId,
    displayName: "テストテスト 管理者",
    dismissedAnnouncements: new Map(),
    createdAt: NOW,
    updatedAt: NOW,
    ...state,
  });
}

/** 対象の人の 12 状態（役割 3 × 停止 2 × 論理削除 2） */
const TARGETS: readonly State[] = ROLES.flatMap((role) =>
  [false, true].flatMap((isSuspended) =>
    [null, NOW].map((deletedAt) => ({ role, isSuspended, deletedAt })),
  ),
);
const ACTIVE: State = { role: "owner", isSuspended: false, deletedAt: null };
const SUSPENDED: State = { role: "owner", isSuspended: true, deletedAt: null };
const DELETED: State = { role: "owner", isSuspended: false, deletedAt: NOW };
/** ほかの責任者の組み合わせ（0〜2 人） */
const OTHERS: readonly (readonly State[])[] = [
  [],
  [ACTIVE],
  [SUSPENDED],
  [DELETED],
  [ACTIVE, SUSPENDED],
  [SUSPENDED, SUSPENDED],
  [SUSPENDED, DELETED],
];
const DELETED_ERROR = new UsageError(
  "この管理者は削除済みです。停止の解除では元に戻りません（戻し方は 02 §9.9）",
);
const ACTIONS: readonly AdminRoleAction[] = [
  ...ROLES.map((role) => ({ kind: "role", role }) as const),
  { kind: "suspend" },
  { kind: "unsuspend" },
  { kind: "delete" },
];

/** 組織ごとに、対象の人のほかの責任者と、判定に入らない停止していない admin を置く */
function putOthers(organizationId: string, others: readonly State[]): void {
  others.forEach((state, i) => put(`${organizationId}-owner${i}`, organizationId, state));
  put(`${organizationId}-admin`, organizationId, {
    role: "admin",
    isSuspended: false,
    deletedAt: null,
  });
}

async function run(action: AdminRoleAction): Promise<{ lines: string[]; error: unknown }> {
  const lines: string[] = [];
  const error = await setAdminRole(
    { uid: TARGET, action },
    { print: (line) => lines.push(line) },
  ).then(
    () => null,
    (e: unknown) => e,
  );
  return { lines, error };
}

beforeEach(() => {
  users.clear();
  world.claims = null;
  world.failAt = null;
  world.failOwners = false;
});

describe("組織の停止の知らせ（11-8 §2.7.4）", () => {
  it("始まったとき・解けたときの文", () => {
    expect(ORGANIZATION_STOPPED_NOTICE).toBe(
      "この組織の有効な責任者が全員停止になったため、組織の管理者全員が管理画面を使えなくなります",
    );
    expect(ORGANIZATION_RESUMED_NOTICE).toBe(
      "この組織の停止（有効な責任者が全員停止）が解けたため、利用停止にしていない管理者が管理画面を使えるようになります",
    );
  });

  it("組織が変わらない操作の全部の組: 始まったら停止の文、解けたら解けた文、変わらなければ無し（--suspend は、有効な責任者の止め直しでも停止の文）。--suspend と --delete では、いちばん後に、リンクの作り直しを勧める文", async () => {
    const seen = new Set<string>();
    const actions: readonly { action: AdminRoleAction; claims: Claims | null }[] = [
      ...ACTIONS.map((action) => ({ action, claims: null })),
      ...ROLES.map((role) => ({
        action: { kind: "sync" } as const,
        claims: { organizationId: ORG, role },
      })),
    ];
    for (const target of TARGETS) {
      for (const others of OTHERS) {
        for (const { action, claims } of actions) {
          users.clear();
          putOthers(ORG, others);
          put(TARGET, ORG, target);
          world.claims = claims;
          const before = isStopped(ORG);
          const { lines, error } = await run(action);
          const after = isStopped(ORG);
          const label = JSON.stringify({ target, others, action, claims });
          if (action.kind === "unsuspend" && target.deletedAt !== null) {
            // 削除した人の停止は解かない（Auth だけが有効に戻り、管理画面は使えないままになるため）
            expect({ lines, error }, label).toEqual({ lines: [], error: DELETED_ERROR });
            expect(users.get(TARGET), label).toMatchObject(target);
            continue;
          }
          expect(error, label).toBeNull();
          const again =
            action.kind === "suspend" && target.role === "owner" && target.deletedAt === null;
          const notice =
            after && (!before || again)
              ? ORGANIZATION_STOPPED_NOTICE
              : before && !after
                ? ORGANIZATION_RESUMED_NOTICE
                : null;
          expect(lines[0], label).toMatch(/: uid = target$/);
          expect(lines.slice(1), label).toEqual([
            ...(notice === null ? [] : [notice]),
            ...(action.kind === "suspend" || action.kind === "delete" ? [INVITE_LINK_NOTICE] : []),
          ]);
          if (before !== after) seen.add(`${action.kind} ${after ? "始まる" : "解ける"}`);
        }
      }
    }
    // 始まる・解ける組が、操作ごとに実際に含まれている（--suspend では解けず、--unsuspend では始まらない）
    expect([...seen].sort()).toEqual(
      [
        "delete 始まる",
        "delete 解ける",
        "role 始まる",
        "role 解ける",
        "suspend 始まる",
        "sync 始まる",
        "sync 解ける",
        "unsuspend 解ける",
      ].sort(),
    );
  });

  it("--sync で所属の組織が変わる全部の組: 移る前と移った先の組織をそれぞれ比べ、変わった組織だけを、どちらの組織かを付けて知らせる（移る前が先。最大 2 行）", async () => {
    let both = 0;
    for (const target of TARGETS) {
      for (const others of OTHERS) {
        for (const nextOthers of OTHERS) {
          for (const role of ROLES) {
            users.clear();
            putOthers(ORG, others);
            putOthers(NEXT_ORG, nextOthers);
            put(TARGET, ORG, target);
            world.claims = { organizationId: NEXT_ORG, role };
            const before = [isStopped(ORG), isStopped(NEXT_ORG)];
            const { lines, error } = await run({ kind: "sync" });
            const after = [isStopped(ORG), isStopped(NEXT_ORG)];
            const label = JSON.stringify({ target, others, nextOthers, role });
            expect(error, label).toBeNull();
            const expected = [
              `移る前の組織（${ORG}）: `,
              `移った先の組織（${NEXT_ORG}）: `,
            ].flatMap((prefix, i) =>
              before[i] === after[i]
                ? []
                : [prefix + (after[i] ? ORGANIZATION_STOPPED_NOTICE : ORGANIZATION_RESUMED_NOTICE)],
            );
            expect(lines, label).toEqual([
              "adminUsers 文書をクレームに合わせました: uid = target",
              ...expected,
            ]);
            if (expected.length === 2) both += 1;
          }
        }
      }
    }
    expect(both).toBeGreaterThan(0);
  });

  it("文書を書いたあと（監査ログ）で失敗しても、停止が変わっていれば知らせてから失敗にする。書く前の失敗では知らせない（止め直しでも）", async () => {
    putOthers(ORG, [SUSPENDED]);
    put(TARGET, ORG, SUSPENDED);
    world.failAt = "auth";
    expect(await run({ kind: "suspend" })).toEqual({ lines: [], error: new Error("Auth の失敗") });
    put(TARGET, ORG, ACTIVE);
    expect(await run({ kind: "delete" })).toEqual({ lines: [], error: new Error("Auth の失敗") });
    world.failAt = "audit";
    expect(await run({ kind: "delete" })).toEqual({
      lines: [ORGANIZATION_STOPPED_NOTICE],
      error: new Error("監査ログの失敗"),
    });
    // やり直しは通るが、前と後が同じなので文は出ない（だから、失敗したときに知らせる）
    world.failAt = null;
    expect(await run({ kind: "delete" })).toEqual({
      lines: [
        "管理者を削除しました（論理削除。Auth ユーザーは無効化）: uid = target",
        INVITE_LINK_NOTICE,
      ],
      error: null,
    });
  });

  it("操作のあとの確かめだけが失敗したときは、結果の行を出してから失敗にする。操作も確かめも失敗したときは、操作の失敗を出す", async () => {
    put(TARGET, ORG, ACTIVE);
    world.failOwners = true;
    expect(await run({ kind: "suspend" })).toEqual({
      lines: ["利用停止にしました（全セッションを失効）: uid = target"],
      error: new Error("責任者を読めない"),
    });
    expect(users.get(TARGET)!.isSuspended).toBe(true);
    world.failAt = "audit";
    expect(await run({ kind: "unsuspend" })).toEqual({
      lines: [],
      error: new Error("監査ログの失敗"),
    });
  });
});

describe("リンクの作り直しを勧める文（02 §9.9.1）", () => {
  it("画面の言葉（アカウント画面の「管理者を追加するリンク」と「リンクを作り直す」）で書く", () => {
    const { title, links, rotate } = ACCOUNT_TEXTS;
    expect(INVITE_LINK_NOTICE).toBe(
      `続けて、責任者が${title}画面の「${rotate}」を押してください（この人が知っている「${links.adminInvite.title}」が使えなくなります）`,
    );
  });
});

describe("対象の指定（02 §9.9）", () => {
  it("対象が無いときと、--uid と --email の両方があるときは、使い方の誤りにして何も変えない", async () => {
    put(TARGET, ORG, ACTIVE);
    const suspend = (target: { uid?: string; email?: string }) =>
      setAdminRole({ ...target, action: { kind: "suspend" } }, { print: () => undefined });
    await expect(suspend({})).rejects.toEqual(
      new UsageError("--uid か --email を指定してください"),
    );
    await expect(suspend({ uid: TARGET, email: "admin@example.com" })).rejects.toEqual(
      new UsageError("--uid と --email は同時に指定できません"),
    );
    expect(users.get(TARGET)!.isSuspended).toBe(false);
  });
});

describe("--email で引く（02 §9.9）", () => {
  const byEmail = () =>
    setAdminRole(
      { email: "admin@example.com", action: { kind: "suspend" } },
      { print: () => undefined },
    );

  it("使い方の誤りにするのは、登録が無いとき（「見つかりません」）と形式の誤りだけで、通信などの失敗はそのまま投げる", async () => {
    getUserByEmail.mockRejectedValueOnce(
      Object.assign(new Error("no user"), { code: "auth/user-not-found" }),
    );
    await expect(byEmail()).rejects.toEqual(
      new UsageError("指定したメールアドレスのユーザーが見つかりません"),
    );
    getUserByEmail.mockRejectedValueOnce(
      Object.assign(new Error("improperly formatted"), { code: "auth/invalid-email" }),
    );
    await expect(byEmail()).rejects.toEqual(new UsageError("--email の形式が不正です"));
    const offline = Object.assign(new Error("offline"), { code: "app/network-error" });
    getUserByEmail.mockRejectedValueOnce(offline);
    await expect(byEmail()).rejects.toBe(offline);
  });
});
