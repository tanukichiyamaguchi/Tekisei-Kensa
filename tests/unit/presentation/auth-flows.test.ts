// 認証の画面の部品の動き: 管理者追加の登録（M7-misc-11 の動きの分。11-8 §2.12.3）、パスワード再設定の送信（M7-misc-12。§2.13.1）、
// 新しいパスワードの設定（M7-misc-13。§2.13.3）、ログインと reset=1 の取り出し（M7-misc-14。§2.11.3）。部品が使う関数
// （components/admin/auth/ の *-flow.ts）に偽の env を渡し、呼ぶ順・呼ばないこと・行き先・通知の文・誤りの色にする欄を確かめる
// （account-actions.test.ts と同じ書き方）。API と Firebase の操作の誤りは、実物の AdminApiError・AdminAuthError を使う。
// 実際の画面の移動・通知・焦点は E2E
import { describe, expect, it } from "vitest";

import { login, takeResetParam, type LoginEnv } from "@/components/admin/auth/login-flow";
import {
  setNewPassword,
  verifyCode,
  type NewPasswordEnv,
} from "@/components/admin/auth/new-password-flow";
import { requestReset } from "@/components/admin/auth/password-reset-flow";
import { signup, type SignupEnv, type SignupInput } from "@/components/admin/auth/signup-flow";
import { AdminApiError } from "@/lib/utils/admin-api";
import { AdminAuthError } from "@/lib/utils/admin-auth";

const NETWORK_TEXT = "通信に失敗しました。ネットワーク接続を確認して再度お試しください"; // T-33
const LOGIN_FAILED_TEXT = "メールアドレスまたはパスワードが正しくありません"; // T-24
const LINK_INVALID_TEXT = "認証リンクが無効か期限切れです。もう一度お試しください"; // T-23
const EMAIL_INVALID_TEXT = "メールアドレスの形式が正しくありません";

/**
 * 終わった順の記録（[関数の名前, …引数]）と、failures にある名前の関数だけがその誤りを投げる偽の関数。画面の移動（assign）のほかは、
 * 呼ばれた時でなく終わる時に記録する（終わるのを待たずに次へ進む・画面を移ると、記録の順が変わる）
 */
function recorder<Name extends string>(failures: Partial<Record<Name, unknown>>) {
  const log: unknown[][] = [];
  const fake =
    (name: Name) =>
    async (...args: readonly unknown[]): Promise<void> => {
      await Promise.resolve();
      log.push([name, ...args]);
      if (failures[name] !== undefined) throw failures[name];
    };
  const assign = (url: string) => {
    log.push(["assign", url]);
  };
  return { log, fake, assign };
}

describe("M7-misc-14 login（ログインの流れ）", () => {
  const INPUT = { email: "taro@example.com", password: "sample-pass-1", next: "/admin/account" };

  function setup(failures: Partial<Record<"establishSession" | "recordLoginEvent", unknown>> = {}) {
    const { log, fake, assign } = recorder(failures);
    const env: LoginEnv = {
      establishSession: fake("establishSession"),
      recordLoginEvent: fake("recordLoginEvent"),
      assign,
    };
    return { env, log };
  }
  const MOVED = [
    ["establishSession", "taro@example.com", "sample-pass-1"],
    ["recordLoginEvent"],
    ["assign", "/admin/account"],
  ];

  it("成功: ログイン → 記録 → next へ移る（この順に、終わるのを待って）。null を返す", async () => {
    const { env, log } = setup();
    await expect(login(INPUT, env)).resolves.toBeNull();
    expect(log).toEqual(MOVED);
  });

  it("記録に失敗しても移る", async () => {
    const { env, log } = setup({ recordLoginEvent: new AdminApiError(500, "INTERNAL_ERROR", "x") });
    await expect(login(INPUT, env)).resolves.toBeNull();
    expect(log).toEqual(MOVED);
  });

  it("失敗: 通信の失敗だけ T-33、ほか（誤り・セッションの拒否・試行が多すぎる・知らない誤り）は同じ T-24。記録も移動もしない", async () => {
    for (const [error, message] of [
      [new AdminAuthError("network"), NETWORK_TEXT],
      [new AdminAuthError("invalid_credential"), LOGIN_FAILED_TEXT],
      [new AdminAuthError("session_rejected"), LOGIN_FAILED_TEXT],
      [new AdminAuthError("too_many_requests"), LOGIN_FAILED_TEXT],
      [new Error("boom"), LOGIN_FAILED_TEXT],
    ] as const) {
      const { env, log } = setup({ establishSession: error });
      await expect(login(INPUT, env)).resolves.toBe(message);
      expect(log.map(([name]) => name)).toEqual(["establishSession"]);
    }
  });
});

