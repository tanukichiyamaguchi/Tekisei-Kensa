// M-02 管理者追加の登録（11-8 §2.12.1）。URL は /admin/signup?q={招待トークン}。有効なセッション Cookie があれば /admin へ移る。招待トークンは、
// 開いたときには組織を引いて確かめない（形だけを見て渡す。無い・形が違うときは null）。確かめるのは「登録する」を押したとき
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AuthLayout } from "@/components/admin/auth/AuthLayout";
import { SignupForm } from "@/components/admin/auth/SignupForm";
import { sessionCookieName, verifyAdminSessionCookie } from "@/lib/auth/session-cookie";
import { inviteTokenFromParam } from "@/lib/presentation/auth-rules";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SignupPage({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}) {
  const params = await searchParams;
  const cookie = (await cookies()).get(sessionCookieName())?.value;
  if (cookie && (await verifyAdminSessionCookie(cookie))) redirect("/admin");
  return (
    <AuthLayout>
      <SignupForm inviteToken={inviteTokenFromParam(params.q)} />
    </AuthLayout>
  );
}
