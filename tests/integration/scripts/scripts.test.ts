// I-09 運用スクリプト（02 §9.6、§9.9、§13.2）と M7-misc-27（set-admin-role の組織の停止の知らせ。11-8 §2.7.4）。処理関数を
// import して Emulator に対して実行する。最後に CLI（pnpm owner:create・pnpm admin:set-role・pnpm firebase:verify と同じ tsx 起動）を
// 子プロセスで実行し、エントリポイントとパス解決と標準出力・標準エラーを確認する
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";

import { Query, Transaction } from "firebase-admin/firestore";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { GET as getMe } from "@/app/api/v1/admin/me/route";
import { GET as listResultsRoute } from "@/app/api/v1/admin/results/route";
import { hashInviteToken } from "@/lib/auth/invite-token";
import { listResults } from "@/lib/db/repositories/results-repository";
import { adminAuth, adminFirestore } from "@/lib/firebase/admin";
import type { ResultListDto } from "@/lib/services/dto/admin";

import { createOwner } from "@/scripts/create-owner";
import { seedLocal, seedLongitudinalSample } from "@/scripts/seed-local";
import {
  INVITE_LINK_NOTICE,
  ORGANIZATION_RESUMED_NOTICE,
  ORGANIZATION_STOPPED_NOTICE,
  parseAction,
  setAdminRole,
  type SetAdminRoleOptions,
} from "@/scripts/set-admin-role";
import { signInWithPassword } from "../helpers/emulator";
import {
  createAdmin,
  createTestOrganization,
  loginAs,
  TEST_PASSWORD,
  uniqueEmail,
} from "../helpers/fixtures";
import { countDocs, getDocForTest, listDocs, writeDocForTest } from "../helpers/firestore";
import { callRoute, errorCode } from "../helpers/routes";

const BASE_URL = "http://localhost:3000";

function capture() {
  const lines: string[] = [];
  return { lines, print: (line: string) => lines.push(line) };
}

/** create-owner の出力のうち、値の入らない行（11-8 §2.9.4・§2.11.2 の画面の言葉に合わせる） */
const HIDDEN_LINK_LINE =
  "管理者を追加するリンクはログに残さないため表示しません。責任者がログインすると、アカウント画面にいつも表示されます";
const FIRST_PASSWORD_LINE =
  "責任者には、ログイン画面の「パスワードを忘れた方はこちら」から同じメールアドレスで再設定メールを受け取り、初期パスワードを設定するよう案内してください。";

/** 乱数のパスワード（newRandomPassword）の形。終わりの英字と数字で、数字を必須にしたパスワード ポリシーに必ず合う（01 §5.3） */
const RANDOM_PASSWORD = /^[A-Za-z0-9_-]{43}[A-Za-z][0-9]$/;

