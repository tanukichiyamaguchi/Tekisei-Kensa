"use client";
// M-03 新しいパスワードの設定（11-8 §2.13.3。見た目は別表D の 3）。アクション URL をこの画面にすると、再設定のメールのリンクで開く（今の
// 本番では変えられず、リンクは Firebase の画面で開く。11-8 §2.13.2）。見出し「パスワード再設定」の下に、次のどれかを出す（動きは
// new-password-flow.ts）
//   - verifying: コード（oobCode）を確かめている間の文
//   - ready: 新しいパスワードの欄 2 つと「変更する」のカード（通信の失敗で確かめられなかったときも。使えるリンクを無効と案内しない）
//   - invalid: コードが無い（oobCode が null）・無効・期限切れ。T-23 と「ログイン画面へ」。コードが無いときは、サーバの描画から出る
// 「変更する」: 失敗はエラーの通知で、誤りの欄を誤りの色にする（書き換えたら消す）。成功すると、ログアウトしてログイン画面へ移る。送信中は
// 押せず、二重に送らない。画面を移る間も押せないままにする
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { setNewPassword, verifyCode } from "./new-password-flow";
import { useToast } from "@/components/ui/Toast";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { AUTH_TEXTS } from "@/lib/presentation/auth-texts";
import { logout } from "@/lib/utils/admin-api";
import { completePasswordReset, verifyResetCode } from "@/lib/utils/admin-auth";

export function NewPasswordForm({ oobCode }: { readonly oobCode: string | null }) {
  const [phase, setPhase] = useState<"verifying" | "ready" | "invalid">(
    oobCode === null ? "invalid" : "verifying",
  );

  useEffect(() => {
    if (oobCode === null) return;
    let cancelled = false;
    void verifyCode(oobCode, { verifyResetCode }).then((result) => {
      // 部品が外れたあとに届いた結果は捨てる
      if (!cancelled) setPhase(result);
    });
    return () => {
      cancelled = true;
    };
  }, [oobCode]);

  return (
    <div className="auth-reset">
      <h1 className="auth-reset__title">{AUTH_TEXTS.newPasswordTitle}</h1>
      {phase === "verifying" ? (
        <div className="auth-reset__notice">{AUTH_TEXTS.verifying}</div>
      ) : phase === "ready" && oobCode !== null ? (
        <NewPasswordCard oobCode={oobCode} />
      ) : (
        <>
          <div className="auth-reset__notice" role="alert">
            {ADMIN_TEXTS.resetLinkInvalid}
          </div>
          <div className="auth-reset__notice">
            <Link className="auth-reset__login" href="/admin/login">
              {AUTH_TEXTS.toLoginPage}
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

/** 新しいパスワードを入れるカード（ready のとき） */
export function NewPasswordCard({ oobCode }: { readonly oobCode: string }) {
  const toast = useToast();
  const passwordId = useId();
  const confirmId = useId();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [invalid, setInvalid] = useState<"password" | "confirm" | null>(null);
  const [busy, setBusy] = useState(false);
  // 押した直後の描画の前にもう一度押されても、2 回送らない
  const inFlight = useRef(false);

  /** 書き換えた欄の誤りの色を消す。「一致しません」（confirm）は 2 つの欄の誤りなので、1 つ目の欄を書き換えたときも消す */
  function edited(field: "password" | "confirm") {
    setInvalid((current) => (field === "password" || current === field ? null : current));
  }

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    toast.clear(); // 前の失敗の通知
    setBusy(true);
    const result = await setNewPassword(
      { oobCode, password, confirm },
      { completePasswordReset, logout, assign: (url) => window.location.assign(url) },
    );
    if (result.kind === "moved") return;
    inFlight.current = false;
    setBusy(false);
    setInvalid(result.field);
    toast.show(result.message, "error");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit();
  }

  return (
    <form className="auth-reset__card" noValidate onSubmit={onSubmit}>
      <div className="auth-reset__field">
        <label className="auth-reset__label" htmlFor={passwordId}>
          {AUTH_TEXTS.newPassword}
        </label>
        <input
          id={passwordId}
          className="auth-reset__input"
          type="password"
          autoComplete="new-password"
          placeholder={AUTH_TEXTS.newPasswordPlaceholder}
          aria-invalid={invalid === "password" ? "true" : undefined}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            edited("password");
          }}
        />
      </div>
      <div className="auth-reset__field">
        <label className="auth-reset__label" htmlFor={confirmId}>
          {AUTH_TEXTS.newPasswordConfirm}
        </label>
        <input
          id={confirmId}
          className="auth-reset__input"
          type="password"
          autoComplete="new-password"
          placeholder={AUTH_TEXTS.newPasswordPlaceholder}
          aria-invalid={invalid === "confirm" ? "true" : undefined}
          value={confirm}
          onChange={(event) => {
            setConfirm(event.target.value);
            edited("confirm");
          }}
        />
      </div>
      <button
        type="submit"
        className="auth-reset__submit"
        aria-disabled={busy ? "true" : undefined}
      >
        {AUTH_TEXTS.change}
      </button>
    </form>
  );
}
