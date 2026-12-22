// Auth + adminUsers の組み合わせ操作（02 §9.6、§9.7、§9.9）。scripts/ と POST /auth/invite が使う
import { randomBytes } from "node:crypto";

import type { UserRecord } from "firebase-admin/auth";

import { parseAdminClaims, toCustomClaims } from "./claims";
import type { RequestMeta } from "./claims";
import { revokeAdminSessions } from "./session-cookie";
import { COLLECTIONS } from "@/lib/db/collections";
import {
  createAdminUser,
  getAdminUser,
  isAlreadyExistsError,
  setAdminUserRole,
  setAdminUserSuspended,
  softDeleteAdminUser,
  syncAdminUserFields,
} from "@/lib/db/repositories/admin-users-repository";
import { appendAuditLog } from "@/lib/db/repositories/audit-logs-repository";
import type { AdminRole } from "@/lib/db/types";
import { adminAuth } from "@/lib/firebase/admin";
import { firebaseErrorCode } from "@/lib/services/firebase-errors";

export interface CreateAdminAccountInput {
  readonly email: string;
  readonly displayName: string;
  readonly organizationId: string;
  readonly role: AdminRole; // create-owner は "owner"、/auth/invite は "admin"
  readonly actorKind: "system" | "admin"; // 監査ログ（admin.create / admin.signup）
  readonly meta?: RequestMeta | null;
  /** 登録する人が決めたパスワード（11-8 §3.11）。渡すのは /auth/invite だけ。運用のスクリプトは渡さない（乱数になる） */
  readonly password?: string | undefined;
}