describe("M7-misc-14 takeResetParam（新しいパスワードを設定したあとの reset=1）", () => {
  const at = (path: string) => takeResetParam(`http://localhost:3000${path}`);

  it("reset=1 があれば、reset を外したパス（next・ほかのクエリ・ハッシュは残す）", () => {
    expect(at("/admin/login?reset=1")).toBe("/admin/login");
    expect(at("/admin/login?next=%2Fadmin%2Faccount&reset=1#a")).toBe(
      "/admin/login?next=%2Fadmin%2Faccount#a",
    );
    expect(at("/admin/login?reset=1&next=%2Fadmin%3Fa%3D1%26reset%3D1")).toBe(
      "/admin/login?next=%2Fadmin%3Fa%3D1%26reset%3D1",
    );
  });

  it("無い・1 でない・next の中だけにあるときは null", () => {
    for (const path of [
      "/admin/login",
      "/admin/login?reset=2",
      "/admin/login?reset=",
      "/admin/login?next=%2Fadmin%3Freset%3D1",
      "/admin/login#reset=1",
    ]) {
      expect(at(path), path).toBeNull();
    }
  });
});

describe("M7-misc-11 signup（「登録する」の流れ）", () => {
  const TOKEN = "a".repeat(43);
  const INPUT: SignupInput = {
    inviteToken: TOKEN,
    name: "　見本 太郎 ",
    email: "taro@example.com",
    password: "sample-pass-1",
  };
  type Name = "acceptInvite" | "establishSession" | "recordLoginEvent";

  function setup(failures: Partial<Record<Name, unknown>> = {}) {
    const { log, fake, assign } = recorder<Name>(failures);
    const env: SignupEnv = {
      acceptInvite: fake("acceptInvite"),
      establishSession: fake("establishSession"),
      recordLoginEvent: fake("recordLoginEvent"),
      assign,
    };
    return { env, log };
  }
  const ACCEPTED = [
    "acceptInvite",
    {
      inviteToken: TOKEN,
      name: "見本 太郎",
      email: "taro@example.com",
      password: "sample-pass-1",
    },
  ];
  const SESSION = ["establishSession", "taro@example.com", "sample-pass-1"];
  /** 422 VALIDATION_ERROR の応答（04 §2.4）。issues は [path, message] */
  const validationError = (...issues: ReadonlyArray<readonly [path: string, message: string]>) =>
    new AdminApiError(422, "VALIDATION_ERROR", "入力内容に誤りがあります", {
      issues: issues.map(([path, message]) => ({ path, message })),
    });

  it("成功: 登録（お名前は前後の空白を除く）→ ログイン → 記録 → /admin へ移る（この順に、終わるのを待って）", async () => {
    const { env, log } = setup();
    await expect(signup(INPUT, env)).resolves.toEqual({ kind: "moved" });
    expect(log).toEqual([ACCEPTED, SESSION, ["recordLoginEvent"], ["assign", "/admin"]]);
  });

  it("記録に失敗しても /admin へ移る。登録のあとのログインに失敗したら（通信の失敗も）、記録せずにログイン画面へ移る", async () => {
    const unrecorded = setup({ recordLoginEvent: new Error("boom") });
    await expect(signup(INPUT, unrecorded.env)).resolves.toEqual({ kind: "moved" });
    expect(unrecorded.log.at(-1)).toEqual(["assign", "/admin"]);

    for (const reason of ["invalid_credential", "session_rejected", "network"] as const) {
      const { env, log } = setup({ establishSession: new AdminAuthError(reason) });
      await expect(signup(INPUT, env), reason).resolves.toEqual({ kind: "moved" });
      expect(log, reason).toEqual([ACCEPTED, SESSION, ["assign", "/admin/login"]]);
    }
  });

  it("招待トークンが無い・形が違う（null）なら、欄が空でも招待のリンクの通知が先で、何も呼ばない", async () => {
    for (const input of [INPUT, { ...INPUT, name: "", email: "", password: "" }]) {
      const { env, log } = setup();
      await expect(signup({ ...input, inviteToken: null }, env)).resolves.toEqual({
        kind: "invite_error",
      });
      expect(log).toEqual([]);
    }
  });

  it("欄の誤り: その欄を誤りの色にし、欄の文を返して、API を呼ばない", async () => {
    for (const [patch, message, field] of [
      [{ name: " 　" }, "お名前を入力してください", "name"],
      [{ name: "あ".repeat(101) }, "100 文字以内で入力してください", "name"],
      [{ email: "taro@example" }, EMAIL_INVALID_TEXT, "email"],
      [{ password: "" }, "パスワードは 8 文字以上で入力してください", "password"],
      [
        { password: `a1${"x".repeat(71)}` },
        "パスワードは 72 文字以内で入力してください",
        "password",
      ],
      [{ password: "abcdefgh" }, "パスワードには英字と数字を含めてください", "password"],
    ] as const) {
      const { env, log } = setup();
      await expect(signup({ ...INPUT, ...patch }, env)).resolves.toEqual({
        kind: "failed",
        message,
        fields: [field],
      });
      expect(log).toEqual([]);
    }
  });

  it("2 つ以上の欄の誤り: 誤りの欄をすべて返し、文はいちばん上の欄のもの", async () => {
    const { env, log } = setup();
    await expect(signup({ ...INPUT, name: "", email: "x", password: "" }, env)).resolves.toEqual({
      kind: "failed",
      message: "お名前を入力してください",
      fields: ["name", "email", "password"],
    });
    await expect(signup({ ...INPUT, email: "x", password: "" }, env)).resolves.toEqual({
      kind: "failed",
      message: EMAIL_INVALID_TEXT,
      fields: ["email", "password"],
    });
    expect(log).toEqual([]);
  });

  it("メールアドレスが空のときは、まだ画面に出ていないパスワードの欄を誤りの欄に入れない（§2.12.2）", async () => {
    const { env, log } = setup();
    await expect(signup({ ...INPUT, email: "", password: "" }, env)).resolves.toEqual({
      kind: "failed",
      message: EMAIL_INVALID_TEXT,
      fields: ["email"],
    });
    expect(log).toEqual([]);
  });

  it("登録の失敗: 404 は招待のリンクの通知、409 はメールアドレスの欄、422 は文のある欄（上からの順）、ほかは応答の文で欄なし。ログインも移動もしない", async () => {
    const taken = "このメールアドレスはすでに登録されています";
    const limited = "アクセスが集中しています。しばらくしてから再度お試しください";
    const failed = (message: string, ...fields: readonly string[]) => ({
      kind: "failed",
      message,
      fields,
    });
    for (const [error, result] of [
      [new AdminApiError(404, "INVITE_TOKEN_INVALID", "リンクが無効"), { kind: "invite_error" }],
      [new AdminApiError(409, "EMAIL_ALREADY_REGISTERED", taken), failed(taken, "email")],
      [
        validationError(["password", "パスワードの文"], ["email", "メールの文"]),
        failed("メールの文", "email", "password"),
      ],
      [validationError(["name", "お名前の文"]), failed("お名前の文", "name")],
      [
        validationError(["inviteToken", "リンクが正しくありません"]),
        failed("入力内容に誤りがあります"),
      ],
      [new AdminApiError(429, "RATE_LIMITED", limited), failed(limited)],
      [new AdminApiError(0, "NETWORK_ERROR", NETWORK_TEXT), failed(NETWORK_TEXT)],
      [new Error("boom"), failed(NETWORK_TEXT)],
    ] as const) {
      const { env, log } = setup({ acceptInvite: error });
      await expect(signup(INPUT, env)).resolves.toEqual(result);
      expect(log).toEqual([ACCEPTED]);
    }
  });
});

