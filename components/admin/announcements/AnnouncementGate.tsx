"use client";
// 新機能のお知らせを 1 つずつ出す部品（11-8 §2.8.1・§2.8.2。K-35）。renderAdminPage が、管理画面の本文の後ろに置く。pending は、ログインしている
// 本人がまだ閉じていないお知らせのキー（出す順。MeDto.pendingAnnouncements。どれを出すかはサーバが決める）。先頭から、このタブで閉じて
// いない最初の 1 つだけを開き、「閉じる」で次を開く（参照元: 未読のものを同時に開いて重なる／アプリ: 1 つずつ（K-20 (3)））。最後の 1 つか
// どうかも渡す（閉じると、次のお知らせでなく、下の画面に戻る）。
//   - 閉じたお知らせは、この部品の状態と announcement-state（画面を移っても残る）の両方に、キーで覚える。何番目かで覚えないので、画面の
//     読み直し（router.refresh()）で pending が短くなっても、次のお知らせを飛ばさず、閉じたものも出し直さない
//   - 既読の保存（dismissAnnouncement）は、閉じるたびに、そのキーで 1 回だけ呼ぶ。応答を待たずに次を開き、失敗しても知らせない（保存されて
//     いなければ、次にページを読み込んだときに同じお知らせが出る）。ログインが切れていたときなどの画面の移動は adminFetch がする
import { useState } from "react";

import { closedAnnouncements, rememberClosedAnnouncement } from "./announcement-state";
import { AnnouncementDialog } from "./AnnouncementDialog";
import { ANNOUNCEMENTS, type AnnouncementKey } from "@/lib/presentation/announcements";
import { dismissAnnouncement } from "@/lib/utils/admin-api";

export function AnnouncementGate({ pending }: { readonly pending: readonly AnnouncementKey[] }) {
  // 始まりの値は、前の画面までに閉じたキー（サーバの描画と、ページを読み込んだ直後は空なので、描画は食い違わない）
  const [closed, setClosed] = useState(closedAnnouncements);
  const [current, next] = pending.filter((key) => !closed.has(key));
  if (current === undefined) return null;
  return (
    <AnnouncementDialog
      key={current}
      content={ANNOUNCEMENTS[current]}
      last={next === undefined}
      onClose={() => {
        setClosed(rememberClosedAnnouncement(current));
        void dismissAnnouncement(current).catch(() => undefined);
      }}
    />
  );
}
