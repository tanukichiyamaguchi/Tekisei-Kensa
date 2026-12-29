// lib/utils/admin-auth.ts（06 §10.4）の単体（ID なし）: ログイン・再認証・パスワード再設定（11-8 §2.9.7・§2.11.3・§2.13）が、Firebase の
// 誤りをどの理由に分けるか。ログイン（establishSession）が、前の人の回答一覧の絞り込みの保存を、成功のときだけ消すか（11-2 §2.21）。
// 再設定のメールの戻り先と、戻り先を断られたときだけの送り直し（11-8 §2.13.2）。
// 実物のクライアント SDK に、Firebase Auth のサーバ（Identity Toolkit の REST）の代わりの応答を返し、サーバの誤りの文 → SDK のコード
// （auth/…）→ AdminAuthError の理由の順に通す（SDK を上げてコードの名前が変わったことにも、ここで気づく）
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clientAuth } from "@/lib/firebase/client";
import {
  completePasswordReset,
  establishSession,
  reauthenticate,
  requestPasswordReset,
  verifyResetCode,
} from "@/lib/utils/admin-auth";

const EMAIL = "taro@example.com";

/** Firebase Auth と、アプリの POST /auth/session の代わり。SDK は読み込むときの fetch を使うので、import より先に差し替える */
const server = vi.hoisted(() => {
  const state = {
    /** 次からの Firebase Auth の応答の誤り（Identity Toolkit の error.message）。null なら成功 */
    error: null as string | null,
    /** 次の Firebase Auth の応答を、1 回分ずつ決める（無くなったら error）。"offline" は通信の失敗（要求は requests に残す） */
    next: [] as string[],
    offline: false,
    /** 次からの POST /auth/session の応答の状態。"offline" は、Firebase Auth には届き、ここだけ通信に失敗する */
    session: 200 as number | "offline",
    /** 届いた要求（Firebase Auth は accounts: の後ろの名前、アプリの API はメソッドとパス。それと本文） */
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
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (state.offline) throw new TypeError("fetch failed");
    const method = /accounts:(\w+)/.exec(url)?.[1] ?? `${init.method} ${url}`;
    state.requests.push([method, JSON.parse(init.body as string) as Record<string, unknown>]);
    if (method === "POST /auth/session") {
      if (state.session === "offline") throw new TypeError("fetch failed");
      return Response.json({}, { status: state.session });
    }
    const error = state.next.shift() ?? state.error;
    if (error === "offline") throw new TypeError("fetch failed");
    return error === null
      ? Response.json(succeed[method])
      : Response.json({ error: { code: 400, message: error } }, { status: 400 });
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
  server.next = [];
  server.offline = false;
  server.session = 200;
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

describe("establishSession（ログインと、管理者追加の登録のあとのログイン。11-8 §2.11.3・§2.12.3）", () => {
  // 回答一覧の絞り込みの保存（sessionStorage の ad-filter）を消したことを、要求と同じ並びに残す
  beforeEach(() => {
    vi.stubGlobal("window", {
      sessionStorage: {
        removeItem: (key: string) => server.requests.push(["removeItem", { key }]),
      },
    });
  });
  afterEach(() => {
    vi.stubGlobal("window", undefined);
  });

  /** ログインし、結果と、届いた要求の名前の並びを返す。どのときも、SDK がログアウトした状態になっていること */
  const operate = async () => {
    server.requests.length = 0;
    const outcome = await outcomeOf(establishSession(EMAIL, "sample-pass-1"));
    expect((await clientAuth()).currentUser).toBeNull();
    return { outcome, requests: server.requests.map(([name]) => name) };
  };

  it("サインインの ID トークンを POST /auth/session に送り、セッションができてから、絞り込みの保存を 1 回だけ消す", async () => {
    expect((await operate()).outcome).toEqual({ value: undefined });
    expect(server.requests).toEqual([
      ["signInWithPassword", expect.objectContaining({ email: EMAIL, password: "sample-pass-1" })],
      ["lookup", { idToken: "id-token" }],
      ["POST /auth/session", { idToken: "id-token" }],
      ["removeItem", { key: "ad-filter" }],
    ]);
  });

  it("サインインの失敗は、通信の失敗だけ network、ほかは invalid_credential（登録の有無・停止中・試行が多すぎるを分けない）。セッションを作らず、絞り込みの保存も消さない", async () => {
    for (const error of [
      "INVALID_LOGIN_CREDENTIALS",
      "INVALID_PASSWORD",
      "EMAIL_NOT_FOUND",
      "USER_DISABLED",
      "TOO_MANY_ATTEMPTS_TRY_LATER",
    ]) {
      server.error = error;
      expect(await operate(), error).toEqual({
        outcome: "AdminAuthError: invalid_credential",
        requests: ["signInWithPassword"],
      });
    }
    server.offline = true;
    expect(await operate()).toEqual({ outcome: "AdminAuthError: network", requests: [] });
  });

  it("サインインのあと、POST /auth/session が断られたら session_rejected、通信に失敗したら network。どちらも絞り込みの保存を消さない", async () => {
    const requests = ["signInWithPassword", "lookup", "POST /auth/session"];
    for (const status of [401, 403, 429, 500, 502]) {
      server.session = status;
      expect(await operate(), `${status}`).toEqual({
        outcome: "AdminAuthError: session_rejected",
        requests,
      });
    }
    server.session = "offline";
    expect(await operate()).toEqual({ outcome: "AdminAuthError: network", requests });
  });
});

describe("requestPasswordReset（再設定のメール。11-8 §2.13.1・§2.13.2、K-31 ③、10 K-62）", () => {
  const LOGIN_URL = "https://app.example.com/admin/login";
  /** 戻り先のドメインが承認済みドメインに無いときの、サーバの誤り */
  const REFUSED = "UNAUTHORIZED_DOMAIN : Domain not allowlisted by project";
  const done = { value: undefined };
  const network = "AdminAuthError: network";

  beforeEach(() => {
    vi.stubGlobal("window", { location: { origin: "https://app.example.com" } });
  });
  afterEach(() => {
    vi.stubGlobal("window", undefined);
  });

  /** 送って、結果と、届いた要求ごとの戻り先（付いていなければ null）を返す。answers はサーバの応答（1 回分ずつ。足りない分は成功） */
  const operate = async (...answers: string[]) => {
    server.requests.length = 0;
    server.next = answers;
    const outcome = await outcomeOf(requestPasswordReset(EMAIL));
    for (const request of server.requests) {
      expect(request).toEqual([
        "sendOobCode",
        expect.objectContaining({ requestType: "PASSWORD_RESET", email: EMAIL }),
      ]);
    }
    return { outcome, continueUrls: server.requests.map(([, body]) => body.continueUrl ?? null) };
  };

  it("戻り先にログイン画面の絶対の URL を付けて（reset=1 は付けない。アプリの中で開く印 canHandleCodeInApp も付けない）1 回だけ送る。登録が無い・停止中・送りすぎなどの失敗も、送れたときと同じに終わり（登録の有無を区別しない）、通信の失敗だけ network を投げる。どれも送り直さない", async () => {
    expect(await operate()).toEqual({ outcome: done, continueUrls: [LOGIN_URL] });
    expect(server.requests[0]![1]).not.toHaveProperty("canHandleCodeInApp");
    for (const error of [
      "EMAIL_NOT_FOUND",
      "USER_DISABLED",
      "INVALID_EMAIL",
      "RESET_PASSWORD_EXCEED_LIMIT",
      "TOO_MANY_ATTEMPTS_TRY_LATER",
      "UNEXPECTED_SERVER_ERROR",
    ]) {
      expect(await operate(error), error).toEqual({ outcome: done, continueUrls: [LOGIN_URL] });
    }
    expect(await operate("offline")).toEqual({ outcome: network, continueUrls: [LOGIN_URL] });
  });

  it("戻り先を Firebase が断ったとき（承認済みドメインに無い、URL として正しくない）だけ、戻り先なしで 1 回だけ送り直す。送り直しの結果の分け方も同じ（送れたときと、登録が無いなどの失敗は成功、通信の失敗は network）", async () => {
    const continueUrls = [LOGIN_URL, null];
    for (const refused of [REFUSED, "INVALID_CONTINUE_URI : invalid"]) {
      expect(await operate(refused), refused).toEqual({ outcome: done, continueUrls });
    }
    for (const error of ["EMAIL_NOT_FOUND", "TOO_MANY_ATTEMPTS_TRY_LATER", REFUSED]) {
      expect(await operate(REFUSED, error), error).toEqual({ outcome: done, continueUrls });
    }
    expect(await operate(REFUSED, "offline")).toEqual({ outcome: network, continueUrls });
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
