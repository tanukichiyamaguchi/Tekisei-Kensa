"use client";
// ログイン情報のメールアドレスの変更とパスワードの変更のカード（11-8 §2.9.7・§2.9.8。misc-13・14。K-39 Q-21。見た目は別表C の 3）。
//   - 左の組（メールアドレスを変更）: 新しいメールアドレスの欄 →（文字があるとき）今のパスワードの欄 →（2 つとも文字があるとき）ボタン の順に
//     出す（EmailChangeForm）。新しいメールアドレスを消してパスワードの欄が隠れても、入れたパスワードは残し、また出したときに入っている。
//     流れは change-email.ts の changeEmail（再認証 → PATCH /api/v1/admin/me）で、押したあとの画面の扱いは submitEmailChange。失敗した欄の
//     誤りの色は、書き換えたら消す。応答を待つ間に書き換えた欄には付けない（いまの値は、断られた値でないため）
//     JS が動き出す前の扱いは、お名前の欄（ProfileCard）と同じ（method="dialog" と useEnteredValue）
//   - 右の組（パスワードを変更）: 「変更する」で、パスワード再設定のポップアップを開く（ポップアップは呼ぶ側が .acc-root の外に置く。新しい
//     パスワードは、メールのリンクの画面で決める）
import { useId, useState, type FormEvent } from "react";

import { changeEmail, type ChangeEmailEnv } from "./change-email";
import { useToast } from "@/components/ui/Toast";
import { useEnteredValue } from "@/components/ui/useEnteredValue";
import { openFromButton } from "@/components/ui/useModalDialog";
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { updateMe } from "@/lib/utils/admin-api";
import { reauthenticate } from "@/lib/utils/admin-auth";

/** 誤りの色にする欄 */
type EmailChangeField = "newEmail" | "password";

/** メールアドレスを変えたあと、通知（T-37）を出してからログイン画面へ移るまでの時間（§2.9.7 の 3） */
export const RELOGIN_DELAY_MS = 1500;

export interface SubmitEmailChangeInput {
  /** 今のメールアドレス（再認証に使う） */
  readonly currentEmail: string | null;
  readonly newEmail: string;
  /** 今のパスワード */
  readonly password: string;
  /** 前に押した要求の応答を待っている */
  readonly busy: boolean;
}

export interface SubmitEmailChangeEnv extends ChangeEmailEnv {
  readonly setBusy: (busy: boolean) => void;
  /** 送った値が誤りだった欄（null は無し） */
  readonly setInvalid: (field: EmailChangeField | null) => void;
  /** 通知（Toast の show） */
  readonly notify: (message: string, kind: "info" | "error") => void;
  /** 画面を移る（window.location.assign） */
  readonly assign: (url: string) => void;
}

/**
 * 「メールアドレスを変更」を押した・欄で Enter を押したとき。送信中・どちらかの欄が空（ボタンが出ていなくても Enter で呼ばれる）・今の
 * メールアドレスが無いときは、何もしない。失敗は、エラーの通知と欄の誤りの色で知らせる。成功は、通知（T-37）を出し、1.5 秒後にログイン画面へ
 * 移る。サーバがセッションを失効させているので、移るまで送信中のままにする（画面を読み直すと 401 になり、next の付いたログイン画面へ移って
 * しまうので、router.refresh は呼ばない）
 */
export async function submitEmailChange(
  { currentEmail, newEmail, password, busy }: SubmitEmailChangeInput,
  env: SubmitEmailChangeEnv,
): Promise<void> {
  if (busy || currentEmail === null || newEmail === "" || password === "") return;
  env.setBusy(true);
  env.setInvalid(null);
  const result = await changeEmail({ currentEmail, newEmail, password }, env);
  if (result.kind === "failed") {
    env.setBusy(false);
    env.setInvalid(result.field);
    env.notify(result.message, "error");
    return;
  }
  env.notify(ADMIN_TEXTS.reloginRequired(ACCOUNT_TEXTS.email), "info");
  setTimeout(() => env.assign("/admin/login"), RELOGIN_DELAY_MS);
}

