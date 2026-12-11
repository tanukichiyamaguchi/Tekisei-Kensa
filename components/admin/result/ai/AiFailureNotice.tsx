// 失敗の枠（11-6 §2.3.4。見た目は別表C の .ai-fail。参照元定義の HTML A の読み込みの失敗の枠の値）。状態が failed のときは生成ボタンの
// すぐ上に「AI解説の生成に失敗しました。」（T-18）に続けて理由の文（aiFailureText。T-30 群）を、生成中の読み直しが 10 分たっても
// 終わらないときは生成中の表示の代わりに T-29 を出す（文は呼ぶ側が渡す）。AI の出力の文は入らない。
// - 画面の形（variant="screen"。既定）は role="alert"（旧の画面のまま）。
// - 印刷の形（variant="print"）は読み上げの要素を置かない（role を付けない。§2.12）。印刷は読み直さないので、T-29 は出ない。
// フックを使わないので Server でも描ける
export function AiFailureNotice(props: {
  readonly text: string;
  readonly variant?: "screen" | "print" | undefined;
}) {
  return (
    <div className="ai-fail" role={props.variant === "print" ? undefined : "alert"}>
      {props.text}
    </div>
  );
}
