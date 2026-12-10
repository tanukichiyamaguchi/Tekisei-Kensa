// GET /api/v1/admin/results/{resultId}/pdf（PDF 出力。11-5 §3.4、04 §7.2）。クエリは readPdfQuery（mode・scope・teamCode と画面の
// 状態）で読み、生成したバイト列をそのまま返す（07 D07-21）。ファイル名（氏名を含む）は Content-Disposition の filename* だけに載せる
// （11-5 §2.6）
import { requireAdmin } from "@/lib/auth/admin-context";
import { contentDispositionFor } from "@/lib/pdf/filename";
import { handle } from "@/lib/services/http";
import { exportPdf } from "@/lib/services/pdf-export";
import { readPdfQuery } from "@/lib/services/schemas/admin-results";

export const runtime = "nodejs";
// Chromium の起動と印刷用ページの描画を同期で待つ（04 §2.9、07 §9.10）
export const maxDuration = 120;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ resultId: string }> },
): Promise<Response> {
  return handle(request, "/api/v1/admin/results/[resultId]/pdf", async (meta) => {
    const ctx = await requireAdmin(request, meta);
    const { resultId } = await params;
    const { mode, scope, view } = readPdfQuery(new URL(request.url).searchParams);
    const pdf = await exportPdf(ctx, { resultId, mode, scope, view });
    return new Response(Buffer.from(pdf.bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDispositionFor(pdf.filename),
        "Content-Length": String(pdf.bytes.byteLength),
        "Cache-Control": "no-store",
        "X-Request-Id": meta.requestId,
      },
    });
  });
}
