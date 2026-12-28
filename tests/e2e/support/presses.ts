// ポップアップとメニューを開け閉めする操作を、続けて押す・押し続ける（06 §2.4。components/ui/repeated-presses.ts の確かめ）。お知らせの「閉じる」
// （11-8 §2.8.2）にも使う。
// 続けて押したことになるかは、押した時刻の差（0.5 秒）で決まるので、機械の速さで変わらないように、時刻を決めて押す（ブラウザの DevTools の
// プロトコルで、押した時刻を付けて送る。ページに届く event の timeStamp になる）
import type { Locator, Page } from "@playwright/test";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** 部品の真ん中の位置（画面の外にあれば、画面の中に入れてから測る） */
export async function centerOf(part: Locator): Promise<Point> {
  await part.scrollIntoViewIfNeeded();
  return part.evaluate((el) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  });
}

/**
 * 時刻 at（Date.now() と同じ数え方のミリ秒）に、1 回押す。by は、マウスか指（指は、hasTouch の画面で使う）。clickCount は、マウスで続けて押した
 * 何回目か（event の detail）
 */
export async function pressAt(
  page: Page,
  { x, y }: Point,
  at: number,
  { by = "mouse", clickCount = 1 }: { by?: "mouse" | "touch"; clickCount?: number } = {},
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const timestamp = at / 1_000;
  if (by === "touch") {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
      timestamp,
    });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp });
  } else {
    for (const type of ["mousePressed", "mouseReleased"] as const) {
      const button = { button: "left", clickCount } as const;
      await cdp.send("Input.dispatchMouseEvent", { type, x, y, ...button, timestamp });
    }
  }
  await cdp.detach();
}

/** 同じ所を 0.3 秒おいて 2 回押す（マウスでは、2 回目のクリックの detail も 1 のまま。クリックの回数で見分けられないブラウザの形） */
const spaced = (by: "mouse" | "touch") => async (page: Page, point: Point) => {
  const first = Date.now();
  await pressAt(page, point, first, { by });
  await pressAt(page, point, first + 300, { by });
};

/**
 * 同じ所を続けて 2 回押すやり方。どれも、2 回目は、1 回目が効いたあとの画面（開いたポップアップの上か、閉じたあとの下の画面）に当たる。
 * ダブルクリックは、すぐ続けて押し、2 回目のクリックの detail は 2
 */
export const PRESS_TWICE = {
  ダブルクリック: (page: Page, { x, y }: Point) => page.mouse.dblclick(x, y),
  "0.3 秒おいた 2 回のクリック": spaced("mouse"),
} as const;

/** 指で続けて 2 回押す（hasTouch の画面で使う） */
export const tapTwice = spaced("touch");

/** 間をあけて（前に続けて押した分から 0.5 秒より長く）、1 回押す */
export const pressLater = (page: Page, point: Point): Promise<void> =>
  pressAt(page, point, Date.now() + 1_000);

/**
 * これから、ページの部品に届くクリックを集める（window で止められた分は入らない）。返す関数は、集めるのをやめて、当たったもの（ボタンなどの部品か、
 * 表の行。どちらでもなければ要素）の名前を、届いた順に返す
 */
export async function watchClicks(page: Page): Promise<() => Promise<string[]>> {
  const watching = await page.evaluateHandle(() => {
    const seen: string[] = [];
    const onClick = ({ target }: MouseEvent) => {
      if (!(target instanceof Element)) return;
      seen.push((target.closest("button, a, input, select, label, tr") ?? target).tagName);
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      return seen;
    };
  });
  return async () => {
    const seen = await watching.evaluate((stop) => stop());
    await watching.dispose();
    return seen;
  };
}

/**
 * 焦点のある部品でキーを押し続けて離す（離さずに down を重ねると、2 回目からは、キーの自動の繰り返しになる）。回数は偶数にして、開け閉めを
 * くり返すと、終わりが初めと同じ形（開くボタンなら、閉じたまま）になるようにする
 */
export async function holdKey(page: Page, key: "Enter" | "Space"): Promise<void> {
  for (let count = 0; count < 12; count += 1) await page.keyboard.down(key);
  await page.keyboard.up(key);
}
