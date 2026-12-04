// GET /api/v1/admin/results/{resultId}/longitudinal/candidates（経年比較の組み合わせの候補。11-7 §3.5・§3.5.2）。候補は閲覧範囲の
// 受験から 11-7 §2.10.2 の条件で絞り、氏名と受験日だけを返す（電話番号は返さない）。表示制限（状態 1・7）のときは空。監査ログは
// result.longitudinal_candidates（details は件数だけ）。
// エラー: 404 NOT_FOUND（パスの resultId が文書 ID の形でない）・RESULT_NOT_FOUND（閲覧範囲に無い: 他組織・論理削除済み・オーナー以外に
// 対する既存スタッフの受験）、401・403（04 §2.5）、503（Firestore の一時的な失敗）
import { requireAdmin } from "@/lib/auth/admin-context";
import type { LongitudinalCandidatesDto } from "@/lib/services/dto/longitudinal";
import { handle, json } from "@/lib/services/http";
import { listLongitudinalCandidates } from "@/lib/services/longitudinal";

export const runtime = "nodejs";

const ROUTE = "/api/v1/admin/results/[resultId]/longitudinal/candidates";

type Params = { params: Promise<{ resultId: string }> };

export async function GET(request: Request, { params }: Params): Promise<Response> {
  return handle(request, ROUTE, async (meta) => {
    const { resultId } = await params;
    const ctx = await requireAdmin(request, meta);
    return json<LongitudinalCandidatesDto>(meta, await listLongitudinalCandidates(ctx, resultId));
  });
}
