// パスワード再設定のポップアップの送信の動き（11-8 §2.13.1。ログイン画面とアカウント画面で共用）。メールの送信は env で受け取る
// （M7-misc-12 の単体テストで差し替える）
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { emailProblem } from "@/lib/presentation/auth-rules";

export interface RequestResetEnv {
  /** lib/utils/admin-auth.ts の requestPasswordReset（通信の失敗のほかは成功として扱う） */
  readonly requestPasswordReset: (email: string) => Promise<void>;
}

/**
 * sent: 送信のあとの形にする。invalid: 形が正しくないので送っていない（欄を誤りの色に）。failed: 通信の失敗（入力の形のまま）。
 * message はエラーの通知の文
 */
export type ResetRequestResult =
  | { readonly kind: "sent" }
  | { readonly kind: "invalid"; readonly message: string }
  | { readonly kind: "failed"; readonly message: string };

/** 再設定のメールを送る。形が正しければ、登録の有無にかかわらず同じ結果にする（K-31 ③）。例外を投げない */
export async function requestReset(
  email: string,
  env: RequestResetEnv,
): Promise<ResetRequestResult> {
  const problem = emailProblem(email);
  if (problem !== null) return { kind: "invalid", message: problem };
  try {
    await env.requestPasswordReset(email);
  } catch {
    return { kind: "failed", message: ADMIN_TEXTS.networkError };
  }
  return { kind: "sent" };
}
