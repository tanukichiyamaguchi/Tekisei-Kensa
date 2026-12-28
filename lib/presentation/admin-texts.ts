// 管理画面の文言（06 §10.5）。要件定義書・付録に文言があるものはそのまま、それ以外は 06 の設計判断。
// 回答一覧と利用履歴の文言は result-list-texts.ts（11-2 §2.27。利用履歴・削除する・キャンセル・過去の受講経験・T-26・T-33 はここを使う）。
// 結果詳細の文言は result-detail-texts.ts（11-4 §2.20）。結果詳細だけで使っていた B-07〜B-09・T-02（移した）・T-04・T-10〜T-13・
// T-27・T-28 は消した（第二候補のボタンの文は RESULT_DETAIL_TEXTS.learn の showSecond・hideSecond）。AI 解説の文言は ai-texts.ts（11-6 §2.15）。
// T-09・T-18・T-29・T-30 群（AI_FAILURE_TEXTS・aiFailureText）はそこへ移し、旧の AI 解説の領域だけが使っていた B-05・B-06・「再試行」・
// T-17・生成日時は消した。PDF のダウンロードの文言は pdf-texts.ts（11-5 §2.7）。旧のダウンロードのダイアログだけが使っていた B-04・
// T-05・T-06・T-31 と、作成中・比較組織の行の文（06 §3.5.11）は消した（「ダウンロード」の B-03 は結果詳細の見出しのボタンが使う）。
// 管理画面の枠の文言は admin-frame-texts.ts、サービス名と文字のロゴは brand.ts、アカウント画面の文言は account-texts.ts、認証の画面の文言は
// auth-texts.ts（11-8 §2.15。T-23・T-24・T-33・T-37・T-38 と「ログアウト」はここを使う）
export const ADMIN_TEXTS = {
  nav: {
    results: "回答一覧",
    classification: "組織内分類",
    employment: "在籍・退職",
    account: "アカウント",
  }, // N-01〜N-04
  usageLogs: "利用履歴", // B-01
  backToResults: "回答一覧に戻る", // B-02
  download: "ダウンロード", // B-03
  delete: "削除する", // B-13
  cancel: "キャンセル", // B-14
  logout: "ログアウト", // アカウント画面と利用停止の表示（11-8 §2.5・§2.7.2）
  resultTitle: (name: string) => `${name}様の診断結果`, // T-01（「様」の前に空白を入れない。PDF の見出しも同じ関数を使う。11-4 §2.3.2。PDF のファイル名の「{氏名}様」も同じ。11-5 §2.6）
  organizationScope: "組織全体", // T-03
  resultNotFound: "回答データが見つかりません", // T-16
  diagnosisExperience: { first_time: "初めて診断する", experienced: "過去に診断したことがある" }, // T-20
  resetLinkInvalid: "認証リンクが無効か期限切れです。もう一度お試しください", // T-23
  loginFailed: "メールアドレスまたはパスワードが正しくありません", // T-24
  alreadyDeleted: "この回答データはすでに削除されています", // T-26
  networkError: "通信に失敗しました。ネットワーク接続を確認して再度お試しください", // T-33
  // アプリの API のものでない応答（lib/utils/admin-api.ts の errorFrom）。04 §2.4 の RATE_LIMITED・INTERNAL_ERROR の文と同じ
  rateLimited: "アクセスが集中しています。しばらくしてから再度お試しください",
  internalError: "サーバ内部でエラーが発生しました",
  // 失敗の画面（components/admin/AdminErrorScreen.tsx・app/global-error.tsx）。受験者の画面の X-08・X-09（exam-texts.ts）と同じ文
  unexpectedErrorTitle: "エラーが発生しました",
  unexpectedErrorBody: "時間をおいて、もう一度お試しください。",
  // 無いアドレスの画面（app/not-found.tsx）。管理者にも受験者にも出る
  pageNotFoundTitle: "ページが見つかりません",
  pageNotFoundBody: "アドレス（URL）が正しいか、もう一度ご確認ください。",
  reloginRequired: (what: "メールアドレス" | "パスワード") =>
    `${what}を変更しました。もう一度ログインしてください`, // T-37
  currentPasswordMismatch: "現在のパスワードが正しくありません", // T-38
} as const;
