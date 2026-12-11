// PDF のファイル名と、応答の見出し Content-Disposition（11-5 §2.6、K-39 Q-30）。ブラウザ（応答の見出しが読めないときの代わりの名前）
// でも使うので、Next.js・Node に依存しない。ファイル名には氏名が入るので、ログ・監査ログ・例外の message に入れない（§3.7）
import type { PdfMode } from "./visibility";
import { PDF_TEXTS } from "@/lib/presentation/pdf-texts";

/** ファイル名から除く文字: \ / : * ? " < > |（参照元どおり）と制御文字（U+0000〜U+001F、U+007F。アプリの追加。§1.4 の 15） */
// eslint-disable-next-line no-control-regex -- 制御文字を除くための範囲（11-5 §2.6）
const REMOVED_CHARACTERS = /[\\/:*?"<>|\u0000-\u001F\u007F]/g;

/**
 * §2.6: 本人の名前（前後の空白を除く。空なら「診断結果」）+「様_診断結果」+（非表示の PDF なら「（評価・リスクなし）」）を
 * もとの名前とし、除く文字を除いて前後の空白を除いたもの（空なら「診断結果」）+「.pdf」
 */
export function pdfFilename(name: string, mode: PdfMode): string {
  const texts = PDF_TEXTS.filename;
  const subject = name.trim() || texts.fallback;
  const original = subject + texts.suffix + (mode === "restricted" ? texts.restricted : "");
  const cleaned = original.replace(REMOVED_CHARACTERS, "").trim();
  return `${cleaned || texts.fallback}.pdf`;
}

/** RFC 5987 の値の符号化: encodeURIComponent に加えて ' ( ) * も %27 %28 %29 %2A にする（§2.6） */
function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * 応答の見出し Content-Disposition の値（§2.6）: attachment; filename="result.pdf"; filename*=UTF-8''{符号化したファイル名}。
 * filename="result.pdf" は UTF-8 の名前を読めない受け手のための ASCII の代わり。値はいつも ASCII だけになる
 */
export function contentDispositionFor(filename: string): string {
  return `attachment; filename="result.pdf"; filename*=UTF-8''${encodeRfc5987(filename)}`;
}
