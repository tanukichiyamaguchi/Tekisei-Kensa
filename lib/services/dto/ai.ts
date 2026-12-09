// AI 解説の領域と種類ごとの API の応答 Dto（11-6 §3.6）。lib/db を読まない（型は lib/ai・lib/masters・lib/scoring から）。
// 経年比較は状態と、表示制限か（access）、今回・前回・次の受験、受験回のつながり（links。11-7 §3.5.1）、レポート（latest。生成済みで
// 読めて、前回があり、表示制限でないときだけ）
import type { LongitudinalLinksDto } from "./longitudinal";
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import type {
  AiAnalysisOutput,
  AiGenerationStatus,
  AiOutputByKind,
  TrainingAiOutput,
} from "@/lib/ai/types";
import type { TrainingContext } from "@/lib/masters/training-context";
import type { CompatibilityKey, RiskKey, SocialStyleKey, TraitKey } from "@/lib/scoring/types";

/** 種類ごとの状態。保存した出力が読めないときは status: "failed"・error: "internal_error" として返す */
export interface AiKindStateDto {
  readonly status: AiGenerationStatus;
  readonly startedAt: string | null;
  readonly error: string | null;
  /** 生成できる設定か（11-6 §2.7.4）。採用向けは常に true */
  readonly enabled: boolean;
}

export interface AiLatestDto<O> {
  readonly aiAnalysisId: string;
  readonly provider: string;
  readonly model: string;
  readonly promptVersion: string;
  readonly generatedAt: string; // 画面には出さない（ai-08）
  readonly reliability: number;
  readonly output: O;
}

export interface RecruitmentAiDto extends AiKindStateDto {
  readonly latest: AiLatestDto<AiAnalysisOutput> | null;
}

export interface TrainingAiDto extends AiKindStateDto {
  /** results.trainingContext（生成済みで最新の分析が読めたときだけ。ほかは null） */
  readonly context: TrainingContext | null;
  readonly latest: AiLatestDto<TrainingAiOutput> | null;
}

/** 経年比較の 1 回分の受験。scores は保存値のまま（比べる値への変換は画面とサーバが 11-6 §2.6.2 の関数で行う） */
export interface LongitudinalExamDto {
  readonly resultId: string;
  readonly submittedAt: string;
  readonly reliability: number;
  readonly occupationLabel: string;
  /** 11-7 の確認画面（氏名の一致の確かめ）と名字の置き換えが使う。AI の入力には入れない */
  readonly respondentName: string;
  readonly scores: {
    readonly traits: Readonly<Record<TraitKey, number>>;
    readonly risks: Readonly<Record<RiskKey, number>>;
    readonly compatibility: Readonly<Record<CompatibilityKey, number>>;
    readonly socialStyles: Readonly<Record<SocialStyleKey, number>>;
  };
}

/**
 * 経年比較（11-6 §3.6）。前回が無い（削除された）ときは分析を読まない。状態は保存値のまま返す（11-7 の判定に使う）が、表示制限
 * （access が hidden）のときと、オーナーでない管理者が見る、比べた前回が無効になった（前回の ID があるのに前回が無い）ときは、
 * 生成前の形（status が not_generated、startedAt と error が null）で返す（K-29。オーナーでない管理者に、既存スタッフの受験との
 * 比較の作成中・完成を伝えない。11-6 1.4 版 §2.6.5）。生成済みなのに保存した出力が読めなければ failed・internal_error
 */
export interface LongitudinalAiDto extends AiKindStateDto {
  readonly access: "visible" | "hidden";
  readonly current: LongitudinalExamDto;
  /** 前回なし・表示制限なら null */
  readonly previous: LongitudinalExamDto | null;
  /**
   * 次の受験が無ければ null。見てはいけないときは submittedAt: null。表示制限（access: "hidden"）のときも入れる（11-6 §2.6.5。
   * 11-7 §3.5.4 の 1 年経過の帯）
   */
  readonly next: { readonly visible: boolean; readonly submittedAt: string | null } | null;
  /** 受験回の並び・見える次の受験の ID・再受験リンク（11-7 §3.5.1。表示制限のときは空） */
  readonly links: LongitudinalLinksDto;
  /**
   * 生成済みで読めて、前回があり、表示制限でないときだけ。previousResultId は生成に使った前回の結果、trainingContext は生成のときの
   * 8 項目の写し（無ければ null）、usedTrainingAction は育成・定着の一手を入力に入れたか（11-6 §2.6.8）
   */
  readonly latest:
    | (AiLatestDto<AiOutputByKind["longitudinal"]> & {
        readonly previousResultId: string;
        readonly trainingContext: TrainingContext | null;
        readonly usedTrainingAction: boolean;
      })
    | null;
}

export interface AiAreaDto {
  /** 出すタブ（11-6 §2.2）。責任者の受験は ["longitudinal"] */
  readonly visibleTabs: readonly AiAnalysisKind[];
  /** visibleTabs に無い種類は null */
  readonly recruitment: RecruitmentAiDto | null;
  readonly training: TrainingAiDto | null;
  readonly longitudinal: LongitudinalAiDto;
}

/** GET・POST …/ai-analysis/{kind} の応答 */
export type AiKindResponse =
  | ({ readonly resultId: string; readonly kind: "recruitment" } & RecruitmentAiDto)
  | ({ readonly resultId: string; readonly kind: "training" } & TrainingAiDto)
  | ({ readonly resultId: string; readonly kind: "longitudinal" } & LongitudinalAiDto);
