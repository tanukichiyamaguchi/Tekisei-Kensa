// M-03 新しいパスワードの設定（11-8 §2.13.3）。今の本番では、再設定のメールのリンクは Firebase の画面で開く（アクション URL を変えられない
// ため。11-8 §2.13.2）。変えられるようになったら、リンクが ?mode=resetPassword&oobCode=… を付けて、この画面を開く。コードが無ければ、
// NewPasswordForm が案内（T-23）と「ログイン画面へ」を出す。ログイン済みでも、ほかの画面へ移さない（アカウント画面から送ったリンクを開くため）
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
