// 経年比較の表示制限（11-6 §2.6.6 の LongitudinalHiddenNotice。参照元定義の HTML kh-app の表示制限。見た目は別表C の C.6 の
// .kh .card.moved）。白のカードに、見出し h2「このスタッフの経年比較は、責任者のアカウントでのみ表示されます」と本文「必要な場合は、
// 責任者にご確認ください。」（AI_TEXTS.longitudinal.hidden。K-19）だけを出す（受験回の切り替え・ボタンは出さない。11-7 §2.3）。
// カードの余白は、後に書かれた同じ詳細度の .card の 22px 24px（.moved の 34px 24px は負ける。11-6 §3.10）。
// 経年比較のパネルが、表示制限の 2 つの状態（11-7 §2.4 の状態 1: 今回か前回が既存スタッフで、閲覧者が責任者でない。状態 7: 前回が無く、
// 次の受験が見えない）で描く。前回・次の受験の氏名と ID は出さない（応答にも無い。11-6 §2.6.5）。見出しは tabIndex -1（パネルの中の
// 操作の後に画面が表示制限に変わったとき（409 LONGITUDINAL_* の後に読み直した値で状態 7 になったときなど）、パネルが焦点を移す先。
// 11-7 §2.14 の 1.2 版。タブの順には入らない）。フックを使わないので Server でも描ける
import { AI_TEXTS } from "@/lib/presentation/ai-texts";

export function LongitudinalHiddenNotice() {
  const t = AI_TEXTS.longitudinal.hidden;
  return (
    <div className="card moved">
      <h2 tabIndex={-1}>{t.title}</h2>
      <p>{t.body}</p>
    </div>
  );
}
