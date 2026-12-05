// 経年比較の作成中（11-6 §2.6.6 の LongitudinalGenerating。参照元定義の HTML kh-app の作成中。見た目は別表C の C.6 の .kh .card.gen）。
// 白のカード（.card の枠と角丸。余白は後に書かれた同じ詳細度の .gen の 40px 20px。§3.10）を中央寄せにし、回る輪（.spin。1 秒で
// 1 回転）、見出し h2「経年比較レポートを作成しています」、本文 p を出す（文言は AI_TEXTS.longitudinal.generating）。本文は、この画面で
// 作成を始めたなら（startedHere。経年比較のパネルが 11-6 のフックの runningHere を渡す）「1〜2分ほどかかります。画面を閉じずに、この
// ままお待ちください。」、それ以外（別の画面で始まった、または作成中に再読み込みした）なら「別の画面から作成が始まっています。終わると、
// ここに表示されます。」。
// - 画面の形（variant="screen"）はカードを role="status" にする（§2.6.6・§2.16）。経年比較のタブの見えない通知の領域（.sr）はパネルの
//   1 つのままで、ここには置かない（11-7 §2.14）。印刷の形（variant="print"）は読み上げの要素を置かない（role を付けない。§2.12）。
//   輪の動きは、印刷の形では別表C の C.1 の #ai[data-variant="print"] の指定で止まる。
// - 輪は見出しと本文に添えた飾りなので読み上げない（aria-hidden。色は文字に添えた印として K-50 の対象外。§2.17）。
// - 見出しは tabIndex -1（作成を押して作成中になったとき、経年比較のパネルが焦点を移す。11-7 §2.14）。
// 経年比較のパネル（11-7 の LongitudinalPanel）が状態 2（作成中）で描き、受験回の切り替えとこの後の帯は出さない（§2.6.1）。
// フックを使わないので Server でも描ける。文字は React の文字としてだけ描く（K-31 ⑤）
import { AI_TEXTS } from "@/lib/presentation/ai-texts";

export function LongitudinalGenerating(props: {
  /** この画面で作成を始めたか（本文の出し分け。経年比較のパネルが 11-6 のフックの runningHere を渡す） */
  readonly startedHere: boolean;
  readonly variant: "screen" | "print";
}) {
  const t = AI_TEXTS.longitudinal.generating;
  return (
    <div className="card gen" role={props.variant === "screen" ? "status" : undefined}>
      <div className="spin" aria-hidden="true" />
      <h2 tabIndex={-1}>{t.title}</h2>
      <p>{props.startedHere ? t.here : t.elsewhere}</p>
    </div>
  );
}
