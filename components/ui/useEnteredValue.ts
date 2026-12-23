// サーバの描画が出てから JS が動き出すまでに入力欄・プルダウンに入った値（先に打った文字・先に選んだ項目・ブラウザの自動入力）を受け取る
// フック（管理画面は 11-8 §2.9.6・§2.9.7・§2.11.2・§2.12.2、受験者登録は 11-1 §2.2.3。アプリ）。値を状態で持つ欄（value を渡す input・
// select）では、その値は状態に入らない。受け取らないと、見えている値が送られず、次の描画で欄から消える（プルダウンは未選択に戻る）。描いた
// あとに 1 度だけ欄の値を読み、状態と違えば呼ぶ側に渡す。JS が動き出したあとに描いた欄（画面の中の移動・あとから出た欄）では、値は状態と
// 同じなので何もしない。「戻る」やタブの復元のときにブラウザが戻した前の値も、先に入れた値と見分けられずに渡すので、戻させたくない画面は、
// form に autoComplete="off" を付ける（受験者登録）
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

export interface EnteredValueOptions {
  /**
   * 描いてすぐ（useLayoutEffect。受け取った値で描き直すところまで、ブラウザがほかの操作を処理する前に済む）に受け取るか。既定は、描いたあとに
   * 動く effect（useEffect）で受け取り、描き直すまでの間に、欄を離れる・ボタンを押すと、その処理は受け取る前の状態で動く
   */
  readonly eager?: boolean;
}

/**
 * 返す ref を input に付ける（select に付けるときは、型の引数を HTMLSelectElement にする）。value は状態の値。onEntered は、先に入っていた
 * 値を状態に入れる（focused は、欄にまだ焦点があるか）。描いたあとに動く effect は書いた順に動くので、onEntered が使うものを作る effect より
 * 後ろで呼ぶ（eager のときは、どの useEffect よりも先に動く）
 */
export function useEnteredValue<E extends HTMLInputElement | HTMLSelectElement = HTMLInputElement>(
  value: string,
  onEntered: (entered: string, focused: boolean) => void,
  { eager = false }: EnteredValueOptions = {},
): RefObject<E | null> {
  const ref = useRef<E>(null);
  const receive = () => {
    const field = ref.current;
    if (field === null || field.value === value) return;
    onEntered(field.value, field === document.activeElement);
  };
  useLayoutEffect(() => {
    if (eager) receive();
  }, []);
  useEffect(() => {
    if (!eager) receive();
  }, []);
  return ref;
}
