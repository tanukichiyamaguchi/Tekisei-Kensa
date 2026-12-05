// 経年比較の受験回のつながり（links）と組み合わせの候補の応答 Dto（11-7 §3.5.1・§3.5.2）。lib/db を読まない。
// links は 11-6 の LongitudinalAiDto（dto/ai.ts）に足す項目で、経年比較の応答を返すところはすべて入れる（11-7 §3.5.1）

/** 受験回の 1 回分 */
export interface LongitudinalExamRefDto {
  readonly resultId: string;
  readonly submittedAt: string; // ISO 8601
}

export interface LongitudinalLinksDto {
  /** 受験回の並び（11-7 §2.2.4。古い順。今回を含む）。表示制限（状態 1・7）は [] */
  readonly exams: readonly LongitudinalExamRefDto[];
  /** 見える次の受験の ID。次の受験が無い・見えないときは null */
  readonly nextResultId: string | null;
  /** 再受験リンク。次の受験が無く、表示制限でなく、印刷でないときだけ */
  readonly reexamLink: string | null;
  /** links を作った時刻（基準時刻）。ロック画面の目安に使う */
  readonly generatedAt: string;
}

/** 組み合わせの候補の 1 件（11-7 §2.10.2。返す個人情報は氏名と受験日だけ） */
export interface LongitudinalCandidateDto {
  readonly resultId: string;
  readonly name: string;
  readonly submittedAt: string;
  readonly later: boolean; // 今回より後の受験
  readonly sameName: boolean; // 氏名が今回と同じ（空白を除いた完全一致）
}

/** GET /api/v1/admin/results/{resultId}/longitudinal/candidates（11-7 §3.5.2） */
export interface LongitudinalCandidatesDto {
  readonly resultId: string; // 今回
  readonly current: { readonly name: string; readonly submittedAt: string };
  readonly candidates: readonly LongitudinalCandidateDto[]; // 11-7 §2.10.2 の順
}
