// M-01 ログイン（11-8 §2.11.1）。有効なセッション Cookie があれば /admin（または next）へ移る。reset=1（新しいパスワードを設定したあと）は、
// LoginForm が開いたときに今の URL から読む
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AuthLayout } from "@/components/admin/auth/AuthLayout";
import { LoginForm } from "@/components/admin/auth/LoginForm";
import { sessionCookieName, verifyAdminSessionCookie } from "@/lib/auth/session-cookie";
import { safeNextPath } from "@/lib/presentation/admin-navigation";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const single = (v: string | string[] | undefined): string | undefined =>
  Array.isArray(v) ? undefined : v;

export default async function LoginPage({ searchParams }: { readonly searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(single(params.next));
  const cookie = (await cookies()).get(sessionCookieName())?.value;
  if (cookie && (await verifyAdminSessionCookie(cookie))) redirect(next);
  return (
    <AuthLayout>
      <LoginForm next={next} />
    </AuthLayout>
  );
}
