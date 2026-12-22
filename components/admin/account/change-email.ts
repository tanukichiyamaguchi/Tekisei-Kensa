// アカウント画面のメールアドレスの変更の流れ（11-8 §2.9.7）: 今のメールアドレスと「パスワード」の欄で再認証し、その ID トークンと一緒に
// PATCH /api/v1/admin/me（{ email, reauthIdToken }）を送る。失敗は、通知の文と誤りの色にする欄に分けて返す（表は §2.9.7。画面には
// 04 の文言と定数の文だけを出す）。済んだか分からない失敗では、応答だけが届かず、サーバでは変わっていることがあるので、新しい
// メールアドレスで再認証して確かめる（確かめないと、もう一度押したときに前のメールアドレスで再認証し、正しいパスワードが「現在の
// パスワードが正しくありません」になる）。成功のあとの通知（T-37）と 1.5 秒後の /admin/login への移動、送信中の扱いは呼ぶ側
// （CredentialCard）が行う。再認証と API は env で受け取る（M7-misc-17 の単体テストで差し替える）
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { fieldErrorsFrom } from "@/lib/presentation/form-errors";
import { AdminApiError, isUnknownOutcome } from "@/lib/utils/admin-api";
import { AdminAuthError } from "@/lib/utils/admin-auth";

export interface ChangeEmailInput {
  /** 今のメールアドレス（再認証に使う） */
  readonly currentEmail: string;
  readonly newEmail: string;
  /** 今のパスワード */
  readonly password: string;
}

export interface ChangeEmailEnv {
  /** lib/utils/admin-auth.ts の reauthenticate（戻り値は ID トークン） */
  readonly reauthenticate: (email: string, currentPassword: string) => Promise<string>;
  /** lib/utils/admin-api.ts の updateMe */
  readonly updateMe: (patch: {
    readonly email: string;
    readonly reauthIdToken: string;
  }) => Promise<unknown>;
}

/** failed の message はエラーの通知の文、field は誤りの色にする欄（null は色を付けない） */
export type ChangeEmailResult =
  | { readonly kind: "changed" }
  | {
      readonly kind: "failed";
      readonly message: string;
      readonly field: "newEmail" | "password" | null;
    };

const failed = (message: string, field: "newEmail" | "password" | null): ChangeEmailResult => ({
  kind: "failed",
  message,
  field,
});

/** 再認証の失敗。試行が多すぎる・通信の失敗のほかは、パスワードの誤り（T-38） */
function reauthenticateFailure(error: unknown): ChangeEmailResult {
  if (error instanceof AdminAuthError) {
    if (error.reason === "too_many_requests") return failed(ACCOUNT_TEXTS.tooManyAttempts, null);
    if (error.reason === "network") return failed(ADMIN_TEXTS.networkError, null);
  }
  return failed(ADMIN_TEXTS.currentPasswordMismatch, "password");
}

/** PATCH /me の失敗。CURRENT_PASSWORD_MISMATCH も VALIDATION_ERROR も 422 なので、状態でなくコードで分ける */
function updateMeFailure(error: unknown): ChangeEmailResult {
  if (!(error instanceof AdminApiError)) return failed(ADMIN_TEXTS.networkError, null);
  switch (error.code) {
    case "CURRENT_PASSWORD_MISMATCH":
      return failed(error.message, "password");
    case "EMAIL_ALREADY_REGISTERED":
      return failed(error.message, "newEmail");
    case "VALIDATION_ERROR":
      return failed(fieldErrorsFrom(error.details).email ?? error.message, "newEmail");
    default:
      return failed(error.message, null);
  }
}

/** 新しいメールアドレスとこのパスワードで再認証できるか（できれば、サーバでは変わっている） */
const isChanged = (input: ChangeEmailInput, env: ChangeEmailEnv): Promise<boolean> =>
  env.reauthenticate(input.newEmail, input.password).then(
    () => true,
    () => false,
  );

/** メールアドレスを変える。例外を投げない */
export async function changeEmail(
  input: ChangeEmailInput,
  env: ChangeEmailEnv,
): Promise<ChangeEmailResult> {
  let reauthIdToken: string;
  try {
    reauthIdToken = await env.reauthenticate(input.currentEmail, input.password);
  } catch (error) {
    return reauthenticateFailure(error);
  }
  try {
    await env.updateMe({ email: input.newEmail, reauthIdToken });
  } catch (error) {
    if (!isUnknownOutcome(error) || !(await isChanged(input, env))) return updateMeFailure(error);
  }
  return { kind: "changed" };
}
