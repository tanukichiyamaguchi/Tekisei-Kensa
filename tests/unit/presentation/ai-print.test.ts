// （ID なし）AI 解説の領域の印刷の形（11-6 §2.12・§3.9 の AiArea の variant="print"）。11-5 の印刷用ページが、全画面の PDF だけ、
// loadPrintAiArea の PrintAiArea（表示中のタブの 1 種類だけのデータ。§3.7.8）から描く形を、renderToStaticMarkup で静的な HTML に描いて
// 確かめる（DOM のライブラリは足さない。ai-components.test.ts と同じ作り）。印刷用ページには通知（Toast）の Provider が無いので、
// 印刷の形は通知の Provider で包まずに描く（画面の形のパネルは通知を使うフックを呼び、Provider の外では例外になる）。
// 確かめること: 根 section#ai の data-variant="print" と inert（押せない）、タブの行（出せるタブ。表示中のタブが選ばれた見た目）、
// 表示中のタブのパネルだけを描くこと、読み上げの要素（生成中の role=status・失敗の枠の role=alert・経年比較の通知の領域）が無いこと、
// 採用向けと育成・定着のパネルが、同じ状態の画面の形（通知の Provider で包んで描く）から読み上げの要素を除いた形と同じこと、経年比較の
// スコア比較の変化なしの初めの値（initialFlat）、AI の出力と氏名を文字として描くこと（K-31 ⑤）。経年比較のパネルの中身（状態ごとの
// 部品）は longitudinal-components.test.ts（M7-keinen-12 の印刷の形）。PDF に写ること（表示中のタブ・変化なし）は E2E（M7-ai-43）。
// next/navigation の useRouter は差し替える（経年比較の受験回の切り替えなどが読む）。見本の出力と氏名は架空の値
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));

import { validLongitudinalOutput, validTrainingOutput } from "../ai/helpers";

import { AiArea } from "@/components/admin/result/ai/AiArea";
import { AiTabs } from "@/components/admin/result/ai/AiTabs";
import { RecruitmentPanel } from "@/components/admin/result/ai/RecruitmentPanel";
import { TrainingPanel } from "@/components/admin/result/ai/TrainingPanel";
import { ToastProvider } from "@/components/ui/Toast";
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import type { AiAnalysisOutput } from "@/lib/ai/types";
import {
  TRAINING_CONTEXT_KEYS,
  type TrainingContext,
  type TrainingContextKey,
} from "@/lib/masters/training-context";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import { COMPATIBILITY_KEYS, RISK_KEYS, SOCIAL_STYLE_KEYS, TRAIT_KEYS } from "@/lib/scoring/types";
import type {
  LongitudinalAiDto,
  LongitudinalExamDto,
  RecruitmentAiDto,
  TrainingAiDto,
} from "@/lib/services/dto/ai";
import type { PrintAiArea, PrintAiPanel } from "@/lib/services/print-data";

// ---- HTML を読む補助（ai-components.test.ts と同じ形）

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

/** 開きタグをすべて（要素名で） */
const tagsOf = (html: string, name: string): string[] =>
  html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
const attr = (tag: string, name: string): string | undefined =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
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
/** 子の要素の開きタグの class を上から（直下だけ。class の無い要素は <要素の名前>） */
const childClasses = (element: string): string[] =>
  childElements(element).map((child) => attr(openTag(child), "class") ?? `<${tagName(child)}>`);
/** タブ（role=tab のボタン）の開きタグ */
const tabsOf = (html: string): string[] =>
  tagsOf(html, "button").filter((tag) => attr(tag, "role") === "tab");
