// M-05 結果詳細の本文（11-4 §2.1・§3.6）。サイドメニューを出さない全画面の枠 ResultDetailFrame の中に、比較（ComparisonProvider。
// 比較 API を 1 本呼ぶ）を置き、新しいレイアウトの本文 ResultDetailBody（見出しの塊・受験情報の 1 行・目次・AI 解説の領域・概要〜接し方の
// 7 セクション）を key={resultId} で描く（別の人の結果に移ると作り直す）。AI 解説の領域 aiArea は結果詳細のページが作った 11-6 の AiArea
// （id ai）で、そのまま ResultDetailBody に渡す（null なら領域も目次の「AI解説」も描かない。PR-7.11a から経年比較のタブはいつも出すので、
// 責任者の受験も経年比較のタブだけの領域を描く。11-6 §2.2）。band は枠の上の行の右に置く 1 年経過の帯（11-7 の OneYearBand。§2.9）で、
// そのまま ResultDetailFrame に渡す。見出しの塊の 2 つのボタンは、ここで作って headActions で渡す（ResultHead・ResultDetailBody は印刷用
// ページも使うので、そこから読み込むと、ポップアップの JS と CSS が印刷用ページに入る）。「類似分析」は 11-5 の SimilarityAction（類似分析の
// ポップアップ。§2.3）で、特性の名前（項目順の 16 件の key と label だけ）を渡す。「ダウンロード」は 11-5 の DownloadAction（ダウンロードの
// ポップアップと作成中・失敗の表示。§2.4）で、ファイル名の代わりの名前に氏名を渡す
import type { ReactNode } from "react";

import { ComparisonProvider } from "./ComparisonProvider";
import { DownloadAction } from "./DownloadAction";
import { ResultDetailBody } from "./ResultDetailBody";
import { ResultDetailFrame } from "./ResultDetailFrame";
import { SimilarityAction } from "./SimilarityAction";
import type { ResultDetailView } from "@/lib/presentation/result-detail-view";
import type { ResultDetailDto } from "@/lib/services/dto/result";

export function ResultDetailPage(props: {
  readonly detail: ResultDetailDto;
  /** buildResultDetailView(detail)（Server Component で組み立てる） */
  readonly view: ResultDetailView;
  /** AI 解説の領域（11-6 の AiArea。描かないときは null） */
  readonly aiArea: ReactNode;
  /** 枠の上の行の右に置く 1 年経過の帯（11-7 の OneYearBand） */
  readonly band?: ReactNode;
}) {
  const { detail, view } = props;
  return (
    <ResultDetailFrame band={props.band}>
      <ComparisonProvider resultId={detail.resultId}>
        <ResultDetailBody
          key={detail.resultId}
          view={view}
          variant="screen"
          aiArea={props.aiArea}
          headActions={{
            similarity: (
              <SimilarityAction
                resultId={detail.resultId}
                traits={view.traits.map(({ key, label }) => ({ key, label }))}
              />
            ),
            download: <DownloadAction resultId={detail.resultId} name={detail.respondent.name} />,
          }}
        />
      </ComparisonProvider>
    </ResultDetailFrame>
  );
}
