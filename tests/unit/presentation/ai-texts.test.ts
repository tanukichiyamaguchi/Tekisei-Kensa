// M7-ai-23（11-6 §5.1）: AI 解説の文言 ai-texts.ts（11-6 §2.15 の PR-7.9・PR-7.10・PR-7.11a・PR-7.11b の分）。文言は 11-6 の 2 章（仕様）に
// そのままの文字で書かれていること（タブ・生成ボタン・準備中の注記・生成中・8 項目の入力欄は §2.15 の表、読み上げの名前は §2.1、案内は
// §2.4.2・§2.5.2、失敗の枠は §2.3.4、採用向けの表示は §2.4.3、育成・定着の表示は §2.5.5、8 項目の入力欄は §2.5.3、経年比較の表示制限は
// §2.6.6、読み上げは §2.6.4、11-7 の確認画面の補足は §2.15 の表を読んで比べる）、K-19 の置き換え後の文（§0.5）で「院長」「クリニック」
// 「医院」を含まないこと（育成・定着の表示と 8 項目のラベル・選択肢にも無く、置き換えた文言が無いこと。経年比較の表示制限と確認画面の
// 補足は置き換えた文）、参照元の文字（半角の「~」・「…」・「◎」「△」「⚠」「＆」「！」「○」「×」、経年比較の読み上げの「〜」U+301C）の
// ままであることを確かめる。経年比較の作成中（§2.6.6）・確認画面の失敗の文（§2.6.4 の表）・レポート（§2.6.7・§2.6.8）は、値の入る文の
// 関数を仕様書の印（「{n}」「{件数}」など）で呼んだ文が、仕様書のその場所の文と一字一句同じであることと、§2.6.7 の「」で囲んだ文が
// どれも文言の定数にある（定数に置かない値の印と計算の値は理由を付けて挙げる）ことを確かめる。
// X-12（06 §11）: 失敗の理由の文（AI_FAILURE_TEXTS・aiFailureText。admin-texts.ts から移した T-30 群）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { AI_FAILURE_REASONS } from "@/lib/ai/errors";
import { AI_ANALYSIS_KINDS } from "@/lib/ai/kinds";
import { TRAINING_CONTEXT_ITEMS, TRAINING_CONTEXT_KEYS } from "@/lib/masters/training-context";
import { RECRUITMENT_CHIP_ORDER, TRAINING_CHIP_ORDER } from "@/lib/presentation/ai-area";
import { AI_FAILURE_TEXTS, AI_TEXTS as T, aiFailureText } from "@/lib/presentation/ai-texts";

const SPEC = readFileSync(
  fileURLToPath(new URL("../../../docs/基本設計/11_参照元の更新/11-6_AI解説.md", import.meta.url)),
  "utf8",
);

/** start の位置から end の手前まで（仕様書の節を切り出す） */
function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`見つからない: ${start}`);
  return text.slice(from, to);
}

const SECTION_0_5 = between(SPEC, "### 0.5 ", "### 0.6 ");
/** 11-6 の 2 章（仕様） */
const SECTION_2 = between(SPEC, "## 2. 仕様", "## 3. ");
const SECTION_2_1 = between(SPEC, "### 2.1 ", "### 2.2 ");
const SECTION_2_2 = between(SPEC, "### 2.2 ", "### 2.3 ");
const SECTION_2_3_2 = between(SPEC, "#### 2.3.2 ", "#### 2.3.3 ");
const SECTION_2_3_3 = between(SPEC, "#### 2.3.3 ", "#### 2.3.4 ");
const SECTION_2_3_4 = between(SPEC, "#### 2.3.4 ", "#### 2.3.5 ");
const SECTION_2_4_2 = between(SPEC, "#### 2.4.2 ", "#### 2.4.3 ");
const SECTION_2_4_3 = between(SPEC, "#### 2.4.3 ", "#### 2.4.4 ");
const SECTION_2_4_4 = between(SPEC, "#### 2.4.4 ", "### 2.5 ");
const SECTION_2_5_2 = between(SPEC, "#### 2.5.2 ", "#### 2.5.3 ");
const SECTION_2_5_3 = between(SPEC, "#### 2.5.3 ", "#### 2.5.4 ");
const SECTION_2_5_5 = between(SPEC, "#### 2.5.5 ", "### 2.6 ");
const SECTION_2_6_4 = between(SPEC, "#### 2.6.4 ", "#### 2.6.5 ");
const SECTION_2_6_6 = between(SPEC, "#### 2.6.6 ", "#### 2.6.7 ");
const SECTION_2_6_7 = between(SPEC, "#### 2.6.7 ", "#### 2.6.8 ");
const SECTION_2_6_8 = between(SPEC, "#### 2.6.8 ", "### 2.7 ");
const SECTION_2_15 = between(SPEC, "### 2.15 ", "### 2.16 ");

/** 文言の定数の文字をすべて取り出す */
function stringLeaves(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringLeaves);
  if (typeof value === "object" && value !== null)
    return Object.values(value).flatMap(stringLeaves);
  return [];
}

/** 育成・定着の 8 項目のラベルと選択肢の表示名（lib/masters/training-context.ts。画面の入力欄に出る文言） */
const TRAINING_CONTEXT_LABELS = TRAINING_CONTEXT_KEYS.flatMap((key) => [
  TRAINING_CONTEXT_ITEMS[key].label,
  ...TRAINING_CONTEXT_ITEMS[key].options.map((option) => option.label),
]);

/** §2.15 の表の、1 列目が constants の行の文言（2 列目を「／」で分けたもの） */
function textsRow(constants: string): string[] {
  const line = SECTION_2_15.split("\n").find((l) => l.startsWith(`| ${constants} | `));
  if (line === undefined) throw new Error(`§2.15 の表に無い: ${constants}`);
  return line.split(" | ")[1]!.split("／");
}

/** 案内の特徴の表（§2.4.2・§2.5.2）の行を上から [太字, 説明] で */
function featureRows(section: string): Array<[string, string]> {
  return [...section.matchAll(/^\| (\d) \| [^|]+ \| ([^|]+) \| ([^|]+) \|$/gm)].map((m) => [
    m[2]!,
    m[3]!,
  ]);
}

