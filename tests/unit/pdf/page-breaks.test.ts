// M7-compare-09〜12（11-5 §5.1）: PDF の改ページ lib/pdf/page-breaks.ts（11-5 §2.5.7・§2.5.8・§3.8。K-46・K-47）。強制の区切り
// （forcedBreakPositions）、区切りの探し方（computeCutPoints の強制の区切りと、印の無い位置の探し方）、ページの切り出し（pageSlices）。
// ID の無い分: 印の定数（§3.8 の BREAK_BITS・BREAK_LEVELS）と、印の付け方の純関数（範囲の印 markRange・要素の印 breakBitsOf・見出しの
// 判定 isHeadingCandidate。DOM を読む部分は印刷用ページの pdf-pagination-dom.ts で、E2E の M7-compare-40〜42 が確かめる）。
// 見本の 1 ページの高さ PAGE は §2.5.2 の 1200 × 277 ÷ 190 = 1749.47…px、ページの枠の高さ BOX は 1749px
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  BREAK_BITS,
  BREAK_LEVELS,
  breakBitsOf,
  computeCutPoints,
  forcedBreakPositions,
  isHeadingCandidate,
  markRange,
  pageSlices,
  type BreakElement,
  type BreakMarks,
  type HeadingCandidate,
} from "@/lib/pdf/page-breaks";

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-5_比較・類似分析・PDF.md", import.meta.url),
  ),
  "utf8",
);

/** 1 ページの高さ（§2.5.2。1749.47…px）と、ページの枠の高さ（その小数を切り捨てた 1749px） */
const PAGE = (1200 * 277) / 190;
const BOX = 1749;

/** 高さ H の印（どの位置にも印が無い）と強制の区切り */
function marksOf(height: number, forced: readonly number[] = []): BreakMarks {
  return { height, bits: new Uint8Array(height + 1), forced };
}

/** 印の無い位置を探すときの見本: 高さ 5000、強制の区切りなしで、どの位置にも bit を付けた印（1 回目は want 1749・lo 699） */
function filledMarks(bit: number): BreakMarks {
  const marks = marksOf(5000);
  marks.bits.fill(bit);
  return marks;
}

