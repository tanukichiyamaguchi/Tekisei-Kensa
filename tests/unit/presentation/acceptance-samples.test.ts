// 受入の見本（08 §4.3）と、見本の期待値の表（08 §4.4）。ID なし。
// 08 の 2 つの節の表を読み、§4.3 の答え方のとおりに 5 件の答えを作り、アプリの関数で計算し直して、画面の部品が描く文字を §4.4 の表と比べる。
// 表は、見出し・行の名前・行の並び・すべての値が同じでなければ落ちる（表の形を変えたら、このテストも直す）。
// 見ているもの:
// - §4.3: 見本の表の値が登録の検査を通り、リンク・職業・過去の診断経験の文字と、答え方の言葉（場所と選択肢の文字・設問の番号・Step）が、今の
//   画面のとおりなこと。入れ方と使うリンクの文が引く画面の文字（見出し・ボタン・札・Step 2 の案内）が、今の定数と同じこと
// - §4.4 のいつの表: 説明の文が、このテストが作る受験の形（除外・チーム・区分・日付・前回）のとおりなこと
// - §4.4 (1): 受験情報の 1 行・概要・16の特性・リスク・育て方の文字。「決まりどおりのこと」と、責任者だけが開ける受験の文に挙げた見本が、そうなる
//   見本の全部なこと
// - §4.4 (2): 比べる人（除外・チーム・再受験・組み合わせで変わる）を選び直した、合致度・評価・ポジション・人数と、差の札
// - §4.4 (3): 比べる相手の選び方と並び、類似度と札
// - §4.4 (4): 同じ人のまとめ方と、回答一覧のカードとタブ・組織内分類・在籍・退職の数
// 見ていないもの:
// - 計算の式が参照元と同じこと（表の値も、ここで比べる値も、アプリ自身の計算。式は、03 §10 のテストと、11-1 §2.7.1・11-5 §2.1.3・§2.3.3 の
//   照らし合わせが受け持つ）
// - サーバの読み書き。除外・チーム・区分・日付・前回のつながりは、そうなったものとして渡し、管理者に見えない受験も、ここで外している。
//   「利用履歴」の行の数は、見える受験の数で数えただけ（どれも結合テストが見る）
// - 画面の見た目とブラウザでの動き、見本の表の端末の列、「何を見る見本か」の表の中身（行の名前だけ見る）、「見ているもの」に挙げて
//   いない説明の文
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ClassificationMap } from "@/components/admin/classification/ClassificationMap";
import { ClassificationSummary } from "@/components/admin/classification/ClassificationSummary";
import { RetentionAnalysis } from "@/components/admin/employment/RetentionAnalysis";
import type { ComparisonState } from "@/components/admin/result/ComparisonProvider";
import { ResultMetaLine } from "@/components/admin/result/ResultMetaLine";
import { LearnSection } from "@/components/admin/result/sections/LearnSection";
import { OverviewSection } from "@/components/admin/result/sections/OverviewSection";
import { RiskSection } from "@/components/admin/result/sections/RiskSection";
import { StyleSection } from "@/components/admin/result/sections/StyleSection";
import { TraitsSection } from "@/components/admin/result/sections/TraitsSection";
import { SimilarRankList } from "@/components/admin/result/similarity/SimilarRankList";
import { ListTools } from "@/components/admin/results/ListTools";
import { StatCards } from "@/components/admin/results/StatCards";
import { QuestionCard } from "@/components/respondent/QuestionCard";
import { initialEmploymentStatus } from "@/lib/db/employment-status";
import { selectPopulation } from "@/lib/db/population";
import type { EmploymentStatus, RespondentKind } from "@/lib/db/types";
import { RISK_DEFINITIONS } from "@/lib/masters/indicators/risks";
import { FULL_VISIBILITY } from "@/lib/pdf/visibility";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import { EMPLOYMENT_SCREEN_TEXTS } from "@/lib/presentation/classification-texts";
import { summarizeClassification, teamChoices } from "@/lib/presentation/classification-view";
import { EMPLOYMENT_STATUS_LABELS } from "@/lib/presentation/employment";
import { CHOICE_OPTIONS } from "@/lib/presentation/exam-choices";
import { EXAM_STEPS } from "@/lib/presentation/exam-steps";
import { EXAM_TEXTS, examTextStep } from "@/lib/presentation/exam-texts";
import { formatCalendarDate } from "@/lib/presentation/format-datetime";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";
import { shortName } from "@/lib/presentation/longitudinal-view";
import {
  kindFromLinkParam,
  OCCUPATION_OPTIONS,
  validateRegistration,
} from "@/lib/presentation/registration-rules";
import { RISK_RESULT_LABELS } from "@/lib/presentation/result-detail-texts";
import {
  buildResultDetailView,
  type ResultDetailView,
} from "@/lib/presentation/result-detail-view";
import { RESULT_LIST_TEXTS } from "@/lib/presentation/result-list-texts";
import {
  computeListStats,
  DEFAULT_LIST_FILTER,
  usedTeamCodes,
} from "@/lib/presentation/result-list-view";
import { DEFAULT_RESULT_VIEW_STATE } from "@/lib/presentation/result-view-state";
import { EMPLOYMENT_TABS, tabCounts } from "@/lib/presentation/retention";
import { SIMILARITY_INPUT_DEFAULTS, similarityLimits } from "@/lib/presentation/similarity-view";
import { compareWithPopulation } from "@/lib/scoring/compare";
import { scoreAnswers } from "@/lib/scoring/score";
import { similarityPercent } from "@/lib/scoring/similarity";
import type { ChoiceCode, ComparisonScope, ScoreResult, TeamCode } from "@/lib/scoring/types";
import { SCORING_VERSION } from "@/lib/scoring/version";
import type { ResultListRowDto } from "@/lib/services/dto/admin";
import { buildPersonRows, selectCountedHeads } from "@/lib/services/person-chain";
import { rankSimilarCandidates } from "@/lib/services/similarity-candidates";

