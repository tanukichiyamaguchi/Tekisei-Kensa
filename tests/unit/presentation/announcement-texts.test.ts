// lib/presentation/announcements.ts のお知らせの文言（11-8 §2.8・§3.14。ID なしと、M7-misc-15 の文言の分）。
// - 11-8 §2.8.3〜§2.8.5 の 3 つの表のすべての行（バッジ・見出し・リード・項目とアイコン・番号・使い方の札と文・注記）が、定数を表の書き方に戻した
//   ものと一字一句同じこと。表の「（改行）」は見出しの行の区切り、「［ ］」は太字、「✦」は文字の前に星（SparkIcon）を描く部分（spark）で、
//   行の終わりのかっこ書きは仕様書の注記。どの表がどのお知らせかは、節の見出しのキーと、§2.8.1 の表（順・キー・参照元の Popup の名前）で決める
// - 「閉じる」と下の注記が、§2.8.2 と §2.15 の文と同じこと
// - M7-misc-15 の文言の分: E の項目が 3 つで、マニュアルの文が無いこと。A の使い方の太字が、今の画面のボタンの名前であること
// - 依頼主に確認いただいた文言（11-8 7 章の 1〜3、11 総論 7.2 の 26〜28）が、表の文のままであること（27 は出さない文）
// - 文が指すタブ・ボタン・画面・区分・回答リンクの名前が、今の画面の定数と同じこと（画面の名前を変えたときに、お知らせが古いままにならない）
// - 画面の部品（Client Component）から読めるように、実行時には何も読まないこと（型だけを lib/db/types.ts から読む）
// 部品が描く HTML（番号の 1〜3・b 要素・星の場所）は、お知らせの部品のテストで確かめる
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ANNOUNCEMENT_KEYS } from "@/lib/db/types";
import { TRAINING_CONTEXT_KEYS } from "@/lib/masters/training-context";
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import {
  ANNOUNCEMENTS,
  ANNOUNCEMENT_CLOSE,
  ANNOUNCEMENT_FOOTNOTE,
  ANNOUNCEMENT_HOWTO,
  type AnnouncementContent,
  type AnnouncementIcon,
  type TextPart,
} from "@/lib/presentation/announcements";
import {
  CLASSIFICATION_SCREEN_TEXTS,
  EMPLOYMENT_SCREEN_TEXTS,
} from "@/lib/presentation/classification-texts";
import { EMPLOYMENT_STATUS_LABELS } from "@/lib/presentation/employment";

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), "utf8");
const SPEC = read("docs/基本設計/11_参照元の更新/11-8_管理画面の枠・アカウント・お知らせ.md");
const OVERVIEW = read("docs/基本設計/11_参照元の更新への追従.md");

/** 仕様書の、見出し from の行から見出し to の行の手前まで */
function section(from: string, to: string): string {
  const start = SPEC.indexOf(`\n${from}`);
  const end = SPEC.indexOf(`\n${to}`, start + 1);
  if (start < 0 || end < 0) throw new Error(`${from} が見つからない`);
  return SPEC.slice(start, end);
}
/** 節の表の行（列に分けたもの。区切りの行を除く。初めの 1 つは表の見出しの行） */
const tableRows = (text: string): string[][] =>
  text
    .split("\n")
    .filter((line) => line.startsWith("| "))
    .map((line) => line.slice(2, -2).split(" | "));

/** お知らせの 3 つの節（番号の順。見出しの「お知らせ A（…。キー `ai_recruitment`）」から、どのお知らせかを読む） */
const SECTIONS = [
  section("#### 2.8.3 ", "#### 2.8.4 "),
  section("#### 2.8.4 ", "#### 2.8.5 "),
  section("#### 2.8.5 ", "#### 2.8.6 "),
].map((text) => {
  const heading = /^#### 2\.8\.\d お知らせ ([ADE])（.+。キー `(\w+)`）$/m.exec(text);
  if (heading === null) throw new Error("お知らせの節の見出しが読めない");
  const [head, ...rows] = tableRows(text);
  if (head?.join("・") !== "部分・文言") throw new Error(`表の見出しが違う: ${head?.join("・")}`);
  return { letter: heading[1]!, key: heading[2]!, rows };
});

