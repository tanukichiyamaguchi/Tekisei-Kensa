// 再受験と経年比較のサービス（11-7 §3.5・§3.8）。経年比較の応答の受験回のつながり（links）・再受験リンク・1 年経過の帯の判定と、
// 組み合わせの候補（GET …/longitudinal/candidates）・手動の組み合わせ（POST …/longitudinal/link）。前回と次の受験と表示権限は
// ai-area.ts の loadLongitudinalPair（11-6 §3.7.7）を使う。ai-area.ts・ai-analysis.ts・result-detail.ts とは互いに読むが、関数の中で
// だけ使う（モジュールを読み込むときには使わない）。監査ログの details とログに、氏名・電話番号・前回や候補や次の受験の ID を書かない
// （11-7 §2.13・§3.7）
import { AI_STALE_AFTER_MS, getAiState } from "./ai-analysis";
import { isInViewerScope, loadLongitudinalPair, type LongitudinalPair } from "./ai-area";
import { writeAuditLog } from "./audit";
import type { AiKindResponse } from "./dto/ai";
import type {
  LongitudinalCandidateDto,
  LongitudinalCandidatesDto,
  LongitudinalLinksDto,
} from "./dto/longitudinal";
import { API_ERRORS, ApiError } from "./errors";
import { loadVisibleResult, resultNotFound } from "./result-detail";
import type { LinkLongitudinalInput } from "./schemas/admin-longitudinal";
import type { AdminContext } from "@/lib/auth/admin-context";
import type { Viewer } from "@/lib/auth/claims";
import type { AiGenerationStatus } from "@/lib/ai/types";
import { aiKindState } from "@/lib/db/ai-kind-fields";
import { COLLECTIONS } from "@/lib/db/collections";
import type { Result } from "@/lib/db/domain";
import { linkPreviousResult } from "@/lib/db/repositories/longitudinal-repository";
import { getRespondent, getRespondentsByIds } from "@/lib/db/repositories/respondents-repository";
import {
  findNextResult,
  getResultForLongitudinal,
  listResultLinks,
  listResults,
} from "@/lib/db/repositories/results-repository";
import { isOneYearPassed } from "@/lib/presentation/longitudinal-calc";
import { normName } from "@/lib/presentation/longitudinal-view";
import { appBaseUrl } from "@/lib/utils/env";
import { logger } from "@/lib/utils/logger";

/** 受験回の古い側のたどりの読み取りの上限（11-7 §2.2.4。アプリの上限。pair の前回は数えない） */
const OLDER_READ_LIMIT = 50;
/** 受験回の新しい側に足す受験の上限（11-7 §2.2.4。参照元どおり。pair の次の受験を含むので、検索は最大 19 回） */
const NEWER_EXAM_LIMIT = 20;

/**
 * 再受験リンク（11-7 §2.8・§3.5.1。形は 11-1 §2.2.8）: 既存スタッフ用リンクに前回の結果の ID（prev）を付けたもの。organizationId と
 * resultId は encodeURIComponent する。baseUrl は単体テストのため（既定はアプリの URL）
 */
export function buildReexamLink(
  organizationId: string,
  resultId: string,
  baseUrl: string = appBaseUrl(),
): string {
  return `${baseUrl}/exam?q=${encodeURIComponent(organizationId)}&p=executives&prev=${encodeURIComponent(resultId)}`;
}

/**
 * 表示制限（11-7 §2.3）: 状態 1（今回か有効な前回が、見られない既存スタッフの受験。access が hidden）と、状態 7（有効な前回が無く、
 * 次の受験があり、それが見えない）
 */
function isHiddenPair(pair: LongitudinalPair): boolean {
  return (
    pair.access === "hidden" || (pair.previous === null && pair.next !== null && !pair.next.visible)
  );
}

