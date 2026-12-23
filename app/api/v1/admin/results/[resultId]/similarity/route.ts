// GET /api/v1/admin/results/{resultId}/similarity（類似分析。11-5 §3.3）。本人の受験と同じ組織で、その管理者の閲覧範囲にある受験から
// 近い順に最大 10 人を選び、氏名・16 の値・距離だけを返す（オーナー以外には既存スタッフを出さない。K-29）。保存しない。クエリは無い
// （付けても読まない）。監査ログは result.similarity（details は人数だけ）。
// エラー: 404 NOT_FOUND（パスの resultId が文書 ID の形でない）・RESULT_NOT_FOUND（閲覧範囲に無い: 他組織・論理削除済み・オーナー以外に
// 対する既存スタッフの受験。本人の受検者が無いときも同じ）、401・403（04 §2.5）、503（Firestore の一時的な失敗）。比べる相手が 0 人でも
// エラーにしない（200 で candidates が空）
import { requireAdmin } from "@/lib/auth/admin-context";
import type { SimilarityDto } from "@/lib/services/dto/result";
import { handle, json } from "@/lib/services/http";
import { getSimilarity } from "@/lib/services/similarity";

export const runtime = "nodejs";

const ROUTE = "/api/v1/admin/results/[resultId]/similarity";

type Params = { params: Promise<{ resultId: string }> };

export async function GET(request: Request, { params }: Params): Promise<Response> {
  return handle(request, ROUTE, async (meta) => {
    const { resultId } = await params;
    const ctx = await requireAdmin(request, meta);
    return json<SimilarityDto>(meta, await getSimilarity(ctx, resultId));
  });
}