/** 行の終わりの、文言でない仕様書の注記（［ ］の使い方と、根拠） */
const SPEC_NOTES: Readonly<Record<string, string>> = {
  "A リード": "（［ ］は太字。以下同じ）",
  "A 使い方の文": "（太字の前後に半角の空白。参照元どおり）",
  "D 使い方の文": "（参照元どおり。11-6 のタブの名前と 8 項目に合う）",
};
const withoutNote = (letter: string, place: string, cell: string): string => {
  const note = SPEC_NOTES[`${letter} ${place}`];
  if (note === undefined) return cell;
  if (!cell.endsWith(note)) throw new Error(`注記の形が違う: ${cell}`);
  return cell.slice(0, -note.length);
};

/** §2.8.3・§2.8.4 の表の、アイコンの言い方 */
const ICON_WORDS: Readonly<Record<AnnouncementIcon, string>> = {
  user: "人",
  chat: "吹き出し",
  sprout: "芽",
  target: "的",
  handshake: "握手",
};

/** 部分の並びを、仕様書の書き方に戻す（続く太字は 1 つの［ ］。星は文字の「✦」） */
function written(parts: readonly TextPart[]): string {
  let out = "";
  let bold = false;
  for (const part of parts) {
    if ((part.bold === true) !== bold) {
      out += bold ? "］" : "［";
      bold = !bold;
    }
    out += part.spark === true ? `✦${part.text}` : part.text;
  }
  return bold ? `${out}］` : out;
}

/** お知らせの中身を、仕様書の表の行（部分・文言）に戻す */
function writtenRows(content: AnnouncementContent): string[][] {
  return [
    ["バッジ", content.badge],
    ["見出し（h2）", content.titleLines.join("（改行）")],
    ["リード", written(content.lead)],
    ...content.items.map(({ icon, title, text }, i) =>
      icon === null && title === null
        ? [`番号 ${i + 1}`, text]
        : [
            `項目 ${i + 1}（${icon === null ? "なし" : ICON_WORDS[icon]}のアイコン）`,
            `見出し「${title}」、説明「${text}」`,
          ],
    ),
    ...(content.howto === null
      ? []
      : [
          ["使い方の札", ANNOUNCEMENT_HOWTO],
          ["使い方の文", written(content.howto)],
        ]),
    ...(content.note === null ? [] : [["注記", content.note]]),
  ];
}

/** 太字の部分をつないだ文字（星は「✦」） */
const boldOf = (parts: readonly TextPart[] | null): string =>
  written(parts?.filter((part) => part.bold === true) ?? []).slice(1, -1);
/** お知らせの文字のすべて（部分に分けたまま） */
const textsOf = (content: AnnouncementContent): string[] => [
  content.badge,
  ...content.titleLines,
  ...content.lead.map((part) => part.text),
  ...content.items.flatMap((item) => [item.title ?? "", item.text]),
  ...(content.howto ?? []).map((part) => part.text),
  content.note ?? "",
];
const ALL: readonly AnnouncementContent[] = Object.values(ANNOUNCEMENTS);
const { ai_recruitment: A, ai_training: D, employment_analysis: E } = ANNOUNCEMENTS;

