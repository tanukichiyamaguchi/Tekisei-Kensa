// 認証済みページ（回答一覧・組織内分類・在籍・退職・アカウント・結果詳細）の共通の描き方（11-8 §2.1.2、06 §1.3）。Server Component から呼ぶ。
// 認可（requireAdminFromCookies → getMe。組織単位の停止を含む。11-8 §3.6）は Suspense の外で先に済ませ、ApiError を画面の振る舞いに
// 変える: 401 → ログイン画面へ（今のまま。本文を流し始める前の転送）、403（ADMIN_SUSPENDED・ADMIN_NOT_REGISTERED）→ 利用停止の表示
// （11-8 §2.7.2。枠を描かない）。通ったら、枠（AdminShell）の本文の入れ物の中に Suspense（代わりの表示は読み込み中の表示
// AdminPageLoader。11-8 §2.6）を置き、本文は Suspense の中の async の部品（AdminPageBody）が render を待って描く（本文ができるまで
// ローダーを出す）。本文の notFound()（結果詳細の E-02）は Suspense の中で投げるので、HTTP の状態は 200 になる（11-8 §2.1.2）。
// 新機能のお知らせ（AnnouncementGate。11-8 §2.8）は、AdminPageBody が本文の後ろに描き、本文ができてから開く。標準の枠と結果詳細の枠の
// どちらでも出し、利用停止の表示・認証の画面・印刷用ページ・見つからない画面には出ない（11-8 §2.8.1）
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { AdminShell, type AdminFrame, type AdminNavKey, type AdminPadding } from "./AdminShell";
import { AdminSuspended } from "./AdminSuspended";
import { AnnouncementGate } from "./announcements/AnnouncementGate";
import { AdminPageLoader } from "./shell/AdminPageLoader";
import { requireAdminFromCookies, type AdminContext } from "@/lib/auth/admin-context";
import { loginPath } from "@/lib/presentation/admin-navigation";
import { getMe } from "@/lib/services/admin-account";
import type { MeDto } from "@/lib/services/dto/admin";
import { ApiError } from "@/lib/services/errors";

type Resolved =
  | { readonly kind: "ok"; readonly ctx: AdminContext; readonly me: MeDto }
  | { readonly kind: "login" }
  | { readonly kind: "suspended" };

/** ページの本文を描く関数（各ページの page.tsx が渡す） */
type RenderBody = (ctx: AdminContext, me: MeDto) => Promise<ReactNode> | ReactNode;

async function resolve(): Promise<Resolved> {
  try {
    const ctx = await requireAdminFromCookies();
    return { kind: "ok", ctx, me: await getMe(ctx) };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { kind: "login" };
    if (
      error instanceof ApiError &&
      (error.code === "ADMIN_SUSPENDED" || error.code === "ADMIN_NOT_REGISTERED")
    ) {
      return { kind: "suspended" };
    }
    throw error;
  }
}

/**
 * 本文と、その後ろのお知らせ（Suspense の中で render を待つ async の Server Component。待つ間は Suspense の代わりの表示が出る）。お知らせは、
 * 本文を待ってから、ここで描く。Suspense の中に本文と並べて置くと、本文を待つ間にお知らせの HTML だけが先に届き、本文が notFound() を投げた
 * ときに、見つからない画面の中に、隠れた要素として残る
 */
async function AdminPageBody(props: {
  readonly render: RenderBody;
  readonly ctx: AdminContext;
  readonly me: MeDto;
}): Promise<ReactNode> {
  const body = await props.render(props.ctx, props.me);
  return (
    <>
      {body}
      <AnnouncementGate pending={props.me.pendingAnnouncements} />
    </>
  );
}

/**
 * 認可を通してから本文を描画する。path は 401 のときのログイン後の戻り先（クエリを含む）。current はサイドメニューで選ばれている
 * 項目（結果詳細は "results"）。frame は枠の種類（省くと "default"。結果詳細は "detail" でサイドメニューと上の帯を描かない。11-4 §2.1・
 * §3.6）、padding は本文の入れ物の余白（省くと "default"。組織内分類・在籍・退職は "classification"、アカウントは "account"。11-8 §2.4）
 */
export async function renderAdminPage(options: {
  readonly path: string;
  readonly current: AdminNavKey;
  readonly frame?: AdminFrame;
  readonly padding?: AdminPadding;
  readonly render: RenderBody;
}): Promise<ReactNode> {
  const resolved = await resolve();
  // redirect() は例外で遷移するため try の外で呼ぶ
  if (resolved.kind === "login") redirect(loginPath(options.path));
  if (resolved.kind === "suspended") return <AdminSuspended />;
  return (
    <AdminShell
      current={options.current}
      frame={options.frame ?? "default"}
      padding={options.padding ?? "default"}
    >
      <Suspense fallback={<AdminPageLoader />}>
        <AdminPageBody render={options.render} ctx={resolved.ctx} me={resolved.me} />
      </Suspense>
    </AdminShell>
  );
}
