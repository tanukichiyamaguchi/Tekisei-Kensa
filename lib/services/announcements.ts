// 新機能のお知らせ（11-8 §2.8・§3.10・§3.14。10 K-35）。出すお知らせはサーバが決め、GET /me と管理画面のページに、まだ閉じていない
// キーを MeDto.pendingAnnouncements（11-8 §3.7）で渡す。既読は、ログインしている本人の adminUsers の文書だけを読み書きする
// （読むのは認可のときに読んだ ctx.dismissedAnnouncements で、文書を読み直さない。書くのは ctx.uid の文書だけ）。監査ログは書かない
// （業務の操作ではないため。11-8 §2.8.7）。isAiKindEnabled は ai-kind-version.ts から読む（ai-analysis.ts から読むと、AI の provider
// までの連なりが、AI 解説を使わない API とページにも入る）
import { isAiKindEnabled } from "./ai-kind-version";
import type { AdminContext } from "@/lib/auth/admin-context";
import { markAnnouncementDismissed } from "@/lib/db/repositories/admin-users-repository";
import { ANNOUNCEMENT_KEYS, type AnnouncementKey } from "@/lib/db/types";

/** 3 つのお知らせのキーだけを真にする（既読の API のパスの key。11-8 §3.10） */
export function isAnnouncementKey(value: string): value is AnnouncementKey {
  return (ANNOUNCEMENT_KEYS as readonly string[]).includes(value);
}

/**
 * まだ閉じていないお知らせのキー（11-8 §2.8.1）。出す順は ANNOUNCEMENT_KEYS の並び（在籍・退職の分析 → AI 育成・定着アドバイザー →
 * AI 採用・育成アドバイザー）。ai_training は、育成・定着の AI 解説が有効（trainingEnabled）なときだけ（K-39 Q-08）
 */
export function pendingAnnouncements(
  dismissed: ReadonlySet<AnnouncementKey>,
  options: { readonly trainingEnabled: boolean },
): readonly AnnouncementKey[] {
  return ANNOUNCEMENT_KEYS.filter(
    (key) => !dismissed.has(key) && (key !== "ai_training" || options.trainingEnabled),
  );
}

/** ログインしている本人に出すお知らせのキー（役割を問わず、管理者ごと。K-35） */
export function pendingAnnouncementsFor(ctx: AdminContext): readonly AnnouncementKey[] {
  return pendingAnnouncements(ctx.dismissedAnnouncements, {
    trainingEnabled: isAiKindEnabled("training"),
  });
}

/**
 * 「閉じる」の既読を、ログインしている本人の分だけ保存する（11-8 §3.10）。何度呼んでも最初の日時のまま。育成・定着が有効でないときに
 * ai_training が送られても既読にする（害が無いため。画面からは送らない）
 */
export async function dismissAnnouncement(ctx: AdminContext, key: AnnouncementKey): Promise<void> {
  await markAnnouncementDismissed(ctx.uid, key);
}
