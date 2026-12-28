"use client";
// 新機能のお知らせ 1 つのポップアップ（11-8 §2.8.2〜§2.8.6。参照元定義の Popup A・D・E。見た目は別表B）。AnnouncementGate が、お知らせごとに
// 作り直して開く。文言は announcements.ts の定数。
//   - 形: 暗幕の層 dialog.ann-layer の中に箱 .ann-box を 1 つ置き、本文（お知らせ A・D と E の 2 つの形）・「閉じる」・注記を並べる。画面に
//     収まらないときは、箱の中でなく層ごと縦に動く（§2.2.4）
//   - 開閉: useModalDialog が、マウントのあとに showModal() で開き（サーバの描画では閉じた形）、最初のボタン「閉じる」へ焦点を移す。閉じるのは
//     「閉じる」だけで、Esc でも暗幕のクリックでも閉じない
//   - 参照元と違う所: 1 つずつ出す（AnnouncementGate）。絵文字と「✦」は自作の SVG（§2.8.6。K-05）。「閉じる」へ焦点を移し、見出し 2 を読み上げの
//     名前にする（06 §2.4）
//   - 開いたら層を先頭に戻す: 「閉じる」は箱の下の方にあるので、焦点を移すと、低い画面では層が下へ動き、見出しが画面の上に隠れる。見出しから
//     読めるように戻す（焦点は「閉じる」のまま）。焦点による動きを遅らせて行うブラウザがあるかもしれない（Safari。推測で、確かめていない）
//     ので、次のフレームでもう 1 回戻す
//   - 続けて押したときの守り: 閉じると、すぐに次のお知らせが開いて「閉じる」に焦点が移り、前の「閉じる」とほぼ同じ場所に重なることもあるので、
//     続けて押すと次のお知らせまで閉じる。一度閉じたお知らせは画面からは戻せないので、読まないうちに閉じないように、次の 2 つでは閉じない
//     （見てから 1 回ずつ押す操作は変わらない）
//       1. Enter を押し続けたときの、キーの自動の繰り返し
//       2. お知らせが開いてから、または前に押してから、0.5 秒（ANNOUNCEMENT_OPEN_GUARD_MS）たっていない操作。閉じなかった分も「前に押した」に
//          数えるので、何回続けて押しても、閉じるのは初めの 1 つだけ。クリックの回数（detail）では見ない（Chrome は 1・2・3 のあと 1 に戻り、
//          指の 2 回目も 1 のまま届くブラウザがあるかもしれない（iPhone の Safari。推測で、確かめていない））
//   - 閉じたすぐあとの手当て: 「閉じる」を続けて押した分を、次に現れたものに届かせない（repeated-presses.ts。「閉じる」のあった所で押した分を
//     止める）。閉じると「閉じる」は無くなるので、そのままだと、二重クリックの 2 回目は、次のお知らせでは文の上などに当たって、文字が選ばれ、
//     焦点が「閉じる」から外れる。最後のお知らせのあとは、下の画面の一覧の行などに当たって、結果詳細が開く（閲覧の監査ログも残る）。最後の
//     お知らせを閉じたら、次の Tab が、ページを開いたときと同じに先頭の部品から始まるようにする（after-close.ts）
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import { restartTabOrder } from "./after-close";
import { HandshakeIcon, TargetIcon } from "./announcement-icons";
import { ChatIcon, SparkIcon, SproutIcon, UserIcon } from "@/components/admin/result/ai/ai-icons";
import { ignoreRepeatedPresses } from "@/components/ui/repeated-presses";
import { useModalDialog } from "@/components/ui/useModalDialog";
import {
  ANNOUNCEMENT_CLOSE,
  ANNOUNCEMENT_FOOTNOTE,
  ANNOUNCEMENT_HOWTO,
  ANNOUNCEMENT_OPEN_GUARD_MS,
  type AnnouncementContent,
  type AnnouncementIcon,
  type TextPart,
} from "@/lib/presentation/announcements";

/** お知らせのポップアップの閉じ方（§2.8.2。Esc でも暗幕のクリックでも閉じない） */
export const ANNOUNCEMENT_DIALOG_OPTIONS = { closeOnEsc: false, closeOnBackdrop: false } as const;

/** 項目のアイコン（§2.8.6） */
const ICONS: Readonly<Record<AnnouncementIcon, ReactNode>> = {
  user: <UserIcon />,
  chat: <ChatIcon />,
  sprout: <SproutIcon />,
  target: <TargetIcon />,
  handshake: <HandshakeIcon />,
};

