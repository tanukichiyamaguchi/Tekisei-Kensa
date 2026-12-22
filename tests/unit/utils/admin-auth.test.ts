// lib/utils/admin-auth.ts（06 §10.4）のうち、パスワード再設定と再認証（11-8 §2.9.7・§2.13）が、Firebase の誤りをどの理由に分けるか（ID なし）。
// 実物のクライアント SDK に、Firebase Auth のサーバ（Identity Toolkit の REST）の代わりの応答を返し、サーバの誤りの文 → SDK のコード
// （auth/…）→ AdminAuthError の理由の順に通す（SDK を上げてコードの名前が変わったことにも、ここで気づく）
import { beforeEach, describe, expect, it, vi } from "vitest";

import { clientAuth } from "@/lib/firebase/client";
import {
  completePasswordReset,
  reauthenticate,
  requestPasswordReset,
  verifyResetCode,
} from "@/lib/utils/admin-auth";

const EMAIL = "taro@example.com";

/** Firebase Auth のサーバの代わり。SDK は読み込むときの fetch を使うので、import より先に差し替える */
const server = vi.hoisted(() => {
  const state = {
    /** 次からの応答の誤り（Identity Toolkit の error.message）。null なら成功 */
    error: null as string | null,
    offline: false,
    /** 届いた要求（accounts: の後ろの名前と本文） */
    requests: [] as Array<readonly [method: string, body: Record<string, unknown>]>,
  };
  const user = { localId: "uid1", email: "taro@example.com" };
  const succeed: Readonly<Record<string, object>> = {
    signInWithPassword: {
      ...user,
      idToken: "id-token",
      refreshToken: "refresh",
      expiresIn: "3600",
    },
    lookup: { users: [user] },
    sendOobCode: { email: user.email },
    resetPassword: { email: user.email, requestType: "PASSWORD_RESET" },
  };
  vi.stubGlobal("fetch", async (url: string, init: { readonly body: string }) => {
    if (state.offline) throw new TypeError("fetch failed");
    const method = /accounts:(\w+)/.exec(url)?.[1] ?? url;
    state.requests.push([method, JSON.parse(init.body) as Record<string, unknown>]);
    return state.error === null
      ? Response.json(succeed[method])
      : Response.json({ error: { code: 400, message: state.error } }, { status: 400 });
  });
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "demo-api-key");
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", "localhost");
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "demo-tekisei");
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_APP_ID", "demo-app-id");
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST", undefined);
  return state;
});

beforeEach(() => {
  server.error = null;
  server.offline = false;
  server.requests.length = 0;
});

/** 操作の結果。投げた AdminAuthError は理由にする */
const outcomeOf = (operation: Promise<unknown>): Promise<unknown> =>
  operation.then(
    (value) => ({ value }),
    (error: { readonly name: string; readonly reason: string }) => `${error.name}: ${error.reason}`,
  );

/** サーバの誤りの文ごとに操作して、結果が期待どおりかを見る。通信の失敗は、どの操作でも network */
async function expectOutcomes(
  operate: () => Promise<unknown>,
  outcomes: Readonly<Record<string, unknown>>,
): Promise<void> {
  for (const [error, outcome] of Object.entries(outcomes)) {
    server.error = error;
    expect(await outcomeOf(operate()), error).toEqual(outcome);
  }
  server.offline = true;
  expect(await outcomeOf(operate()), "通信の失敗").toBe("AdminAuthError: network");
}

describe("requestPasswordReset（再設定のメール。11-8 §2.13.1、K-31 ③）", () => {
  it("送れたら終わる。登録が無い・停止中・送りすぎなどの失敗も同じに終わり（登録の有無を区別しない）、通信の失敗だけ network を投げる", async () => {
    const done = { value: undefined };
    expect(await outcomeOf(requestPasswordReset(EMAIL))).toEqual(done);
    expect(server.requests).toEqual([
      ["sendOobCode", expect.objectContaining({ requestType: "PASSWORD_RESET", email: EMAIL })],
    ]);
    await expectOutcomes(() => requestPasswordReset(EMAIL), {
      EMAIL_NOT_FOUND: done,
      USER_DISABLED: done,
      INVALID_EMAIL: done,
      RESET_PASSWORD_EXCEED_LIMIT: done,
      TOO_MANY_ATTEMPTS_TRY_LATER: done,
      UNEXPECTED_SERVER_ERROR: done,
    });
  });
});

describe("verifyResetCode・completePasswordReset（新しいパスワードの設定。11-8 §2.13.3）", () => {
  it("verifyResetCode: 使えるコードはメールアドレスを返し、使えないコードは invalid_code、通信の失敗は network", async () => {
    expect(await outcomeOf(verifyResetCode("code-1"))).toEqual({ value: EMAIL });
    expect(server.requests).toEqual([["resetPassword", { oobCode: "code-1" }]]);
    await expectOutcomes(() => verifyResetCode("code-1"), {
      EXPIRED_OOB_CODE: "AdminAuthError: invalid_code",
      INVALID_OOB_CODE: "AdminAuthError: invalid_code",
      USER_DISABLED: "AdminAuthError: invalid_code",
    });
  });

  it("completePasswordReset: 使えないパスワードは weak_password（短いとき・コンソールのパスワード ポリシーに合わないとき。リンクの無効と案内しない）、ほかは invalid_code、通信の失敗は network", async () => {
    const complete = () => completePasswordReset("code-1", "sample-pass-1");
    expect(await outcomeOf(complete())).toEqual({ value: undefined });
    expect(server.requests).toEqual([
      ["resetPassword", { oobCode: "code-1", newPassword: "sample-pass-1" }],
    ]);
    await expectOutcomes(complete, {
      "WEAK_PASSWORD : Password should be at least 6 characters": "AdminAuthError: weak_password",
      "PASSWORD_DOES_NOT_MEET_REQUIREMENTS : Missing password requirements: [Password must contain an upper case character]":
        "AdminAuthError: weak_password",
      EXPIRED_OOB_CODE: "AdminAuthError: invalid_code",
      INVALID_OOB_CODE: "AdminAuthError: invalid_code",
      USER_DISABLED: "AdminAuthError: invalid_code",
      TOO_MANY_ATTEMPTS_TRY_LATER: "AdminAuthError: invalid_code",
    });
  });
});

describe("reauthenticate（メールアドレスの変更の前の再認証。11-8 §2.9.7）", () => {
  it("ID トークンを返す。試行が多すぎるときは too_many_requests、通信の失敗は network、ほかは invalid_credential。どのときも SDK をログアウトした状態にする", async () => {
    const auth = await clientAuth();
    const operate = async () => {
      const outcome = await outcomeOf(reauthenticate(EMAIL, "sample-pass-1"));
      expect(auth.currentUser).toBeNull();
      return outcome;
    };
    expect(await operate()).toEqual({ value: "id-token" });
    expect(server.requests[0]).toEqual([
      "signInWithPassword",
      expect.objectContaining({ email: EMAIL, password: "sample-pass-1" }),
    ]);
    for (const [error, reason] of [
      ["INVALID_LOGIN_CREDENTIALS", "invalid_credential"],
      ["INVALID_PASSWORD", "invalid_credential"],
      ["EMAIL_NOT_FOUND", "invalid_credential"],
      ["USER_DISABLED", "invalid_credential"],
      ["TOO_MANY_ATTEMPTS_TRY_LATER", "too_many_requests"],
    ] as const) {
      server.error = error;
      expect(await operate(), error).toBe(`AdminAuthError: ${reason}`);
    }
    server.offline = true;
    expect(await operate(), "通信の失敗").toBe("AdminAuthError: network");
  });
});