/**
 * 経年比較の応答の links（11-7 §3.5.1）。pair は loadLongitudinalPair の結果。
 * 1. 表示制限なら空（exams が []、nextResultId・reexamLink が null）。
 * 2. 受験回の並び（11-7 §2.2.4。古い順。今回を含む）: 古い側は pair の前回から previousResultId を getResultForLongitudinal で 1 件ずつ
 *    たどって先頭に足し（読み取りは最大 50 回。pair の前回は読み直さず数えない）、新しい側は見える pair の次の受験から findNextResult で
 *    たどって末尾に足す（pair の次の受験を含めて最大 20 件。検索は最大 19 回。pair の次の受験は読み直さない）。どちらの側も、閲覧範囲の
 *    外（オーナー以外に対する既存スタッフの受験）・無い（有効でない）・すでに並びにある、のどれかで止める。
 * 3. nextResultId は見える次の受験の ID。
 * 4. reexamLink は、次の受験（見えない受験も含む）が無く、印刷でないときだけ。
 * generatedAt は基準時刻 now
 */
export async function buildLongitudinalLinks(input: {
  readonly viewer: Viewer;
  readonly result: Result;
  readonly pair: LongitudinalPair;
  readonly forPrint: boolean;
  readonly now: Date;
}): Promise<LongitudinalLinksDto> {
  const { viewer, result, pair } = input;
  const generatedAt = input.now.toISOString();
  // 1.
  if (isHiddenPair(pair)) {
    return { exams: [], nextResultId: null, reexamLink: null, generatedAt };
  }
  // 2.
  const exams: Result[] = [result];
  const seen = new Set<string>([result.id]);
  let older: Result | null = pair.previous?.result ?? null;
  let olderReads = 0;
  while (older !== null && isInViewerScope(viewer, older) && !seen.has(older.id)) {
    exams.unshift(older);
    seen.add(older.id);
    const previousId = older.previousResultId;
    // 並びにある受験を指していれば読まずに止める（I-M7-1 により輪はできないが、読み取りを増やさない守り）
    if (previousId === null || seen.has(previousId) || olderReads >= OLDER_READ_LIMIT) break;
    olderReads += 1;
    older = await getResultForLongitudinal({
      organizationId: viewer.organizationId,
      resultId: previousId,
    });
  }
  let newer: Result | null = pair.next !== null && pair.next.visible ? pair.next.result : null;
  let newerCount = 0;
  while (newer !== null && isInViewerScope(viewer, newer) && !seen.has(newer.id)) {
    exams.push(newer);
    seen.add(newer.id);
    newerCount += 1;
    if (newerCount >= NEWER_EXAM_LIMIT) break;
    newer = await findNextResult({ organizationId: viewer.organizationId, resultId: newer.id });
  }
  return {
    exams: exams.map((exam) => ({
      resultId: exam.id,
      submittedAt: exam.submittedAt.toISOString(),
    })),
    // 3.
    nextResultId: pair.next !== null && pair.next.visible ? pair.next.result.id : null,
    // 4.
    reexamLink:
      pair.next === null && !input.forPrint
        ? buildReexamLink(result.organizationId, result.id)
        : null,
    generatedAt,
  };
}

/**
 * 1 年経過の帯を出すか（11-7 §2.9・§3.5.4）: 受験日に Asia/Tokyo で 1 年を足した日時が now より前（<。11-6 の isOneYearPassed）で、
 * 次の受験（見えない受験も含む）が無い。閲覧者がオーナーか・表示制限かは見ない（参照元どおり）
 */
export function isReexamBandShown(submittedAt: Date, hasNext: boolean, now: Date): boolean {
  return isOneYearPassed(submittedAt, now) && !hasNext;
}

/**
 * 経年比較の状態が、生成中（開始から AI_STALE_AFTER_MS 未満）か生成済みか（11-7 §2.10.2 の 4・5）。滞留した生成中（開始日時が無い
 * ものを含む）は含めない（11-7 §3.2。11-6 の滞留の判定と同じ）
 */