/** 読み上げの要素（role=status・role=alert・aria-live）の数 */
const liveCount = (html: string): number =>
  (html.match(/\srole="(?:status|alert)"|\saria-live="/g) ?? []).length;
/** 画面の形から読み上げの要素（生成中の role=status・失敗の枠の role=alert）を除いた形 */
const withoutLiveRoles = (html: string): string =>
  html.replaceAll(' role="status"', "").replaceAll(' role="alert"', "");

const render = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(component, props));
/** 通知（Toast）の Provider で包んで描く（画面の形のパネル。11-6 のフックが useToast を使う） */
const renderInToast = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(ToastProvider, { children: createElement(component, props) }));

const noop = () => undefined;

// ---- 見本（架空の値）

const ALL_TABS: readonly AiAnalysisKind[] = ["recruitment", "training", "longitudinal"];

/** 採用向けの出力（形はスタブの出力と同じ） */
const OUTPUT: AiAnalysisOutput = {
  summary: "見本 花子さんは、確認用の見本の人物です。",
  verdict: { sokusenryoku: "中", teichaku_risk: "低い", sougou: "要検討" },
  strengths: ["見本の強みの 1 件目です。", "見本の強みの 2 件目です。"],
  cautions: ["見本の注意点の 1 件目です。", "見本の注意点の 2 件目です。"],
  questions: [
    { q: "見本の面接質問の 1 件目です。", intent: "見本の見極めたいことの 1 件目です。" },
    { q: "見本の面接質問の 2 件目です。", intent: "見本の見極めたいことの 2 件目です。" },
    { q: "見本の面接質問の 3 件目です。", intent: "見本の見極めたいことの 3 件目です。" },
  ],
  retention: {
    levers: [
      { label: "関わり方", text: "見本の関わり方の説明です。" },
      { label: "任せ方", text: "見本の任せ方の説明です。" },
      { label: "認め方", text: "見本の認め方の説明です。" },
      { label: "伸ばし方", text: "見本の伸ばし方の説明です。" },
    ],
    sign: "見本の辞めそうなサインです。",
    action: "見本の引き止めの一手です。",
  },
};

const CONTEXT: TrainingContext = {
  tenure: "year_2",
  evaluation: "meets",
  expectedRole: "trainer",
  recentState: "low_energy",
  relationship: "specific_mismatch",
  wish: "skill_up",
  changeSinceJoining: "unchanged",
  concern: "few_reports",
};

const STARTED_AT = "2026-11-19T00:00:00.000Z";

/** 採用向けの状態（既定は生成前・有効） */
const recruitment = (overrides: Partial<RecruitmentAiDto> = {}): RecruitmentAiDto => ({
  status: "not_generated",
  startedAt: null,
  error: null,
  enabled: true,
  latest: null,
  ...overrides,
});
const RECRUITMENT_COMPLETED = recruitment({
  status: "completed",
  latest: {
    aiAnalysisId: "analysis-r1",
    provider: "stub",
    model: "claude-opus-5",
    promptVersion: "recruitment-v1",
    generatedAt: STARTED_AT,
    reliability: 80,
    output: OUTPUT,
  },
});

/** 育成・定着の状態（既定は生成前・有効・8 項目なし） */
const training = (overrides: Partial<TrainingAiDto> = {}): TrainingAiDto => ({
  status: "not_generated",
  startedAt: null,
  error: null,
  enabled: true,
  context: null,
  latest: null,
  ...overrides,
});
const TRAINING_COMPLETED = training({
  status: "completed",
  context: CONTEXT,
  latest: {
    aiAnalysisId: "analysis-t1",
    provider: "stub",
    model: "claude-opus-5",
    promptVersion: "training-v1",
    generatedAt: STARTED_AT,
    reliability: 80,
    output: validTrainingOutput(),
  },
});

/** Asia/Tokyo（UTC+9）の年月日の正午の ISO 8601 */
const tokyo = (y: number, m: number, d: number): string =>
  new Date(Date.UTC(y, m - 1, d, 3)).toISOString();
const allOf = <K extends string>(keys: readonly K[], value: number) =>
  Object.fromEntries(keys.map((key) => [key, value])) as Record<K, number>;

