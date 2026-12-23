// M7-misc-26（11-8 §5.2）新機能のお知らせの既読の API（POST /api/v1/admin/me/announcements/{key}/dismiss。11-8 §2.8.7・§3.3・§3.10）と、
// GET・PATCH /api/v1/admin/me の pendingAnnouncements（11-8 §2.8.1・§3.7。10 K-35・K-39 Q-08）。
// 書いてよいのは、ログインしている本人の adminUsers の文書の、既読と updatedAt だけ。要求の前後で Firestore の全部の文書を比べて、変わった
// 文書がほかに無いこと（ほかの管理者・ほかの組織・監査ログを含む）と、ログインしていない人・停止中の人・未登録の人の要求では、どの文書も
// 変わらないことを見る。ほかの管理者の既読が応答に出ないことも見る。
// API では作れない次のものは、08 D08-18 の例外として直接の書き込みで作り、テスト名に書く: 本人の文書だけの停止・論理削除（運用の操作は
// ログインも無効にするので、403 でなく 401 になる。claims.test.ts と同じ作り）、既読の項目の無い文書（M7 より前の形）、知らないキーの既読が
// 入った文書（後の版で足したお知らせを閉じたあと、前の版に戻した形）。
// 結合テストの環境変数では、育成・定着と経年比較の AI 解説が有効（vitest.config.ts）。どちらも無効のとき（本番の今の設定）は、そのテストの中だけで
// 差し替える。
// ログは console を見張る（logger は JSON の 1 行を console に出す。01 §8.6）
import { isDeepStrictEqual } from "node:util";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { GET as listAdminUsersRoute } from "@/app/api/v1/admin/admin-users/route";
import { POST as dismissRoute } from "@/app/api/v1/admin/me/announcements/[key]/dismiss/route";
import { GET as getMeRoute, PATCH as patchMeRoute } from "@/app/api/v1/admin/me/route";
import { POST as postInviteRoute } from "@/app/auth/invite/route";
import { setAdminSuspended } from "@/lib/auth/admin-accounts";
import { COLLECTIONS } from "@/lib/db/collections";
import { ADMIN_ROLES } from "@/lib/db/types";
import { adminAuth, adminFirestore } from "@/lib/firebase/admin";
import type { AdminUserListDto, MeDto, MeUpdatedDto } from "@/lib/services/dto/admin";
import { resetEnvCacheForTest } from "@/lib/utils/env";

import { waitForNextSecond } from "../helpers/emulator";
import {
  createAdmin,
  createOrganizationWithOwner,
  createTestOrganization,
  loginAs,
  TEST_PASSWORD,
  uniqueEmail,
  type TestAdmin,
  type TestOrganization,
} from "../helpers/fixtures";
import { getDocForTest, writeDocForTest } from "../helpers/firestore";
import { callRoute, errorCode, type CallInit } from "../helpers/routes";

// 11-8 §2.8.1 の表のキー（E: 在籍・退職の分析、D: AI 育成・定着アドバイザー、A: AI 採用・育成アドバイザー）
const E = "employment_analysis";
const D = "ai_training";
const A = "ai_recruitment";

type Doc = Record<string, unknown>;
type AdminDoc = Doc & {
  readonly dismissedAnnouncements?: Readonly<Record<string, Timestamp>>;
  readonly updatedAt: Timestamp;
};
/** 要求を送る人のセッション Cookie（null はログインしていない人） */
type Caller = Pick<TestAdmin, "cookieHeader"> | null;

const dismiss = (who: Caller, key: string, init: Partial<CallInit> = {}) =>
  callRoute(dismissRoute, {
    method: "POST",
    url: `/api/v1/admin/me/announcements/${key}/dismiss`,
    params: { key },
    ...(who === null ? {} : { cookieHeader: who.cookieHeader }),
    ...init,
  });

async function meOf(who: Pick<TestAdmin, "cookieHeader">): Promise<MeDto> {
  const res = await callRoute(getMeRoute, {
    method: "GET",
    url: "/api/v1/admin/me",
    cookieHeader: who.cookieHeader,
  });
  expect(res.status).toBe(200);
  return (await res.json()) as MeDto;
}
/** GET /me の pendingAnnouncements（まだ閉じていないお知らせのキー） */
const pendingOf = async (who: Pick<TestAdmin, "cookieHeader">): Promise<readonly string[]> =>
  (await meOf(who)).pendingAnnouncements;

