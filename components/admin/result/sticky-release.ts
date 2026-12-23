// 留まる要素（position: sticky）が、スクロールする領域を動かすと留まりが外れて流れ始めるまでの距離。結果詳細の目次の焦点の処理（ResultToc。
// 育て方の左のカード。11-4 §2.13）と、類似分析の一覧の焦点の処理（similarity/reveal-rank-button.ts。11-5 §2.3.9）が使う

/** 留まっている sticky の要素が、領域を動かすと留まりが外れて流れ始めるまでの距離（親の中身の下端と、要素の下端の差。px） */
export function stickyReleaseDistance(sticky: HTMLElement): number {
  const parent = sticky.parentElement;
  if (!parent) return 0;
  const style = getComputedStyle(parent);
  const contentBottom =
    parent.getBoundingClientRect().bottom -
    (Number.parseFloat(style.paddingBottom) || 0) -
    (Number.parseFloat(style.borderBottomWidth) || 0);
  return Math.max(0, contentBottom - sticky.getBoundingClientRect().bottom);
}