/** 経年比較の応答の 1 回分の受験 */
const exam = (overrides: Partial<LongitudinalExamDto> = {}): LongitudinalExamDto => ({
  resultId: "result-now",
  submittedAt: tokyo(2026, 10, 20),
  reliability: 80,
  occupationLabel: "アイリスト",
  respondentName: "見本 花子",
  scores: {
    traits: allOf(TRAIT_KEYS, 15),
    risks: allOf(RISK_KEYS, 50),
    compatibility: allOf(COMPATIBILITY_KEYS, 50),
    socialStyles: allOf(SOCIAL_STYLE_KEYS, 15),
  },
  ...overrides,
});
const PREVIOUS = exam({ resultId: "result-prev", submittedAt: tokyo(2025, 10, 3) });

/** 経年比較の応答（印刷の形の links。再受験リンクは null。既定は前回なし・生成前・有効でない = ロック画面） */
const longitudinal = (overrides: Partial<LongitudinalAiDto> = {}): LongitudinalAiDto => ({
  status: "not_generated",
  startedAt: null,
  error: null,
  enabled: false,
  access: "visible",
  current: exam(),
  previous: null,
  next: null,
  links: {
    exams: [{ resultId: "result-now", submittedAt: tokyo(2026, 10, 20) }],
    nextResultId: null,
    reexamLink: null,
    generatedAt: tokyo(2026, 11, 5),
  },
  latest: null,
  ...overrides,
});
const LONGITUDINAL_REPORT = longitudinal({
  status: "completed",
  enabled: true,
  previous: PREVIOUS,
  links: {
    exams: [
      { resultId: "result-prev", submittedAt: PREVIOUS.submittedAt },
      { resultId: "result-now", submittedAt: tokyo(2026, 10, 20) },
    ],
    nextResultId: null,
    reexamLink: null,
    generatedAt: tokyo(2026, 11, 5),
  },
  latest: {
    aiAnalysisId: "analysis-k1",
    provider: "stub",
    model: "claude-opus-5",
    promptVersion: "longitudinal-v1",
    generatedAt: STARTED_AT,
    reliability: 80,
    output: validLongitudinalOutput(),
    previousResultId: "result-prev",
    trainingContext: null,
    usedTrainingAction: false,
  },
});

/** 印刷の AI 解説の領域（表示中のタブはパネルの種類） */
const printOf = (
  panel: PrintAiPanel,
  visibleTabs: readonly AiAnalysisKind[] = ALL_TABS,
): PrintAiArea => ({ visibleTabs, activeTab: panel.kind, panel });

/** 印刷の形の領域（通知の Provider で包まない） */
const printArea = (print: PrintAiArea, initialFlat = false): string =>
  render(AiArea, { variant: "print", resultId: "result-now", print, initialFlat });

/** 種類と状態の組（印刷の形を描く見本の一覧） */
const CASES: readonly { readonly name: string; readonly panel: PrintAiPanel }[] = [
  { name: "採用向け 生成前", panel: { kind: "recruitment", state: recruitment() } },
  {
    name: "採用向け 生成中",
    panel: {
      kind: "recruitment",
      state: recruitment({ status: "generating", startedAt: STARTED_AT }),
    },
  },
  {
    name: "採用向け 失敗",
    panel: { kind: "recruitment", state: recruitment({ status: "failed", error: "invalid_json" }) },
  },
  { name: "採用向け 生成済み", panel: { kind: "recruitment", state: RECRUITMENT_COMPLETED } },
  {
    name: "育成・定着 生成前（有効でない）",
    panel: { kind: "training", state: training({ enabled: false }) },
  },
  { name: "育成・定着 生成前（有効）", panel: { kind: "training", state: training() } },
  {
    name: "育成・定着 生成中",
    panel: { kind: "training", state: training({ status: "generating", startedAt: STARTED_AT }) },
  },
  {
    name: "育成・定着 失敗",
    panel: {
      kind: "training",
      state: training({ status: "failed", error: "invalid_json", context: CONTEXT }),
    },
  },
  { name: "育成・定着 生成済み", panel: { kind: "training", state: TRAINING_COMPLETED } },
  { name: "経年比較 ロック画面", panel: { kind: "longitudinal", state: longitudinal() } },
  {
    name: "経年比較 作成中",
    panel: {
      kind: "longitudinal",
      state: longitudinal({ status: "generating", enabled: true, previous: PREVIOUS }),
    },
  },
  {
    name: "経年比較 確認画面（失敗）",
    panel: {
      kind: "longitudinal",
      state: longitudinal({
        status: "failed",
        error: "invalid_json",
        enabled: true,
        previous: PREVIOUS,
      }),
    },
  },
  { name: "経年比較 レポート", panel: { kind: "longitudinal", state: LONGITUDINAL_REPORT } },
];