const pathOf = (who: Pick<TestAdmin, "uid">) => `${COLLECTIONS.adminUsers}/${who.uid}`;
const docOf = async (who: Pick<TestAdmin, "uid">) =>
  (await getDocForTest<AdminDoc>(COLLECTIONS.adminUsers, who.uid))!;

/** Firestore の全部の文書（監査ログを含む。path から中身を引く） */
async function allDocuments(): Promise<ReadonlyMap<string, Doc>> {
  const collections = await adminFirestore().listCollections();
  const snapshots = await Promise.all(collections.map((collection) => collection.get()));
  return new Map(snapshots.flatMap((s) => s.docs.map((d) => [d.ref.path, d.data()] as const)));
}

/** fn の間に、中身が変わった・増えた・消えた文書の path */
async function changesDuring<T>(
  fn: () => Promise<T>,
): Promise<{ readonly value: T; readonly changed: readonly string[] }> {
  const before = await allDocuments();
  const value = await fn();
  const after = await allDocuments();
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
    (path) => !isDeepStrictEqual(before.get(path), after.get(path)),
  );
  return { value, changed: changed.sort() };
}

/** どのお知らせのキーでも、知らないキーでも、同じ 401・403 で断り（認可はキーの確かめより先）、どの文書も変わらない */
async function expectRefused(who: Caller, status: number, code: string): Promise<void> {
  for (const key of [E, D, A, "foo"]) {
    const { value: res, changed } = await changesDuring(() => dismiss(who, key));
    expect(res.status, key).toBe(status);
    expect(await errorCode(res), key).toBe(code);
    expect(changed, key).toEqual([]);
  }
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

let org: TestOrganization;

beforeAll(async () => {
  ({ org } = await createOrganizationWithOwner("お知らせテストサロン"));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("M7-misc-26 お知らせを閉じる（本人の既読だけが書かれる。11-8 §2.8.7・§3.3・§3.10）", () => {
  it.each(ADMIN_ROLES)(
    "%s: GET /me の pendingAnnouncements は、初めは在籍・退職 → 育成・定着 → 採用の順の 3 つ。閉じる（204・本文なし・no-store）たびに、そのお知らせだけが減って、最後は空。ログインし直しても出ない",
    async (role) => {
      const admin = await createAdmin(org, role);
      expect(await pendingOf(admin)).toEqual([E, D, A]);
      for (const [key, rest] of [
        [D, [E, A]],
        [E, [A]],
        [A, []],
      ] as const) {
        const res = await dismiss(admin, key);
        expect(res.status, key).toBe(204);
        expect(await res.text(), key).toBe("");
        expect(res.headers.get("Cache-Control"), key).toBe("no-store");
        expect(res.headers.get("X-Request-Id"), key).toMatch(/^[0-9a-f-]{36}$/);
        expect(await pendingOf(admin), key).toEqual(rest);
      }
      expect(await pendingOf({ cookieHeader: await loginAs(admin.email) })).toEqual([]);
    },
  );

  it("変わるのは、ログインしている本人の文書の、そのお知らせの既読と updatedAt だけ。同じ組織のほかの管理者（責任者を含む）・ほかの組織の管理者の文書と未読も、監査ログも、ほかのどの文書も変わらない", async () => {
    const own = await createOrganizationWithOwner("お知らせ 本人のサロン");
    const elsewhere = await createOrganizationWithOwner("お知らせ ほかのサロン");
    const admin = await createAdmin(own.org, "admin");
    const others = [
      own.owner,
      await createAdmin(own.org, "admin"),
      await createAdmin(own.org, "super_admin"),
      elsewhere.owner,
      await createAdmin(elsewhere.org, "admin"),
    ];

    for (const key of [E, D, A]) {
      const before = await docOf(admin);
      const { value: res, changed } = await changesDuring(() => dismiss(admin, key));
      expect(res.status, key).toBe(204);
      expect(changed, key).toEqual([pathOf(admin)]);
      const after = await docOf(admin);
      const at = after.dismissedAnnouncements?.[key];
      expect(at, key).toBeInstanceOf(Timestamp);
      expect(after, key).toEqual({
        ...before,
        dismissedAnnouncements: { ...before.dismissedAnnouncements, [key]: at },
        updatedAt: at,
      });
    }
    expect(await pendingOf(admin)).toEqual([]);
    for (const other of others) expect(await pendingOf(other)).toEqual([E, D, A]);

    // ほかの人（責任者・super_admin・ほかの組織の人）が閉じたときも、それぞれの本人の文書だけが変わる
    for (const other of others) {
      const { value: res, changed } = await changesDuring(() => dismiss(other, D));
      expect(res.status).toBe(204);
      expect(changed).toEqual([pathOf(other)]);
      expect(await pendingOf(other)).toEqual([E, A]);
    }
  });

  it("ほかの管理者の既読は見えない: 1 人が閉じても、責任者の GET /me は、責任者の分（3 つとも未読）のほかにお知らせの項目が無く、責任者が見る管理者の一覧（GET /admin-users）にも、お知らせの項目は無い", async () => {
    const { org: own, owner } = await createOrganizationWithOwner("お知らせ 一覧のサロン");
    const admin = await createAdmin(own, "admin");
    expect((await dismiss(admin, E)).status).toBe(204);
    const me = await meOf(owner);
    expect(me.pendingAnnouncements).toEqual([E, D, A]);
    // 11-8 §3.7 の MeDto の項目だけ
    expect(Object.keys(me).sort()).toEqual(
      [
        "adminUserId",
        "name",
        "email",
        "role",
        "canViewExecutives",
        "organization",
        "links",
        "pendingAnnouncements",
      ].sort(),
    );

    const list = await callRoute(listAdminUsersRoute, {
      method: "GET",
      url: "/api/v1/admin/admin-users",
      cookieHeader: owner.cookieHeader,
    });
    expect(list.status).toBe(200);
    const { items } = (await list.json()) as AdminUserListDto;
    expect(items.map((item) => item.adminUserId)).toEqual([owner.uid, admin.uid]);
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(
        ["adminUserId", "createdAt", "email", "isSuspended", "name", "role"].sort(),
      );
    }
  });

  it("本文もクエリも読まない: ほかの管理者の ID と別のお知らせのキーを入れて送っても、本文が JSON でなくても 204 で、変わるのは本人の、パスのお知らせの既読だけ", async () => {
    const admin = await createAdmin(org, "admin");
    const other = await createAdmin(org, "admin");
    for (const [key, init, rest] of [
      [E, { body: { adminUserId: other.uid, uid: other.uid, key: A } }, [D, A]],
      [D, { rawBody: "{ JSON でない", contentType: "application/json" }, [A]],
      [
        A,
        {
          url: `/api/v1/admin/me/announcements/${A}/dismiss?adminUserId=${other.uid}&uid=${other.uid}`,
          rawBody: "見本",
          contentType: "text/plain",
        },
        [],
      ],
    ] as const) {
      const { value: res, changed } = await changesDuring(() => dismiss(admin, key, init));
      expect(res.status, key).toBe(204);
      expect(changed, key).toEqual([pathOf(admin)]);
      expect(await pendingOf(admin), key).toEqual(rest);
    }
    expect(await pendingOf(other)).toEqual([E, D, A]);

    // 読んで捨てているのでもない（送った本文は、読まれないまま残る）
    const request = new Request(
      `http://localhost:3000/api/v1/admin/me/announcements/${E}/dismiss`,
      {
        method: "POST",
        headers: { cookie: admin.cookieHeader, "content-type": "application/json" },
        body: "{}",
      },
    );
    const res = await dismissRoute(request, { params: Promise.resolve({ key: E }) });
    expect(res.status).toBe(204);
    expect(request.bodyUsed).toBe(false);
  });

  it("同じお知らせをもう一度送っても 204 で、何も書かない（既読の日時も updatedAt も最初のまま）", async () => {
    const admin = await createAdmin(org, "admin");
    expect((await dismiss(admin, E)).status).toBe(204);
    await waitForNextSecond();
    const { value: again, changed } = await changesDuring(() => dismiss(admin, E));
    expect(again.status).toBe(204);
    expect(changed).toEqual([]);
    expect(await pendingOf(admin)).toEqual([D, A]);
  });

  it("同時に送っても失敗しない: 同じお知らせを 5 回同時に送ると、どれも 204 で、既読の日時は 1 回だけ書かれる（途中で書き換わらない）。違う 3 つを同時に送ると、3 つとも既読になる", async () => {
    const admin = await createAdmin(org, "admin");
    // 本人の文書を見張り、書かれるたびに届く既読の日時を集める（2 回書かれると、2 つになる）
    const seen = new Set<number>();
    const stop = await new Promise<() => void>((resolve, reject) => {
      const unsubscribe = adminFirestore()
        .doc(pathOf(admin))
        .onSnapshot((snapshot) => {
          const at = (snapshot.data() as AdminDoc).dismissedAnnouncements?.[D];
          if (at) seen.add(at.toMillis());
          resolve(unsubscribe);
        }, reject);
    });
    try {
      const responses = await Promise.all(Array.from({ length: 5 }, () => dismiss(admin, D)));
      expect(responses.map((res) => res.status)).toEqual(Array(5).fill(204));
      const { dismissedAnnouncements } = await docOf(admin);
      expect(Object.keys(dismissedAnnouncements ?? {})).toEqual([D]);
      const saved = dismissedAnnouncements?.[D]?.toMillis();
      await vi.waitFor(() => expect(seen).toContain(saved));
      expect([...seen]).toEqual([saved]);
    } finally {
      stop();
    }

    const another = await createAdmin(org, "admin");
    const responses = await Promise.all([E, D, A].map((key) => dismiss(another, key)));
    expect(responses.map((res) => res.status)).toEqual([204, 204, 204]);
    expect(Object.keys((await docOf(another)).dismissedAnnouncements ?? {}).sort()).toEqual(
      [E, D, A].sort(),
    );
    expect(await pendingOf(another)).toEqual([]);
  });

  it("お知らせのキーでない値（大文字・ハイフン・空・前後の空白・スラッシュ・長い文字・オブジェクトが初めから持つ名前を含む）は 404 NOT_FOUND で、どの文書も変わらない", async () => {
    const admin = await createAdmin(org, "admin");
    for (const key of [
      "foo",
      "AI_TRAINING",
      "ai-training",
      "",
      " ai_training",
      "ai_training ",
      "ai_training/x",
      "x".repeat(10_000),
      "constructor",
      "__proto__",
    ]) {
      const label = `「${key.slice(0, 20)}」`;
      const { value: res, changed } = await changesDuring(() => dismiss(admin, key));
      expect(res.status, label).toBe(404);
      expect(await res.json(), label).toEqual({
        error: { code: "NOT_FOUND", message: "指定されたリソースが見つかりません", details: {} },
      });
      expect(changed, label).toEqual([]);
    }
    expect(await pendingOf(admin)).toEqual([E, D, A]);
  });

  it("例外（直接の書き込み: 既読の項目を消して、M7 より前の形の文書にする）: 3 つとも未読で、1 つ閉じると、そのお知らせだけの既読の map ができる", async () => {
    const admin = await createAdmin(org, "admin");
    await writeDocForTest(COLLECTIONS.adminUsers, admin.uid, {
      dismissedAnnouncements: FieldValue.delete(),
    });
    expect(await docOf(admin)).not.toHaveProperty("dismissedAnnouncements");
    expect(await pendingOf(admin)).toEqual([E, D, A]);

    expect((await dismiss(admin, E)).status).toBe(204);
    const { dismissedAnnouncements, updatedAt } = await docOf(admin);
    expect(dismissedAnnouncements).toEqual({ [E]: updatedAt });
    expect(await pendingOf(admin)).toEqual([D, A]);
  });

  it("例外（直接の書き込み: 知らないキーの既読を入れて、後の版でお知らせを閉じた文書にする）: 知らないキーは数えず（3 つとも未読）、1 つ閉じても、知らないキーの既読はそのまま残る", async () => {
    const admin = await createAdmin(org, "admin");
    const at = Timestamp.fromMillis(1_790_000_000_000);
    await writeDocForTest(COLLECTIONS.adminUsers, admin.uid, {
      dismissedAnnouncements: { later_announcement: at },
    });
    expect(await pendingOf(admin)).toEqual([E, D, A]);

    expect((await dismiss(admin, E)).status).toBe(204);
    const { dismissedAnnouncements, updatedAt } = await docOf(admin);
    expect(dismissedAnnouncements).toEqual({ later_announcement: at, [E]: updatedAt });
    expect(await pendingOf(admin)).toEqual([D, A]);
  });

  it("保存に失敗したら、204 にせず 503 SERVICE_UNAVAILABLE を返し、未読のまま（保存できていないので、また出る）", async () => {
    const admin = await createAdmin(org, "admin");
    vi.spyOn(adminFirestore(), "runTransaction").mockRejectedValueOnce(
      Object.assign(new Error("見本の失敗"), { code: 14 }), // gRPC の UNAVAILABLE
    );
    const { value: res, changed } = await changesDuring(() => dismiss(admin, E));
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe("SERVICE_UNAVAILABLE");
    expect(changed).toEqual([]);
    expect(await pendingOf(admin)).toEqual([E, D, A]);
  });
});

describe("M7-misc-26 既読を書けない人の要求では、既読も、ほかのどの文書も変わらない（11-8 §3.10 の認可。04 §2.5.1）", () => {
  it("ログインしていない人（Cookie なし・中身の壊れた Cookie）は 401 UNAUTHENTICATED", async () => {
    await expectRefused(null, 401, "UNAUTHENTICATED");
    await expectRefused({ cookieHeader: "admin_session=a.b.c" }, 401, "UNAUTHENTICATED");
  });

  it.each([
    ["停止", { isSuspended: true }],
    ["論理削除", { deletedAt: Timestamp.fromMillis(1_790_000_000_000) }],
  ])(
    "例外（直接の書き込み: 本人の文書だけを%sにする）: ログインが有効なままでも、本人の停止・論理削除は 403 ADMIN_SUSPENDED",
    async (_, fields) => {
      const admin = await createAdmin(org, "admin");
      await writeDocForTest(COLLECTIONS.adminUsers, admin.uid, fields);
      await expectRefused(admin, 403, "ADMIN_SUSPENDED");
    },
  );

  it("責任者が全員停止した組織（運用と同じ setAdminSuspended で止める）の admin・super_admin は 403 ADMIN_SUSPENDED、止めた責任者本人は 401 UNAUTHENTICATED。停止を解くと、同じ Cookie で既読にできる", async () => {
    const { org: stopped, owner } = await createOrganizationWithOwner("お知らせ 停止のサロン");
    const admin = await createAdmin(stopped, "admin");
    const superAdmin = await createAdmin(stopped, "super_admin");
    await setAdminSuspended({ uid: owner.uid, isSuspended: true });
    await expectRefused(admin, 403, "ADMIN_SUSPENDED");
    await expectRefused(superAdmin, 403, "ADMIN_SUSPENDED");
    await expectRefused(owner, 401, "UNAUTHENTICATED");

    await setAdminSuspended({ uid: owner.uid, isSuspended: false });
    expect((await dismiss(admin, E)).status).toBe(204);
    expect(await pendingOf(admin)).toEqual([D, A]);
  });

  it("管理者として登録されていない利用者（クレームなし、クレームだけで adminUsers の文書なし）は 403 ADMIN_NOT_REGISTERED", async () => {
    for (const claims of [null, { organizationId: org.organizationId, role: "admin" }]) {
      const email = uniqueEmail("unregistered");
      const user = await adminAuth().createUser({ email, password: TEST_PASSWORD });
      if (claims) await adminAuth().setCustomUserClaims(user.uid, claims);
      await expectRefused({ cookieHeader: await loginAs(email) }, 403, "ADMIN_NOT_REGISTERED");
    }
  });

  it("クレームの役割か組織が、文書と合わない人も 403 ADMIN_NOT_REGISTERED。変わるのは、不一致を記録する監査ログ（admin.claims_mismatch。どの API でも同じ）が 1 件増えることだけ", async () => {
    const other = await createTestOrganization("お知らせ 合わないサロン");
    for (const claims of [
      { organizationId: org.organizationId, role: "owner" },
      { organizationId: other.organizationId, role: "admin" },
    ]) {
      const admin = await createAdmin(org, "admin");
      await adminAuth().setCustomUserClaims(admin.uid, claims);
      const mismatched = { cookieHeader: await loginAs(admin.email) };
      const { value: res, changed } = await changesDuring(() => dismiss(mismatched, E));
      expect(res.status, claims.role).toBe(403);
      expect(await errorCode(res), claims.role).toBe("ADMIN_NOT_REGISTERED");
      expect(changed, claims.role).toHaveLength(1);
      expect((await allDocuments()).get(changed[0]!), claims.role).toMatchObject({
        action: "admin.claims_mismatch",
        targetId: admin.uid,
      });
    }
  });
});

describe("M7-misc-26 GET /me の pendingAnnouncements（11-8 §2.8.1・§3.7）", () => {
  /** 育成・定着と経年比較の AI 解説の版を差し替える（空は未設定と同じで、無効） */
  const useAiVersions = (training: string, longitudinal: string) => {
    vi.stubEnv("AI_TRAINING_PROMPT_VERSION", training);
    vi.stubEnv("AI_LONGITUDINAL_PROMPT_VERSION", longitudinal);
    resetEnvCacheForTest();
  };
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCacheForTest();
  });

  it("本番の今の設定（育成・定着も経年比較も版が空で、無効）では、ai_training だけが外れて、在籍・退職 → 採用の 2 つ。無効のうちに送られた ai_training も 204 で既読になり、育成・定着を有効にしても出ない（送っていない人には、有効にすると 3 つ出る）", async () => {
    const sent = await createAdmin(org, "admin");
    const unsent = await createAdmin(org, "owner");
    useAiVersions("", "");
    for (const who of [sent, unsent]) expect(await pendingOf(who)).toEqual([E, A]);
    expect((await dismiss(sent, D)).status).toBe(204);
    expect(await pendingOf(sent)).toEqual([E, A]);

    useAiVersions("training-v1", "");
    expect(await pendingOf(sent)).toEqual([E, A]);
    expect(await pendingOf(unsent)).toEqual([E, D, A]);
  });

  it("管理者を追加するリンクから登録したばかりの管理者にも、3 つとも出る", async () => {
    const email = uniqueEmail("invited");
    const invited = await callRoute(postInviteRoute, {
      method: "POST",
      url: "/auth/invite",
      body: { inviteToken: org.inviteToken, name: "見本 招待", email, password: TEST_PASSWORD },
    });
    expect(invited.status).toBe(200);
    expect(await pendingOf({ cookieHeader: await loginAs(email) })).toEqual([E, D, A]);
  });

  it("PATCH /me（お名前の変更）の応答にも、まだ閉じていないお知らせが入る。お名前を変えても、既読は消えない", async () => {
    const admin = await createAdmin(org, "admin");
    expect((await dismiss(admin, D)).status).toBe(204);
    const res = await callRoute(patchMeRoute, {
      method: "PATCH",
      url: "/api/v1/admin/me",
      body: { name: "見本 花子" },
      cookieHeader: admin.cookieHeader,
    });
    expect(res.status).toBe(200);
    expect((await res.json()) as MeUpdatedDto).toMatchObject({
      name: "見本 花子",
      pendingAnnouncements: [E, A],
    });
    expect(await pendingOf(admin)).toEqual([E, A]);
  });
});

