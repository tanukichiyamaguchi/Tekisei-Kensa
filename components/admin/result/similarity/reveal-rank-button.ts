// 類似分析の「類似が高い順」の一覧のボタンにキーボードの焦点があるとき、焦点の枠ごと見える所へ出す処理（11-5 §2.3.5・§2.3.9・§2.3.13）。
// SimilarRankList が、ボタンに焦点が移ったときと、相手が変わった描画のあとに呼ぶ。動かすのはキーボードのとき（:focus-visible）だけで、マウスで
// 押したときは何もしない。
// - 留まった一覧の下のほうの人: 一覧の枠は、広い画面では背景の層の上から 16px の位置に留まる（position: sticky。860px 以下は留めない）。一覧が
//   画面より高いと、下のほうの人は、左の枠が終わって一覧の枠が流れ始めるまで下の縁の外に隠れる。ブラウザは、キーボードで焦点を移した部品を
//   見せるために層を動かすが、留まった枠は動かないので、ボタンと焦点の枠が下の縁で切れたままになる。そこで、留まりが外れる所まで層を動かして
//   から、焦点の枠の外側まで下の縁の内側に出す（育て方の左のカードと同じ手当て。11-4 §2.13、ResultToc）
// - 相手が変わったあと: 左の枠の高さ（氏名の折り返しなど）が変わると、一覧の枠ごとボタンが動く。スクロールの位置を自動で合わせないブラウザでは、
//   上か下の縁の外に出るので、縁の内側に戻す
import { stickyReleaseDistance } from "../sticky-release";

/** 焦点の枠がボタンの縁から外へ出る幅（px。線 3px と離す 2px。§2.3.13） */
const FOCUS_RING_SPACE = 5;

/**
 * 留まった一覧のために層を動かす量（px）。ボタンの焦点の枠の外側が下の縁から 0.5px より多くはみ出していれば、留まりが外れるまでの距離とはみ
 * 出しの和を 1px 単位に切り上げる（層の位置が整数に丸められても、枠が縁にかからないように）。はみ出していなければ 0
 */
export function rankButtonScroll(at: {
  /** ボタンの下端（画面の座標） */
  readonly buttonBottom: number;
  /** 背景の層の下端（画面の座標） */
  readonly layerBottom: number;
  /** 一覧の枠の留まりが外れるまでの距離（stickyReleaseDistance） */
  readonly release: number;
}): number {
  const overflow = at.buttonBottom + FOCUS_RING_SPACE - at.layerBottom;
  return overflow > 0.5 ? Math.ceil(at.release + overflow) : 0;
}

/** 一覧のボタンにキーボードの焦点があれば、次のフレーム（ブラウザが層を動かし、描き直したあと）で、焦点の枠ごと見える所へ出す */
export function revealRankButton(button: HTMLElement): void {
  if (!button.matches(":focus-visible")) return;
  requestAnimationFrame(() => {
    if (document.activeElement !== button) return;
    // 上か下の縁の外なら、縁から 5px（層の scroll-padding）内側に合わせる。見えていれば動かない
    button.scrollIntoView({ block: "nearest" });
    const side = button.closest<HTMLElement>(".side");
    const layer = button.closest("dialog");
    if (!side || !layer || getComputedStyle(side).position !== "sticky") return;
    const amount = rankButtonScroll({
      buttonBottom: button.getBoundingClientRect().bottom,
      layerBottom: layer.getBoundingClientRect().bottom,
      release: stickyReleaseDistance(side),
    });
    if (amount > 0) layer.scrollTop += amount;
  });
}
