// 結果の AI 解説の生成の要求の本文（04 §5.9、11-6 §3.4・§3.5 の 1・§3.7.4）と、PDF の要求のクエリの読み方（11-5 §3.4 の readPdfQuery）
import { z } from "zod";

import { comparisonScopeQuerySchema, docIdSchema, pdfModeSchema } from "./common";
import { trainingContextSchema } from "@/lib/db/schemas/training-context";
import type { PdfMode } from "@/lib/pdf/visibility";
import { decodeResultViewState, type ResultViewState } from "@/lib/presentation/result-view-state";
import type { ComparisonScope } from "@/lib/scoring/types";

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

/**
 * PDF の要求のクエリ（GET …/pdf。11-5 §3.4）。mode は必須（full・restricted）。scope・teamCode は比較 API と同じ形で、どちらも
 * 無ければ null。この 2 つの形の誤りは ZodError（handle() で 422 VALIDATION_ERROR）。画面の状態（fold・sort・help・second・viewer・
 * ai・kflat）は decodeResultViewState で寛容に読み、知らない値は既定にする（422 にしない）
 */
export function readPdfQuery(params: URLSearchParams): {
  readonly mode: PdfMode;
  readonly scope: ComparisonScope | null;
  readonly view: ResultViewState;
} {
  const { mode } = z
    .object({ mode: pdfModeSchema })
    .parse({ mode: params.get("mode") ?? undefined });
  const scopeParam = params.get("scope") ?? undefined;
  const teamCode = params.get("teamCode") ?? undefined;
  const scope =
    scopeParam === undefined && teamCode === undefined
      ? null
      : comparisonScopeQuerySchema.parse({ scope: scopeParam, teamCode });
  return { mode, scope, view: decodeResultViewState(params) };
}
