// 役割変更・利用停止・管理者削除・クレームとの同期（02 §9.9、04 D04-50）。pnpm admin:set-role
//
//   pnpm admin:set-role --email admin@example.com --role owner
//   pnpm admin:set-role --uid <uid> --suspend      （利用停止。Auth の無効化 + 全セッション失効）
//   pnpm admin:set-role --uid <uid> --unsuspend    （停止解除。本人は再ログインが必要）
//   pnpm admin:set-role --uid <uid> --delete       （論理削除。Auth ユーザーは無効化のみで削除しない）
//   pnpm admin:set-role --uid <uid> --sync         （adminUsers 文書をカスタムクレームに合わせる）
//
// 本番では GitHub Actions の firebase-ops（task = set-admin-role）から実行する（10 K-12・K-55。画面での動かし方は 02 §9.9）。
// 実装者は Emulator に対してのみ実行する（01 §3.4）。
//
// 組織の有効な責任者が全員停止になると、組織の管理者全員が管理画面を使えなくなる（組織の停止。11-8 §2.7.1）。どの操作でも、組織の
// 停止が始まったとき・解けたときは、結果の次の行で知らせる（11-8 §2.7.4）。止めた・削除したときは、いちばん後の行で、管理者を追加する
// リンクの作り直しを勧める（リンクは管理者の全員に見え、控えていれば、止めたあとでも別のメールアドレスで登録できるため。02 §9.9.1）。
// 出力に氏名・メールアドレスは出さない（--email で引いたときも。K-17）。ただし pnpm は、実行するコマンドの行（--email の値を含む）を
// 標準出力に出すので、出力を記録に残すときは pnpm -s admin:set-role … のように -s を付けるか --uid を使う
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
import { firebaseErrorCode } from "../lib/services/firebase-errors";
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

/** 組織の停止が始まったときに、結果の行に続けて出す文（11-8 §2.7.4） */
export const ORGANIZATION_STOPPED_NOTICE =
  "この組織の有効な責任者が全員停止になったため、組織の管理者全員が管理画面を使えなくなります";

/** 組織の停止が解けたときに、結果の行に続けて出す文（11-8 §2.7.4） */
export const ORGANIZATION_RESUMED_NOTICE =
  "この組織の停止（有効な責任者が全員停止）が解けたため、利用停止にしていない管理者が管理画面を使えるようになります";

/**
 * 止めた・削除したときに、いちばん後の行に出す文（02 §9.9.1。画面の言葉は account-texts.ts と同じ）。公開の実行のページにも出るので、
 * することだけを書き、理由（上の説明）は書かない
 */
export const INVITE_LINK_NOTICE =
  "続けて、責任者がアカウント画面の「リンクを作り直す」を押してください（この人が知っている「管理者を追加するリンク」が使えなくなります）";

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
  } catch (error) {
    // 登録が無いときだけ「見つかりません」にする（通信や鍵の失敗を、登録が無いと取り違えないように）
    const code = firebaseErrorCode(error);
    if (code === "auth/user-not-found") {
      throw new UsageError("指定したメールアドレスのユーザーが見つかりません");
    }
    if (code === "auth/invalid-email") throw new UsageError("--email の形式が不正です");
    throw error;
  }
}

/** その組織の有効な責任者か（listActiveOwners と同じ条件。Q-M7-2） */
function isActiveOwnerOf(user: AdminUser | null, organizationId: string): user is AdminUser {
  return (
    user !== null &&
    user.organizationId === organizationId &&
    user.role === "owner" &&
    user.deletedAt === null
  );
}

/**
 * 操作の前と後で組織の停止を比べ、始まったとき・解けたときの文を返す（変わらなければ空。11-8 §2.7.4）。
 * - 操作が変えるのは対象の人の文書だけなので（同じ組織への別の操作が重ならなければ）、前の停止は、操作の前に読んだその人の文書
 *   （before）と、操作のあとに読んだほかの有効な責任者から計算する
 * - --sync で所属の組織が変わったときは、移る前と移った先の組織をそれぞれ比べ、どちらの組織かを文の前に付ける
 * - --suspend で止めたとき（suspended）は、もう止まっている組織の有効な責任者の止め直しでも、始まったときの文を返す
 */
