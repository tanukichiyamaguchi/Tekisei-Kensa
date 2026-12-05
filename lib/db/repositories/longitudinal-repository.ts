// 経年比較の手動の組み合わせ（11-7 §3.5.3 の 4、§3.2・§3.4・§3.7）。results.previousResultId を書くのは、送信（submitSession()。作成の
// とき）と本ファイルの linkPreviousResult() だけ（I-M7-K1）。監査ログ result.longitudinal_link の details には英字と真偽の値だけを入れ、
// 氏名・電話番号・ほかの受験（前回・候補・次の受験）の ID を入れない（11-7 §2.13・§3.7）。次の受験の検索は results-repository.ts の
// nextResultsQuery（Q-M7-1）を使い、ここでクエリを組み立てない（つなぐ条件を 1 か所に置く）
import { FieldValue, Timestamp } from "firebase-admin/firestore";

import { addAuditLogToBatch } from "./audit-logs-repository";
import {
  isValidPreviousDoc,
  nextResultsQuery,
  PREVIOUS_DOC_FIELD_MASK,
} from "./results-repository";
import { canViewExecutives } from "@/lib/auth/claims";
import type { RequestMeta, Viewer } from "@/lib/auth/claims";
import { AI_KIND_FIELDS, aiKindState } from "@/lib/db/ai-kind-fields";
import { COLLECTIONS, db, rawCollection, resultsRef } from "@/lib/db/collections";
import type { Result } from "@/lib/db/domain";
import { RepositoryError } from "@/lib/db/errors";
import { fromSnapshot } from "@/lib/db/mappers/documents";
import { toResult } from "@/lib/db/mappers/result";
import { docIdSchema } from "@/lib/db/schemas/values";

/**
 * 組み合わせを拒む理由（11-7 §3.5.3。details.reason）。hidden はサービスが先に確かめ（状態 1・7）、トランザクションでも新しい側の
 * 今の前回で確かめ直す（下の判定の 2）
 */
export type LinkConflictReason =
  "hidden" | "already_linked" | "has_previous" | "generating" | "completed" | "same_time";

function resultNotFound(): RepositoryError {
  return new RepositoryError("RESULT_NOT_FOUND", "診断結果が見つかりません");
}

function linkConflict(reason: LinkConflictReason): RepositoryError {
  return new RepositoryError(
    "LONGITUDINAL_LINK_CONFLICT",
    "この受験は、すでに別の受験と組み合わされています",
    { reason },
  );
}

/** 閲覧範囲（11-7 §0.4）: 同じ組織・論理削除されていない・オーナー以外は求職者の受験だけ */
function isVisible(result: Result | null, viewer: Viewer): result is Result {
  return (
    result !== null &&
    result.organizationId === viewer.organizationId &&
    result.deletedAt === null &&
    (result.respondentKind === "applicant" || canViewExecutives(viewer.role))
  );
}

/**
 * 手動の組み合わせ（1 トランザクション。11-7 §3.5.3 の 4）。新しい側 N の前回を古い側 O にする。viewedResultId は結果詳細で開いて
 * いる受験（N か O）。読み取り（書く前にすべて）: N と O の文書、Q-M7-1 で O を前回とする論理削除されていない結果（limit 2。文書名
 * だけ）、N の今の前回の文書（null でも O でもなく文書 ID の形のときだけ。判定に使う 3 項目だけ）。判定はこの順:
 * 1. N・O が無い・組織が違う・論理削除済み・閲覧範囲に無い → RESULT_NOT_FOUND
 * 2. 今回が N（古い候補 O を選んだ）で、N の有効な前回が閲覧者に見えない既存スタッフの受験 → LONGITUDINAL_LINK_CONFLICT（hidden。
 *    サービスの確かめ（状態 1）の後に、オーナーが N の前回を既存スタッフの受験に組み合わせたとき。見えないつながりを置き換えない。
 *    K-29。今回が O のときは、N に有効な前回があれば区分を問わず 6 の has_previous）
 * 3. 読んだ値で N の送信日時が O より後でない → same_time（I-M7-1）
 * 4. N の前回がすでに O → 何もしない（changed: false。監査ログも書かない）
 * 5. O を前回とする結果が N のほかにある → already_linked（I-M7-2）
 * 6. 今回が O（新しい候補 N を選んだ）で、N に有効な前回がある → has_previous
 * 7. N の経年比較の状態が generating（開始から staleAfterMs 未満）→ generating、completed → completed（I-ai-3）
 * 書くもの: N の previousResultId と updatedAt（N の状態が failed か、滞留した generating なら、経年比較の状態・開始日時・理由も
 * 生成前に戻す。最新の分析の ID は書かない。11-7 §3.2、11-6 の I-ai-1）、O の updatedAt（同じ O を指そうとする送信・組み合わせを
 * 直列にする。I-M7-2）、監査ログ result.longitudinal_link（対象は N。direction は今回から見て選んだ候補が新しいか古いか、replaced は
 * N に前の値があったか（指す先が論理削除済みでも真）、resetState は状態を生成前に戻したか）
 */
