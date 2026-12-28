"use client";
// 画面下部の通知（06 §2.5、11-2 §2.20・§3.12、11-3 §2.20）。1 件ずつ出し、新しい通知は前の通知を置き換えて表示の時間を数え直す。
// 時間は情報 2.2 秒・エラー 6 秒（durationMs で上書き）。title は本文の前の行に出す。shape: "pill" は丸形の見た目（在籍・退職の
// 保存の通知。class に toast--pill を足すだけで、位置と色は同じ）。読み上げは通知の要素の role（エラーは alert、ほかは status）で、
// 空の role="status" の領域は置かない。clear は、出ている通知をすぐに消す（認証の画面と「ログアウト」が、もう一度送り始めるときに、前の失敗の
// 通知を消す。成功を通知でなく画面の形や移動で示すので、消さないと、成功のあとにも残る）。
// モーダルの dialog 要素が開いている間に出した通知は、その dialog の中に描く（showModal の外は inert で、暗幕の下になり読み上げられない
// ため）。その dialog が閉じたら元の場所に戻す。最初の描画ではポータルを使わない（サーバの描画で使えるように）。
// 位置は画面の下端から 28px（CSS）。次の 2 つのときだけ上げる（placeRegion）:
//   - スマートフォンとタブレットで、画面のキーボードが出ている間。画面の枠の高さは変わらず、下に固定した通知がキーボードの下に隠れるので、
//     見えている範囲（visualViewport）の下端から 28px になるようにする
//   - avoid に渡された要素（失敗を知らせて、もう一度押してもらうボタン）に重なるとき。通知の下になったボタンは、通知が消えるまで、マウスでも
//     指でも押せないので、その要素のすぐ上に出す
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type ToastKind = "info" | "error";

export interface ToastOptions {
  readonly kind?: ToastKind;
  /** 本文の前の行に出す見出し（削除の通知の「完了」。11-2 §2.20） */
  readonly title?: string;
  /** 表示の時間（ミリ秒）。省くと情報 2,200・エラー 6,000 */
  readonly durationMs?: number;
  /** 丸形の見た目（在籍・退職の通知。11-3 §2.20） */
  readonly shape?: "pill";
  /** この要素に重なるなら、そのすぐ上に出す（重ならなければ、ふだんの位置のまま） */
  readonly avoid?: Element;
}

interface ToastItem {
  readonly id: number;
  readonly kind: ToastKind;
  readonly title: string | null;
  readonly message: string;
  readonly shape: "pill" | null;
  readonly avoid: Element | null;
}

interface ToastApi {
  /** 2 つ目の引数は今の種類（"info"・"error"）か、種類・見出し・時間の指定 */
  readonly show: (message: string, options?: ToastKind | ToastOptions) => void;
  /** 出ている通知を消す（無ければ何もしない） */
  readonly clear: () => void;
}

const ToastContext = createContext<ToastApi | null>(null);
/** 表示の時間（11-2 §2.20。エラーは今のまま） */
export const TOAST_INFO_MS = 2200;
export const TOAST_ERROR_MS = 6000;
let nextId = 1;

/** 通知の要素の class（toast に、エラーなら toast--error、丸形なら toast--pill を足す） */
function toastClassName(item: ToastItem): string {
  return [
    "toast",
    item.kind === "error" ? "toast--error" : null,
    item.shape === "pill" ? "toast--pill" : null,
  ]
    .filter((name) => name !== null)
    .join(" ");
}

/** avoid の要素との間（px）。要素の焦点の枠（外側 4px まで）にも重ならない */
const AVOID_GAP_PX = 12;

/**
 * 通知の領域の位置を決める。CSS の位置から、見えている範囲の下に隠れる分だけ上げ、その位置で avoid の要素に重なるなら、要素の上まで上げる
 * （見えている範囲の上に出てしまうほど低い画面では上げない。重なっても、読めるほうを取る）。どちらも無ければ、CSS の位置のまま
 */