// ---- 08 を読む

const DOC = readFileSync(
  fileURLToPath(new URL("../../../docs/基本設計/08_実装計画とテスト計画.md", import.meta.url)),
  "utf8",
);

/** text の、見出し from で始まる行から、見出し to で始まる行の手前まで */
function part(text: string, from: string, to: string): string {
  const start = text.indexOf(`\n${from}`);
  const end = text.indexOf(`\n${to}`, start + 1);
  if (start < 0 || end < 0) throw new Error(`08 に「${from}」から「${to}」までの節が無い`);
  return text.slice(start, end);
}
const SEC43 = part(DOC, "### 4.3 ", "### 4.4 ");
const SEC44 = part(DOC, "### 4.4 ", "### 4.5 ");
const DETAIL = part(SEC44, "#### (1) ", "#### (2) ");
const COMPARISON = part(SEC44, "#### (2) ", "#### (3) ");
const SIMILARITY = part(SEC44, "#### (3) ", "#### (4) ");
const PEOPLE = SEC44.slice(SEC44.indexOf("\n#### (4) "));

/** 節の中の、見出しの行が head のただ 1 つの表の、値の行（列に分けたもの） */
function table(text: string, head: readonly string[]): string[][] {
  const lines = text.split("\n");
  const hits = lines.flatMap((line, i) => (line === `| ${head.join(" | ")} |` ? [i] : []));
  if (hits.length !== 1) {
    throw new Error(`見出しが「${head.join("｜")}」の表が、1 つでなく ${hits.length} つある`);
  }
  const rows: string[][] = [];
  for (let i = hits[0]! + 2; lines[i]?.startsWith("| "); i += 1) {
    rows.push(lines[i]!.slice(2, -2).split(" | "));
  }
  return rows;
}

// ---- 画面の部品が描く文字

/** HTML の、タグで区切った文字（前後の空白と、空のものは除く） */
const textsIn = (html: string): string[] =>
  html
    .split(/<[^>]*>/)
    .map((text) => text.trim())
    .filter((text) => text !== "");
const htmlOf = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(component, props));
/** 部品の文字のうち、label のすぐ後ろの n 個 */
function after(texts: readonly string[], label: string, n: number): string[] {
  const at = texts.indexOf(label);
  if (at < 0) throw new Error(`画面に「${label}」が無い`);
  return texts.slice(at + 1, at + 1 + n);
}
const noop = () => undefined;

// ---- 見本（§4.3）

/** 受験の画面の選択肢（上から 5 つ）の、場所の言葉 */
const PLACES = ["いちばん上", "上から 2 番目", "まん中", "上から 4 番目", "いちばん下"] as const;
/** 「いちばん上「そう思う」」→ その選択肢。場所と文字の組が画面と違えば落とす */
function choiceOf(text: string): ChoiceCode {
  const option = CHOICE_OPTIONS.find((o, i) => text === `${PLACES[i]}「${o.label}」`);
  if (option === undefined) throw new Error(`答え方が、画面の選択肢と合わない: ${text}`);
  return option.code;
}
/** 「全部いちばん上「そう思う」」→ その選択肢 */
function allOf(text: string): ChoiceCode {
  if (!text.startsWith("全部")) throw new Error(`答え方が読めない: ${text}`);
  return choiceOf(text.slice("全部".length));
}

const DIGIT_ROWS = table(SEC43, ["設問の番号の最後の数字", "選ぶもの"]);
const STEP_ROWS = table(SEC43, ["Step", "設問の番号", "選ぶもの"]);
const BY_DIGIT = new Map(
  DIGIT_ROWS.flatMap(([digits = "", choice = ""]) =>
    digits.split("・").map((digit) => [digit, choiceOf(choice)] as const),
  ),
);
const BY_STEP = new Map(STEP_ROWS.map(([step = "", , choice = ""]) => [step, allOf(choice)]));

/** 見本の表の「答え方」→ 設問ごとの選択肢 */
function ruleOf(how: string): (questionNo: number) => ChoiceCode | undefined {
  if (how === "番号の最後の数字で選ぶ（下の表）") return (no) => BY_DIGIT.get(String(no % 10));
  if (how === "Step ごとに選ぶ（下の表）") {
    return (no) => {
      const step = EXAM_STEPS.find(({ questions }) => questions.some((q) => q.questionNo === no));
      return step && BY_STEP.get(examTextStep(step.stepNo));
    };
  }
  const choice = allOf(how);
  return () => choice;
}
function scoresOf(how: string): ScoreResult {
  const rule = ruleOf(how);
  const answers: Record<number, ChoiceCode> = {};
  for (const { questions } of EXAM_STEPS) {
    for (const { questionNo } of questions) {
      const choice = rule(questionNo);
      if (choice === undefined) throw new Error(`設問 ${questionNo} の答えが決まらない: ${how}`);
      answers[questionNo] = choice;
    }
  }
  return scoreAnswers(answers);
}

const REEXAM_LINK = "再受験の専用リンク";
/** 使うリンク → 受検者区分（再受験の専用リンクは、既存スタッフ用のリンクに前回の印を付けたもの） */
const LINK_KINDS: Readonly<Record<string, RespondentKind>> = {
  [RESULT_LIST_TEXTS.linkKinds.applicant]: kindFromLinkParam("user"),
  [RESULT_LIST_TEXTS.linkKinds.executive]: kindFromLinkParam("executives"),
  [REEXAM_LINK]: kindFromLinkParam("executives"),
};

interface Sample {
  readonly key: string; // 01・02・03・04・03 の 2 回目
  readonly name: string;
  readonly phoneNumber: string;
  readonly occupationCode: number;
  readonly experience: "first_time" | "experienced" | null; // 画面の選択肢に無ければ null
  readonly link: string;
  readonly kind: RespondentKind;
  readonly scores: ScoreResult;
  readonly view: ResultDetailView;
}

