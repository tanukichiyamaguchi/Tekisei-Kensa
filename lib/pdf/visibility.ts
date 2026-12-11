// PDF のモードと、非表示の PDF（restricted）で描かない項目（11-5 §2.5.5・§3.8、K-15・K-16・K-24）
export type PdfMode = "full" | "restricted";

export interface PdfSectionVisibility {
  readonly showGrade: boolean; // 概要の評価の箱 rs-hyo（11-4 §2.18）
  readonly showMatchScore: boolean; // 概要の組織との合致度のカード rs-gat
  readonly showRisks: boolean; // 概要の注意したいリスクのカード rs-risk1 とリスクのセクション rs-rk（目次の「リスク」も）
  readonly showPosition: boolean; // 組織内のポジション。restricted でも true（11-4 の部品はいつも描く。K-15）
  readonly showAiAnalysis: boolean; // AI 解説の領域 ai（目次の「AI解説」も）。全画面のときだけ true（生成済みかどうかは問わない）
}

/** 画面（結果詳細）と同じ表示 */
export const FULL_VISIBILITY: PdfSectionVisibility = {
  showGrade: true,
  showMatchScore: true,
  showRisks: true,
  showPosition: true,
  showAiAnalysis: true,
};

/**
 * full: すべて true。restricted: showGrade・showMatchScore・showRisks・showAiAnalysis が false、showPosition は true（11-5 §3.8）。
 * 全画面の PDF の AI 解説の領域は、表示中のタブの 1 種類を、生成前の案内・生成中・生成済み・失敗のどれでもそのときの状態で描く
 * （K-24・K-26。11-5 §2.5.6）。非表示の PDF は AI 解説の本文にリスクの数値の引用が入るため載せない（K-16・K-24）
 */
export function visibilityForMode(mode: PdfMode): PdfSectionVisibility {
  const restricted = mode === "restricted";
  return {
    showGrade: !restricted,
    showMatchScore: !restricted,
    showRisks: !restricted,
    // 組織内のポジション（名前・説明・絵）は非表示の対象「評価・合致度・リスク」に含まれない（K-15。11-5 §2.5.5）
    showPosition: true,
    showAiAnalysis: !restricted,
  };
}
