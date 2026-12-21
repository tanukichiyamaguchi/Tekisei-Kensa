"use client";
// 1 年経過の帯（11-7 §2.9。参照元定義の admin_page の Group O。見た目は別表A の 8 の #rd .rd-band）。結果詳細のページが、枠の上の行の
// 右（11-4 §2.1 の .rd-top。左は「回答一覧に戻る」）に、結果詳細の応答の reexamBadge（サーバの判定: 受験日に 1 年を足した日時 <
// 基準時刻で、次の受験（見えない受験も含む）が無い。§3.5.4）を show に渡して描く。偽なら何も描かない。
// 帯 .rd-band に、左からアイコン（タイマーの線の絵。参照元は他社のアイコンの字体の「timer」なので、同じ形の自作の SVG にした: K-20
// 例外 (4)。11-4 §2.19 の線のアイコンと同じ作り（viewBox 0 0 24 24・線の太さ 2・端と角は丸・塗りなし・読み上げない）で、形は円
// （中心 12,13・半径 8）・針 M12 13V9・上のつまみ M10 2h4・M12 2v3。大きさと色と線は CSS の .rd-band-i が決め、属性は 11-4 の
// アイコンと同じに書く）、2 行の文字（「前回の回答から1年が経過」「再受験で、1年間の変化をAIが比較します」）、ボタン「再受験を依頼する」。
// 押すと、帯と AI 解説の領域と経年比較のパネルをつなぐ Context の requestReexam() で依頼の番号を増やす（AI 解説の領域が経年比較の
// タブを選び、パネルが専用リンク画面を開く。表示制限・次の受験ありのときはタブだけが開く。§2.9）。
// 別表A の CSS は経年比較のパネル（LongitudinalPanel）が読み込む（AI 解説の領域はどの結果でも描くので、帯の指定も読まれる）。ここでは
// 読み込まない。字体は 11-8 §2.2.2 の変数 --font-montserrat・--font-jp（PR-7.13a で 11-8 の変数と同梱の Montserrat が入った。代わりの
// 値は 11-7 別表A のまま残す）。印刷用ページには描かない（11-5 §2.5.3）
import { useLongitudinalBridge } from "./longitudinal-bridge";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";

export function OneYearBand(props: {
  /** 帯を出すか（結果詳細の応答の reexamBadge） */
  readonly show: boolean;
}) {
  const { requestReexam } = useLongitudinalBridge();
  if (!props.show) return null;
  return (
    <div className="rd-band">
      <svg
        className="rd-band-i"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="12" cy="13" r="8" />
        <path d="M12 13V9" />
        <path d="M10 2h4" />
        <path d="M12 2v3" />
      </svg>
      <div className="rd-band-t">
        <div className="rd-band-t1">{KH_TEXTS.bandTitle}</div>
        <div className="rd-band-t2">{KH_TEXTS.bandLead}</div>
      </div>
      <button type="button" className="rd-band-b" onClick={requestReexam}>
        {KH_TEXTS.requestButton}
      </button>
    </div>
  );
}
