"use client";
// M-01 ログイン（11-8 §2.11。見た目は別表D の 2）。見出し、メールアドレスとパスワードの欄、「パスワードを忘れた方はこちら」、「ログイン」、
// 下の行（「アカウント作成」。招待トークンなどのクエリは引き継がない）を上から並べ、再設定のポップアップ（PasswordResetDialog）を form の
// 外に置く。「ログイン」の動きは login-flow.ts の login（失敗はエラーの通知だけで、欄に色は付けない。停止中や登録の有無を区別しない）。
// 送信中は押せず、二重に送らない。画面を移る間も押せないままにする。
// form の method="dialog" は、JS が動き出す前に押されたときの備え（dialog の外の form では何も起きない。既定の GET では、ページを読み込み
// 直して、入れた値と行き先の next が消える）。動き出したあとは onSubmit が止めるので、使われない
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { AuthIconInput } from "./AuthIconInput";
import { login, takeResetParam } from "./login-flow";
import { PasswordResetDialog } from "./PasswordResetDialog";
import { LockIcon, MailIcon } from "@/components/admin/shell/shell-icons";
import { useToast } from "@/components/ui/Toast";
import { openFromButton } from "@/components/ui/useModalDialog";
import { AUTH_TEXTS } from "@/lib/presentation/auth-texts";
import { recordLoginEvent } from "@/lib/utils/admin-api";
import { establishSession } from "@/lib/utils/admin-auth";
import { clearStoredListFilter } from "@/lib/utils/list-filter-storage";

export function LoginForm({ next }: { readonly next: string }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  // 押した直後の描画の前にもう一度押されても、2 回送らない
  const inFlight = useRef(false);

  // 前の人の回答一覧の絞り込み（検索語に氏名・電話番号が入り得る）を、ログイン画面を開いた時点で消す（11-2 §2.21 の 1.5 版）。
  // ログアウト・セッション切れ・メールアドレスの変更・新しいパスワードの設定（M-03）のあとは、この画面を通る。前のページを離れるときの
  // 保存（ページを読み込む移動では pagehide、アプリの中の移動では一覧の部品の片付け）より後に動くので、消したあとに書き戻されない。
  // この画面を通らない管理者追加の登録（M-02）は、ログインの成功（establishSession）で消す
  useEffect(() => {
    clearStoredListFilter();
  }, []);

  // 新しいパスワードを設定したあと（reset=1）: URL から reset を外してから「リセット完了」を出す（§2.11.3。読み込み直しても、effect が
  // 2 回動いても、もう一度は出さない）。URL は今の履歴の状態を付けて直す（null にすると Next.js の状態が消え、「戻る」で動かなくなる）。
  // 通知は effect が済んでから出す（開発の StrictMode は effect を動かして片付け、もう一度動かすので、すぐに出すと、通知を消す
  // タイマーが片付けで外れて、出たままになる）
  useEffect(() => {
    const path = takeResetParam(window.location.href);
    if (path === null) return;
    window.history.replaceState(window.history.state, "", path);
    queueMicrotask(() =>
      toast.show(AUTH_TEXTS.resetDoneBody, { title: AUTH_TEXTS.resetDoneTitle }),
    );
  }, [toast]);

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    toast.clear(); // 前の失敗の通知
    setBusy(true);
    const message = await login(
      { email, password, next },
      { establishSession, recordLoginEvent, assign: (url) => window.location.assign(url) },
    );
    if (message === null) return;
    inFlight.current = false;
    setBusy(false);
    toast.show(message, "error");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit();
  }

  return (
    <>
      <form className="auth-form" method="dialog" noValidate onSubmit={onSubmit}>
        <h1 className="auth-title">{AUTH_TEXTS.loginTitle}</h1>
        <div className="auth-fields">
          <AuthIconInput
            icon={<MailIcon />}
            label={AUTH_TEXTS.emailPlaceholder}
            placeholder={AUTH_TEXTS.emailPlaceholder}
            type="email"
            autoComplete="username"
            value={email}
            onChange={setEmail}
          />
          <AuthIconInput
            icon={<LockIcon />}
            label={AUTH_TEXTS.passwordPlaceholder}
            placeholder={AUTH_TEXTS.passwordPlaceholder}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            reveal
          />
          <button
            type="button"
            className="auth-forgot"
            onClick={openFromButton(() => setResetOpen(true))}
          >
            {AUTH_TEXTS.forgotPassword}
          </button>
        </div>
        <button type="submit" className="auth-submit" aria-disabled={busy ? "true" : undefined}>
          {AUTH_TEXTS.login}
        </button>
        <div className="auth-switch">
          <span>{AUTH_TEXTS.noAccount}</span>
          <Link href="/admin/signup">{AUTH_TEXTS.createAccount}</Link>
        </div>
      </form>
      <PasswordResetDialog
        open={resetOpen}
        initialEmail={email}
        onClose={() => setResetOpen(false)}
      />
    </>
  );
}