const SAMPLES: readonly Sample[] = table(SEC43, [
  "見本",
  "お名前",
  "電話番号",
  "使うリンク",
  "職業",
  "過去の診断経験",
  "答え方",
  "端末",
]).map(
  ([
    key = "",
    name = "",
    phoneNumber = "",
    link = "",
    occupation = "",
    experience = "",
    how = "",
  ]) => {
    const kind = LINK_KINDS[link];
    const occupationCode = OCCUPATION_OPTIONS.find((o) => o.label === occupation)?.code;
    if (kind === undefined) throw new Error(`見本「${key}」のリンクが、画面に無い: ${link}`);
    if (occupationCode === undefined)
      throw new Error(`見本「${key}」の職業が、画面に無い: ${occupation}`);
    const scores = scoresOf(how);
    return {
      key,
      name,
      phoneNumber,
      occupationCode,
      experience:
        experience === EXAM_TEXTS["R1-09"]
          ? "first_time"
          : experience === EXAM_TEXTS["R1-10"]
            ? "experienced"
            : null,
      link,
      kind,
      scores,
      view: buildResultDetailView({
        resultId: key,
        respondent: {
          respondentId: key,
          name,
          occupationCode,
          kind,
          diagnosisExperience: "first_time",
          teamCode: null,
          isExcluded: false,
        },
        submittedAt: "2027-01-10T01:00:00.000Z",
        scoringVersion: scores.scoringVersion,
        scores,
      }),
    };
  },
);
const KEYS = SAMPLES.map(({ key }) => key);
function sampleOf(key: string): Sample {
  const sample = SAMPLES.find((s) => s.key === key);
  if (sample === undefined) throw new Error(`見本「${key}」が無い`);
  return sample;
}
/** 条件に合う見本を、文の主語の形（「01・02 は」「04・03 の 2 回目は」）に並べる。文の頭から照らす（途中からだと、足りなくても合う） */
const samplesWhere = (matches: (sample: Sample) => boolean): string =>
  SAMPLES.filter(matches)
    .map(({ key }) => key)
    .join("・")
    .replace(/\d$/, "$& ")
    .concat("は");

// ---- 時点ごとの受験（§4.4 の初めの表）

type Role = "owner" | "admin";
/** 受験 1 件（見本の計算の値と、そのときの除外・チーム・区分・日付・前回） */
interface Exam {
  readonly sample: Sample;
  readonly resultId: string;
  readonly previousResultId: string | null;
  readonly submittedAt: Date;
  readonly teamCode: TeamCode | null;
  readonly isExcluded: boolean;
  readonly employmentStatus: EmploymentStatus;
  readonly hiredOn: string | null;
  readonly leftOn: string | null;
}

const WHEN = [
  "4 件を受けたあと",
  "02 を集計から除外している間",
  "01 を退職にしたあと",
  "03 が再受験したあと",
  "04 と 02 を組み合わせたあと",
] as const;
type When = (typeof WHEN)[number];

const HIRED_01 = "2025-04-01";
const LEFT_01 = "2026-06-30";
const HIRED_04 = "2024-04-01";
/** いつの表の「どういうときか」（08 の文のまま）。文を変えるときは、下の EXAMS の作り方も合わせる */
const WHEN_TEXTS: Readonly<Record<When, string>> = {
  "4 件を受けたあと": "01・02・03・04 を受け終えた。01 と 02 のチームは「Zチーム」にした",
  "02 を集計から除外している間": `02 の「${RESULT_LIST_TEXTS.table.excluded}」をオンにしている（「${RESULT_LIST_TEXTS.table.excludedOn}」と出ている間）`,
  "01 を退職にしたあと": `02 の除外を戻した。01 の区分を「${EMPLOYMENT_STATUS_LABELS.left}」にして、入社日 ${formatCalendarDate(HIRED_01)}・退職日 ${formatCalendarDate(LEFT_01)} を入れた。04 に、入社日 ${formatCalendarDate(HIRED_04)} を入れた`,
  "03 が再受験したあと": "03 が 2 回目を受けた",
  "04 と 02 を組み合わせたあと": `04 の結果の「${AI_TEXTS.tabs.longitudinal}」のタブで、前回として 02 を選んだ`,
};

/** 受けた順の受験。minute は受験日時の順のため */
const taken = (key: string, minute: number, previousResultId: string | null = null): Exam => {
  const sample = sampleOf(key);
  return {
    sample,
    resultId: key,
    previousResultId,
    submittedAt: new Date(Date.UTC(2027, 0, 10, 1, minute)),
    teamCode: key === "01" || key === "02" ? "Z" : null,
    isExcluded: false,
    employmentStatus: initialEmploymentStatus(sample.kind),
    hiredOn: null,
    leftOn: null,
  };
};
const change = (exams: readonly Exam[], key: string, patch: Partial<Exam>): readonly Exam[] =>
  exams.map((exam) => (exam.resultId === key ? { ...exam, ...patch } : exam));

const EXAMS: Readonly<Record<When, readonly Exam[]>> = (() => {
  const four = ["01", "02", "03", "04"].map((key, i) => taken(key, i));
  const left = change(
    change(four, "01", { employmentStatus: "left", hiredOn: HIRED_01, leftOn: LEFT_01 }),
    "04",
    { hiredOn: HIRED_04 },
  );
  const again = [...left, taken("03 の 2 回目", 30, "03")];
  return {
    "4 件を受けたあと": four,
    "02 を集計から除外している間": change(four, "02", { isExcluded: true }),
    "01 を退職にしたあと": left,
    "03 が再受験したあと": again,
    "04 と 02 を組み合わせたあと": change(again, "04", { previousResultId: "02" }),
  };
})();
/** 見える受験（責任者でない管理者には、既存スタッフの受験が見えない。10 K-29） */
const visible = (when: When, role: Role): readonly Exam[] =>
  EXAMS[when].filter(({ sample }) => role === "owner" || sample.kind === "applicant");

// ---- 結果詳細（§4.4 (1)・(2)）