/** パスワードプロバイダを持たせるための乱数パスワード。誰にも開示しない（02 D02-39） */
function randomPassword(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * 手順 2〜4（クレーム → adminUsers 文書 → 監査ログ）。各手順は冪等（02 §9.6 の 5）。
 * パスワードは受け取らない（文書・監査ログに広げない。まとめて渡した値に混ざっていても型で拒む）
 */
export async function completeAdminAccount(
  input: Omit<CreateAdminAccountInput, "email" | "password"> & {
    readonly uid: string;
    readonly password?: never;
  },
): Promise<void> {
  await adminAuth().setCustomUserClaims(
    input.uid,
    toCustomClaims({ organizationId: input.organizationId, role: input.role }),
  );
  try {
    await createAdminUser({
      uid: input.uid,
      organizationId: input.organizationId,
      role: input.role,
      displayName: input.displayName,
    });
  } catch (error) {
    if (!isAlreadyExistsError(error)) throw error; // 既存なら成功扱い（再実行）
  }
  await appendAuditLog({
    organizationId: input.organizationId,
    actorKind: input.actorKind,
    actorUid: input.actorKind === "admin" ? input.uid : null,
    actorRole: input.actorKind === "admin" ? input.role : null,
    action: input.actorKind === "admin" ? "admin.signup" : "admin.create",
    targetCollection: COLLECTIONS.adminUsers,
    targetId: input.uid,
    details: { role: input.role },
    ipAddress: input.meta?.ipAddress ?? null,
    userAgent: input.meta?.userAgent ?? null,
  });
}

/**
 * createUser → setCustomUserClaims → createAdminUser → auditLogs。password があれば、その値と emailVerified: false で作る
 * （メールの持ち主を確かめていないため。11-8 §3.11）。無ければ乱数のパスワードと emailVerified: true（運用のスクリプト）。
 * メールアドレスが既に登録済みなら Firebase の auth/email-already-exists をそのまま投げる（呼び出し元が判断する）
 */
export async function createAdminAccount(
  input: CreateAdminAccountInput,
): Promise<{ readonly uid: string }> {
  // メールアドレスとパスワードを渡すのは Firebase Auth だけ
  const { email, password, ...account } = input;
  const user = await adminAuth().createUser({
    email,
    ...(account.displayName.length > 0 ? { displayName: account.displayName } : {}),
    emailVerified: password === undefined,
    password: password ?? randomPassword(),
  });
  await completeAdminAccount({ ...account, uid: user.uid });
  return { uid: user.uid };
}

/**
 * メールアドレスの Auth ユーザー。登録が無いときだけ null を返す（通信や鍵の失敗を、登録が無いと取り違えないように、ほかの失敗は投げる）
 */
export async function findAuthUserByEmail(email: string): Promise<UserRecord | null> {
  try {
    return await adminAuth().getUserByEmail(email);
  } catch (error) {
    if (firebaseErrorCode(error) === "auth/user-not-found") return null;
    throw error;
  }
}

/**
 * 途中失敗の回復（02 D02-40）: クレームが未設定かつ adminUsers 文書が無い既存ユーザーなら uid を返す。
 * それ以外（クレームまたは文書がある、ユーザーがいない）は null
 */
export async function findRecoverableUidByEmail(email: string): Promise<string | null> {
  const user = await findAuthUserByEmail(email);
  if (!user) return null;
  if (Object.keys(user.customClaims ?? {}).length > 0) return null;
  if (await getAdminUser(user.uid)) return null;
  return user.uid;
}

async function audit(
  uid: string,
  organizationId: string,
  action: string,
  details: Record<string, string | boolean>,
) {
  await appendAuditLog({
    organizationId,
    actorKind: "system",
    actorUid: null,
    actorRole: null,
    action,
    targetCollection: COLLECTIONS.adminUsers,
    targetId: uid,
    details,
    ipAddress: null,
    userAgent: null,
  });
}

async function requireExisting(uid: string) {
  const doc = await getAdminUser(uid);
  if (!doc) throw new Error("adminUsers 文書が見つかりません");
  return doc;
}

/** setCustomUserClaims（role 差し替え）→ revokeRefreshTokens → setAdminUserRole → auditLogs（admin.role_change） */
export async function changeAdminRole(input: {
  readonly uid: string;
  readonly role: AdminRole;
}): Promise<void> {
  const doc = await requireExisting(input.uid);
  await adminAuth().setCustomUserClaims(
    input.uid,
    toCustomClaims({ organizationId: doc.organizationId, role: input.role }),
  );
  await revokeAdminSessions(input.uid);
  await setAdminUserRole({ uid: input.uid, role: input.role });
  await audit(input.uid, doc.organizationId, "admin.role_change", {
    role: input.role,
    previousRole: doc.role,
  });
}

/** updateUser({ disabled }) → revokeRefreshTokens（停止時のみ）→ setAdminUserSuspended → auditLogs */
export async function setAdminSuspended(input: {
  readonly uid: string;
  readonly isSuspended: boolean;
}): Promise<void> {
  const doc = await requireExisting(input.uid);
  await adminAuth().updateUser(input.uid, { disabled: input.isSuspended });
  if (input.isSuspended) await revokeAdminSessions(input.uid);
  await setAdminUserSuspended({ uid: input.uid, isSuspended: input.isSuspended });
  await audit(
    input.uid,
    doc.organizationId,
    input.isSuspended ? "admin.suspend" : "admin.unsuspend",
    {},
  );
}

/** updateUser({ disabled: true }) → revokeRefreshTokens → softDeleteAdminUser → auditLogs（admin.delete）。Auth ユーザーは削除しない */
export async function deleteAdminAccount(input: { readonly uid: string }): Promise<void> {
  const doc = await requireExisting(input.uid);
  await adminAuth().updateUser(input.uid, { disabled: true });
  await revokeAdminSessions(input.uid);
  await softDeleteAdminUser({ uid: input.uid });
  await audit(input.uid, doc.organizationId, "admin.delete", {});
}

/** クレームと adminUsers 文書の organizationId / role を照合し、文書をクレームに合わせる（--sync） */
export async function syncAdminUserFromClaims(input: {
  readonly uid: string;
}): Promise<{ readonly changed: boolean }> {
  const doc = await requireExisting(input.uid);
  const user = await adminAuth().getUser(input.uid);
  const claims = parseAdminClaims(user.customClaims ?? {});
  if (!claims) throw new Error("カスタムクレームが未設定または不正です");
  if (claims.organizationId === doc.organizationId && claims.role === doc.role)
    return { changed: false };
  await syncAdminUserFields({
    uid: input.uid,
    organizationId: claims.organizationId,
    role: claims.role,
  });
  await audit(input.uid, claims.organizationId, "admin.role_change", {
    role: claims.role,
    synced: true,
  });
  return { changed: true };
}

/**
 * Firebase Auth の displayName・email・password を更新する（確認メールは送らない。D04-57）。PATCH /api/v1/admin/me（04 §5.1）と、
 * 招待の途中失敗の回復（11-8 §3.11 の 3）が使う
 */
export async function updateAdminAuthUser(
  uid: string,
  patch: {
    readonly displayName?: string | undefined;
    readonly email?: string | undefined;
    readonly password?: string | undefined;
  },
): Promise<void> {
  const properties: { displayName?: string; email?: string; password?: string } = {};
  if (patch.displayName !== undefined) properties.displayName = patch.displayName;
  if (patch.email !== undefined) properties.email = patch.email;
  if (patch.password !== undefined) properties.password = patch.password;
  if (Object.keys(properties).length === 0) return;
  await adminAuth().updateUser(uid, properties);
}

/**
 * パスワードを乱数に替える（02 D02-39）。運用のスクリプトが、途中で止まった利用者を補完する前に使う。招待のリンクからの登録
 * （11-8 §3.11）が途中で止まった利用者には、登録した人が決めたパスワードが残っているため
 */
export async function setRandomPassword(uid: string): Promise<void> {
  await updateAdminAuthUser(uid, { password: randomPassword() });
}

const GET_USERS_CHUNK = 100;

/** uid → Firebase Auth のメールアドレス（getUsers を 100 件ずつ。Auth に無い uid は null。04 §5.11） */
export async function getAdminEmails(
  uids: readonly string[],
): Promise<ReadonlyMap<string, string | null>> {
  const out = new Map<string, string | null>(uids.map((uid) => [uid, null]));
  for (let i = 0; i < uids.length; i += GET_USERS_CHUNK) {
    const chunk = uids.slice(i, i + GET_USERS_CHUNK);
    const { users } = await adminAuth().getUsers(chunk.map((uid) => ({ uid })));
    for (const user of users) out.set(user.uid, user.email ?? null);
  }
  return out;
}