describe("I-09 scripts/create-owner", () => {
  let email: string;
  let result: Awaited<ReturnType<typeof createOwner>>;
  let lines: string[];
  /** 利用者を作ったときのパスワード */
  let passwords: Array<string | undefined>;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeAll(async () => {
    email = uniqueEmail("owner-script");
    const out = capture();
    lines = out.lines;
    const createUser = vi.spyOn(adminAuth(), "createUser");
    result = await createOwner(
      {
        orgName: "スクリプト歯科",
        orgCode: "S-001",
        customerNumber: null,
        email,
        displayName: "院長",
      },
      { baseUrl: BASE_URL, print: out.print },
    );
    passwords = createUser.mock.calls.map(([user]) => user.password);
  });

  it("organizations 文書 1 件（inviteToken・inviteTokenHash あり）と、招待リンクの平文が標準出力に 1 回だけ出る", async () => {
    const org = await getDocForTest("organizations", result.organizationId);
    expect(org).toMatchObject({
      name: "スクリプト歯科",
      code: "S-001",
      customerNumber: null,
      deletedAt: null,
    });
    const linkLines = lines.filter((l) => l.includes("/admin/signup?q="));
    expect(linkLines).toHaveLength(1);
    const token = new URL(result.inviteLink!).searchParams.get("q")!;
    expect(result.inviteLink).toBe(`${BASE_URL}/admin/signup?q=${token}`);
    // 平文は organizations.inviteToken にも保存し、ハッシュと合う（K-30。11-8 §3.2）。監査ログには無い
    expect(org!.inviteToken).toBe(token);
    expect(org!.inviteTokenHash).toBe(hashInviteToken(token));
    expect(JSON.stringify(await listDocs("auditLogs"))).not.toContain(token);
    // 出力の全部の行（メールアドレス・氏名・組織名は出さない。K-17）
    expect(lines).toEqual([
      `組織を作成しました: organizationId = ${result.organizationId}`,
      `管理者を追加するリンク（責任者のアカウント画面にもいつも表示されます。安全な経路で渡してください）: ${result.inviteLink}`,
      `責任者を作成しました: uid = ${result.uid}`,
      FIRST_PASSWORD_LINE,
    ]);
  });

  it("Auth ユーザー（クレーム owner、emailVerified、必ず英字と数字が入る乱数のパスワード）・adminUsers 文書・監査ログ 2 件", async () => {
    const user = await adminAuth().getUser(result.uid);
    expect(user.email).toBe(email);
    expect(user.emailVerified).toBe(true);
    expect(user.customClaims).toEqual({ organizationId: result.organizationId, role: "owner" });
    expect(passwords).toEqual([expect.stringMatching(RANDOM_PASSWORD)]);
    expect(await getDocForTest("adminUsers", result.uid)).toMatchObject({
      organizationId: result.organizationId,
      role: "owner",
      displayName: "院長",
      isSuspended: false,
      deletedAt: null,
    });
    for (const action of ["organization.create", "admin.create"]) {
      expect(
        await countDocs("auditLogs", [
          ["organizationId", "==", result.organizationId],
          ["action", "==", action],
          ["actorKind", "==", "system"],
        ]),
      ).toBe(1);
    }
  });

  it("パスワード設定後に ID トークン → POST /auth/session → GET /admin/me が 200", async () => {
    await adminAuth().updateUser(result.uid, { password: TEST_PASSWORD });
    const cookieHeader = await loginAs(email);
    const me = await callRoute(getMe, { method: "GET", url: "/api/v1/admin/me", cookieHeader });
    expect(me.status).toBe(200);
  });

  it("同じメールアドレスで 2 回目は auth/email-already-exists で失敗し、文書が増えない", async () => {
    const before = await Promise.all(
      ["organizations", "adminUsers", "auditLogs"].map((c) => countDocs(c)),
    );
    await expect(
      createOwner(
        { orgName: "重複歯科", email, displayName: "院長" },
        { baseUrl: BASE_URL, print: () => undefined },
      ),
    ).rejects.toMatchObject({ code: "auth/email-already-exists" });
    const after = await Promise.all(
      ["organizations", "adminUsers", "auditLogs"].map((c) => countDocs(c)),
    );
    expect(after).toEqual(before);
  });

  it("登録の有無を確かめられなかったときは、登録が無いと取り違えずに、その失敗で止まる（組織も利用者も作らない）", async () => {
    const collections = ["organizations", "adminUsers", "auditLogs"];
    const before = await Promise.all(collections.map((c) => countDocs(c)));
    vi.spyOn(adminAuth(), "getUserByEmail").mockRejectedValueOnce(
      Object.assign(new Error("確かめられない"), { code: "auth/internal-error" }),
    );
    const out = capture();
    const newEmail = uniqueEmail("unknown-owner");
    await expect(
      createOwner(
        { orgName: "確かめ歯科", email: newEmail, displayName: "院長" },
        { baseUrl: BASE_URL, print: out.print },
      ),
    ).rejects.toMatchObject({ code: "auth/internal-error" });
    expect(out.lines).toEqual([]);
    expect(await Promise.all(collections.map((c) => countDocs(c)))).toEqual(before);
    await expect(adminAuth().getUserByEmail(newEmail)).rejects.toMatchObject({
      code: "auth/user-not-found",
    });
  });

  it("途中失敗のやり直し: Auth ユーザーだけがある状態から --organization-id で補完できる。それまでのパスワード（招待のリンクからの登録が途中で止まった人が決めた値など）では、もうログインできない（必ず英字と数字が入る乱数に替える。02 D02-39）", async () => {
    const org = await createTestOrganization("やり直し歯科");
    const partialEmail = uniqueEmail("partial-owner");
    const partial = await adminAuth().createUser({
      email: partialEmail,
      emailVerified: true,
      password: TEST_PASSWORD,
    });
    await expect(signInWithPassword(partialEmail, TEST_PASSWORD)).resolves.toBeTruthy();
    const updateUser = vi.spyOn(adminAuth(), "updateUser");
    const out = capture();
    const r = await createOwner(
      { organizationId: org.organizationId, email: partialEmail, displayName: "院長" },
      { baseUrl: BASE_URL, print: out.print },
    );
    expect(r).toMatchObject({ uid: partial.uid, recovered: true, inviteLink: null });
    expect(out.lines).toEqual([`責任者を補完しました: uid = ${partial.uid}`, FIRST_PASSWORD_LINE]);
    expect(updateUser.mock.calls).toEqual([
      [partial.uid, { password: expect.stringMatching(RANDOM_PASSWORD) }],
    ]);
    const user = await adminAuth().getUser(partial.uid);
    expect(user.customClaims).toEqual({ organizationId: org.organizationId, role: "owner" });
    // 本人が再設定メールで決める（パスワードでのログインの手段は残っている）
    expect(user.providerData.map((p) => p.providerId)).toContain("password");
    await expect(signInWithPassword(partialEmail, TEST_PASSWORD)).rejects.toThrow();
    // 補完済みのユーザーは 2 回目以降は失敗する
    await expect(
      createOwner(
        { organizationId: org.organizationId, email: partialEmail, displayName: "院長" },
        { baseUrl: BASE_URL, print: () => undefined },
      ),
    ).rejects.toMatchObject({ code: "auth/email-already-exists" });
  });

  it("hideInviteLink のときは招待リンクを出力しない（組織は作られ、戻り値にはリンクがある）", async () => {
    const out = capture();
    const r = await createOwner(
      { orgName: "ログ非表示歯科", email: uniqueEmail("hidden-link"), displayName: "院長" },
      { baseUrl: BASE_URL, print: out.print, hideInviteLink: true },
    );
    expect(out.lines).toEqual([
      `組織を作成しました: organizationId = ${r.organizationId}`,
      HIDDEN_LINK_LINE,
      `責任者を作成しました: uid = ${r.uid}`,
      FIRST_PASSWORD_LINE,
    ]);
    expect(r.inviteLink).toContain("/admin/signup?q=");
    expect(await getDocForTest("organizations", r.organizationId)).not.toBeNull();
  });

  it("入力誤りは UsageError（組織名なし・両方指定・存在しない組織・メール形式）", async () => {
    const deps = { baseUrl: BASE_URL, print: () => undefined };
    await expect(createOwner({ email: uniqueEmail("x"), displayName: "" }, deps)).rejects.toThrow(
      /--org-name/,
    );
    await expect(
      createOwner(
        { orgName: "a", organizationId: "abc", email: uniqueEmail("x"), displayName: "" },
        deps,
      ),
    ).rejects.toThrow(/同時に/);
    await expect(
      createOwner(
        { organizationId: "doesNotExist0000", email: uniqueEmail("x"), displayName: "" },
        deps,
      ),
    ).rejects.toThrow(/見つかりません/);
    await expect(
      createOwner({ orgName: "a", email: "not-an-email", displayName: "" }, deps),
    ).rejects.toThrow(/email/);
  });
});