const SCREEN = {
  comparison: { kind: "none" } as ComparisonState,
  viewState: DEFAULT_RESULT_VIEW_STATE,
  actions: {
    toggleFold: noop,
    openSection: noop,
    setFoldedAll: noop,
    setTraitSort: noop,
    setTraitHelp: noop,
    setSecondOpen: noop,
    setViewerStyle: noop,
    setAiTab: noop,
    setAiKeinenFlat: noop,
  },
  variant: "screen",
} as const;
const overview = ({ view }: Sample, comparison: ComparisonState = SCREEN.comparison) =>
  textsIn(htmlOf(OverviewSection, { ...SCREEN, view, comparison, visibility: FULL_VISIBILITY }));
const NOT_SHOWN = "（出ない）";

/** 結果詳細の上のほうの表の行（見る所と、その所の文字） */
const DETAIL_ROWS: ReadonlyArray<readonly [string, (sample: Sample) => string]> = [
  [
    "見出しの下の行の「信頼係数」",
    ({ view }) => {
      const texts = textsIn(htmlOf(ResultMetaLine, { meta: view.meta }));
      return texts.includes("信頼係数") ? after(texts, "信頼係数", 2).join(" ") : NOT_SHOWN;
    },
  ],
  ["概要の「タイプ」", (sample) => after(overview(sample), "タイプ", 2).join(" ")],
  ["「タイプ」の下の文", (sample) => after(overview(sample), "タイプ", 3)[2] ?? ""],
  ["概要の「接し方」", (sample) => after(overview(sample), "接し方", 1).join()],
  ["概要の「育て方」", (sample) => after(overview(sample), "育て方", 1).join()],
  ["概要の「優位感覚」", (sample) => after(overview(sample), "優位感覚", 1).join()],
  [
    "概要の「信頼係数」",
    (sample) => {
      const [value = "", percent = "", note = ""] = after(overview(sample), "信頼係数", 3);
      return `${value}${percent} ${note}`;
    },
  ],
  ["「いちばん高い特性」", (sample) => after(overview(sample), "いちばん高い特性", 1).join()],
  ["「いちばん低い特性」", (sample) => after(overview(sample), "いちばん低い特性", 1).join()],
  [
    "育て方の「第二候補」（「第二候補を見る　＞」を押す）",
    ({ view }) => {
      const viewState = { ...SCREEN.viewState, secondOpen: true };
      return after(
        textsIn(htmlOf(LearnSection, { ...SCREEN, view, viewState })),
        "第二候補",
        1,
      )[0]!;
    },
  ],
];

/** 16の特性の一覧（「項目順」）の 16 行: 名前・横の札（無ければ null）・点・差の札（比べていなければ null） */
function traitRows({ view }: Sample, comparison: ComparisonState = SCREEN.comparison) {
  const viewState = { ...SCREEN.viewState, traitSort: "def" } as const;
  const html = htmlOf(TraitsSection, { ...SCREEN, view, viewState, comparison });
  return html
    .slice(0, html.indexOf('<div class="ax">'))
    .split(/<div class="tr(?: hi| lo)?">/)
    .slice(1)
    .map((row) => {
      const [label = "", ...rest] = textsIn(row);
      const flag = row.includes('class="flag ') ? (rest.shift() ?? null) : null;
      return { label, flag, value: rest[0] ?? "", diff: rest[1] ?? null };
    });
}
/** リスクの 7 行（画面の並び）: 名前・% ・段階の札 */
const riskRows = ({ view }: Sample) =>
  htmlOf(RiskSection, { view })
    .split(/<div class="rs lv\d">/)
    .slice(1)
    .map((row) => {
      const [label = "", percent = "", level = ""] = textsIn(row);
      return { label, percent, level };
    });

/** 比較組織を選んだときの比較の応答（比べる人は、そのときの受験から選び直す） */
function compared(when: When, key: string, scope: ComparisonScope): ComparisonState {
  const { scores } = sampleOf(key);
  const rows = EXAMS[when].map((exam) => ({
    ...exam,
    scoringVersion: exam.sample.scores.scoringVersion,
    traits: exam.sample.scores.traits,
    compatibility: exam.sample.scores.compatibility,
  }));
  const population = selectPopulation(rows, scope, SCORING_VERSION);
  return {
    kind: "ready",
    scope,
    comparison: {
      ...compareWithPopulation(scores, population, scope),
      resultId: key,
      scoringVersion: SCORING_VERSION,
      includesSubject: population.some(({ resultId }) => resultId === key),
      computedAt: "2027-01-12T01:00:00.000Z",
    },
  };
}
const ORGANIZATION: ComparisonScope = { kind: "organization" };
const TEAM_Z: ComparisonScope = { kind: "team", teamCode: "Z" };
/** 比較の表の 1 行: いつ・比較組織（人数）・見本・合致度・評価・ポジション */
function comparisonRow(when: When, scope: ComparisonScope, key: string): string[] {
  const texts = overview(sampleOf(key), compared(when, key, scope));
  const [match = "", percent = "", note = ""] = after(texts, "組織との合致度", 3);
  const position = texts.indexOf("組織内のポジション");
  return [
    when,
    note.replace(/と比べた近さ$/, ""),
    key,
    `${match}${percent}`,
    texts[position - 1] ?? "",
    texts[position + 1] ?? "",
  ];
}

// ---- 類似分析（§4.4 (3)）

