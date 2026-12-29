// lib/presentation/similarity-texts.ts の SIMILARITY_TEXTS（11-5 §2.7。ID なし）: §2.3.4 の表の 17 行と、その下の「氏名が空なら」の文を
// 読み、固定の文字と、差し込みの前後の文字が同じこと。表の「／」と「・」は文言の区切り、「［数］」は数の入力の場所、「{…}」は差し込み
// （見本の値を入れて比べる）、「（参照元: …）」「（7 章の 2・3）」は仕様書の注記で、文言に含めない。文言はこの表にあるものと、輪の中の
// 「%」（§2.3.7）だけで、どの階層も凍結されていること。「〜」が波ダッシュ（U+301C）で、全角と半角の使い分けが §2.3.4 のとおりであること
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { SIMILARITY_TEXTS as T } from "@/lib/presentation/similarity-texts";

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-5_比較・類似分析・PDF.md", import.meta.url),
  ),
  "utf8",
);

/** §2.3.4（構成の図・文言の表・箇条） */
const SECTION = (() => {
  const from = SPEC.indexOf("#### 2.3.4 ");
  const to = SPEC.indexOf("#### 2.3.5 ", from);
  if (from < 0 || to < 0) throw new Error("§2.3.4 が見つからない");
  return SPEC.slice(from, to);
})();

/** 表の行（場所 → 文言の列）。初めの 1 つは表の見出しの行 */
const ROWS: ReadonlyMap<string, string> = new Map(
  [...SECTION.matchAll(/^\| (.+?) \| (.+) \|$/gm)].slice(1).map((m) => [m[1]!, m[2]!] as const),
);

/** 読んだ行の場所（表に読み落としが無いことを確かめる） */
const readPlaces: string[] = [];

/** 1 行の文言の列。note は行の終わりの仕様書の注記（除く） */
function cellOf(place: string, note?: RegExp): string {
  const cell = ROWS.get(place);
  if (cell === undefined) throw new Error(`§2.3.4 の表に無い: ${place}`);
  readPlaces.push(place);
  if (note === undefined) return cell;
  if (!note.test(cell)) throw new Error(`注記の形が違う: ${cell}`);
  return cell.replace(note, "");
}

/** 「／」（か separator）で区切った、ちょうど count 個の文言 */
function split(cell: string, count: number, separator = "／"): string[] {
  const texts = cell.split(separator);
  if (texts.length !== count) throw new Error(`${count} 個でない: ${cell}`);
  return texts;
}

/** 箇条書きの「太字「…」」「「…」」を、太字かどうかで分けた文字の並びにする。between は「」の外の文字（区切りと注記） */
function howtoItem(place: string, between: string) {
  const cell = cellOf(place);
  const quoted = /(太字)?「([^」]*)」/g;
  if (cell.replace(quoted, "") !== between) throw new Error(`箇条書きの形が違う: ${cell}`);
  return [...cell.matchAll(quoted)].map((m) => ({ text: m[2]!, strong: m[1] !== undefined }));
}

/** 「{前}［数］{後}」の前と後ろ */
const aroundInput = (text: string) => split(text, 2, "［数］");

/** 差し込みの見本の値 */
const SAMPLE = { 類似度: "86", 一覧の人数: "7", 順位: "1", n: "10", 差: "4.5" } as const;
const fill = (template: string): string =>
  template.replace(/\{([^}]+)\}/g, (_, name: string) => {
    if (!(name in SAMPLE)) throw new Error(`見本の値が無い: ${name}`);
    return SAMPLE[name as keyof typeof SAMPLE];
  });

