// 管理者追加の登録の画面（M-02）の「登録する」の流れ（11-8 §2.12.3）: 招待トークンがあるか → 欄の確かめ → POST /auth/invite → そのまま
// ログインして管理画面へ。API・ログイン・記録・画面の移動は env で受け取る（M7-misc-11 の単体テストで差し替える）
import { enterAdmin, type LoginEnv } from "./login-flow";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { emailProblem, personNameProblem } from "@/lib/presentation/auth-rules";
import { fieldErrorsFrom, passwordProblem } from "@/lib/presentation/form-errors";
import { AdminApiError } from "@/lib/utils/admin-api";

export type SignupField = "name" | "email" | "password";

export interface SignupInput {
  /** URL の q の招待トークン（auth-rules.ts の inviteTokenFromParam。無い・形が違うときは null） */
  readonly inviteToken: string | null;
  readonly name: string;
  readonly email: string;
  readonly password: string;
}

export interface SignupEnv extends LoginEnv {
  /** lib/utils/admin-api.ts の acceptInvite */
  readonly acceptInvite: (input: {
    readonly inviteToken: string;
    readonly name: string;
    readonly email: string;
    readonly password: string;
  }) => Promise<unknown>;
}

/**
 * moved: 画面を移った。invite_error: 招待のリンクが使えない（SweetAlert の通知。§2.12.4）。failed の message はエラーの通知の文、
 * fields は誤りの色にする欄（どの欄の誤りでもなければ空）
 */
export type SignupResult =
  | { readonly kind: "moved" }
  | { readonly kind: "invite_error" }
  | { readonly kind: "failed"; readonly message: string; readonly fields: readonly SignupField[] };

/** 欄の並び（画面の上からの順） */
const FIELDS: readonly SignupField[] = ["name", "email", "password"];

/** 欄ごとの誤りの文（null か無しは誤りなし）から、誤りの欄をすべて fields に、いちばん上の欄の文を message にする。誤りが無ければ null */
function fieldFailure(problems: Readonly<Record<string, string | null>>): SignupResult | null {
  const found = FIELDS.flatMap((field) => {
    const message = problems[field] ?? null;
    return message === null ? [] : [{ field, message }];
  });
  const [first] = found;
  if (first === undefined) return null;
  return { kind: "failed", message: first.message, fields: found.map(({ field }) => field) };
}

/** POST /auth/invite の失敗 */
function acceptFailure(error: unknown): SignupResult {
  if (!(error instanceof AdminApiError)) {
    return { kind: "failed", message: ADMIN_TEXTS.networkError, fields: [] };
  }
  const { code, message } = error;
  if (code === "INVITE_TOKEN_INVALID") return { kind: "invite_error" };
  if (code === "EMAIL_ALREADY_REGISTERED") return { kind: "failed", message, fields: ["email"] };
  const problem = code === "VALIDATION_ERROR" ? fieldFailure(fieldErrorsFrom(error.details)) : null;
  return problem ?? { kind: "failed", message, fields: [] };
}

/**
 * 管理者として登録し、そのままログインして /admin へ移る（登録のあとのログインに失敗したときは /admin/login へ）。招待トークンが
 * 無いときは、欄を確かめずに invite_error を返す（API を呼ばない）。パスワードの欄はメールアドレスに文字があるときだけ画面に出る
 * （§2.12.2）ので、メールアドレスが空のときは、出ていない欄を誤りの色にしないようパスワードを確かめない（メールアドレスの誤りで止まる）。
 * 例外を投げない
 */
export async function signup(input: SignupInput, env: SignupEnv): Promise<SignupResult> {
  const { inviteToken, email, password } = input;
  if (inviteToken === null) return { kind: "invite_error" };
  const problem = fieldFailure({
    name: personNameProblem(input.name),
    email: emailProblem(email),
    password: email === "" ? null : passwordProblem(password),
  });
  if (problem !== null) return problem;
  try {
    await env.acceptInvite({ inviteToken, name: input.name.trim(), email, password });
  } catch (error) {
    return acceptFailure(error);
  }
  try {
    await env.establishSession(email, password);
  } catch {
    env.assign("/admin/login");
    return { kind: "moved" };
  }
  await enterAdmin("/admin", env);
  return { kind: "moved" };
}
