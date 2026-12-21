"use client";
// 新しい受験の案内（11-7 §2.6.2。11-6 §2.6.1 の状態 6。参照元定義の HTML kh-app。見た目は 11-6 別表C の C.6 の .card.moved と別表A の
// .cta）。有効な前回が無く、見える次の受験がある受験（1 回目など）で、経年比較のパネルが描く（受験回の切り替えはパネルが上に置く）。
// カードに見出し h2「新しい受験結果があります」、本文「経年比較レポートは、新しい受験（{次の受験の YYYY年M月D日}）のページで作成・
// 確認できます。」、主ボタン「{N回目の}結果を開く」（nthLabel。並びに無ければ「新しい」）。押すと次の受験の結果詳細を経年比較のタブを
// 選んだ状態で開く（longitudinalHref。受験回の切り替えと同じ開き方）。カードの余白は 11-6 の表示制限と同じく .card の 22px 24px。
// 見出しは tabIndex -1（組み合わせの決定で基本の状態がこの画面になったとき、パネルが焦点を移す。11-7 §2.14）。a の要素は使わない
import { useAdminNavigate } from "@/components/admin/shell/navigation-pending";
import { formatYmd } from "@/lib/presentation/longitudinal-calc";
import { longitudinalHref, nthLabel } from "@/lib/presentation/longitudinal-view";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";
import type { LongitudinalExamRefDto } from "@/lib/services/dto/longitudinal";

export function LongitudinalNewer(props: {
  /** 受験回の並び（links.exams） */
  readonly exams: readonly LongitudinalExamRefDto[];
  /** 見える次の受験の ID（links.nextResultId） */
  readonly nextResultId: string;
  /** 次の受験の受験日（next.submittedAt） */
  readonly nextSubmittedAt: string;
}) {
  const navigate = useAdminNavigate();
  return (
    <div className="card moved">
      <h2 tabIndex={-1}>{KH_TEXTS.newerTitle}</h2>
      <p>{KH_TEXTS.newerBody(formatYmd(new Date(props.nextSubmittedAt)))}</p>
      <button
        type="button"
        className="cta"
        onClick={() => navigate(longitudinalHref(props.nextResultId, window.location.search))}
      >
        {KH_TEXTS.openNth(nthLabel(props.exams, props.nextResultId))}
      </button>
    </div>
  );
}
