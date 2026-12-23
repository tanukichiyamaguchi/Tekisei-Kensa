// 類似分析の計算（11-5 §2.3.3・§3.8。式は参照元のまま）。純関数で、結果は保存しない（呼ぶたびに計算する）。
// 距離はサーバ（相手を並べる lib/services/similarity-candidates.ts）が、類似度は画面が、このファイルの関数で求める。
// 類似度は参照元の式が四捨五入を含むので、この similarityPercent だけは採点エンジンの中で丸める（保存しない値。距離は丸めない）
import { TRAIT_KEYS } from "./types";
import type { TraitScores } from "./types";

/** 類似度が 0% になる距離 = √16 × 22（参照元の DREF） */
export const SIMILARITY_REFERENCE_DISTANCE = 88;

/**
 * 16の特性のユークリッド距離 √(Σ(本人 − 相手)²)。TRAIT_KEYS の順に足し、丸めない。
 * 値は 0.5 刻みで、差の 2 乗の和に端数の誤差が出ない（同じ和なら同じ距離になる。並べ替えに許容誤差は要らない）
 */
export function traitDistance(a: TraitScores, b: TraitScores): number {
  let sum = 0;
  for (const k of TRAIT_KEYS) {
    const diff = a[k] - b[k];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/** 類似度（%。0〜100 の整数）= max(0, Math.round((1 − 距離 ÷ 88) × 100)) */
export function similarityPercent(distance: number): number {
  return Math.max(0, Math.round((1 - distance / SIMILARITY_REFERENCE_DISTANCE) * 100));
}

/** 16 の値がすべて 0 か（参照元は値がすべて 0 の行を相手にしない。11-5 §2.3.2 の手順 7） */
export function isAllZeroTraits(traits: TraitScores): boolean {
  return TRAIT_KEYS.every((k) => traits[k] === 0);
}
