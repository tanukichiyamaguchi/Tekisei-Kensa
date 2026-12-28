"use client";
// 管理画面の失敗の画面。ページの描画で例外が出たとき（Firestore が読めないなどのサーバの一時的な失敗と、画面の部品の例外）に、
// app/(admin)/admin/error.tsx がページの代わりに描く。出すのは見出しと 1 文だけで、エラーの中身（message・digest）は出さない。見た目は、
// 見つからない画面（結果詳細の not-found.tsx）と同じ .admin-unavailable。
// サイドメニューのある画面では、枠（AdminShell）を残す（ほかの画面へ移れるように）。Next.js は、例外を投げたページを枠ごと捨てるので、枠は
// ここで描き直す（折りたたんだ形は残る）。結果詳細も、回答一覧へ戻れるように、サイドメニューのある枠で出す。認証の画面と印刷用ページには
// 枠を出さない。
// 直ったあとは、サイドメニューとブラウザの「戻る」だけで開けるようにする。Next.js は、パスが変わるまで失敗を忘れず、前の失敗を使い回す
// こともあるので、次の 2 つをここで補う:
//   - 今の画面の項目で同じ URL を開き直したら、失敗を忘れて、届いた新しい応答で描き直す（ReopenWatcher）
//   - 前に出したものと同じ例外がもう一度来たら、ページごと読み込み直す（shownErrors）
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";

import { AdminShell } from "./AdminShell";
import { AdminPageLoader } from "./shell/AdminPageLoader";
import { useNavigationPending } from "./shell/navigation-pending";
import { ADMIN_NAV_ITEMS, type AdminNavKey } from "@/lib/presentation/admin-navigation";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";

/** 失敗した画面の、サイドメニューの項目（結果詳細は "results"）。枠を出さない画面（認証の画面・印刷用ページ）は null */
export function navKeyOfPath(pathname: string): AdminNavKey | null {
  if (/^\/admin\/results\/[^/]+$/.test(pathname)) return "results";
  return ADMIN_NAV_ITEMS.find((item) => item.href === pathname)?.key ?? null;
}

/**
 * 画面に出したことのある例外（ページを読み込み直すと空になる）。同じ例外がもう一度来るのは、前の失敗が使い回されたとき: ブラウザの「戻る」「進む」
 * で来たとき（前に届いた失敗の応答）と、画面の部品のファイル（JS）が読めなかったとき（Next.js は、読めなかったファイルを取り直さない）
 */
const shownErrors = new WeakSet<Error>();

/**
 * 前の失敗の使い回しなら、ページごと読み込み直して true を返す（読み込み直したページで失敗しても、別の例外なので、もう一度は読み込み直さない）。
 * 例外が出るたびに、画面の部品は初めから作り直されるので、初めの描画で 1 度だけ見分ける
 */
export function useReloadIfReused(error: unknown): boolean {
  const [reused] = useState(() => error instanceof Error && shownErrors.has(error));
  useEffect(() => {
    if (reused) window.location.reload();
    else if (error instanceof Error) shownErrors.add(error);
  }, [error, reused]);
  return reused;
}

/** 枠の中で、画面を移る間が終わったのに、この画面が残っているとき（同じ URL を開き直したとき）に知らせる */
function ReopenWatcher({ onReopened }: { readonly onReopened: () => void }) {
  const navigating = useNavigationPending();
  const wasNavigating = useRef(false);
  useLayoutEffect(() => {
    if (wasNavigating.current && !navigating) onReopened();
    wasNavigating.current = navigating;
  }, [navigating, onReopened]);
  return null;
}

export function AdminErrorScreen({
  error,
  reset,
}: {
  /** 画面には出さない（前に出した例外かを見分けるだけ） */
  readonly error: unknown;
  /** 失敗を忘れて、今ある応答で描き直す（Next.js の error.tsx の props） */
  readonly reset: () => void;
}) {
  const pathname = usePathname();
  const current = navKeyOfPath(pathname);
  const reloading = useReloadIfReused(error);
  const [resetting, startResetting] = useTransition();
  // 読み込み直しと描き直しを待つ間は、前の失敗の文の代わりに、画面を移る間と同じ読み込み中の表示を出す
  const content =
    reloading || resetting ? (
      <AdminPageLoader />
    ) : (
      <div className="admin-unavailable" role="alert">
        <h1>{ADMIN_TEXTS.unexpectedErrorTitle}</h1>
        <p>{ADMIN_TEXTS.unexpectedErrorBody}</p>
      </div>
    );
  if (current === null) {
    // 印刷用ページでは、書体を読み込まない字で描く。PDF の作成は、通信が静まるのを待ってから、HTTP の状態で失敗と見分ける
    // （lib/pdf/render-result-pdf.ts）ので、この画面を出してから書体を読み始めると、失敗と分かるのが遅れる
    const style = pathname.endsWith("/print") ? { fontFamily: "sans-serif" } : undefined;
    return <main style={style}>{content}</main>;
  }
  return (
    <AdminShell current={current}>
      <ReopenWatcher onReopened={() => startResetting(reset)} />
      {content}
    </AdminShell>
  );
}