/** 画面の形のパネル（同じ状態。通知の Provider で包み、選んでいるタブとして描く） */
function screenPanelOf(panel: PrintAiPanel): string {
  switch (panel.kind) {
    case "recruitment":
      return elementOf(
        renderInToast(RecruitmentPanel, {
          resultId: "result-now",
          initial: panel.state,
          selected: true,
          focusTab: noop,
        }),
        'id="ai-panel-recruitment"',
      );
    case "training":
      return elementOf(
        renderInToast(TrainingPanel, {
          resultId: "result-now",
          initial: panel.state,
          selected: true,
          focusTab: noop,
        }),
        'id="ai-panel-training"',
      );
    case "longitudinal":
      throw new Error("経年比較のパネルの中身は longitudinal-components.test.ts で確かめる");
  }
}

// ---- 領域の根とタブの行

describe("（ID なし）AI 解説の領域の印刷の形: 根とタブの行（11-6 §2.12）", () => {
  it("根: section#ai（読み上げの名前「AI解説」）に data-variant=print と inert。子はタブの行と、表示中のタブのパネルの 2 つだけ", () => {
    for (const { name, panel } of CASES) {
      const html = printArea(printOf(panel));
      expect(openTag(html), name).toBe(
        '<section id="ai" aria-label="AI解説" data-variant="print" inert="">',
      );
      const children = childElements(html);
      expect(children, name).toHaveLength(2);
      expect(attr(openTag(children[0]!), "class"), name).toBe("ai-tabs");
      expect(attr(openTag(children[1]!), "id"), name).toBe(`ai-panel-${panel.kind}`);
    }
  });

  it("通知（Toast）の Provider の外で描ける（例外を投げない）。同じ状態の画面の形のパネルは、Provider の外では例外になる", () => {
    for (const { name, panel } of CASES) {
      expect(() => printArea(printOf(panel)), name).not.toThrow();
    }
    expect(() =>
      render(RecruitmentPanel, {
        resultId: "result-now",
        initial: recruitment(),
        selected: true,
        focusTab: noop,
      }),
    ).toThrow("ToastProvider");
  });

  it("タブの行: 出せるタブを visibleTabs の順に、画面の形と同じ id・class・文字・aria-selected・tabIndex で描く。表示中のタブだけが選ばれた見た目（aria-selected=true・tabIndex 0）。aria-controls は表示中のタブ（描いたパネル）だけに付ける", () => {
    for (const active of ALL_TABS) {
      const panel = CASES.find((c) => c.panel.kind === active)!.panel;
      const html = printArea(printOf(panel));
      const tabs = tabsOf(html);
      expect(
        tabs.map((tag) => [
          attr(tag, "id"),
          attr(tag, "class"),
          attr(tag, "aria-selected"),
          attr(tag, "tabindex"),
          attr(tag, "aria-controls"),
        ]),
        active,
      ).toEqual(
        ALL_TABS.map((kind) => [
          `ai-tab-${kind}`,
          "ai-tab",
          kind === active ? "true" : "false",
          kind === active ? "0" : "-1",
          kind === active ? `ai-panel-${kind}` : undefined,
        ]),
      );
      // 画面の形のタブの行から、描かないパネルを指す aria-controls を除いた形と同じ（文字・sparkles・読み上げの名前も同じ）
      const screen = render(AiTabs, {
        tabs: ALL_TABS,
        selected: active,
        onSelect: noop,
        tabRefs: { current: {} },
      });
      expect(elementOf(html, 'class="ai-tabs"'), active).toBe(
        screen.replace(/ aria-controls="ai-panel-(\w+)"/g, (whole, kind: string) =>
          kind === active ? whole : "",
        ),
      );
    }
  });

  it("責任者の受験（visibleTabs が経年比較だけ）: タブは経年比較の 1 つで選ばれた見た目。パネルは経年比較だけ", () => {
    const html = printArea(
      printOf({ kind: "longitudinal", state: longitudinal() }, ["longitudinal"]),
    );
    expect(
      tabsOf(html).map((tag) => [
        attr(tag, "id"),
        attr(tag, "aria-selected"),
        attr(tag, "tabindex"),
      ]),
    ).toEqual([["ai-tab-longitudinal", "true", "0"]]);
    expect(textOf(elementOf(html, 'class="ai-tabs"'))).toBe("経年比較AI解説");
    expect(html.match(/id="ai-panel-[a-z]+"/g)).toEqual(['id="ai-panel-longitudinal"']);
  });

  it("表示中のタブのパネルだけを描く: どの種類を表示していても、ほかのタブのパネル（ai-panel-*）は無く、パネルに hidden は無い", () => {
    for (const { name, panel } of CASES) {
      const html = printArea(printOf(panel));
      expect(html.match(/id="ai-panel-[a-z]+"/g), name).toEqual([`id="ai-panel-${panel.kind}"`]);
      const tag = openTag(elementOf(html, `id="ai-panel-${panel.kind}"`));
      expect(attr(tag, "role"), name).toBe("tabpanel");
      expect(attr(tag, "aria-labelledby"), name).toBe(`ai-tab-${panel.kind}`);
      expect(attr(tag, "hidden"), name).toBeUndefined();
    }
  });

  it("読み上げの要素を置かない: どの種類・状態の印刷の形にも role=status・role=alert・aria-live が無い（同じ状態の画面の形の生成中・失敗にはある）", () => {
    for (const { name, panel } of CASES) {
      expect(liveCount(printArea(printOf(panel))), name).toBe(0);
    }
    for (const { name, panel } of CASES.filter(
      (c) => c.panel.kind !== "longitudinal" && /生成中|失敗/.test(c.name),
    )) {
      expect(liveCount(screenPanelOf(panel)), name).toBe(1);
    }
  });
});