/** 表の文言を、SIMILARITY_TEXTS と同じ形に並べたもの（差し込みは見本の値を入れた文） */
const FROM_SPEC = (() => {
  const reference = /（参照元: [^（）]*）$/;
  const [topN, showAll] = split(cellOf("操作の帯"), 2);
  const [pairHeading, versus, similarity, zoneLabels, zoneHeadings, sentence] = split(
    cellOf("左の枠"),
    6,
  );
  const labels = split(zoneLabels!, 3, "・");
  const headings = split(zoneHeadings!, 3, "・");
  const pair = /^\{本人の氏名\}（太字）(.+)\{相手の氏名\}（太字）(.+)$/.exec(sentence!);
  if (pair === null) throw new Error(`2 人の文の形が違う: ${sentence}`);
  const [gaugeHeading, gaugeNames, ticks, gaugePercent, gaugeHigh, gaugeMid] = split(
    cellOf("ゲージ"),
    6,
  );
  // 目盛の数字は文言の定数でなく、similarity-view.ts の similarityGauge が境目の値から作る（similarity-view.test.ts）
  if (ticks !== "0・{中の境目}・{高の境目}・100") throw new Error(`目盛の形が違う: ${ticks}`);
  const [skillsHeading, counts, skillsHigh, skillsMid, skillLevels, diff] = split(
    cellOf("スキル別の一致"),
    6,
  );
  const [ok, yel, red] = split(skillLevels!, 3, "・");
  const [listHeading, people, rank, listPercent, listSimilarity] = split(cellOf("右の枠"), 5);
  const [emptyHeading, emptyBody] = split(cellOf("0 人"), 2);
  const [loading, failedHeading, failedBody] = split(
    cellOf("読み込み中・失敗（アプリだけ）", /（7 章の 2・3）$/),
    3,
  );
  const [close, pairPanel, listPanel, radar] = split(cellOf("読み上げの名前"), 4);
  const noName = /^- 氏名が空なら「([^」]+)」と出す/m.exec(SECTION)?.[1];
  if (noName === undefined) throw new Error("「氏名が空なら」の文が無い");
  return {
    eyebrow: cellOf("小見出し", reference),
    title: cellOf("題"),
    lead: cellOf("説明", reference),
    howto: {
      heading: cellOf("説明の枠の見出し"),
      items: [
        howtoItem("箇条書き 1", "に続けて"),
        howtoItem(
          "箇条書き 2",
          "、、、、、（境目を画面で変えても、この文は変えない。参照元どおり）",
        ),
        [{ text: cellOf("箇条書き 3"), strong: false }],
        howtoItem("箇条書き 4", "、、"),
      ],
    },
    controls: { topN, showAll },
    zones: {
      ok: { label: labels[0], heading: headings[0] },
      yel: { label: labels[1], heading: headings[1] },
      red: { label: labels[2], heading: headings[2] },
    },
    levels: { ok, yel, red },
    pair: {
      heading: pairHeading,
      versus,
      similarity,
      percentSign: "%", // §2.3.7 の「「%」（16px・太さ 600…）」（下のテストで確かめる）
      between: pair[1],
      after: pair[2],
    },
    gauge: {
      heading: gaugeHeading,
      percent: fill(gaugePercent!),
      high: aroundInput(gaugeHigh!)[0],
      mid: aroundInput(gaugeMid!)[0],
      unit: aroundInput(gaugeHigh!)[1],
    },
    skills: {
      heading: skillsHeading,
      count: fill(counts!),
      high: aroundInput(skillsHigh!)[0],
      mid: aroundInput(skillsMid!)[0],
      unit: aroundInput(skillsHigh!)[1],
      diff: fill(diff!),
    },
    list: {
      heading: listHeading,
      people: fill(people!),
      rank: fill(rank!),
      percent: fill(listPercent!),
      similarity: listSimilarity,
    },
    note: cellOf("注記"),
    empty: { heading: emptyHeading, body: emptyBody },
    loading,
    failed: { heading: failedHeading, body: failedBody },
    labels: { close, pairPanel, listPanel, radar },
    noName,
    displayName: noName,
    // 定数では 1 つにまとめた文字（同じことを確かめる）: ゲージの名前（低い順）と、入力の単位の 2 つ目
    shared: {
      gaugeNames: split(gaugeNames!, 3, "・"),
      gaugeUnit: aroundInput(gaugeMid!)[1],
      skillsUnit: aroundInput(skillsMid!)[1],
    },
  };
})();

/** SIMILARITY_TEXTS の差し込みの関数を、見本の値で呼んだ文に替えたもの（文言が増えると FROM_SPEC に無いので落ちる） */
const CALLED = {
  ...T,
  gauge: { ...T.gauge, percent: T.gauge.percent(86) },
  skills: {
    ...T.skills,
    count: [T.levels.ok, T.levels.yel, T.levels.red]
      .map((level) => T.skills.count(level, 10))
      .join("・"),
    diff: T.skills.diff("4.5"),
  },
  list: {
    ...T.list,
    people: T.list.people(7),
    rank: T.list.rank(1),
    percent: T.list.percent(86),
  },
  displayName: T.displayName(""),
};

