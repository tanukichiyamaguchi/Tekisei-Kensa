// POST /api/v1/admin/me/announcements/{key}/dismiss（新機能のお知らせの既読。11-8 §3.10、04 §5.13）。ログインしている本人の既読だけを
// 保存する（役割を問わない。停止中・未登録・ログインしていない人は 401・403 で、既読を書かない）。key が 3 つのお知らせのどれでもなければ
// 404 NOT_FOUND。本文は読まない（あっても読まない）。何度送っても 204 で、最初の日時のまま。既読の監査ログは書かない
import { requireAdmin } from "@/lib/auth/admin-context";
import { dismissAnnouncement, isAnnouncementKey } from "@/lib/services/announcements";
import { API_ERRORS } from "@/lib/services/errors";
import { empty, handle } from "@/lib/services/http";

export const runtime = "nodejs";

/** ログに出す道筋。送られた key の値は出さない */
const ROUTE = "/api/v1/admin/me/announcements/[key]/dismiss";

type Params = { params: Promise<{ key: string }> };

export async function POST(request: Request, { params }: Params): Promise<Response> {
  return handle(request, ROUTE, async (meta) => {
    const { key } = await params;
    const ctx = await requireAdmin(request, meta);
    if (!isAnnouncementKey(key)) throw API_ERRORS.notFound();
    await dismissAnnouncement(ctx, key);
    return empty(meta, 204);
  });
}
