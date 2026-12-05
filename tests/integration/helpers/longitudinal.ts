// 経年比較（11-6 §3.6、11-7 §3.5）の結合テストの道具: 組み合わせの API（GET …/longitudinal/candidates・POST …/longitudinal/link）と
// 経年比較の GET を Route Handler で呼び、期待する応答の値（受験の DTO・受験回・再受験リンク）を保存した文書から作る
import type { Timestamp } from "firebase-admin/firestore";
import { expect } from "vitest";

import { GET as getAiRoute } from "@/app/api/v1/admin/results/[resultId]/ai-analysis/[kind]/route";
import { GET as getCandidatesRoute } from "@/app/api/v1/admin/results/[resultId]/longitudinal/candidates/route";
import { POST as postLinkRoute } from "@/app/api/v1/admin/results/[resultId]/longitudinal/link/route";
import { GET as getResultRoute } from "@/app/api/v1/admin/results/[resultId]/route";
import { COLLECTIONS } from "@/lib/db/collections";
import type { RespondentDoc, ResultDoc } from "@/lib/db/types";
import { getOccupationLabel } from "@/lib/masters/occupations";
import type { LongitudinalExamDto } from "@/lib/services/dto/ai";
import type { LongitudinalExamRefDto, LongitudinalLinksDto } from "@/lib/services/dto/longitudinal";

import type { TestAdmin } from "./fixtures";
import { getDocForTest } from "./firestore";
import { callRoute, type CallInit } from "./routes";

/** 要求の本文（body は JSON にして送る。rawBody はそのまま。contentType は本文があるときの Content-Type） */
export type LinkBodyInit = Pick<CallInit, "body" | "rawBody" | "contentType">;

export const longitudinalApi = {
  /** GET …/longitudinal/candidates（11-7 §3.5.2） */
  candidates: (admin: TestAdmin, resultId: string) =>
    callRoute(getCandidatesRoute, {
      method: "GET",
      url: `/api/v1/admin/results/${resultId}/longitudinal/candidates`,
      params: { resultId },
      cookieHeader: admin.cookieHeader,
    }),
  /** POST …/longitudinal/link（11-7 §3.5.3） */
  link: (admin: TestAdmin, resultId: string, body: LinkBodyInit) =>
    callRoute(postLinkRoute, {
      method: "POST",
      url: `/api/v1/admin/results/${resultId}/longitudinal/link`,
      params: { resultId },
      cookieHeader: admin.cookieHeader,
      ...body,
    }),
  /** 正しい本文 { otherResultId } の POST …/longitudinal/link */
  linkTo: (admin: TestAdmin, resultId: string, otherResultId: string) =>
    longitudinalApi.link(admin, resultId, { body: { otherResultId } }),
  /** GET …/ai-analysis/longitudinal（経年比較の応答の読み直し。11-6 §3.4） */
  state: (admin: TestAdmin, resultId: string) =>
    callRoute(getAiRoute, {
      method: "GET",
      url: `/api/v1/admin/results/${resultId}/ai-analysis/longitudinal`,
      params: { resultId, kind: "longitudinal" },
      cookieHeader: admin.cookieHeader,
    }),
  /** GET /api/v1/admin/results/{resultId}（結果詳細。04 §5.4） */
  detail: (admin: TestAdmin, resultId: string) =>
    callRoute(getResultRoute, {
      method: "GET",
      url: `/api/v1/admin/results/${resultId}`,
      params: { resultId },
      cookieHeader: admin.cookieHeader,
    }),
};

async function resultDocOf(resultId: string): Promise<ResultDoc> {
  const doc = await getDocForTest<ResultDoc>(COLLECTIONS.results, resultId);
  if (!doc) throw new Error(`results/${resultId} がありません`);
  return doc;
}

/** 受験回の 1 回分（11-7 §3.5.1）を保存した文書から作る */
export async function examRefOf(resultId: string): Promise<LongitudinalExamRefDto> {
  const result = await resultDocOf(resultId);
  return { resultId, submittedAt: (result.submittedAt as Timestamp).toDate().toISOString() };
}

/** 経年比較の 1 回分の受験（11-6 §3.6 の LongitudinalExamDto）を保存した結果と受検者の文書から作る。scores は保存値のまま */
export async function longitudinalExamOf(resultId: string): Promise<LongitudinalExamDto> {
  const result = await resultDocOf(resultId);
  const respondent = await getDocForTest<RespondentDoc>(
    COLLECTIONS.respondents,
    result.respondentId,
  );
  if (!respondent) throw new Error(`respondents/${result.respondentId} がありません`);
  return {
    resultId,
    submittedAt: (result.submittedAt as Timestamp).toDate().toISOString(),
    reliability: result.reliability,
    occupationLabel: getOccupationLabel(respondent.occupationCode),
    respondentName: respondent.name,
    scores: {
      traits: result.traits,
      risks: result.risks,
      compatibility: result.compatibility,
      socialStyles: result.socialStyles,
    },
  };
}

/** 再受験リンク（11-7 §2.8・§3.5.1。{NEXT_PUBLIC_APP_BASE_URL}/exam?q={組織}&p=executives&prev={結果}） */
export function reexamLinkOf(organizationId: string, resultId: string): string {
  return `${process.env.NEXT_PUBLIC_APP_BASE_URL}/exam?q=${encodeURIComponent(organizationId)}&p=executives&prev=${encodeURIComponent(resultId)}`;
}

/** 呼ぶたびに変わる基準時刻（generatedAt）を除いた links。generatedAt は ISO 8601 の文字であることだけを確かめる */
export function stableLinks(
  links: LongitudinalLinksDto,
): Omit<LongitudinalLinksDto, "generatedAt"> {
  const { generatedAt, ...rest } = links;
  expect(new Date(generatedAt).toISOString()).toBe(generatedAt);
  return rest;
}
