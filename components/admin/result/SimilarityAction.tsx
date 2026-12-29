"use client";
// 結果詳細の見出しの「類似分析」（11-5 §2.3.1・§3.9。見た目と置き場所は 11-4 §2.3.2 の .rd-btn・.rd-btn--similar）。押すと類似分析の
// ポップアップ（SimilarityDialog）を開く。ResultDetailPage が headActions.similarity に入れる（画面の形だけ。印刷の形の見出しの塊は
// 描かない。§2.5.4）。onClick は openFromButton で包み、押したボタンに焦点を移してから開く（Dialog は、閉じたとき、開いたときに焦点の
// あった要素へ戻す。押したボタンに焦点を移さない Safari でも、このボタンに戻るように）。
// 文字の「類似分析」と小さい「似た結果の人を探す」（先頭に全角空白がある）は、1 つの span で包む（.rd-btn は間 8px の inline-flex なので、
// 直に並べると、全角空白のほかに 8px あく）
import { useState } from "react";

import { SimilarityDialog } from "./SimilarityDialog";
import type { SimilarityTraitLabel } from "./similarity/PairPanel";
import { openFromButton } from "@/components/ui/useModalDialog";
import { RESULT_DETAIL_TEXTS } from "@/lib/presentation/result-detail-texts";

export function SimilarityAction(props: {
  /** 本人の結果 ID */
  readonly resultId: string;
  /** 特性の名前（項目順の 16 件。レーダーの軸とスキル別の一致のチップに出す） */
  readonly traits: readonly SimilarityTraitLabel[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="rd-btn rd-btn--similar"
        onClick={openFromButton(() => setOpen(true))}
      >
        <span>
          {RESULT_DETAIL_TEXTS.similarity}
          <small>{RESULT_DETAIL_TEXTS.similaritySub}</small>
        </span>
      </button>
      <SimilarityDialog
        open={open}
        resultId={props.resultId}
        traits={props.traits}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
