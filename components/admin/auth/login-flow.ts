// ログイン画面（M-01）の動き（11-8 §2.11.3）: ログインの流れと、新しいパスワードを設定したあとの reset=1 の取り出し。ログイン・記録・画面の
// 移動は env で受け取る（M7-misc-14 の単体テストで差し替える）
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { AdminAuthError } from "@/lib/utils/admin-auth";

export interface EnterAdminEnv {
  /** lib/utils/admin-api.ts の recordLoginEvent */
  readonly recordLoginEvent: () => Promise<void>;
  /** window.location.assign */
  readonly assign: (url: string) => void;
}

/** ログインを記録してから url へ移る。記録に失敗しても移る（監査記録の欠落として扱う。04 §5.1）。管理者追加の登録も使う */
export async function enterAdmin(url: string, env: EnterAdminEnv): Promise<void> {
  try {
    await env.recordLoginEvent();
  } catch {
    // 失敗しても続ける
  }
  env.assign(url);
}

export interface LoginEnv extends EnterAdminEnv {
  /** lib/utils/admin-auth.ts の establishSession */
  readonly establishSession: (email: string, password: string) => Promise<void>;
}

/**
 * ログインして next へ移る（next はサーバが safeNextPath で確かめた行き先）。移るときは null、失敗はエラーの通知の文を返す。
 * 通信の失敗だけを分け（T-33）、誤り・停止中・試行が多すぎる・セッションの拒否は区別しない（T-24）。例外を投げない
 */
export async function login(
  input: { readonly email: string; readonly password: string; readonly next: string },
  env: LoginEnv,
): Promise<string | null> {
  try {
    await env.establishSession(input.email, input.password);
  } catch (error) {
    return error instanceof AdminAuthError && error.reason === "network"
      ? ADMIN_TEXTS.networkError
      : ADMIN_TEXTS.loginFailed;
  }
  await enterAdmin(input.next, env);
  return null;
}

/**
 * URL に reset=1 があれば（通知「リセット完了」を出す印）、reset を外したパスを返す（ほかのクエリとハッシュは残す）。無ければ null。
 * 呼ぶ側は、通知を出し、history.replaceState で今の URL をこのパスに直す（読み込み直しても、もう一度出さない）
 */
export function takeResetParam(href: string): string | null {
  const url = new URL(href);
  if (url.searchParams.get("reset") !== "1") return null;
  url.searchParams.delete("reset");
  return url.pathname + url.search + url.hash;
}
