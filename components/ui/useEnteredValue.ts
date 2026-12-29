// サーバの描画が出てから JS が動き出すまでに入力欄に入った値（先に打った文字・ブラウザの自動入力）を受け取るフック（11-8 §2.9.6・§2.9.7・
// §2.11.2・§2.12.2。アプリ）。値を状態で持つ欄（value を渡す input）では、その値は状態に入らない。受け取らないと、見えている値が送られず、
// 次の描画で欄から消える。描いたあとに 1 度だけ欄の値を読み、状態と違えば呼ぶ側に渡す。JS が動き出したあとに描いた欄（画面の中の移動・
// あとから出た欄）では、値は状態と同じなので何もしない
import { useEffect, useRef, type RefObject } from "react";

/**
 * 返す ref を input に付ける。value は状態の値。onEntered は、先に入っていた値を状態に入れる（focused は、欄にまだ焦点があるか）。描いた
 * あとに動く effect は書いた順に動くので、onEntered が使うものを作る effect より後ろで呼ぶ
 */
export function useEnteredValue(
  value: string,
  onEntered: (entered: string, focused: boolean) => void,
): RefObject<HTMLInputElement | null> {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = ref.current;
    if (input === null || input.value === value) return;
    onEntered(input.value, input === document.activeElement);
  }, []);
  return ref;
}
