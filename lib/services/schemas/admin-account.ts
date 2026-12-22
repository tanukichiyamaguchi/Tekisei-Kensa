// アカウント変更の入力（04 §5.1）
import { z } from "zod";

import { passwordSchema, requiredText } from "./common";

export const updateMeInputSchema = z
  .object({
    name: requiredText(100).optional(),
    email: z.email({ message: "メールアドレスの形式が正しくありません" }).max(254).optional(),
    password: passwordSchema.optional(),
    reauthIdToken: z.string().min(1).max(4096).optional(),
  })
  .refine((v) => v.name !== undefined || v.email !== undefined || v.password !== undefined, {
    message: "変更する項目がありません",
  })
  .refine(
    (v) => (v.password === undefined && v.email === undefined) || v.reauthIdToken !== undefined,
    { path: ["reauthIdToken"], message: "現在のパスワードで再認証してください" },
  );
export type UpdateMeInput = z.infer<typeof updateMeInputSchema>;
