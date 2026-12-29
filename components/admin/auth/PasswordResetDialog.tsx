"use client";
// パスワード再設定のポップアップ（11-8 §2.13.1。参照元定義の Popup Reset Password。見た目は別表D の 4）。ログイン画面の「パスワードを
// 忘れた方はこちら」と、アカウント画面の「変更する」が開く。dialog.pwr-dialog は、呼ぶ側が .admin-root の中に置く（§2.2.6。ログインの
// form の中には置かない。中身も form のため）。dialog はいつも描き、中身は開いている間だけ描く（閉じると、入力と送信の結果を捨てる。
// 開き直すと、入力の形と初めの値に戻る）。
//   - 入力の形 form.pwr-form: 見出しと本文、メールアドレスの欄、「閉じる」と「送信する」（欄が空のときと送信中は押せない。送信中も
//     「閉じる」は使える）。送信の動きは password-reset-flow.ts の requestReset: 形が正しくなければ送らずに欄を誤りの色にし、通信の
//     失敗はエラーの通知だけで入力の形のまま
//   - 送信のあとの形 div.pwr-sent: 登録の有無にかかわらず同じ（K-31 ③）。見出し「メールをご確認ください」は、初めから空で置いた
//     見えない role="status" の領域にも入れて読み上げる
// 開閉・元の要素へ戻す・Esc は useModalDialog（暗幕のクリックでは閉じない）。焦点は、開いたら欄、送信のあとは「閉じる」
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";

import { requestReset } from "./password-reset-flow";
import { MailOutlineIcon } from "@/components/admin/shell/shell-icons";
import { popupOpened } from "@/components/ui/repeated-presses";
import { useToast } from "@/components/ui/Toast";
import { useModalDialog } from "@/components/ui/useModalDialog";
import { AUTH_TEXTS } from "@/lib/presentation/auth-texts";
import { requestPasswordReset } from "@/lib/utils/admin-auth";

export interface PasswordResetDialogProps {
  readonly open: boolean;
  /** 開いたときの欄の値（ログイン画面は入力中のメールアドレス、アカウント画面は今のメールアドレス） */
  readonly initialEmail: string;
  /** 「閉じる」と Esc（呼ぶ側が open を偽にする） */
  readonly onClose: () => void;
}

export function PasswordResetDialog({ open, initialEmail, onClose }: PasswordResetDialogProps) {
  const titleId = useId();
  const dialog = useModalDialog({ open, onClose, closeOnBackdrop: false });
  return (
    <dialog
      ref={dialog.ref}
      className="pwr-dialog"
      aria-labelledby={titleId}
      onCancel={dialog.onCancel}
      onClick={dialog.onClick}
    >
      {open ? (
        <PasswordResetContent titleId={titleId} initialEmail={initialEmail} onClose={onClose} />
      ) : null}
    </dialog>
  );
}

/** 開いている間の中身（入力と送信の状態を持つ） */
function PasswordResetContent(props: {
  readonly titleId: string;
  readonly initialEmail: string;
  readonly onClose: () => void;
}) {
  const toast = useToast();
  const [email, setEmail] = useState(props.initialEmail);
  const [sent, setSent] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  // 押した直後の描画の前にもう一度押されても、2 回送らない
  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit() {
    if (email === "" || inFlight.current) return;
    inFlight.current = true;
    toast.clear(); // 前の失敗の通知
    setBusy(true);
    const result = await requestReset(email, { requestPasswordReset });
    // 閉じたあとに届いた結果は捨てる（通知も出さない）
    if (!mounted.current) return;
    inFlight.current = false;
    setBusy(false);
    if (result.kind === "sent") {
      setSent(true);
      return;
    }
    setInvalid(result.kind === "invalid");
    toast.show(result.message, "error");
  }

  return (
    <PasswordResetView
      titleId={props.titleId}
      email={email}
      sent={sent}
      invalid={invalid}
      busy={busy}
      onEdit={(value) => {
        setEmail(value);
        setInvalid(false);
      }}
      onSubmit={() => void submit()}
      onClose={props.onClose}
    />
  );
}