describe("M7-ai-23 AI_TEXTS（11-6 §2.15 の PR-7.9・PR-7.10・PR-7.11a の分と、経年比較の文言の一覧）", () => {
  it("どの文言も 11-6 の 2 章にそのままの文字で書かれている", () => {
    const leaves = stringLeaves(T);
    expect(leaves.length).toBeGreaterThan(40);
    expect(leaves.filter((text) => !SECTION_2.includes(text))).toEqual([]);
  });

  it("領域とタブの行の読み上げの名前は §2.1 の表の aria-label", () => {
    expect(SECTION_2_1).toContain(`\`section\`（\`aria-label="${T.area.label}"\`）`);
    expect(SECTION_2_1).toContain(`\`role="tablist"\`、\`aria-label="${T.area.tabsLabel}"\``);
    expect(T.area).toEqual({ label: "AI解説", tabsLabel: "AI解説の種類" });
  });

  it("タブは §2.15 の表の文で、§2.2 の表の順と種類（採用向け → 育成・定着 → 経年比較）", () => {
    expect(textsRow("`tabs.recruitment`・`tabs.training`・`tabs.longitudinal`")).toEqual(
      AI_ANALYSIS_KINDS.map((kind) => T.tabs[kind]),
    );
    const rows = [...SECTION_2_2.matchAll(/^\| (\d) \| ([^|]+) \| `(\w+)` \| /gm)].map((m) => [
      m[3]!,
      m[2]!,
    ]);
    expect(rows).toEqual(AI_ANALYSIS_KINDS.map((kind) => [kind, T.tabs[kind]]));
    expect(T.tabs).toEqual({
      recruitment: "採用向けAI解説",
      training: "育成・定着AI解説",
      longitudinal: "経年比較AI解説",
    });
  });

  it("生成ボタンと準備中の注記は §2.15 の表と §2.3.2 の文（失敗のあとも同じ文言のボタン。「再試行」は無い）", () => {
    expect(textsRow("`generate.recruitment`・`generate.training`")).toEqual([
      T.generate.recruitment,
      T.generate.training,
    ]);
    expect(SECTION_2_3_2).toContain(`| 採用向け | ${T.generate.recruitment} | `);
    expect(SECTION_2_3_2).toContain(`| 育成・定着 | ${T.generate.training} | `);
    expect(textsRow("`notReady`")).toEqual([T.notReady]);
    expect(SECTION_2_3_2).toContain(`ボタンの下に「${T.notReady}」`);
    expect(stringLeaves(T)).not.toContain("再試行");
  });

  it("生成中は §2.15 の表と §2.3.3 の文（見出しと説明の 2 行）", () => {
    expect(textsRow("`generating`")).toEqual([T.generating.title, ...T.generating.lines]);
    expect(SECTION_2_3_3).toContain(`見出し「${T.generating.title}」`);
    expect(SECTION_2_3_3).toContain(
      `説明「${T.generating.lines[0]}」（改行）「${T.generating.lines[1]}」（「~」は半角）`,
    );
  });

  it("失敗の枠の文は §2.3.4 の T-18・T-29（今の文言のまま）", () => {
    expect(SECTION_2_3_4).toContain(
      `「${T.failed}」（T-18）に続けて、理由の文（\`aiFailureText(error)\``,
    );
    expect(SECTION_2_3_4).toContain(`「${T.pollingTimeout}」（T-29）`);
    expect(T.failed).toBe("AI解説の生成に失敗しました。");
    expect(T.pollingTimeout).toBe("時間内に完了しませんでした。ページを再読み込みしてください");
  });

  it("採用向けの生成前の案内は §2.4.2 の見出し・副題・特徴 3 行", () => {
    const intro = T.intro.recruitment;
    expect(SECTION_2_4_2).toContain(`見出し「${intro.title}」、副題「${intro.subtitle}」`);
    expect(featureRows(SECTION_2_4_2)).toEqual(intro.features.map((f) => [f.title, f.description]));
    expect(intro.features).toHaveLength(3);
  });

  it("育成・定着の生成前の案内は §2.5.2 の見出し・副題・特徴 3 行・枠・警告（太字の部分は分けて持つ）", () => {
    const intro = T.intro.training;
    expect(SECTION_2_5_2).toContain(`見出し「${intro.title}」、副題「${intro.subtitle}」`);
    expect(featureRows(SECTION_2_5_2)).toEqual(intro.features.map((f) => [f.title, f.description]));
    expect(intro.features).toHaveLength(3);
    expect(SECTION_2_5_2).toContain(
      `「${intro.need.before}」に続けて太字「${intro.need.strong}」、続けて「${intro.need.after}」`,
    );
    expect(SECTION_2_5_2).toContain(`左に「${intro.warn.mark}」の丸`);
    expect(SECTION_2_5_2).toContain(
      `右に「${intro.warn.before}」に続けて太字「${intro.warn.strong}」、続けて「${intro.warn.after}」`,
    );
  });

  it("採用向けの表示は §2.4.3 の文（見出し帯・注意書き・チップのラベル・節と箱の見出し・「見極め：」・札・末尾・空の値）", () => {
    const view = T.recruitmentView;
    expect(SECTION_2_4_3).toContain(`「${view.band}」（18px`);
    expect(SECTION_2_4_3).toContain(`「${view.caution}」。下 16px`);
    expect(SECTION_2_4_3).toContain(`「${view.summary}」（14.5px`);
    expect(SECTION_2_4_3).toContain(`左「${view.strengths}」（参照元: このクリニック。K-19）`);
    expect(SECTION_2_4_3).toContain(`右「${view.cautions}」:`);
    expect(SECTION_2_4_3).toContain(`| 8 | ${view.questions} | `);
    expect(SECTION_2_4_3).toContain(`その下に「${view.intentLabel}」（#268177`);
    expect(SECTION_2_4_3).toContain(`| 9 | ${view.retention} | `);
    expect(SECTION_2_4_3).toContain(`見出し「${view.retainAlert}」（13.5px`);
    expect(SECTION_2_4_3).toContain(
      `行「${view.sign}」+ \`retention.sign\`、行「${view.action}」+ \`retention.action\``,
    );
    expect(SECTION_2_4_3).toContain(`「${view.footer}」（T-09。参照元: 院長。K-19）`);
    expect(SECTION_2_4_3).toContain(`値が空の文字のときは「${view.empty}」を出す`);
    expect(SECTION_2_4_4).toContain(`値が無いとき（空）は「${view.empty}」で mid`);
  });

  it("判定チップのラベルは §2.4.3 の 5 の順（即戦力性 → 離職リスク → 総合判定）と verdict のキー", () => {
    const labels = [...SECTION_2_4_3.matchAll(/「([^「」]+)」（`verdict\.(\w+)`）/g)].map((m) => [
      m[2]!,
      m[1]!,
    ]);
    expect(labels).toEqual(
      RECRUITMENT_CHIP_ORDER.map((kind) => [kind, T.recruitmentView.chips[kind]]),
    );
    expect(Object.keys(T.recruitmentView.chips).sort()).toEqual([...RECRUITMENT_CHIP_ORDER].sort());
  });

  it("K-19（§0.5）: 強みの箱の見出しと末尾（T-09）は置き換え後の文", () => {
    expect(T.recruitmentView.strengths).toBe("◎ このサロンで活きる強み");
    expect(SECTION_0_5).toContain(
      `| 採用向けの強みの箱の見出し | ${T.recruitmentView.strengths} | ◎ このクリニックで活きる強み |`,
    );
    expect(
      T.recruitmentView.footer.endsWith("生成結果は責任者が内容をご確認のうえご活用ください。"),
    ).toBe(true);
    expect(SECTION_0_5).toContain(
      `| 採用向けの末尾（T-09。今のアプリと同じ） | ${T.recruitmentView.footer} | …生成結果は院長が内容をご確認のうえご活用ください。 |`,
    );
  });

  it("育成・定着の表示は §2.5.5 の文（見出し帯と札・節の見出し・小見出し・原因の札の前置きと「診断外」・○ と ×・末尾）", () => {
    const view = T.trainingView;
    expect(SECTION_2_5_5).toContain(
      `「✦」（20px）と「${view.band}」（18px・太さ 900）と札「${view.tag}」（11.5px`,
    );
    expect(SECTION_2_5_5).toContain(`| 3 | ${view.urgent} | `);
    expect(SECTION_2_5_5).toContain(`に「${view.hypotheses}」（12.5px・太さ 900`);
    expect(SECTION_2_5_5).toContain(
      `札の文言は \`level\` が「${view.outOfDiagnosis}」なら「${view.outOfDiagnosis}」、それ以外は「${view.possibility}」+ \`level\``,
    );
    expect(SECTION_2_5_5).toContain(`| 4 | ${view.role} | `);
    expect(SECTION_2_5_5).toContain(`左「${view.have}」（\`role.have\``);
    expect(SECTION_2_5_5).toContain(`右「${view.lack}」（\`role.lack\``);
    expect(SECTION_2_5_5).toContain(`「${view.steps}」（13px・太さ 900`);
    expect(SECTION_2_5_5).toContain(`| 5 | ${view.daily} | `);
    expect(SECTION_2_5_5).toContain(
      `に「${view.okMark}」+ \`ok\`、改行、「${view.ngMark}」+ \`ng\``,
    );
    expect(SECTION_2_5_5).toContain(`| 6 | ${view.oneonone} | `);
    expect(SECTION_2_5_5).toContain(`| 7 | 末尾 | 「${view.footer}」。`);
    // 判定チップの値が空の文字のときの「-」は採用向けと同じ定数（recruitmentView.empty）
    expect(SECTION_2_5_5).toContain(`チップの値が空の文字なら「${T.recruitmentView.empty}」`);
    // §2.15 の表の trainingView の行に挙げた文字
    expect(SECTION_2_15).toContain(
      `「${view.possibility}」・「${view.outOfDiagnosis}」・「${view.okMark}」「${view.ngMark}」`,
    );
  });

  it("育成・定着の判定チップのラベルは §2.5.5 の 2 の順（期待役割へのマッチ度 → 離職リスク → サポートの必要度）と verdict のキー", () => {
    const labels = [...SECTION_2_5_5.matchAll(/「([^「」]+)」（`verdict\.(\w+)`）/g)].map((m) => [
      m[2]!,
      m[1]!,
    ]);
    expect(labels).toEqual(TRAINING_CHIP_ORDER.map((kind) => [kind, T.trainingView.chips[kind]]));
    expect(Object.keys(T.trainingView.chips).sort()).toEqual([...TRAINING_CHIP_ORDER].sort());
  });

  it("8 項目の入力欄は §2.15 の表と §2.5.3 の見出し・先頭の選択肢。8 項目のラベルと選択肢はマスタにあり、ここには写さない", () => {
    const ctx = T.trainingContext;
    expect(textsRow("`trainingContext.heading`・`placeholder`")).toEqual([
      ctx.heading,
      ctx.placeholder,
    ]);
    expect(SECTION_2_5_3).toContain(`見出し「${ctx.heading}」: 15px`);
    expect(SECTION_2_5_3).toContain(`先頭の選択肢「${ctx.placeholder}」（値は空`);
    expect(TRAINING_CONTEXT_LABELS).toHaveLength(8 + 36); // 8 項目のラベルと 36 の選択肢（§2.5.3 の表）
    expect(stringLeaves(T).filter((text) => TRAINING_CONTEXT_LABELS.includes(text))).toEqual([]);
  });

  it("K-19: どの文言（失敗の理由の文を含む）にも「院長」「クリニック」「医院」が無い", () => {
    const all = [...stringLeaves(T), ...Object.values(AI_FAILURE_TEXTS)];
    for (const word of ["院長", "クリニック", "医院"]) {
      expect(
        all.filter((text) => text.includes(word)),
        word,
      ).toEqual([]);
    }
  });

  it("K-19: 育成・定着の表示と 8 項目の文言（8 項目のラベル・選択肢の表示名を含む）にも「院長」「クリニック」「医院」が無く、置き換えた文言も無い（§0.5）", () => {
    const training = [
      ...stringLeaves(T.trainingView),
      ...stringLeaves(T.trainingContext),
      ...TRAINING_CONTEXT_LABELS,
    ];
    expect(training.length).toBeGreaterThan(60);
    for (const word of ["院長", "クリニック", "医院"]) {
      expect(
        training.filter((text) => text.includes(word)),
        word,
      ).toEqual([]);
    }
    // §0.5 の置き換えの表（1 列目は場所）に育成・定着の行が無く、医療・歯科の語が無いと書いてある
    const places = SECTION_0_5.split("\n")
      .filter((l) => /^\| [^-|]/.test(l) && !l.startsWith("| 場所 |"))
      .map((l) => l.split(" | ")[0]!.slice(2));
    expect(places).toHaveLength(5);
    expect(places.filter((place) => place.includes("育成・定着"))).toEqual([]);
    expect(SECTION_0_5).toContain(
      "8 項目の選択肢、案内、生成中、育成・定着の表示、経年比較のレポートのほかの文言に、医療・歯科の語は無い（参照元定義の全文で確かめた）",
    );
  });

  it("参照元の文字のまま: 「~」は半角（U+007E）、「…」は U+2026、「◎」「△」「⚠」（異体字セレクタなし）・「＆」「！」は全角、AI の後ろの空白は半角", () => {
    expect(T.generating.lines[1]).toBe("完了まで30~90秒ほどお待ちください");
    expect(T.generating.lines[1]).not.toMatch(/[\uFF5E\u301C]/); // 全角チルダ・波ダッシュではない
    expect(T.generating.lines[0].endsWith("\u2026")).toBe(true);
    expect(T.recruitmentView.strengths.startsWith("\u25CE ")).toBe(true);
    expect(T.recruitmentView.cautions.startsWith("\u25B3 ")).toBe(true);
    expect(T.recruitmentView.retainAlert).toBe("\u26A0 辞めそうなサイン \uFF06 引き止めの一手");
    expect(T.intro.training.warn.mark).toBe("\uFF01");
    expect(T.notReady).toBe("この AI 解説は準備中です。");
    expect(T.intro.recruitment.title).toBe("AI 採用アドバイザー");
    expect(T.recruitmentView.band).toBe("AI 採用・育成アドバイザー");
    expect(stringLeaves(T).filter((text) => text.includes("\uFE0F"))).toEqual([]);
  });

  it("育成・定着の参照元の文字のまま: 「◎」「△」、「○」（U+25CB）「×」（U+00D7）と後ろの半角の空白、「可能性 」の後ろの半角の空白、数字と「1on1」は半角", () => {
    const view = T.trainingView;
    expect(view.have).toBe("\u25CE 足りている");
    expect(view.lack).toBe("\u25B3 欠けている");
    expect(view.okMark).toBe("\u25CB ");
    expect(view.ngMark).toBe("\u00D7 ");
    expect(view.daily).toBe("3. 日常の接し方\uFF08\u25CBと\u00D7\uFF09");
    expect(view.possibility).toBe("可能性 ");
    expect(view.oneonone).toBe("4. 次回の1on1で聞くこと");
    expect(view.urgent.startsWith("1. ")).toBe(true);
    expect(view.role.startsWith("2. ")).toBe(true);
    expect(T.trainingContext.heading).toBe("現場の状況を入力\uFF088項目\uFF09");
    expect(view.band).toBe("AI 育成・定着アドバイザー");
  });

  it("経年比較の表示制限は §2.15 の表と §2.6.6 の見出しと本文（LongitudinalHiddenNotice。11-7 の状態 7 も同じ部品）", () => {
    const hidden = T.longitudinal.hidden;
    expect(textsRow("`longitudinal.hidden`")).toEqual([hidden.title, hidden.body]);
    expect(SECTION_2_6_6).toContain(`見出し「${hidden.title}」（17px・太さ 900・#2A2F5C）`);
    expect(SECTION_2_6_6).toContain(`本文「${hidden.body}」（13px・#6B7785`);
    expect(SECTION_2_6_6).toContain("11-7 の状態 7 も `LongitudinalHiddenNotice` を使う。");
  });

  it("経年比較の読み上げは §2.15 の表と §2.6.4 の 3 つの文（押したとき・レポートが出たとき・この画面で始めていない作成中を出したとき）", () => {
    const live = T.longitudinal.live;
    expect(textsRow("`longitudinal.live.*`")).toEqual([live.started, live.done, live.elsewhere]);
    expect(SECTION_2_6_4).toContain(
      `押したとき「${live.started}」、レポートが出たとき「${live.done}」、別の画面で始まった作成中の表示を出したとき（開いたときに状態が \`generating\` だったときを含む）「${live.elsewhere}」`,
    );
  });

  it("11-7 の確認画面の補足（readyNote）は §2.15 の表の文", () => {
    expect(textsRow("`longitudinal.readyNote`")).toEqual([T.longitudinal.readyNote]);
  });

  it("経年比較の文言は §2.15 の表の longitudinal の 6 つの行（表示制限・作成中・失敗の文・読み上げ・レポート・確認画面の補足）の分", () => {
    expect(Object.keys(T.longitudinal)).toEqual([
      "hidden",
      "readyNote",
      "live",
      "generating",
      "errors",
      "report",
    ]);
    expect(Object.keys(T.longitudinal.hidden)).toEqual(["title", "body"]);
    expect(Object.keys(T.longitudinal.live)).toEqual(["started", "done", "elsewhere"]);
    const rows = SECTION_2_15.split("\n")
      .filter((l) => l.startsWith("| `longitudinal."))
      .map((l) => l.split(" | ")[0]!.slice(2));
    expect(rows).toEqual([
      "`longitudinal.hidden`",
      "`longitudinal.generating`",
      "`longitudinal.errors.*`",
      "`longitudinal.live.*`",
      "`longitudinal.report.*`",
      "`longitudinal.readyNote`",
    ]);
  });

  it("K-19（§0.5）: 経年比較の表示制限の見出しと本文、確認画面の補足は置き換え後の文（責任者）", () => {
    const { hidden, readyNote } = T.longitudinal;
    expect(SECTION_0_5).toContain(
      `| 経年比較の表示制限の見出しと本文 | ${hidden.title}／${hidden.body} | このスタッフの経年比較は、院長のアカウントでのみ表示されます／必要な場合は、院長にご確認ください。 |`,
    );
    expect(SECTION_0_5).toContain(
      `| 経年比較の作成前の確認画面の補足（画面は 11-7。文言の定数は本書 §2.15） | ${readyNote} | …院長・幹部向けの参考情報で、… |`,
    );
    for (const text of [hidden.title, hidden.body, readyNote]) expect(text).toContain("責任者");
  });

  it("経年比較の読み上げの「〜」は波ダッシュ（U+301C）", () => {
    expect(T.longitudinal.live.started).toBe(
      "経年比較レポートを作成しています。1\u301C2分ほどかかります",
    );
    expect(T.longitudinal.live.started).not.toMatch(/[\uFF5E~]/);
  });
});

