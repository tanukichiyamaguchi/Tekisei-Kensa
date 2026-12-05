"use client";
// 1 年経過の帯と AI 解説の領域と経年比較のパネルをつなぐ Context（11-7 §3.9 の LongitudinalBridgeProvider・useLongitudinalBridge。
// §2.9、11-6 §3.7.6・§3.9）。帯（OneYearBand）の「再受験を依頼する」は requestReexam() で依頼の番号 reexamRequest を 1 つ増やす。
// AI 解説の領域（AiArea）は reexamRequest が増えたら経年比較のタブを選び、経年比較のパネル（LongitudinalPanel）は、作られたときと
// reexamRequest が増えたときに reexamRequest > handledReexamRequest なら §2.9 の手順で専用リンク画面を開き（開けないときも）
// markReexamHandled(reexamRequest) を呼ぶ（タブを選んでからパネルが作られても依頼を落とさない）。handledReexamRequest は、渡した
// 番号と今の値の大きい方にする（小さい番号で戻さない）。
// 結果詳細のページ（Server Component）が ResultDetailPage を key={resultId} の Provider で包む（別の結果に移ると、依頼の番号が初めに
// 戻る。§2.4）。Provider の外（印刷用ページ・部品の単体テスト）では、番号 0・0 と何もしない関数を返す（ResultViewStateContext と
// 同じ形）
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export interface LongitudinalBridge {
  /** 帯の「再受験を依頼する」を押した回数（依頼の番号） */
  readonly reexamRequest: number;
  /** パネルが処理を終えた依頼の番号 */
  readonly handledReexamRequest: number;
  /** 専用リンク画面を開くよう頼む（帯のボタン） */
  readonly requestReexam: () => void;
  /** 依頼の番号 n までを処理した（パネル） */
  readonly markReexamHandled: (n: number) => void;
}

const noop = () => undefined;
const LongitudinalBridgeContext = createContext<LongitudinalBridge>({
  reexamRequest: 0,
  handledReexamRequest: 0,
  requestReexam: noop,
  markReexamHandled: noop,
});

export function LongitudinalBridgeProvider(props: { readonly children: ReactNode }) {
  const [reexamRequest, setReexamRequest] = useState(0);
  const [handledReexamRequest, setHandledReexamRequest] = useState(0);
  const requestReexam = useCallback(() => setReexamRequest((n) => n + 1), []);
  const markReexamHandled = useCallback(
    (n: number) => setHandledReexamRequest((handled) => Math.max(handled, n)),
    [],
  );
  const value = useMemo<LongitudinalBridge>(
    () => ({ reexamRequest, handledReexamRequest, requestReexam, markReexamHandled }),
    [reexamRequest, handledReexamRequest, requestReexam, markReexamHandled],
  );
  return (
    <LongitudinalBridgeContext.Provider value={value}>
      {props.children}
    </LongitudinalBridgeContext.Provider>
  );
}

/** 帯・AI 解説の領域・パネルの受け渡し（Provider の外では 0・0 と何もしない関数） */
export function useLongitudinalBridge(): LongitudinalBridge {
  return useContext(LongitudinalBridgeContext);
}