export async function linkPreviousResult(input: {
  readonly newerResultId: string;
  readonly olderResultId: string;
  readonly viewedResultId: string;
  readonly viewer: Viewer;
  /** 11-6 の AI_STALE_AFTER_MS（生成中の滞留とみなすまでの時間） */
  readonly staleAfterMs: number;
  readonly meta: RequestMeta;
}): Promise<{ readonly changed: boolean; readonly resetState: boolean }> {
  if (
    !docIdSchema.safeParse(input.newerResultId).success ||
    !docIdSchema.safeParse(input.olderResultId).success
  ) {
    throw resultNotFound();
  }
  const fields = AI_KIND_FIELDS.longitudinal;
  return db().runTransaction(async (tx) => {
    // 読み取りはすべて書き込みより先に行う（Admin SDK の制約。02 §8.1）
    const [newerSnapshot, olderSnapshot] = await tx.getAll(
      resultsRef().doc(input.newerResultId),
      resultsRef().doc(input.olderResultId),
    );
    const newer = newerSnapshot === undefined ? null : fromSnapshot(newerSnapshot, toResult);
    const older = olderSnapshot === undefined ? null : fromSnapshot(olderSnapshot, toResult);
    // 1.
    if (!isVisible(newer, input.viewer) || !isVisible(older, input.viewer)) throw resultNotFound();
    // O を前回とする論理削除されていない結果（有無と ID だけを見るので文書名だけを読む）
    const olderNext = await tx.get(
      nextResultsQuery({
        organizationId: input.viewer.organizationId,
        resultId: older.id,
        limit: 2,
      }).select(),
    );
    // N の今の前回の文書（有効な前回か・閲覧者に見えない既存スタッフの受験か。判定に使う 3 項目だけを読む）
    const currentPreviousId = newer.previousResultId;
    let hasValidPrevious = false;
    let previousHidden = false;
    if (
      currentPreviousId !== null &&
      currentPreviousId !== older.id &&
      docIdSchema.safeParse(currentPreviousId).success
    ) {
      const [previousSnapshot] = await tx.getAll(
        rawCollection(COLLECTIONS.results).doc(currentPreviousId),
        { fieldMask: [...PREVIOUS_DOC_FIELD_MASK, "respondentKind"] },
      );
      const previousData = previousSnapshot?.data();
      hasValidPrevious = isValidPreviousDoc(previousData, input.viewer.organizationId);
      // loadLongitudinalPair の表示制限（状態 1）と同じ判定
      previousHidden =
        hasValidPrevious &&
        previousData?.respondentKind === "executive" &&
        !canViewExecutives(input.viewer.role);
    }

    // 2.
    if (input.viewedResultId === newer.id && previousHidden) throw linkConflict("hidden");
    // 3.
    if (newer.submittedAt.getTime() <= older.submittedAt.getTime()) throw linkConflict("same_time");
    // 4.
    if (currentPreviousId === older.id) return { changed: false, resetState: false };
    // 5.
    if (olderNext.docs.some((doc) => doc.id !== newer.id)) throw linkConflict("already_linked");
    // 6.
    if (input.viewedResultId === older.id && hasValidPrevious) throw linkConflict("has_previous");
    // 7. 滞留した generating（開始日時が無いものを含む）は生成中とみなさない（11-7 §3.2）
    const state = aiKindState(newer, "longitudinal");
    const now = Timestamp.now();
    const stale =
      state.startedAt === null || now.toMillis() - state.startedAt.getTime() >= input.staleAfterMs;
    if (state.status === "generating" && !stale) throw linkConflict("generating");
    if (state.status === "completed") throw linkConflict("completed");

    // 失敗と滞留した generating は、前の組み合わせの失敗の文を新しい組み合わせに出さないよう生成前に戻す（11-7 §2.10.4）
    const resetState = state.status === "failed" || (state.status === "generating" && stale);
    const updatedAt = FieldValue.serverTimestamp();
    tx.update(rawCollection(COLLECTIONS.results).doc(newer.id), {
      previousResultId: older.id,
      ...(resetState
        ? { [fields.status]: "not_generated", [fields.startedAt]: null, [fields.error]: null }
        : {}),
      updatedAt,
    });
    tx.update(rawCollection(COLLECTIONS.results).doc(older.id), { updatedAt });
    addAuditLogToBatch(tx, {
      organizationId: input.viewer.organizationId,
      actorKind: "admin",
      actorUid: input.viewer.uid,
      actorRole: input.viewer.role,
      action: "result.longitudinal_link",
      targetCollection: COLLECTIONS.results,
      targetId: newer.id,
      details: {
        direction: input.viewedResultId === older.id ? "newer" : "older",
        replaced: currentPreviousId !== null,
        resetState,
      },
      ipAddress: input.meta.ipAddress,
      userAgent: input.meta.userAgent,
    });
    return { changed: true, resetState };
  });
}