/** 01 の結果で開いた「類似が高い順」の一覧: 順位・見本の番号・類似度・札 */
function similarRanking(when: When, role: Role) {
  const subject = sampleOf("01");
  const ranked = rankSimilarCandidates({
    subjectResultId: "01",
    subjectTraits: subject.scores.traits,
    rows: visible(when, role).map((exam) => ({
      ...exam,
      respondentId: exam.resultId,
      scoringVersion: exam.sample.scores.scoringVersion,
      traits: exam.sample.scores.traits,
    })),
    scoringVersion: SCORING_VERSION,
  });
  const html = htmlOf(SimilarRankList, {
    listed: ranked.map(({ row, distance }) => ({
      resultId: row.resultId,
      name: sampleOf(row.resultId).name,
      traits: row.traits,
      percent: similarityPercent(distance),
    })),
    subjectTraits: subject.scores.traits,
    partnerId: ranked[0]?.row.resultId ?? "",
    limits: similarityLimits(SIMILARITY_INPUT_DEFAULTS.highMin, SIMILARITY_INPUT_DEFAULTS.midMin),
    onPick: noop,
  });
  return html
    .split("<li>")
    .slice(1)
    .map((row) => {
      const [rank = "", name = "", zone = "", percent = ""] = textsIn(row);
      return { rank, number: name.replace("テストテスト ", ""), zone, percent };
    });
}
const similarCell = (when: When, role: Role): string =>
  similarRanking(when, role)
    .map(({ number, percent }) => `${number} ${percent}`)
    .join("・");

// ---- 人数（§4.4 (4)）

const NOW = new Date("2027-01-12T03:00:00.000Z"); // 受験と同じ月

/** 回答一覧（カード・タブ・利用履歴の行の数） */
function listCells(when: When, role: Role): string[] {
  const exams = visible(when, role);
  const rows: ResultListRowDto[] = buildPersonRows(exams).map(({ head, chain }) => ({
    ...head,
    respondentId: head.resultId,
    name: head.sample.name,
    phoneNumber: head.sample.phoneNumber,
    occupationCode: head.sample.occupationCode,
    staffRole: null,
    aptitudeType: head.sample.scores.aptitudeType,
    submittedAt: head.submittedAt.toISOString(),
    exams: chain.map(({ resultId, submittedAt }) => ({
      resultId,
      respondentId: resultId,
      submittedAt: submittedAt.toISOString(),
      hasLongitudinalReport: false,
    })),
  }));
  const stats = computeListStats(rows, NOW);
  const canViewExecutives = role === "owner";
  const cards = textsIn(htmlOf(StatCards, { stats, canViewExecutives, onShowOneYear: noop }));
  const tools = textsIn(
    htmlOf(ListTools, {
      filter: DEFAULT_LIST_FILTER,
      searchText: "",
      stats,
      teamCodes: usedTeamCodes(rows),
      shownCount: rows.length,
      onSegment: noop,
      onSearchInput: noop,
      onTeam: noop,
      onSort: noop,
      onClear: noop,
    }),
  );
  const [people = "", peopleUnit = "", peopleSub = ""] = after(cards, "受験した人", 3);
  const [month = "", monthUnit = ""] = after(cards, "今月の受験", 2);
  return [
    `${people}${peopleUnit}`,
    peopleSub,
    `${month}${monthUnit}`,
    after(cards, "経年比較レポート", 3)[2] ?? "",
    ["すべて", "求職者", "在籍", "退職"].map((tab) => after(tools, tab, 1).join()).join("・"),
    `${exams.length}行`,
  ];
}

/** 組織内分類と在籍・退職で数える人（除外した人を除き、同じ人は最新の受験だけ） */
const countedPeople = (when: When, role: Role) =>
  selectCountedHeads(visible(when, role)).map((exam) => ({
    ...exam,
    name: exam.sample.name,
    aptitudeType: exam.sample.scores.aptitudeType,
    submittedAt: exam.submittedAt.toISOString(),
  }));

/** 組織内分類（人数・4 つの分類・キャラクター・全員／在籍／退職） */
function classificationCells(when: When, role: Role): string[] {
  const people = countedPeople(when, role);
  const summary = summarizeClassification(people, "", "all");
  const texts = textsIn(
    htmlOf(ClassificationSummary, {
      summary,
      samples: [], // 段数を決める見本の行は、画面に見えない（11-3 §2.19）
      teamChoices: teamChoices(people),
      team: "",
      mode: "all",
      onOpenQuadrant: noop,
    }),
  );
  const map = htmlOf(ClassificationMap, {
    summary,
    folds: {},
    onOpenQuadrant: noop,
    onOpenType: noop,
  });
  const characters = [
    ...map.matchAll(
      /<span class="who">([^<]*)<\/span>.*?<b data-testid="ob-count">(\d+)<\/b><span>([^<]*)</gs,
    ),
  ].map(([, name = "", count = "", unit = ""]) => ({ name, count, unit }));
  expect(characters).toHaveLength(16);
  return [
    after(texts, "回答者", 2).join(""),
    ...["アナリティカル", "ドライビング", "エミアブル", "エクスプレッシブ"].map((style) =>
      after(texts, style, 2).join(" "),
    ),
    characters
      .filter(({ count }) => count !== "0")
      .map(({ name, count, unit }) => `${name} ${count}${unit}`)
      .join("・"),
    ["全員", "在籍", "退職"].map((mode) => after(texts, mode, 1).join()).join("・"),
  ];
}

/** 在籍・退職（タブの数と、分析のカード） */
function employmentCells(when: When, role: Role): string[] {
  const people = countedPeople(when, role);
  const counts = tabCounts(people);
  const cards = textsIn(htmlOf(RetentionAnalysis, { people, today: "2027-01-12", teamPrefix: "" }));
  const [left = "", leftUnit = "", leftRate = ""] = after(cards, "退職した人", 3);
  return [
    EMPLOYMENT_TABS.flatMap((tab) => (tab === "an" ? [] : [counts[tab]])).join("・"),
    `${left}${leftUnit} ${leftRate}`,
    after(cards, "在籍中の人", 2).join(""),
    after(cards, "平均の勤続（退職した人）", 1).join(),
    cards.includes("勤続未入力者") ? after(cards, "勤続未入力者", 2).join("") : NOT_SHOWN,
  ];
}

