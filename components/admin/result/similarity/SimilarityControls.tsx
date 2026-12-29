"use client";
// 類似分析の操作の帯（11-5 §2.3.4・§2.3.10。見た目は別表A の「操作」）: 「表示する人数」の数の入力（最小 3・最大 10）と、「一覧の人を全員
// うすく重ねる」のチェックボックス。値は入力欄の文字のまま受け取って描き、変えた項目だけを onChange に渡す（3〜10 に収めるのは計算の側の
// clampTopN で、入力欄の文字は変えない。人数を変えたら相手を 1 位に戻すのは呼ぶ側）。どの状態（読み込み中・失敗・0 人）でも同じ形で出す（§2.3.11）
import { SIMILARITY_TEXTS } from "@/lib/presentation/similarity-texts";
import type { SimilarityInputs } from "@/lib/presentation/similarity-view";

export function SimilarityControls(props: {
  readonly inputs: SimilarityInputs;
  /** 入力を変えた（変えた項目だけを渡す） */
  readonly onChange: (change: Partial<SimilarityInputs>) => void;
}) {
  const t = SIMILARITY_TEXTS.controls;
  const { inputs, onChange } = props;
  return (
    <div className="controls">
      <label className="ctl">
        {t.topN}
        <input
          type="number"
          min={3}
          max={10}
          value={inputs.topN}
          onChange={(event) => onChange({ topN: event.target.value })}
        />
      </label>
      <label className="chk">
        <input
          type="checkbox"
          checked={inputs.showAll}
          onChange={(event) => onChange({ showAll: event.target.checked })}
        />
        {t.showAll}
      </label>
    </div>
  );
}