describe("M7-misc-12 requestReset（パスワード再設定の送信）", () => {
  function setup(failure?: unknown) {
    const { log, fake } = recorder({ requestPasswordReset: failure });
    return { env: { requestPasswordReset: fake("requestPasswordReset") }, log };
  }

  it("形が正しければ 1 回送って sent（送信のあとの形）", async () => {
    const { env, log } = setup();
    await expect(requestReset("taro@example.com", env)).resolves.toEqual({ kind: "sent" });
    expect(log).toEqual([["requestPasswordReset", "taro@example.com"]]);
  });

  it("形が正しくなければ（空も）送らずに invalid と「メールアドレスの形式が正しくありません」", async () => {
    for (const email of ["", "taro", "taro@example"]) {
      const { env, log } = setup();
      await expect(requestReset(email, env)).resolves.toEqual({
        kind: "invalid",
        message: EMAIL_INVALID_TEXT,
      });
      expect(log).toEqual([]);
    }
  });

  it("通信の失敗は failed と T-33", async () => {
    const { env } = setup(new AdminAuthError("network"));
    await expect(requestReset("taro@example.com", env)).resolves.toEqual({
      kind: "failed",
      message: NETWORK_TEXT,
    });
  });
});

describe("M7-misc-13 verifyCode（再設定のリンクのコードの確かめ）", () => {
  it("使えるコードと、通信の失敗（無効とは言えない）は ready、無効・期限切れと知らない誤りは invalid", async () => {
    for (const [failure, state] of [
      [undefined, "ready"],
      [new AdminAuthError("network"), "ready"],
      [new AdminAuthError("invalid_code"), "invalid"],
      [new Error("boom"), "invalid"],
    ] as const) {
      const { log, fake } = recorder({ verifyResetCode: failure });
      await expect(
        verifyCode("code-1", { verifyResetCode: fake("verifyResetCode") }),
      ).resolves.toBe(state);
      expect(log).toEqual([["verifyResetCode", "code-1"]]);
    }
  });
});

