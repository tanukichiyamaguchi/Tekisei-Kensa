// M-03 新しいパスワードの設定（11-8 §2.13.3）。再設定のメールのリンクは ?mode=resetPassword&oobCode=…。コードが無ければ、NewPasswordForm が
// 案内（T-23）と「ログイン画面へ」を出す。ログイン済みでも、ほかの画面へ移さない（アカウント画面から送ったリンクを開くため）
import { AuthLayout } from "@/components/admin/auth/AuthLayout";
import { NewPasswordForm } from "@/components/admin/auth/NewPasswordForm";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function PasswordResetPage({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}) {
  const params = await searchParams;
  const oobCode =
    params.mode === "resetPassword" && typeof params.oobCode === "string" && params.oobCode !== ""
      ? params.oobCode
      : null;
  return (
    <AuthLayout>
      <NewPasswordForm oobCode={oobCode} />
    </AuthLayout>
  );
}