describe("I-09 scripts/set-admin-role", () => {
  /** 操作の出力の行（接続先の行は main が出すので含まない） */
  async function run(opts: SetAdminRoleOptions): Promise<readonly string[]> {
    const out = capture();
    await setAdminRole(opts, { print: out.print });
    return out.lines;
  }

  /** 管理者 API（回答一覧）を呼んだ結果。組織が止まっていれば、停止していない admin も 403 ADMIN_SUSPENDED になる（11-8 §2.7.1） */
  async function access(cookieHeader: string): Promise<string> {
    const res = await callRoute(listResultsRoute, {
      method: "GET",
      url: "/api/v1/admin/results",
      cookieHeader,
    });
    return `${res.status} ${await errorCode(res)}`;
  }
  const OPEN = "200 null";
  const STOPPED = "403 ADMIN_SUSPENDED";

  it("--role / --suspend / --unsuspend / --sync / --delete", async () => {
    const email = uniqueEmail("role-script");
    const { uid, organizationId } = await createOwner(
      { orgName: "役割歯科", email, displayName: "院長" },
      { baseUrl: BASE_URL, print: () => undefined },
    );
    await adminAuth().updateUser(uid, { password: TEST_PASSWORD });

    // ただ 1 人の責任者の役割を admin に変えてから止めるので、どの操作でも組織の停止は始まりも解けもせず、その文は出ない（11-8 §2.7.4）
    expect(await run({ email, action: { kind: "role", role: "admin" } })).toEqual([
      `役割を admin に変更しました（全セッションを失効。本人は再ログインが必要）: uid = ${uid}`,
    ]);
    expect((await adminAuth().getUser(uid)).customClaims).toEqual({
      organizationId,
      role: "admin",
    });
    expect(await getDocForTest("adminUsers", uid)).toMatchObject({ role: "admin" });

    expect(await run({ uid, action: { kind: "suspend" } })).toEqual([
      `利用停止にしました（全セッションを失効）: uid = ${uid}`,
      INVITE_LINK_NOTICE,
    ]);
    expect((await adminAuth().getUser(uid)).disabled).toBe(true);
    expect(await getDocForTest("adminUsers", uid)).toMatchObject({ isSuspended: true });
    await expect(signInWithPassword(email, TEST_PASSWORD)).rejects.toThrow(/USER_DISABLED/);

    expect(await run({ uid, action: { kind: "unsuspend" } })).toEqual([
      `利用停止を解除しました: uid = ${uid}`,
    ]);
    expect((await adminAuth().getUser(uid)).disabled).toBe(false);
    expect(await getDocForTest("adminUsers", uid)).toMatchObject({ isSuspended: false });

    // クレームだけを owner に戻す → --sync で文書が追従する
    await adminAuth().setCustomUserClaims(uid, { organizationId, role: "owner" });
    expect(await run({ uid, action: { kind: "sync" } })).toEqual([
      `adminUsers 文書をクレームに合わせました: uid = ${uid}`,
    ]);
    expect(await getDocForTest("adminUsers", uid)).toMatchObject({ role: "owner" });
    expect(await run({ uid, action: { kind: "sync" } })).toEqual([
      `クレームと文書は一致しています（変更なし）: uid = ${uid}`,
    ]);

    expect(await run({ uid, action: { kind: "delete" } })).toEqual([
      `管理者を削除しました（論理削除。Auth ユーザーは無効化）: uid = ${uid}`,
      INVITE_LINK_NOTICE,
    ]);
    expect((await adminAuth().getUser(uid)).disabled).toBe(true);
    const doc = await getDocForTest("adminUsers", uid);
    expect(doc!.deletedAt).not.toBeNull();

    // 削除した人に --unsuspend は使えない（Auth だけが有効に戻り、管理画面は使えないままになるため）。02 §9.9 の戻し方のとおり、
    // deletedAt を null に戻してから --unsuspend にすると、またログインして管理者 API を使える（コンソールで行う手順なので、例外として
    // 直接書き込む。08 D08-18）
    await expect(run({ uid, action: { kind: "unsuspend" } })).rejects.toThrow(
      /^この管理者は削除済みです。停止の解除では元に戻りません（戻し方は 02 §9\.9）$/,
    );
    expect((await adminAuth().getUser(uid)).disabled).toBe(true);
    await writeDocForTest("adminUsers", uid, { ...doc!, deletedAt: null });
    expect(await run({ uid, action: { kind: "unsuspend" } })).toEqual([
      `利用停止を解除しました: uid = ${uid}`,
    ]);
    expect(await access(await loginAs(email))).toBe(OPEN);

    for (const action of [
      "admin.role_change",
      "admin.suspend",
      "admin.unsuspend",
      "admin.delete",
    ]) {
      expect(
        await countDocs("auditLogs", [
          ["targetId", "==", uid],
          ["action", "==", action],
        ]),
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it("M7-misc-27 --suspend で最後の有効な責任者を止めると、11-8 §2.7.4 の停止の文を結果の次の行に出す（責任者以外・残る責任者がいるとき・論理削除した責任者では出さない。止め直しても出す）", async () => {
    /** 止めて、出力の行を返す（いちばん後の、リンクの作り直しを勧める文は、いつも出るので除く） */
    const suspend = async (uid: string) => {
      const lines = await run({ uid, action: { kind: "suspend" } });
      expect(lines.at(-1)).toBe(INVITE_LINK_NOTICE);
      return lines.slice(0, -1);
    };
    const firstLine = (uid: string) => `利用停止にしました（全セッションを失効）: uid = ${uid}`;

    // 責任者 1 人＋admin: 責任者を止めると出る
    const single = await createTestOrganization("停止テスト組織");
    const owner = await createAdmin(single, "owner");
    const admin = await createAdmin(single, "admin");
    const stoppedLines = [firstLine(owner.uid), ORGANIZATION_STOPPED_NOTICE];
    expect(await suspend(owner.uid)).toEqual(stoppedLines);
    // 止めたのが責任者でなければ、組織が止まっていても出さない
    expect(await suspend(admin.uid)).toEqual([firstLine(admin.uid)]);
    // もう止まっている最後の責任者を止め直しても出す
    expect(await suspend(owner.uid)).toEqual(stoppedLines);
    // 論理削除した責任者は有効な責任者でないので、止めても出さない（組織は残る責任者の停止で止まったまま）
    const deleted = await createAdmin(single, "owner");
    await run({ uid: deleted.uid, action: { kind: "delete" } });
    expect(await suspend(deleted.uid)).toEqual([firstLine(deleted.uid)]);

    // 責任者 2 人: 1 人目では出ず、2 人目で出る
    const pair = await createTestOrganization("停止テスト組織");
    const first = await createAdmin(pair, "owner");
    const second = await createAdmin(pair, "owner");
    expect(await suspend(first.uid)).toEqual([firstLine(first.uid)]);
    expect(await suspend(second.uid)).toEqual([firstLine(second.uid), ORGANIZATION_STOPPED_NOTICE]);
  });

  it("M7-misc-27 どの操作でも、組織の停止が始まったとき・解けたときは 11-8 §2.7.4 の文を結果の次の行に出し、変わらないときは出さない（同じ組織の admin が管理者 API を呼べるかと合う）", async () => {
    const organization = await createTestOrganization("停止テスト組織");
    const owner = await createAdmin(organization, "owner");
    const second = await createAdmin(organization, "owner");
    const admin = await createAdmin(organization, "admin");
    const suspended = await createAdmin(organization, "admin");
    /** 操作して、結果の行に続く停止の知らせと、そのあとの admin の応答を返す（止めた・削除したときの、リンクの作り直しを勧める文は除く） */
    const act = async (uid: string, action: SetAdminRoleOptions["action"]) => {
      const [first, ...notices] = await run({ uid, action });
      expect(first).toMatch(new RegExp(`: uid = ${uid}$`));
      if (action.kind === "suspend" || action.kind === "delete") {
        expect(notices.pop()).toBe(INVITE_LINK_NOTICE);
      }
      return [notices, await access(admin.cookieHeader)];
    };
    const role = (value: "owner" | "admin") => ({ kind: "role", role: value }) as const;

    expect(await act(suspended.uid, { kind: "suspend" })).toEqual([[], OPEN]);
    expect(await act(owner.uid, { kind: "suspend" })).toEqual([[], OPEN]);
    // --role: 停止していない責任者を下げて、停止中の責任者だけが残ると始まる。責任者に戻すと解ける
    expect(await act(second.uid, role("admin"))).toEqual([[ORGANIZATION_STOPPED_NOTICE], STOPPED]);
    expect(await act(second.uid, role("owner"))).toEqual([[ORGANIZATION_RESUMED_NOTICE], OPEN]);
    // --delete: 停止していない責任者を外しても始まる。--unsuspend: 停止中の責任者の停止を解くと解ける（責任者以外では変わらない）
    expect(await act(second.uid, { kind: "delete" })).toEqual([
      [ORGANIZATION_STOPPED_NOTICE],
      STOPPED,
    ]);
    expect(await act(suspended.uid, { kind: "unsuspend" })).toEqual([[], STOPPED]);
    // --email で引いたときも同じ
    expect(await run({ email: owner.email, action: { kind: "unsuspend" } })).toEqual([
      `利用停止を解除しました: uid = ${owner.uid}`,
      ORGANIZATION_RESUMED_NOTICE,
    ]);
    expect(await access(admin.cookieHeader)).toBe(OPEN);
    // --delete: 停止中のただ 1 人の責任者を外すと、有効な責任者が 0 人になって解ける（0 人の組織は止めない。11-8 §2.7.1）
    expect(await act(owner.uid, { kind: "suspend" })).toEqual([
      [ORGANIZATION_STOPPED_NOTICE],
      STOPPED,
    ]);
    expect(await act(owner.uid, { kind: "delete" })).toEqual([[ORGANIZATION_RESUMED_NOTICE], OPEN]);
    // --role: 責任者が 0 人の組織で、停止中の管理者を責任者にすると始まる
    expect(await act(suspended.uid, { kind: "suspend" })).toEqual([[], OPEN]);
    expect(await act(suspended.uid, role("owner"))).toEqual([
      [ORGANIZATION_STOPPED_NOTICE],
      STOPPED,
    ]);
    // --sync: 文書の役割がクレームに合わせて変わると、--role と同じに解ける・始まる。変わらなければ出さない
    const setRoleClaim = (value: "owner" | "admin") =>
      adminAuth().setCustomUserClaims(suspended.uid, {
        organizationId: organization.organizationId,
        role: value,
      });
    await setRoleClaim("admin");
    expect(await act(suspended.uid, { kind: "sync" })).toEqual([
      [ORGANIZATION_RESUMED_NOTICE],
      OPEN,
    ]);
    await setRoleClaim("owner");
    expect(await act(suspended.uid, { kind: "sync" })).toEqual([
      [ORGANIZATION_STOPPED_NOTICE],
      STOPPED,
    ]);
    expect(await act(suspended.uid, { kind: "sync" })).toEqual([[], STOPPED]);
  });

  it("M7-misc-27 --sync で所属の組織が変わったときは、移る前と移った先の組織をそれぞれ比べ、どちらの組織かを付けて知らせる", async () => {
    const from = await createTestOrganization("停止テスト組織");
    const moving = await createAdmin(from, "owner");
    const suspendedOwner = await createAdmin(from, "owner");
    const fromAdmin = await createAdmin(from, "admin");
    const to = await createTestOrganization("停止テスト組織");
    const toOwner = await createAdmin(to, "owner");
    const toAdmin = await createAdmin(to, "admin");
    await run({ uid: suspendedOwner.uid, action: { kind: "suspend" } });
    await run({ uid: toOwner.uid, action: { kind: "suspend" } });
    expect(await access(fromAdmin.cookieHeader)).toBe(OPEN);
    expect(await access(toAdmin.cookieHeader)).toBe(STOPPED);

    // 手作業でクレームの組織だけが変わっている形。移る前の組織は停止中の責任者だけが残って止まり、移った先は動く責任者が入って解ける
    await adminAuth().setCustomUserClaims(moving.uid, {
      organizationId: to.organizationId,
      role: "owner",
    });
    expect(await run({ uid: moving.uid, action: { kind: "sync" } })).toEqual([
      `adminUsers 文書をクレームに合わせました: uid = ${moving.uid}`,
      `移る前の組織（${from.organizationId}）: ${ORGANIZATION_STOPPED_NOTICE}`,
      `移った先の組織（${to.organizationId}）: ${ORGANIZATION_RESUMED_NOTICE}`,
    ]);
    expect(await access(fromAdmin.cookieHeader)).toBe(STOPPED);
    expect(await access(toAdmin.cookieHeader)).toBe(OPEN);
  });

  it("引数の検査", async () => {
    expect(parseAction({ role: "owner" })).toEqual({ kind: "role", role: "owner" });
    expect(() => parseAction({})).toThrow(/いずれか 1 つ/);
    expect(() => parseAction({ suspend: true, delete: true })).toThrow(/いずれか 1 つ/);
    expect(() => parseAction({ role: "manager" })).toThrow(/--role/);
    await expect(run({ action: { kind: "sync" } })).rejects.toThrow(/--uid か --email/);
    await expect(run({ uid: "unknown-admin-uid", action: { kind: "suspend" } })).rejects.toThrow(
      /adminUsers 文書が見つかりません/,
    );
    await expect(run({ email: uniqueEmail("none"), action: { kind: "sync" } })).rejects.toThrow(
      /見つかりません/,
    );
  });
});

describe("I-09 scripts/seed-local", () => {
  it("組織・オーナー・管理者・送信済み 10 人（求職者 8・幹部 2）・下書き 1 人を投入し、owner で 10 件・admin で 8 件が見える", async () => {
    const out = capture();
    const summary = await seedLocal(
      {
        ownerEmail: uniqueEmail("seed-owner"),
        adminEmail: uniqueEmail("seed-admin"),
        password: TEST_PASSWORD,
      },
      { baseUrl: BASE_URL, print: out.print },
    );
    expect(summary.submitted).toHaveLength(10);
    expect(summary.submitted.filter((s) => s.kind === "executive")).toHaveLength(2);
    const owner = await listResults({
      viewer: { uid: summary.ownerUid, organizationId: summary.organizationId, role: "owner" },
    });
    const admin = await listResults({
      viewer: { uid: summary.adminUid, organizationId: summary.organizationId, role: "admin" },
    });
    expect(owner).toHaveLength(10);
    expect(admin).toHaveLength(8);
    expect(owner.filter((r) => r.isExcluded)).toHaveLength(1);
    expect(new Set(owner.map((r) => r.teamCode))).toEqual(new Set(["A", "B", null]));
    // 下書きは Step 1 まで保存（lastSavedStepNo == 1）。利用履歴は送信のときに作るので、送信済みの 10 人の分だけ
    const draftSession = await getDocForTest<Record<string, unknown>>(
      "assessmentSessions",
      summary.draftSessionId,
    );
    expect(draftSession).toMatchObject({ status: "draft", lastSavedStepNo: 1 });
    expect(Object.keys(draftSession!.answers as object)).toHaveLength(41);
    expect(draftSession).not.toHaveProperty("lastSavedPageNo");
    expect(await countDocs("usageLogs", [["organizationId", "==", summary.organizationId]])).toBe(
      10,
    );
    expect(await countDocs("usageLogs", [["respondentId", "==", draftSession!.respondentId]])).toBe(
      0,
    );
    // 作ったオーナーでログインできる
    const ownerUser = await adminAuth().getUser(summary.ownerUid);
    const cookieHeader = await loginAs(ownerUser.email!);
    expect(
      (await callRoute(getMe, { method: "GET", url: "/api/v1/admin/me", cookieHeader })).status,
    ).toBe(200);
  });

  it("seedLongitudinalSample（経年比較の見本。11-7 §4.2。CLI の main が seedLocal の後に呼ぶ）を seedLocal の後に呼ぶと、同じ番号・氏名の求職者の 1 回目と既存スタッフの 2 回目（前回 = 1 回目）ができる。seedLocal の 10 人はそのままで、owner で 12 件・admin で 9 件、回答一覧（owner）は 2 回を 1 行にまとめて 11 行", async () => {
    const summary = await seedLocal(
      {
        ownerEmail: uniqueEmail("seed-owner"),
        adminEmail: uniqueEmail("seed-admin"),
        password: TEST_PASSWORD,
      },
      { baseUrl: BASE_URL, print: () => undefined },
    );
    expect(summary.submitted).toHaveLength(10);
    const sample = await seedLongitudinalSample(summary.organizationId);

    type Doc = Record<string, unknown>;
    const first = (await getDocForTest<Doc>("results", sample.firstResultId))!;
    const second = (await getDocForTest<Doc>("results", sample.secondResultId))!;
    expect(first).toMatchObject({
      organizationId: summary.organizationId,
      respondentKind: "applicant",
      employmentStatus: "candidate",
      previousResultId: null,
      deletedAt: null,
    });
    // 再受験は既存スタッフ・在籍（K-39 Q-33、K-28）で、送信のときに 1 回目とつながる（11-1 §2.7.3）
    expect(second).toMatchObject({
      organizationId: summary.organizationId,
      respondentKind: "executive",
      employmentStatus: "employed",
      previousResultId: sample.firstResultId,
      deletedAt: null,
    });
    const firstRespondent = (await getDocForTest<Doc>(
      "respondents",
      first.respondentId as string,
    ))!;
    const secondRespondent = (await getDocForTest<Doc>(
      "respondents",
      second.respondentId as string,
    ))!;
    expect(firstRespondent).toMatchObject({ name: "テストテスト 経年", previousResultId: null });
    expect(secondRespondent).toMatchObject({
      name: "テストテスト 経年",
      kind: "executive",
      previousResultId: sample.firstResultId,
      phoneNumber: firstRespondent.phoneNumber,
      occupationCode: firstRespondent.occupationCode,
    });

    const owner = await listResults({
      viewer: { uid: summary.ownerUid, organizationId: summary.organizationId, role: "owner" },
    });
    const admin = await listResults({
      viewer: { uid: summary.adminUid, organizationId: summary.organizationId, role: "admin" },
    });
    expect(owner).toHaveLength(12);
    expect(admin).toHaveLength(9);
    expect(admin.map((r) => r.resultId)).not.toContain(sample.secondResultId);
    expect(await countDocs("usageLogs", [["organizationId", "==", summary.organizationId]])).toBe(
      12,
    );
    // 回答一覧は同じ人の受験を 1 行にまとめる（代表は新しい 2 回目。11-2 §2.2）
    const ownerUser = await adminAuth().getUser(summary.ownerUid);
    const list = await callRoute(listResultsRoute, {
      method: "GET",
      url: "/api/v1/admin/results",
      cookieHeader: await loginAs(ownerUser.email!),
    });
    expect(list.status).toBe(200);
    const rows = ((await list.json()) as ResultListDto).rows;
    expect(rows).toHaveLength(11);
    expect(
      rows.find((r) => r.resultId === sample.secondResultId)?.exams.map((e) => e.resultId),
    ).toEqual([sample.secondResultId, sample.firstResultId]);
  });

  it("Emulator の環境変数が無い場合は拒否する", async () => {
    const saved = process.env.FIRESTORE_EMULATOR_HOST;
    const { resetEnvCacheForTest } = await import("@/lib/utils/env");
    try {
      delete process.env.FIRESTORE_EMULATOR_HOST;
      process.env.FIREBASE_SERVICE_ACCOUNT_KEY = "";
      resetEnvCacheForTest();
      await expect(
        seedLocal(
          { ownerEmail: uniqueEmail("x"), adminEmail: uniqueEmail("y"), password: TEST_PASSWORD },
          { baseUrl: BASE_URL, print: () => undefined },
        ),
      ).rejects.toThrow();
    } finally {
      process.env.FIRESTORE_EMULATOR_HOST = saved;
      resetEnvCacheForTest();
    }
  });
});

describe("I-09 CLI（子プロセス）", () => {
  it("pnpm owner:create 相当の起動で組織とオーナーが作られ、招待リンクが 1 回表示される", async () => {
    const email = uniqueEmail("cli-owner");
    const { stdout } = await promisify(execFile)(
      "pnpm",
      ["-s", "owner:create", "--org-name", "CLI 歯科", "--email", email, "--display-name", "院長"],
      { env: { ...process.env }, timeout: 60_000 },
    );
    expect(stdout.match(/\/admin\/signup\?q=/g)).toHaveLength(1);
    expect(stdout).toContain("Firebase Emulator");
    const user = await adminAuth().getUserByEmail(email);
    expect(user.customClaims?.role).toBe("owner");
  });

  it("firebase-ops と同じ引数（--hide-invite-link を付ける。10 K-12）の pnpm -s owner:create は、標準出力にも標準エラーにも、招待リンク・メールアドレス・氏名・組織名を出さない", async () => {
    const email = uniqueEmail("cli-hidden");
    const displayName = "テストテスト 責任者";
    const orgName = "テストテスト サロン";
    const { stdout, stderr } = await promisify(execFile)(
      "pnpm",
      [
        ...["-s", "owner:create", "--email", email, "--display-name", displayName],
        ...["--hide-invite-link", "--org-name", orgName],
      ],
      // Node 自身の警告を、標準エラーに混ぜない
      { env: { ...process.env, NODE_NO_WARNINGS: "1" }, timeout: 60_000 },
    );
    const { uid, customClaims } = await adminAuth().getUserByEmail(email);
    expect(stdout.trimEnd().split("\n")).toEqual([
      "接続先: Firebase Emulator demo-tekisei",
      `組織を作成しました: organizationId = ${customClaims?.organizationId}`,
      HIDDEN_LINK_LINE,
      `責任者を作成しました: uid = ${uid}`,
      FIRST_PASSWORD_LINE,
    ]);
    expect(stderr).toBe("");
  });

  it("M7-misc-27 pnpm -s admin:set-role --email … --suspend で最後の有効な責任者を止めると、標準出力は接続先・結果・11-8 §2.7.4 の文・リンクの作り直しを勧める文の 4 行で、標準出力にも標準エラーにもメールアドレスと氏名を含まない（-s を付けないと、pnpm が --email の値を含むコマンドの行を出す）", async () => {
    const organization = await createTestOrganization("停止テスト組織");
    const displayName = "テストテスト 停止確認";
    const owner = await createAdmin(organization, "owner", displayName);
    await createAdmin(organization, "admin");
    const { stdout, stderr } = await promisify(execFile)(
      "pnpm",
      ["-s", "admin:set-role", "--email", owner.email, "--suspend"],
      { env: { ...process.env }, timeout: 60_000 },
    );
    const lines = stdout.trimEnd().split("\n");
    expect(lines[0]).toMatch(/^接続先: Firebase Emulator /);
    expect(lines.slice(1)).toEqual([
      `利用停止にしました（全セッションを失効）: uid = ${owner.uid}`,
      ORGANIZATION_STOPPED_NOTICE,
      INVITE_LINK_NOTICE,
    ]);
    expect(stdout).not.toContain(owner.email);
    expect(stdout).not.toContain("@");
    expect(stdout).not.toContain(displayName);
    expect(stderr).not.toContain(owner.email);
    expect(stderr).not.toContain(displayName);
    expect(await getDocForTest("adminUsers", owner.uid)).toMatchObject({ isSuspended: true });
  });

  it("firebase-ops のほかの操作（--unsuspend・--role・--sync・--delete）と --uid も、CLI の引数から動く（02 §9.9）", async () => {
    const organization = await createTestOrganization("停止テスト組織");
    await createAdmin(organization, "owner");
    const { uid } = await createAdmin(organization, "admin");
    for (const [args, message] of [
      [["--unsuspend"], "利用停止を解除しました"],
      [
        ["--role", "owner"],
        "役割を owner に変更しました（全セッションを失効。本人は再ログインが必要）",
      ],
      [["--sync"], "クレームと文書は一致しています（変更なし）"],
      [["--delete"], "管理者を削除しました（論理削除。Auth ユーザーは無効化）"],
    ] as const) {
      const { stdout } = await promisify(execFile)(
        "pnpm",
        ["-s", "admin:set-role", "--uid", uid, ...args],
        { env: { ...process.env }, timeout: 60_000 },
      );
      expect(stdout.trimEnd().split("\n").slice(1)).toEqual([
        `${message}: uid = ${uid}`,
        ...(args[0] === "--delete" ? [INVITE_LINK_NOTICE] : []),
      ]);
    }
  });

  it("入力誤りは終了コード 2", async () => {
    const error = await promisify(execFile)("pnpm", ["-s", "owner:create", "--org-name", "x"], {
      env: { ...process.env },
      timeout: 60_000,
    }).then(
      () => null,
      (e: unknown) => e as { code?: number; stderr?: string },
    );
    expect(error?.code).toBe(2);
    expect(error?.stderr).toContain("--email");
  });
});

describe("scripts/verify-firebase（Emulator に対する動作確認。実際に動かす先は本番のプロジェクト。10 K-13）", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Emulator でも成立する項目（1・2・3a・3c・4・6・7b・23・24）が成立し、一時データを残さない。利用者を作るときと自己登録を試すときのパスワードは、必ず英字と数字が入る（パスワード ポリシーで断られたのを、自己登録の拒否と取り違えない）", async () => {
    const createUser = vi.spyOn(adminAuth(), "createUser");
    const request = vi.spyOn(globalThis, "fetch");
    const { verifyFirebase } = await import("@/scripts/verify-firebase");
    const results = await verifyFirebase({
      apiKey: "demo-api-key",
      identityToolkitBase: `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com`,
    });
    const byId = Object.fromEntries(results.map((r) => [r.id, r]));
    for (const id of ["1", "2", "3a", "3c", "4", "6", "7b", "23", "24"]) {
      expect(byId[id]?.status, `${id}: ${byId[id]?.detail}`).toBe("成立");
    }
    // Emulator はインデックスを強制せず（3b）、自己登録の無効化設定も無い（7a）
    expect(byId["3b"]?.status).toBe("要確認");
    expect(byId["7a"]?.status).toBe("不成立");
    expect(await countDocs("_verifyFirebase")).toBe(0);
    const users = await adminAuth().listUsers(1000);
    expect(users.users.filter((u) => u.email?.startsWith("verify-"))).toEqual([]);
    const signUp = request.mock.calls.find(([url]) => String(url).includes("accounts:signUp"));
    const signUpBody = JSON.parse(String(signUp?.[1]?.body)) as { readonly password: string };
    expect([createUser.mock.calls[0]?.[0].password, signUpBody.password]).toEqual([
      expect.stringMatching(RANDOM_PASSWORD),
      expect.stringMatching(RANDOM_PASSWORD),
    ]);
  });

  it("3c の結果は「19 件すべて成功」。verifyFirebase() の前後で、今あるどの文書（作成と更新の時刻を含む）もどの利用者も変わらず、増えも減りもしない（本番のプロジェクトで動かすので、既存のデータに触れない）", async () => {
    const { verifyFirebase } = await import("@/scripts/verify-firebase");
    /** 全コレクションの文書（道筋と、作成・更新の時刻）と、Auth の全利用者 */
    const snapshot = async () => {
      const collections = await adminFirestore().listCollections();
      const docs = await Promise.all(
        collections.map(async (collection) =>
          (await collection.get()).docs.map(
            (doc) => `${doc.ref.path} ${doc.createTime.valueOf()} ${doc.updateTime.valueOf()}`,
          ),
        ),
      );
      const { users } = await adminAuth().listUsers(1000);
      return {
        docs: docs.flat().sort(),
        users: users.map((user) => JSON.stringify(user.toJSON())).sort(),
      };
    };
    const before = await snapshot();
    // 比べる相手がある（このファイルの前のテストが作った組織・管理者・受験と、その利用者）
    expect([...new Set(before.docs.map((doc) => doc.split("/")[0]))]).toEqual(
      expect.arrayContaining(["organizations", "adminUsers", "results", "usageLogs", "auditLogs"]),
    );
    expect(before.users.length).toBeGreaterThan(0);
    const results = await verifyFirebase({
      apiKey: "demo-api-key",
      identityToolkitBase: `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com`,
    });
    expect(results.find((r) => r.id === "3c")).toMatchObject({
      status: "成立",
      detail: "19 件すべて成功",
    });
    expect(await snapshot()).toEqual(before);
  });

  it("3c は、決めた名前の 19 件を、その名前のクエリの形（コレクションと、条件・並びの項目）で順に発行する（読む項目と読み方まで同じクエリは、母集団の組織とチームの 2 件だけ）。複合インデックスの定義（firestore.indexes.json）のうち使わないのは、運用・テスト用の Q7・Q12 の 2 本だけ。インデックスが無いときのように失敗すると「不成立」で、失敗したクエリの名前を全部出す（Emulator はインデックスを強制しないので、失敗はテストで作る）", async () => {
    const { verifyFirebase } = await import("@/scripts/verify-firebase");
    /** コレクションと、条件と並びに使う項目（並びの向きと順は I-50 が見る） */
    const shape = (collection: string, fields: readonly string[]) =>
      `${collection}: ${[...new Set(fields)].sort().join(", ")}`;
    const structuredOf = (query: Query) =>
      (
        query as unknown as {
          toStructuredQuery(): {
            from: readonly [{ collectionId: string }];
            where?: unknown;
            orderBy?: unknown;
          };
        }
      ).toStructuredQuery();
    const shapeOf = (query: Query) => {
      const { from, where, orderBy } = structuredOf(query);
      const paths = JSON.stringify([where, orderBy]).matchAll(/"fieldPath":"([^"]+)"/g);
      return shape(
        from[0].collectionId,
        [...paths].map((m) => m[1] ?? ""),
      );
    };
    const issued: string[] = [];
    /** 読み方（get・トランザクション・count）と、クエリの全部（条件の値・読む項目・件数の上限を含む）。行の中身の取り違えを見る */
    const issuedInFull: string[] = [];
    const fail = (query: Query, how: "get" | "transaction" | "count"): Promise<never> => {
      issued.push(shapeOf(query));
      issuedInFull.push(`${how} ${JSON.stringify(structuredOf(query))}`);
      return Promise.reject(Object.assign(new Error("The query requires an index."), { code: 9 }));
    };
    const originalGet = Query.prototype.get;
    // 一時コレクションのクエリ（1〜3b と終わりの片付け）は、そのまま動かす
    vi.spyOn(Query.prototype, "get").mockImplementation(function (this: Query) {
      return shapeOf(this).startsWith("_verifyFirebase: ")
        ? originalGet.call(this)
        : fail(this, "get");
    });
    vi.spyOn(Transaction.prototype, "get").mockImplementation((target: unknown) =>
      fail(target as Query, "transaction"),
    );
    const countPrototype = Object.getPrototypeOf(adminFirestore().collection("probe").count()) as {
      readonly query: Query;
      get(): Promise<unknown>;
    };
    vi.spyOn(countPrototype, "get").mockImplementation(function (this: typeof countPrototype) {
      return fail(this.query, "count");
    });
    const results = await verifyFirebase({
      apiKey: "demo-api-key",
      identityToolkitBase: `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com`,
    }).finally(() => vi.restoreAllMocks());

    const Q1 = "results: deletedAt, organizationId";
    const NEXT = "results: deletedAt, organizationId, previousResultId";
    const Q3 = "results: deletedAt, organizationId, submittedAt";
    const Q4 = "results: deletedAt, organizationId, respondentKind, submittedAt";
    /** 3c のクエリの名前と、その名前のクエリの形（発行する順） */
    const queries: ReadonlyArray<readonly [name: string, shape: string]> = [
      ["Q1（改） fetchPopulation(組織)", Q1],
      ["Q1（改） fetchPopulation(チーム)", Q1],
      ["Q-M7-1 nextResultsQuery(登録)", NEXT],
      ["Q-M7-1 nextResultsQuery(送信のトランザクション)", NEXT],
      ["Q-M7-1 nextResultsQuery(組み合わせのトランザクション)", NEXT],
      ["Q-M7-1 findNextResult", NEXT],
      ["Q3 listResults(owner)", Q3],
      ["Q4 listResults(admin)", Q4],
      ["Q3 listResultLinks", Q3],
      ["Q3 listResultsForSimilarity(owner)", Q3],
      ["Q4 listResultsForSimilarity(admin)", Q4],
      ["Q5（改） listUsageLogs(owner)", "usageLogs: organizationId, submittedAt"],
      ["Q6（改） listUsageLogs(admin)", "usageLogs: organizationId, respondentKind, submittedAt"],
      ["Q8 listAdminUsers", "adminUsers: createdAt, deletedAt, organizationId"],
      ["Q-M7-2 listActiveOwners", "adminUsers: deletedAt, organizationId, role"],
      ["Q9 findOrganizationByInviteTokenHash", "organizations: deletedAt, inviteTokenHash"],
      ["Q10 getSessionByTokenHash", "assessmentSessions: sessionTokenHash"],
      ["Q11 countRecentAuditLogs", "auditLogs: action, createdAt, ipAddress, organizationId"],
      ["Q14 countAiAnalysesSince", "aiAnalyses: createdAt, organizationId"],
    ];
    expect(queries).toHaveLength(19);
    const check = results.find((r) => r.id === "3c");
    expect(check?.status).toBe("不成立");
    expect(check?.detail.replace(/^失敗: /, "").split(" / ")).toEqual(
      queries.map(([name]) => `${name}（failed-precondition: The query requires an index.）`),
    );
    expect(issued).toEqual(queries.map(([, shape]) => shape));
    // 形が同じ行（Q-M7-1 の 4 つ、Q3 の 3 つ、Q4 の 2 つ）は、読む項目・件数の上限・読み方のどれかが違う。全部が同じなのは、母集団の
    // 組織とチーム（チームは読んだあとに絞る）だけ。ある行が、ほかの行の関数を呼んでいると、同じものが増える
    expect(issuedInFull).toHaveLength(queries.length);
    expect(issuedInFull[0]).toBe(issuedInFull[1]);
    expect(new Set(issuedInFull).size).toBe(queries.length - 1);
    const { indexes } = JSON.parse(readFileSync("firebase/firestore.indexes.json", "utf8")) as {
      indexes: ReadonlyArray<{
        collectionGroup: string;
        fields: ReadonlyArray<{ fieldPath: string }>;
      }>;
    };
    expect(
      indexes
        .map((index) =>
          shape(
            index.collectionGroup,
            index.fields.map((field) => field.fieldPath),
          ),
        )
        .filter((definition) => !issued.includes(definition)),
    ).toEqual(["aiAnalyses: createdAt, resultId", "auditLogs: createdAt, organizationId"]);
    expect(await countDocs("_verifyFirebase")).toBe(0);
  });

  it("CLI（pnpm firebase:verify と同じ tsx 起動）は、項目ごとに「[成立] 3c. …」の形の行と、その次の行に結果を出し、「不成立」が 1 つでもあれば終了コード 1 で終わる（Emulator では 7a が「不成立」）。一時の利用者のメールアドレスは出さない", async () => {
    const error = await promisify(execFile)("pnpm", ["-s", "firebase:verify"], {
      env: { ...process.env },
      timeout: 60_000,
    }).then(
      () => null,
      (e: unknown) => e as { code?: number; stdout?: string; stderr?: string },
    );
    expect(error?.code).toBe(1);
    const lines = (error?.stdout ?? "").trimEnd().split("\n");
    expect(lines[0]).toMatch(/^接続先: Firebase Emulator /);
    expect(lines[lines.findIndex((line) => line.startsWith("[成立] 3c. ")) + 1]).toBe(
      "    19 件すべて成功",
    );
    expect(lines.flatMap((line) => /^\[不成立\] (\w+)\. /.exec(line)?.[1] ?? [])).toEqual(["7a"]);
    expect((error?.stdout ?? "") + (error?.stderr ?? "")).not.toContain("@");
  });
});
