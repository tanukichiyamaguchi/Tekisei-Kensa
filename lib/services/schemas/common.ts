// API 入力検証の共通スキーマ（04 §2.3）。値の制約は 02 の書き込み前検証と共有する
import { z } from "zod";

import {
  calendarDateSchema,
  choiceCodeSchema,
  cpLength,
  docIdSchema,
  scoredQuestionNoSchema,
  teamCodeSchema,
} from "@/lib/db/schemas/values";
import type { ComparisonScope, TeamCode } from "@/lib/scoring/types";

export {
  calendarDateSchema,
  choiceCodeSchema,
  docIdSchema,
  scoredQuestionNoSchema,
  teamCodeSchema,
};

/** 前後空白を除去し、空白のみを拒否する必須文字列 */
export const requiredText = (max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length > 0, { message: "必須項目です" })
    .refine((s) => cpLength(s) <= max, { message: `${max} 文字以内で入力してください` });

/**
 * 招待のリンクから登録する管理者のパスワード（11-8 §3.11）。8〜72 文字、英字と数字を含む（01 D01-10）。Admin SDK（createUser・
 * updateUser）で書く値に Firebase コンソールのパスワード ポリシーが当たるとは限らないので、サーバの入力検証で課す。文は画面の
 * passwordProblem（lib/presentation/form-errors.ts）と同じ。無いとき・文字列でない値（null など）も、zod の英語の文にせず 1 つ目の
 * 文で拒む
 */
export const passwordSchema = z
  .string({ message: "パスワードは 8 文字以上で入力してください" })
  .min(8, { message: "パスワードは 8 文字以上で入力してください" })
  .max(72, { message: "パスワードは 72 文字以内で入力してください" })
  .refine((s) => /[A-Za-z]/.test(s) && /[0-9]/.test(s), {
    message: "パスワードには英字と数字を含めてください",
  });

/** 比較範囲のクエリ。ComparisonScope に変換する（04 §2.10 の推奨: transform で変換する） */
export const comparisonScopeQuerySchema = z
  .object({
    scope: z.enum(["organization", "team"]),
    teamCode: teamCodeSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.scope === "team" && v.teamCode === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["teamCode"],
        message: "scope=team のときは teamCode が必要です",
      });
    }
    if (v.scope === "organization" && v.teamCode !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["teamCode"],
        message: "scope=organization のときは teamCode を指定できません",
      });
    }
  })
  .transform((v): ComparisonScope =>
    v.scope === "team"
      ? { kind: "team", teamCode: v.teamCode as TeamCode }
      : { kind: "organization" },
  );

export const pdfModeSchema = z.enum(["full", "restricted"]);
