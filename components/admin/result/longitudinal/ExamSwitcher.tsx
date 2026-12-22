"use client";
// 受験回の切り替え（11-7 §2.6.1。参照元定義の HTML kh-app の chain。見た目は別表A の .exsw・.ex）。経年比較のパネルが、ロック画面・
// 新しい受験の案内・確認画面・レポート（11-6 §2.6.1 の状態 4）の先頭に、受験回の並び（応答の links.exams。閲覧範囲の受験だけを
// 古い順）が 2 件以上のときだけ描く（判定は呼ぶ側）。role="group"（読み上げの名前「受験回の切り替え」）に、先頭の「受験回」と、
// 古い順の回のボタン「{n}回目｜{受験日}」（examButtonText。受験日は formatExamDate で、並びの中に同じ日が 2 つ以上あるときだけ
// 「 HH:MM」）を並べ、最後の回のボタンの中に札「最新」を置く。
// 今開いている回（currentResultId）は .ex.on と aria-current="true" で、押しても何もしない（§2.6.1 の「押せない」。disabled には
// しない: §2.5 は今開いている回の文字と枠を、押せない状態の表示の対象外とせず基準で確かめる。焦点の順番にも残す）。ほかの回を押すと、
// その結果の結果詳細を経年比較のタブを選んだ状態で開く（longitudinalHref: 今の URL の比較組織 scope・teamCode を残し、
// ai=longitudinal を付ける）。a の要素は使わない（§2.5 のリンクの決まり）
import { useAdminNavigate } from "@/components/admin/shell/navigation-pending";
import {
  examButtonText,
  formatExamDate,
  longitudinalHref,
} from "@/lib/presentation/longitudinal-view";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";
import type { LongitudinalExamRefDto } from "@/lib/services/dto/longitudinal";

export function ExamSwitcher(props: {
  /** 受験回の並び（links.exams。古い順。今回を含む） */
  readonly exams: readonly LongitudinalExamRefDto[];
  /** 今開いている結果（今回） */
  readonly currentResultId: string;
}) {
  const navigate = useAdminNavigate();
  const { exams } = props;
  const dates = exams.map((exam) => new Date(exam.submittedAt));
  return (
    <div className="exsw" role="group" aria-label={KH_TEXTS.switcherAria}>
      <span className="x-l">{KH_TEXTS.switcherLabel}</span>
      {exams.map((exam, i) => {
        const current = exam.resultId === props.currentResultId;
        return (
          <button
            key={exam.resultId}
            type="button"
            className={current ? "ex on" : "ex"}
            aria-current={current ? "true" : undefined}
            onClick={
              current
                ? undefined
                : () => navigate(longitudinalHref(exam.resultId, window.location.search))
            }
          >
            {examButtonText(i + 1, formatExamDate(new Date(exam.submittedAt), dates))}
            {i === exams.length - 1 ? <span className="lt">{KH_TEXTS.latest}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
