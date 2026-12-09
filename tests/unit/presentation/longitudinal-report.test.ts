// M7-ai-41 の描画の分（11-6 §5.1。§2.6.7・§2.6.8・§2.11）: 経年比較のレポート（LongitudinalReport）を renderToStaticMarkup で静的な
// HTML に描き、要素と出し分けを確かめる（DOM のライブラリは足さない。longitudinal-components.test.ts と同じ作り）。要素の名前と入れ子は
// 11-6 別表C の C.6 の要素名に依る規則（.rz .nv・.read .sg b・.today .t-s b・.used-i b・.chip .c-mean b.up・.nl-nm i・.grp-t small・
// .axis .ax i など）に合わせたもの。前回と今回は §2.6.3 の入力文の例の受験（longitudinal-example.ts）、出力は架空の見本
// （tests/unit/ai/helpers.ts の validLongitudinalOutput）。文言の値は ai-texts.test.ts（M7-ai-23）、計算の規則（拾い方・離職リスクの
// カード・スコア比較の組み立て・次回の文の種類）は longitudinal-calc.test.ts（M7-ai-20・21）が確かめ、ここは部品がそれを正しい要素と
// 順と条件で描くかを見る。押したときの動き（切り替えのボタンが画面の状態 aiKeinenFlat に書くこと）と、作成から表示までの流れは E2E
// （M7-ai-41）。パネルの中の並び（受験回の切り替え・この後の帯の下にレポート）は longitudinal-components.test.ts（M7-keinen-12）。
// 見本の氏名と ID は架空の値
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LongitudinalReport } from "@/components/admin/result/ai/LongitudinalReport";
import type { LongitudinalAiOutput } from "@/lib/ai/types";
import type { TrainingContext } from "@/lib/masters/training-context";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import { LONGITUDINAL_ITEMS } from "@/lib/presentation/longitudinal-calc";
import type { LongitudinalAiDto, LongitudinalExamDto } from "@/lib/services/dto/ai";

import { validLongitudinalOutput } from "../ai/helpers";
import { longitudinalExample } from "./longitudinal-example";

const SOURCE = readFileSync(
  fileURLToPath(
    new URL("../../../components/admin/result/ai/LongitudinalReport.tsx", import.meta.url),
  ),
  "utf8",
);

// ---- HTML を読む補助（longitudinal-components.test.ts と同じ形）