// ---- 採用向け・育成・定着のパネル

describe("（ID なし）AI 解説の領域の印刷の形: 採用向け・育成・定着のパネル（11-6 §2.12・§2.3.5 の表）", () => {
  it("採用向け・育成・定着のパネルは、どの状態でも、同じ状態の画面の形（選んでいるタブ）から読み上げの要素（生成中の role=status・失敗の枠の role=alert）を除いた形と同じ", () => {
    for (const { name, panel } of CASES.filter((c) => c.panel.kind !== "longitudinal")) {
      const print = elementOf(printArea(printOf(panel)), `id="ai-panel-${panel.kind}"`);
      expect(print, name).toBe(withoutLiveRoles(screenPanelOf(panel)));
    }
  });

  it("採用向けの生成中: 案内と生成中の表示（.ai-loading）があり、生成中のカードに role=status が無い。生成ボタンは無い", () => {
    const html = printArea(
      printOf({
        kind: "recruitment",
        state: recruitment({ status: "generating", startedAt: STARTED_AT }),
      }),
    );
    const panel = elementOf(html, 'id="ai-panel-recruitment"');
    expect(attr(openTag(panel), "data-status")).toBe("generating");
    expect(childClasses(panel)).toEqual(["ai-start", "ai-loading"]);
    expect(openTag(elementOf(panel, 'class="ai-load-card"'))).toBe('<div class="ai-load-card">');
    expect(textOf(elementOf(panel, 'class="ttl"'))).toBe("AIが解説を作成しています");
    expect(panel).not.toContain("ai-gen-btn");
  });

  it("採用向けの失敗: 失敗の枠（.ai-fail。T-18 に続けた理由の文）に role=alert が無い。続けて生成ボタン（有効なので disabled なし）", () => {
    const html = printArea(
      printOf({
        kind: "recruitment",
        state: recruitment({ status: "failed", error: "invalid_json" }),
      }),
    );
    const start = elementOf(html, 'class="ai-start"');
    expect(childClasses(start)).toEqual(["ai-intro", "ai-fail", "ai-gen-btn"]);
    expect(openTag(elementOf(start, 'class="ai-fail"'))).toBe('<div class="ai-fail">');
    expect(textOf(elementOf(start, 'class="ai-fail"'))).toBe(
      "AI解説の生成に失敗しました。AI の応答を解釈できませんでした。再試行してください",
    );
    expect(attr(openTag(elementOf(start, "<button")), "disabled")).toBeUndefined();
  });

  it("採用向けの生成済み: 採用向けの表示（RecruitmentView）だけで、見出し帯と出力の文がある。生成の入口（案内・生成ボタン）は無い", () => {
    const panel = elementOf(
      printArea(printOf({ kind: "recruitment", state: RECRUITMENT_COMPLETED })),
      'id="ai-panel-recruitment"',
    );
    expect(childClasses(panel)).toEqual(["ai-rec"]);
    expect(textOf(elementOf(panel, "<h2"))).toBe("AI 採用・育成アドバイザー");
    expect(textOf(panel)).toContain(OUTPUT.summary);
    expect(textOf(panel)).toContain(OUTPUT.retention.action);
  });

  it("育成・定着の生成前: 8 つの選択欄が未選択の表示（is-placeholder）で、画面と同じく選べる形（disabled なし。押せないのは根の inert）。有効でなければ生成ボタンが disabled で「この AI 解説は準備中です。」、有効なら押せる見た目で注記は無い", () => {
    const off = elementOf(
      printArea(printOf({ kind: "training", state: training({ enabled: false }) })),
      'class="ai-start ai-start--training"',
    );
    expect(childClasses(off)).toEqual([
      "ai-intro ai-intro--training",
      "ai-ctx",
      "ai-gen-btn",
      "ai-note",
    ]);
    const selects = tagsOf(off, "select");
    expect(selects).toHaveLength(8);
    expect(selects.map((tag) => attr(tag, "class"))).toEqual(Array(8).fill("is-placeholder"));
    expect(selects.map((tag) => attr(tag, "disabled"))).toEqual(Array(8).fill(undefined));
    expect(off).not.toContain("aria-invalid");
    expect(attr(openTag(elementOf(off, "<button")), "disabled")).toBe("");
    expect(textOf(elementOf(off, 'class="ai-note"'))).toBe("この AI 解説は準備中です。");

    const on = elementOf(
      printArea(printOf({ kind: "training", state: training() })),
      'class="ai-start ai-start--training"',
    );
    expect(childClasses(on)).toEqual(["ai-intro ai-intro--training", "ai-ctx", "ai-gen-btn"]);
    expect(attr(openTag(elementOf(on, "<button")), "disabled")).toBeUndefined();
  });

  it("育成・定着の生成中: 8 項目は選べない形で、その下に生成中の表示（role=status なし）。失敗: 8 項目（保存した値）→ 失敗の枠（role=alert なし）→ 生成ボタン", () => {
    const generating = elementOf(
      printArea(
        printOf({
          kind: "training",
          state: training({ status: "generating", startedAt: STARTED_AT }),
        }),
      ),
      'id="ai-panel-training"',
    );
    expect(childClasses(generating)).toEqual(["ai-start ai-start--training", "ai-loading"]);
    expect(tagsOf(generating, "select").map((tag) => attr(tag, "disabled"))).toEqual(
      Array(8).fill(""),
    );
    expect(openTag(elementOf(generating, 'class="ai-load-card"'))).toBe(
      '<div class="ai-load-card">',
    );

    const failed = elementOf(
      printArea(
        printOf({
          kind: "training",
          state: training({ status: "failed", error: "invalid_json", context: CONTEXT }),
        }),
      ),
      'class="ai-start ai-start--training"',
    );
    expect(childClasses(failed)).toEqual([
      "ai-intro ai-intro--training",
      "ai-ctx",
      "ai-fail",
      "ai-gen-btn",
    ]);
    expect(openTag(elementOf(failed, 'class="ai-fail"'))).toBe('<div class="ai-fail">');
    for (const key of TRAINING_CONTEXT_KEYS) {
      expect(selectedOf(failed, key), key).toEqual([CONTEXT[key]]);
    }
  });

  it("育成・定着の生成済み: 生成の入口は 8 項目だけ（保存した値で選べない形）で、その下に育成・定着の表示。案内と生成ボタンは無い", () => {
    const panel = elementOf(
      printArea(printOf({ kind: "training", state: TRAINING_COMPLETED })),
      'id="ai-panel-training"',
    );
    expect(childClasses(panel)).toEqual(["ai-start ai-start--training", "ai-ik"]);
    const start = elementOf(panel, 'class="ai-start ai-start--training"');
    expect(childClasses(start)).toEqual(["ai-ctx"]);
    expect(tagsOf(start, "select").map((tag) => attr(tag, "disabled"))).toEqual(Array(8).fill(""));
    for (const key of TRAINING_CONTEXT_KEYS) {
      expect(selectedOf(start, key), key).toEqual([CONTEXT[key]]);
    }
    expect(panel).not.toContain("ai-gen-btn");
  });
});

