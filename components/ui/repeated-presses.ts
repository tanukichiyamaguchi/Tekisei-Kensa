// ポップアップを開け閉めする操作を、続けて押したとき・押し続けたときの手当てと、背景を押したかの見分け方（pressedBackdrop。06 §2.4、11-2 §3.12、
// 11-8 §2.2.4）。dialog 要素は、Dialog・useModalDialog も、自分で dialog 要素を持つ部品も、openModal・closeModal で開け閉めする。すると、次の
// 2 つが効く（部品ごとに書かない）:
//   - 続けて押した分（ダブルクリックや、指で続けて押したときの 2 回目から）を、開いた・閉じたあとの画面に届かせない。そのままだと、開くボタンの
//     2 回目は、いま開いたポップアップの背景に当たってすぐ閉じるか、中のボタンを押す。閉じるボタン・「保存する」・背景の 2 回目は、下の画面の
//     一覧の行などを押して、結果詳細が開く（閲覧の監査ログも残る）。止めるのは、同じ所を、前に押してから 0.5 秒たたないうちに押した分だけで、
//     間をあけた分と、ほかの所を押した分は止めない。クリックの回数（detail）だけでは見分けられない（pointerdown には回数が無い。クリックも、
//     指で押した分は 1 のまま届くブラウザがあるかもしれない。後ろは推測で、確かめていない）
//   - Enter を押し続けた分（キーの自動の繰り返し）を、離すまで受けない。そのままだと、開く・閉じるボタンに焦点が移るたびに押したことになり、
//     開け閉めと、サーバへの要求をくり返す。止めるのは、押し続けている間に開いた・閉じたときだけで、文字の入力や改行を押し続けた分は
//     止めない。Space は、離したときに 1 回だけ押したことになるので、くり返さない
// 最後に押した所と時刻と、押し始めた所の要素は、このファイルを読み込んだページで、window の捕捉で覚える（開くボタンの側には、何も書かなくてよい）
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";

/** 続けて押したと数える間（ミリ秒）。お知らせの ANNOUNCEMENT_OPEN_GUARD_MS と同じ長さ（決め方の理由も同じ） */
const REPEAT_MS = 500;
/** 同じ所と数える範囲（px）。押した所から上下左右にこの長さまで（48px 四方。指で押すボタン 1 つ分の大きさ） */
const REACH_PX = 24;

/** 1 回押したときの event（押し下げたときの 2 つと、離してクリックになったとき。指のときの mousedown は、離したあとに届く） */
const PRESSES = ["pointerdown", "mousedown", "click"] as const;

type Area = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/** キーで（か、スクリプトの click() で）押したクリックか。押した所は無く、座標は、画面の左上のすみ（0, 0）などになる */
const pressedByKey = ({ type, detail }: MouseEvent): boolean => type === "click" && detail === 0;

/**
 * 続けて押した分を、いまの画面のものに届かせない。止めるのは、area（画面の座標）の中で、前のクリック（初めは pressedAt）から 0.5 秒たっていない
 * 分（止めたクリックも数える）だけ。window の捕捉で受けて、リンクの移動などの既定の動きと、React の部品に届くことの両方を止める。ほかの所を
 * 押すか、間をあけて押すか、キーで押すと、それは通して、見るのをやめる。返す関数でもやめる
 */
export function ignoreRepeatedPresses(area: Area, pressedAt: number): () => void {
  let last = pressedAt;
  const onPress = (event: MouseEvent): void => {
    const { clientX: x, clientY: y, timeStamp } = event;
    const inside = area.left <= x && x <= area.right && area.top <= y && y <= area.bottom;
    if (inside && !pressedByKey(event) && timeStamp - last < REPEAT_MS) {
      event.preventDefault();
      event.stopPropagation();
      if (event.type === "click") last = timeStamp;
      return;
    }
    stop();
  };
  const stop = (): void => {
    for (const type of PRESSES) window.removeEventListener(type, onPress, true);
  };
  for (const type of PRESSES) window.addEventListener(type, onPress, true);
  return stop;
}

interface Press {
  readonly x: number;
  readonly y: number;
  /** 押した時刻（event の timeStamp） */
  readonly at: number;
  /** 押し始めた所の要素（分からなければ null） */
  readonly start: EventTarget | null;
  /** この分でポップアップが開いたか */
  opened: boolean;
}

