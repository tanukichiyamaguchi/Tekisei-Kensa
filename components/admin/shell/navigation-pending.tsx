"use client";
// 画面を移る間の読み込み中の表示（11-8 §2.6・§2.3.7 の 1.2 版）。renderAdminPage の本文の Suspense の代わりの表示（AdminPageLoader）は、
// 移った先の画面の応答のうち枠の部分が届いてからしか出ない（押してから応答の始めが届くまでと、そのタブで初めて開く画面の JS が届くまで
// は前の画面のまま。今の画面の項目で同じ URL を開き直すときは、もう中身を出している Suspense が代わりの表示を出さない）。そこで、枠の中
// から画面を移る操作を、Next.js の遷移が終わるまで「移る間」として枠に知らせ、枠の根（AdminShellRoot の NavigationPendingProvider）が
// その間だけ AdminPageLoader を重ねる。
//   - リンク（AdminNavLink）: next/link の中に置いた部品が useLinkStatus の pending（押してから履歴が変わるまで真）を知らせる。Ctrl・⌘ を
//     押したクリックで新しいタブに開くときは、クライアントの遷移にならないので知らせない
//   - router.push（useAdminNavigate）: useTransition の中で push し、遷移が終わるまでの isPending を知らせる
// 別の画面へ移ると、枠ごと作り直されて移った先の画面の Suspense の代わりの表示（同じ AdminPageLoader）に替わり、同じ URL では新しい中身に
// 替わった時に消える（遷移が終わると真でなくなる）。ただし、Next.js が移るときの RSC の取得に失敗してブラウザの読み込みに切り替える遷移
// （通信の失敗・版の食い違いほか）は、ページが替わるまで終わらないので、それまで出たままになる（その読み込みを利用者が止めると、読み込み
// 直す・戻る・ほかの画面へ移るまで残る）。枠の外（認証の画面・印刷用ページ・見つからない画面・利用停止の表示）と、枠を描かない単体
// テストでは、知らせても何もしない（既定の値）。router.refresh・比較組織の URL の書き換え（router.replace）は画面を移る操作ではないので、
// ここを通さない
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from "react";

import { AdminPageLoader } from "./AdminPageLoader";

interface NavigationPendingValue {
  /** 枠の中で画面を移る間か */
  readonly pending: boolean;
  /** 移る間の始まり（on が真）と終わり（偽）を知らせる（id は知らせる部品ごと） */
  readonly report: (id: symbol, on: boolean) => void;
}

const IDLE: NavigationPendingValue = { pending: false, report: () => undefined };

const NavigationPendingContext = createContext<NavigationPendingValue>(IDLE);

/**
 * 枠の根に置く。移る間（知らせている部品が 1 つでもある間）は、children の後ろに読み込み中の表示を重ねる（画面に固定・重なり 900。
 * 別表A の 10）
 */
export function NavigationPendingProvider(props: { readonly children: ReactNode }) {
  const [active, setActive] = useState<ReadonlySet<symbol>>(() => new Set());
  const report = useCallback((id: symbol, on: boolean) => {
    setActive((current) => {
      if (current.has(id) === on) return current;
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const pending = active.size > 0;
  const value = useMemo(() => ({ pending, report }), [pending, report]);
  return (
    <NavigationPendingContext.Provider value={value}>
      {props.children}
      {pending ? <AdminPageLoader /> : null}
    </NavigationPendingContext.Provider>
  );
}

/**
 * 枠の中で画面を移る間か（重ねて出すメニューは、開いたまま移るので、メニューの中にも読み込み中の表示を出す。§2.3.5。サイドメニューは、
 * その間ツールチップを出さない。§2.3.6）
 */
export function useNavigationPending(): boolean {
  return useContext(NavigationPendingContext).pending;
}

/** pending が真の間を、移る間として枠に知らせる（偽になったときと部品が外れたときに終わりを知らせる） */
function useReportPending(pending: boolean): void {
  const { report } = useContext(NavigationPendingContext);
  const [id] = useState(() => Symbol("navigation"));
  useEffect(() => {
    if (!pending) return;
    report(id, true);
    return () => report(id, false);
  }, [pending, report, id]);
}

/** next/link の中に置き、そのリンクの遷移の pending を知らせる（描くものは無い） */
function LinkPendingReporter() {
  useReportPending(useLinkStatus().pending);
  return null;
}

/** 管理画面の中の画面へ移るリンク（next/link と同じ props）。移る間は読み込み中の表示を出す */
export function AdminNavLink(props: ComponentProps<typeof Link>) {
  const { children, ...rest } = props;
  return (
    <Link {...rest}>
      {children}
      <LinkPendingReporter />
    </Link>
  );
}

/** 管理画面の中の画面へ router.push で移る関数を返す（a の要素を使わない部品）。移る間は読み込み中の表示を出す */
export function useAdminNavigate(): (href: string) => void {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useReportPending(pending);
  return useCallback(
    (href: string) => {
      startTransition(() => {
        router.push(href);
      });
    },
    [router],
  );
}
