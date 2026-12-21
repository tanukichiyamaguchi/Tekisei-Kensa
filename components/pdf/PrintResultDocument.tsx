// PDF の印刷用ページの本文（11-5 §2.5.3〜§2.5.8・§3.6・§3.9 の PrintResultDocument。Server Component）。§2.5.8 の組み立ての図のとおり、
// 写す範囲 div#pdf-src（幅 1200px。print.css）・ページの枠の入れ物 div#pdf-pages・PdfPaginator を並べる。
// #pdf-src の中は、比較の状態を固定する ComparisonProvider（initialState: サーバが求めた未選択・比較あり・0 人。API を呼ばない）と、本文の
// 入れ物 div.result-detail[data-print-mode]（見出しの塊・目次・AI 解説の領域・#rs2 を、画面の .rd-body と同じ間 16px で縦に並べる。
// 11-4 別表D の 17）の中に、結果詳細と同じ部品（11-4 の ResultDetailBody）を印刷の形（variant="print"）で描く。画面の状態はトークンの
// view から読んだもの（initialViewState。たたみ方・並び・項目の説明・第二候補・接し方のタブ）、非表示の PDF は visibility で評価・合致度・
// リスクを描かない（§2.5.5）。AI 解説の領域は全画面の PDF だけ、11-6 の AiArea の印刷の形（PrintAiArea のタブの行と、画面の状態の
// AI 解説のタブをサーバが出せるタブに選び直した表示中のタブのパネル。経年比較のスコア比較の変化なしは画面の状態の aiKeinenFlat。§2.5.6）。
// PdfPaginator は、字体・画像・高さの安定を待って区切りを計算し（たたんでいるセクションの前と、非表示の PDF の概要の前では改ページしない。
// K-46・K-47）、#pdf-pages にページの枠を組み立てて #pdf-src を隠し、data-print-ready を付ける（§2.5.7〜§2.5.9）。
// #pdf-src は初めから隠しておき（hidden。display: none）、PdfPaginator が字体（同梱の Noto Sans JP の 400・700 と、Inter の 400〜900。
// lib/pdf/print-fonts.ts）を読み込んでから見せる。本番の Chromium（system-ui・sans-serif に当たる書体が、日本語の字形を持たない Open Sans
// だけ）では、書体の並びの先頭が system-ui の要素（PR-7.12 の時点の .admin-root の並びを受け継ぐ見出しの比較組織の箱・AI 解説のタブなど。
// PR-7.13a で .admin-root の並びは Inter・Noto Sans JP の順になった）の日本語を字体の読み込みより前に描くと、読み込んだ後も字形の無いまま
// （空白）写るため（読み込んだ後に初めて描けば、並びの Noto Sans JP で描く）。Inter は、数字・英字の字幅が区切りの計算のあとで変わらない
// ように読み込む。
// ヘッダー・フッター・ページ番号は付けない（§2.5.2）。
// CSS: ai-area.css は、経年比較のパネルが読み込む 11-7 の longitudinal.css より先になるよう、部品の import より前に置く（AiArea の中でも
// 先に読む。11-6 §3.10）
import "@/components/admin/result/ai/ai-area.css";

import { PdfPaginator } from "./PdfPaginator";
import { AiArea } from "@/components/admin/result/ai/AiArea";
import { ComparisonProvider } from "@/components/admin/result/ComparisonProvider";
import { ResultDetailBody } from "@/components/admin/result/ResultDetailBody";
import type { PrintData } from "@/lib/services/print-data";

export function PrintResultDocument(props: { readonly data: PrintData }) {
  const { view, comparison, mode, visibility, viewState, ai } = props.data;
  return (
    <>
      <div id="pdf-src" hidden>
        <ComparisonProvider resultId={view.resultId} initialState={comparison}>
          <div className="result-detail" data-print-mode={mode}>
            <ResultDetailBody
              view={view}
              variant="print"
              initialViewState={viewState}
              visibility={visibility}
              aiArea={
                ai ? (
                  <AiArea
                    variant="print"
                    resultId={view.resultId}
                    print={ai}
                    initialFlat={viewState.aiKeinenFlat}
                  />
                ) : undefined
              }
            />
          </div>
        </ComparisonProvider>
      </div>
      <div id="pdf-pages" />
      <PdfPaginator folded={viewState.folded} skipOverview={mode === "restricted"} />
    </>
  );
}