export interface PasswordResetViewProps {
  /** dialog の名前にする見出しの id */
  readonly titleId: string;
  readonly email: string;
  /** 送信のあとの形か */
  readonly sent: boolean;
  /** 欄を誤りの色にするか */
  readonly invalid: boolean;
  readonly busy: boolean;
  readonly onEdit: (email: string) => void;
  readonly onSubmit: () => void;
  readonly onClose: () => void;
}

/** 中身の HTML（入力の形か送信のあとの形と、読み上げの領域） */
export function PasswordResetView(props: PasswordResetViewProps) {
  return (
    <>
      {props.sent ? (
        <SentView titleId={props.titleId} onClose={props.onClose} />
      ) : (
        <RequestForm {...props} />
      )}
      <span className="adm-visually-hidden" role="status">
        {props.sent ? AUTH_TEXTS.resetSentTitle : null}
      </span>
    </>
  );
}

function RequestForm(props: PasswordResetViewProps) {
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    props.onSubmit();
  }
  return (
    <form className="pwr-form" noValidate onSubmit={onSubmit}>
      <div className="pwr-texts">
        <h2 id={props.titleId} className="pwr-title">
          {AUTH_TEXTS.resetTitle}
        </h2>
        <p className="pwr-text">{AUTH_TEXTS.resetLead}</p>
      </div>
      <input
        className="pwr-input"
        type="email"
        autoComplete="email"
        placeholder={AUTH_TEXTS.resetPlaceholder}
        aria-label={AUTH_TEXTS.emailPlaceholder}
        aria-invalid={props.invalid ? "true" : undefined}
        data-autofocus
        value={props.email}
        onChange={(event) => props.onEdit(event.target.value)}
      />
      <div className="pwr-actions">
        <button type="button" className="pwr-close" onClick={props.onClose}>
          {AUTH_TEXTS.close}
        </button>
        <button
          type="submit"
          className="pwr-send"
          aria-disabled={props.email === "" || props.busy ? "true" : undefined}
        >
          {AUTH_TEXTS.send}
        </button>
      </div>
    </form>
  );
}

/**
 * 送信のあとの形（参照元: ボタンなしで Esc だけ／アプリ: 「閉じる」を置く（K-20 (3)））。迷惑メールのフォルダの案内もアプリで足した
 * （K-20 (3)。10 K-62。再設定のメールが迷惑メールに入ると、届いていないように見えて、パスワードを決められないため）
 */
function SentView({ titleId, onClose }: Pick<PasswordResetViewProps, "titleId" | "onClose">) {
  const closeRef = useRef<HTMLButtonElement>(null);
  // 焦点のあった要素が入力の形と一緒に消えるので、描いたらすぐ「閉じる」へ移す。送信した Enter を押し続けた分（キーの自動の繰り返し）は、
  // 「閉じる」に効かせない（そのままだと、「メールをご確認ください」を見ないうちに閉じる。repeated-presses.ts）
  useLayoutEffect(() => {
    closeRef.current?.focus();
    popupOpened(); // 中身を切り替えた
  }, []);
  return (
    <div className="pwr-sent">
      <div className="pwr-sent-head">
        <MailOutlineIcon />
        <h2 id={titleId} className="pwr-title">
          {AUTH_TEXTS.resetSentTitle}
        </h2>
      </div>
      <p className="pwr-text">{AUTH_TEXTS.resetSentBody}</p>
      <p className="pwr-text pwr-hint">{AUTH_TEXTS.resetSentHint}</p>
      <div className="pwr-actions">
        <button ref={closeRef} type="button" className="pwr-close" onClick={onClose}>
          {AUTH_TEXTS.close}
        </button>
      </div>
    </div>
  );
}
