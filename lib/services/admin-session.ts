// ログイン・ログアウト（04 §6.1、§6.2）
import type { CreateSessionInput } from "./schemas/auth";
import {
  createAdminSessionCookie,
  revokeAdminSessions,
  verifyAdminSessionCookie,
} from "@/lib/auth/session-cookie";

/** ID トークン → セッション Cookie（7 日）。クレーム・adminUsers は検査しない（D04-54） */
export async function createAdminSession(
  input: CreateSessionInput,
  now: Date = new Date(),
): Promise<{ readonly cookie: string; readonly expiresAt: Date }> {
  const { cookie, expiresAt } = await createAdminSessionCookie(input.idToken, now);
  return { cookie, expiresAt };
}

/**
 * 使えるセッション Cookie なら、その利用者の全セッションを失効させる（他端末のログインも切れる。Firebase の失効は利用者単位）。失効・
 * 期限切れ・不正な Cookie では何もしない（端末に残った古い Cookie でのログアウトで、その人の今のログインを切らない）
 */
export async function destroyAdminSession(cookie: string | null): Promise<void> {
  if (!cookie) return;
  const session = await verifyAdminSessionCookie(cookie);
  if (session) await revokeAdminSessions(session.uid);
}