export function isLongitudinalBusy(
  state: { readonly status: AiGenerationStatus; readonly startedAt: Date | null },
  now: Date,
): boolean {
  if (state.status === "completed") return true;
  return (
    state.status === "generating" &&
    state.startedAt !== null &&
    now.getTime() - state.startedAt.getTime() < AI_STALE_AFTER_MS
  );
}

/** 候補の条件の判定に使う受験の値（11-7 §2.10.2） */
export interface LinkCandidateExam {
  readonly resultId: string;
  readonly submittedAt: Date;
  readonly previousResultId: string | null;
  /** 経年比較の状態が生成中（滞留していない）か生成済み（isLongitudinalBusy） */
  readonly longitudinalBusy: boolean;
}

/**
 * 組み合わせの候補にできるか（11-7 §2.10.2 の条件 1〜5。氏名を使わない純関数。受検者を読む前に絞るため並びと分けた）。
 * candidate は閲覧範囲の受験（論理削除されていない）。liveResultIds は組織の論理削除されていない受験の ID（有効な前回の判定）、
 * linkedPreviousIds はそれらの受験から前回として指されている ID（閲覧範囲の外の受験から指されているものも含む）。
 * 1. 今回でない。2. 今回の有効な前回でない。3. 受験日（送信日時）が今回と同じでない。
 * 4. 今回より新しい候補: 候補に有効な前回が無く、候補が生成中・生成済みでなく、今回に次の受験（見えない受験も含む）が無い。
 * 5. 今回より古い候補: 候補を前回とする受験が無く、今回が生成中・生成済みでない（11-6 §3.3 の I-ai-3）
 */
export function isLinkCandidate(input: {
  readonly current: LinkCandidateExam & { readonly hasNext: boolean };
  readonly candidate: LinkCandidateExam;
  readonly linkedPreviousIds: ReadonlySet<string>;
  readonly liveResultIds: ReadonlySet<string>;
}): boolean {
  const { current, candidate } = input;
  const at = candidate.submittedAt.getTime();
  const currentAt = current.submittedAt.getTime();
  // 1・2・3.
  if (candidate.resultId === current.resultId) return false;
  if (candidate.resultId === current.previousResultId) return false;
  if (at === currentAt) return false;
  // 4.
  if (at > currentAt) {
    const hasValidPrevious =
      candidate.previousResultId !== null && input.liveResultIds.has(candidate.previousResultId);
    return !hasValidPrevious && !candidate.longitudinalBusy && !current.hasNext;
  }
  // 5.
  return !input.linkedPreviousIds.has(candidate.resultId) && !current.longitudinalBusy;
}

function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * 組み合わせの候補（11-7 §2.10.2）: isLinkCandidate で絞り、(1) 氏名が今回と同じ（normName の完全一致）候補を先に、(2) 受験日と今回の
 * 受験日の差（絶対値）が小さい順、(3) 受験日の新しい順、(4) resultId の昇順に並べる。項目は resultId・name・submittedAt・later・sameName
 * だけ（電話番号などは返さない。K-31 ④）
 */
export function selectCandidates(input: {
  readonly current: LinkCandidateExam & { readonly name: string; readonly hasNext: boolean };
  readonly visible: readonly (LinkCandidateExam & { readonly name: string })[];
  readonly linkedPreviousIds: ReadonlySet<string>;
  readonly liveResultIds: ReadonlySet<string>;
}): readonly LongitudinalCandidateDto[] {
  const currentName = normName(input.current.name);
  const currentAt = input.current.submittedAt.getTime();
  return input.visible
    .filter((candidate) =>
      isLinkCandidate({
        current: input.current,
        candidate,
        linkedPreviousIds: input.linkedPreviousIds,
        liveResultIds: input.liveResultIds,
      }),
    )
    .map((candidate) => ({
      candidate,
      at: candidate.submittedAt.getTime(),
      sameName: normName(candidate.name) === currentName,
    }))
    .sort(
      (a, b) =>
        Number(b.sameName) - Number(a.sameName) ||
        Math.abs(a.at - currentAt) - Math.abs(b.at - currentAt) ||
        b.at - a.at ||
        compareIds(a.candidate.resultId, b.candidate.resultId),
    )
    .map(({ candidate, at, sameName }) => ({
      resultId: candidate.resultId,
      name: candidate.name,
      submittedAt: candidate.submittedAt.toISOString(),
      later: at > currentAt,
      sameName,
    }));
}