const { stay, left, seek } = EMPLOYMENT_SCREEN_TEXTS.tabs;
/** 人数の表の行の、画面と見る所（値は、上の 3 つの関数の順） */
const PEOPLE_ROWS: ReadonlyArray<readonly [string, string]> = [
  ["回答一覧", "「受験した人」"],
  ["回答一覧", "「受験した人」の下の行"],
  ["回答一覧", "「今月の受験」"],
  ["回答一覧", "「経年比較レポート」の下の行"],
  ["回答一覧", "タブの数（すべて・求職者・在籍・退職）"],
  ["回答一覧", "「利用履歴」の行の数"],
  ["組織内分類", "「回答者」"],
  ["組織内分類", "「アナリティカル」"],
  ["組織内分類", "「ドライビング」"],
  ["組織内分類", "「エミアブル」"],
  ["組織内分類", "「エクスプレッシブ」"],
  ["組織内分類", "人のいるキャラクター"],
  ["組織内分類", "「全員」・「在籍」・「退職」の数"],
  ["在籍・退職", `タブの数（${stay}・${left}・${seek}）`],
  ["在籍・退職", "分析の「退職した人」"],
  ["在籍・退職", "分析の「在籍中の人」"],
  ["在籍・退職", "分析の「平均の勤続（退職した人）」"],
  ["在籍・退職", "分析の「勤続未入力者」"],
];
const peopleCells = (when: When, role: Role): string[] => [
  ...listCells(when, role),
  ...classificationCells(when, role),
  ...employmentCells(when, role),
];
/** 人数の表（いつの列は whens） */
function peopleTable(role: Role, whens: readonly When[]): string[][] {
  const columns = whens.map((when) => peopleCells(when, role));
  return PEOPLE_ROWS.map((names, i) => [...names, ...columns.map((cells) => cells[i] ?? "")]);
}

describe("（ID なし）受入の見本（08 §4.3）", () => {
  it("見本は 5 件（4 人と、03 の 2 回目）。お名前・電話番号・職業・過去の診断経験は登録の検査を通る。名前と電話番号は見本の番号に合い（03 の 2 回目は 03 と同じ）、03 の 2 回目だけ再受験の専用リンクから受ける", () => {
    expect(KEYS).toEqual(["01", "02", "03", "04", "03 の 2 回目"]);
    const purposes = table(SEC43, ["見本", "何を見る見本か", "値を別に出してある所"]);
    expect(purposes.map(([key]) => key)).toEqual(KEYS);
    for (const { key, name, phoneNumber, occupationCode, experience } of SAMPLES) {
      expect(experience, key).not.toBeNull();
      expect(
        validateRegistration({
          name,
          phoneNumber,
          occupationCode,
          diagnosisExperience: experience,
        }),
        key,
      ).toEqual({});
      const number = key.slice(0, 2);
      expect([name, phoneNumber], key).toEqual([`テストテスト ${number}`, `090-0000-00${number}`]);
    }
    expect(sampleOf("03 の 2 回目").occupationCode).toBe(sampleOf("03").occupationCode);
    expect(SAMPLES.map(({ link }) => link)).toEqual([
      RESULT_LIST_TEXTS.linkKinds.applicant,
      RESULT_LIST_TEXTS.linkKinds.applicant,
      RESULT_LIST_TEXTS.linkKinds.applicant,
      RESULT_LIST_TEXTS.linkKinds.executive,
      REEXAM_LINK,
    ]);
  });

  it("入れ方の文が、受験の画面と同じ: 設問は通しの番号で始まり、5 つの選択肢が上から並ぶ。登録の 4 つ目の欄と、Step 2 の案内の文", () => {
    const [no, ...choices] = textsIn(
      htmlOf(QuestionCard, {
        questionNo: 42,
        text: "",
        value: null,
        showUnanswered: false,
        onChange: noop,
      }),
    );
    expect(no).toBe("42.");
    expect(SEC43).toContain(`Step 2 は「${no}」から`);
    expect(SEC43).toContain(`上から${choices.map((choice) => `「${choice}」`).join("")}の順`);
    expect(SEC43).toContain(`4 つ目の欄には「${EXAM_TEXTS["R1-P4"]}」とだけ出ます`);
    expect(SEC43).toContain(`「${EXAM_TEXTS["C-01"]}」が出てから、次の見本を始めます`);
    const step2 = EXAM_STEPS.find(({ stepNo }) => stepNo === 2)!;
    expect(SEC43).toContain(
      `${examTextStep(step2.stepNo)} の上に「${EXAM_TEXTS[step2.guideTextId]}」と出ます`,
    );
  });

  it("使うリンクの文が、画面と同じ: リンクを選ぶボタン、受験者登録の見出し、再受験の専用リンクを出すタブとボタン、つながったときの札、つなぎ直し方と消し方の文字", () => {
    const list = RESULT_LIST_TEXTS;
    expect(SEC43).toContain(`「${list.copyLink}」を押すと選べます`);
    expect(SEC43).toContain(
      `見出しは、求職者用が「${EXAM_TEXTS["R1-01"]}」、既存スタッフ用が「${EXAM_TEXTS["R1-01X"]}」です`,
    );
    expect(SEC43).toContain(`既存スタッフ用と同じ「${EXAM_TEXTS["R1-01X"]}」`);
    expect(SEC43).toContain(
      `「${AI_TEXTS.tabs.longitudinal}」のタブで「${KH_TEXTS.requestButton}」を押す`,
    );
    const { name } = sampleOf("03");
    expect(SEC43).toContain(
      `「${name}」は 1 行のままで、名前の下に「${list.chips.nth(2)}」と出ます`,
    );
    expect(SEC43).toContain(
      `「${list.table.openResult}」を押し、「${AI_TEXTS.tabs.longitudinal}」のタブの「${KH_TEXTS.pickLink(shortName(name))}」で、1 回目の「${name}」を選んで「${KH_TEXTS.decide}」を押します`,
    );
    expect(SEC43).toContain(`「⋮」の「${list.menu.deleteExam}」で消して`);
  });

  it("03 の 1 回目の表は、上の選択肢から順に、番号の最後の数字を挙げる。1 問ごとに 1 つずつ下がり、いちばん下の次はいちばん上に戻る", () => {
    expect(DIGIT_ROWS.map(([digits]) => digits)).toEqual(["1・6", "2・7", "3・8", "4・9", "5・0"]);
    const rule = ruleOf("番号の最後の数字で選ぶ（下の表）");
    for (let no = 1; no <= 144; no += 1) expect(rule(no), `設問 ${no}`).toBe(((no - 1) % 5) + 1);
  });

  it("03 の 2 回目の表の Step と設問の番号は、受験の画面の 4 つの Step と同じ", () => {
    expect(STEP_ROWS.map(([step, numbers]) => [step, numbers])).toEqual(
      EXAM_STEPS.map(({ stepNo, questions }) => [
        examTextStep(stepNo),
        `${questions[0]?.questionNo}〜${questions.at(-1)?.questionNo}`,
      ]),
    );
  });
});