/** 値の入る文の関数を、仕様書の印（「{n}」など。文字）で呼ぶ（型は数でも、文字の印で呼べば仕様書の文の形になる） */
function callWith(fn: unknown, ...marks: string[]): unknown {
  return (fn as (...args: string[]) => unknown)(...marks);
}

/** §2.6.4 の失敗の文の表（「| 場面 | 文言 |」の表。同じ節の保存する項目の表は含めない）の文言の列 */
const ERROR_TABLE_TEXTS: readonly string[] = (() => {
  const from = SECTION_2_6_4.indexOf("| 場面 | 文言 |");
  const table = SECTION_2_6_4.slice(from, SECTION_2_6_4.indexOf("\n\n", from));
  return table
    .split("\n")
    .slice(2)
    .map((line) => line.slice(2, -2).split(" | ")[1]!);
})();

describe("M7-ai-23 AI_TEXTS.longitudinal の作成中・失敗の文・レポート（11-6 §2.6.4・§2.6.6・§2.6.7・§2.6.8・§2.15。PR-7.11b の分）", () => {
  const L = T.longitudinal;
  const R = L.report;

  it("作成中は §2.15 の表と §2.6.6 の見出しと 2 つの本文（この画面で始めた・それ以外）", () => {
    expect(textsRow("`longitudinal.generating`")).toEqual([
      L.generating.title,
      L.generating.here,
      L.generating.elsewhere,
    ]);
    expect(SECTION_2_6_6).toContain(`見出し「${L.generating.title}」（16px・太さ 900・#2A2F5C）`);
    expect(SECTION_2_6_6).toContain(
      `本文は、この画面で作成を始めたなら「${L.generating.here}」、それ以外（別の画面で始まった、または作成中に再読み込みした）なら「${L.generating.elsewhere}」。`,
    );
  });

  it("失敗の文は §2.6.4 の表の 4 つの文（文言の決まった行）で、表の場面の順に retry・slow・previousFailed・disabled", () => {
    expect(textsRow("`longitudinal.errors.*`")).toEqual(["§2.6.4 の表の 4 つの文"]);
    // 表の文言の列のうち、仕様書の書き方（`…`）を含まない行が決まった文。ほかは理由の文・応答の message・通知
    const fixed = ERROR_TABLE_TEXTS.filter((text) => !text.includes("`"));
    expect(fixed).toEqual([
      L.errors.retry,
      L.errors.slow,
      L.errors.previousFailed,
      L.errors.disabled,
    ]);
    expect(Object.keys(L.errors)).toEqual(["retry", "slow", "previousFailed", "disabled"]);
    expect(SECTION_2_6_4).toContain(
      `| 生成の応答が 502 で、理由が \`invalid_json\`・\`truncated\`・\`refusal\` | ${L.errors.retry} |`,
    );
    expect(SECTION_2_6_4).toContain(
      `| 読み直しが 10 分たっても \`generating\` のまま | ${L.errors.slow} |`,
    );
    expect(SECTION_2_6_4).toContain(
      `| 開いたときに状態が \`failed\`、または保存した出力が読めない | ${L.errors.previousFailed} |`,
    );
    expect(SECTION_2_6_4).toContain(`| 503 \`AI_KIND_DISABLED\` | ${L.errors.disabled} |`);
    expect(L.errors.disabled).toBe(T.notReady);
  });

  it("レポートの見出し帯の下の注意書き（K-19 で置き換えた文。§0.5）と警告（[前, 太字, 後]）は §2.6.7 の表の 2・3", () => {
    expect(SECTION_2_6_7).toContain(
      `| 2 | 注意書き \`.disc\` | 「${R.disc}」（参照元: 院長・幹部向け。K-19）`,
    );
    expect(SECTION_0_5).toContain(
      `| 経年比較のレポートの注意書き | ${R.disc} | 院長・幹部向けの参考情報です。… |`,
    );
    const trust = R.warnTrust("{lowTrust}");
    const blank = R.warnBlank("{blankNote}");
    expect(SECTION_2_6_7).toContain(
      `(a) 信頼係数の低い回があるとき「${trust[0]}」太字「${trust[1]}」「${trust[2]}」。`,
    );
    expect(SECTION_2_6_7).toContain(
      `(b) 算出されていないまとまりがあるとき「${blank[0]}」太字「${blank[1]}」「${blank[2]}」 |`,
    );
    expect(R.warnTrust("前回 35.5%")[0]).toBe(
      "信頼係数が40%未満の回があります（前回 35.5%）。落ち着いて答えられなかった可能性があり、",
    );
  });

  it("カード 3 つ（変化の大きさ・離職リスク・これからの重点）の見出し・値・説明は §2.6.7 のカードの表と離職リスクの規則", () => {
    expect(SECTION_2_6_7).toContain(
      `| ${R.size.title} | 白（\`.n\`） | 性格特性の比較ができないとき: 値「${R.na}」、説明「${R.size.naNote}」。`,
    );
    expect(SECTION_2_6_7).toContain(`と小さく「${callWith(R.size.movedOf16, "{n}")}」、横棒`);
    expect(R.size.movedOf16(3)).toBe("16項目中 3項目が変化");
    expect(SECTION_2_6_7).toContain(
      `説明は、回答のぶれの可能性（§2.6.2 の 19）があれば「${R.size.shaky}」、n が 6 以上「${R.size.review}」、3 以上「${R.size.partly}」、それ以外「${R.size.keep}」 |`,
    );
    expect(SECTION_2_6_7).toContain(`| ${R.risk.title} | 下の色 | lvP か lvS が`);
    expect(SECTION_2_6_7).toContain(
      `白、値「${R.na}」、説明「${R.risk.naNote}」。それ以外は下の規則 |`,
    );
    expect(SECTION_2_6_7).toContain(
      `| ${R.focus.title} | 地 #F2F0FB、枠 #D6D0F0、値 #463A8F（\`.k\`） | 値 \`focus\`。その下に小見出し「${R.focus.top}」（11px`,
    );
    expect(SECTION_2_6_7).toContain(
      `前回の段階の名前と今回の段階の名前が同じなら「${R.risk.same}」、ほぼ同じなら「${R.risk.near}」、それ以外は「${R.risk.arrow("{前回の段階の名前}")}」。`,
    );
    expect(SECTION_2_6_7).toContain(`- 値: 上げなら「{lvN の名前}」と小さく「${R.risk.bumped}」。`);
    expect(SECTION_2_6_7).toContain(
      `上げなら先に「${R.risk.scoreOnly("{lvS の名前}", `{前回と同じ名前なら「${R.risk.same}」、ほぼ同じなら「${R.risk.near}」、それ以外は「${R.risk.prevWas("{lvP の名前}")}」}`)}」と改行。`,
    );
    expect(SECTION_2_6_7).toContain(`で「${R.risk.moveLabel("{項目名}")}」と太字の差の書き方`);
    expect(SECTION_2_6_7).toContain(`そのような項目が無ければ「${R.risk.calm}」。`);
    expect(SECTION_2_6_7).toContain(
      `- 最下段（11.5px・太さ 500・#6B7785、上 4px）: 「${callWith(R.risk.average, "{avgP}", "{avgS}")}」。`,
    );
    expect(R.risk.average(38.8, 45)).toBe(
      "就業辞退・退職トラブル・メンタル不服・コミュ起因の支障の平均 38.8 → 45",
    );
    expect(R.risk.scoreOnly("中", R.risk.prevWas("低い"))).toBe(
      "スコアだけでは「中」（前回は「低い」）",
    );
  });

  it("良い変化・注意したい変化（§2.6.7 の表の 5）の見出し・説明・件数・札・行・空のときの文", () => {
    expect(SECTION_2_6_7).toContain(
      `| 左 | #BFE3D5 | #0F6E56 | ${R.panels.good.title} | ${R.panels.good.note} | 種類 a | 下がったものだけ |`,
    );
    expect(SECTION_2_6_7).toContain(
      `| 右 | #F3D9A4 | #8A4B00 | ${R.panels.watch.title} | ${R.panels.watch.note} | 種類 b | 上がったものだけ |`,
    );
    expect(SECTION_2_6_7).toContain(`リスクなら右に札「${R.panels.risk}」（10.5px`);
    expect(SECTION_2_6_7).toContain(
      `「${R.panels.fromTo("{前回}", "{今回}")}」（12.5px・#6B7785）`,
    );
    expect(SECTION_2_6_7).toContain(
      `カードの右上に「${callWith(R.panels.count, "{件数}")}」（12px`,
    );
    expect(SECTION_2_6_7).toContain(`1 つも無ければ「${R.panels.none}」（12.5px`);
  });

  it("育成・定着の反映の帯（§2.6.8）の札と「{ラベル}：」（区切りは全角の「：」U+FF1A）", () => {
    expect(SECTION_2_6_8).toContain(`札「${R.used.tag}」（11px・太さ 900`);
    expect(SECTION_2_6_8).toContain(`の順に「${R.used.item("{ラベル}")}」と太字の表示名。`);
    expect(R.used.item("今後期待する役割")).toBe("今後期待する役割\uFF1A");
  });

  it("最優先の一手・前回からの変化・そのほかの接し方・次の面談（§2.6.7 の表の 7〜10）の見出し・説明・札・小見出し", () => {
    expect(SECTION_2_6_7).toContain(`白。「${R.today.title}」（11.5px・太さ 900・#6C5CC4）`);
    expect(SECTION_2_6_7).toContain(
      `\`top.scene\` が空でなければ「${R.today.scene}」の行、\`top.why\` が空でなければ「${R.today.why}」の行`,
    );
    expect(SECTION_2_6_7).toContain(
      `| 8 | 前回からの変化 | 見出し「${R.readings.title}」、説明「${R.readings.note}」。`,
    );
    expect(SECTION_2_6_7).toContain(`\`sign\` が空でなければ「${R.readings.sign}」の札`);
    expect(SECTION_2_6_7).toContain(`\`ev\` が空でなければ「${R.readings.ev}」+ \`ev\``);
    expect(SECTION_2_6_7).toContain(
      `| 9 | そのほかの接し方 | \`levers\` が 1 つ以上のとき。見出し「${R.levers.title}」、説明「${R.levers.note}」。`,
    );
    expect(SECTION_2_6_7).toContain(`文字は \`mode\`、空なら「${R.levers.defaultMode}」）`);
    expect(SECTION_2_6_7).toContain(
      `見出し「${R.interview.title}」、説明「${R.interview.note}」。その \`readings\` ごとに`,
    );
    expect(SECTION_2_6_7).toContain(`と札「${R.interview.check("{tag}")}」（11px`);
    expect(SECTION_2_6_7).toContain(`小見出し「${R.interview.ask}」（11px`);
    expect(SECTION_2_6_7).toContain(`小見出し「${R.interview.follow}」と表`);
    expect(SECTION_2_6_7).toContain(`「${R.interview.arrow}」（#6C5CC4・太さ 900・中央）`);
    expect(SECTION_2_6_7).toContain(`「${R.interview.ng}」（地 #FBECE8、文字 #7A2E22）`);
    expect(SECTION_2_6_7).toContain(`「${R.interview.goal}」（地 #E6F5EF、文字 #23423A）`);
    expect(SECTION_2_6_7).toContain(`札「${R.interview.why}」（10.5px・太さ 900・白`);
  });

  it("スコア比較（§2.6.7 の 11）の見出し・説明・凡例・切り替えのボタン・まとまりの表（名前・目盛りの説明・数え方の札）・空のときの文・読み上げの文字", () => {
    const C = R.compare;
    expect(SECTION_2_6_7).toContain(
      `- 見出し「${C.title}」。説明は、変化なしも出しているとき「${C.noteAll}」、それ以外「${C.noteChanged}」。`,
    );
    expect(SECTION_2_6_7).toContain(
      `白の丸（11px、枠 2px #6B7785）「${C.legendPrev}」、黒っぽい丸（11px、#4B5A66）「${C.legendNow}」。`,
    );
    expect(SECTION_2_6_7).toContain(
      `変化なしを隠しているとき「${callWith(C.showFlat, "{n}")}」（n は 4 つのまとまりの変化なしの数の和）、出しているとき「${C.hideFlat}」。`,
    );
    const rows = [
      ...SECTION_2_6_7.matchAll(/^\| ([^|]+) \| ([^|]+) \| (\d+) \| (\d+) \| (「[^|]+」) \|$/gm),
    ].map((m) => [m[1], m[2], m[5]]);
    expect(rows).toEqual(
      (["traits", "risks", "compatibility", "socialStyles"] as const).map((key) => {
        const g = C.groups[key];
        return [g.name, g.scale, `「${callWith(g.up, "{n}")}」「${callWith(g.down, "{n}")}」`];
      }),
    );
    expect(C.groups.risks.up(2)).toBe("悪化 2");
    expect(C.groups.risks.down(1)).toBe("改善 1");
    expect(SECTION_2_6_7).toContain(`いつも「${callWith(C.flat, "{n}")}」（札は 11px`);
    expect(SECTION_2_6_7).toContain(`見出しの行（数え方の札なし）と「${C.allNa}」だけを出す`);
    expect(SECTION_2_6_7).toContain(`変化ありが無いときは「${C.none}」（12px`);
    expect(SECTION_2_6_7).toContain(
      `読み上げ用に「${C.srPrev}」「${C.srNow}」を見えない文字で前に置く`,
    );
    // 行の数値「{前回} → {今回}」は、良い変化・注意したい変化の行と同じ区切り
    expect(`{前回}${C.arrow}{今回}`).toBe(R.panels.fromTo("{前回}", "{今回}"));
    expect(SECTION_2_6_7).toContain(`「{前回}${C.arrow}{今回}」（13px・太さ 700・#3C4753。`);
  });

  it("次回の受験で確かめること（§2.6.7 の 12）の見出しの 2 つと下の文の 4 つ", () => {
    const N = R.next;
    expect(SECTION_2_6_7).toContain(
      `なら「${N.plain}」、それ以外は「${N.withYm("{今回の 1 年後の年月}")}」。`,
    );
    expect(SECTION_2_6_7).toContain(
      `次の受験を見てよいなら「${callWith(N.nextVisible, "{次の受験の日付}", "{件数}")}」。` +
        `次の受験があるが見てはいけないなら「${callWith(N.nextHidden, "{件数}")}」。` +
        `次の受験が無く 1 年が過ぎたなら「${callWith(N.passed, "{今回の 1 年後の年月}", "{件数}")}」。` +
        `それ以外「${callWith(N.notYet, "{件数}")}」。`,
    );
    expect(N.nextVisible("2027年10月25日", 3)).toBe(
      "この後の受験（2027年10月25日）の結果で、この3つを確かめてください。",
    );
  });

  it("末尾（§2.6.7 の表の 13）の信頼係数の文と、8 項目の写しの有無で変わる文と、続ける文", () => {
    const F = R.foot;
    expect(SECTION_2_6_7).toContain(
      `| 13 | 末尾 \`.foot\` | 「${F.trust("{pct(前回)}", "{pct(今回)}")}」に続けて、8 項目の写しがあれば「${F.withContext}」、無ければ「${F.scoreOnly}」、続けて「${F.tail}」。`,
    );
    expect(F.trust("82%", "76%")).toBe("信頼係数：前回 82% \uFF0F 今回 76%。");
  });

  /** レポートの文言（文字はそのまま、関数は仕様書の印で呼んだ文、[前, 太字, 後] は 3 つの文） */
  function reportTexts(): string[] {
    const out: string[] = [];
    const marks: Readonly<Record<string, readonly string[]>> = {
      warnTrust: ["{lowTrust}"],
      warnBlank: ["{blankNote}"],
      movedOf16: ["{n}"],
      arrow: ["{前回の段階の名前}"],
      // 上げのときの説明の前置き（§2.6.7 では、括弧の中に前回の言い方の 3 通りを書いている）
      scoreOnly: [
        "{lvS の名前}",
        `{前回と同じ名前なら「${R.risk.same}」、ほぼ同じなら「${R.risk.near}」、それ以外は「${R.risk.prevWas("{lvP の名前}")}」}`,
      ],
      prevWas: ["{lvP の名前}"],
      moveLabel: ["{項目名}"],
      average: ["{avgP}", "{avgS}"],
      count: ["{件数}"],
      fromTo: ["{前回}", "{今回}"],
      item: ["{ラベル}"],
      check: ["{tag}"],
      showFlat: ["{n}"],
      up: ["{n}"],
      down: ["{n}"],
      flat: ["{n}"],
      withYm: ["{今回の 1 年後の年月}"],
      nextVisible: ["{次の受験の日付}", "{件数}"],
      nextHidden: ["{件数}"],
      passed: ["{今回の 1 年後の年月}", "{件数}"],
      notYet: ["{件数}"],
      trust: ["{pct(前回)}", "{pct(今回)}"],
    };
    const walk = (value: unknown, key: string) => {
      if (typeof value === "string") out.push(value);
      else if (typeof value === "function") {
        const args = marks[key];
        if (args === undefined) throw new Error(`印の無い関数: ${key}`);
        walk(callWith(value, ...args), key);
      } else if (Array.isArray(value)) value.forEach((v) => walk(v, key));
      else if (typeof value === "object" && value !== null) {
        for (const [k, v] of Object.entries(value)) walk(v, k);
      }
    };
    walk(R, "report");
    return out;
  }

  it("レポートの文言は、関数を仕様書の印で呼んだ文も含めて、どれも 11-6 の §2.6.7・§2.6.8 にそのままの文字で書かれている", () => {
    const texts = reportTexts();
    expect(texts.length).toBeGreaterThan(70);
    expect(texts.filter((text) => !`${SECTION_2_6_7}${SECTION_2_6_8}`.includes(text))).toEqual([]);
  });

  it("§2.6.7 の「」で囲んだ文（入れ子の内側）は、どれもレポートの文言にある（定数に置かない値の印と計算の値は、理由を付けて挙げたものだけ）", () => {
    const texts = reportTexts();
    /** 文言の定数に置かないもの（理由） */
    const notTexts: Readonly<Record<string, string>> = {
      "{氏名}": "名字に置き換える印（ai-area.ts の replaceNamePlaceholder）",
      "／": "ev のそろえ方（longitudinal-calc.ts の normalizeEv）",
      "/": "同上",
      "！": "警告の丸の記号だけの印（11-7 の LongitudinalWarn）",
      続ける: "levers の mode の値（出力の列挙。札の色を決める）",
      "項目名 数→数": "理由の太字の規則（longitudinal-calc.ts の splitEvidence）",
      "{1 つ目} {2 つ目}→{3 つ目}": "同上",
      大きい: "変化の大きさの値（longitudinal-calc.ts の changeSize）",
      中くらい: "同上",
      小さい: "同上",
      "{lvN の名前}": "段階の名前（longitudinal-calc.ts の RISK_LEVEL_LABELS）",
      "{lvS の名前}": "同上",
      "{lvP の名前}": "同上",
      "{前回の言い方}": "前回の言い方（risk.same・near・arrow を選ぶ）",
      "0": "目盛りの数（buildScoreComparison の max から）",
      "{最大 ÷ 2}": "同上",
      "{最大}": "同上",
    };
    const quoted = [...new Set([...SECTION_2_6_7.matchAll(/「([^「」]+)」/g)].map((m) => m[1]!))];
    expect(quoted.length).toBeGreaterThan(80);
    const missing = quoted.filter(
      (q) =>
        !Object.hasOwn(notTexts, q) &&
        !texts.includes(q) &&
        !texts.some((text) => text.includes(`「${q}」`)),
    );
    expect(missing).toEqual([]);
    // 挙げたものは、どれも §2.6.7 の「」の中にある（古い理由を残さない）
    expect(Object.keys(notTexts).filter((q) => !quoted.includes(q))).toEqual([]);
  });

  it("参照元の文字のまま: 「〜」は U+301C、「＝」は U+FF1D、「／」は U+FF0F、「：」は U+FF1A、「→」は U+2192", () => {
    expect(L.generating.here.startsWith("1\u301C2分")).toBe(true);
    expect(R.compare.groups.traits.scale).toBe("0\u301C30\uFF08中央の線\uFF1D平均15\uFF09");
    expect(R.compare.groups.risks.scale).toBe(
      "0\u301C100\uFF08高いほど危険・中央の線\uFF1D50\uFF09",
    );
    expect(R.readings.ev).toBe("根拠\uFF1A");
    expect(R.interview.arrow).toBe("\u2192");
    expect(R.compare.arrow).toBe(" \u2192 ");
    const all = reportTexts().join("");
    expect(all).not.toMatch(/[\uFF5E~]/); // 全角チルダ・半角の「~」ではない
    expect(all).not.toContain("="); // 半角の等号ではない
  });

  it("K-19: 作成中・失敗の文・レポートの文言（関数を呼んだ文を含む）に「院長」「クリニック」「医院」が無い", () => {
    const all = [...stringLeaves(L.generating), ...stringLeaves(L.errors), ...reportTexts()];
    for (const word of ["院長", "クリニック", "医院"]) {
      expect(
        all.filter((text) => text.includes(word)),
        word,
      ).toEqual([]);
    }
  });

  it("§2.15 の表の report の行の例（movedOf16(n) →「16項目中 {n}項目が変化」）", () => {
    expect(SECTION_2_15).toContain(`例 \`movedOf16(n)\` →「${callWith(R.size.movedOf16, "{n}")}」`);
  });
});

