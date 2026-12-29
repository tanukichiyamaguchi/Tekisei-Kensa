// AI 解説の種類の版と、有効かの判定（11-6 §2.7.4・§3.7.7・§3.8）。環境変数だけを読む。設計書の置き場所の lib/services/ai-analysis.ts
// からも、同じ名前で読める（そこから出し直している）。中身を分けたのは、新機能のお知らせの判定（announcements.ts。11-8 §2.8.1）が、
// GET /me と管理画面のすべてのページで動くため。ai-analysis.ts から読むと、AI の provider と Anthropic の SDK までの連なりが、AI 解説を
// 使わない API とページにも入る
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import { serverEnv } from "@/lib/utils/env";

/**
 * 種類の版（11-6 §3.7.7・§3.8）。採用向けは AI_PROMPT_VERSION（必須）。育成・定着は AI_TRAINING_PROMPT_VERSION、経年比較は
 * AI_LONGITUDINAL_PROMPT_VERSION で、未設定（空を含む）なら null（無効）。版が登録されていて種類が合い、本番・Preview では承認された
 * 版であることは、起動時の検証（lib/utils/env.ts）が確かめる
 */
export function promptVersionOf(kind: AiAnalysisKind): string | null {
  const env = serverEnv();
  switch (kind) {
    case "recruitment":
      return env.AI_PROMPT_VERSION;
    case "training":
      return env.AI_TRAINING_PROMPT_VERSION ?? null;
    case "longitudinal":
      return env.AI_LONGITUDINAL_PROMPT_VERSION ?? null;
  }
}

/** 生成できる設定か（11-6 §2.7.4）。採用向けは常に有効 */
export function isAiKindEnabled(kind: AiAnalysisKind): boolean {
  return promptVersionOf(kind) !== null;
}
