// 役割変更・利用停止・管理者削除・クレームとの同期（02 §9.9、04 D04-50）。pnpm admin:set-role
//
//   pnpm admin:set-role --email admin@example.com --role owner
//   pnpm admin:set-role --uid <uid> --suspend      （利用停止。Auth の無効化 + 全セッション失効）
//   pnpm admin:set-role --uid <uid> --unsuspend    （停止解除。本人は再ログインが必要）
//   pnpm admin:set-role --uid <uid> --delete       （論理削除。Auth ユーザーは無効化のみで削除しない）
//   pnpm admin:set-role --uid <uid> --sync         （adminUsers 文書をカスタムクレームに合わせる）
//
// --suspend で組織の有効な責任者が全員停止になると、組織の管理者全員が管理画面を使えなくなる（11-8 §2.7.1・§2.7.4。そのときは
// 出力の 2 行目で知らせる）。出力に氏名・メールアドレスは出さない（--email で引いたときも。K-17）。ただし pnpm は、実行するコマンドの
// 行（--email の値を含む）を標準出力に出すので、出力を記録に残すときは pnpm -s admin:set-role … のように -s を付けるか --uid を使う
import { parseArgs } from "node:util";

import {
  changeAdminRole,
  deleteAdminAccount,
  setAdminSuspended,
  syncAdminUserFromClaims,
} from "../lib/auth/admin-accounts";
import { isSuspendedByOwners } from "../lib/auth/organization-stop";
import type { AdminUser } from "../lib/db/domain";
import { getAdminUser, listActiveOwners } from "../lib/db/repositories/admin-users-repository";
import { ADMIN_ROLES, type AdminRole } from "../lib/db/types";
import { adminAuth } from "../lib/firebase/admin";
import { firebaseAdminEnv } from "../lib/utils/env";
import { isEntryPoint, runMain, UsageError } from "./lib/cli";
import { loadDotEnvLocal } from "./lib/load-env";

export type AdminRoleAction =
  | { readonly kind: "role"; readonly role: AdminRole }
  | { readonly kind: "suspend" }
  | { readonly kind: "unsuspend" }
  | { readonly kind: "delete" }
  | { readonly kind: "sync" };

export interface SetAdminRoleOptions {
  readonly uid?: string | undefined;
  readonly email?: string | undefined;
  readonly action: AdminRoleAction;
}

/** 責任者の停止で組織の有効な責任者が全員停止になったときに、結果の行に続けて出す文（11-8 §2.7.4） */
export const ORGANIZATION_STOPPED_NOTICE =
  "この組織の有効な責任者が全員停止になったため、組織の管理者全員が管理画面を使えなくなります";

export interface SetAdminRoleResult {
  readonly uid: string;
  readonly message: string;
  readonly notice: string | null; // --suspend で組織が止まったときだけ ORGANIZATION_STOPPED_NOTICE。ほかは null
}

/** 引数（--role / --suspend / --unsuspend / --delete / --sync）から操作を 1 つだけ決める */
export function parseAction(values: {
  readonly role?: string | undefined;
  readonly suspend?: boolean | undefined;
  readonly unsuspend?: boolean | undefined;
  readonly delete?: boolean | undefined;
  readonly sync?: boolean | undefined;
}): AdminRoleAction {
  const actions: AdminRoleAction[] = [];
  if (values.role !== undefined) {
    if (!(ADMIN_ROLES as readonly string[]).includes(values.role)) {
      throw new UsageError(`--role は ${ADMIN_ROLES.join(" / ")} のいずれかです`);
    }
    actions.push({ kind: "role", role: values.role as AdminRole });
  }
  if (values.suspend) actions.push({ kind: "suspend" });
  if (values.unsuspend) actions.push({ kind: "unsuspend" });
  if (values.delete) actions.push({ kind: "delete" });
  if (values.sync) actions.push({ kind: "sync" });
  if (actions.length !== 1) {
    throw new UsageError(
      "--role / --suspend / --unsuspend / --delete / --sync のいずれか 1 つを指定してください",
    );
  }
  return actions[0]!;
}

async function resolveUid(opts: SetAdminRoleOptions): Promise<string> {
  if (opts.uid && opts.email) throw new UsageError("--uid と --email は同時に指定できません");
  if (opts.uid) return opts.uid;
  if (!opts.email) throw new UsageError("--uid か --email を指定してください");
  try {
    return (await adminAuth().getUserByEmail(opts.email)).uid;
  } catch {
    throw new UsageError("指定したメールアドレスのユーザーが見つかりません");
  }
}

/**
 * 止めた人が有効な責任者（役割 owner・deletedAt が null）で、止めたあとに組織の有効な責任者が全員停止なら真（11-8 §2.7.4）。
 * 止めたあとの状態だけで判定する（もう止まっている最後の責任者を止め直しても真）
 */
async function stopsOrganization(target: AdminUser | null): Promise<boolean> {
  if (!target || target.role !== "owner" || target.deletedAt !== null) return false;
  return isSuspendedByOwners(await listActiveOwners(target.organizationId));
}

/** 操作を実行し、結果の説明文を返す */
export async function setAdminRole(opts: SetAdminRoleOptions): Promise<SetAdminRoleResult> {
  const uid = await resolveUid(opts);
  const action = opts.action;
  switch (action.kind) {
    case "role":
      await changeAdminRole({ uid, role: action.role });
      return {
        uid,
        message: `役割を ${action.role} に変更しました（全セッションを失効。本人は再ログインが必要）`,
        notice: null,
      };
    case "suspend": {
      const target = await getAdminUser(uid);
      await setAdminSuspended({ uid, isSuspended: true });
      return {
        uid,
        message: "利用停止にしました（全セッションを失効）",
        notice: (await stopsOrganization(target)) ? ORGANIZATION_STOPPED_NOTICE : null,
      };
    }
    case "unsuspend":
      await setAdminSuspended({ uid, isSuspended: false });
      return { uid, message: "利用停止を解除しました", notice: null };
    case "delete":
      await deleteAdminAccount({ uid });
      return {
        uid,
        message: "管理者を削除しました（論理削除。Auth ユーザーは無効化）",
        notice: null,
      };
    case "sync": {
      const { changed } = await syncAdminUserFromClaims({ uid });
      return {
        uid,
        message: changed
          ? "adminUsers 文書をクレームに合わせました"
          : "クレームと文書は一致しています（変更なし）",
        notice: null,
      };
    }
  }
}

/** 標準出力の行。1 行目は結果と uid、組織が止まったときは 2 行目に 11-8 §2.7.4 の文（氏名・メールアドレスは出さない。K-17） */
export function outputLines(result: SetAdminRoleResult): readonly string[] {
  const first = `${result.message}: uid = ${result.uid}`;
  return result.notice === null ? [first] : [first, result.notice];
}

async function main(): Promise<void> {
  loadDotEnvLocal();
  const { values } = parseArgs({
    options: {
      uid: { type: "string" },
      email: { type: "string" },
      role: { type: "string" },
      suspend: { type: "boolean" },
      unsuspend: { type: "boolean" },
      delete: { type: "boolean" },
      sync: { type: "boolean" },
    },
    strict: true,
  });
  const action = parseAction(values);
  const env = firebaseAdminEnv();
  console.log(
    `接続先: ${env.FIRESTORE_EMULATOR_HOST ? "Firebase Emulator" : "Firebase プロジェクト"} ${env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}`,
  );
  const result = await setAdminRole({ uid: values.uid, email: values.email, action });
  for (const line of outputLines(result)) console.log(line);
}

if (isEntryPoint(import.meta.url)) void runMain(main);