async function organizationStopNotices(
  uid: string,
  before: AdminUser | null,
  suspended: boolean,
): Promise<readonly string[]> {
  const after = await getAdminUser(uid);
  const organizationIds = new Set(
    [before, after].flatMap((user) => (user ? [user.organizationId] : [])),
  );
  const notices: string[] = [];
  for (const organizationId of organizationIds) {
    const owners = await listActiveOwners(organizationId);
    const others = owners.filter((owner) => owner.id !== uid);
    const wasOwner = isActiveOwnerOf(before, organizationId);
    const wasStopped = isSuspendedByOwners(wasOwner ? [...others, before] : others);
    const isStopped = isSuspendedByOwners(owners);
    const suspendedAgain = suspended && wasOwner && isStopped;
    if (isStopped === wasStopped && !suspendedAgain) continue;
    const label =
      organizationIds.size === 1
        ? ""
        : `${organizationId === before?.organizationId ? "移る前" : "移った先"}の組織（${organizationId}）: `;
    notices.push(label + (isStopped ? ORGANIZATION_STOPPED_NOTICE : ORGANIZATION_RESUMED_NOTICE));
  }
  return notices;
}

/** 操作を実行し、結果の説明文を返す */
async function runAction(uid: string, action: AdminRoleAction): Promise<string> {
  switch (action.kind) {
    case "role":
      await changeAdminRole({ uid, role: action.role });
      return `役割を ${action.role} に変更しました（全セッションを失効。本人は再ログインが必要）`;
    case "suspend":
      await setAdminSuspended({ uid, isSuspended: true });
      return "利用停止にしました（全セッションを失効）";
    case "unsuspend":
      await setAdminSuspended({ uid, isSuspended: false });
      return "利用停止を解除しました";
    case "delete":
      await deleteAdminAccount({ uid });
      return "管理者を削除しました（論理削除。Auth ユーザーは無効化）";
    case "sync": {
      const { changed } = await syncAdminUserFromClaims({ uid });
      return changed
        ? "adminUsers 文書をクレームに合わせました"
        : "クレームと文書は一致しています（変更なし）";
    }
  }
}

/**
 * 操作を実行し、print に標準出力の行を渡す。1 行目は結果と uid、組織の停止が始まったとき・解けたときは、次の行に 11-8 §2.7.4 の文、
 * 止めた・削除したときは、いちばん後の行に INVITE_LINK_NOTICE（氏名・メールアドレスは出さない。K-17）。文書を書いたあと（監査ログ）で
 * 失敗したときも、停止が変わっていれば、その文を渡してから失敗にする（--suspend のほかは、やり直しでは前と後が同じになり、変わったことが
 * 分からないため）
 */
export async function setAdminRole(
  opts: SetAdminRoleOptions,
  deps: { readonly print: (line: string) => void },
): Promise<void> {
  const uid = await resolveUid(opts);
  const before = await getAdminUser(uid);
  if (before?.deletedAt && opts.action.kind === "unsuspend") {
    // 動かすと Auth だけが有効に戻り、管理画面は使えないまま「解除しました」と出る。取り消せたと取り違えないように止める
    throw new UsageError(
      "この管理者は削除済みです。停止の解除では元に戻りません（戻し方は 02 §9.9）",
    );
  }
  let message: string;
  try {
    message = await runAction(uid, opts.action);
  } catch (error) {
    // 停止の確かめも失敗したら、操作の失敗のほうを出す
    const notices = await organizationStopNotices(uid, before, false).catch(() => []);
    for (const notice of notices) deps.print(notice);
    throw error;
  }
  deps.print(`${message}: uid = ${uid}`);
  const { kind } = opts.action;
  const notices = await organizationStopNotices(uid, before, kind === "suspend");
  for (const notice of notices) deps.print(notice);
  if (kind === "suspend" || kind === "delete") deps.print(INVITE_LINK_NOTICE);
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
  await setAdminRole(
    { uid: values.uid, email: values.email, action },
    { print: (line) => console.log(line) },
  );
}

if (isEntryPoint(import.meta.url)) void runMain(main);
