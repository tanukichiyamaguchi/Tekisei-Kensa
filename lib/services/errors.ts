// API のエラー（04 §2.4）。message は画面にそのまま表示できる日本語。個人情報・内部情報を含めない
export type ApiErrorCode =
  | "INVALID_JSON"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "ID_TOKEN_INVALID"
  | "RESPONDENT_TOKEN_INVALID"
  | "RESPONDENT_TOKEN_EXPIRED"
  | "FORBIDDEN"
  | "ADMIN_SUSPENDED"
  | "ADMIN_NOT_REGISTERED"
  | "ROLE_REQUIRED"
  | "NOT_FOUND"
  | "ORGANIZATION_NOT_FOUND"
  | "SESSION_NOT_FOUND"
  | "RESULT_NOT_FOUND"
  | "RESPONDENT_NOT_FOUND"
  | "SESSION_ALREADY_SUBMITTED"
  | "ANSWERS_INCOMPLETE"
  | "LEFT_BEFORE_HIRED"
  | "POPULATION_EMPTY"
  | "AI_ALREADY_GENERATING"
  | "AI_GENERATION_FAILED"
  | "AI_NOT_APPLICABLE"
  | "AI_KIND_DISABLED"
  | "LONGITUDINAL_LINK_CONFLICT"
  | "LONGITUDINAL_PREVIOUS_REQUIRED"
  | "LONGITUDINAL_PAIR_CHANGED"
  | "LONGITUDINAL_ORDER_INVALID"
  | "PDF_GENERATION_FAILED"
  | "INVITE_TOKEN_INVALID"
  | "EMAIL_ALREADY_REGISTERED"
  | "CURRENT_PASSWORD_MISMATCH"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export class ApiError extends Error {
  override readonly name = "ApiError";
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly details: Readonly<Record<string, unknown>> = {},
    readonly headers: Readonly<Record<string, string>> = {},
  ) {
    super(message);
  }
}

/** 04 §2.4 の表の定型文 */
export const API_ERRORS = {
  notFound: () => new ApiError(404, "NOT_FOUND", "指定されたリソースが見つかりません"),
  unauthenticated: () => new ApiError(401, "UNAUTHENTICATED", "ログインが必要です"),
  idTokenInvalid: () =>
    new ApiError(401, "ID_TOKEN_INVALID", "ログインに失敗しました。もう一度ログインしてください"),
  adminNotRegistered: () =>
    new ApiError(403, "ADMIN_NOT_REGISTERED", "管理者として登録されていません"),
  adminSuspended: () => new ApiError(403, "ADMIN_SUSPENDED", "このアカウントは利用停止中です"),
  roleRequired: () => new ApiError(403, "ROLE_REQUIRED", "この操作にはオーナー権限が必要です"),
  respondentTokenInvalid: () =>
    new ApiError(
      401,
      "RESPONDENT_TOKEN_INVALID",
      "受検セッションを確認できません。受検リンクから登録し直してください",
    ),
  respondentTokenExpired: () =>
    new ApiError(
      401,
      "RESPONDENT_TOKEN_EXPIRED",
      "受検セッションの有効期限が切れました。受検リンクから登録し直してください",
    ),
  inviteTokenInvalid: () =>
    new ApiError(
      404,
      "INVITE_TOKEN_INVALID",
      "管理者追加用リンクが無効です。管理者に新しいリンクを発行してもらってください",
    ),
  emailAlreadyRegistered: () =>
    new ApiError(409, "EMAIL_ALREADY_REGISTERED", "このメールアドレスはすでに登録されています"),
  /** PATCH /api/v1/admin/respondents/{id} の employment で、退職日が入社日より前（11-2 §3.9） */
  leftBeforeHired: () =>
    new ApiError(422, "LEFT_BEFORE_HIRED", "退職日が入社日より前になっています"),
  /** 採用向け・育成・定着の AI 解説で、表示上の役職が責任者の受験（K-21。11-6 §3.4） */
  aiNotApplicable: () =>
    new ApiError(409, "AI_NOT_APPLICABLE", "この受験では、この AI 解説は使えません"),
  /** 有効でない種類の AI 解説で、生成済みでない（11-6 §2.7.4・§3.4） */
  aiKindDisabled: () => new ApiError(503, "AI_KIND_DISABLED", "この AI 解説は準備中です"),
  /**
   * 経年比較の手動の組み合わせを拒んだ（11-7 §3.5.3・§3.6）。message は参照元の画面の文言。reason は hidden・same_time・
   * already_linked・has_previous・generating・completed の英字の値だけ（ID・氏名を入れない）
   */
  longitudinalLinkConflict: (reason: string) =>
    new ApiError(
      409,
      "LONGITUDINAL_LINK_CONFLICT",
      "この受験は、すでに別の受験と組み合わされています。選び直してください。",
      { reason },
    ),
  /** 経年比較の生成で、前回が無い（前回の結果が無い・ほかの組織・論理削除済み・受検者が無い。11-6 §3.4・§3.5 の 4） */
  longitudinalPreviousRequired: () =>
    new ApiError(
      409,
      "LONGITUDINAL_PREVIOUS_REQUIRED",
      "前回の受験が見つかりません。ページを再読み込みしてください",
    ),
  /**
   * 経年比較の生成で、要求の previousResultId が今の results.previousResultId と違う（11-6 §3.4・§3.5 の 4。開始のトランザクションの
   * RepositoryError("LONGITUDINAL_PAIR_CHANGED") も同じ）
   */
  longitudinalPairChanged: () =>
    new ApiError(
      409,
      "LONGITUDINAL_PAIR_CHANGED",
      "比較する受験が変わりました。ページを再読み込みしてください",
    ),
  /** 経年比較の生成で、前回の送信日時が今回より後（11-6 §3.4・§3.5 の 4） */
  longitudinalOrderInvalid: () =>
    new ApiError(
      409,
      "LONGITUDINAL_ORDER_INVALID",
      "前回の受験日が、今回より後になっています。組み合わせを選び直してください",
    ),
  rateLimited: (retryAfterSeconds?: number) =>
    new ApiError(
      429,
      "RATE_LIMITED",
      "アクセスが集中しています。しばらくしてから再度お試しください",
      {},
      retryAfterSeconds === undefined ? {} : { "Retry-After": String(retryAfterSeconds) },
    ),
  serviceUnavailable: () =>
    new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "一時的にご利用いただけません。しばらくしてから再度お試しください",
      {},
      { "Retry-After": "5" },
    ),
  internal: () => new ApiError(500, "INTERNAL_ERROR", "サーバ内部でエラーが発生しました"),
} as const;
