// PDF の本文（07 §9.4、§9.5、11-4 §2.18、11-5 §2.5.3〜§2.5.5）。結果詳細と同じ部品を印刷の形（ResultDetailBody の variant="print"）で
// 描く: 見出しの塊は「類似分析」「ダウンロード」のボタンを描かずに詰め、比較組織は動かない箱、目次は固定しない形、AI 解説の領域は目次と
// 新しいレイアウトの間、新しいレイアウトは概要〜接し方の 7 セクション（育て方の左のカードは留めない）。非表示の PDF は visibility で
// 評価の箱・合致度のカード・注意したいリスクのカード・リスクのセクションと目次の「リスク」を描かない。画面の状態は既定（すべて開く・
// 点数の高い順・第二候補を出さない・接し方のタブはドライビング）、比較の状態は今の initialComparison（比較ありか未選択。0 人の状態は
// 未選択で描く）。グラフはすべて SVG で描くので、描画完了を待つグラフは無い（expectedCharts は 0。印 data-print-ready はハイドレーション
// の後の次のフレームで付く。07 §9.6）。
// AI 解説の領域は、表示中のタブが採用向けで生成済みのときだけ、section#ai（data-variant="print"）の .ai-panel に採用向けの表示
// （RecruitmentView）だけを描く（タブの行・生成前の案内・育成・定着・経年比較は描かない）。見た目は画面と同じ ai-area.css（別表C）で、
// 印刷の形では動きを止める。
// この形は、印刷用ページのデータ（PrintData。11-5 §3.6 の view・comparison・viewState・ai）を受ける暫定のつなぎで、画面の状態・比較の
// 3 状態・AI 解説の領域の印刷の形（11-6 §2.12）・ページの組み立て（PdfPaginator）を描く 11-5 §3.6・§3.9 の形に作り直す
import { PrintReadyProvider } from "./PrintReadyMarker";
import { RecruitmentView } from "@/components/admin/result/ai/RecruitmentView";
import { ComparisonProvider } from "@/components/admin/result/ComparisonProvider";
import { ResultDetailBody } from "@/components/admin/result/ResultDetailBody";
import { buildPageMarginCss } from "@/lib/pdf/templates";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import { formatDateTime } from "@/lib/presentation/format-datetime";
import type { PrintData } from "@/lib/services/print-data";

import "@/components/admin/result/ai/ai-area.css";

export function PrintResultDocument(props: {
  readonly data: PrintData;
  /** 出力日時（フッター） */
  readonly generatedAt: Date;
}) {
  const { view, comparison, visibility, mode, ai } = props.data;
  const latest = ai?.panel.kind === "recruitment" ? ai.panel.state.latest : null;
  // ヘッダー・フッター（07 §9.5。暫定）。値は cssString でエスケープ済み
  const pageMarginCss = buildPageMarginCss({
    headerText: ADMIN_TEXTS.resultTitle(view.name),
    submittedAtText: view.meta.examDate,
    generatedAtText: formatDateTime(props.generatedAt.toISOString()),
    mode,
  });
  return (
    <ComparisonProvider
      resultId={view.resultId}
      initialComparison={comparison.kind === "ready" ? comparison.comparison : null}
    >
      <style dangerouslySetInnerHTML={{ __html: pageMarginCss }} />
      <PrintReadyProvider expectedCharts={0}>
        <div className="result-detail" data-print-mode={mode}>
          <ResultDetailBody
            view={view}
            variant="print"
            visibility={visibility}
            aiArea={
              latest ? (
                <section id="ai" aria-label={AI_TEXTS.area.label} data-variant="print">
                  <div className="ai-panel">
                    <RecruitmentView output={latest.output} />
                  </div>
                </section>
              ) : undefined
            }
          />
        </div>
      </PrintReadyProvider>
    </ComparisonProvider>
  );
}
