// POST /api/v1/admin/results/{resultId}/longitudinal/link（経年比較の手動の組み合わせ。11-7 §3.5・§3.5.3）。本文は
// { "otherResultId": "…" }（余分なキーも 422）。送信日時の新しい方の前回を古い方にし、パスの受験の組み合わせた後の経年比較の応答
// （AiKindResponse。kind は longitudinal）を返す。監査ログは result.longitudinal_link（変えたときだけ。リポジトリが書く）。
// 確かめる順: 認証（401・403）→ 本文（415 UNSUPPORTED_MEDIA_TYPE・400 INVALID_JSON・422 VALIDATION_ERROR）→ パスと同じ相手（422）→
// パスの受験（404 NOT_FOUND・RESULT_NOT_FOUND）→ 相手（404 RESULT_NOT_FOUND）→ 409 LONGITUDINAL_LINK_CONFLICT（details.reason は
// hidden・same_time・already_linked・has_previous・generating・completed のどれか）。503 SERVICE_UNAVAILABLE は Firestore の一時的な
// 失敗（トランザクションの再試行の上限を含む）
import { requireAdmin } from "@/lib/auth/admin-context";
import type { AiKindResponse } from "@/lib/services/dto/ai";
import { handle, json, readJson } from "@/lib/services/http";
import { linkLongitudinalPrevious } from "@/lib/services/longitudinal";
import { linkLongitudinalInputSchema } from "@/lib/services/schemas/admin-longitudinal";

export const runtime = "nodejs";

const ROUTE = "/api/v1/admin/results/[resultId]/longitudinal/link";

type Params = { params: Promise<{ resultId: string }> };

export async function POST(request: Request, { params }: Params): Promise<Response> {
  return handle(request, ROUTE, async (meta) => {
    const { resultId } = await params;
    const ctx = await requireAdmin(request, meta);
    // 本文の形（ZodError は handle の toApiError が 422 VALIDATION_ERROR にする）
    const input = await readJson(request, (v) => linkLongitudinalInputSchema.parse(v));
    return json<AiKindResponse>(meta, await linkLongitudinalPrevious(ctx, resultId, input));
  });
}
