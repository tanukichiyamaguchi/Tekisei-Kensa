// 組織単位の停止の判定（11-8 §2.7.1・§3.6、K-39 Q-23）。純関数（Firestore への I/O なし。lib/db の型にも依存しない）
//
// - 組織に有効な責任者（同じ organizationId・役割 owner・deletedAt が null）が 1 人以上いて、その全員が停止なら、責任者以外の
//   管理者（admin・super_admin）を 403 ADMIN_SUSPENDED にする（判定するのは lib/auth/admin-context.ts の手順 5）
// - 有効な責任者が 0 人の組織は止めない（11-8 §2.7.1 の 2。アプリは責任者を複数持てるため「全員が停止」で判定する）
// - 停止中の責任者も有効な責任者に数える（listActiveOwners は停止中の責任者も返す）

/** 組織の有効な責任者（listActiveOwners の結果）が 1 人以上いて、その全員が停止なら真。空なら偽 */
export function isSuspendedByOwners(owners: readonly { readonly isSuspended: boolean }[]): boolean {
  return owners.length > 0 && owners.every((o) => o.isSuspended);
}