/** 最後に押した分（マウスと指） */
let lastPress: Press | null = null;
/** 押し下げた所の要素（クリックになると、lastPress に移す） */
let pressStart: EventTarget | null = null;
/** Enter の自動の繰り返しを止めているか（開いた・閉じたあと、次に新しくキーを押すまで） */
let ignoringHeldEnter = false;
let stopIgnoring: () => void = () => undefined;

/**
 * 押し始めた所を覚える。クリックの相手は、mousedown の所と離した所で決まるので、あとに届く mousedown（指では、離したあと）で覚え直す。pointerdown
 * でも覚えるのは、その既定の動きが止められると、mousedown が届かないため
 */
function rememberStart({ target }: MouseEvent): void {
  pressStart = target;
}

function rememberPress(event: MouseEvent): void {
  const { clientX: x, clientY: y, timeStamp: at } = event;
  lastPress = pressedByKey(event) ? null : { x, y, at, start: pressStart, opened: false };
  pressStart = null;
}

function onKeyDown(event: KeyboardEvent): void {
  if (!event.repeat) {
    // 新しくキーを押した（このあとに閉じたら、前に押した分でなく、キーで閉じたことになる）
    ignoringHeldEnter = false;
    lastPress = null;
  } else if (ignoringHeldEnter && event.key === "Enter") {
    event.preventDefault();
  }
}

// ブラウザで読み込んだときだけ（サーバの描画では、globalThis に addEventListener が無い）
globalThis.addEventListener?.("pointerdown", rememberStart, true);
globalThis.addEventListener?.("mousedown", rememberStart, true);
globalThis.addEventListener?.("click", rememberPress, true);
globalThis.addEventListener?.("keydown", onKeyDown, true);

/** press の続きと、押し続けている Enter の繰り返しを、いまの画面に届かせない（press が null なら Enter だけ） */
function ignoreRepeatsOf(press: Press | null): void {
  ignoringHeldEnter = true;
  stopIgnoring();
  stopIgnoring =
    press === null
      ? () => undefined
      : ignoreRepeatedPresses(
          {
            left: press.x - REACH_PX,
            right: press.x + REACH_PX,
            top: press.y - REACH_PX,
            bottom: press.y + REACH_PX,
          },
          press.at,
        );
}

/** ポップアップが開いた（中身が替わった）すぐあとに呼ぶ。開くのに押した分の続きを届かせない */
export function popupOpened(): void {
  ignoreRepeatsOf(lastPress);
  if (lastPress !== null) lastPress.opened = true;
}

/**
 * ポップアップが閉じた（開いたまま、画面を移って無くなった）すぐあとに呼ぶ。閉じるのに押した分の続きを届かせない。開いてから何も押さずに
 * 閉じたとき（画面の幅が変わったときなど）は、次に押した分を、開くのに押した所でも受ける
 */
export function popupClosed(): void {
  ignoreRepeatsOf(lastPress?.opened === true ? null : lastPress);
}

/**
 * Enter を押し続けたときの自動の繰り返しでは、ボタンを押したことにしない（ボタンの onKeyDown に付ける）。上の手当ては、ポップアップを開け閉めしたときに
 * だけ効くので、それに頼れないボタンに付ける: 失敗するとまたすぐ押せて、押すたびに要求を送る「ログアウト」と、自分で手当てをするお知らせの「閉じる」
 */
export function ignoreEnterRepeat(event: ReactKeyboardEvent): void {
  if (event.key === "Enter" && event.repeat) event.preventDefault();
}

/** dialog 要素をモーダルで開く（showModal()） */
export function openModal(dialog: HTMLDialogElement): void {
  dialog.showModal();
  popupOpened();
}

/** dialog 要素を閉じる（close()） */
export function closeModal(dialog: HTMLDialogElement): void {
  dialog.close();
  popupClosed();
}

/**
 * 背景を押したか（背景の要素の onClick で呼ぶ）。中の部品を押した分は数えない。中から背景まで引きずって離した分（欄の値や文を選ぶときなど。クリックの
 * 相手は、押し始めた所と離した所の両方を含む、背景の要素になる）も、押し始めた所で見分けて数えない（押し始めた所が分からないとき（スクリプトの
 * クリックなど）は、相手だけで見る）。続けて押した 2 回目からのクリック（detail が 2 以上。ダブルクリックと数える間を 0.5 秒より長くしている人の、
 * 開くボタンのダブルクリックなど）も数えない
 */
export const pressedBackdrop = ({
  detail,
  target,
  currentTarget,
}: ReactMouseEvent<HTMLElement>): boolean =>
  detail <= 1 && target === currentTarget && (lastPress?.start ?? target) === target;