describe("（ID なし）お知らせの文言（11-8 §2.8.3〜§2.8.5・§2.8.2・§2.15）", () => {
  it("お知らせは ANNOUNCEMENT_KEYS の 3 つで、並び（出す順）とキーと見た目（variant）が §2.8.1 の表（順・キー・参照元の Popup E・D・A）と同じ。文言の節の見出しのキーも合う", () => {
    const order = tableRows(section("#### 2.8.1 ", "#### 2.8.2 ")).filter(([no]) =>
      /^\d$/.test(no ?? ""),
    );
    const expected = order.map(([, key = "", popup = ""]) => [
      key.replace(/`/g, ""),
      /^Popup ([ADE])（/.exec(popup)?.[1]?.toLowerCase(),
    ]);
    expect(expected).toEqual([
      ["employment_analysis", "e"],
      ["ai_training", "d"],
      ["ai_recruitment", "a"],
    ]);
    expect(Object.keys(ANNOUNCEMENTS)).toEqual([...ANNOUNCEMENT_KEYS]);
    expect(ALL.map((content) => [content.key, content.variant])).toEqual(expected);
    expect(
      Object.fromEntries(SECTIONS.map(({ key, letter }) => [key, letter.toLowerCase()])),
    ).toEqual(Object.fromEntries(expected));
  });

  it.each(SECTIONS.map(({ letter, key, rows }) => [letter, key, rows] as const))(
    "お知らせ %s（%s）の表のすべての行が、定数を表の書き方に戻したものと一字一句同じ",
    (letter, key, rows) => {
      const content = ALL.find((c) => c.key === key);
      expect(content, key).toBeDefined();
      // 表の読み落としが無い（バッジ・見出し・リードと、項目か番号、使い方の札と文か、注記）
      expect(rows).toHaveLength({ A: 8, D: 9, E: 7 }[letter] ?? 0);
      expect(writtenRows(content!)).toEqual(
        rows.map(([place = "", cell = ""]) => [place, withoutNote(letter, place, cell)]),
      );
    },
  );

  it("「✦」は文字に入れず、前に星を描く部分（spark）にする。A・D の使い方の文だけにあり、その部分は「✦」の後ろの半角の空白から始まる。絵文字も入れない", () => {
    for (const text of ALL.flatMap(textsOf))
      expect(text).not.toMatch(/✦|\p{Extended_Pictographic}/u);
    for (const content of [A, D]) {
      const sparks = content.howto?.filter((part) => part.spark === true) ?? [];
      expect(
        sparks.map((part) => [part.bold, part.text[0]]),
        content.key,
      ).toEqual([[true, " "]]);
      expect(
        content.lead.some((part) => part.spark),
        content.key,
      ).toBe(false);
    }
    expect(E.lead.some((part) => part.spark === true || part.bold === true)).toBe(false);
  });

  it("E は番号の付いた文だけで（アイコンと見出しは無い）、使い方が無く注記がある。A・D は、どの項目にもアイコンと見出しがあり、注記が無い", () => {
    expect(E.items.map(({ icon, title }) => [icon, title])).toEqual(
      Array.from({ length: 3 }, () => [null, null]),
    );
    expect([E.howto, typeof E.note]).toEqual([null, "string"]);
    for (const content of [A, D]) {
      for (const { icon, title } of content.items) {
        expect(icon, content.key).not.toBeNull();
        expect(title, content.key).toMatch(/\S/);
      }
      expect(content.howto, content.key).not.toBeNull();
      expect(content.note, content.key).toBeNull();
    }
  });

  it("「閉じる」と下の注記は、§2.8.2 の表の「閉じるボタン」「注記」の文と、§2.15 の表の行と同じ", () => {
    const shape = new Map(
      tableRows(section("#### 2.8.2 ", "#### 2.8.3 ")).map(([part = "", text = ""]) => [
        part,
        text,
      ]),
    );
    expect(shape.get("閉じるボタン")?.startsWith(`「${ANNOUNCEMENT_CLOSE}」。`)).toBe(true);
    expect(shape.get("注記")?.startsWith(`「${ANNOUNCEMENT_FOOTNOTE}」。`)).toBe(true);
    const row = tableRows(section("### 2.15 ", "## 3. ")).find(
      ([, keys]) => keys === "`ANNOUNCEMENT_CLOSE`・`ANNOUNCEMENT_FOOTNOTE`",
    );
    expect(row?.[2]?.split("／")).toEqual([ANNOUNCEMENT_CLOSE, ANNOUNCEMENT_FOOTNOTE]);
  });
});

describe("M7-misc-15 の文言の分（11-8 §2.8.3・§2.8.5）と、依頼主に確認いただいた文言（11-8 7 章の 1〜3、11 総論 7.2 の 26〜28）", () => {
  /** 11-8 7 章の no の行の「文言・内容」の列 */
  const chapter7 = (no: number): string => {
    const row = tableRows(section("## 7. ", "## 別表A ")).find(([n]) => n === String(no));
    if (row === undefined) throw new Error(`11-8 7 章の ${no} の行が無い`);
    return row[2] ?? "";
  };
  /** 11 総論 7.2 の no の行の「文言（案）・内容」の列（11-8 の from の行のもの） */
  const overview = (no: number, from: number): string => {
    const row = tableRows(OVERVIEW).find(
      ([n, spec]) => n === String(no) && spec === `11-8 の ${from}`,
    );
    if (row === undefined) throw new Error(`総論 7.2 の ${no} の行が無い`);
    return row[3] ?? "";
  };

  it("お知らせ A の使い方の太字は「「✦ 採用向けAI解説を生成」」（26。参照元の「✦ AI解説を表示」のボタンは今の画面に無い）", () => {
    expect(boldOf(A.howto)).toBe("「✦ 採用向けAI解説を生成」");
    const cell = `${boldOf(A.howto)}（参照元「✦ AI解説を表示」）`;
    expect([chapter7(1), overview(26, 1)]).toEqual([cell, cell]);
  });

  it("お知らせ E の項目は 3 つで、参照元の 4 番目の「マニュアルを、最新の画面に合わせて更新しました。」は、どのお知らせにも出さない（27。K-38）", () => {
    expect(E.items).toHaveLength(3);
    const omitted = "マニュアルを、最新の画面に合わせて更新しました。";
    const cell = `「${omitted}」を出さない`;
    expect([chapter7(2), overview(27, 2)]).toEqual([cell, cell]);
    for (const text of ALL.flatMap(textsOf)) {
      expect(text).not.toContain(omitted);
      expect(text).not.toContain("マニュアル");
    }
  });

  it("お知らせ E の注記は、区分の規則（K-28）の事実の文（28。K-35）", () => {
    const cell = `「${E.note}」`;
    expect([chapter7(3), overview(28, 3)]).toEqual([cell, cell]);
  });
});

describe("（ID なし）お知らせの文が指す名前が、今の画面の定数と同じ", () => {
  it("A・D の使い方の太字は、結果詳細の AI 解説のボタン「採用向けAI解説を生成」とタブ「育成・定着AI解説」。D の「8項目」は、育成・定着の入力の数", () => {
    expect(boldOf(A.howto)).toBe(`「✦ ${AI_TEXTS.generate.recruitment}」`);
    expect(boldOf(D.howto)).toBe(`「✦ ${AI_TEXTS.tabs.training}」`);
    expect(written(D.howto ?? [])).toContain(`現場の状況（${TRAINING_CONTEXT_KEYS.length}項目）`);
  });

  it("E の番号 1・2 は、サイドメニューの「在籍・退職」「組織内分類」と、一覧の行のボタン「変更」、組織内分類の「全員」「在籍」「退職」", () => {
    const { all, stay, left } = CLASSIFICATION_SCREEN_TEXTS.summary.modes;
    expect(E.items[0]?.text).toBe(
      `「${ADMIN_TEXTS.nav.employment}」画面で、入社日・退職日を登録できます（各行の右端の「${EMPLOYMENT_SCREEN_TEXTS.list.edit}」から）。`,
    );
    expect(E.items[1]?.text).toBe(
      `「${ADMIN_TEXTS.nav.classification}」で、「${all}／${stay}／${left}」を切り替えて見られます。`,
    );
  });

  it("E の注記は、アカウント画面の「求職者用の回答リンク」「既存スタッフ用の回答リンク」と、区分の「求職者」「在籍」", () => {
    const { applicant, executive } = ACCOUNT_TEXTS.links;
    const { candidate, employed } = EMPLOYMENT_STATUS_LABELS;
    expect(E.note).toContain(`${applicant.title}から受験された方を「${candidate}」`);
    expect(E.note).toContain(
      `${executive.title}と再受験のリンクから受験された方を「${employed}」にしております`,
    );
  });
});

describe("（ID なし）lib/presentation/announcements.ts が実行時に読むもの", () => {
  it("import・export … from は型だけ（部品（Client Component）から読んでも、lib/db の実行時コードを引き込まない）。import()・require も使わない", () => {
    const source = read("lib/presentation/announcements.ts");
    const lines = source.split("\n").filter((line) => /^\s*import\b|\bfrom\s+"/.test(line));
    expect(lines).toEqual(['import type { AnnouncementKey } from "@/lib/db/types";']);
    expect(source).not.toMatch(/\b(?:import|require)\s*\(/);
  });
});