/** 選択欄（id ai-ctx-{キー}）で選ばれている選択肢の値 */
function selectedOf(html: string, key: TrainingContextKey): string[] {
  const select = elementOf(html, `id="ai-ctx-${key}"`);
  return tagsOf(select, "option")
    .filter((tag) => /\sselected=""/.test(tag))
    .map((tag) => attr(tag, "value") ?? "");
}

// ---- 経年比較のパネル

describe("（ID なし）AI 解説の領域の印刷の形: 経年比較のパネル（11-6 §2.12・11-7 §2.16）", () => {
  it("画面と同じパネルの枠（div.ai-panel.ai-panel--longitudinal。role=tabpanel・aria-labelledby=ai-tab-longitudinal。hidden なし）の中に、経年比較のパネルの印刷の形（根 div.kh に data-variant=print と inert）だけ。通知の領域（div.sr）は無い（レポートの数値の読み上げ用の見えない文字 span.sr は通知の領域ではない）", () => {
    for (const { name, panel } of CASES.filter((c) => c.panel.kind === "longitudinal")) {
      const frame = elementOf(printArea(printOf(panel)), 'id="ai-panel-longitudinal"');
      expect(openTag(frame), name).toBe(
        '<div class="ai-panel ai-panel--longitudinal" id="ai-panel-longitudinal" role="tabpanel" aria-labelledby="ai-tab-longitudinal">',
      );
      expect(childClasses(frame), name).toEqual(["kh"]);
      const root = openTag(childElements(frame)[0]!);
      expect(attr(root, "data-variant"), name).toBe("print");
      expect(attr(root, "inert"), name).toBe("");
      expect(
        tagsOf(frame, "div").filter((tag) => attr(tag, "class") === "sr"),
        name,
      ).toEqual([]);
    }
  });

  it("状態は渡された応答のまま: ロック画面・作成中（role=status なし）・確認画面（エラーの枠は状態による文で role=alert なし）・レポート", () => {
    const screens = CASES.filter((c) => c.panel.kind === "longitudinal").map(({ panel }) =>
      attr(openTag(elementOf(printArea(printOf(panel)), 'class="kh"')), "data-screen"),
    );
    expect(screens).toEqual(["lock", "generating", "ready", "report"]);
    const ready = printArea(
      printOf(CASES.find((c) => c.name === "経年比較 確認画面（失敗）")!.panel),
    );
    expect(openTag(elementOf(ready, 'class="err"'))).toBe('<div class="err">');
    expect(textOf(elementOf(ready, 'class="err"'))).toBe(
      "さきほどの作成に失敗しました。もう一度お試しください。",
    );
  });

  it("レポート: スコア比較の変化なしの初めの値は initialFlat（真なら #kh-cmp に show-flat、切り替えのボタンは aria-expanded=true。偽なら無い）。名字の置き換えは応答の current.respondentName", () => {
    const panel: PrintAiPanel = { kind: "longitudinal", state: LONGITUDINAL_REPORT };
    const flatOf = (html: string) => [
      openTag(elementOf(html, 'id="kh-cmp"')),
      attr(openTag(elementOf(html, 'class="tgl"')), "aria-expanded"),
    ];
    expect(flatOf(printArea(printOf(panel), true))).toEqual([
      '<div id="kh-cmp" class="show-flat">',
      "true",
    ]);
    expect(flatOf(printArea(printOf(panel), false))).toEqual(['<div id="kh-cmp">', "false"]);
    expect(textOf(elementOf(printArea(printOf(panel)), 'class="rp-head"'))).toContain(
      LONGITUDINAL_REPORT.latest!.output.headline.replaceAll("{氏名}", "見本"),
    );
  });
});