function placeRegion(region: HTMLElement, avoid: Element | null): void {
  region.style.marginBottom = ""; // CSS の位置で測る
  const box = region.getBoundingClientRect();
  const viewport = globalThis.visualViewport; // 古いブラウザには無い
  let lift = 0;
  if (viewport) {
    const gap = Number.parseFloat(getComputedStyle(region).bottom);
    const hidden = Math.ceil(box.bottom + gap - (viewport.offsetTop + viewport.height));
    if (hidden > 1) lift = hidden;
  }
  if (avoid) {
    const part = avoid.getBoundingClientRect();
    const overlaps =
      box.left < part.right &&
      part.left < box.right &&
      box.top - lift < part.bottom &&
      part.top < box.bottom - lift;
    const above = Math.ceil(box.bottom - part.top + AVOID_GAP_PX);
    if (overlaps && box.top - above >= (viewport?.offsetTop ?? 0)) lift = above;
  }
  if (lift > 0) region.style.marginBottom = `${lift}px`;
}

/** 開いているモーダルの dialog 要素（無ければ null。:modal を読めない古いブラウザでも null） */
function openModalDialog(): HTMLDialogElement | null {
  try {
    return document.querySelector<HTMLDialogElement>("dialog:modal");
  } catch {
    return null;
  }
}

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const [host, setHost] = useState<HTMLDialogElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const regionRef = useRef<HTMLDivElement>(null);

  const show = useCallback((message: string, options?: ToastKind | ToastOptions) => {
    const o: ToastOptions = typeof options === "string" ? { kind: options } : (options ?? {});
    const kind = o.kind ?? "info";
    const id = nextId++;
    if (timer.current !== null) clearTimeout(timer.current);
    setHost(openModalDialog());
    setItem({
      id,
      kind,
      title: o.title ?? null,
      message,
      shape: o.shape ?? null,
      avoid: o.avoid ?? null,
    });
    timer.current = setTimeout(
      () => {
        timer.current = null;
        setItem((current) => (current?.id === id ? null : current));
      },
      o.durationMs ?? (kind === "error" ? TOAST_ERROR_MS : TOAST_INFO_MS),
    );
  }, []);

  const clear = useCallback(() => setItem(null), []); // 残った時間は、次の show が止める

  useEffect(() => {
    if (!host) return;
    // 描いた先の dialog が閉じたら（すでに閉じていたら）元の場所に戻す
    if (!host.open || !host.isConnected) {
      setHost(null);
      return;
    }
    const onClose = () => setHost(null);
    host.addEventListener("close", onClose);
    return () => host.removeEventListener("close", onClose);
  }, [host]);

  // 描く前に位置を決め（ふだんの位置に一瞬出てから動くのを見せない）、見えている範囲が変わるたびに決め直す。よける要素があれば、画面の大きさが
  // 変わったときと、スクロール（ポップアップの中など、ページの中の部品のものも。捕捉で受ける）で要素が動いたときも
  useLayoutEffect(() => {
    const region = regionRef.current;
    if (!item || !region) return;
    const update = () => placeRegion(region, item.avoid);
    update();
    const targets = [globalThis.visualViewport, item.avoid ? window : null];
    for (const target of targets) {
      target?.addEventListener("resize", update);
      target?.addEventListener("scroll", update, { capture: true });
    }
    return () => {
      for (const target of targets) {
        target?.removeEventListener("resize", update);
        target?.removeEventListener("scroll", update, { capture: true });
      }
    };
  }, [item, host]);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const api = useMemo(() => ({ show, clear }), [show, clear]);
  const region = (
    <div ref={regionRef} className="toast-region">
      {item ? (
        <div
          key={item.id}
          className={toastClassName(item)}
          role={item.kind === "error" ? "alert" : "status"}
        >
          {item.title !== null ? <span className="toast__title">{item.title}</span> : null}
          {item.message}
        </div>
      ) : null}
    </div>
  );
  return (
    <ToastContext.Provider value={api}>
      {children}
      {host ? createPortal(region, host) : region}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("ToastProvider の内側で使ってください");
  return api;
}
