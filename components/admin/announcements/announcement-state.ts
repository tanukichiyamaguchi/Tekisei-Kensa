// このタブで閉じたお知らせのキー（11-8 §2.8.1）を、ブラウザのメモリ（このモジュールの変数）に持つ。既読の保存は応答を待たないので、保存が
// 終わる前に別の画面へ移っても、閉じたお知らせを出し直さないため。画面の移動（next/link・ブラウザの「戻る」）では残り、ページを読み込み直すと
// 空に戻る（既読が保存されていれば、サーバが出さない。保存できていなければ、また出る）。ログインとログアウトはページを読み込み直すので、
// 同じタブで別の人がログインしても残らない。Cookie・sessionStorage・localStorage には置かない（既読を残すのは adminUsers の文書だけ）。
// 読むのは AnnouncementGate だけで、自分の状態にも持つので、購読（useSyncExternalStore）は要らない。書き換え（rememberClosedAnnouncement）は
// 「閉じる」の操作からだけ行う（サーバのモジュールの変数は書かない。リクエストをまたいで、ほかの人のものと混ざらないように）
import type { AnnouncementKey } from "@/lib/presentation/announcements";

let closed: ReadonlySet<AnnouncementKey> = new Set();

/** このタブで閉じたお知らせのキー（サーバの描画と、ページを読み込んだ直後は空） */
export const closedAnnouncements = (): ReadonlySet<AnnouncementKey> => closed;

/** 閉じたキーを覚え、覚えたあとの全部を返す（「閉じる」の操作からだけ呼ぶ） */
export function rememberClosedAnnouncement(key: AnnouncementKey): ReadonlySet<AnnouncementKey> {
  closed = new Set([...closed, key]);
  return closed;
}
