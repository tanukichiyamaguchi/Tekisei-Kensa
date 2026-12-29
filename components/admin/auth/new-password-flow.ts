// 新しいパスワードの設定の画面（M-03）の動き（11-8 §2.13.3）: 再設定のリンクのコードの確かめと、「変更する」。Firebase の操作・
// ログアウト・画面の移動は env で受け取る（M7-misc-13 の単体テストで差し替える）
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { AUTH_TEXTS } from "@/lib/presentation/auth-texts";
import { passwordProblem } from "@/lib/presentation/form-errors";
import { AdminAuthError } from "@/lib/utils/admin-auth";

export interface VerifyCodeEnv {
  /** lib/utils/admin-auth.ts の verifyResetCode（戻り値のメールアドレスは使わない） */
  readonly verifyResetCode: (oobCode: string) => Promise<unknown>;
}

/**
 * コードを確かめる。ready: カードを出す、invalid: 無効・期限切れ（T-23 と「ログイン画面へ」を出す）。通信の失敗では、使えるリンクを無効と
 * 案内しないよう ready にし、「変更する」の失敗（T-33・T-23）で知らせる。例外を投げない
 */
export async function verifyCode(
  oobCode: string,
  env: VerifyCodeEnv,
): Promise<"ready" | "invalid"> {
  try {
    await env.verifyResetCode(oobCode);
    return "ready";
  } catch (error) {
    return error instanceof AdminAuthError && error.reason === "network" ? "ready" : "invalid";
  }
}

export interface NewPasswordInput {
  readonly oobCode: string;
  /** 「新しいパスワード」 */
  readonly password: string;
  /** 「新しいパスワードを再入力」 */
  readonly confirm: string;
}

export interface NewPasswordEnv {
  /** lib/utils/admin-auth.ts の completePasswordReset */
  readonly completePasswordReset: (oobCode: string, newPassword: string) => Promise<void>;
  /** lib/utils/admin-api.ts の logout（失敗すると投げる。setNewPassword は、失敗しても先へ進む） */
  readonly logout: () => Promise<void>;
  /** window.location.assign */
  readonly assign: (url: string) => void;
}

/** moved: 画面を移った。failed の message はエラーの通知の文、field は誤りの色にする欄（null は色を付けない） */
export type NewPasswordResult =
  | { readonly kind: "moved" }
  | {
      readonly kind: "failed";
      readonly message: string;
      readonly field: "password" | "confirm" | null;
    };

const failed = (message: string, field: "password" | "confirm" | null): NewPasswordResult => ({
  kind: "failed",
  message,
  field,
});

/** パスワードの変更の失敗。使えないパスワード・通信の失敗のほかは、リンクの無効・期限切れ（T-23） */
function completeFailure(error: unknown): NewPasswordResult {
  if (error instanceof AdminAuthError) {
    if (error.reason === "weak_password") return failed(AUTH_TEXTS.passwordRejected, "password");
    if (error.reason === "network") return failed(ADMIN_TEXTS.networkError, null);
  }
  return failed(ADMIN_TEXTS.resetLinkInvalid, null);
}

/**
 * 新しいパスワードを決め、ログアウトしてログイン画面へ移る（自動でログインしない。reset=1 でログイン画面が「リセット完了」を出す）。
 * 例外を投げない。ログアウトは、失敗しても（どの失敗でも）、ログイン画面へ移る: パスワードはもう変わっていて、この画面に残しても、もう一度
 * 「変更する」を押すと使い終わったコードの誤り（T-23）になる。変えた人の今までのログインは、Firebase が失効させている
 */
export async function setNewPassword(
  input: NewPasswordInput,
  env: NewPasswordEnv,
): Promise<NewPasswordResult> {
  const problem = passwordProblem(input.password);
  if (problem !== null) return failed(problem, "password");
  if (input.password !== input.confirm) return failed(AUTH_TEXTS.passwordMismatch, "confirm");
  try {
    await env.completePasswordReset(input.oobCode, input.password);
  } catch (error) {
    return completeFailure(error);
  }
  await env.logout().catch(() => undefined);
  env.assign("/admin/login?reset=1");
  return { kind: "moved" };
}
