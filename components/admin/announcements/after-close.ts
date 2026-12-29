// 最後のお知らせの「閉じる」を押したすぐあとの手当て（11-8 §2.8.2。アプリ）。AnnouncementDialog が、dialog を閉じたすぐあとに呼ぶ。続けて押した分の
// 手当ては、ほかのポップアップと同じ部品（components/ui/repeated-presses.ts）

/**
 * 最後のお知らせを閉じて、下の画面に戻ったときの焦点。開く前に焦点のあった部品があれば、ブラウザがそこへ戻している。無ければ（ページを開いた直後は
 * いつもそう）、次の Tab が、ページを開いたときと同じに、先頭の部品から始まるようにする。そのままだと、外れたお知らせ（layer）のあった所（本文の
 * 終わり）から続いて、ページの外（ブラウザの欄）へ出る。始まる所は、body に一度焦点を移すと先頭に戻る（body は、焦点を受けない元の形に戻す）
 */
export function restartTabOrder(layer: HTMLDialogElement | null): void {
  const { activeElement, body } = document;
  if (activeElement !== body && !layer?.contains(activeElement)) return;
  body.tabIndex = -1;
  body.focus({ preventScroll: true });
  body.removeAttribute("tabindex");
}