export function CredentialCard({
  email,
  onChangePassword,
}: {
  /** 今のメールアドレス */
  readonly email: string | null;
  /** パスワードの「変更する」 */
  readonly onChangePassword: () => void;
}) {
  const toast = useToast();
  const [values, setValues] = useState({ newEmail: "", password: "" });
  /** 誤りだった欄と、そのとき送った値 */
  const [rejected, setRejected] = useState<{
    readonly field: EmailChangeField;
    readonly value: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  function edit(field: EmailChangeField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setRejected((current) => (current?.field === field ? null : current));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitEmailChange(
      { currentEmail: email, ...values, busy },
      {
        reauthenticate,
        updateMe,
        setBusy,
        setInvalid: (field) => setRejected(field && { field, value: values[field] }),
        notify: toast.show,
        assign: (url) => window.location.assign(url),
      },
    );
  }

  return (
    <div className="acc-pcard acc-pcard--cred">
      <EmailChangeForm
        {...values}
        invalid={rejected && values[rejected.field] === rejected.value ? rejected.field : null}
        busy={busy}
        onEdit={edit}
        onSubmit={onSubmit}
      />
      <div className="acc-cred-pass">
        <h3 className="acc-ctitle">{ACCOUNT_TEXTS.changePasswordTitle}</h3>
        <button type="button" className="acc-btn-grey" onClick={openFromButton(onChangePassword)}>
          {ACCOUNT_TEXTS.changePassword}
        </button>
      </div>
    </div>
  );
}

/** メールアドレスを変更の組。パスワードの欄は新しいメールアドレスに文字があるとき、ボタンは 2 つとも文字があるときだけ出す */
export function EmailChangeForm(props: {
  readonly newEmail: string;
  readonly password: string;
  readonly invalid: EmailChangeField | null;
  readonly busy: boolean;
  readonly onEdit: (field: EmailChangeField, value: string) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const newEmailId = useId();
  const passwordId = useId();
  const newEmailRef = useEnteredValue(props.newEmail, (value) => props.onEdit("newEmail", value));
  const withPassword = props.newEmail !== "";
  return (
    <form className="acc-cred-email" method="dialog" noValidate onSubmit={props.onSubmit}>
      <h3 className="acc-ctitle">{ACCOUNT_TEXTS.changeEmailTitle}</h3>
      <div className="acc-field">
        <label className="acc-label" htmlFor={newEmailId}>
          {ACCOUNT_TEXTS.newEmail}
        </label>
        <input
          ref={newEmailRef}
          id={newEmailId}
          className="acc-input"
          type="email"
          autoComplete="email"
          placeholder={ACCOUNT_TEXTS.newEmailPlaceholder}
          value={props.newEmail}
          aria-invalid={props.invalid === "newEmail" ? "true" : undefined}
          onChange={(event) => props.onEdit("newEmail", event.target.value)}
        />
      </div>
      {withPassword ? (
        <div className="acc-field">
          <label className="acc-label" htmlFor={passwordId}>
            {ACCOUNT_TEXTS.password}
          </label>
          <input
            id={passwordId}
            className="acc-input"
            type="password"
            autoComplete="current-password"
            placeholder={ACCOUNT_TEXTS.passwordPlaceholder}
            value={props.password}
            aria-invalid={props.invalid === "password" ? "true" : undefined}
            onChange={(event) => props.onEdit("password", event.target.value)}
          />
        </div>
      ) : null}
      {withPassword && props.password !== "" ? (
        <button
          type="submit"
          className="acc-btn-primary"
          aria-disabled={props.busy ? "true" : undefined}
        >
          {ACCOUNT_TEXTS.changeEmail}
        </button>
      ) : null}
    </form>
  );
}
