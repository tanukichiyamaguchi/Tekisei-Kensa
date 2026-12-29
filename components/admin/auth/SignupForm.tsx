"use client";
// M-02 管理者追加の登録（11-8 §2.12。見た目は別表D の 2）。見出し、お名前・メールアドレス・パスワードの欄（パスワードは、メールアドレスに
// 文字があるときだけ出す）、「登録する」、下の行（「ログイン」）を上から並べ、招待のリンクが使えないときの通知（SweetAlert。別表D の 5）を
// form の外に置く。招待トークン（inviteToken。URL の q が無い・形が違うときは null）は、開いたときには確かめず、「登録する」で確かめる。
// 動きは signup-flow.ts の signup: 招待のリンクが使えなければ SweetAlert、ほかの失敗はエラーの通知で、誤りの欄をすべて誤りの色にする
// （書き換えたら、その欄の色を消す）。成功すると、そのままログインして管理画面へ移る。送信中は押せず、二重に送らない。画面を移る間も
// 押せないままにする。
// form の method="dialog" は、JS が動き出す前に押されたときの備え（dialog の外の form では何も起きない。既定の GET では、ページを読み込み
// 直して、入れた値と URL の招待トークンが消える）。動き出したあとは onSubmit が止めるので、使われない
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";

import { AuthIconInput } from "./AuthIconInput";
import { signup, type SignupField } from "./signup-flow";
import { LockIcon, MailIcon, UserIcon } from "@/components/admin/shell/shell-icons";
import { SweetAlert } from "@/components/ui/SweetAlert";
import { useToast } from "@/components/ui/Toast";
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { AUTH_TEXTS } from "@/lib/presentation/auth-texts";
import { acceptInvite, recordLoginEvent } from "@/lib/utils/admin-api";
import { establishSession } from "@/lib/utils/admin-auth";

type SignupValues = Readonly<Record<SignupField, string>>;

const EMPTY_VALUES: SignupValues = { name: "", email: "", password: "" };

export function SignupForm({ inviteToken }: { readonly inviteToken: string | null }) {
  const toast = useToast();
  const [values, setValues] = useState(EMPTY_VALUES);
  const [invalid, setInvalid] = useState<readonly SignupField[]>([]);
  const [busy, setBusy] = useState(false);
  const [inviteError, setInviteError] = useState(false);
  // 押した直後の描画の前にもう一度押されても、2 回送らない
  const inFlight = useRef(false);
  const submitRef = useRef<HTMLButtonElement>(null);

  function edit(field: SignupField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setInvalid((current) => current.filter((item) => item !== field));
  }

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    toast.clear(); // 前の失敗の通知
    setBusy(true);
    const result = await signup(
      { inviteToken, ...values },
      {
        acceptInvite,
        establishSession,
        recordLoginEvent,
        assign: (url) => window.location.assign(url),
      },
    );
    if (result.kind === "moved") return;
    inFlight.current = false;
    setBusy(false);
    if (result.kind === "invite_error") {
      setInvalid([]);
      // 通知を閉じると、開いたときに焦点のあった要素へ戻るので、先に「登録する」へ移す（欄で Enter を押したときも同じ。§2.12.4）
      submitRef.current?.focus();
      setInviteError(true);
      return;
    }
    setInvalid(result.fields);
    toast.show(result.message, "error");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit();
  }

  return (
    <>
      <form className="auth-form auth-form--signup" method="dialog" noValidate onSubmit={onSubmit}>
        <h1 className="auth-title">{AUTH_TEXTS.signupTitle}</h1>
        <SignupFields values={values} invalid={invalid} onEdit={edit} />
        <button
          ref={submitRef}
          type="submit"
          className="auth-submit"
          aria-disabled={busy ? "true" : undefined}
        >
          {AUTH_TEXTS.signup}
        </button>
        <div className="auth-switch">
          <span>{AUTH_TEXTS.haveAccount}</span>
          <Link href="/admin/login">{AUTH_TEXTS.toLogin}</Link>
        </div>
      </form>
      <SweetAlert
        open={inviteError}
        icon="warning"
        title={AUTH_TEXTS.inviteErrorTitle}
        text={AUTH_TEXTS.inviteErrorText}
        onClose={() => setInviteError(false)}
      />
    </>
  );
}

/** 入力のまとまり（パスワードの欄は、メールアドレスに文字があるときだけ描く。隠れても、入れた値は呼ぶ側に残る） */
export function SignupFields({
  values,
  invalid,
  onEdit,
}: {
  readonly values: SignupValues;
  /** 誤りの色にする欄 */
  readonly invalid: readonly SignupField[];
  readonly onEdit: (field: SignupField, value: string) => void;
}) {
  return (
    <div className="auth-fields">
      <AuthIconInput
        icon={<UserIcon />}
        label={ACCOUNT_TEXTS.name}
        placeholder={AUTH_TEXTS.namePlaceholder}
        type="text"
        autoComplete="name"
        value={values.name}
        onChange={(value) => onEdit("name", value)}
        invalid={invalid.includes("name")}
      />
      <AuthIconInput
        icon={<MailIcon />}
        label={AUTH_TEXTS.emailPlaceholder}
        placeholder={AUTH_TEXTS.signupEmailPlaceholder}
        type="email"
        autoComplete="email"
        value={values.email}
        onChange={(value) => onEdit("email", value)}
        invalid={invalid.includes("email")}
      />
      {values.email !== "" ? (
        <AuthIconInput
          icon={<LockIcon />}
          label={AUTH_TEXTS.passwordPlaceholder}
          placeholder={AUTH_TEXTS.signupPasswordPlaceholder}
          type="password"
          autoComplete="new-password"
          value={values.password}
          onChange={(value) => onEdit("password", value)}
          invalid={invalid.includes("password")}
          reveal
        />
      ) : null}
    </div>
  );
}