/** オブジェクトの葉の文字（深さ優先） */
function leaves(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(leaves);
}

/** オブジェクトと、その中のオブジェクトがすべて凍結されているか */
function deeplyFrozen(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return true;
  return Object.isFrozen(value) && Object.values(value).every(deeplyFrozen);
}

describe("SIMILARITY_TEXTS（11-5 §2.3.4・§2.7）", () => {
  it("§2.3.4 の表の 17 行をすべて読んでいる", () => {
    expect(ROWS.size).toBe(17);
    expect([...readPlaces].sort()).toEqual([...ROWS.keys()].sort());
  });

  it("固定の文字と、差し込みの前後の文字が表と同じで、表に無い文言は輪の中の「%」だけ（差し込みは見本の値で呼んで比べる）", () => {
    const { shared, ...expected } = FROM_SPEC;
    expect(CALLED).toEqual(expected);
    // 定数では 1 つにまとめた文字
    expect([T.levels.red, T.levels.yel, T.levels.ok]).toEqual(shared.gaugeNames);
    expect(T.gauge.unit).toBe(shared.gaugeUnit);
    expect(T.skills.unit).toBe(shared.skillsUnit);
    // 輪の中の「%」は §2.3.7 のカードの文にある
    expect(SPEC).toContain(
      "中央に「{類似度}」（Outfit 40px・太さ 700・字間 −0.03em）と「%」（16px",
    );
  });

  it("説明の枠の 4 行は、太字の部分を分けて持ち、つなぐと 1 行の文になる", () => {
    expect(T.howto.items.map((item) => item.map((part) => part.text).join(""))).toEqual([
      "波形が近いほど、タイプが似ていて、相性も良い傾向があります。類似度（％）が高いほど、2人の16の特性のかたちが重なります。",
      "類似 高（80％以上）はとても近いタイプ、中（65\u301c79％）はやや近いタイプ、低はタイプが異なります。",
      "「スキル別の一致」では、どの特性が近く（一致）、どの特性が離れているかが分かります。",
      "採用や配置では、似ている人は気が合いやすく、似ていない人は補い合える関係になりやすい、という見方に使えます。",
    ]);
    expect(T.howto.items.map((item) => item.map((part) => part.strong))).toEqual([
      [true, false],
      [true, false, true, false, true, false],
      [false],
      [false, true, false],
    ]);
  });

  it("差し込みのある文言は、値をそのまま入れる。氏名は、空のときだけ「（名前なし）」にする", () => {
    expect(T.gauge.percent(0)).toBe("0%");
    expect(T.list.percent(100)).toBe("100%");
    expect(T.list.people(3)).toBe("3人");
    expect(T.list.rank(10)).toBe("10位");
    expect(T.skills.count("低", 0)).toBe("低 0");
    expect(T.skills.diff("0")).toBe("差 0");
    expect(T.displayName("")).toBe("（名前なし）");
    expect(T.displayName("テストテスト 01")).toBe("テストテスト 01");
  });

  it("文字の決まり（§2.3.4）: 「〜」は波ダッシュ（U+301C）、「％」「：」「（）」は全角、間の空白は半角。半角の「%」は数のすぐ後だけ", () => {
    const texts = leaves(CALLED);
    expect(texts.length).toBeGreaterThan(40);
    expect(texts.filter((text) => text.includes("\u301c"))).toEqual(["中（65\u301c79％）"]);
    // 全角チルダ（U+FF5E）・全角の空白（U+3000）・半角の「:」「(」「)」は使わない
    expect(texts.filter((text) => /[\uff5e\u3000:()]/.test(text))).toEqual([]);
    expect(texts.filter((text) => text.includes("%"))).toEqual(["%", "86%", "86%"]);
    expect([T.pair.between, T.pair.after.slice(0, 4)]).toEqual([" さんと ", " さんの"]);
    expect([T.skills.high, T.skills.mid]).toEqual(["一致 高：差 ", "一致 中：差 "]);
  });

  it("どの階層も凍結されている", () => {
    expect(deeplyFrozen(T)).toBe(true);
  });
});
