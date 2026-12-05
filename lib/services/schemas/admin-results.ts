// 結果の AI 解説の生成の要求の本文（04 §5.9、11-6 §3.4・§3.5 の 1・§3.7.4）
import { z } from "zod";

import { docIdSchema } from "./common";
import { trainingContextSchema } from "@/lib/db/schemas/training-context";

/**
 * 育成・定着の生成の要求（POST …/ai-analysis/training）。context の 8 項目はすべて必須で、各項目は選択肢のコード、context の中の
 * 余分なキーは拒否する（trainingContextSchema。違えば 422）。外側の本文の未知のキーは無視する（04 §2.3）
 */
export const trainingAiRequestSchema = z.object({ context: trainingContextSchema });

/**
 * 経年比較の生成の要求（POST …/ai-analysis/longitudinal）。previousResultId は画面に出している前回の結果の ID（文書 ID の形。違えば
 * 422）。外側の本文の未知のキーは無視する（04 §2.3。例外にしない）
 */
export const longitudinalAiRequestSchema = z.object({ previousResultId: docIdSchema });
