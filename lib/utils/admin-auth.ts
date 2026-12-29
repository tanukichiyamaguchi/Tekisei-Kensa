// ブラウザ専用の Firebase Auth 操作（06 §10.4）。firebase/auth を import してよいのはこのファイルと lib/firebase/client.ts だけ。
// ID トークンはこのファイルの外に出さない（再認証の reauthIdToken を除く）。Firebase のエラーコードは reason に丸め、画面に出さない
import {
  confirmPasswordReset,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  verifyPasswordResetCode,
  type Auth,
} from "firebase/auth";

import { clientAuth } from "@/lib/firebase/client";
import { clearStoredListFilter } from "@/lib/utils/list-filter-storage";

export type AdminAuthErrorReason =
  | "invalid_credential"
  | "session_rejected"
  | "too_many_requests"
  | "invalid_code"
  | "weak_password"
  | "network";

export class AdminAuthError extends Error {
  override readonly name = "AdminAuthError";
  constructor(readonly reason: AdminAuthErrorReason) {
    super(reason);
  }
}

function firebaseCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : "";
}

function isNetworkError(error: unknown): boolean {
  return firebaseCode(error) === "auth/network-request-failed";
}

async function safeSignOut(auth: Auth): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // クライアント SDK の状態は inMemoryPersistence のため、失敗しても画面を閉じれば消える
  }
}

/**
 * signInWithEmailAndPassword → getIdToken → POST /auth/session → signOut の順に行い、セッション Cookie を発行させる
 * （00 §4.2）。ログイン（M-01。11-8 §2.11.3）と、管理者追加の登録（M-02。登録のあとそのままログインする。§2.12.3）が使う。
 * 成功したら回答一覧の絞り込みの保存を消す（11-2 §2.21 の 1.5 版）
 */
export async function establishSession(email: string, password: string): Promise<void> {
  const auth = await clientAuth();
  try {
    let idToken: string;
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      idToken = await credential.user.getIdToken();
    } catch (error) {
      throw new AdminAuthError(isNetworkError(error) ? "network" : "invalid_credential");
    }
    let res: Response;
    try {
      res = await fetch("/auth/session", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
    } catch {
      throw new AdminAuthError("network");
    }
    if (!res.ok) throw new AdminAuthError("session_rejected");
    // 新しいセッションができたら、前の人の回答一覧の絞り込み（検索語に氏名・電話番号が入り得る）を消す（11-2 §2.21 の 1.5 版）。
    // 管理者追加の登録は、ログイン画面（開いたときに消す）を通らずに管理画面へ移るため
    clearStoredListFilter();
  } finally {
    await safeSignOut(auth);
  }
}

/**
 * 現在のパスワードによる再認証（04 D04-47 改）。戻り値の ID トークンは PATCH /api/v1/admin/me の reauthIdToken にだけ使う
 */
export async function reauthenticate(email: string, currentPassword: string): Promise<string> {
  const auth = await clientAuth();
  try {
    const credential = await signInWithEmailAndPassword(auth, email, currentPassword);
    return await credential.user.getIdToken();
  } catch (error) {
    const code = firebaseCode(error);
    if (code === "auth/too-many-requests") throw new AdminAuthError("too_many_requests");
    throw new AdminAuthError(isNetworkError(error) ? "network" : "invalid_credential");
  } finally {
    await safeSignOut(auth);
  }
}

/** 戻り先の URL を Firebase が断ったときのコード（承認済みドメイン（01 §5.3）に無い、URL として正しくない） */
const REFUSED_CONTINUE_URL_CODES: readonly string[] = [
  "auth/unauthorized-continue-uri",
  "auth/invalid-continue-uri",
];

/**
 * sendPasswordResetEmail。存在しないアカウントでも成功扱い（存在の有無を区別しない。K-31 ③、11-8 §2.13.1）。
 * - 戻り先（continueUrl）にログイン画面を付ける。今の本番では、コンソールでアクション URL を変えられず、メールのリンクは Firebase の画面で
 *   開くので、そこで新しいパスワードを決めたあとに、ログイン画面へ戻れるようにする（11-8 §2.13.2、10 K-62）。「リセット完了」の通知を
 *   出す reset=1 は付けない（リンクが期限切れなどで、変えられなかったときの画面からも戻れる作りかもしれないため）
 * - 戻り先のドメインが承認済みドメインに無いと（Preview の URL など）、Firebase は送るのを断る。そのまま成功と同じに終わると、メールが
 *   出ていないのに「送信しました」になるので、このときだけ、戻り先なしで 1 回だけ送り直す
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const auth = await clientAuth();
  // ブラウザでは、サイトの基底の URL に window.location.origin を使う（01 §4.2）
  const loginUrl = new URL("/admin/login", window.location.origin).href;
  try {
    try {
      await sendPasswordResetEmail(auth, email, { url: loginUrl });
    } catch (error) {
      if (!REFUSED_CONTINUE_URL_CODES.includes(firebaseCode(error))) throw error;
      await sendPasswordResetEmail(auth, email);
    }
  } catch (error) {
    if (isNetworkError(error)) throw new AdminAuthError("network");
  }
}

/** verifyPasswordResetCode。戻り値はメールアドレス */
export async function verifyResetCode(oobCode: string): Promise<string> {
  const auth = await clientAuth();
  try {
    return await verifyPasswordResetCode(auth, oobCode);
  } catch (error) {
    throw new AdminAuthError(isNetworkError(error) ? "network" : "invalid_code");
  }
}

/** 使えないパスワード。コンソールのパスワード ポリシー（01 §5.3）に合わないときは、weak-password とは別のコードになる */
const UNUSABLE_PASSWORD_CODES: readonly string[] = [
  "auth/weak-password",
  "auth/password-does-not-meet-requirements",
];

/** confirmPasswordReset */
export async function completePasswordReset(oobCode: string, newPassword: string): Promise<void> {
  const auth = await clientAuth();
  try {
    await confirmPasswordReset(auth, oobCode, newPassword);
  } catch (error) {
    if (UNUSABLE_PASSWORD_CODES.includes(firebaseCode(error))) {
      throw new AdminAuthError("weak_password");
    }
    throw new AdminAuthError(isNetworkError(error) ? "network" : "invalid_code");
  }
}
