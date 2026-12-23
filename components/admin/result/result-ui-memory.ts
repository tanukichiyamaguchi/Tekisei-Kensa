// 結果詳細の並びとたたみ方を、別の人の結果に移っても保つためのモジュールの変数（11-4 §3.5 の result-ui-memory.ts・§2.8.6・§2.16）。
// 参照元は結果詳細の部品をページを開いている間ずっと使い、並びとたたみ方を人ごとに戻さない。アプリは同じ働きを、ブラウザのタブで
// ページを読み込んでいる間だけ残るモジュールの変数で作る（ページを読み込み直すと初めの状態に戻る）。Cookie・sessionStorage・
// localStorage・Firestore には置かず、氏名などの個人情報を入れない（11-4 §2.21・§3.1）。
// 読み書きは画面の形（variant="screen"）の Client の部品だけで、書くのはブラウザの操作と描いた直後の useEffect からだけ（サーバの描画では
// 書かないので、リクエストをまたいで値が混ざらない）。印刷の形は読まず書かない。11-5 §3.8 が同じ考え方で、ダウンロードのポップアップで
// 選んでいる選択肢（pdfMode。§2.4.1。DownloadAction が読み書きする）と、類似分析の入力の値・選んだ相手（similarityInputs・
// similarityPick。§2.3.10。SimilarityDialog が読み書きする）を足した。類似分析で置くのは、入力の 6 つの値と結果 ID の組だけで、
// API の応答の氏名と 16 の特性の値は置かない（ほかの人の値をブラウザに残さない。§2.3.10）。
// 印刷用ページの部品もこのファイルを読むので、類似分析の文言と計算（similarity-view.ts・similarity-texts.ts）は読み込まない
import type { PdfMode } from "@/lib/pdf/visibility";
import type { TraitSortOrder } from "@/lib/presentation/result-detail-rules";
import type { ResultSectionId } from "@/lib/presentation/result-view-state";
import {
  SIMILARITY_INPUT_DEFAULTS,
  type SimilarityInputs,
} from "@/lib/presentation/similarity-inputs";

export const resultUiMemory: {
  /** 16の特性の並び（初め "score"） */
  traitSort: TraitSortOrder;
  /** セクションごとのたたみ方（true = たたむ）。null = まだ初めの状態を決めていない（§2.16） */
  folded: Readonly<Record<ResultSectionId, boolean>> | null;
  /** ダウンロードのポップアップで選んでいる選択肢（初め "full"。11-5 §2.4.1・§3.8） */
  pdfMode: PdfMode;
  /** 類似分析の入力の 6 つの値（初め SIMILARITY_INPUT_DEFAULTS。別の人の結果でも同じ値を使う。11-5 §2.3.10・§3.8） */
  similarityInputs: SimilarityInputs;
  /** 類似分析で選んだ相手（本人の結果 ID → 相手の結果 ID。選んでいない結果は入れない。11-5 §2.3.10・§3.8） */
  similarityPick: Map<string, string>;
} = {
  traitSort: "score",
  folded: null,
  pdfMode: "full",
  similarityInputs: { ...SIMILARITY_INPUT_DEFAULTS },
  similarityPick: new Map(),
};
