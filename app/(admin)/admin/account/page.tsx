// M-07 アカウント（06 §3.7）。管理者一覧は owner / super_admin のときだけ Server Component で取得する。本文の入れ物の余白は "account"
// （画面の幅 700px 未満の余白が 16px。11-8 §2.4）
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
