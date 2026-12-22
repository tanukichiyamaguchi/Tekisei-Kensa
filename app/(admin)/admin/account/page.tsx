// M-07 アカウント（11-8 §2.9）。管理者一覧は責任者の権限（owner / super_admin）のときだけ Server Component で取得する（§2.9.5）。本文の
// 入れ物の余白は "account"（画面の幅 700px 未満の余白が 16px。11-8 §2.4）
import { renderAdminPage } from "@/components/admin/admin-page";
import { AccountPage } from "@/components/admin/account/AccountPage";
import { canManageOrganization } from "@/lib/auth/claims";
import { listAdminUsers } from "@/lib/services/admin-account";

export default async function AccountRoute() {
  return renderAdminPage({
    path: "/admin/account",
    current: "account",
    padding: "account",
    render: async (ctx, me) => {
      const adminUsers = canManageOrganization(ctx.role) ? await listAdminUsers(ctx) : null;
      return <AccountPage me={me} adminUsers={adminUsers} />;
    },
  });
}
