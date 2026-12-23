// スキル別の一致のチップの右下に置く特性のアイコン（11-5 §2.3.8・別表B）。形は参照元定義の HTML J のアイコンと同じで、自作の SVG として置く
// （パスと数は別表B の表のとおり。同じことは similarity-parts.test.ts が表を読んで照らす）。
// viewBox 0 0 24 24、塗りは文字の色（fill="currentColor"）で、読み上げない。反省力の 1 本目・こだわりの外の円・前向きさは塗りなしの線（太さ 3）。
// 大きさ・位置・傾き・色（段階のアイコンの色）は CSS のクラス .bgi が決める（別表A）。フックを使わないので Server でも Client でも描ける
import type { ReactNode } from "react";

import type { TraitKey } from "@/lib/scoring/types";

/** 別表B の形（表の行の順 = 項目順） */
const SHAPES: Readonly<Record<TraitKey, ReactNode>> = {
  // 協力性
  cooperativeness: (
    <>
      <circle cx="8.5" cy="12" r="6.5" />
      <circle cx="15.5" cy="12" r="6.5" />
    </>
  ),
  // 適応力
  adaptability: <path d="M12 2C12 2 5 10 5 15a7 7 0 0 0 14 0C19 10 12 2 12 2Z" />,
  // 優劣性
  deliberateness: (
    <>
      <rect x="3" y="13" width="5" height="9" rx="1" />
      <rect x="9.5" y="8" width="5" height="14" rx="1" />
      <rect x="16" y="2" width="5" height="20" rx="1" />
    </>
  ),
  // 謙虚さ
  humility: <path d="M12 22C12 14 6 12 3 5c7 0 9 4 9 8 0-4 2-8 9-8-3 7-9 9-9 17Z" />,
  // 反省力
  reflectiveness: (
    <>
      <path
        d="M12 4a8 8 0 1 0 8 8"
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
        strokeLinecap="round"
      />
      <path d="M11 0l6 4-6 4Z" />
    </>
  ),
  // 規則遵守力
  rule_compliance: <path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5Z" />,
  // こだわり
  persistence: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth={3} />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  // 感情の豊かさ
  emotionality: (
    <path d="M12 21C-1 12 3 2 9.5 5.5 11 6.3 12 8 12 8s1-1.7 2.5-2.5C21 2 25 12 12 21Z" />
  ),
  // 敏感さ
  sensitivity: (
    <path
      d="M1 12C5 5 19 5 23 12 19 19 5 19 1 12ZM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7Z"
      fillRule="evenodd"
    />
  ),
  // 自己肯定感
  self_esteem: <path d="M12 2l3 7 7 .6-5.3 4.7 1.7 7.2L12 17.8 5.6 21.5l1.7-7.2L2 9.6 9 9Z" />,
  // 革新的思考
  innovativeness: <path d="M12 2a7 7 0 0 0-4 12.7V18h8v-3.3A7 7 0 0 0 12 2ZM9 20h6v2H9Z" />,
  // 行動力
  activeness: <path d="M13 2L4 14h6l-1 8 9-12h-6Z" />,
  // 前向きさ
  positiveness: (
    <path
      d="M5 19L18 6M9 5.5h9.5V15"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  // リーダーシップ
  leadership: <path d="M5 2h2v20H5ZM7 3h13l-3.5 4.5L20 12H7Z" />,
  // 発想力
  creativity: <path d="M12 1l2.5 8.5L23 12l-8.5 2.5L12 23l-2.5-8.5L1 12l8.5-2.5Z" />,
  // コミュニケーション力
  communication: (
    <path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-6 5v-5H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
  ),
};

/** 特性のアイコン。width・height を付けない（.bgi が決める） */
export function SkillIcon(props: { readonly trait: TraitKey }) {
  return (
    <svg
      className="bgi"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[props.trait]}
    </svg>
  );
}
