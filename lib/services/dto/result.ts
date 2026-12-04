// 結果詳細・比較の応答 Dto（04 §8.2）。指標キーは TraitKey 等の識別子のまま（04 D04-28）。AI 解説の Dto は dto/ai.ts（11-6 §3.6）
import type { AiAreaDto } from "./ai";
import type { DiagnosisExperience, RespondentKind } from "@/lib/db/types";
import type { ComparisonResult, ScoreResult, TeamCode } from "@/lib/scoring/types";

/** GET /api/v1/admin/results/{resultId}（04 §5.4）。比較を除く全セクションをこの 1 応答で描画する */
export interface ResultDetailDto {
  readonly resultId: string;
  readonly respondent: {
    readonly respondentId: string;
    readonly name: string;
    readonly occupationCode: number;
    readonly kind: RespondentKind;
    readonly diagnosisExperience: DiagnosisExperience;
    readonly teamCode: TeamCode | null;
    readonly isExcluded: boolean;
  };
  readonly submittedAt: string;
  readonly scoringVersion: string;
  readonly scores: ScoreResult;
  /** AI 解説の領域（11-6 §3.6） */
  readonly ai: AiAreaDto;
  /** 1 年経過の帯を出すか（11-7 §2.9・§3.5.4） */
  readonly reexamBadge: boolean;
}

/**
 * 結果詳細から AI 解説の領域（ai）と 1 年経過の帯（reexamBadge）を除いた形。印刷用ページのデータ（この 2 つを持たない。
 * 11-6 §3.7.8）と、比較に依存しない画面の値の組み立て（buildResultDetailView。11-4 §3.5）が使う
 */
export type ResultDetailBaseDto = Omit<ResultDetailDto, "ai" | "reexamBadge">;

/** GET /api/v1/admin/results/{resultId}/comparison（04 §5.5）。保存せず呼び出しごとに計算する */
export interface ComparisonDto extends ComparisonResult {
  readonly resultId: string;
  readonly scoringVersion: string;
  readonly includesSubject: boolean;
  readonly computedAt: string;
}