/** 決まった種から作る 0 以上 1 未満の数の並び（テストの見本を毎回同じにする） */
function sequence(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe("1 ページの高さと印の定数（11-5 §2.5.2・§3.8）", () => {
  it("1 ページの高さは 1749.47…px、ページの枠の高さはその切り捨ての 1749px", () => {
    expect(PAGE).toBeCloseTo(1749.47, 2);
    expect(BOX).toBe(Math.floor(PAGE));
  });

  it("BREAK_BITS・BREAK_LEVELS は §3.8 の値で、組み合わせは 15（1+2+4+8）→ 11（1+2+8）→ 3（1+2）→ 1", () => {
    expect(SPEC).toContain(
      "export const BREAK_BITS = { content: 1, heading: 2, box: 4, block: 8 } as const;",
    );
    expect(SPEC).toContain("export const BREAK_LEVELS = [15, 11, 3, 1] as const;");
    expect(BREAK_BITS).toEqual({ content: 1, heading: 2, box: 4, block: 8 });
    const { content, heading, box, block } = BREAK_BITS;
    expect(BREAK_LEVELS).toEqual([
      content + heading + box + block,
      content + heading + block,
      content + heading,
      content,
    ]);
  });
});

describe("M7-compare-09 forcedBreakPositions（強制の区切り。§2.5.7 の (2)）", () => {
  const open = (id: string, top: number, height = 500) => ({ id, top, height, folded: false });

  it("セクションの上端の切り捨て − 16 を昇順に返す（0 未満は 0）", () => {
    expect(
      forcedBreakPositions(
        [open("rs-fit", 5200.9), open("rs-ov", 1236.4), open("rs-rk", 10), open("rs-tr", 3016)],
        { skipOverview: false },
      ),
    ).toEqual([0, 1220, 3000, 5184]);
    // 上端 16 は 0、17.9 は切り捨てて 1、15.99 は切り捨てて −1 なので 0
    expect(
      forcedBreakPositions([open("rs-ov", 16), open("rs-tr", 17.9), open("rs-rk", 15.99)], {
        skipOverview: false,
      }),
    ).toEqual([0, 0, 1]);
    expect(forcedBreakPositions([], { skipOverview: false })).toEqual([]);
  });

  it("高さが 0 のセクション（描かれていない。非表示の PDF のリスクなど）は入らない", () => {
    expect(
      forcedBreakPositions([open("rs-ov", 1000), open("rs-rk", 3000, 0), open("rs-fit", 3000)], {
        skipOverview: false,
      }),
    ).toEqual([984, 2984]);
  });

  it("たたんでいるセクションは入らない（K-46）。開いているセクションは入る", () => {
    const sections = [
      open("rs-ov", 1000),
      { id: "rs-tr", top: 2000, height: 60, folded: true },
      { id: "rs-rk", top: 2076, height: 60, folded: true },
      open("rs-fit", 2152),
    ];
    expect(forcedBreakPositions(sections, { skipOverview: false })).toEqual([984, 2136]);
    const opened = sections.map((section) => ({ ...section, folded: false }));
    expect(forcedBreakPositions(opened, { skipOverview: false })).toEqual([984, 1984, 2060, 2136]);
  });

  it("skipOverview（非表示の PDF）では rs-ov が入らない（K-47）。ほかのセクションは変わらず、偽（全画面の PDF）なら rs-ov も入る", () => {
    const sections = [open("rs-ov", 900), open("rs-tr", 2500), open("rs-rk", 4100)];
    expect(forcedBreakPositions(sections, { skipOverview: true })).toEqual([2484, 4084]);
    expect(forcedBreakPositions(sections, { skipOverview: false })).toEqual([884, 2484, 4084]);
  });

  it("7 セクションの見本: 非表示の PDF（リスクは描かず高さ 0）で 16の特性をたたむと、組織との相性・人物像・育て方・接し方の 4 つ", () => {
    const sections = [
      open("rs-ov", 640.5),
      { id: "rs-tr", top: 2310.2, height: 64, folded: true },
      open("rs-rk", 2390, 0),
      open("rs-fit", 2390),
      open("rs-pf", 3990.7),
      open("rs-ln", 5520),
      open("rs-ss", 7811.3),
    ];
    expect(forcedBreakPositions(sections, { skipOverview: true })).toEqual([
      2374, 3974, 5504, 7795,
    ]);
    // 同じ並びで skipOverview が偽なら、rs-ov も入る
    expect(forcedBreakPositions(sections, { skipOverview: false })).toEqual([
      624, 2374, 3974, 5504, 7795,
    ]);
  });
});

describe("M7-compare-10 computeCutPoints（強制の区切り。§2.5.7 の (3)）", () => {
  it("強制の区切りまでが 1 ページの高さの 1.08 倍以内なら、そこで切る（1 ページを超える 1.05 倍のページができる）", () => {
    const cuts = computeCutPoints(marksOf(4000, [1836]), PAGE);
    expect(cuts).toEqual([0, 1836, 3585, 4000]);
    expect(cuts[1]! / PAGE).toBeCloseTo(1.05, 2);
    expect(cuts[1]!).toBeGreaterThan(PAGE);
  });

  it("1.08 倍の境目: 1889px（1.0798 倍）は強制の区切りで切り、1890px（1.0803 倍）は先に 1 ページの高さで探して切る", () => {
    expect(PAGE * 1.08).toBeGreaterThan(1889);
    expect(PAGE * 1.08).toBeLessThan(1890);
    expect(computeCutPoints(marksOf(4000, [1889]), PAGE)).toEqual([0, 1889, 3638, 4000]);
    expect(computeCutPoints(marksOf(4000, [1890]), PAGE)).toEqual([0, 1749, 1890, 3639, 4000]);
  });

  it("直前の区切りから 40px 以内の強制の区切りは飛ばす（40px ちょうども飛ばし、41px は切る）", () => {
    expect(computeCutPoints(marksOf(1000, [40]), PAGE)).toEqual([0, 1000]);
    expect(computeCutPoints(marksOf(1000, [41]), PAGE)).toEqual([0, 41, 1000]);
    // 500 で切ったあとの 530 は飛ばし、541 で切る
    expect(computeCutPoints(marksOf(2000, [500, 530, 541]), PAGE)).toEqual([0, 500, 541, 2000]);
  });

  it("最後は H（強制の区切りが無く 1 ページに入れば [0, H]。H と同じ位置と H より下の強制の区切りでは切らない）", () => {
    expect(computeCutPoints(marksOf(1000), PAGE)).toEqual([0, 1000]);
    expect(computeCutPoints(marksOf(1000, [1000]), PAGE)).toEqual([0, 1000]);
    expect(computeCutPoints(marksOf(1000, [1200]), PAGE)).toEqual([0, 1000]);
    expect(computeCutPoints(marksOf(1001, [997]), PAGE)).toEqual([0, 997, 1001]);
    expect(computeCutPoints(marksOf(4), PAGE)).toEqual([0, 4]);
  });

  it("H − y ≤ 4 で終わる（1 ページの高さ 3px の見本: 残り 4px は区切らず、5px なら区切る）", () => {
    // 残りが 4px 以下で終わることが区切りに出るのは、1 ページの高さ × 1.08 が 4px を下回るときだけ（それより高いと、残りは
    // 強制の区切りと同じ扱いで H までの 1 ページになる）
    expect(computeCutPoints(marksOf(7), 3)).toEqual([0, 3, 7]);
    expect(computeCutPoints(marksOf(8), 3)).toEqual([0, 3, 6, 8]);
  });
});

describe("M7-compare-11 computeCutPoints（印の無い位置の探し方。§2.5.7 の (3)）", () => {
  it("印の無い位置が 1 ページの高さの 40〜100% にあれば、その中のいちばん下で切る（両端を含む）", () => {
    const marks = filledMarks(BREAK_BITS.content);
    marks.bits[1200] = 0;
    marks.bits[1500] = 0;
    expect(computeCutPoints(marks, PAGE)).toEqual([0, 1500, 3249, 5000]);

    const atWant = filledMarks(BREAK_BITS.content);
    atWant.bits[1749] = 0;
    atWant.bits[800] = 0;
    expect(computeCutPoints(atWant, PAGE)[1]).toBe(1749);

    const atLo = filledMarks(BREAK_BITS.content);
    atLo.bits[699] = 0;
    expect(computeCutPoints(atLo, PAGE)[1]).toBe(699);
  });

  it("1 ページの高さの 40% より上では区切らない（印の無い位置が 698 だけなら want の 1749）", () => {
    const marks = filledMarks(BREAK_BITS.content);
    marks.bits.fill(0, 0, 699);
    expect(computeCutPoints(marks, PAGE)[1]).toBe(1749);
  });

  it("15 で見つからず 11 で見つかる: 枠のある箱（4）だけをまたぐ位置で切る", () => {
    const marks = filledMarks(BREAK_BITS.content);
    marks.bits.fill(BREAK_BITS.box, 1000, 1101);
    expect(computeCutPoints(marks, PAGE)[1]).toBe(1100);
  });

  it("11 で見つからず 3 で見つかる: ひとまとまり（8）と箱（4）だけをまたぐ位置で切る", () => {
    const marks = filledMarks(BREAK_BITS.content);
    marks.bits.fill(BREAK_BITS.block, 1000, 1101);
    marks.bits.fill(BREAK_BITS.block | BREAK_BITS.box, 1050, 1061);
    expect(computeCutPoints(marks, PAGE)[1]).toBe(1100);
  });

  it("3 で見つからず 1 で見つかる: 見出しとその直後（2）だけの位置で切る", () => {
    const marks = filledMarks(BREAK_BITS.content);
    marks.bits.fill(BREAK_BITS.heading, 1000, 1101);
    marks.bits[1040] = BREAK_BITS.heading | BREAK_BITS.box | BREAK_BITS.block;
    expect(computeCutPoints(marks, PAGE)[1]).toBe(1100);
  });

  it("どの組み合わせでも見つからなければ want（1 ページの高さの切り捨て）で切る", () => {
    expect(computeCutPoints(filledMarks(BREAK_BITS.content), PAGE)).toEqual([0, 1749, 3498, 5000]);
    expect(computeCutPoints(filledMarks(15), PAGE)).toEqual([0, 1749, 3498, 5000]);
  });

  it("緩める前の組み合わせが優先: 箱だけをまたぐ下の位置より、印の無い上の位置で切る", () => {
    const marks = filledMarks(BREAK_BITS.content);
    marks.bits.fill(BREAK_BITS.box, 1700, 1750);
    marks.bits[900] = 0;
    expect(computeCutPoints(marks, PAGE)[1]).toBe(900);
  });

  it("markRange で付けた印: 1 ページの下端にかかるカード（枠のある箱）は、その上端の位置で切る", () => {
    const marks = marksOf(5000);
    // 30px ごとに高さ 20px の文字の行と、1500〜1900.4px の枠のある箱（カード）
    for (let top = 0; top < 5000; top += 30) {
      markRange(marks.bits, top, top + 20, BREAK_BITS.content);
    }
    markRange(marks.bits, 1500, 1900.4, BREAK_BITS.box);
    expect(computeCutPoints(marks, PAGE)[1]).toBe(1500);
  });

  it("結果の各ページの高さは 1 ページの高さ以下。超えるのは強制の区切りか H で終わる 1.08 倍以内のページ（縮めるページ）だけ", () => {
    const random = sequence(20261209);
    for (let trial = 0; trial < 200; trial += 1) {
      const height = 2000 + Math.floor(random() * 18000);
      const marks = marksOf(
        height,
        Array.from({ length: Math.floor(random() * 8) }, () => Math.floor(random() * height)).sort(
          (a, b) => a - b,
        ),
      );
      for (let k = 0; k < 120; k += 1) {
        const top = random() * height;
        const bit = [1, 2, 4, 8][Math.floor(random() * 4)]!;
        markRange(marks.bits, top, top + random() * (random() < 0.1 ? 2500 : 300), bit);
      }
      const cuts = computeCutPoints(marks, PAGE);
      const name = `見本 ${trial}（H = ${height}、強制の区切り ${marks.forced.join(",")}）`;
      expect(cuts[0], name).toBe(0);
      expect(cuts[cuts.length - 1], name).toBe(height);
      for (let k = 0; k + 1 < cuts.length; k += 1) {
        const [top, bottom] = [cuts[k]!, cuts[k + 1]!];
        expect(bottom, name).toBeGreaterThan(top);
        if (bottom - top <= BOX) continue;
        expect(marks.forced.includes(bottom) || bottom === height, name).toBe(true);
        expect(bottom - top, name).toBeLessThanOrEqual(PAGE * 1.08);
      }
      for (const slice of pageSlices(cuts, BOX)) {
        expect(slice.height * slice.scale, name).toBeLessThanOrEqual(BOX + 1e-9);
      }
    }
  });
});

describe("M7-compare-12 pageSlices（ページの切り出し。§2.5.8）", () => {
  it("上端と高さは区切りどおり。高さ 1749px 以下は縮めず（1）、1800px は 1749 ÷ 1800 に縮める", () => {
    expect(pageSlices([0, 1749, 3549, 5000], BOX)).toEqual([
      { top: 0, height: 1749, scale: 1 },
      { top: 1749, height: 1800, scale: 1749 / 1800 },
      { top: 3549, height: 1451, scale: 1 },
    ]);
  });

  it("縮める境目は 1749px（1750px から縮める）", () => {
    expect(pageSlices([0, 1750, 3499], BOX)).toEqual([
      { top: 0, height: 1750, scale: 1749 / 1750 },
      { top: 1750, height: 1749, scale: 1 },
    ]);
  });

  it("computeCutPoints の区切りから切り出すと、強制の区切りで切った 1.05 倍のページだけが縮む", () => {
    expect(pageSlices(computeCutPoints(marksOf(4000, [1836]), PAGE), BOX)).toEqual([
      { top: 0, height: 1836, scale: 1749 / 1836 },
      { top: 1836, height: 1749, scale: 1 },
      { top: 3585, height: 415, scale: 1 },
    ]);
  });

  it("区切りが 1 つ以下ならページは無い", () => {
    expect(pageSlices([0], BOX)).toEqual([]);
    expect(pageSlices([], BOX)).toEqual([]);
  });
});

describe("markRange（範囲の印。§2.5.7 の (1)）", () => {
  it("範囲は上端の切り捨て + 1 から下端の切り上げ − 1 まで（要素の上端と下端の位置そのものには付かない）", () => {
    const bits = new Uint8Array(11);
    markRange(bits, 2, 5, BREAK_BITS.content);
    expect([...bits]).toEqual([0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0]);
    const fractional = new Uint8Array(11);
    markRange(fractional, 2.5, 5.5, BREAK_BITS.box);
    expect([...fractional]).toEqual([0, 0, 0, 4, 4, 4, 0, 0, 0, 0, 0]);
  });

  it("ほかの印と足し合わせる（OR。同じ印を重ねても変わらない）", () => {
    const bits = new Uint8Array(11);
    markRange(bits, 2, 5, BREAK_BITS.content);
    markRange(bits, 3, 7, BREAK_BITS.box);
    markRange(bits, 3, 7, BREAK_BITS.box);
    expect([...bits]).toEqual([0, 0, 0, 1, 5, 4, 4, 0, 0, 0, 0]);
  });

  it("0〜H（長さ − 1）に収める（写す範囲の上下にはみ出す要素・外の要素）", () => {
    const bits = new Uint8Array(11);
    markRange(bits, -5.5, 2, BREAK_BITS.block);
    markRange(bits, 8.2, 30, BREAK_BITS.heading);
    markRange(bits, 12, 20, BREAK_BITS.content);
    markRange(bits, -9, -1, BREAK_BITS.content);
    expect([...bits]).toEqual([8, 8, 0, 0, 0, 0, 0, 0, 0, 2, 2]);
  });

  it("中に整数の位置が無い要素（高さ 1px 以下・高さ 0）には付かない", () => {
    const bits = new Uint8Array(11);
    markRange(bits, 3.2, 3.8, BREAK_BITS.content);
    markRange(bits, 3, 3, BREAK_BITS.content);
    markRange(bits, 3, 4, BREAK_BITS.content);
    expect([...bits]).toEqual(new Array(11).fill(0));
    markRange(bits, 3, 5, BREAK_BITS.content);
    expect([...bits]).toEqual([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
  });
});

describe("breakBitsOf（要素の印と守る高さの上限。§2.5.7 の (1) の表）", () => {
  /** 要素の性質（既定はどれも偽で高さ 100px）から付ける印 */
  const marksFor = (overrides: Partial<BreakElement>) =>
    breakBitsOf(
      {
        content: false,
        heading: false,
        boxed: false,
        keepTogether: false,
        height: 100,
        ...overrides,
      },
      PAGE,
    );
  const none = { bits: 0, headingExtra: 0 };

  it("文字・図（1）は高さが 1 ページの 90% 以下のときだけ", () => {
    expect(marksFor({ content: true, height: PAGE * 0.9 })).toEqual({ bits: 1, headingExtra: 0 });
    expect(marksFor({ content: true, height: PAGE * 0.9 + 0.01 })).toEqual(none);
  });

  it("見出し（2）は高さが 1 ページ以下のときだけで、範囲の下に 90px を足す（見出しの文字は文字・図でもある）", () => {
    expect(marksFor({ heading: true, height: PAGE })).toEqual({ bits: 2, headingExtra: 90 });
    expect(marksFor({ heading: true, height: PAGE + 0.01 })).toEqual(none);
    expect(marksFor({ content: true, heading: true, height: 24 })).toEqual({
      bits: 3,
      headingExtra: 90,
    });
  });

  it("枠のある箱（4）は文字・図でない要素だけで、高さが 1 ページの 98% 以下のときだけ", () => {
    expect(marksFor({ boxed: true, height: PAGE * 0.98 })).toEqual({ bits: 4, headingExtra: 0 });
    expect(marksFor({ boxed: true, height: PAGE * 0.98 + 0.01 })).toEqual(none);
    // 文字・図の要素（文字のある枠付きのボタンなど）は、枠があっても 4 を付けない。高すぎて 1 が付かないときも同じ
    expect(marksFor({ content: true, boxed: true, height: 40 })).toEqual({
      bits: 1,
      headingExtra: 0,
    });
    expect(marksFor({ content: true, boxed: true, height: PAGE * 0.95 })).toEqual(none);
    // 文字を直接持たない見出しの箱（中の文字は子の要素）は見出しと箱
    expect(marksFor({ heading: true, boxed: true, height: 40 })).toEqual({
      bits: 6,
      headingExtra: 90,
    });
  });

  it("ひとまとまり（8）は高さが 1 ページの 98% 以下のときだけ（カードは箱でもある）", () => {
    expect(marksFor({ keepTogether: true, height: PAGE * 0.98 }).bits).toBe(8);
    expect(marksFor({ keepTogether: true, height: PAGE * 0.98 + 0.01 }).bits).toBe(0);
    expect(marksFor({ keepTogether: true, boxed: true, height: 800 }).bits).toBe(12);
  });

  it("高さが 0 の要素には、どの印も付けない", () => {
    const all = { content: true, heading: true, boxed: true, keepTogether: true };
    expect(marksFor({ ...all, height: 0 })).toEqual(none);
    expect(marksFor({ ...all, height: 0.5 })).toEqual({ bits: 1 | 2 | 8, headingExtra: 90 });
  });
});

describe("isHeadingCandidate（見出しの判定の h1〜h6 でない要素。§2.5.7 の (1)）", () => {
  const BASE: HeadingCandidate = {
    ownText: "16の特性",
    display: "block",
    fontWeight: 700,
    height: 24,
    fontSize: 18,
    overlapsSibling: false,
  };
  const heading = (overrides: Partial<HeadingCandidate>) =>
    isHeadingCandidate({ ...BASE, ...overrides });

  it("すべての条件を満たすと真", () => {
    expect(isHeadingCandidate(BASE)).toBe(true);
  });

  it("文字は前後の空白を除いて 1〜30 文字（コードポイントで数える）", () => {
    expect(heading({ ownText: "あ".repeat(30) })).toBe(true);
    expect(heading({ ownText: "あ".repeat(31) })).toBe(false);
    expect(heading({ ownText: `\n  ${"あ".repeat(30)}\u3000` })).toBe(true);
    expect(heading({ ownText: "\u{20BB7}".repeat(30) })).toBe(true);
    expect(heading({ ownText: "\u{20BB7}".repeat(31) })).toBe(false);
    expect(heading({ ownText: "あ" })).toBe(true);
    expect(heading({ ownText: "" })).toBe(false);
    expect(heading({ ownText: " \n\u3000 " })).toBe(false);
  });

  it("数字・.・,・%・％・空白・/・／・:・：・- だけの文字（12.5% など）は偽。ほかの文字を含めば真", () => {
    for (const ownText of [
      "12.5%",
      "80％",
      "1,234",
      "2026/12/09",
      "12／3",
      "10:30",
      "10：30",
      "- 3 -",
      "0",
    ]) {
      expect(heading({ ownText }), ownText).toBe(false);
    }
    for (const ownText of ["A-1", "第1回", "12.5%の人", "1 / 16 位"]) {
      expect(heading({ ownText }), ownText).toBe(true);
    }
  });

  it("display に block・flex・grid のどれかを含むときだけ（inline-block・inline-flex・inline-grid も含む）", () => {
    for (const display of ["block", "inline-block", "flex", "inline-flex", "grid", "inline-grid"]) {
      expect(heading({ display }), display).toBe(true);
    }
    for (const display of ["inline", "table", "table-cell", "list-item", "contents", "none"]) {
      expect(heading({ display }), display).toBe(false);
    }
  });

  it("文字の太さは 700 以上、高さは 0 より大きく 48px 未満、文字の大きさは 13px 以上", () => {
    expect(heading({ fontWeight: 699 })).toBe(false);
    expect(heading({ fontWeight: 900 })).toBe(true);
    expect(heading({ height: 0 })).toBe(false);
    expect(heading({ height: 0.5 })).toBe(true);
    expect(heading({ height: 47.99 })).toBe(true);
    expect(heading({ height: 48 })).toBe(false);
    expect(heading({ fontSize: 12.99 })).toBe(false);
    expect(heading({ fontSize: 13 })).toBe(true);
  });

  it("同じ親の中に縦の範囲が重なるほかの要素があると偽", () => {
    expect(heading({ overlapsSibling: true })).toBe(false);
  });
});