/**
 * GET …/longitudinal/candidates（11-7 §3.5.2）。now は経年比較の状態の滞留の判定に使う基準時刻。
 * 1. 今回（閲覧範囲。見えなければ 404）と今回の受検者を読む。
 * 2. loadLongitudinalPair。表示制限（状態 1・7）なら候補を空で返す（監査ログは count 0 で書く）。
 * 3. 今回が生成中（滞留していない）か生成済みかを決める。
 * 4. 閲覧範囲の受験を全件読む（listResults）。
 * 5. 組織の論理削除されていない全受験のつながりを読み（listResultLinks。受検者区分で絞らない）、受験の ID の集合と、前回として
 *    指されている ID の集合を作る。
 * 6. isLinkCandidate で条件 1〜5 だけで絞る。
 * 7. 絞った候補の受検者だけを getRespondentsByIds（100 件ずつ）で読む。受検者が無い・組織が違う・論理削除済みの候補は除き、
 *    warn longitudinal.respondent_missing（requestId と今回の resultId だけ。候補の ID は出さない）。
 * 8. selectCandidates で並べ、項目を 5 つにする。
 * 9. 監査ログ result.longitudinal_candidates（details は件数だけ）を書き、応答する。返す個人情報は閲覧範囲の受験の氏名と受験日だけ
 */
export async function listLongitudinalCandidates(
  ctx: AdminContext,
  resultId: string,
  now: Date = new Date(),
): Promise<LongitudinalCandidatesDto> {
  // 1.
  const result = await loadVisibleResult(ctx, resultId);
  const respondent = await getRespondent({ respondentId: result.respondentId, viewer: ctx });
  if (!respondent) throw resultNotFound();
  // 2.
  const pair = await loadLongitudinalPair(ctx, result, { requestId: ctx.request.requestId });
  let candidates: readonly LongitudinalCandidateDto[] = [];
  if (!isHiddenPair(pair)) {
    // 3.
    const current = {
      resultId: result.id,
      submittedAt: result.submittedAt,
      name: respondent.name,
      previousResultId: result.previousResultId,
      longitudinalBusy: isLongitudinalBusy(aiKindState(result, "longitudinal"), now),
      hasNext: pair.next !== null,
    };
    // 4.
    const rows = await listResults({ viewer: ctx });
    // 5.
    const links = await listResultLinks({ organizationId: ctx.organizationId });
    const liveResultIds = new Set(links.map((link) => link.resultId));
    const linkedPreviousIds = new Set(
      links.flatMap((link) => (link.previousResultId === null ? [] : [link.previousResultId])),
    );
    // 6.
    const matched = rows
      .map((row) => ({
        resultId: row.resultId,
        respondentId: row.respondentId,
        submittedAt: row.submittedAt,
        previousResultId: row.previousResultId,
        longitudinalBusy: isLongitudinalBusy(
          { status: row.longitudinalAiStatus, startedAt: row.longitudinalAiStartedAt },
          now,
        ),
      }))
      .filter((candidate) =>
        isLinkCandidate({ current, candidate, linkedPreviousIds, liveResultIds }),
      );
    // 7.
    const respondents = await getRespondentsByIds({
      organizationId: ctx.organizationId,
      respondentIds: matched.map((candidate) => candidate.respondentId),
    });
    const named: (LinkCandidateExam & { readonly name: string })[] = [];
    for (const candidate of matched) {
      const candidateRespondent = respondents.get(candidate.respondentId);
      if (!candidateRespondent || candidateRespondent.deletedAt !== null) {
        // results と respondents の整合性の異常（論理削除は同一バッチのため通常は起きない）
        logger.warn("longitudinal.respondent_missing", {
          requestId: ctx.request.requestId,
          resultId: result.id,
        });
        continue;
      }
      named.push({ ...candidate, name: candidateRespondent.name });
    }
    // 8.
    candidates = selectCandidates({ current, visible: named, linkedPreviousIds, liveResultIds });
  }
  // 9. 閲覧の監査ログ（失敗しても応答は変えない。D04-11）
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorKind: "admin",
    actorUid: ctx.uid,
    actorRole: ctx.role,
    action: "result.longitudinal_candidates",
    targetCollection: COLLECTIONS.results,
    targetId: result.id,
    details: { count: candidates.length },
    request: ctx.request,
  });
  return {
    resultId: result.id,
    current: { name: respondent.name, submittedAt: result.submittedAt.toISOString() },
    candidates,
  };
}