/** marker を含む開きタグから、その要素の終わりまで */
function elementOf(html: string, marker: string, from = 0): string {
  const at = html.indexOf(marker, from);
  if (at < 0) throw new Error(`見つからない: ${marker}`);
  const start = html.lastIndexOf("<", at);
  const name = /^<([a-z0-9]+)/i.exec(html.slice(start))?.[1];
  if (!name) throw new Error(`タグが読めない: ${marker}`);
  const re = new RegExp(`<(/?)${name}\\b[^>]*?(/?)>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[1] === "/") depth -= 1;
    else if (m[2] !== "/") depth += 1;
    if (depth === 0) return html.slice(start, re.lastIndex);
  }
  throw new Error(`閉じタグが無い: ${marker}`);
}

/** marker を含む要素をすべて（上から） */
const elementsOf = (html: string, marker: string): string[] => {
  const out: string[] = [];
  for (let at = html.indexOf(marker); at >= 0; at = html.indexOf(marker, at + marker.length)) {
    out.push(elementOf(html, marker, at));
  }
  return out;
};
/** 開きタグをすべて（要素名で） */
const tagsOf = (html: string, name: string): string[] =>
  html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
/** 属性の値（大文字と小文字を区別しない） */
const attr = (tag: string, name: string): string | undefined =>
  new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag)?.[1];
/** 最初の開きタグ */
const openTag = (element: string): string => element.slice(0, element.indexOf(">") + 1);
/** 文字だけ（タグを除き、React がエスケープした文字を戻す） */
const textOf = (fragment: string): string =>
  fragment
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
/** 子の要素を上から（直下だけ） */
function childElements(element: string): string[] {
  const inner = element.slice(element.indexOf(">") + 1, element.lastIndexOf("<"));
  const out: string[] = [];
  let pos = 0;
  while (pos < inner.length) {
    const lt = inner.indexOf("<", pos);
    if (lt < 0) break;
    const child = elementOf(inner, inner.slice(lt, inner.indexOf(">", lt) + 1), lt);
    out.push(child);
    pos = lt + child.length;
  }
  return out;
}
/** 要素の名前 */
const tagName = (element: string): string => /^<([a-z0-9]+)/i.exec(element)?.[1] ?? "";
/** 子の要素の class を上から（直下だけ。class の無い要素は <要素の名前>） */
const childClasses = (element: string): string[] =>
  childElements(element).map((child) => attr(openTag(child), "class") ?? `<${tagName(child)}>`);

// ---- 見本（架空の値）

/** Asia/Tokyo（UTC+9）の年月日と時刻の ISO 8601 */
function tokyo(y: number, m: number, d: number, h = 12, min = 0): string {
  return new Date(Date.UTC(y, m - 1, d, h - 9, min)).toISOString();
}

const EXAMPLE = longitudinalExample();
type Scores = LongitudinalExamDto["scores"];
type Latest = NonNullable<LongitudinalAiDto["latest"]>;

/** 受験のスコアの一部を変えた形 */
function withScores(
  exam: LongitudinalExamDto,
  patch: { readonly [G in keyof Scores]?: Partial<Scores[G]> },
): LongitudinalExamDto {
  return {
    ...exam,
    scores: {
      traits: { ...exam.scores.traits, ...patch.traits },
      risks: { ...exam.scores.risks, ...patch.risks },
      compatibility: { ...exam.scores.compatibility, ...patch.compatibility },
      socialStyles: { ...exam.scores.socialStyles, ...patch.socialStyles },
    },
  };
}

/** まとまりの値をすべて同じにした形（0 なら算出されていないまとまり。11-6 §2.6.2 の 2） */
const allAs = <T extends object>(values: T, value: number): T =>
  Object.fromEntries(Object.keys(values).map((key) => [key, value])) as T;

/** 生成のときの 8 項目の写し（サインは最近の様子・気になっていることの 2 つ。11-6 §2.6.2 の 9） */
const CONTEXT: TrainingContext = {
  tenure: "year_2",
  evaluation: "meets",
  expectedRole: "leader",
  recentState: "low_energy",
  relationship: "good",
  wish: "skill_up",
  changeSinceJoining: "growing",
  concern: "few_reports",
};

function latestOf(output: LongitudinalAiOutput, trainingContext: TrainingContext | null): Latest {
  return {
    aiAnalysisId: "analysis-longitudinal-1",
    provider: "stub",
    model: "claude-opus-5",
    promptVersion: "longitudinal-v1",
    generatedAt: tokyo(2026, 10, 21),
    reliability: EXAMPLE.currentDto.reliability,
    output,
    previousResultId: EXAMPLE.previousDto.resultId,
    trainingContext,
    usedTrainingAction: false,
  };
}

interface ReportOptions {
  readonly previous?: LongitudinalExamDto;
  readonly current?: LongitudinalExamDto;
  readonly output?: LongitudinalAiOutput;
  readonly context?: TrainingContext | null;
  readonly next?: LongitudinalAiDto["next"];
  readonly respondentName?: string;
  readonly generatedAt?: string;
  readonly variant?: "screen" | "print";
  readonly initialFlat?: boolean;
}

/** レポートを描く（既定は §2.6.3 の例の受験・見本の出力・写しなし・次の受験なし・受験から 1 年たっていない基準時刻） */
function report(options: ReportOptions = {}): string {
  return renderToStaticMarkup(
    createElement(LongitudinalReport, {
      previous: options.previous ?? EXAMPLE.previousDto,
      current: options.current ?? EXAMPLE.currentDto,
      latest: latestOf(options.output ?? validLongitudinalOutput(), options.context ?? null),
      next: options.next ?? null,
      respondentName: options.respondentName ?? "見本 花子",
      generatedAt: options.generatedAt ?? tokyo(2026, 11, 5),
      variant: options.variant ?? "screen",
      initialFlat: options.initialFlat ?? false,
    }),
  );
}

/** 見本の出力の一部を変えた形（スキーマに無い値も入れる。表示の規則を確かめるため） */
const withOutput = (patch: (o: LongitudinalAiOutput) => object): LongitudinalAiOutput =>
  patch(validLongitudinalOutput()) as unknown as LongitudinalAiOutput;

/** 根 div.rp */
const rootOf = (html: string): string => elementOf(html, 'class="rp"');
/** 節 section.sec を上から */
const sectionsOf = (html: string): string[] => elementsOf(html, '<section class="sec">');
/** 見出しの文字が title の節 */
const sectionTitled = (html: string, title: string): string => {
  const found = sectionsOf(html).find(
    (section) => textOf(elementOf(section, 'class="sec-t"')) === title,
  );
  if (found === undefined) throw new Error(`節が無い: ${title}`);
  return found;
};
/** カード 3 つ（変化の大きさ・離職リスク・これからの重点） */
const chipsOf = (html: string): string[] => childElements(elementOf(html, 'class="chips"'));

const t = AI_TEXTS.longitudinal.report;
const MINUS = "\u2212";
const IDEOGRAPHIC_SPACE = "\u3000";

describe("M7-ai-41 の描画の分 LongitudinalReport（並び・見出し帯・注意書き・警告・見出しの段。11-6 §2.6.7 の表の 1〜3）", () => {
  it("根 div.rp の子は §2.6.7 の表の順: 見出し帯 → 注意書き → カード 3 つ → 良い変化・注意したい変化 → 最優先の一手 → 前回からの変化 → そのほかの接し方 → 次の面談 → スコア比較 → 次回 → 末尾。警告と反映の帯は当てはまるときだけ（警告は注意書きの後、反映の帯は最優先の一手の前）", () => {
    const html = report();
    expect(childClasses(rootOf(html))).toEqual([
      "rp-head",
      "disc",
      "chips",
      "np",
      "today",
      "sec",
      "sec",
      "sec",
      "sec",
      "next",
      "foot",
    ]);
    expect(sectionsOf(html).map((s) => textOf(elementOf(s, 'class="sec-t"')))).toEqual([
      "前回からの変化",
      "そのほかの接し方",
      "次の面談（1対1）の進め方",
      "前回と今回のスコア比較",
    ]);
    // 信頼係数の低い回・算出されていないまとまり・8 項目の写しがあるとき
    const all = report({
      previous: { ...EXAMPLE.previousDto, reliability: 35.55 },
      current: withScores(EXAMPLE.currentDto, {
        risks: allAs(EXAMPLE.currentDto.scores.risks, 0),
      }),
      context: CONTEXT,
    });
    expect(childClasses(rootOf(all))).toEqual([
      "rp-head",
      "disc",
      "warn",
      "warn",
      "chips",
      "np",
      "used",
      "today",
      "sec",
      "sec",
      "sec",
      "sec",
      "next",
      "foot",
    ]);
  });

  it("見出し帯 div.rp-head: 札 span.rp-span に期間の帯（spanText）、h2（tabIndex -1。作成中の表示が終わったときにパネルが焦点を移す先）に headline、p に summary", () => {
    const head = elementOf(report(), 'class="rp-head"');
    expect(childClasses(head)).toEqual(["rp-span", "<h2>", "<p>"]);
    expect(textOf(elementOf(head, 'class="rp-span"'))).toBe("2025年10月 → 2026年10月（約1年）");
    const h2 = childElements(head)[1]!;
    expect(openTag(h2)).toBe('<h2 tabindex="-1">');
    expect(textOf(h2)).toBe(
      "見本さんは、お客様と話しながら自分で決める力が伸びた一方、気持ちの負担を抱えやすくなっています。",
    );
    expect(textOf(childElements(head)[2]!)).toBe(validLongitudinalOutput().summary);
  });

  it("注意書き p.disc（K-19 の文）", () => {
    const disc = elementOf(report(), 'class="disc"');
    expect(tagName(disc)).toBe("p");
    expect(textOf(disc)).toBe(
      "責任者・幹部向けの参考情報です。本人への共有や、人事評価の根拠にはお使いにならないでください。",
    );
  });

  it("警告 .warn（11-7 の LongitudinalWarn）: 信頼係数の低い回（lowTrustText）→ 算出されていないまとまり（blankNoteText）の順。左の丸「！」は読み上げない。太字は strong。例の受験（82.4%・76.2%、すべて算出）では出さない", () => {
    expect(report()).not.toContain('class="warn"');
    const html = report({
      previous: { ...EXAMPLE.previousDto, reliability: 35.55 },
      current: withScores(EXAMPLE.currentDto, {
        risks: allAs(EXAMPLE.currentDto.scores.risks, 0),
      }),
    });
    const warns = elementsOf(html, '<div class="warn">');
    expect(warns).toHaveLength(2);
    expect(warns.map(textOf)).toEqual([
      "！信頼係数が40%未満の回があります（前回 35.5%）。落ち着いて答えられなかった可能性があり、その回のスコアは参考値です。",
      "！算出されていない項目があります（今回：リスク）。その項目は比較から外しています。",
    ]);
    for (const warn of warns) {
      expect(openTag(elementOf(warn, 'class="warn-i"'))).toBe(
        '<span class="warn-i" aria-hidden="true">',
      );
    }
    expect(tagsOf(warns[0]!, "strong")).toHaveLength(1);
    expect(textOf(elementOf(warns[0]!, "<strong>"))).toBe("その回のスコアは参考値");
    expect(textOf(elementOf(warns[1]!, "<strong>"))).toBe("その項目は比較から外しています");
  });

  it("見出しの段は h2 → h3 → h4（h2 は見出し帯だけ。h3 は良い変化・注意したい変化・節・次回、h4 は前回からの変化の title）", () => {
    const html = report();
    const output = validLongitudinalOutput();
    expect(tagsOf(html, "h2")).toHaveLength(1);
    expect(elementsOf(html, "<h3").map(textOf)).toEqual([
      "良い変化",
      "注意したい変化",
      "前回からの変化",
      "そのほかの接し方",
      "次の面談（1対1）の進め方",
      "前回と今回のスコア比較",
      "次回の受験（2027年10月ごろ）で確かめること",
    ]);
    expect(elementsOf(html, "<h4").map(textOf)).toEqual(output.readings.map((r) => r.title));
    expect(tagsOf(html, "h5")).toHaveLength(0);
  });
});

describe("M7-ai-41 の描画の分 LongitudinalReport（「{氏名}」の置き換え・出力の読み方・安全な表示。§2.6.7・§2.11）", () => {
  it("表示の前に、出力のすべての文字（入れ子の配列を含む）の「{氏名}」を名字（氏名の最初の部分）にする。保存した出力（props の latest.output）は変えない", () => {
    const output = withOutput((o) => ({
      ...o,
      readings: o.readings.map((r, i) =>
        i === 0
          ? {
              ...r,
              title: "{氏名}さんの伸び",
              follow: [["{氏名}さんが話す", "「{氏名}さん、ありがとう」"]],
              fwhy: ["{氏名}さんの意思決定 35→47 から"],
            }
          : r,
      ),
      checks: ["{氏名}さんの協力性", ...o.checks.slice(1)],
    }));
    const before = JSON.stringify(output);
    const html = renderToStaticMarkup(
      createElement(LongitudinalReport, {
        previous: EXAMPLE.previousDto,
        current: EXAMPLE.currentDto,
        latest: latestOf(output, null),
        next: null,
        respondentName: "\u3000見本\u3000花子 ",
        generatedAt: tokyo(2026, 11, 5),
        variant: "screen",
        initialFlat: false,
      }),
    );
    expect(html).not.toContain("{氏名}");
    expect(textOf(elementOf(html, 'class="say"'))).toBe(
      "「次のデザイン提案は見本さんに任せたい。終わったら少し話そう」",
    );
    expect(elementsOf(html, "<h4").map(textOf)[0]).toBe("見本さんの伸び");
    expect(textOf(elementOf(html, 'class="fw-if"'))).toBe("見本さんが話す");
    expect(textOf(elementOf(html, 'class="fw-say"'))).toBe("「見本さん、ありがとう」");
    expect(textOf(elementsOf(html, "<li")[0]!)).toBe("見本さんの協力性");
    expect(JSON.stringify(output)).toBe(before);
  });

  it("氏名が空（空白だけ）なら置き換えない（「{氏名}」のまま出す）", () => {
    for (const name of ["", " \u3000 "]) {
      const html = report({ respondentName: name });
      expect(textOf(elementOf(html, "<h2"))).toBe(validLongitudinalOutput().headline);
      expect(html).toContain("{氏名}");
    }
  });

  it("readings は title が空でない（前後の空白を除いても文字がある）ものだけを並び順のまま使う（前回からの変化・次の面談・良い変化と注意したい変化のどれにも出さない）", () => {
    const html = report({
      output: withOutput((o) => ({
        ...o,
        readings: o.readings.map((r, i) => (i === 0 ? { ...r, title: " \u3000" } : r)),
      })),
    });
    const changes = sectionTitled(html, "前回からの変化");
    expect(childClasses(changes)).toEqual(["sec-t", "sec-d", "read b", "read c"]);
    const interview = sectionTitled(html, "次の面談（1対1）の進め方");
    expect(elementsOf(interview, 'class="qt ').map(textOf)).toEqual([
      "注意したい変化を確かめる",
      "変わらない強みを確かめる",
    ]);
    // 種類 a の reading が無いので、良い変化は当てはまらない
    const good = elementOf(html, 'class="np-c np-g"');
    expect(textOf(elementOf(good, 'class="np-n"'))).toBe("0項目");
    expect(childClasses(good)).toEqual(["np-h", "np-d", "nl-0"]);
  });

  it("intent は描かない（ai-M2）", () => {
    const html = textOf(report());
    for (const reading of validLongitudinalOutput().readings) {
      expect(html).not.toContain(reading.intent);
    }
  });

  it("K-31 ⑤: 出力の文のタグや & は文字として逃がして描く（太字にする理由の文・引用・答えの表・次回の一覧も）。部品は dangerouslySetInnerHTML・innerHTML を使わない", () => {
    const evil = "<img src=x onerror=alert(1)> & <b>x</b>";
    const html = report({
      output: withOutput((o) => ({
        ...o,
        headline: evil,
        top: { ...o.top, say: `<script>alert(1)</script>` },
        readings: o.readings.map((r, i) =>
          i === 0
            ? {
                ...r,
                text: evil,
                qwhy: `協力性 12→15 と ${evil}`,
                follow: [[evil, `<i>${evil}</i>`]],
              }
            : r,
        ),
        levers: [{ ...o.levers[0]!, after: evil }],
        checks: [evil],
      })),
    });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>x</b>");
    expect(html).not.toContain("<i><img");
    expect(html).toContain("&lt;i&gt;&lt;img");
    expect(textOf(elementOf(html, "<h2"))).toBe(evil);
    expect(textOf(elementOf(html, 'class="say"'))).toBe("「<script>alert(1)</script>」");
    const rz = elementOf(elementOf(html, 'class="q"'), 'class="rz"');
    expect(textOf(elementOf(rz, 'class="nv"'))).toBe("協力性 12→15");
    expect(textOf(rz)).toBe(`理由協力性 12→15 と ${evil}`);
    expect(textOf(elementOf(html, 'class="fw-if"'))).toBe(evil);
    expect(textOf(elementOf(html, 'class="fw-say"'))).toBe(`<i>${evil}</i>`);
    expect(textOf(elementOf(html, 'class="now"'))).toBe(evil);
    expect(textOf(elementOf(html, "<li"))).toBe(evil);
    expect(SOURCE).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
  });
});

describe("M7-ai-41 の描画の分 LongitudinalReport（カード 3 つ。§2.6.7 の 4）", () => {
  it("例の受験: 変化の大きさ（白 .chip.n）は値「中くらい」と小さい文字 span.c-from「16項目中 3項目が変化」、横棒 div.c-bar > span の幅 3 ÷ 16、説明 div.c-mean「接し方の一部を見直す時期です」", () => {
    const [size] = chipsOf(report());
    expect(attr(openTag(size!), "class")).toBe("chip n");
    expect(childClasses(size!)).toEqual(["c-k", "c-v", "c-bar", "c-mean"]);
    expect(textOf(elementOf(size!, 'class="c-k"'))).toBe("変化の大きさ");
    expect(elementOf(size!, 'class="c-v"')).toBe(
      '<div class="c-v">中くらい<span class="c-from">16項目中 3項目が変化</span></div>',
    );
    expect(elementOf(size!, 'class="c-bar"')).toBe(
      '<div class="c-bar"><span style="width:18.75%"></span></div>',
    );
    expect(textOf(elementOf(size!, 'class="c-mean"'))).toBe("接し方の一部を見直す時期です");
  });

  it("変化の大きさの説明の選び方: 回答のぶれの可能性（信頼係数の低い回）→ 6 項目以上 → 3 項目以上 → それ以外。性格特性が算出されていない回があれば値「比較できません」と説明だけ（横棒なし）", () => {
    const sizeOf = (options: ReportOptions) => chipsOf(report(options))[0]!;
    const meanOf = (options: ReportOptions) => textOf(elementOf(sizeOf(options), 'class="c-mean"'));
    // 3 項目の変化でも、信頼係数の低い回があれば、ぶれの文
    expect(meanOf({ previous: { ...EXAMPLE.previousDto, reliability: 39 } })).toBe(
      "回答のぶれの可能性があるため、参考として見てください",
    );
    // 6 項目が変化（例の 3 項目に、協力性・適応力・謙虚さの差 3 以上を足す）
    const six = withScores(EXAMPLE.currentDto, {
      traits: { cooperativeness: 21, adaptability: 11, humility: 19 },
    });
    expect(textOf(elementOf(sizeOf({ current: six }), 'class="c-v"'))).toBe(
      "大きい16項目中 6項目が変化",
    );
    expect(meanOf({ current: six })).toBe("接し方を見直す時期です");
    // 変化なし（今回の性格特性を前回と同じにする）
    const same = withScores(EXAMPLE.currentDto, { traits: EXAMPLE.previousDto.scores.traits });
    expect(elementOf(sizeOf({ current: same }), 'class="c-bar"')).toBe(
      '<div class="c-bar"><span style="width:0%"></span></div>',
    );
    expect(meanOf({ current: same })).toBe("今の接し方を続けられます");
    // 性格特性が算出されていない
    const blank = withScores(EXAMPLE.currentDto, {
      traits: allAs(EXAMPLE.currentDto.scores.traits, 0),
    });
    const na = sizeOf({ current: blank });
    expect(childClasses(na)).toEqual(["c-k", "c-v", "c-mean"]);
    expect(attr(openTag(na), "class")).toBe("chip n");
    expect(textOf(elementOf(na, 'class="c-v"'))).toBe("比較できません");
    expect(textOf(elementOf(na, 'class="c-mean"'))).toBe("性格特性が算出されていない回があります");
  });

  it("例の受験の離職リスク（前回 低い・今回 中・平均の差 10 未満）: 悪い色 .chip.bad、値「中」と小さく「前回とほぼ同じ」、目盛り 5 マスの 0〜2 を悪い色 #C8503C で塗る（残りは CSS の白）、4 項目の差 10 以上（メンタル不服 +12.5）を span.nw に「{項目名} 」と b.up、最下段 div.c-sub に平均", () => {
    const [, risk] = chipsOf(report());
    expect(attr(openTag(risk!), "class")).toBe("chip bad");
    expect(childClasses(risk!)).toEqual(["c-k", "c-v", "c-seg", "c-mean", "c-sub"]);
    expect(textOf(elementOf(risk!, 'class="c-k"'))).toBe("離職リスク");
    expect(elementOf(risk!, 'class="c-v"')).toBe(
      '<div class="c-v">中<span class="c-from">前回とほぼ同じ</span></div>',
    );
    expect(childElements(elementOf(risk!, 'class="c-seg"'))).toEqual([
      '<span style="background:#C8503C"></span>',
      '<span style="background:#C8503C"></span>',
      '<span style="background:#C8503C"></span>',
      "<span></span>",
      "<span></span>",
    ]);
    expect(elementOf(risk!, 'class="c-mean"')).toBe(
      '<div class="c-mean"><span class="nw">メンタル不服 <b class="up">+12.5</b></span></div>',
    );
    expect(textOf(elementOf(risk!, 'class="c-sub"'))).toBe(
      "就業辞退・退職トラブル・メンタル不服・コミュ起因の支障の平均 38.8 → 45",
    );
  });

  it("離職リスクの上げ（生成のときの 8 項目の写しのサイン 2 つで、今回の中が高いに上がる）: 値「高い」と小さく「最近の様子を加味」、目盛りは 0〜3、説明の前置き「スコアだけでは「中」（前回とほぼ同じ）」と改行（br）に続けて 4 項目の差", () => {
    const [, risk] = chipsOf(report({ context: CONTEXT }));
    expect(attr(openTag(risk!), "class")).toBe("chip bad");
    expect(elementOf(risk!, 'class="c-v"')).toBe(
      '<div class="c-v">高い<span class="c-from">最近の様子を加味</span></div>',
    );
    expect(
      childElements(elementOf(risk!, 'class="c-seg"')).map((s) => attr(openTag(s), "style")),
    ).toEqual([
      "background:#C8503C",
      "background:#C8503C",
      "background:#C8503C",
      "background:#C8503C",
      undefined,
    ]);
    expect(elementOf(risk!, 'class="c-mean"')).toBe(
      '<div class="c-mean">スコアだけでは「中」（前回とほぼ同じ）<br/><span class="nw">メンタル不服 <b class="up">+12.5</b></span></div>',
    );
  });

  it("離職リスクの前回の言い方: 同じ段階なら値「{段階}」と小さく「前回と変わらず」（白のカードは目盛りを紫 #6C5CC4 で塗る。4 項目に差 10 以上が無ければ「関わる4項目に大きな変化なし」）。段階が違いほぼ同じでなければ、小さく「{前回の段階} →」に続けて「{今回の段階}」（下がれば良い色 .chip.good で、差は b.dn）", () => {
    // 前回のリスクを今回と同じにする（中 → 中）
    const same = withScores(EXAMPLE.previousDto, { risks: EXAMPLE.currentDto.scores.risks });
    const [, sameChip] = chipsOf(report({ previous: same }));
    expect(attr(openTag(sameChip!), "class")).toBe("chip n");
    expect(elementOf(sameChip!, 'class="c-v"')).toBe(
      '<div class="c-v">中<span class="c-from">前回と変わらず</span></div>',
    );
    expect(
      childElements(elementOf(sameChip!, 'class="c-seg"')).map((s) => attr(openTag(s), "style")),
    ).toEqual([
      "background:#6C5CC4",
      "background:#6C5CC4",
      "background:#6C5CC4",
      undefined,
      undefined,
    ]);
    expect(textOf(elementOf(sameChip!, 'class="c-mean"'))).toBe("関わる4項目に大きな変化なし");
    // 前回の 4 項目が 80（非常に高い）→ 今回 中
    const high = withScores(EXAMPLE.previousDto, {
      risks: {
        low_motivation: 80,
        resignation_trouble: 80,
        mental_distress: 80,
        communication_issue: 80,
      },
    });
    const [, downChip] = chipsOf(report({ previous: high }));
    expect(attr(openTag(downChip!), "class")).toBe("chip good");
    expect(elementOf(downChip!, 'class="c-v"')).toBe(
      '<div class="c-v"><span class="c-from">非常に高い →</span>中</div>',
    );
    // 4 項目の差は不祥事〜就業辞退のうち 4 項目の順（メンタル不服 → 退職トラブル → コミュ起因の支障 → 就業辞退）
    expect(elementOf(downChip!, 'class="c-mean"')).toBe(
      `<div class="c-mean"><span class="nw">メンタル不服 <b class="dn">${MINUS}30</b></span><span class="nw">退職トラブル <b class="dn">${MINUS}45</b></span><span class="nw">コミュ起因の支障 <b class="dn">${MINUS}32.5</b></span><span class="nw">就業辞退 <b class="dn">${MINUS}32.5</b></span></div>`,
    );
    expect(textOf(elementOf(downChip!, 'class="c-sub"'))).toBe(
      "就業辞退・退職トラブル・メンタル不服・コミュ起因の支障の平均 80 → 45",
    );
  });

  it("離職リスクが比較できない（今回のリスクが算出されていない）: 白のカード、値「比較できません」と説明「リスクが算出されていない回があります」だけ（目盛りと最下段は無い）", () => {
    const blank = withScores(EXAMPLE.currentDto, {
      risks: allAs(EXAMPLE.currentDto.scores.risks, 0),
    });
    const [, risk] = chipsOf(report({ current: blank }));
    expect(attr(openTag(risk!), "class")).toBe("chip n");
    expect(childClasses(risk!)).toEqual(["c-k", "c-v", "c-mean"]);
    expect(textOf(elementOf(risk!, 'class="c-v"'))).toBe("比較できません");
    expect(textOf(elementOf(risk!, 'class="c-mean"'))).toBe("リスクが算出されていない回があります");
  });

  it("これからの重点（.chip.k）: 値は focus、div.c-act に小見出し span「最優先の一手」と top.action", () => {
    const [, , focus] = chipsOf(report());
    const output = validLongitudinalOutput();
    expect(attr(openTag(focus!), "class")).toBe("chip k");
    expect(childClasses(focus!)).toEqual(["c-k", "c-v", "c-act"]);
    expect(textOf(elementOf(focus!, 'class="c-k"'))).toBe("これからの重点");
    expect(textOf(elementOf(focus!, 'class="c-v"'))).toBe(output.focus);
    expect(elementOf(focus!, 'class="c-act"')).toBe(
      `<div class="c-act"><span>最優先の一手</span>${output.top.action}</div>`,
    );
  });
});

describe("M7-ai-41 の描画の分 LongitudinalReport（良い変化・注意したい変化と反映の帯。§2.6.7 の 5・§2.6.8）", () => {
  /** カードの行（項目名・札・前回 → 今回・丸札の地と文字） */
  const rowsOf = (card: string) =>
    elementsOf(card, '<div class="nl-r">').map((row) => {
      const name = elementOf(row, 'class="nl-nm"');
      const pill = elementOf(row, "<b");
      return [
        textOf(name),
        tagsOf(name, "i").length,
        textOf(elementOf(row, 'class="nl-v"')),
        attr(openTag(pill), "style"),
        textOf(pill),
      ];
    });

  it("左のカード .np-c.np-g（良い変化。種類 a の ev から）・右のカード .np-c.np-w（注意したい変化。種類 b）: 見出し div.np-h（h3.np-t と件数 span.np-n）・説明 p.np-d・行 div.nl-r（項目名 span.nl-nm（リスクは札 i「リスク」）・「{前回} → {今回}」span.nl-v・差の書き方の丸札 b（地は diffColor の pill。リスクの上がった差は #C74E3A））", () => {
    const html = report();
    const cards = childElements(elementOf(html, 'class="np"'));
    expect(cards.map((c) => attr(openTag(c), "class"))).toEqual(["np-c np-g", "np-c np-w"]);
    const [good, watch] = cards;
    expect(childClasses(good!)).toEqual(["np-h", "np-d", "nl-r", "nl-r"]);
    expect(elementOf(good!, 'class="np-h"')).toBe(
      '<div class="np-h"><h3 class="np-t">良い変化</h3><span class="np-n">2項目</span></div>',
    );
    expect(textOf(elementOf(good!, 'class="np-d"'))).toBe("プラスに働く変化と、下がったリスク");
    expect(rowsOf(good!)).toEqual([
      ["コミュニケーション力", 0, "12 → 15.5", "background:#2E7C9E", "+3.5"],
      ["意思決定", 0, "35 → 47", "background:#2E7C9E", "+12"],
    ]);
    expect(textOf(elementOf(watch!, 'class="np-t"'))).toBe("注意したい変化");
    expect(textOf(elementOf(watch!, 'class="np-d"'))).toBe(
      "マイナス面が出やすい変化と、上がったリスク",
    );
    expect(rowsOf(watch!)).toEqual([
      ["メンタル不服リスク", 1, "37.5 → 50", "background:#C74E3A", "+12.5"],
      ["こだわり", 0, "19 → 22", "background:#2E7C9E", "+3"],
    ]);
    expect(elementOf(watch!, 'class="nl-nm"')).toBe(
      '<span class="nl-nm">メンタル不服<i>リスク</i></span>',
    );
  });

  it("当てはまる項目が無いカードは「0項目」と div.nl-0「当てはまる変化はありません」（ev が空の出力）", () => {
    const html = report({
      output: withOutput((o) => ({ ...o, readings: o.readings.map((r) => ({ ...r, ev: "" })) })),
    });
    for (const card of childElements(elementOf(html, 'class="np"'))) {
      expect(childClasses(card)).toEqual(["np-h", "np-d", "nl-0"]);
      expect(textOf(elementOf(card, 'class="np-n"'))).toBe("0項目");
      expect(textOf(elementOf(card, 'class="nl-0"'))).toBe("当てはまる変化はありません");
    }
  });

  it("反映の帯 div.used（生成のときの 8 項目の写しがあるときだけ）: 札 span.used-k と、今後期待する役割・本人の希望・気になっていること・最近の様子の順に span.used-i（「{ラベル}：」と太字 b の表示名）", () => {
    expect(report()).not.toContain('class="used');
    const used = elementOf(report({ context: CONTEXT }), 'class="used"');
    expect(childClasses(used)).toEqual(["used-k", "used-i", "used-i", "used-i", "used-i"]);
    expect(textOf(elementOf(used, 'class="used-k"'))).toBe(
      "今回の育成・定着AIの内容を反映しています",
    );
    expect(elementsOf(used, 'class="used-i"')).toEqual([
      '<span class="used-i">今後期待する役割：<b>リーダー</b></span>',
      '<span class="used-i">本人の希望：<b>スキルアップしたい</b></span>',
      '<span class="used-i">気になっていること：<b>報告が少ない</b></span>',
      '<span class="used-i">最近の様子：<b>以前より元気がない</b></span>',
    ]);
  });
});

describe("M7-ai-41 の描画の分 LongitudinalReport（最優先の一手・前回からの変化・そのほかの接し方。§2.6.7 の 7〜9）", () => {
  it("最優先の一手 div.today: div.t-k（「最優先の一手」と札 span.t-lb の label）→ div.t-t（action）→ 場面 div.t-s・理由 div.t-w（見出し b と文 span）→ 引用 div.say（quoteSay）。ref が空なら div.t-ref は無い", () => {
    const today = elementOf(report(), 'class="today"');
    const { top } = validLongitudinalOutput();
    expect(childClasses(today)).toEqual(["t-k", "t-t", "t-s", "t-w", "say"]);
    expect(elementOf(today, 'class="t-k"')).toBe(
      '<div class="t-k">最優先の一手<span class="t-lb">任せる</span></div>',
    );
    expect(textOf(elementOf(today, 'class="t-t"'))).toBe(top.action);
    expect(elementOf(today, 'class="t-s"')).toBe(
      `<div class="t-s"><b>場面</b><span>${top.scene}</span></div>`,
    );
    expect(elementOf(today, 'class="t-w"')).toBe(
      `<div class="t-w"><b>理由</b><span>${top.why}</span></div>`,
    );
  });

  it("最優先の一手の空の値（前後の空白を除いて空）: 場面・理由・引用・札が空なら出さず、ref が空でなければ div.t-ref。引用は「」で囲む（「「」で始まればそのまま）", () => {
    const today = elementOf(
      report({
        output: withOutput((o) => ({
          ...o,
          top: { ...o.top, label: " ", scene: "  ", why: "", say: " ", ref: "育成・定着の一手" },
        })),
      }),
      'class="today"',
    );
    expect(childClasses(today)).toEqual(["t-k", "t-t", "t-ref"]);
    expect(elementOf(today, 'class="t-k"')).toBe('<div class="t-k">最優先の一手</div>');
    expect(textOf(elementOf(today, 'class="t-ref"'))).toBe("育成・定着の一手");
    const quoted = elementOf(
      report({ output: withOutput((o) => ({ ...o, top: { ...o.top, say: " ありがとう " } })) }),
      'class="today"',
    );
    expect(textOf(elementOf(quoted, 'class="say"'))).toBe("「ありがとう」");
  });

  it("前回からの変化 section.sec: h3.sec-t・p.sec-d の後に readings ごとの div.read.{a|b|c}（札 span.tg・h4 title・p text）。出やすいサイン div.sg（見出し b）は sign が空でないときだけ、根拠 div.ev は ev が空でないときだけで「／」「/」と前後の空白を「／」1 字にそろえる", () => {
    const html = report({
      output: withOutput((o) => ({
        ...o,
        readings: o.readings.map((r, i) =>
          i === 2 ? { ...r, ev: "規則遵守力 22→21 /協力性 18→17 ／ 謙虚さ 16→17.5" } : r,
        ),
      })),
    });
    const section = sectionTitled(html, "前回からの変化");
    expect(textOf(elementOf(section, 'class="sec-d"'))).toBe("数字の変化が、現場で何を意味するか");
    expect(childClasses(section)).toEqual(["sec-t", "sec-d", "read a", "read b", "read c"]);
    const output = validLongitudinalOutput();
    const reads = elementsOf(section, '<div class="read ');
    expect(childClasses(reads[0]!)).toEqual(["tg", "<h4>", "<p>", "ev"]);
    expect(childClasses(reads[1]!)).toEqual(["tg", "<h4>", "<p>", "sg", "ev"]);
    expect(textOf(elementOf(reads[0]!, 'class="tg"'))).toBe(output.readings[0]!.tag);
    expect(textOf(elementOf(reads[0]!, "<p>"))).toBe(output.readings[0]!.text);
    expect(elementOf(reads[1]!, 'class="sg"')).toBe(
      `<div class="sg"><b>出やすいサイン</b>${output.readings[1]!.sign}</div>`,
    );
    expect(textOf(elementOf(reads[0]!, 'class="ev"'))).toBe(
      "根拠：コミュニケーション力 12→15.5／意思決定 35→47",
    );
    expect(textOf(elementOf(reads[2]!, 'class="ev"'))).toBe(
      "根拠：規則遵守力 22→21／協力性 18→17／謙虚さ 16→17.5",
    );
    const noEv = sectionTitled(
      report({ output: withOutput((o) => ({ ...o, readings: [{ ...o.readings[0]!, ev: " " }] })) }),
      "前回からの変化",
    );
    expect(childClasses(elementOf(noEv, '<div class="read '))).toEqual(["tg", "<h4>", "<p>"]);
  });

  it("そのほかの接し方（levers が 1 つ以上のとき）: section.sec の中の白のカード div.card.levs に div.lev（札 span.lb と、div の中に mode の札（続ける → span.md.keep、ほか → span.md.chg）・span.now の after・why（div.why）と引用（div.say）は空でなければ）", () => {
    const section = sectionTitled(report(), "そのほかの接し方");
    expect(textOf(elementOf(section, 'class="sec-d"'))).toBe("変えるところと、続けるところ");
    expect(childClasses(section)).toEqual(["sec-t", "sec-d", "card levs"]);
    const { levers } = validLongitudinalOutput();
    expect(elementsOf(section, '<div class="lev">')).toEqual([
      `<div class="lev"><span class="lb">認める</span><div><span class="md chg">変える</span><span class="now">${levers[0]!.after}</span><div class="why">${levers[0]!.why}</div><div class="say">${levers[0]!.say}</div></div></div>`,
      `<div class="lev"><span class="lb">教える</span><div><span class="md keep">続ける</span><span class="now">${levers[1]!.after}</span><div class="why">${levers[1]!.why}</div></div></div>`,
    ]);
  });

  it("levers の読み方: after と label がどちらも空のものは除き、0 になれば節が無い。mode が空なら札は「変える」（.md.chg）。引用は quoteSay", () => {
    const empty = report({
      output: withOutput((o) => ({
        ...o,
        levers: [{ label: " ", mode: "変える", after: "", why: "理由", say: "" }],
      })),
    });
    expect(sectionsOf(empty).map((s) => textOf(elementOf(s, 'class="sec-t"')))).not.toContain(
      "そのほかの接し方",
    );
    expect(empty).not.toContain('class="card levs"');
    const noMode = sectionTitled(
      report({
        output: withOutput((o) => ({
          ...o,
          levers: [{ label: "直す", mode: "", after: "手順を見直す", why: " ", say: "大丈夫" }],
        })),
      }),
      "そのほかの接し方",
    );
    expect(elementOf(noMode, '<div class="lev">')).toBe(
      '<div class="lev"><span class="lb">直す</span><div><span class="md chg">変える</span><span class="now">手順を見直す</span><div class="say">「大丈夫」</div></div></div>',
    );
  });
});

describe("M7-ai-41 の描画の分 LongitudinalReport（次の面談。§2.6.7 の 10・理由の行）", () => {
  it("ask が空でない readings ごとに div.q（番号は 1 から）: div.q-h（span.q-no と札 span.qt.{種類}「{tag}を確かめる」）→ 小見出し div.q-l「最初の質問」→ div.qq（quoteSay(ask)）→ 理由 div.rz → 小見出し「返ってきた答えと、次の一言」→ 答えの表 div.fw → div.q-b", () => {
    const section = sectionTitled(report(), "次の面談（1対1）の進め方");
    expect(textOf(elementOf(section, 'class="sec-d"'))).toBe(
      "最初の質問と、答えごとの「次の一言」。それぞれの理由を、スコアの変化で示しています",
    );
    const qs = elementsOf(section, '<div class="q">');
    expect(qs).toHaveLength(3);
    const output = validLongitudinalOutput();
    qs.forEach((q, i) => {
      const reading = output.readings[i]!;
      expect(childClasses(q)).toEqual(["q-h", "q-l", "qq", "rz", "q-l", "fw", "q-b"]);
      expect(elementOf(q, 'class="q-h"')).toBe(
        `<div class="q-h"><span class="q-no">${i + 1}</span><span class="qt ${reading.type}">${reading.tag}を確かめる</span></div>`,
      );
      expect(elementsOf(q, 'class="q-l"').map(textOf)).toEqual([
        "最初の質問",
        "返ってきた答えと、次の一言",
      ]);
      expect(textOf(elementOf(q, 'class="qq"'))).toBe(`「${reading.ask}」`);
    });
  });

  it("答えの表 div.fw の行 div.fw-r: 答えの型 span.fw-if・読み上げない「→」span.fw-ar・div（次の一言 div.fw-say と、理由 fwhy（同じ位置）の div.rz）。follow は 2 つ以上の文字を持つ組だけを使い（1 つ目と 2 つ目）、fwhy は follow の元の位置で対にする。使える組が無ければ小見出しも表も無い", () => {
    const html = report({
      output: withOutput((o) => ({
        ...o,
        readings: [
          {
            ...o.readings[0]!,
            follow: [["一つだけ"], ["話してくれる", "「ありがとう」", "3 つ目は使わない"]],
            fwhy: ["1 つ目の理由", "協力性 18→17 から"],
          },
          { ...o.readings[1]!, follow: [["一つだけ"]], fwhy: ["使わない理由"] },
        ],
      })),
    });
    const [first, second] = elementsOf(html, '<div class="q">');
    const rows = elementsOf(first!, '<div class="fw-r">');
    expect(rows).toEqual([
      '<div class="fw-r"><span class="fw-if">話してくれる</span><span class="fw-ar" aria-hidden="true">→</span><div><div class="fw-say">「ありがとう」</div><div class="rz"><span class="rz-k">理由</span><strong class="nv">協力性 18→17</strong> から</div></div></div>',
    ]);
    expect(childClasses(second!)).toEqual(["q-h", "q-l", "qq", "rz", "q-b"]);
    expect(second).not.toContain("返ってきた答えと、次の一言");
  });

  it("ask が空の readings は出さず、番号は詰める。ask がどれも空なら節が無い", () => {
    const html = report({
      output: withOutput((o) => ({
        ...o,
        readings: o.readings.map((r, i) => (i === 0 ? { ...r, ask: "  " } : r)),
      })),
    });
    expect(
      elementsOf(sectionTitled(html, "次の面談（1対1）の進め方"), 'class="q-h"').map(textOf),
    ).toEqual(["1注意したい変化を確かめる", "2変わらない強みを確かめる"]);
    const none = report({
      output: withOutput((o) => ({ ...o, readings: o.readings.map((r) => ({ ...r, ask: "" })) })),
    });
    expect(none).not.toContain("次の面談（1対1）の進め方");
    expect(none).not.toContain('class="q"');
  });

  it("避けたい聞き方・ここまで聞ければ十分 div.q-b > div.q-ng・div.q-go（見出しは b。ng・goal と理由 ngwhy・goalwhy）", () => {
    const q = elementsOf(report(), '<div class="q">')[1]!;
    const reading = validLongitudinalOutput().readings[1]!;
    expect(childClasses(elementOf(q, 'class="q-b"'))).toEqual(["q-ng", "q-go"]);
    expect(elementOf(q, 'class="q-ng"')).toBe(
      `<div class="q-ng"><b>避けたい聞き方</b>${reading.ng}<div class="rz"><span class="rz-k">理由</span><strong class="nv">こだわり 19→22</strong> の人に否定から入ると、抱え込みやすくなるため。</div></div>`,
    );
    expect(elementOf(q, 'class="q-go"')).toBe(
      `<div class="q-go"><b>ここまで聞ければ十分</b>${reading.goal}<div class="rz"><span class="rz-k">理由</span><strong class="nv">メンタル不服 37.5→50</strong> を踏まえ、まず場面が分かれば十分なため。</div></div>`,
    );
  });

  it("理由の行 div.rz（空なら出さない）: 札 span.rz-k「理由」と文。文の中の「項目名 数→数」（空白なし・全角の空白も）は「{項目名} {前回}→{今回}」にして strong.nv（2 つ以上も）", () => {
    const html = report({
      output: withOutput((o) => ({
        ...o,
        readings: [
          {
            ...o.readings[0]!,
            qwhy: `協力性12→15 と${IDEOGRAPHIC_SPACE}謙虚さ${IDEOGRAPHIC_SPACE}16→17.5 が上がったため。`,
            ngwhy: " ",
            goalwhy: "",
          },
        ],
      })),
    });
    const q = elementOf(html, '<div class="q">');
    expect(elementOf(q, 'class="rz"')).toBe(
      `<div class="rz"><span class="rz-k">理由</span><strong class="nv">協力性 12→15</strong> と${IDEOGRAPHIC_SPACE}<strong class="nv">謙虚さ 16→17.5</strong> が上がったため。</div>`,
    );
    expect(childClasses(elementOf(q, 'class="q-ng"'))).toEqual(["<b>"]);
    expect(childClasses(elementOf(q, 'class="q-go"'))).toEqual(["<b>"]);
  });
});

describe("M7-ai-41 の描画の分 LongitudinalReport（前回と今回のスコア比較。§2.6.7 の 11）", () => {
  const compareOf = (html: string) => sectionTitled(html, "前回と今回のスコア比較");
  const groupsOf = (html: string) => childElements(elementOf(html, 'id="kh-cmp"'));

  it("節の子: 見出し h3.sec-t・説明 p.sec-d・凡例 div.legend（span.dot-p「前回」・span.dot-n「今回（…）」）・切り替えのボタン button.tgl・入れ物 div#kh-cmp", () => {
    const section = compareOf(report());
    expect(childClasses(section)).toEqual(["sec-t", "sec-d", "legend", "tgl", "<div>"]);
    expect(elementOf(section, 'class="legend"')).toBe(
      '<div class="legend"><span><span class="dot-p"></span>前回</span><span><span class="dot-n"></span>今回（上昇・低下で色が変わります）</span></div>',
    );
  });

  it("初め（initialFlat が偽）: 説明「変化のあった項目だけを表示しています」、ボタンは aria-controls=kh-cmp・aria-expanded=false で「変化の小さい{4 つのまとまりの変化なしの和}項目も表示する」、入れ物に show-flat は無い。initialFlat が真なら「すべての項目を表示しています」・aria-expanded=true・「変化のあった項目だけに戻す」・show-flat", () => {
    const hidden = compareOf(report());
    expect(textOf(elementOf(hidden, 'class="sec-d"'))).toBe("変化のあった項目だけを表示しています");
    // 例の受験の変化なし: 性格特性 13・リスク 6・組織との相性 2・ソーシャルスタイル 3
    expect(elementOf(hidden, 'class="tgl"')).toBe(
      '<button type="button" class="tgl" aria-controls="kh-cmp" aria-expanded="false">変化の小さい24項目も表示する</button>',
    );
    expect(openTag(elementOf(hidden, 'id="kh-cmp"'))).toBe('<div id="kh-cmp">');
    const shown = compareOf(report({ initialFlat: true }));
    expect(textOf(elementOf(shown, 'class="sec-d"'))).toBe("すべての項目を表示しています");
    expect(elementOf(shown, 'class="tgl"')).toBe(
      '<button type="button" class="tgl" aria-controls="kh-cmp" aria-expanded="true">変化のあった項目だけに戻す</button>',
    );
    expect(openTag(elementOf(shown, 'id="kh-cmp"'))).toBe('<div id="kh-cmp" class="show-flat">');
    // 変化なしの行は描いたまま（出し入れは CSS の .row.flat と .show-flat）
    expect(elementsOf(hidden, 'class="row flat"')).toHaveLength(24);
    expect(elementsOf(shown, 'class="row flat"')).toHaveLength(24);
  });

  it("まとまり div.grp は 性格特性 → リスク → 組織との相性 → ソーシャルスタイル。見出しの行 div.grp-t は、名前と全角の空白に続けた small の目盛りの説明（span）と、数え方の札 div.cnt（上昇と低下の和が 1 以上なら 2 つ。リスクは悪化・改善。いつも変化なし）", () => {
    const heads = groupsOf(report()).map((group) => {
      const head = elementOf(group, 'class="grp-t"');
      return [elementOf(head, "<span>"), elementsOf(head, "<span>").slice(1).map(textOf)];
    });
    expect(heads).toEqual([
      [
        `<span>性格特性${IDEOGRAPHIC_SPACE}<small>0〜30（中央の線＝平均15）</small></span>`,
        ["上昇 2", "低下 1", "変化なし 13"],
      ],
      [
        `<span>リスク${IDEOGRAPHIC_SPACE}<small>0〜100（高いほど危険・中央の線＝50）</small></span>`,
        ["悪化 1", "改善 0", "変化なし 6"],
      ],
      [
        `<span>組織との相性${IDEOGRAPHIC_SPACE}<small>0〜100（中央の線＝50）</small></span>`,
        ["上昇 2", "低下 1", "変化なし 2"],
      ],
      [
        `<span>ソーシャルスタイル${IDEOGRAPHIC_SPACE}<small>0〜30（中央の線＝15）</small></span>`,
        ["上昇 1", "低下 0", "変化なし 3"],
      ],
    ]);
    for (const group of groupsOf(report())) {
      expect(childClasses(elementOf(group, 'class="grp-t"'))).toEqual(["<span>", "cnt"]);
    }
  });

  it("目盛り div.axis（行の上）: 両脇の span と中央の div.ax に i「0」「{最大 ÷ 2}」「{最大}」（位置の左 0%・50%・100% は C.6 の 1.4 版の規則 .axis .ax i:nth-child(1〜3) で当て、style 属性は付けない）", () => {
    const [traits, risks] = groupsOf(report());
    expect(elementOf(traits!, 'class="axis"')).toBe(
      '<div class="axis"><span></span><div class="ax"><i>0</i><i>15</i><i>30</i></div><span></span></div>',
    );
    expect(elementsOf(elementOf(risks!, 'class="ax"'), "<i").map(textOf)).toEqual([
      "0",
      "50",
      "100",
    ]);
    expect(childClasses(traits!).slice(0, 2)).toEqual(["grp-t", "axis"]);
  });

  it("行 div.row（両方の値がある項目を §2.6.2 の表の順に。変化なしは .row.flat）: 項目名 span.nm、線 div.trk（中央の縦線 span.mid（50% は C.6 の 1.4 版の規則 .row .mid で当て、style 属性は付けない）、棒 span.bar は前回の位置から今回の位置まで、前回の丸 span.p、今回の丸 span.n。位置は値 ÷ 最大 × 100、棒と今回の丸の色は diffColor）、数値 div.dl（span.vv に読み上げ用の見えない「前回 」「今回 」、差の書き方の丸札 span.dp の地は pill）", () => {
    const groups = groupsOf(report());
    const [traits, risks, compatibility] = groups;
    const rowsOf = (group: string) => elementsOf(group, '<div class="row');
    // 例の受験はすべての項目に両方の値があるので、まとまりごとに §2.6.2 の表の項目がすべて表の順に並ぶ
    expect(
      groups.map((group) => rowsOf(group).map((r) => textOf(elementOf(r, 'class="nm"')))),
    ).toEqual(
      (["traits", "risks", "compatibility", "socialStyles"] as const).map((g) =>
        LONGITUDINAL_ITEMS[g].map((item) => item.label),
      ),
    );
    const pos = (v: number, max: number) => Math.min(100, Math.max(0, (v / max) * 100));
    const rowHtml = (
      flat: boolean,
      label: string,
      prev: number,
      now: number,
      max: number,
      color: string,
      pill: string,
      text: string,
    ) => {
      const p = pos(prev, max);
      const n = pos(now, max);
      return `<div class="${flat ? "row flat" : "row"}"><span class="nm">${label}</span><div class="trk"><span class="mid"></span><span class="bar" style="left:${Math.min(p, n)}%;width:${Math.abs(n - p)}%;background:${color}"></span><span class="p" style="left:${p}%"></span><span class="n" style="left:${n}%;background:${color}"></span></div><div class="dl"><span class="vv"><span class="sr">前回 </span>${prev} → <span class="sr">今回 </span>${now}</span><span class="dp" style="background:${pill}">${text}</span></div></div>`;
    };
    // 性格特性の上昇（変化あり）と低下・変化なし
    expect(rowsOf(traits!)[0]).toBe(
      rowHtml(false, "コミュニケーション力", 12, 15.5, 30, "#2E7C9E", "#2E7C9E", "+3.5"),
    );
    expect(rowsOf(traits!)[3]).toBe(
      rowHtml(false, "優劣性", 20, 16.5, 30, "#9A5A1C", "#9A5A1C", `${MINUS}3.5`),
    );
    expect(rowsOf(traits!)[1]).toBe(
      rowHtml(true, "協力性", 18, 17, 30, "#6B7785", "#6B7785", `${MINUS}1`),
    );
    // リスクの悪化: 棒と丸は #C8503C、丸札の地は #C74E3A（K-49）
    expect(rowsOf(risks!)[2]).toBe(
      rowHtml(false, "メンタル不服", 37.5, 50, 100, "#C8503C", "#C74E3A", "+12.5"),
    );
    // 前回の保存値 −3 のストレス耐性は 0（§2.6.2 の 1）で、位置は 0%
    expect(rowsOf(compatibility!)[4]).toBe(
      rowHtml(false, "ストレス耐性", 0, 12, 100, "#2E7C9E", "#2E7C9E", "+12"),
    );
  });

  it("位置は 0〜100% に収める（性格特性の負の値は 0%、最大を超える値は 100%）", () => {
    const html = report({
      previous: withScores(EXAMPLE.previousDto, { traits: { communication: -2 } }),
      current: withScores(EXAMPLE.currentDto, { traits: { communication: 33 } }),
    });
    const row = elementOf(html, '<div class="row');
    expect(elementOf(row, 'class="trk"')).toBe(
      '<div class="trk"><span class="mid"></span><span class="bar" style="left:0%;width:100%;background:#2E7C9E"></span><span class="p" style="left:0%"></span><span class="n" style="left:100%;background:#2E7C9E"></span></div>',
    );
    // 値の文字は formatStep（負の値は JavaScript の数の文字の「-」。差の書き方だけが U+2212）
    expect(textOf(elementOf(row, 'class="vv"'))).toBe("前回 -2 → 今回 33");
  });

  it("変化のあった項目が無いまとまり: 数え方の札は「変化なし {n}」だけで、行の後に div.none「変化のあった項目はありません」（変化なしを出している間は CSS で隠す）", () => {
    const same = withScores(EXAMPLE.currentDto, {
      socialStyles: EXAMPLE.previousDto.scores.socialStyles,
    });
    const social = groupsOf(report({ current: same }))[3]!;
    expect(elementsOf(elementOf(social, 'class="grp-t"'), "<span>").slice(1).map(textOf)).toEqual([
      "変化なし 4",
    ]);
    expect(childClasses(social)).toEqual([
      "grp-t",
      "axis",
      "row flat",
      "row flat",
      "row flat",
      "row flat",
      "none",
    ]);
    expect(textOf(elementOf(social, 'class="none"'))).toBe("変化のあった項目はありません");
    // 変化のあったまとまりには無い
    expect(groupsOf(report())[0]).not.toContain('class="none');
  });

  it("すべての項目が比較できないまとまり（今回のリスクが算出されていない）: 見出しの行（数え方の札も変化なしの札も無い）と div.none.na「算出されていない回があるため、比較できません」だけ。切り替えのボタンの数は、このまとまりの変化なしを 0 と数える（D27）", () => {
    const blank = withScores(EXAMPLE.currentDto, {
      risks: allAs(EXAMPLE.currentDto.scores.risks, 0),
    });
    const html = report({ current: blank });
    const risks = groupsOf(html)[1]!;
    expect(childClasses(risks)).toEqual(["grp-t", "none na"]);
    expect(childClasses(elementOf(risks, 'class="grp-t"'))).toEqual(["<span>"]);
    expect(textOf(elementOf(risks, 'class="none na"'))).toBe(
      "算出されていない回があるため、比較できません",
    );
    expect(textOf(elementOf(compareOf(html), 'class="tgl"'))).toBe("変化の小さい18項目も表示する");
    // 変化なしを出している間も、比較できない旨の文は描いたまま（隠さないのは C.6 の .show-flat .grp .none.na）
    expect(groupsOf(report({ current: blank, initialFlat: true }))[1]).toContain('class="none na"');
  });
});

describe("M7-ai-41 の描画の分 LongitudinalReport（次回の受験で確かめることと末尾。§2.6.7 の 12・13）", () => {
  const nextOf = (options: ReportOptions) => elementOf(report(options), 'class="next"');

  it("div.next（checks が 1 つ以上のとき）: 見出し h3.n-t、番号付きの一覧 ol.n-l（role=list）の li（空の文字は除く）、下の文 p.n-d。件数は使う checks の数", () => {
    const next = nextOf({
      output: withOutput((o) => ({ ...o, checks: ["", "意思決定を保っているか", "  "] })),
    });
    expect(childClasses(next)).toEqual(["n-t", "n-l", "n-d"]);
    expect(tagName(elementOf(next, 'class="n-t"'))).toBe("h3");
    expect(elementOf(next, 'class="n-l"')).toBe(
      '<ol class="n-l" role="list"><li>意思決定を保っているか</li></ol>',
    );
    expect(textOf(elementOf(next, 'class="n-d"'))).toBe(
      "受験から1年たつと、この結果のページにお知らせが出ます。次回の受験結果で、この1つを確かめてください。",
    );
    const none = report({ output: withOutput((o) => ({ ...o, checks: [" "] })) });
    expect(none).not.toContain('class="next"');
    expect(childClasses(rootOf(none)).slice(-2)).toEqual(["sec", "foot"]);
  });

  it("見出しと下の文の 4 通り（基準時刻は応答の links.generatedAt。今は使わない）: 次の受験が無く 1 年たっていない → 「次回の受験（{1 年後の年月}ごろ）で…」と案内、1 年が過ぎた → 「次回の受験で確かめること」と再受験の時期、次の受験を見てよい → 受験日、見てはいけない → 日付なし", () => {
    const textsOf = (options: ReportOptions) => {
      const next = nextOf(options);
      return [textOf(elementOf(next, 'class="n-t"')), textOf(elementOf(next, 'class="n-d"'))];
    };
    expect(textsOf({})).toEqual([
      "次回の受験（2027年10月ごろ）で確かめること",
      "受験から1年たつと、この結果のページにお知らせが出ます。次回の受験結果で、この3つを確かめてください。",
    ]);
    // 今回 2026-10-20 12:00 の 1 年後ちょうどは過ぎていない（§2.6.2 の 20）。基準時刻を 1 分後にすると過ぎた
    expect(textsOf({ generatedAt: tokyo(2027, 10, 20, 12, 0) })[0]).toBe(
      "次回の受験（2027年10月ごろ）で確かめること",
    );
    expect(textsOf({ generatedAt: tokyo(2027, 10, 20, 12, 1) })).toEqual([
      "次回の受験で確かめること",
      "再受験の時期になりました（目安：2027年10月ごろ）。再受験の結果で、この3つを確かめてください。",
    ]);
    expect(textsOf({ next: { visible: true, submittedAt: tokyo(2027, 10, 25) } })).toEqual([
      "次回の受験で確かめること",
      "この後の受験（2027年10月25日）の結果で、この3つを確かめてください。",
    ]);
    expect(textsOf({ next: { visible: false, submittedAt: null } })).toEqual([
      "次回の受験で確かめること",
      "次回の受験結果で、この3つを確かめてください。",
    ]);
  });

  it("末尾 p.foot: 「信頼係数：前回 {pct} ／ 今回 {pct}。」に続けて、8 項目の写しがあれば育成・定着の入力を含む文、無ければスコアだけの文、続けて結びの文", () => {
    const foot = elementOf(report(), 'class="foot"');
    expect(tagName(foot)).toBe("p");
    expect(textOf(foot)).toBe(
      "信頼係数：前回 82% ／ 今回 76%。診断スコアをもとにAIが作成した参考情報です。人事評価の根拠ではなく、関わり方の参考としてお使いください。",
    );
    expect(textOf(elementOf(report({ context: CONTEXT }), 'class="foot"'))).toBe(
      "信頼係数：前回 82% ／ 今回 76%。診断スコアと、育成・定着AIの入力内容をもとにAIが作成した参考情報です。人事評価の根拠ではなく、関わり方の参考としてお使いください。",
    );
    expect(t.foot.trust("82%", "76%")).toBe("信頼係数：前回 82% ／ 今回 76%。");
  });
});

describe("M7-ai-41 の描画の分 LongitudinalReport（印刷の形。§2.12）", () => {
  it("印刷の形（variant=print）も画面の形と同じ HTML を描く（切り替えのボタンも同じ形。押せなくするのは経年比較のパネルの根の inert で、パネルの単体テストが確かめる）", () => {
    for (const initialFlat of [false, true]) {
      expect(report({ variant: "print", initialFlat, context: CONTEXT })).toBe(
        report({ variant: "screen", initialFlat, context: CONTEXT }),
      );
    }
  });
});
