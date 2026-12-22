// 組織（02 §3.1、§8.3）
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import type { Precondition, WriteBatch } from "firebase-admin/firestore";

import { addAuditLogToBatch } from "./audit-logs-repository";
import { issueInviteToken } from "@/lib/auth/invite-token";
import type { RequestMeta } from "@/lib/auth/claims";
import { COLLECTIONS, db, organizationsRef, rawCollection } from "@/lib/db/collections";
import type { Organization } from "@/lib/db/domain";
import { RepositoryError } from "@/lib/db/errors";
import { fromSnapshot, toOrganization } from "@/lib/db/mappers/documents";
import { organizationCreateSchema } from "@/lib/db/schemas/organization";
import { validateForWrite } from "@/lib/db/schemas/validate";
import type { AuditDetails } from "@/lib/db/types";

export interface CreateOrganizationInput {
  readonly name: string;
  readonly code: string | null;
  readonly customerNumber: string | null;
}
export interface CreatedOrganization {
  readonly organizationId: string;
  readonly inviteToken: string; // 平文。organizations.inviteToken にも保存する（K-30。11-8 §3.2）
}

/**
 * 組織を作成し、初回の招待トークンを発行する（平文・ハッシュ・発行日時を同じ create で書く。11-8 §3.2）。
 * auditLogs に organization.create（actorKind: system）
 */
export async function createOrganization(
  input: CreateOrganizationInput,
): Promise<CreatedOrganization> {
  const ref = rawCollection(COLLECTIONS.organizations).doc();
  const invite = issueInviteToken();
  const data = validateForWrite(
    organizationCreateSchema,
    {
      name: input.name,
      code: input.code,
      customerNumber: input.customerNumber,
      inviteToken: invite.token,
      inviteTokenHash: invite.tokenHash,
      inviteTokenIssuedAt: Timestamp.now(),
      deletedAt: null,
    },
    "organizations",
  );
  const batch = db().batch();
  batch.create(ref, {
    ...data,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  addAuditLogToBatch(batch, {
    organizationId: ref.id,
    actorKind: "system",
    actorUid: null,
    actorRole: null,
    action: "organization.create",
    targetCollection: COLLECTIONS.organizations,
    targetId: ref.id,
    details: { hasCode: input.code !== null, hasCustomerNumber: input.customerNumber !== null },
    ipAddress: null,
    userAgent: null,
  });
  await batch.commit();
  return { organizationId: ref.id, inviteToken: invite.token };
}

/** deletedAt == null の組織を返す。無ければ null */
export async function getOrganization(organizationId: string): Promise<Organization | null> {
  const org = fromSnapshot(await organizationsRef().doc(organizationId).get(), toOrganization);
  return org && org.deletedAt === null ? org : null;
}

/** 招待トークン（平文）のハッシュで組織を引く。無効・削除済みなら null（Q9。平文のフィールドは条件に使わない） */
export async function findOrganizationByInviteTokenHash(
  inviteTokenHash: string,
): Promise<Organization | null> {
  const snapshot = await organizationsRef()
    .where("inviteTokenHash", "==", inviteTokenHash)
    .where("deletedAt", "==", null)
    .limit(1)
    .get();
  const doc = snapshot.docs[0];
  return doc ? toOrganization(doc.id, doc.data()) : null;
}

export interface RotateInviteTokenInput {
  readonly organizationId: string;
  readonly actor:
    | { readonly kind: "admin"; readonly uid: string; readonly role: "owner" | "super_admin" }
    | { readonly kind: "system" };
  readonly meta: RequestMeta | null;
}

export interface RotatedInviteToken {
  readonly inviteToken: string; // 平文。organizations.inviteToken にも保存する（K-30。11-8 §3.2）
  readonly issuedAt: Date;
}

export interface AddInviteTokenRotationInput extends RotateInviteTokenInput {
  /** 監査ログの details（平文を入れない） */
  readonly details: AuditDetails;
  /** 組織の文書の更新の前提条件。渡さなければ、文書があることだけ（update の既定） */
  readonly precondition?: Precondition;
}

/**
 * 新しいトークンを生成し、inviteToken（平文）・inviteTokenHash・inviteTokenIssuedAt の更新と、監査ログ
 * organization.rotate_invite_token を、渡されたバッチに積む（2 書き込み。commit は呼び出し元。K-30。11-8 §3.2）。平文を返す。
 * リンクの作り直し（rotateInviteToken）と、平文の無い M7 より前の組織の移行（scripts/backfill-m7.ts。11-8 §3.5）が使う。
 * 招待トークンの平文を書くのは、この関数と createOrganization だけ（02 §10 の I-12）
 */
export function addInviteTokenRotation(
  batch: WriteBatch,
  input: AddInviteTokenRotationInput,
): RotatedInviteToken {
  const invite = issueInviteToken();
  const issuedAt = Timestamp.now();
  batch.update(
    rawCollection(COLLECTIONS.organizations).doc(input.organizationId),
    {
      inviteToken: invite.token,
      inviteTokenHash: invite.tokenHash,
      inviteTokenIssuedAt: issuedAt,
      updatedAt: FieldValue.serverTimestamp(),
    },
    input.precondition ?? { exists: true },
  );
  addAuditLogToBatch(batch, {
    organizationId: input.organizationId,
    actorKind: input.actor.kind,
    actorUid: input.actor.kind === "admin" ? input.actor.uid : null,
    actorRole: input.actor.kind === "admin" ? input.actor.role : null,
    action: "organization.rotate_invite_token",
    targetCollection: COLLECTIONS.organizations,
    targetId: input.organizationId,
    details: input.details,
    ipAddress: input.meta?.ipAddress ?? null,
    userAgent: input.meta?.userAgent ?? null,
  });
  return { inviteToken: invite.token, issuedAt: issuedAt.toDate() };
}

/** リンクの作り直し（11-8 §3.9）。平文・ハッシュ・発行日時と監査ログを 1 つのバッチで書き（details は空）、平文を返す */
export async function rotateInviteToken(
  input: RotateInviteTokenInput,
): Promise<RotatedInviteToken> {
  const org = await getOrganization(input.organizationId);
  if (!org) throw new RepositoryError("ORGANIZATION_NOT_FOUND", "組織が見つかりません");
  const batch = db().batch();
  const rotated = addInviteTokenRotation(batch, {
    organizationId: org.id,
    actor: input.actor,
    meta: input.meta,
    details: {},
  });
  await batch.commit();
  return rotated;
}
