// リポジトリの型付きエラー（02 §5.6）。04 の service が HTTP ステータスに変換する。
export const REPOSITORY_ERROR_CODES = [
  "ORGANIZATION_NOT_FOUND",
  "ADMIN_USER_NOT_FOUND",
  "ADMIN_USER_SUSPENDED",
  "RESPONDENT_NOT_FOUND",
  "SESSION_NOT_FOUND",
  "SESSION_ALREADY_SUBMITTED",
  "ANSWERS_INCOMPLETE",
  "RESULT_NOT_FOUND",
  "INVITE_TOKEN_INVALID",
  "AI_ANALYSIS_MISMATCH",
  "AI_ALREADY_GENERATING",
  // 手動の組み合わせを拒んだ（11-7 §3.5.3・§3.6）。details.reason に英字の値だけを入れる（ID・氏名を入れない）
  "LONGITUDINAL_LINK_CONFLICT",
  // 経年比較の生成の開始のトランザクションで、results.previousResultId が要求の前回と違った（11-6 §3.5 の 8・§3.7.9）
  "LONGITUDINAL_PAIR_CHANGED",
  "VALIDATION_ERROR",
] as const;
export type RepositoryErrorCode = (typeof REPOSITORY_ERROR_CODES)[number];

export type RepositoryErrorDetails = Readonly<
  Record<string, string | number | readonly number[] | readonly string[]>
>;

export class RepositoryError extends Error {
  override readonly name = "RepositoryError";
  constructor(
    readonly code: RepositoryErrorCode,
    message: string,
    readonly details: RepositoryErrorDetails = {},
  ) {
    super(message);
  }
}
