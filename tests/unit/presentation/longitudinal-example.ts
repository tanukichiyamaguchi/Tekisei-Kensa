// 11-6 §2.6.3 の入力文の例（架空の値）を読む単体テストの補助。例の囲みの中身と行、スコアの行（まとまり → 項目名・前回・今回）、
// 例の値（スコアの行の数と、例の下の「例の値」の注記）から作った前回・今回の受験を返す。経年比較の計算（longitudinal-calc.test.ts）と、
// 入力文の組み立ての M7-ai-14 が共用する
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  LONGITUDINAL_ITEMS,
  toComparableExam,
  type ComparableExam,
  type LongitudinalGroup,
} from "@/lib/presentation/longitudinal-calc";
import type { LongitudinalExamDto } from "@/lib/services/dto/ai";

const SPEC = readFileSync(
  fileURLToPath(new URL("../../../docs/基本設計/11_参照元の更新/11-6_AI解説.md", import.meta.url)),
  "utf8",
);

/** 11-6 §2.6.3 の節（見出しから §2.6.4 の見出しの前まで） */
export const SECTION_2_6_3: string = (() => {
  const from = SPEC.indexOf("#### 2.6.3 ");
  const to = SPEC.indexOf("#### 2.6.4 ", from);
  if (from < 0 || to < 0) throw new Error("11-6 §2.6.3 の節が見つかりません");
  return SPEC.slice(from, to);
})();

/** §2.6.3 の入力文の例の囲みの中身（閉じる「~~~~」の前の改行を除く。入力文は末尾に改行を付けない） */
export const EXAMPLE_TEXT: string = (() => {
  const block = /~~~~text\n([\s\S]+?)\n~~~~/.exec(SECTION_2_6_3)?.[1];
  if (block === undefined) throw new Error("§2.6.3 の入力文の例が見つかりません");
  return block;
})();

/** 例の行（EXAMPLE_TEXT を \n で分けたもの） */
export const EXAMPLE_LINES: readonly string[] = Object.freeze(EXAMPLE_TEXT.split("\n"));

/**
 * 例の値の注記（§2.6.3 の例の下）。送信日と信頼係数、前回のストレス耐性の保存値は、この注記のとおりに作る（注記が変わったら
 * longitudinalExample() が失敗する）
 */
export const EXAMPLE_VALUES_NOTE =
  "- 例の値: 前回の送信 2025-10-03・信頼係数 82.4、今回の送信 2026-10-20・信頼係数 76.2。前回のストレス耐性は保存値 −3 を 0 にしたもの（§2.6.2 の 1）。";

/** 例のまとまりの見出し（「■{名前}｜…」）の名前 → まとまり */
const GROUP_OF_HEADING: Readonly<Record<string, LongitudinalGroup>> = Object.freeze({
  性格特性: "traits",
  ソーシャルスタイル: "socialStyles",
  組織との相性: "compatibility",
  リスク: "risks",
});

/** 例のスコアの 1 行（行のまま・項目名・前回・今回の値） */
export interface ExampleScoreLine {
  readonly line: string;
  readonly label: string;
  readonly prev: number;
  readonly now: number;
}

/** 例のスコアの行（まとまり → 行。まとまりと行の並びは例のまま） */
export function exampleScoreLines(): Map<LongitudinalGroup, ExampleScoreLine[]> {
  const map = new Map<LongitudinalGroup, ExampleScoreLine[]>();
  let group: LongitudinalGroup | null = null;
  for (const line of EXAMPLE_LINES) {
    const heading = /^■(.+?)｜/.exec(line);
    if (heading !== null) {
      group = GROUP_OF_HEADING[heading[1]!] ?? null;
      if (group === null) throw new Error(`知らないまとまり: ${line}`);
      map.set(group, []);
      continue;
    }
    const m = /^(\S+) ([\d.]+)→([\d.]+)（/.exec(line);
    if (group !== null && m !== null) {
      map.get(group)!.push({ line, label: m[1]!, prev: Number(m[2]), now: Number(m[3]) });
    }
  }
  return map;
}

/** Asia/Tokyo（UTC+9）の年月日の 12 時 */
function tokyoNoon(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d, 12 - 9));
}

/** 例の前回・今回の受験（応答の 1 回分の形と、比べる値） */
export interface LongitudinalExample {
  readonly previousDto: LongitudinalExamDto;
  readonly currentDto: LongitudinalExamDto;
  readonly previous: ComparableExam;
  readonly current: ComparableExam;
}

/**
 * 例の値の前回・今回の受験。スコアは例の行の数（前回のストレス耐性は注記のとおり保存値 −3）、送信日は Asia/Tokyo の 12 時、職業は
 * 例の【職種】、氏名は架空の値（入力文には入らない）
 */
export function longitudinalExample(): LongitudinalExample {
  if (!SECTION_2_6_3.includes(EXAMPLE_VALUES_NOTE)) {
    throw new Error("§2.6.3 の例の値の注記が変わっています");
  }
  const occupationLabel = /^【職種】(.+)$/.exec(EXAMPLE_LINES[0] ?? "")?.[1];
  if (occupationLabel === undefined) throw new Error("§2.6.3 の例に【職種】の行がありません");
  const parsed = exampleScoreLines();
  const scoresAt = (side: "prev" | "now"): LongitudinalExamDto["scores"] => {
    const valuesOf = (group: LongitudinalGroup) =>
      Object.fromEntries(
        LONGITUDINAL_ITEMS[group].map((item, i) => {
          const line = parsed.get(group)?.[i];
          if (line === undefined || line.label !== item.label) {
            throw new Error(`§2.6.3 の例に ${item.label} の行がありません`);
          }
          return [item.key, line[side]];
        }),
      );
    const scores = {
      traits: valuesOf("traits"),
      socialStyles: valuesOf("socialStyles"),
      compatibility: valuesOf("compatibility"),
      risks: valuesOf("risks"),
    } as unknown as LongitudinalExamDto["scores"];
    return side === "prev"
      ? { ...scores, compatibility: { ...scores.compatibility, stress_tolerance: -3 } }
      : scores;
  };
  const dto = (
    resultId: string,
    submittedAt: Date,
    reliability: number,
    side: "prev" | "now",
  ): LongitudinalExamDto => ({
    resultId,
    submittedAt: submittedAt.toISOString(),
    reliability,
    occupationLabel,
    respondentName: "見本 花子",
    scores: scoresAt(side),
  });
  const previousDto = dto("result-previous", tokyoNoon(2025, 10, 3), 82.4, "prev");
  const currentDto = dto("result-current", tokyoNoon(2026, 10, 20), 76.2, "now");
  return {
    previousDto,
    currentDto,
    previous: toComparableExam(previousDto),
    current: toComparableExam(currentDto),
  };
}