describe("M7-misc-13 setNewPassword（「変更する」）", () => {
  const INPUT = { oobCode: "code-1", password: "sample-pass-1", confirm: "sample-pass-1" };

  function setup(failures: Partial<Record<"completePasswordReset" | "logout", unknown>> = {}) {
    const { log, fake, assign } = recorder(failures);
    const env: NewPasswordEnv = {
      completePasswordReset: fake("completePasswordReset"),
      logout: fake("logout"),
      assign,
    };
    return { env, log };
  }

  it("成功: 変更 → ログアウト → /admin/login?reset=1 へ移る（この順に、終わるのを待って）。ログアウトがどの形で失敗しても移る（パスワードはもう変わっていて、この画面では、することが残っていない）", async () => {
    for (const logout of [
      undefined,
      new AdminApiError(0, "NETWORK_ERROR", NETWORK_TEXT),
      new AdminApiError(502, "INTERNAL_ERROR", "サーバ内部でエラーが発生しました"),
      new Error("boom"),
    ]) {
      const { env, log } = setup({ logout });
      await expect(setNewPassword(INPUT, env)).resolves.toEqual({ kind: "moved" });
      expect(log, String(logout)).toEqual([
        ["completePasswordReset", "code-1", "sample-pass-1"],
        ["logout"],
        ["assign", "/admin/login?reset=1"],
      ]);
    }
  });

  it("規則に合わなければ 1 つ目の欄、2 つが違えば 2 つ目の欄（規則が先）。どちらも変更を呼ばない", async () => {
    for (const [patch, message, field] of [
      [{ password: "abc1234" }, "パスワードは 8 文字以上で入力してください", "password"],
      [{ password: "abcdefgh" }, "パスワードには英字と数字を含めてください", "password"],
      [{ confirm: "sample-pass-2" }, "確認用のパスワードが一致しません", "confirm"],
      [{ confirm: "" }, "確認用のパスワードが一致しません", "confirm"],
    ] as const) {
      const { env, log } = setup();
      await expect(setNewPassword({ ...INPUT, ...patch }, env)).resolves.toEqual({
        kind: "failed",
        message,
        field,
      });
      expect(log).toEqual([]);
    }
  });

  it("変更の失敗: 使えないパスワードは 1 つ目の欄、通信の失敗は T-33、ほかは T-23（色なし）。ログアウトも移動もしない", async () => {
    for (const [error, message, field] of [
      [
        new AdminAuthError("weak_password"),
        "このパスワードは使用できません。別のパスワードを入力してください",
        "password",
      ],
      [new AdminAuthError("network"), NETWORK_TEXT, null],
      [new AdminAuthError("invalid_code"), LINK_INVALID_TEXT, null],
      [new Error("boom"), LINK_INVALID_TEXT, null],
    ] as const) {
      const { env, log } = setup({ completePasswordReset: error });
      await expect(setNewPassword(INPUT, env)).resolves.toEqual({ kind: "failed", message, field });
      expect(log.map(([name]) => name)).toEqual(["completePasswordReset"]);
    }
  });
});
