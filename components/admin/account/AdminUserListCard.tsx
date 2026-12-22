"use client";
// アカウント画面の管理者一覧（11-8 §2.9.5。責任者の権限だけ。アプリの追加 = 06 D06-20 を残したもの。K-20 (2)。見た目は別表C の 2）。
// 回答リンクのカードと同じ見た目のカードに、お名前・メールアドレス・役割・状態・登録日の表を出す（データは listAdminUsers。サーバの描画で
// 渡す）。カードの幅に収まらない表は、カードの中の入れ物で横にスクロールする。中に焦点を受ける部品が無いので、入れ物がはみ出して動くとき
// だけ焦点を受ける（tabIndex 0・role="region"・見出しと同じ読み上げ名。利用履歴の表と同じ。axe の scrollable-region-focusable は動く入れ物
// だけを見る。11 総論 8.5）。外側のカードは、回答リンクのカードと同じ div にする（section に名前を付けると、同じ名前の領域が二重になる）
import { useEffect, useRef, useState } from "react";

import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { ADMIN_ROLE_LABELS } from "@/lib/presentation/admin-roles";
import { formatDateTime } from "@/lib/presentation/format-datetime";
import type { AdminUserListDto } from "@/lib/services/dto/admin";

export function AdminUserListCard({ list }: { readonly list: AdminUserListDto }) {
  const { adminsTitle, adminsLead, adminColumns, adminStates } = ACCOUNT_TEXTS;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);

  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const check = () => setScrollable(box.scrollWidth > box.clientWidth);
    check();
    if (typeof ResizeObserver === "undefined") return;
    // 入れ物の幅（画面の幅・サイドメニューの形）と、表の幅（読み直しで変わったお名前など）
    const observer = new ResizeObserver(check);
    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="acc-card acc-admins">
      <h2>{adminsTitle}</h2>
      <p className="acc-d">{adminsLead}</p>
      <div
        ref={scrollRef}
        className="acc-admins__scroll"
        {...(scrollable ? { tabIndex: 0, role: "region", "aria-label": adminsTitle } : {})}
      >
        <table data-testid="admin-user-table">
          <thead>
            <tr>
              {adminColumns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.items.map((user) => (
              <tr key={user.adminUserId}>
                <td>{user.name}</td>
                <td>{user.email ?? "—"}</td>
                <td>{ADMIN_ROLE_LABELS[user.role]}</td>
                <td>{user.isSuspended ? adminStates.suspended : adminStates.active}</td>
                <td>{formatDateTime(user.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
