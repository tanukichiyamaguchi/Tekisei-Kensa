// lib/presentation/auth-rules.ts の、認証の画面の入力の規則（11-8 §2.12.3 の 1・2、§2.13.1。ID なし）。画面の確かめが、サーバの検証
// （lib/services/schemas の acceptInviteInputSchema と requiredText(100)、lib/auth/random-token.ts の TOKEN_PATTERN）と同じ見本の一覧で
// 同じ答えになること（画面で通した値がサーバの検証で断られず、画面で止めた値はサーバでも断られる）
import { describe, expect, it } from "vitest";

import { TOKEN_PATTERN } from "@/lib/auth/random-token";
import {
  emailProblem,
  INVITE_TOKEN_PATTERN,
  inviteTokenFromParam,
  PERSON_NAME_MAX_LENGTH,
  personNameProblem,
} from "@/lib/presentation/auth-rules";
import { acceptInviteInputSchema } from "@/lib/services/schemas/auth";
import { requiredText } from "@/lib/services/schemas/common";

/** 見本の値と、その説明 */
type Samples = ReadonlyArray<readonly [value: string, label: string]>;

/** ちょうど n 文字のメールアドレス（@ より前は 64 文字、ドメインの区切りごとに 63 文字以下） */
function emailOfLength(n: number): string {
  const head = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.`;
  return `${head}${"d".repeat(n - head.length - 4)}.com`;
}

describe("emailProblem（メールアドレスの形）", () => {
  const accepted: Samples = [
    ["taro@example.com", "ふつうの形"],
    ["taro.test+tag@sub.example.com", "+ と ドメインの区切り"],
    [emailOfLength(254), "254 文字"],
  ];
  const rejected: Samples = [
    ["", "空"],
    [" ", "空白だけ"],
    ["　", "全角空白"],
    ["taro", "@ が無い"],
    ["taro@", "ドメインが無い"],
    ["@example.com", "@ より前が無い"],
    ["taro@example", "ドメインの区切りが無い"],
    [" taro@example.com", "前の空白"],
    ["taro@example.com　", "後ろの全角空白"],
    ["ｔａｒｏ@example.com", "全角の英字"],
    ["ta ro@example.com", "途中の空白"],
    [emailOfLength(255), "255 文字"],
  ];

  it("正しい形は null、外れたら「メールアドレスの形式が正しくありません」", () => {
    expect([emailOfLength(254).length, emailOfLength(255).length]).toEqual([254, 255]);
    for (const [email, label] of accepted) expect(emailProblem(email), label).toBeNull();
    for (const [email, label] of rejected) {
      expect(emailProblem(email), label).toBe("メールアドレスの形式が正しくありません");
    }
  });

  it("サーバの検証（acceptInviteInputSchema の email）と、同じ見本で同じ答え・同じ文", () => {
    for (const [email, label] of [...accepted, ...rejected]) {
      const server = acceptInviteInputSchema.shape.email.safeParse(email);
      expect(emailProblem(email), label).toBe(server.error?.issues[0]?.message ?? null);
    }
  });
});

describe("personNameProblem（お名前）", () => {
  const samples: Samples = [
    ["見本 花子", "ふつうの名前"],
    ["　見本 花子 ", "前後の空白"],
    ["", "空"],
    [" ", "空白だけ"],
    ["　", "全角空白だけ"],
    ["\t\n", "タブと改行だけ"],
    ["あ".repeat(100), "100 文字"],
    ["あ".repeat(101), "101 文字"],
    [`\u3000${"あ".repeat(100)}\u3000`, "前後の空白を除くと 100 文字"],
    ["𠮷".repeat(100), "サロゲートペア 100 文字"],
    ["𠮷".repeat(101), "サロゲートペア 101 文字"],
  ];

  it("前後の空白（全角を含む）を除いて、空なら「お名前を入力してください」、100 文字（コードポイント）を超えたら「100 文字以内で入力してください」", () => {
    expect(PERSON_NAME_MAX_LENGTH).toBe(100);
    expect(samples.map(([name, label]) => [label, personNameProblem(name)])).toEqual([
      ["ふつうの名前", null],
      ["前後の空白", null],
      ["空", "お名前を入力してください"],
      ["空白だけ", "お名前を入力してください"],
      ["全角空白だけ", "お名前を入力してください"],
      ["タブと改行だけ", "お名前を入力してください"],
      ["100 文字", null],
      ["101 文字", "100 文字以内で入力してください"],
      ["前後の空白を除くと 100 文字", null],
      ["サロゲートペア 100 文字", null],
      ["サロゲートペア 101 文字", "100 文字以内で入力してください"],
    ]);
  });

  it("サーバの検証（requiredText(100)）と、同じ見本で同じ答え。上限を超えたときの文も同じ", () => {
    const schema = requiredText(PERSON_NAME_MAX_LENGTH);
    for (const [name, label] of samples) {
      const server = schema.safeParse(name);
      const problem = personNameProblem(name);
      expect(problem === null, label).toBe(server.success);
      // 空のときの文は画面だけの文（サーバの文は「必須項目です」。空は画面で止めるので出ない）
      if (problem !== null && name.trim() !== "") {
        expect(problem, label).toBe(server.error?.issues[0]?.message);
      }
    }
  });
});

describe("inviteTokenFromParam（/admin/signup の q）", () => {
  const TOKEN = "Abc_-0123456789".padEnd(43, "x");
  const accepted: Samples = [
    [TOKEN, "43 文字の A-Z a-z 0-9 _ -"],
    ["-".repeat(43), "記号だけ"],
  ];
  const rejected: Samples = [
    ["", "空"],
    [" ".repeat(43), "空白 43 文字"],
    [TOKEN.slice(1), "42 文字"],
    [`${TOKEN}x`, "44 文字"],
    [`${TOKEN.slice(1)}!`, "使えない記号"],
    [`${TOKEN.slice(1)}=`, "= （base64 の埋め草）"],
    [`${TOKEN.slice(1)}あ`, "全角の文字"],
    [`${TOKEN}\n`, "後ろの改行"],
    [` ${TOKEN}`, "前の空白"],
  ];

  it("43 文字の形のときだけその値を返し、無い・空・形が違う・2 つ以上（配列）は null", () => {
    for (const [q, label] of accepted) expect(inviteTokenFromParam(q), label).toBe(q);
    for (const [q, label] of rejected) expect(inviteTokenFromParam(q), label).toBeNull();
    expect(inviteTokenFromParam(undefined)).toBeNull();
    expect(inviteTokenFromParam([TOKEN])).toBeNull();
    expect(inviteTokenFromParam([TOKEN, TOKEN])).toBeNull();
  });

  it("式は lib/auth/random-token.ts の TOKEN_PATTERN と同じで、サーバの検証（acceptInviteInputSchema の inviteToken）と同じ見本で同じ答え", () => {
    expect(String(INVITE_TOKEN_PATTERN)).toBe(String(TOKEN_PATTERN));
    for (const [q, label] of [...accepted, ...rejected]) {
      const passes = inviteTokenFromParam(q) !== null;
      expect(TOKEN_PATTERN.test(q), label).toBe(passes);
      expect(acceptInviteInputSchema.shape.inviteToken.safeParse(q).success, label).toBe(passes);
    }
  });
});