export function AnnouncementDialog({
  content,
  last,
  onClose,
}: {
  readonly content: AnnouncementContent;
  /** 最後のお知らせか（閉じると、次のお知らせでなく、下の画面に戻る） */
  readonly last: boolean;
  /** 「閉じる」を押したとき（dialog を閉じたあとに呼ぶ） */
  readonly onClose: () => void;
}) {
  const titleId = useId();
  const openedAt = useRef(0);
  /** 最後に押した時刻（閉じなかった分も数える）。まだ押していなければ、開いた時刻 */
  const pressedAt = useRef(0);
  const { ref, onCancel, onClick } = useModalDialog({ open: true, ...ANNOUNCEMENT_DIALOG_OPTIONS });

  // フックの effect（showModal() と「閉じる」への焦点）のあとに動く
  useEffect(() => {
    const layer = ref.current;
    const toTop = () => layer?.scrollTo(0, 0);
    openedAt.current = performance.now();
    pressedAt.current = openedAt.current;
    toTop();
    const frame = requestAnimationFrame(toTop);
    return () => cancelAnimationFrame(frame);
  }, [ref]);

  const close = (event: MouseEvent<HTMLButtonElement>): void => {
    // 届いた時刻でなく押した時刻で見る（画面が忙しいと、続けて押した分が遅れて届く。開くより前に押した分が、開いたあとに届くこともある）
    const at = event.timeStamp;
    const tooSoon =
      Math.abs(at - openedAt.current) < ANNOUNCEMENT_OPEN_GUARD_MS ||
      at - pressedAt.current < ANNOUNCEMENT_OPEN_GUARD_MS;
    pressedAt.current = at;
    if (tooSoon) return;
    const button = event.currentTarget.getBoundingClientRect(); // 閉じると測れない
    // 呼ぶ側がこの部品を外す前に閉じる（焦点が開く前の要素へ戻り、この中に出ていた通知も元の場所へ戻る）
    ref.current?.close();
    ignoreRepeatedPresses(button, at);
    if (last) restartTabOrder(ref.current);
    onClose();
  };

  const Body = content.variant === "e" ? NumberedBody : AdvisorBody;
  return (
    <dialog
      ref={ref}
      className="ann-layer"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onCancel={onCancel}
      onClick={onClick}
    >
      <div className={`ann-box ann-box--${content.variant}`}>
        <Body titleId={titleId} content={content} />
        <button type="button" className="ann-close" onClick={close} onKeyDown={ignoreEnterRepeat}>
          {ANNOUNCEMENT_CLOSE}
        </button>
        <p className="ann-footnote">{ANNOUNCEMENT_FOOTNOTE}</p>
      </div>
    </dialog>
  );
}

/** Enter を押し続けたときの自動の繰り返しでは、ボタンを押したことにしない */
function ignoreEnterRepeat(event: KeyboardEvent<HTMLButtonElement>): void {
  if (event.key === "Enter" && event.repeat) event.preventDefault();
}

interface BodyProps {
  /** 見出し 2 の id（dialog の aria-labelledby が指す） */
  readonly titleId: string;
  readonly content: AnnouncementContent;
}

/** お知らせ A・D の本文（§2.8.3・§2.8.4）。見出しの帯、アイコンの付いた項目、使い方 */
function AdvisorBody({ titleId, content }: BodyProps) {
  return (
    <div className={`ann-${content.variant}`}>
      <div className="ann-head">
        <span className="ann-badge">{content.badge}</span>
        <Title id={titleId} lines={content.titleLines} />
        <p className="ann-lead">
          <TextParts parts={content.lead} />
        </p>
      </div>
      <div className="ann-body">
        {content.items.map((item, i) => (
          <div key={item.text} className="ann-feat">
            <span className={`ann-ic ann-ic${i + 1}`} aria-hidden="true">
              {item.icon === null ? null : ICONS[item.icon]}
            </span>
            <div>
              <p className="ann-ft-t">{item.title}</p>
              <p className="ann-ft-d">{item.text}</p>
            </div>
          </div>
        ))}
        <div className="ann-howto">
          <span className="ann-ht-k">{ANNOUNCEMENT_HOWTO}</span>
          <p className="ann-ht-v">
            <TextParts parts={content.howto ?? []} />
          </p>
        </div>
      </div>
    </div>
  );
}

/** お知らせ E の本文（§2.8.5）。番号の付いた文と注記（番号は文字なので、読み上げにも残る） */
function NumberedBody({ titleId, content }: BodyProps) {
  return (
    <div className="ann-box__body--e">
      <div className="ann-e">
        <span className="ann-bd">{content.badge}</span>
        <Title id={titleId} lines={content.titleLines} />
        <p className="ann-ld">
          <TextParts parts={content.lead} />
        </p>
        <ol>
          {content.items.map((item, i) => (
            <li key={item.text}>
              <span className="ann-num">{i + 1}</span>
              <span>{item.text}</span>
            </li>
          ))}
        </ol>
        <p className="ann-nt">{content.note}</p>
      </div>
    </div>
  );
}

/** 見出し 2（2 行） */
function Title(props: { readonly id: string; readonly lines: readonly [string, string] }) {
  return (
    <h2 id={props.id}>
      {props.lines[0]}
      <br />
      {props.lines[1]}
    </h2>
  );
}

/** 太字と星のある文。太字は部分ごとに b の要素 1 つで、星（参照元の「✦」）は文字の前に描く */
function TextParts(props: { readonly parts: readonly TextPart[] }) {
  return props.parts.map((part, i) => {
    const text = (
      <>
        {part.spark ? <SparkIcon /> : null}
        {part.text}
      </>
    );
    return part.bold ? <b key={i}>{text}</b> : <Fragment key={i}>{text}</Fragment>;
  });
}
