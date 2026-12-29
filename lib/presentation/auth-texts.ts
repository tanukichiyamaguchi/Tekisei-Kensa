// 認証の画面（M-01 ログイン・M-02 管理者追加の登録・M-03 新しいパスワードの設定）と、パスワード再設定のポップアップの文言（11-8 §2.15 が
// 正。場所は §2.11〜§2.13）。JSX に直書きせず、この定数を使う（06 §10.5）。ログインの失敗（T-24）・再設定のリンクの無効（T-23）・通信の
// 失敗（T-33）は ADMIN_TEXTS、お名前が空のときの文は ACCOUNT_TEXTS.nameRequired、パスワードの規則の 3 つの文は form-errors.ts の
// passwordProblem を使い、ここに写さない。欄の読み上げの名前は、メールアドレスが emailPlaceholder、パスワードが passwordPlaceholder、
// お名前が ACCOUNT_TEXTS.name（登録と再設定のポップアップの欄は、プレースホルダーと読み上げの名前が違う）。画面の部品（Client Component）
// と、部品の動きの関数（components/admin/auth/ の *-flow.ts）・入力の規則（auth-rules.ts）が読む純粋なモジュール。
// 依頼主に確認いただいた文言（2026-12-28。11-8 7 章の 8・11・13。11 総論 7.2 の 33・36・38）: パスワードの表示の切り替えの
// 名前（showPassword・hidePassword）、送信のあとの形の「閉じる」（close）、メールアドレスの形の誤り（emailInvalid）。
// 2026-12-29（10 K-62）: 送信のあとの形の、迷惑メールのフォルダの案内（resetSentHint）

export const AUTH_TEXTS = {
  // ログイン（§2.11.2）
  loginTitle: "ログイン",
  emailPlaceholder: "メールアドレス",
  passwordPlaceholder: "パスワード",
  forgotPassword: "パスワードを忘れた方はこちら",
  login: "ログイン",
  noAccount: "アカウントをお持ちでない方はこちら",
  createAccount: "アカウント作成",
  // 管理者追加の登録（§2.12.2）
  signupTitle: "アカウント登録",
  namePlaceholder: "お名前を入力",
  signupEmailPlaceholder: "メールアドレスを入力",
  signupPasswordPlaceholder: "パスワードを入力",
  signup: "登録する",
  haveAccount: "すでにアカウントをお持ちですか？",
  toLogin: "ログイン",
  // 招待のリンクが使えないときの通知（SweetAlert。§2.12.4）
  inviteErrorTitle: "エラー",
  inviteErrorText: "招待リンクが間違っております。\n再度リンクをお確かめください。", // 2 行（改行 1 つ）
  // パスワードの表示の切り替えの読み上げの名前（§2.11.4。アプリ）
  showPassword: "パスワードを表示",
  hidePassword: "パスワードを隠す",
  // パスワード再設定のポップアップ（§2.13.1）。初めの形
  resetTitle: "パスワード再設定",
  resetLead:
    "ご登録したメールアドレスを入力してください。パスワード再設定用のリンクをお送りします。",
  resetPlaceholder: "メールアドレスを入力",
  close: "閉じる", // 送信のあとの形にも置く（アプリ）
  send: "送信する",
  // 送信のあとの形
  resetSentTitle: "メールをご確認ください",
  resetSentBody: "パスワード再設定用リンクを送信しました。",
  resetSentHint: "届かないときは、迷惑メールのフォルダもご確認ください。", // アプリ
  // 新しいパスワードの設定（§2.13.3）
  newPasswordTitle: "パスワード再設定",
  newPassword: "新しいパスワード",
  newPasswordConfirm: "新しいパスワードを再入力",
  newPasswordPlaceholder: "********",
  change: "変更する",
  // 新しいパスワードを設定したあと、ログイン画面で出す通知（§2.11.3）
  resetDoneTitle: "リセット完了",
  resetDoneBody: "パスワードのリセットが完了しました。",
  // 新しいパスワードの設定の誤りと、リンクが使えないときのリンク（§2.13.3）
  passwordMismatch: "確認用のパスワードが一致しません",
  passwordRejected: "このパスワードは使用できません。別のパスワードを入力してください",
  toLoginPage: "ログイン画面へ",
  // メールアドレスの形の誤り（登録と再設定。§2.12.3・§2.13.1。サーバの文と同じ）
  emailInvalid: "メールアドレスの形式が正しくありません",
  // 再設定のリンクを確かめている間の表示（§2.13.3）。前からの文言のままで、§2.15 の表には無い
  verifying: "確認しています…",
} as const;
