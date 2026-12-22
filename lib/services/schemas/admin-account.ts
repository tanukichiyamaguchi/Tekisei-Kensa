// アカウント変更の入力（04 §5.1、11-8 §3.8）
import { z } from "zod";

import { requiredText } from "./common";

/**
 * PATCH /api/v1/admin/me の本文。パスワードは受け付けない（再設定のメールで変える。K-39 Q-21）。password を送られても、知らない項目として
 * 取り除き、ほかに変える項目が無ければ 1 つ目の refine で拒む
 */
export const updateMeInputSchema = z
  .object({
    name: requiredText(100).optional(),
    email: z.email({ message: "メールアドレスの形式が正しくありません" }).max(254).optional(),
    reauthIdToken: z.string().min(1).max(4096).optional(),
  })
  .refine((v) => v.name !== undefined || v.email !== undefined, {
    message: "変更する項目がありません",
  })
  .refine((v) => v.email === undefined || v.reauthIdToken !== undefined, {
    path: ["reauthIdToken"],
    message: "現在のパスワードで再認証してください",
  });
export type UpdateMeInput = z.infer<typeof updateMeInputSchema>;