describe("（ID なし）見本の期待値（08 §4.4）", () => {
  it("いつの表は、5 つの時点の順。説明の文は、このテストが作る受験の形（EXAMS）のとおり", () => {
    expect(table(SEC44, ["いつ", "どういうときか"])).toEqual(
      WHEN.map((when) => [when, WHEN_TEXTS[when]]),
    );
  });

  it("(1) 結果詳細: 見出しの下の行・概要・育て方の第二候補", () => {
    expect(table(DETAIL, ["見る所", ...KEYS])).toEqual(
      DETAIL_ROWS.map(([label, cellOf]) => [label, ...SAMPLES.map(cellOf)]),
    );
  });

  it("(1) 結果詳細: 16の特性（「項目順」の並び）", () => {
    const columns = SAMPLES.map((sample) => traitRows(sample));
    expect(table(DETAIL, ["特性", ...KEYS])).toEqual(
      columns[0]!.map(({ label }, i) => [label, ...columns.map((rows) => rows[i]!.value)]),
    );
  });

  it("(1) 結果詳細: リスク。画面の並びは % の大きい順で、同じ % は表の上の行が先。概要の「注意したいリスク」は、その上から 3 つ", () => {
    const labels = [...RISK_DEFINITIONS]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(({ key }) => RISK_RESULT_LABELS[key]);
    const columns = SAMPLES.map((sample) => riskRows(sample));
    expect(table(DETAIL, ["リスク", ...KEYS])).toEqual(
      labels.map((label) => [
        label,
        ...columns.map((rows) => {
          const row = rows.find((r) => r.label === label);
          return `${row?.percent} ${row?.level}`;
        }),
      ]),
    );
    for (const rows of columns) {
      const inTableOrder = labels.map((label) => rows.find((r) => r.label === label)!);
      const byPercent = [...inTableOrder].sort(
        (a, b) => Number.parseInt(b.percent, 10) - Number.parseInt(a.percent, 10),
      );
      expect(rows.map(({ label }) => label)).toEqual(byPercent.map(({ label }) => label));
    }
    SAMPLES.forEach((sample, i) => {
      const firstThree = columns[i]!.slice(0, 3).flatMap(({ label, percent }) => [label, percent]);
      const card = overview(sample);
      expect(card.slice(card.indexOf("注意したいリスク") + 1), sample.key).toEqual(firstThree);
    });
  });

  it("(1) 結果詳細: 「決まりどおりのこと」と、開き方の文に挙げた見本は、そうなる見本の全部", () => {
    // いちばん高い・低い点の特性（同点なら 2 つ以上）と、一覧の札
    const top = (sample: Sample, side: "high" | "low") => {
      const rows = traitRows(sample);
      const best = Math[side === "high" ? "max" : "min"](...rows.map((r) => Number(r.value)));
      return rows.filter((r) => Number(r.value) === best).map(({ label }) => label);
    };
    const flags = (sample: Sample) =>
      traitRows(sample).flatMap(({ label, flag }) => (flag === null ? [] : [`${flag} ${label}`]));
    const isFlat = (sample: Sample) => top(sample, "high").length === 16;
    expect(DETAIL).toContain(
      `\n- ${samplesWhere(isFlat)}、16の特性が全部同じ点なので、「いちばん高い特性」も「いちばん低い特性」も、初めの項目の「協力性」になります。一覧の札は、「最も高い」だけが付きます`,
    );
    for (const sample of SAMPLES.filter(isFlat)) {
      expect(flags(sample), sample.key).toEqual(["最も高い 協力性"]);
    }
    const isTied = (side: "high" | "low") => (sample: Sample) =>
      !isFlat(sample) && top(sample, side).length > 1;
    expect(SAMPLES.filter(isTied("high")).map(({ key }) => key)).toEqual([]);
    const lowTied = sampleOf("03");
    const lowest = top(lowTied, "low");
    const point = traitRows(lowTied).find(({ label }) => label === lowest[0])?.value;
    expect(DETAIL).toContain(
      `\n- ${samplesWhere(isTied("low"))}、${lowest.map((label) => `「${label}」`).join("")}が同じ ${point} 点ですが、「いちばん低い特性」と「最も低い」の札は、項目の順で先の「${lowest[0]}」だけです`,
    );
    expect(flags(lowTied).filter((flag) => flag.startsWith("最も低い"))).toEqual([
      `最も低い ${lowest[0]}`,
    ]);

    const typeOf = (sample: Sample) => after(overview(sample), "タイプ", 1).join();
    const isTypeTied = ({ scores }: Sample) => {
      const values = Object.values(scores.aptitudeTypeScores);
      return values.filter((value) => value === Math.max(...values)).length > 1;
    };
    expect([...new Set(SAMPLES.filter(isTypeTied).map(typeOf))]).toEqual(["アテンダントタイプ"]);
    expect(DETAIL).toContain(
      `\n- ${samplesWhere(isTypeTied)}、いちばん点の高いタイプがいくつもあるので、決めた順で先の「アテンダントタイプ」になります`,
    );

    /** 接し方の 4 つの点数（画面の文字） */
    const quadOf = ({ view }: Sample) => {
      const texts = textsIn(htmlOf(StyleSection, { ...SCREEN, view }));
      return view.style.quad.map(({ name }) => after(texts, name, 2)[1] ?? "");
    };
    const isStyleTied = (sample: Sample) => new Set(quadOf(sample)).size === 1;
    const styleOf = (sample: Sample) => after(overview(sample), "接し方", 1).join();
    expect([...new Set(SAMPLES.filter(isStyleTied).map(styleOf))]).toEqual(["ドライビング"]);
    expect(DETAIL).toContain(
      `\n- ${samplesWhere(isStyleTied)}、接し方の 4 つの点数が全部同じなので、決めた順で先の「ドライビング」になります`,
    );
    const isNegative = (sample: Sample) => quadOf(sample).every((point) => /^-\d/.test(point));
    expect(DETAIL).toContain(
      `\n- ${samplesWhere(isNegative)}、接し方の 4 つの点数が、どれもマイナスになります`,
    );

    const hasNoShare = ({ view }: Sample) => {
      const texts = textsIn(htmlOf(LearnSection, { ...SCREEN, view }));
      return view.learn.aptitudes.every(({ label }) => texts[texts.lastIndexOf(label) + 1] === "0");
    };
    expect(DETAIL).toContain(
      `\n- ${samplesWhere(hasNoShare)}、育て方の 4 つの割合が、どれも「0」になります`,
    );

    expect(DETAIL).toContain(
      `。${samplesWhere(({ kind }) => kind === "executive")}、既存スタッフの受験なので、責任者だけが開けます`,
    );
    expect(DETAIL).toContain(`「⋮」の「${RESULT_LIST_TEXTS.menu.openNth(1)}」で開きます`);
  });

  it("(2) 比較: 比べる人を選び直した、合致度・評価・ポジションと人数", () => {
    const [four, excluded, , again, linked] = WHEN;
    expect(
      table(COMPARISON, [
        "いつ",
        "右上で選ぶ比較組織",
        "見本",
        "組織との合致度",
        "評価",
        "組織内のポジション",
      ]),
    ).toEqual([
      ...["01", "02", "03", "04"].map((key) => comparisonRow(four, ORGANIZATION, key)),
      ...["01", "02", "03", "04"].map((key) => comparisonRow(four, TEAM_Z, key)),
      comparisonRow(excluded, ORGANIZATION, "01"),
      comparisonRow(excluded, TEAM_Z, "01"),
      ...KEYS.map((key) => comparisonRow(again, ORGANIZATION, key)),
      comparisonRow(again, TEAM_Z, "03 の 2 回目"),
      comparisonRow(linked, ORGANIZATION, "01"),
      comparisonRow(linked, TEAM_Z, "01"),
    ]);
  });

  it("(2) 比較: 「01 を退職にしたあと」は「4 件を受けたあと」と同じ値。Zチームの値は、03 が再受験しても同じ。Zチームを選んだときの差の札は、2 人なら 01 が全部「+0.5」・02 が全部「-0.5」、01 の 1 人なら全部「0.0」", () => {
    const [four, excluded, left01, again, linked] = WHEN;
    for (const scope of [ORGANIZATION, TEAM_Z]) {
      for (const key of ["01", "02", "03", "04"]) {
        expect(comparisonRow(left01, scope, key).slice(1)).toEqual(
          comparisonRow(four, scope, key).slice(1),
        );
      }
    }
    for (const key of ["01", "02", "03", "04"]) {
      expect(comparisonRow(again, TEAM_Z, key).slice(1)).toEqual(
        comparisonRow(four, TEAM_Z, key).slice(1),
      );
    }
    /** 「01 は全部「+0.5」」の形（16 行の差の札が、どれも同じでなければ落ちる） */
    const badges = (when: When, key: string): string => {
      const diffs = new Set(
        traitRows(sampleOf(key), compared(when, key, TEAM_Z)).map((r) => r.diff),
      );
      expect(diffs.size, key).toBe(1);
      return `${key} は全部「${[...diffs].join()}」`;
    };
    expect(COMPARISON).toContain(
      `「Zチーム（2人）」を選ぶと、16の特性の一覧の右端の札は、${badges(four, "01")}、${badges(four, "02")}になります`,
    );
    for (const when of [excluded, linked]) {
      expect(COMPARISON).toContain(`「Zチーム（1人）」のときは、${badges(when, "01")}になります`);
    }
  });

  it("(3) 類似分析: 01 の結果で開いた一覧の、相手と類似度と並び。順位は上から 1 位、札はどれも「類似 高」", () => {
    expect(table(SIMILARITY, ["いつ", "責任者の画面", "管理者の画面"])).toEqual(
      WHEN.map((when) => [when, similarCell(when, "owner"), similarCell(when, "admin")]),
    );
    for (const when of WHEN) {
      for (const role of ["owner", "admin"] as const) {
        const ranking = similarRanking(when, role);
        expect(ranking.map(({ rank }) => rank)).toEqual(ranking.map((_, i) => `${i + 1}位`));
        expect(new Set(ranking.map(({ zone }) => zone))).toEqual(new Set(["類似 高"]));
      }
    }
  });

  it("(4) 時点ごとの人数: 責任者の画面", () => {
    expect(table(PEOPLE, ["画面", "見る所", ...WHEN])).toEqual(peopleTable("owner", WHEN));
  });

  it("(4) 時点ごとの人数: 管理者の画面。再受験と組み合わせのあとも、「01 を退職にしたあと」と同じ", () => {
    const [four, excluded, left01, again, linked] = WHEN;
    const whens = [four, excluded, left01];
    expect(table(PEOPLE, ["画面", "見る所", ...whens])).toEqual(peopleTable("admin", whens));
    for (const when of [again, linked]) {
      expect(peopleCells(when, "admin"), when).toEqual(peopleCells(left01, "admin"));
    }
  });
});
