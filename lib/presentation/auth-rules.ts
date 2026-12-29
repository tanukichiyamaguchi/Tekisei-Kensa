// 認証の画面の入力の規則（11-8 §2.12.3 の 1・2、§2.13.1）: 管理者追加の登録のお名前・メールアドレス・招待トークンと、パスワード再設定の
// ポップアップのメールアドレス。サーバの検証（lib/services/schemas/auth.ts の acceptInviteInputSchema）と同じ答えになる画面の側の確かめで、
// 同じことは単体テストで確かめる。lib/services・lib/auth・lib/db は firebase-admin や node:crypto を読むので、ここから import しない
// （画面の JS に入れない）。パスワードの規則は form-errors.ts の passwordProblem。純関数
import { z } from "zod";

import { ACCOUNT_TEXTS } from "./account-texts";
import { AUTH_TEXTS } from "./auth-texts";

/** メールアドレスの形（サーバと同じ式と上限） */
const emailSchema = z.email().max(254);

/** メールアドレスの形の誤りの文。正しければ null（空も誤り） */
export function emailProblem(email: string): string | null {
  return emailSchema.safeParse(email).success ? null : AUTH_TEXTS.emailInvalid;
}

/** お名前の上限（コードポイント。サーバの requiredText(100) と同じ数え方） */
export const PERSON_NAME_MAX_LENGTH = 100;

/** お名前の誤りの文（前後の空白を除いて 1〜100 文字）。正しければ null。上限を超えたときの文は、サーバの 422 の欄の文と同じ */
export function personNameProblem(name: string): string | null {
  const length = Array.from(name.trim()).length;
  if (length === 0) return ACCOUNT_TEXTS.nameRequired;
  return length > PERSON_NAME_MAX_LENGTH
    ? `${PERSON_NAME_MAX_LENGTH} 文字以内で入力してください`
    : null;
}

/** 招待トークンの形（43 文字の A-Z a-z 0-9 _ -。lib/auth/random-token.ts の TOKEN_PATTERN と同じ式） */
export const INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** /admin/signup の q → 招待トークン（§2.12.3 の 1）。無い・2 つ以上ある（配列）・形が違うときは null */
export function inviteTokenFromParam(value: string | readonly string[] | undefined): string | null {
  return typeof value === "string" && INVITE_TOKEN_PATTERN.test(value) ? value : null;
}
