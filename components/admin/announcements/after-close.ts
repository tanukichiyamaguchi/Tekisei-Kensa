// お知らせの「閉じる」を押したすぐあとの手当て（11-8 §2.8.2。アプリ）。AnnouncementDialog が、dialog を閉じたすぐあとに呼ぶ
import { ANNOUNCEMENT_OPEN_GUARD_MS } from "@/lib/presentation/announcements";

/** 1 回押したときの event（ボタンを押し下げたときと、離してクリックになったとき。指のときは、離したあとに続けて届く） */
const PRESSES = ["mousedown", "click"] as const;

/**
 * 「閉じる」を続けて押した分を、次に現れたもの（次のお知らせか、下の画面）に届かせない。閉じると「閉じる」は無くなるので、そのままだと、二重クリックの
 * 2 回目は、次のお知らせでは文の上などに当たって、文字が選ばれ、焦点が「閉じる」から外れる。下の画面では一覧の行などに当たって、結果詳細が開く
 * （閲覧の監査ログも残る）。止めるのは、「閉じる」のあった所（area。画面の座標）で、前のクリックから 0.5 秒たっていない分（止めたクリックも数える）だけ。
 * window の捕捉で受けて、リンクの移動などの既定の動きと、React の部品に届くことの両方を止める。ほかの所を押すか、間をあけて押すと、それは通して、見るのを
 * やめる
 */
export function ignoreRepeatedPresses(area: DOMRect, pressedAt: number): void {
  let last = pressedAt;
  const onPress = (event: MouseEvent): void => {
    const { clientX: x, clientY: y, timeStamp } = event;
    const inside = area.left <= x && x <= area.right && area.top <= y && y <= area.bottom;
    if (inside && timeStamp - last < ANNOUNCEMENT_OPEN_GUARD_MS) {
      event.preventDefault();
      event.stopPropagation();
      if (event.type === "click") last = timeStamp;
      return;
    }
    for (const type of PRESSES) window.removeEventListener(type, onPress, true);
  };
  for (const type of PRESSES) window.addEventListener(type, onPress, true);
}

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