// ---- 安全な表示

describe("（ID なし）AI 解説の領域の印刷の形: 安全な表示（K-31 ⑤。11-6 §2.11）", () => {
  it("AI の出力と氏名のタグや & は、文字として逃がして描く（タグにならない）", () => {
    const evil = "<img src=x onerror=alert(1)> & <b>x</b>";
    const rec = printArea(
      printOf({
        kind: "recruitment",
        state: recruitment({
          status: "completed",
          latest: { ...RECRUITMENT_COMPLETED.latest!, output: { ...OUTPUT, summary: evil } },
        }),
      }),
    );
    expect(rec).not.toContain("<img");
    expect(rec).not.toContain("<b>x</b>");
    expect(textOf(rec)).toContain(evil);
    const lock = printArea(
      printOf({
        kind: "longitudinal",
        state: longitudinal({ current: exam({ respondentName: evil }) }),
      }),
    );
    expect(lock).not.toContain("<img");
    expect(lock).not.toContain("<b>x</b>");
  });

  it("文言は AI_TEXTS のまま（領域の読み上げの名前・タブの文字）", () => {
    const html = printArea(printOf({ kind: "recruitment", state: recruitment() }));
    expect(attr(openTag(html), "aria-label")).toBe(AI_TEXTS.area.label);
    expect(attr(openTag(elementOf(html, 'class="ai-tabs"')), "aria-label")).toBe(
      AI_TEXTS.area.tabsLabel,
    );
    expect(tabsOf(html).map((tag) => attr(tag, "id"))).toEqual(
      ALL_TABS.map((kind) => `ai-tab-${kind}`),
    );
    expect(ALL_TABS.map((kind) => textOf(elementOf(html, `id="ai-tab-${kind}"`)))).toEqual(
      ALL_TABS.map((kind) => AI_TEXTS.tabs[kind]),
    );
  });
});
