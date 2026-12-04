// 経年比較の手動の組み合わせの要求の本文（11-7 §3.5.3）
import { z } from "zod";

import { docIdSchema } from "./common";

/**
 * POST /api/v1/admin/results/{resultId}/longitudinal/link の本文。otherResultId は組み合わせる相手の受験（文書 ID の形）。余分なキーも
 * 拒む（strictObject。違えば 422。11-7 §3.5.3 を正とする 04 §2.3 の「未知のキーは無視」の例外）。パスの受験と同じ ID の 422 は
 * サービス（linkLongitudinalPrevious）が返す
 */
export const linkLongitudinalInputSchema = z.strictObject({ otherResultId: docIdSchema });
export type LinkLongitudinalInput = z.infer<typeof linkLongitudinalInputSchema>;
