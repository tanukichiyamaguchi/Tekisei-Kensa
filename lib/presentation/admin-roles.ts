// 役割の表示名（06 §10.1、11-8 §2.9.5・§2.15）。Client Component から使うため lib/presentation に置き、lib/auth/admin-role.ts はこれを
// 再エクスポートする。owner の「責任者」は、参照元の「院長」の置き換え（K-19。11-8 §0.5 の 4。依頼主に確認いただいた。11 総論 7.2 の 30）
import type { AdminRole } from "@/lib/db/types";

export const ADMIN_ROLE_LABELS: Readonly<Record<AdminRole, string>> = {
  owner: "責任者",
  admin: "管理者",
  super_admin: "スーパーアドミン",
} as const;
