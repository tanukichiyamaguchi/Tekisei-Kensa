"use client";
// M-07 アカウント（11-8 §2.9。misc-09〜15。見た目は別表C）。初期データは Server Component（app/(admin)/admin/account/page.tsx）が getMe と
// listAdminUsers で取得して渡す。根の .acc-page に、次の 2 つの部を縦に並べる。
//   - 見出しの部 .acc-root: 見出し 1 と説明、回答リンクのカード 3 枚（AccountLinkCards）、管理者一覧（AdminUserListCard。責任者の権限だけ）、
//     見出し 2「ログイン情報」と説明
//   - ログイン情報の部 .acc-profile: お名前とメールアドレス（ProfileCard）、メールアドレスとパスワードの変更（CredentialCard）、「ログアウト」
// 2 つのポップアップ（作り直しの確認・パスワード再設定）は、.acc-root の外、.acc-page の直下に置く（.acc-root の中では、別表C の 1 の
// .acc-root * が箱の余白を消す）。役割の表示は出さない（参照元どおり。§2.9.1）。
// リンクの作り直し（§2.9.4。責任者の権限だけ）: 成功したら、欄を新しいリンクにし、ポップアップを閉じ（焦点は「リンクを作り直す」へ戻る）、
// 閉じてから通知を出す。失敗は、ポップアップを開いたままエラーの通知。応答だけが届かず、サーバでは済んでいることがあるので、済んだか
// 分からない失敗では、今のリンクを読んで欄に入れる（使えなくなったリンクを、欄に残してコピーさせない）。
// 作り直しとお名前の保存が成功したら、画面を読み直す（router.refresh。リンクと、管理者一覧の自分の行が今の値になる）。お名前の保存が画面を
// 離れたあとに終わったときは、次に開いた画面が読み直す（ProfileCard。離れた先の画面は読み直さない）
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { AccountLinkCards } from "./AccountLinkCards";
import { AdminUserListCard } from "./AdminUserListCard";
import { CredentialCard } from "./CredentialCard";
import { ProfileCard } from "./ProfileCard";
import { RotateInviteDialog } from "./RotateInviteDialog";
import { PasswordResetDialog } from "@/components/admin/auth/PasswordResetDialog";
import { LogoutButton } from "@/components/admin/LogoutButton";
import { useToast } from "@/components/ui/Toast";
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import type { AdminUserListDto, MeDto } from "@/lib/services/dto/admin";
import { AdminApiError, fetchMe, isUnknownOutcome, rotateInviteToken } from "@/lib/utils/admin-api";

export function AccountPage({
  me,
  adminUsers,
}: {
  readonly me: MeDto;
  /** 責任者の権限（owner・super_admin）のときだけ */
  readonly adminUsers: AdminUserListDto | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const canManage = me.role === "owner" || me.role === "super_admin";
  const refresh = () => router.refresh();

  // ---- 管理者を追加するリンクと、その作り直し
  const [adminInvite, setAdminInvite] = useState(me.links.adminInvite);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [rotating, setRotating] = useState(false);
  const rotated = useRef(false);
  /** 作り直しを頼んだ回数 */
  const rotations = useRef(0);

  // 読み直しでリンクが変わったら、その値にする（ほかの責任者が作り直していたら、そのリンク）
  useEffect(() => {
    setAdminInvite(me.links.adminInvite);
  }, [me.links.adminInvite]);

  // 作り直しの成功の通知は、ポップアップが閉じてから出す（子のポップアップの効果のあとに動く）。開いている間に出すと、通知は閉じかけの
  // ポップアップの中に描かれ、閉じたあとで元の場所に描き直される（Toast）
  useEffect(() => {
    if (confirmOpen || !rotated.current) return;
    rotated.current = false;
    toast.show(ACCOUNT_TEXTS.rotated);
  }, [confirmOpen, toast]);

  /** 済んだか分からない失敗のあと: 欄を今のリンクにする。読めないときと、待つ間にもう一度作り直したときは、何もしない */
  async function rereadInvite(rotation: number) {
    const now = await fetchMe().catch(() => null);
    if (now !== null && rotations.current === rotation) setAdminInvite(now.links.adminInvite);
  }

  async function rotate() {
    if (rotating) return;
    rotations.current += 1;
    setRotating(true);
    try {
      const { adminInvite: link } = await rotateInviteToken();
      setAdminInvite(link);
      rotated.current = true;
      setConfirmOpen(false);
      refresh();
    } catch (error) {
      toast.show(
        error instanceof AdminApiError ? error.message : ADMIN_TEXTS.networkError,
        "error",
      );
      if (isUnknownOutcome(error)) void rereadInvite(rotations.current);
    } finally {
      setRotating(false);
    }
  }

  // ---- パスワードの「変更する」（再設定のポップアップ）
  const [resetOpen, setResetOpen] = useState(false);

  return (
    <div className="acc-page">
      <div className="acc-root">
        <div className="acc-ph">
          <h1>{ACCOUNT_TEXTS.title}</h1>
          <p>{ACCOUNT_TEXTS.lead}</p>
        </div>
        <AccountLinkCards
          links={{
            applicant: me.links.applicant,
            executive: me.links.executive,
            adminInvite,
          }}
          canRotate={canManage}
          onRotate={() => setConfirmOpen(true)}
        />
        {canManage && adminUsers ? <AdminUserListCard list={adminUsers} /> : null}
        <h2 className="acc-sec">{ACCOUNT_TEXTS.profileTitle}</h2>
        <p className="acc-sd">{ACCOUNT_TEXTS.profileLead}</p>
      </div>
      <div className="acc-profile">
        <ProfileCard name={me.name} email={me.email} onSaved={refresh} />
        <CredentialCard email={me.email} onChangePassword={() => setResetOpen(true)} />
        <LogoutButton className="acc-logout" />
      </div>
      {canManage ? (
        <RotateInviteDialog
          open={confirmOpen}
          busy={rotating}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => void rotate()}
        />
      ) : null}
      <PasswordResetDialog
        open={resetOpen}
        initialEmail={me.email ?? ""}
        onClose={() => setResetOpen(false)}
      />
    </div>
  );
}
