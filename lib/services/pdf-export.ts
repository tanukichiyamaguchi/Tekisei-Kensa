// PDF 出力（11-5 §3.4、04 §7.2。07 §9.3）。可視性 → 受検者の氏名（ファイル名）→ 印刷トークン発行（画面の状態 view を含む）→
// lib/pdf で生成 → 監査ログ。比較組織の母集団が 0 人でもエラーにしない（印刷用ページが 0 人の表示で描く。11-5 §3.4）。
// 氏名とファイル名は、ログ・監査ログ・例外の message に入れない（11-5 §2.6・§3.7）
import { writeAuditLog } from "./audit";
import { ApiError } from "./errors";
import { loadVisibleResult, resultNotFound } from "./result-detail";
import type { AdminContext } from "@/lib/auth/admin-context";
import { issuePdfToken } from "@/lib/auth/pdf-token";
import { COLLECTIONS } from "@/lib/db/collections";
import { getRespondent } from "@/lib/db/repositories/respondents-repository";
import { PdfGenerationError } from "@/lib/pdf/errors";
import { pdfFilename } from "@/lib/pdf/filename";
import { renderResultPdf } from "@/lib/pdf/render-result-pdf";
import type { PdfMode } from "@/lib/pdf/visibility";
import { encodeResultViewState, type ResultViewState } from "@/lib/presentation/result-view-state";
import type { ComparisonScope } from "@/lib/scoring/types";
import { appBaseUrl } from "@/lib/utils/env";
import { logger } from "@/lib/utils/logger";

/** 生成全体の打ち切り（11-5 §3.4、07 §9.10。maxDuration 120 秒の内側） */
export const PDF_EXPORT_TIMEOUT_MS = 90_000;

export interface ExportedPdf {
  readonly bytes: Uint8Array;
  /** 「{氏名}様_診断結果.pdf」など（pdfFilename。11-5 §2.6）。応答の見出しだけに載せる */
  readonly filename: string;
}

export async function exportPdf(
  ctx: AdminContext,
  input: {
    readonly resultId: string;
    readonly mode: PdfMode;
    readonly scope: ComparisonScope | null;
    readonly view: ResultViewState;
  },
  now: Date = new Date(),
): Promise<ExportedPdf> {
  // 1. 対象の可視性（見えなければ 404）
  const result = await loadVisibleResult(ctx, input.resultId);

  // 2. 受検者の氏名（ファイル名。11-5 §2.6）。無ければ 404 RESULT_NOT_FOUND
  const respondent = await getRespondent({ respondentId: result.respondentId, viewer: ctx });
  if (!respondent) throw resultNotFound();
  const filename = pdfFilename(respondent.name, input.mode);

  // 3. 印刷トークン（120 秒。04 §7.2）。画面の状態はクエリの形の文字で入れる（既定だけなら ""。11-5 §3.5）
  const token = issuePdfToken(
    {
      resultId: result.id,
      organizationId: ctx.organizationId,
      adminUid: ctx.uid,
      role: ctx.role,
      mode: input.mode,
      scope: input.scope,
      view: encodeResultViewState(input.view).toString(),
    },
    now,
  );

  // 4. 生成（90 秒で打ち切り）
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PDF_EXPORT_TIMEOUT_MS);
  const startedAt = Date.now();
  let bytes: Uint8Array;
  try {
    const rendered = await renderResultPdf({
      origin: appBaseUrl(),
      resultId: result.id,
      mode: input.mode,
      scope: input.scope,
      token,
      signal: controller.signal,
    });
    bytes = rendered.bytes;
    logger.info("pdf.export", {
      resultId: result.id,
      organizationId: ctx.organizationId,
      mode: input.mode,
      scope: input.scope?.kind ?? null,
      status: "completed",
      pageCount: rendered.pageCount,
      bytes: rendered.bytes.byteLength,
      elapsedMs: rendered.elapsedMs,
    });
  } catch (error) {
    const reason = error instanceof PdfGenerationError ? error.reason : "internal_error";
    logger.error("pdf.export", {
      resultId: result.id,
      organizationId: ctx.organizationId,
      mode: input.mode,
      scope: input.scope?.kind ?? null,
      status: "failed",
      reason,
      // PdfGenerationError の message は印刷用 URL（トークン）や氏名を含まない（lib/pdf/errors.ts）
      detail:
        error instanceof PdfGenerationError
          ? error.message
          : error instanceof Error
            ? error.constructor.name
            : typeof error,
      elapsedMs: Date.now() - startedAt,
    });
    throw new ApiError(
      500,
      "PDF_GENERATION_FAILED",
      "PDF の生成に失敗しました。再度お試しください",
      {
        reason,
      },
    );
  } finally {
    clearTimeout(timer);
  }

  // 5. 監査ログ（印刷用ページ側では書かない。04 §7.2）。details に氏名・ファイル名・画面の状態を入れない（11-5 §3.4）
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorKind: "admin",
    actorUid: ctx.uid,
    actorRole: ctx.role,
    action: "result.pdf_export",
    targetCollection: COLLECTIONS.results,
    targetId: result.id,
    details: {
      mode: input.mode,
      scope: input.scope?.kind ?? null,
      teamCode: input.scope?.kind === "team" ? input.scope.teamCode : null,
    },
    request: ctx.request,
  });

  return { bytes, filename };
}