/**
 * POST …/longitudinal/link（11-7 §3.5.3）。本文の形（415・400・422）はルートの readJson が先に確かめる。
 * 1. otherResultId がパスと同じなら 422 VALIDATION_ERROR。今回を読む（形が違えば 404 NOT_FOUND、見えなければ 404 RESULT_NOT_FOUND）。
 *    相手も今回と同じく閲覧範囲で読み、サービスでも確かめ直す（見えなければ 404 RESULT_NOT_FOUND。04 §5 冒頭の 2・3）。
 * 2. 今回が表示制限（状態 1・7）なら 409 LONGITUDINAL_LINK_CONFLICT（hidden）。
 * 3. 送信日時の新しい方を新しい側 N、古い方を古い側 O にする。同じなら 409（same_time）。
 * 4. linkPreviousResult（トランザクション。拒む理由は RepositoryError の details.reason で 409 に写る。lib/services/firebase-errors.ts）。
 * 5. 今回の、組み合わせた後の経年比較の応答を getAiState で返す（今回が滞留した generating なら、getAiState が failed（timeout）に戻して
 *    result.ai_generate を書く。11-6 §3.5）
 */
export async function linkLongitudinalPrevious(
  ctx: AdminContext,
  resultId: string,
  input: LinkLongitudinalInput,
): Promise<AiKindResponse> {
  // 1.
  if (input.otherResultId === resultId) {
    throw new ApiError(422, "VALIDATION_ERROR", "入力内容に誤りがあります", {
      issues: [{ path: "otherResultId", message: "値が不正です" }],
    });
  }
  const result = await loadVisibleResult(ctx, resultId);
  // 相手も、リポジトリの判定に加えて組織・論理削除・既存スタッフを確かめ直す（04 §5 冒頭の 2・3。本文のスキーマで文書 ID の形は
  // 確かめてあるので、見えなければ 404 RESULT_NOT_FOUND）
  const other = await loadVisibleResult(ctx, input.otherResultId);
  // 2.
  const pair = await loadLongitudinalPair(ctx, result, { requestId: ctx.request.requestId });
  if (isHiddenPair(pair)) throw API_ERRORS.longitudinalLinkConflict("hidden");
  // 3.
  const gap = result.submittedAt.getTime() - other.submittedAt.getTime();
  if (gap === 0) throw API_ERRORS.longitudinalLinkConflict("same_time");
  const [newer, older] = gap > 0 ? [result, other] : [other, result];
  // 4.
  await linkPreviousResult({
    newerResultId: newer.id,
    olderResultId: older.id,
    viewedResultId: result.id,
    viewer: ctx,
    staleAfterMs: AI_STALE_AFTER_MS,
    meta: ctx.request,
  });
  // 5.
  return getAiState(ctx, resultId, "longitudinal");
}