describe("M7-misc-26 既読の API のログ（11-8 §3.10・§3.13）", () => {
  it("1 つの要求につき、どの API にも共通の 1 行（request.end・request.error）だけ。route は [key] のままで、送られたキー・本文と、氏名・メールアドレス・uid・組織の ID が無い", async () => {
    const admin = await createAdmin(org, "admin", "見本 ログ");
    const unknownKey = "unknown_announcement";
    const secret = "本文の見本";
    const lines = captureConsole();
    const saved = await dismiss(admin, E, { body: { text: secret } });
    const unknown = await dismiss(admin, unknownKey, { body: { text: secret } });
    const signedOut = await dismiss(null, D);
    vi.restoreAllMocks();
    expect([saved.status, unknown.status, signedOut.status]).toEqual([204, 404, 401]);

    const common = {
      level: "info",
      time: expect.any(String),
      route: "/api/v1/admin/me/announcements/[key]/dismiss",
      method: "POST",
      durationMs: expect.any(Number),
    };
    expect(lines.map((line) => JSON.parse(line) as Doc)).toEqual([
      {
        ...common,
        message: "request.end",
        requestId: saved.headers.get("X-Request-Id"),
        status: 204,
      },
      {
        ...common,
        message: "request.error",
        requestId: unknown.headers.get("X-Request-Id"),
        status: 404,
        code: "NOT_FOUND",
      },
      {
        ...common,
        message: "request.error",
        requestId: signedOut.headers.get("X-Request-Id"),
        status: 401,
        code: "UNAUTHENTICATED",
      },
    ]);
    for (const value of [
      E,
      D,
      unknownKey,
      secret,
      "見本 ログ",
      admin.email,
      admin.uid,
      org.organizationId,
    ]) {
      expect(lines.join("\n")).not.toContain(value);
    }
  });
});
