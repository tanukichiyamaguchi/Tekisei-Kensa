// 422 VALIDATION_ERROR の details.issues（04 §2.4）を欄ごとの文言にする。純関数
export function fieldErrorsFrom(
  details: Readonly<Record<string, unknown>>,
): Readonly<Record<string, string>> {
  const issues = Array.isArray(details.issues) ? details.issues : [];
  const out: Record<string, string> = {};
  for (const issue of issues) {
    if (typeof issue !== "object" || issue === null) continue;
    const { path, message } = issue as { path?: unknown; message?: unknown };
    if (typeof path !== "string" || typeof message !== "string") continue;
    const field = path.split(/[.[]/)[0] ?? "";
    out[field] ??= message;
  }
  return out;
}

/**
 * パスワードの長さ（8〜72 文字）と英字・数字（01 D01-10）。管理者追加の登録（M-02。11-8 §2.12.3）と新しいパスワードの設定（M-03。
 * 11-8 §2.13.3）が、送る前に確かめる。長さは、サーバの検証（zod）と同じにコードポイントで数える（絵文字など UTF-16 で 2 単位の
 * 文字も 1 文字）
 */
export function passwordProblem(password: string): string | null {
  const length = Array.from(password).length;
  if (length < 8) return "パスワードは 8 文字以上で入力してください";
  if (length > 72) return "パスワードは 72 文字以内で入力してください";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "パスワードには英字と数字を含めてください";
  }
  return null;
}
