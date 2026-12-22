// 読み込み中の表示（11-8 §2.6。参照元定義の fg:loading と Loader A）。renderAdminPage の本文の Suspense の代わりの表示にする（§2.1.2）。
// 画面全体を覆うページの地の中央に、8 つの点を回す Roller（60px・#3F8DA5）を置く（見た目と動きは別表A の 10）。読み上げは全体の
// role="status" と見えない文字「読み込んでいます」（アプリ）で、回る印は読み上げない。動きを減らす設定では CSS が回さない（点は出す）。
// フックを使わない Server Component
import { ADMIN_FRAME_TEXTS } from "@/lib/presentation/admin-frame-texts";

/** Roller の点の数（別表A の 10 の .adm-roller span:nth-child(1)〜(8)） */
const ROLLER_DOTS = 8;

export function AdminPageLoader() {
  return (
    <div className="adm-loader" role="status">
      <div className="adm-roller" aria-hidden="true">
        {Array.from({ length: ROLLER_DOTS }, (_, i) => (
          <span key={i} />
        ))}
      </div>
      <span className="adm-visually-hidden">{ADMIN_FRAME_TEXTS.loading}</span>
    </div>
  );
}
