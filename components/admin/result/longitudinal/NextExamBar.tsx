"use client";
// この後に新しい受験があるときの帯（11-7 §2.6.3。参照元定義の HTML kh-app。見た目は別表A の .note-bar）。前回があり、見える次の
// 受験もある受験（途中の回）で、経年比較のパネルが確認画面とレポート（11-6 §2.6.1 の状態 4）の上（受験回の切り替えの下）に描く。
// 左に「この後に、新しい受験（{次の受験の YYYY年M月D日}）があります。」、右に文字のリンク「{N回目の}結果を開く」（nthLabel。並びに
// 無ければ「新しい」）。
// 押すと次の受験の結果詳細を経年比較のタブを選んだ状態で開く（longitudinalHref。受験回の切り替えと同じ開き方）。a の要素は使わない
import { useAdminNavigate } from "@/components/admin/shell/navigation-pending";
import { formatYmd } from "@/lib/presentation/longitudinal-calc";
import { longitudinalHref, nthLabel } from "@/lib/presentation/longitudinal-view";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";
import type { LongitudinalExamRefDto } from "@/lib/services/dto/longitudinal";

export function NextExamBar(props: {
  /** 受験回の並び（links.exams） */
  readonly exams: readonly LongitudinalExamRefDto[];
  /** 見える次の受験の ID（links.nextResultId） */
  readonly nextResultId: string;
  /** 次の受験の受験日（next.submittedAt） */
  readonly nextSubmittedAt: string;
}) {
  const navigate = useAdminNavigate();
  return (
    <div className="note-bar">
      <span>{KH_TEXTS.noteBar(formatYmd(new Date(props.nextSubmittedAt)))}</span>
      <button
        type="button"
        className="lk"
        onClick={() => navigate(longitudinalHref(props.nextResultId, window.location.search))}
      >
        {KH_TEXTS.openNth(nthLabel(props.exams, props.nextResultId))}
      </button>
    </div>
  );
}
