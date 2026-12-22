// M7-misc-09 のうちパスワードの形（11-8 §3.8・§3.11・§5.1。01 D01-10）と、ID なし: passwordSchema が画面の passwordProblem と
// 同じ答えを返すこと（登録と新しいパスワードの画面は、送る前に passwordProblem で確かめる。11-8 §2.12.3・§2.13.3）
import { describe, expect, it } from "vitest";

import { passwordProblem } from "@/lib/presentation/form-errors";
import { updateMeInputSchema } from "@/lib/services/schemas/admin-account";
import { acceptInviteInputSchema } from "@/lib/services/schemas/auth";
import { passwordSchema } from "@/lib/services/schemas/common";

const TOO_SHORT = "パスワードは 8 文字以上で入力してください";
const TOO_LONG = "パスワードは 72 文字以内で入力してください";
const NEEDS_LETTER_AND_DIGIT = "パスワードには英字と数字を含めてください";

/** パスワードのほかは合格の入力 */
const invite = (password: unknown) =>
  acceptInviteInputSchema.safeParse({
    inviteToken: "A".repeat(43),
    name: "見本 花子",
    email: "a@example.com",
    password,
  });
const updateMe = (password: unknown) =>
  updateMeInputSchema.safeParse({ password, reauthIdToken: "x" });

describe.each<[string, typeof invite | typeof updateMe]>([
  ["acceptInviteInputSchema", invite],
  ["updateMeInputSchema", updateMe],
])("M7-misc-09 %s のパスワードの形", (_, parse) => {
  it.each<[string, unknown, string]>([
    ["null", null, TOO_SHORT],
    ["数値", 12345678, TOO_SHORT],
    ["7 文字", "abc1234", TOO_SHORT],
    ["73 文字", `a1${"x".repeat(71)}`, TOO_LONG],
    ["英字だけ", "abcdefgh", NEEDS_LETTER_AND_DIGIT],
    ["数字だけ", "12345678", NEEDS_LETTER_AND_DIGIT],
  ])("%s は password の 1 件だけで拒む", (_, password, message) => {
    expect(
      parse(password).error?.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    ).toEqual([{ path: "password", message }]);
  });

  it("8 文字と 72 文字は通り、入力のままの値を渡す（前後の空白も除かない。ログインでは入力のままの値を使うため）", () => {
    for (const password of ["abc12345", `a1${"x".repeat(70)}`, " abc1234 "]) {
      expect(parse(password).data).toMatchObject({ password });
    }
  });
});

describe("passwordSchema と画面の passwordProblem（ID なし）", () => {
  // 文字の数はコードポイントの数（絵文字と一部の漢字は、UTF-16 の 2 単位で 1 文字）
  it.each<[string, (length: number) => string, boolean]>([
    ["英字と数字", (n) => "a1".repeat(n).slice(0, n), true],
    ["英字だけ", (n) => "a".repeat(n), false],
    ["数字だけ", (n) => "1".repeat(n), false],
    ["記号だけ", (n) => "-".repeat(n), false],
    ["全角の英字と数字", (n) => "ａ１".repeat(n).slice(0, n), false],
    ["英字と数字と絵文字", (n) => (n < 2 ? "" : `a1${"😀".repeat(n - 2)}`), true],
    ["2 単位の漢字だけ", (n) => "𠮷".repeat(n), false],
  ])(
    "%s の 0・7・8・72・73 文字で、サーバの 1 つ目の文と画面の文が同じ",
    (_, make, hasLetterAndDigit) => {
      for (const length of [0, 7, 8, 72, 73]) {
        const password = make(length);
        expect([...password]).toHaveLength(length);
        const inRange = hasLetterAndDigit ? null : NEEDS_LETTER_AND_DIGIT;
        const expected = length < 8 ? TOO_SHORT : length > 72 ? TOO_LONG : inRange;
        const issues = passwordSchema.safeParse(password).error?.issues ?? [];
        expect(issues[0]?.message ?? null, `サーバ ${length} 文字`).toBe(expected);
        expect(passwordProblem(password), `画面 ${length} 文字`).toBe(expected);
      }
    },
  );
});