describe("X-12 AI_FAILURE_TEXTS（06 §3.5.9 の T-30 群。11-6 §2.15 で admin-texts.ts から移した）", () => {
  it("07 §4.6 の AiFailureReason 全値と internal_error を持つ", () => {
    expect(Object.keys(AI_FAILURE_TEXTS).sort()).toEqual(
      [...AI_FAILURE_REASONS, "internal_error"].sort(),
    );
  });

  it("06 §3.5.9 の表の文言", () => {
    expect(aiFailureText("provider_error")).toBe(
      "AI サービスとの通信に失敗しました。時間をおいて再試行してください",
    );
    expect(aiFailureText("rate_limited")).toBe(
      "AI サービスが混み合っています。時間をおいて再試行してください",
    );
    for (const code of ["invalid_request", "auth_error", "config_error"]) {
      expect(aiFailureText(code)).toBe(
        "AI 連携の設定に問題があります。運用担当者にお問い合わせください",
      );
    }
    expect(aiFailureText("timeout")).toBe(
      "生成に時間がかかりすぎたため中断しました。再試行してください",
    );
    for (const code of ["invalid_json", "truncated"]) {
      expect(aiFailureText(code)).toBe("AI の応答を解釈できませんでした。再試行してください");
    }
    expect(aiFailureText("refusal")).toBe("AI が解説の生成を行いませんでした。再試行してください");
  });

  it("internal_error・未知の値・null は既定文言（理由コードをそのまま見せない）", () => {
    const fallback = "生成処理でエラーが発生しました。再試行してください";
    expect(aiFailureText("internal_error")).toBe(fallback);
    expect(aiFailureText("unknown_code")).toBe(fallback);
    expect(aiFailureText("toString")).toBe(fallback);
    expect(aiFailureText(null)).toBe(fallback);
  });
});
