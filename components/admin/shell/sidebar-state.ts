// サイドメニューの展開・折りたたみの状態（11-8 §2.3.4）。折りたたみのボタンで切り替えた形（"expanded" | "collapsed"。切り替えて
// いなければ null）を、ブラウザのメモリ（このモジュールの変数）に持つ。サイドメニューでの画面の移動（next/link）では残り、ページを
// 読み込み直すと null（初めの形）に戻る（参照元どおり保存しない）。Cookie・sessionStorage・localStorage には置かない。
// Client Component から useSyncExternalStore で読む（components/admin/classification/view-state.ts と同じ作り）。画面を移った先の枠も、
// 最初の描画から同じ形になる。
//   - useMenuOverride: 切り替えた形。枠の根の data-menu（null は "auto"）に写す（AdminShellRoot）。サーバの描画では null
//   - useMenuMode: 今の形（展開・折りたたみ・狭い表示）。MENU_MEDIA の 3 つのメディアクエリ（別表A の @media と同じ文字）が当たるかと
//     切り替えた形から resolveMenuModeFromMedia で決める（画面の幅の整数 window.innerWidth は使わない。拡大率で幅が小数のとき、CSS と
//     ずれないように）。折りたたみのボタンの名前と aria-expanded、ツールチップを出すか、重ねて出すメニューを閉じるかに使う。サーバの
//     描画では展開（初めの形の見た目は CSS のメディアクエリが決める）
// 書き換え（setMenuOverride）は折りたたみのボタンのクリックからだけ行う（サーバのモジュールの変数は書かない。リクエストをまたいで
// 状態が混ざらないように）
import { useSyncExternalStore } from "react";

import {
  MENU_MEDIA,
  resolveMenuModeFromMedia,
  type MenuMode,
} from "@/lib/presentation/admin-navigation";

/** 折りたたみのボタンで切り替えた形（切り替えていなければ null） */
export type MenuOverride = "expanded" | "collapsed" | null;

let override: MenuOverride = null;
const listeners = new Set<() => void>();

export function subscribeMenuOverride(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** ブラウザでの今の値（useSyncExternalStore の getSnapshot） */
export function getMenuOverride(): MenuOverride {
  return override;
}

/** サーバの描画の値（useSyncExternalStore の getServerSnapshot）。いつも null（切り替えていない） */
export function getServerMenuOverride(): MenuOverride {
  return null;
}

/** 切り替えた形を書き、購読者に知らせる（折りたたみのボタンのクリックからだけ呼ぶ） */
export function setMenuOverride(next: "expanded" | "collapsed"): void {
  override = next;
  for (const listener of [...listeners]) listener();
}

export function useMenuOverride(): MenuOverride {
  return useSyncExternalStore(subscribeMenuOverride, getMenuOverride, getServerMenuOverride);
}

/** 形を決める 3 つのメディアクエリ（MENU_MEDIA のキー） */
const MEDIA_KEYS = ["narrow", "overridable", "collapsedByDefault"] as const;

/** 形の材料（3 つのメディアクエリが当たるかと、切り替えた形）のどれかが変わったら知らせる */
export function subscribeMenuMode(listener: () => void): () => void {
  const queries = MEDIA_KEYS.map((key) => window.matchMedia(MENU_MEDIA[key]));
  for (const query of queries) query.addEventListener("change", listener);
  const unsubscribeOverride = subscribeMenuOverride(listener);
  return () => {
    for (const query of queries) query.removeEventListener("change", listener);
    unsubscribeOverride();
  };
}

/** ブラウザでの今の形（useSyncExternalStore の getSnapshot） */
export function getMenuMode(): MenuMode {
  const matches = (key: (typeof MEDIA_KEYS)[number]): boolean =>
    window.matchMedia(MENU_MEDIA[key]).matches;
  return resolveMenuModeFromMedia(
    {
      narrow: matches("narrow"),
      overridable: matches("overridable"),
      collapsedByDefault: matches("collapsedByDefault"),
    },
    getMenuOverride(),
  );
}

/** サーバの描画の形（useSyncExternalStore の getServerSnapshot）。いつも展開 */
export function getServerMenuMode(): MenuMode {
  return "expanded";
}

export function useMenuMode(): MenuMode {
  return useSyncExternalStore(subscribeMenuMode, getMenuMode, getServerMenuMode);
}
