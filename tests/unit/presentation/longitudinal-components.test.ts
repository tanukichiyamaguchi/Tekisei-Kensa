// M7-keinen-12（11-7 §5.1）: 経年比較のタブの 11-7 の部品（ロック画面・専用リンク画面・組み合わせ画面・確認画面・受験回の切り替え・
// 1 年経過の帯・経年比較のパネルの画面の形と印刷の形）と、パネルが描く 11-6 の作成中（LongitudinalGenerating）を renderToStaticMarkup で
// 静的な HTML に描いて確かめる（DOM のライブラリは足さない。ai-components.test.ts と同じ作り）。描いた直後の形だけを見る（押したときの
// 動き・候補の読み込み・焦点・先頭まで戻す・通知の領域に文が入ること・1 年経過の帯からの依頼・作成の要求と失敗の文の出し分けの動きは
// E2E の M7-keinen-40〜44・47 と 11-6 の M7-ai-41・42）。組み合わせ画面とパネルは、状態を props で受ける描画の部品
// （LongitudinalPickView・LongitudinalPanelView）でも描き、候補を読み込んだ後の形と操作の画面（状態 3）、確認画面のエラーの枠を確かめる。
// 見えない通知の領域は、.sr で role=status の要素だけを数える（作成中のカードの role=status と、レポートの数値の読み上げ用の見えない文字
// span.sr は通知の領域ではない。11-6 §2.6.6・§2.6.7）。レポートの中身は longitudinal-report.test.ts（M7-ai-41 の描画の分）。
// M7-ai-38・40 の描画の分: AI 解説の領域（AiArea）の 3 つのタブと経年比較のパネルの枠（11-6 §2.1・§2.2）。
// ID の無い分: 1 年経過の帯の SVG の形（§2.9 の値と照らす）、決定の失敗の分け方（linkFailureOf。§2.10.4）、先頭まで戻す
// （scrollPanelIntoView。§2.14）、文字を React の文字として描くこと（K-31 ⑤。§2.13）、AiArea がレポートの変化なしの初めの値を画面の
// 状態（aiKeinenFlat。11-6 §3.7.6）から渡すこと（画面の状態の Provider で包んで描く）。
// next/navigation の useRouter は差し替える（受験回の切り替えなどの押したときにページを移る）。見本の氏名と ID は架空の値
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));

import { validLongitudinalOutput } from "../ai/helpers";

import { AiArea } from "@/components/admin/result/ai/AiArea";
import { LongitudinalGenerating } from "@/components/admin/result/ai/LongitudinalGenerating";
import { ExamSwitcher } from "@/components/admin/result/longitudinal/ExamSwitcher";
import { LongitudinalLock } from "@/components/admin/result/longitudinal/LongitudinalLock";
import {
  LongitudinalPanel,
  LongitudinalPanelView,
  scrollPanelIntoView,
  type LongitudinalPanelActions,
} from "@/components/admin/result/longitudinal/LongitudinalPanel";
import {
  LongitudinalPickView,
  linkFailureOf,
  type LongitudinalPickLoad,
} from "@/components/admin/result/longitudinal/LongitudinalPick";
import { LongitudinalReady } from "@/components/admin/result/longitudinal/LongitudinalReady";
import { LongitudinalRequest } from "@/components/admin/result/longitudinal/LongitudinalRequest";
import { OneYearBand } from "@/components/admin/result/longitudinal/OneYearBand";
import { ResultViewStateProvider } from "@/components/admin/result/ResultViewStateContext";
import { ToastProvider } from "@/components/ui/Toast";
import { nextLongitudinalLive } from "@/lib/presentation/ai-area";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";
import {
  decideLongitudinalScreen,
  type LongitudinalScreen,
} from "@/lib/presentation/longitudinal-view";
import { DEFAULT_RESULT_VIEW_STATE } from "@/lib/presentation/result-view-state";
import { COMPATIBILITY_KEYS, RISK_KEYS, SOCIAL_STYLE_KEYS, TRAIT_KEYS } from "@/lib/scoring/types";
import type { AiAreaDto, LongitudinalAiDto, LongitudinalExamDto } from "@/lib/services/dto/ai";
import type { LongitudinalCandidateDto } from "@/lib/services/dto/longitudinal";
import { AdminApiError } from "@/lib/utils/admin-api";

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-7_再受験と経年比較.md", import.meta.url),
  ),
  "utf8",
);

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
/** 属性の値（HTML の属性の名前は大文字と小文字を区別しないので、区別せずに探す。React は readOnly と出す） */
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
/** 子の要素の開きタグの class を上から（直下だけ。class の無い要素は <要素の名前>） */
const childClasses = (element: string): string[] =>
  childElements(element).map((child) => attr(openTag(child), "class") ?? `<${tagName(child)}>`);
/** marker の数 */
const countOf = (html: string, marker: string): number => html.split(marker).length - 1;
/** 見えない通知の領域（class が sr で role=status の要素。11-7 §2.14）の開きタグ */
const liveRegionsOf = (html: string): string[] =>
  [...tagsOf(html, "div"), ...tagsOf(html, "span")].filter(
    (tag) => attr(tag, "class") === "sr" && attr(tag, "role") === "status",
  );

const render = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(component, props));
/** 通知（Toast）の Provider で包んで描く（11-6 のフックが useToast を使う部品） */
const renderInToast = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(ToastProvider, { children: createElement(component, props) }));

// ---- 見本（架空の値）

/** Asia/Tokyo（UTC+9）の年月日と時刻の ISO 8601 */
function tokyo(y: number, m: number, d: number, h = 12, min = 0): string {
  return new Date(Date.UTC(y, m - 1, d, h - 9, min)).toISOString();
}

const allOf = <K extends string>(keys: readonly K[], value: number) =>
  Object.fromEntries(keys.map((key) => [key, value])) as Record<K, number>;

/** 応答の 1 回分の受験 */
function exam(overrides: Partial<LongitudinalExamDto> = {}): LongitudinalExamDto {
  return {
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
  };
}

const CURRENT = exam();
const PREVIOUS = exam({
  resultId: "result-prev",
  submittedAt: tokyo(2025, 10, 3),
  respondentName: "見本\u3000花子",
});
const NEXT_AT = tokyo(2027, 10, 25);
const REEXAM_LINK = "https://example.invalid/exam?q=Org-0001&p=executives&prev=result-now";

/** 生成済みのレポート（出力は架空の見本。11-6 §2.8.3 の形） */
const LATEST: NonNullable<LongitudinalAiDto["latest"]> = {
  aiAnalysisId: "analysis-1",
  provider: "stub",
  model: "claude-opus-5",
  promptVersion: "longitudinal-v1",
  generatedAt: "2026-10-21T00:00:00.000Z",
  reliability: 80,
  output: validLongitudinalOutput(),
  previousResultId: "result-prev",
  trainingContext: null,
  usedTrainingAction: false,
};

/** 経年比較の応答（既定は前回も次の受験も無い、生成前、有効でない） */
function dto(overrides: Partial<LongitudinalAiDto> = {}): LongitudinalAiDto {
  return {
    status: "not_generated",
    startedAt: null,
    error: null,
    enabled: false,
    access: "visible",
    current: CURRENT,
    previous: null,
    next: null,
    links: {
      exams: [{ resultId: CURRENT.resultId, submittedAt: CURRENT.submittedAt }],
      nextResultId: null,
      reexamLink: REEXAM_LINK,
      generatedAt: tokyo(2026, 11, 5),
    },
    latest: null,
    ...overrides,
  };
}

const EXAMS_3 = [
  { resultId: "result-prev", submittedAt: PREVIOUS.submittedAt },
  { resultId: "result-now", submittedAt: CURRENT.submittedAt },
  { resultId: "result-next", submittedAt: NEXT_AT },
];
const HIDDEN_LINKS = {
  exams: [],
  nextResultId: null,
  reexamLink: null,
  generatedAt: tokyo(2026, 11, 5),
};

/** 11-7 §2.4 の状態 1〜8（3 は操作の画面で、応答だけでは選ばれない。描画の部品で描く） */
const STATES: readonly {
  readonly name: string;
  readonly screen: LongitudinalScreen;
  readonly dto: LongitudinalAiDto;
}[] = [
  {
    name: "状態 1 表示制限（前回が既存スタッフ）",
    screen: "hidden",
    dto: dto({ access: "hidden", links: HIDDEN_LINKS }),
  },
  {
    name: "状態 2 作成中",
    screen: "generating",
    dto: dto({ status: "generating", previous: PREVIOUS }),
  },
  {
    name: "状態 4 レポート",
    screen: "report",
    dto: dto({ status: "completed", previous: PREVIOUS, latest: LATEST }),
  },
  {
    name: "状態 5 確認画面（途中の回）",
    screen: "ready",
    dto: dto({
      previous: PREVIOUS,
      next: { visible: true, submittedAt: NEXT_AT },
      links: {
        exams: EXAMS_3,
        nextResultId: "result-next",
        reexamLink: null,
        generatedAt: tokyo(2026, 11, 5),
      },
    }),
  },
  {
    name: "状態 6 新しい受験の案内",
    screen: "newer",
    dto: dto({
      next: { visible: true, submittedAt: NEXT_AT },
      links: {
        exams: EXAMS_3.slice(1),
        nextResultId: "result-next",
        reexamLink: null,
        generatedAt: tokyo(2026, 11, 5),
      },
    }),
  },
  {
    name: "状態 7 表示制限（次の受験が見えない）",
    screen: "hiddenNext",
    dto: dto({ next: { visible: false, submittedAt: null }, links: HIDDEN_LINKS }),
  },
  { name: "状態 8 ロック画面", screen: "lock", dto: dto() },
];

const noop = () => undefined;
const NO_ACTIONS: LongitudinalPanelActions = {
  onRequest: noop,
  onPick: noop,
  onBack: noop,
  onLinked: noop,
  announce: noop,
  onGenerate: noop,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---- ロック画面（§2.7）

describe("M7-keinen-12 LongitudinalLock（ロック画面。§2.7）", () => {
  const lock = (respondentName: string) =>
    render(LongitudinalLock, {
      respondentName,
      submittedAt: tokyo(2026, 10, 13),
      generatedAt: tokyo(2026, 11, 5),
      onRequest: noop,
      onPick: noop,
    });

  it("氏名「見本 花子」: 中央の箱の見出し h2（tabIndex -1）「前回の受験から、見本さんは」（改行）「どう変わったでしょうか？」、本文、✓ の箇条 3 行（ul.lock-list・role=list）、「再受験を依頼する」（.cta.amber）、補足（div.sub-note）、文字のリンク", () => {
    const html = lock("見本 花子");
    const box = elementOf(html, 'class="lock-box"');
    expect(childClasses(box)).toEqual(["<h2>", "<p>", "lock-list", "cta amber", "sub-note", "lk"]);
    const h2 = childElements(box)[0]!;
    expect(attr(openTag(h2), "tabindex")).toBe("-1");
    expect(h2).toContain("<br/>");
    expect(textOf(h2)).toBe("前回の受験から、見本さんはどう変わったでしょうか？");
    expect(textOf(childElements(box)[1]!)).toBe(
      "再受験の目安は2027年10月です。役割が変わった時などは、今すぐ依頼できます。",
    );
    const list = elementOf(box, 'class="lock-list"');
    expect(tagName(list)).toBe("ul");
    expect(attr(openTag(list), "role")).toBe("list");
    expect(childElements(list).map(textOf)).toEqual([...KH_TEXTS.lockMerits]);
    expect(childElements(list)).toHaveLength(3);
    const buttons = tagsOf(box, "button");
    expect(buttons.map((tag) => attr(tag, "type"))).toEqual(["button", "button"]);
    expect(textOf(elementOf(box, 'class="cta amber"'))).toBe("再受験を依頼する");
    expect(tagName(elementOf(box, 'class="sub-note"'))).toBe("div");
    expect(textOf(elementOf(box, 'class="lk"'))).toBe(
      "見本さんの過去の受験結果があれば、前回として選ぶ",
    );
  });

  it("ぼかした見本 .lock-prev は aria-hidden=true で、.lock-cover と兄弟（.lock-wrap の直下）。見本の見出しには tabIndex が無い", () => {
    const html = lock("見本 花子");
    const wrap = elementOf(html, 'class="lock-wrap"');
    expect(childClasses(wrap)).toEqual(["lock-prev", "lock-cover"]);
    const preview = elementOf(wrap, 'class="lock-prev"');
    expect(attr(openTag(preview), "aria-hidden")).toBe("true");
    expect(tagsOf(preview, "h2").map((tag) => attr(tag, "tabindex"))).toEqual([undefined]);
    expect(textOf(preview)).toContain(KH_TEXTS.lockPreviewTitle);
  });

  it("氏名が空なら「この方」", () => {
    const html = lock("");
    expect(textOf(elementOf(html, "<h2 tabindex"))).toBe(
      "前回の受験から、この方はどう変わったでしょうか？",
    );
    expect(textOf(elementOf(html, 'class="lk"'))).toBe(
      "この方の過去の受験結果があれば、前回として選ぶ",
    );
  });
});

// ---- 専用リンク画面（§2.8）

describe("M7-keinen-12 LongitudinalRequest（専用リンク画面。§2.8）", () => {
  const request = (reexamLink: string | null) =>
    render(LongitudinalRequest, {
      respondentName: "見本 花子",
      reexamLink,
      onBack: noop,
      onPick: noop,
      announce: noop,
    });

  it("入力欄は読み取り専用・id kh-url・読み上げの名前「再受験用リンク」・値が再受験リンク。見出し h2（tabIndex -1）の中に札「受験待ち」", () => {
    const html = request(REEXAM_LINK);
    const inputs = tagsOf(html, "input");
    expect(inputs).toHaveLength(1);
    const input = inputs[0]!;
    expect(attr(input, "id")).toBe("kh-url");
    expect(attr(input, "class")).toBe("url");
    expect(attr(input, "type")).toBe("text");
    expect(attr(input, "readonly")).toBe("");
    expect(attr(input, "aria-label")).toBe("再受験用リンク");
    expect(textOf(attr(input, "value") ?? "")).toBe(REEXAM_LINK);
    const h2 = elementOf(html, "<h2");
    expect(attr(openTag(h2), "class")).toBe("ih-t");
    expect(attr(openTag(h2), "tabindex")).toBe("-1");
    expect(textOf(elementOf(h2, 'class="st-pill"'))).toBe("受験待ち");
    expect(textOf(h2)).toBe("見本さんに再受験を依頼する受験待ち");
    expect(textOf(elementOf(html, 'class="copy"'))).toBe("リンクをコピー");
    expect(textOf(elementOf(html, 'class="sub-note"'))).toBe(
      "このリンクをご本人に送ってください。",
    );
  });

  it("箇条（ul.facts・role=list）は 1 行で、画面のどこにも「費用」が無い", () => {
    const html = request(REEXAM_LINK);
    const facts = elementOf(html, 'class="facts"');
    expect(tagName(facts)).toBe("ul");
    expect(attr(openTag(facts), "role")).toBe("list");
    expect(childElements(facts).map(textOf)).toEqual([
      "受験が終わると、新しい受験結果のページで経年比較レポートを作成できます",
    ]);
    expect(textOf(html)).not.toContain("費用");
  });

  it("再受験リンクが null: 入力欄・コピーのボタン・補足が無く、エラーの文（.err。role=alert）", () => {
    const html = request(null);
    expect(tagsOf(html, "input")).toHaveLength(0);
    expect(html).not.toContain("copy-row");
    expect(html).not.toContain("このリンクをご本人に送ってください。");
    const err = elementOf(html, 'class="err"');
    expect(attr(openTag(err), "role")).toBe("alert");
    expect(textOf(err)).toBe("リンクを作成できませんでした。ページを再読み込みしてください。");
  });

  it("カードの外の点線の枠 .alt に、文字のリンクと「専用リンクを使わずに受けた場合に使います。」", () => {
    const alt = elementOf(request(REEXAM_LINK), 'class="alt"');
    expect(childClasses(alt)).toEqual(["lk", "<p>"]);
    expect(textOf(alt)).toBe(
      "見本さんの過去の受験結果があれば、前回として選ぶ専用リンクを使わずに受けた場合に使います。",
    );
  });
});

// ---- 組み合わせ画面（§2.10）

const CURRENT_AT = tokyo(2026, 10, 4, 14, 30);
const CANDIDATES: readonly LongitudinalCandidateDto[] = [
  {
    resultId: "result-a",
    name: "見本 花子",
    submittedAt: tokyo(2025, 10, 3, 10),
    later: false,
    sameName: true,
  },
  // 今回と東京で同じ日（2026-10-04 00:30）
  {
    resultId: "result-b",
    name: "別人 一郎",
    submittedAt: tokyo(2026, 10, 4, 0, 30),
    later: false,
    sameName: false,
  },
  { resultId: "result-c", name: "", submittedAt: tokyo(2026, 11, 1), later: true, sameName: false },
];

function pick(
  overrides: Partial<{
    load: LongitudinalPickLoad;
    query: string;
    selectedId: string | null;
    deciding: boolean;
    error: string | null;
    respondentName: string;
  }> = {},
): string {
  return render(LongitudinalPickView, {
    respondentName: "見本 花子",
    submittedAt: CURRENT_AT,
    load: { kind: "loaded", candidates: CANDIDATES },
    query: "",
    selectedId: null,
    deciding: false,
    error: null,
    onQuery: noop,
    onSelect: noop,
    onDecide: noop,
    onBack: noop,
    ...overrides,
  });
}

describe("M7-keinen-12 LongitudinalPick（組み合わせ画面。§2.10）", () => {
  it("読み込みの前: 見出し h2（tabIndex -1）・いま開いている結果（時刻なし）・検索欄・一覧（role=radiogroup・読み上げの名前）の中に「読み込んでいます…」。主ボタンは押せない", () => {
    const html = pick({ load: { kind: "loading" } });
    const card = elementOf(html, 'class="card"');
    expect(childClasses(card)).toEqual([
      "ih",
      "pk-here",
      "pk-find",
      "pk-list",
      "cta",
      "sub-note",
      "lk",
    ]);
    const h2 = elementOf(card, "<h2");
    expect(attr(openTag(h2), "tabindex")).toBe("-1");
    expect(textOf(h2)).toBe("見本さんの別の受験と組み合わせる");
    expect(textOf(elementOf(card, 'class="pk-here"'))).toBe(
      "いま開いている結果：見本 花子｜2026年10月4日 受験",
    );
    const input = tagsOf(card, "input")[0]!;
    expect(attr(input, "id")).toBe("kh-find");
    expect(attr(input, "class")).toBe("pk-find");
    expect(attr(input, "aria-label")).toBe("氏名で探す");
    expect(attr(input, "placeholder")).toBe("氏名で探す");
    const list = elementOf(card, 'class="pk-list"');
    expect(attr(openTag(list), "role")).toBe("radiogroup");
    expect(attr(openTag(list), "aria-label")).toBe("組み合わせる受験");
    expect(childClasses(list)).toEqual(["pk-0"]);
    expect(textOf(list)).toBe("読み込んでいます…");
    const cta = openTag(elementOf(card, 'class="cta"'));
    expect(attr(cta, "disabled")).toBe("");
    expect(textOf(elementOf(card, 'class="cta"'))).toBe("この組み合わせで決定する");
    expect(textOf(elementOf(card, 'class="sub-note"'))).toBe(
      "レポートを作成するまでは、選び直せます。",
    );
    expect(textOf(elementOf(card, 'class="lk"'))).toBe("← 戻る");
  });

  it("読み込みの失敗と候補が無いとき: 一覧の中の .pk-0 の文", () => {
    expect(textOf(elementOf(pick({ load: { kind: "failed" } }), 'class="pk-list"'))).toBe(
      "表示できませんでした。ページを再読み込みしてください。",
    );
    expect(
      textOf(elementOf(pick({ load: { kind: "loaded", candidates: [] } }), 'class="pk-list"')),
    ).toBe("組み合わせられる受験が見つかりません");
    // 検索で絞って 0 件
    expect(textOf(elementOf(pick({ query: "該当なし" }), 'class="pk-list"'))).toBe(
      "組み合わせられる受験が見つかりません",
    );
  });

  it("候補の行: button（type button）・role=radio・aria-checked、読み上げないラジオの丸、氏名（空なら「（氏名なし）」）、札「この結果より前／後」、氏名が違えば札「氏名が違います」、受験日（今回と同じ日なら時刻）", () => {
    const html = pick();
    const rows = childElements(elementOf(html, 'class="pk-list"'));
    expect(rows.map((row) => tagName(row))).toEqual(["button", "button", "button"]);
    expect(rows.map((row) => attr(openTag(row), "type"))).toEqual(["button", "button", "button"]);
    expect(rows.map((row) => attr(openTag(row), "role"))).toEqual(["radio", "radio", "radio"]);
    expect(rows.map((row) => attr(openTag(row), "aria-checked"))).toEqual([
      "false",
      "false",
      "false",
    ]);
    expect(rows.map((row) => attr(openTag(row), "class"))).toEqual(["pk-row", "pk-row", "pk-row"]);
    expect(rows.map(childClasses)).toEqual([
      ["rd", "pn", "pr", "pd"],
      ["rd", "pn", "pr", "pr ng", "pd"],
      ["rd", "pn", "pr", "pr ng", "pd"],
    ]);
    expect(rows.map((row) => attr(openTag(elementOf(row, 'class="rd"')), "aria-hidden"))).toEqual([
      "true",
      "true",
      "true",
    ]);
    expect(rows.map((row) => childElements(row).slice(1).map(textOf))).toEqual([
      ["見本 花子", "この結果より前", "2025年10月3日 受験"],
      ["別人 一郎", "この結果より前", "氏名が違います", "2026年10月4日 00:30 受験"],
      ["（氏名なし）", "この結果より後", "氏名が違います", "2026年11月1日 受験"],
    ]);
    // いま開いている結果も、候補と同じ日があるので時刻を付ける
    expect(textOf(elementOf(html, 'class="pk-here"'))).toBe(
      "いま開いている結果：見本 花子｜2026年10月4日 14:30 受験",
    );
  });

  it("選んだ行だけ .on・aria-checked=true。主ボタンが押せる", () => {
    const html = pick({ selectedId: "result-b" });
    const rows = childElements(elementOf(html, 'class="pk-list"'));
    expect(rows.map((row) => attr(openTag(row), "aria-checked"))).toEqual([
      "false",
      "true",
      "false",
    ]);
    expect(rows.map((row) => attr(openTag(row), "class"))).toEqual([
      "pk-row",
      "pk-row on",
      "pk-row",
    ]);
    expect(attr(openTag(elementOf(html, 'class="cta"')), "disabled")).toBeUndefined();
  });

  it("後の候補を選ぶ: 確認の枠で 前回 = 今回（いま開いている結果）・今回 = 候補、注記、氏名が違うので枠の下に警告（太字「同じ人の受験か」）", () => {
    const html = pick({ selectedId: "result-c" });
    const card = elementOf(html, 'class="card"');
    expect(childClasses(card)).toEqual([
      "ih",
      "pk-here",
      "pk-find",
      "pk-list",
      "pk-cf",
      "warn",
      "cta",
      "sub-note",
      "lk",
    ]);
    const confirm = elementOf(card, 'class="pk-cf"');
    expect(childClasses(confirm)).toEqual(["cf-k", "cf-r", "cf-r is-n", "cf-note"]);
    expect(textOf(elementOf(confirm, 'class="cf-k"'))).toBe("この組み合わせで比較します");
    const [prevRow, nowRow] = [
      elementOf(confirm, 'class="cf-r"'),
      elementOf(confirm, 'class="cf-r is-n"'),
    ];
    expect(childClasses(prevRow!)).toEqual(["cf-l", "cf-n", "cf-x"]);
    expect(childClasses(elementOf(prevRow!, 'class="cf-x"'))).toEqual(["cf-d", "cf-me"]);
    expect(childElements(prevRow!).map(textOf)).toEqual([
      "前回",
      "見本 花子",
      "2026年10月4日 受験いま開いている結果",
    ]);
    expect(childClasses(elementOf(nowRow!, 'class="cf-x"'))).toEqual(["cf-d"]);
    expect(childElements(nowRow!).map(textOf)).toEqual([
      "今回",
      "（氏名なし）",
      "2026年11月1日 受験",
    ]);
    expect(textOf(elementOf(confirm, 'class="cf-note"'))).toBe(
      "レポートは、新しいほうの受験（2026年11月1日）のページで作成します。",
    );
    const warn = elementOf(card, 'class="warn"');
    expect(childClasses(warn)).toEqual(["warn-i", "<span>"]);
    expect(attr(openTag(elementOf(warn, 'class="warn-i"')), "aria-hidden")).toBe("true");
    expect(textOf(elementOf(warn, 'class="warn-i"'))).toBe("！");
    expect(tagsOf(warn, "strong")).toHaveLength(1);
    expect(textOf(elementOf(warn, "<strong"))).toBe("同じ人の受験か");
    expect(textOf(childElements(warn)[1]!)).toBe(
      "氏名が一致していません。同じ人の受験かご確認ください。",
    );
  });

  it("前の候補を選ぶ: 前回 = 候補・今回 = 今回（いま開いている結果）。同じ氏名なら警告が無く、注記も無い。2 つが同じ日なら両方に時刻", () => {
    const earlier = elementOf(pick({ selectedId: "result-a" }), 'class="card"');
    expect(childClasses(earlier)).not.toContain("warn");
    const confirm = elementOf(earlier, 'class="pk-cf"');
    expect(childClasses(confirm)).toEqual(["cf-k", "cf-r", "cf-r is-n"]);
    expect(childElements(elementOf(confirm, 'class="cf-r"')).map(textOf)).toEqual([
      "前回",
      "見本 花子",
      "2025年10月3日 受験",
    ]);
    expect(childElements(elementOf(confirm, 'class="cf-r is-n"')).map(textOf)).toEqual([
      "今回",
      "見本 花子",
      "2026年10月4日 受験いま開いている結果",
    ]);
    const sameDay = elementOf(pick({ selectedId: "result-b" }), 'class="pk-cf"');
    expect(textOf(elementOf(sameDay, 'class="cf-r"'))).toContain("2026年10月4日 00:30 受験");
    expect(textOf(elementOf(sameDay, 'class="cf-r is-n"'))).toContain("2026年10月4日 14:30 受験");
  });

  it("検索で一覧から消えた候補も、選んだままなら確認の枠と主ボタンは選んだ候補で出る。受験日の時刻は検索の前の候補で決める", () => {
    const html = pick({ query: "見本", selectedId: "result-c" });
    const rows = childElements(elementOf(html, 'class="pk-list"'));
    expect(rows.map((row) => textOf(elementOf(row, 'class="pn"')))).toEqual(["見本 花子"]);
    // 受験日に時刻を付けるかは、検索で絞る前の候補で決める（同じ日の「別人 一郎」は一覧から消えても数える）
    expect(textOf(elementOf(html, 'class="pk-here"'))).toContain("2026年10月4日 14:30 受験");
    expect(textOf(elementOf(html, 'class="cf-r is-n"'))).toContain("（氏名なし）");
    expect(attr(openTag(elementOf(html, 'class="cta"')), "disabled")).toBeUndefined();
  });

  it("決定の処理中は「決定しています…」で押せない。エラーの文は .err（role=alert）", () => {
    const deciding = elementOf(pick({ selectedId: "result-a", deciding: true }), 'class="cta"');
    expect(textOf(deciding)).toBe("決定しています…");
    expect(attr(openTag(deciding), "disabled")).toBe("");
    const html = pick({ error: KH_TEXTS.linkConflict });
    const err = elementOf(html, 'class="err"');
    expect(attr(openTag(err), "role")).toBe("alert");
    expect(textOf(err)).toBe(
      "この受験は、すでに別の受験と組み合わされています。選び直してください。",
    );
    expect(childClasses(elementOf(html, 'class="card"')).slice(-3)).toEqual([
      "sub-note",
      "err",
      "lk",
    ]);
  });

  it("見えない通知の領域を持たない（パネルの 1 つだけを使う）", () => {
    const html = pick({ selectedId: "result-c", error: KH_TEXTS.linkSlow });
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('class="sr"');
  });
});

// ---- 確認画面（§2.11）

describe("M7-keinen-12 LongitudinalReady（確認画面。§2.11）", () => {
  const ready = (
    d: LongitudinalAiDto,
    status = d.status,
    startedHere = false,
    more: Partial<{ locked: boolean; error: string | null; variant: "screen" | "print" }> = {},
  ): string =>
    render(LongitudinalReady, {
      dto: d,
      status,
      startedHere,
      locked: false,
      error: null,
      variant: "screen",
      onGenerate: noop,
      onPick: noop,
      ...more,
    });

  it("見出し行（読み上げない「✦」の四角・h2（tabIndex -1）・説明）、前回 → 今回の箱（「→」は読み上げない。期間は spanWord）、警告、主ボタン、補足、文字のリンクの順", () => {
    const html = ready(dto({ previous: PREVIOUS }));
    const card = elementOf(html, 'class="card"');
    expect(childClasses(card)).toEqual([
      "ih",
      "pair",
      "warn",
      "cta",
      "kh-not-ready",
      "sub-note",
      "lk",
    ]);
    const sp = elementOf(card, 'class="ih-sp"');
    expect(attr(openTag(sp), "aria-hidden")).toBe("true");
    expect(tagsOf(sp, "svg")).toHaveLength(1);
    const h2 = elementOf(card, "<h2");
    expect(attr(openTag(h2), "class")).toBe("ih-t");
    expect(attr(openTag(h2), "tabindex")).toBe("-1");
    expect(textOf(h2)).toBe("AI 経年比較アドバイザー");
    expect(textOf(elementOf(card, 'class="ih-s"'))).toBe(
      "前回と今回の受験結果を比べて、成長と変化を読み解きます",
    );
    const pair = elementOf(card, 'class="pair"');
    expect(childClasses(pair)).toEqual(["exam", "arrow", "exam now"]);
    expect(childElements(elementOf(pair, 'class="exam"')).map(textOf)).toEqual([
      "前回",
      "2025年10月3日",
      "受験",
    ]);
    const arrow = elementOf(pair, 'class="arrow"');
    expect(attr(openTag(arrow), "aria-hidden")).toBe("true");
    expect(textOf(arrow)).toBe("→");
    expect(childElements(elementOf(pair, 'class="exam now"')).map(textOf)).toEqual([
      "今回",
      "2026年10月20日",
      "受験（前回から約1年）",
    ]);
    expect(textOf(elementOf(card, 'class="sub-note"'))).toBe(AI_TEXTS.longitudinal.readyNote);
    expect(textOf(elementOf(card, 'class="lk"'))).toBe("比較する受験が違う場合は、選び直す");
  });

  it("経年比較が有効でない（enabled 偽）: 主ボタンは disabled で、下に「この AI 解説は準備中です。」（.kh-not-ready）。「✦ 」は読み上げない", () => {
    const html = ready(dto({ previous: PREVIOUS }));
    const cta = elementOf(html, 'class="cta"');
    expect(tagName(cta)).toBe("button");
    expect(attr(openTag(cta), "type")).toBe("button");
    expect(attr(openTag(cta), "disabled")).toBe("");
    const mark = childElements(cta)[0]!;
    expect(tagName(mark)).toBe("span");
    expect(attr(openTag(mark), "aria-hidden")).toBe("true");
    expect(tagsOf(mark, "svg")).toHaveLength(1);
    expect(textOf(mark)).toBe(" ");
    expect(textOf(cta).trim()).toBe("経年比較レポートを作成する");
    expect(textOf(elementOf(html, 'class="kh-not-ready"'))).toBe("この AI 解説は準備中です。");
  });

  it("押せる条件（canPressGenerate）を満たすと disabled が無く、準備中の文も無い。この画面で作成中・作成中の状態では押せない", () => {
    const enabled = dto({ previous: PREVIOUS, enabled: true });
    const html = ready(enabled);
    expect(attr(openTag(elementOf(html, 'class="cta"')), "disabled")).toBeUndefined();
    expect(html).not.toContain("kh-not-ready");
    expect(
      attr(openTag(elementOf(ready(enabled, "not_generated", true), 'class="cta"')), "disabled"),
    ).toBe("");
    expect(attr(openTag(elementOf(ready(enabled, "generating"), 'class="cta"')), "disabled")).toBe(
      "",
    );
  });

  it("生成の要求が 404 だった後（locked。11-6 §2.6.4 の表の 404）は、有効で押せる条件を満たしていても押せない。準備中の文は出さない", () => {
    const enabled = dto({ previous: PREVIOUS, enabled: true });
    const html = ready(enabled, "not_generated", false, { locked: true });
    expect(attr(openTag(elementOf(html, 'class="cta"')), "disabled")).toBe("");
    expect(html).not.toContain("kh-not-ready");
  });

  it("生成の失敗の文（11-6 §2.6.4・§2.11 の 6）: 補足 .sub-note の後、文字のリンクの前に div.err。画面の形は role=alert、印刷の形は role なし。文が無ければ .err は無い", () => {
    const failed = dto({ previous: PREVIOUS, enabled: true, status: "failed", error: "refusal" });
    const text = "さきほどの作成に失敗しました。もう一度お試しください。";
    const screen = elementOf(ready(failed, "failed", false, { error: text }), 'class="card"');
    expect(childClasses(screen)).toEqual(["ih", "pair", "warn", "cta", "sub-note", "err", "lk"]);
    const err = elementOf(screen, 'class="err"');
    expect(tagName(err)).toBe("div");
    expect(attr(openTag(err), "role")).toBe("alert");
    expect(textOf(err)).toBe(text);
    // 失敗の後も押せる（状態が failed ならサーバは生成をやり直す）
    expect(attr(openTag(elementOf(screen, 'class="cta"')), "disabled")).toBeUndefined();
    const print = elementOf(
      ready(failed, "failed", false, { error: text, variant: "print" }),
      'class="card"',
    );
    expect(attr(openTag(elementOf(print, 'class="err"')), "role")).toBeUndefined();
    expect(textOf(elementOf(print, 'class="err"'))).toBe(text);
    expect(ready(failed, "failed")).not.toContain('class="err"');
  });

  it("警告は readyWarnings の順に 5 つ（前回の受験日が後 → 氏名 → 信頼係数 → 算出されていない項目 → いつも）。各警告は読み上げない「！」と、太字（strong）を含む文", () => {
    const previous = exam({
      resultId: "result-prev",
      submittedAt: tokyo(2026, 10, 21),
      respondentName: "別人 一郎",
      reliability: 35.55,
      scores: { ...CURRENT.scores, risks: allOf(RISK_KEYS, 0) },
    });
    const html = ready(dto({ previous, enabled: true }));
    const card = elementOf(html, 'class="card"');
    const warns = childElements(card).filter((child) => attr(openTag(child), "class") === "warn");
    expect(warns.map((warn) => textOf(childElements(warn)[1]!))).toEqual(
      [
        KH_TEXTS.warnOrder,
        KH_TEXTS.warnName("別人 一郎"),
        KH_TEXTS.warnTrust("前回 35.5%"),
        KH_TEXTS.warnBlank("前回：リスク"),
        KH_TEXTS.warnFinal,
      ].map((parts) => parts.join("")),
    );
    expect(warns.map((warn) => textOf(elementOf(warn, "<strong")))).toEqual([
      "組み合わせを選び直して",
      "同じ人の受験か",
      "その回の数値は参考値",
      "その項目は比較から外します",
      "作り直しや前回・今回の変更はできません",
    ]);
    for (const warn of warns) {
      const mark = elementOf(warn, 'class="warn-i"');
      expect(attr(openTag(mark), "aria-hidden")).toBe("true");
      expect(textOf(mark)).toBe("！");
    }
    // 前回の受験日が後なので押せない（有効でも）
    expect(attr(openTag(elementOf(card, 'class="cta"')), "disabled")).toBe("");
  });

  it("前回と今回が同じ日なら、受験日に時刻を付ける", () => {
    const html = ready(
      dto({
        previous: exam({ resultId: "result-prev", submittedAt: tokyo(2026, 10, 20, 9, 5) }),
        current: exam({ submittedAt: tokyo(2026, 10, 20, 14, 30) }),
      }),
    );
    expect(textOf(elementOf(html, 'class="exam"'))).toContain("2026年10月20日 09:05");
    expect(textOf(elementOf(html, 'class="exam now"'))).toContain("2026年10月20日 14:30");
    expect(textOf(elementOf(html, 'class="exam now"'))).toContain("受験（前回から1か月未満）");
  });

  it("前回が無ければ何も描かない", () => {
    expect(ready(dto())).toBe("");
  });
});

// ---- 受験回の切り替え（§2.6.1）

describe("M7-keinen-12 ExamSwitcher（受験回の切り替え。§2.6.1）", () => {
  it("role=group・読み上げの名前「受験回の切り替え」に「受験回」と回のボタン。今の回だけ aria-current=true（disabled にしない）、最後の回に「最新」", () => {
    const html = render(ExamSwitcher, { exams: EXAMS_3, currentResultId: "result-now" });
    const group = openTag(html);
    expect(attr(group, "role")).toBe("group");
    expect(attr(group, "aria-label")).toBe("受験回の切り替え");
    expect(childClasses(html)).toEqual(["x-l", "ex", "ex on", "ex"]);
    const buttons = tagsOf(html, "button");
    expect(buttons.map((tag) => attr(tag, "aria-current"))).toEqual([undefined, "true", undefined]);
    expect(buttons.map((tag) => attr(tag, "disabled"))).toEqual([undefined, undefined, undefined]);
    expect(childElements(html).map(textOf)).toEqual([
      "受験回",
      "1回目｜2025年10月3日",
      "2回目｜2026年10月20日",
      "3回目｜2027年10月25日最新",
    ]);
    expect(textOf(elementOf(html, 'class="lt"'))).toBe("最新");
  });
});

// ---- 1 年経過の帯（§2.9）

describe("M7-keinen-12 OneYearBand（1 年経過の帯。§2.9）", () => {
  it("show が真: 帯 .rd-band に、読み上げないアイコン（svg.rd-band-i）、2 行の文字、ボタン「再受験を依頼する」", () => {
    const html = render(OneYearBand, { show: true });
    expect(attr(openTag(html), "class")).toBe("rd-band");
    expect(childClasses(html)).toEqual(["rd-band-i", "rd-band-t", "rd-band-b"]);
    const svg = openTag(elementOf(html, "<svg"));
    expect(attr(svg, "aria-hidden")).toBe("true");
    const t = elementOf(html, 'class="rd-band-t"');
    expect(childClasses(t)).toEqual(["rd-band-t1", "rd-band-t2"]);
    expect(childElements(t).map(textOf)).toEqual([
      "前回の回答から1年が経過",
      "再受験で、1年間の変化をAIが比較します",
    ]);
    const button = elementOf(html, 'class="rd-band-b"');
    expect(tagName(button)).toBe("button");
    expect(attr(openTag(button), "type")).toBe("button");
    expect(textOf(button)).toBe("再受験を依頼する");
  });

  it("show が偽なら何も描かない", () => {
    expect(render(OneYearBand, { show: false })).toBe("");
  });

  it("（ID なし）アイコンの形は §2.9 の値（viewBox 0 0 24 24、円の中心 12,13・半径 8、針と上のつまみの path）で、線のアイコンの作り（塗りなし・currentColor の線・太さ 2・端と角は丸）", () => {
    const line = SPEC.split("\n").find((l) => l.includes("- アイコン: 30×30px"));
    expect(line).toBeDefined();
    const circle = /中心 (\d+),(\d+)・半径 (\d+)/.exec(line!);
    const paths = [...line!.matchAll(/`(M[^`]+)`/g)].map((m) => m[1]);
    expect(paths).toEqual(["M12 13V9", "M10 2h4", "M12 2v3"]);
    const html = render(OneYearBand, { show: true });
    const svg = elementOf(html, "<svg");
    expect(attr(openTag(svg), "viewBox")).toBe(/viewBox="([^"]+)"/.exec(line!)?.[1]);
    expect(attr(openTag(svg), "fill")).toBe("none");
    expect(attr(openTag(svg), "stroke")).toBe("currentColor");
    expect(attr(openTag(svg), "stroke-width")).toBe("2");
    expect(attr(openTag(svg), "stroke-linecap")).toBe("round");
    expect(attr(openTag(svg), "stroke-linejoin")).toBe("round");
    const circleTag = tagsOf(svg, "circle")[0]!;
    expect([attr(circleTag, "cx"), attr(circleTag, "cy"), attr(circleTag, "r")]).toEqual([
      circle![1],
      circle![2],
      circle![3],
    ]);
    expect(tagsOf(svg, "path").map((tag) => attr(tag, "d"))).toEqual(paths);
  });
});

// ---- 作成中（11-6 §2.6.6。パネルの状態 2）

describe("M7-keinen-12 LongitudinalGenerating（作成中。11-6 §2.6.6・§2.12・§2.16）", () => {
  const generating = (startedHere: boolean, variant: "screen" | "print") =>
    render(LongitudinalGenerating, { startedHere, variant });

  it("画面の形: 白のカード div.card.gen（role=status）に、読み上げない回る輪 div.spin・見出し h2（tabIndex -1）「経年比較レポートを作成しています」・本文 p。本文は、この画面で始めた作成の最中（startedHere）なら「1〜2分ほどかかります。…」、それ以外は「別の画面から作成が始まっています。…」", () => {
    expect(generating(true, "screen")).toBe(
      '<div class="card gen" role="status"><div class="spin" aria-hidden="true"></div><h2 tabindex="-1">経年比較レポートを作成しています</h2><p>1〜2分ほどかかります。画面を閉じずに、このままお待ちください。</p></div>',
    );
    expect(generating(false, "screen")).toBe(
      '<div class="card gen" role="status"><div class="spin" aria-hidden="true"></div><h2 tabindex="-1">経年比較レポートを作成しています</h2><p>別の画面から作成が始まっています。終わると、ここに表示されます。</p></div>',
    );
  });

  it("印刷の形: 読み上げの要素を置かない（カードに role が無い）ほかは画面の形と同じ。見えない通知の領域（.sr）はどちらの形にも無い（パネルの 1 つだけを使う）", () => {
    for (const startedHere of [true, false]) {
      const print = generating(startedHere, "print");
      expect(print).toBe(generating(startedHere, "screen").replace(' role="status"', ""));
      expect(print).not.toContain("role=");
      expect(generating(startedHere, "screen")).not.toContain('class="sr"');
      expect(generating(startedHere, "screen")).not.toContain("aria-live");
    }
  });
});

// ---- パネル（§2.4・§2.14・§2.16）

describe("M7-keinen-12 LongitudinalPanel（画面の形と印刷の形。§2.4・§2.14・§2.16）", () => {
  const screenPanel = (d: LongitudinalAiDto, initialFlat?: boolean) =>
    renderInToast(LongitudinalPanel, {
      resultId: "result-now",
      initial: d,
      respondentName: "見本 花子",
      variant: "screen",
      selected: true,
      ...(initialFlat === undefined ? {} : { initialFlat }),
    });
  const printPanel = (d: LongitudinalAiDto, initialFlat?: boolean) =>
    render(LongitudinalPanel, {
      resultId: "result-now",
      initial: d,
      respondentName: "見本 花子",
      variant: "print",
      ...(initialFlat === undefined ? {} : { initialFlat }),
    });
  const view = (
    screen: LongitudinalScreen,
    d: LongitudinalAiDto,
    more: Partial<{
      startedHere: boolean;
      locked: boolean;
      error: string | null;
      variant: "screen" | "print";
      initialFlat: boolean;
    }> = {},
  ) =>
    render(LongitudinalPanelView, {
      variant: "screen",
      screen,
      dto: d,
      status: d.status,
      startedHere: false,
      locked: false,
      error: null,
      initialFlat: false,
      resultId: "result-now",
      respondentName: "見本 花子",
      live: "",
      pickKey: 0,
      actions: NO_ACTIONS,
      ...more,
    });
  /** 根 div.kh（画面の形は Toast の領域の前の要素） */
  const rootOf = (html: string): string => elementOf(html, 'class="kh"');
  /** レポート（状態 4）の途中の回（受験回の並びが 3 件で、見える次の受験がある） */
  const reportMiddle = dto({
    status: "completed",
    previous: PREVIOUS,
    latest: LATEST,
    next: { visible: true, submittedAt: NEXT_AT },
    links: {
      exams: EXAMS_3,
      nextResultId: "result-next",
      reexamLink: null,
      generatedAt: tokyo(2026, 11, 5),
    },
  });

  it("見本の応答は、decideLongitudinalScreen で状態 1・2・4〜8 になる", () => {
    for (const state of STATES) {
      expect(
        decideLongitudinalScreen({ dto: state.dto, status: state.dto.status, sub: null }),
        state.name,
      ).toBe(state.screen);
    }
  });

  it("画面の形: どの状態でも根 div.kh の先頭に見えない通知の領域（.sr・role=status・aria-live=polite）が 1 つだけで、空。data-screen は状態。操作の画面（状態 3 の pick・req）とレポートの途中の回も同じ（.sr で role=status のものだけを数える。作成中のカードの role=status とレポートの span.sr は通知の領域ではない）", () => {
    const rendered = [
      ...STATES.map((state) => ({
        name: state.name,
        screen: state.screen,
        html: rootOf(screenPanel(state.dto)),
      })),
      { name: "状態 3 組み合わせ画面", screen: "pick" as const, html: rootOf(view("pick", dto())) },
      { name: "状態 3 専用リンク画面", screen: "req" as const, html: rootOf(view("req", dto())) },
      {
        name: "状態 4 レポート（途中の回）",
        screen: "report" as const,
        html: rootOf(screenPanel(reportMiddle)),
      },
    ];
    for (const { name, screen, html } of rendered) {
      expect(attr(openTag(html), "data-screen"), name).toBe(screen);
      expect(attr(openTag(html), "data-variant"), name).toBeUndefined();
      expect(attr(openTag(html), "inert"), name).toBeUndefined();
      expect(liveRegionsOf(html), name).toEqual([
        '<div class="sr" role="status" aria-live="polite">',
      ]);
      expect(countOf(html, "aria-live"), name).toBe(1);
      const first = childElements(html)[0]!;
      expect(first, name).toBe('<div class="sr" role="status" aria-live="polite"></div>');
    }
    // 作成中のカードとレポートの数値の span.sr は数えない
    expect(countOf(rootOf(screenPanel(STATES[1]!.dto)), 'role="status"')).toBe(2);
    expect(countOf(rootOf(screenPanel(reportMiddle)), 'class="sr"')).toBeGreaterThan(1);
  });

  it("状態ごとに描く部品: 表示制限（状態 1・7）は LongitudinalHiddenNotice だけ。作成中（状態 2）は作成中のカード .card.gen だけ（受験回の切り替えと帯は出さない）。レポート（状態 4）は確認画面と同じ並びで、受験回の切り替え（2 件以上）→ この後の帯（見える次の受験）→ レポート div.rp", () => {
    const children = (screen: LongitudinalScreen) =>
      childClasses(rootOf(screenPanel(STATES.find((s) => s.screen === screen)!.dto)));
    expect(children("hidden")).toEqual(["sr", "card moved"]);
    expect(children("hiddenNext")).toEqual(["sr", "card moved"]);
    const hidden = rootOf(screenPanel(STATES[0]!.dto));
    expect(textOf(elementOf(hidden, 'class="card moved"'))).toBe(
      `${AI_TEXTS.longitudinal.hidden.title}${AI_TEXTS.longitudinal.hidden.body}`,
    );
    expect(tagsOf(hidden, "button")).toHaveLength(0);
    expect(children("generating")).toEqual(["sr", "card gen"]);
    // 並びが 1 件で次の受験が無いレポートは、レポートだけ
    expect(children("report")).toEqual(["sr", "rp"]);
    const middle = rootOf(screenPanel(reportMiddle));
    expect(childClasses(middle)).toEqual(["sr", "exsw", "note-bar", "rp"]);
    expect(textOf(elementOf(middle, 'class="note-bar"'))).toBe(
      "この後に、新しい受験（2027年10月25日）があります。3回目の結果を開く",
    );
    expect(tagsOf(elementOf(middle, 'class="exsw"'), "button")).toHaveLength(3);
    // 作成中の途中の回でも、受験回の切り替えと帯は出さない
    const generatingMiddle = dto({ ...reportMiddle, status: "generating", latest: null });
    expect(childClasses(rootOf(screenPanel(generatingMiddle)))).toEqual(["sr", "card gen"]);
  });

  it("レポート（状態 4）: 根 div.rp の見出し h2（tabIndex -1）に、名字に置き換えた headline。作成中の見出し h2 と、表示制限（状態 1・7）の見出し h2 も tabIndex -1（画面が切り替わったときにパネルが焦点を移す先。409 LONGITUDINAL_* の後に読み直した値で表示制限になったときも、焦点を body に落とさない。11-7 §2.14 の 1.2 版）", () => {
    const report = rootOf(screenPanel(reportMiddle));
    const h2 = tagsOf(report, "h2");
    expect(h2).toHaveLength(1);
    expect(attr(h2[0]!, "tabindex")).toBe("-1");
    expect(textOf(elementOf(report, "<h2"))).toBe(
      LATEST.output.headline.replaceAll("{氏名}", "見本"),
    );
    const generating = rootOf(screenPanel(STATES[1]!.dto));
    expect(tagsOf(generating, "h2").map((tag) => attr(tag, "tabindex"))).toEqual(["-1"]);
    for (const screen of ["hidden", "hiddenNext"] as const) {
      const hidden = rootOf(screenPanel(STATES.find((s) => s.screen === screen)!.dto));
      expect(
        tagsOf(hidden, "h2").map((tag) => attr(tag, "tabindex")),
        screen,
      ).toEqual(["-1"]);
      expect(textOf(elementOf(hidden, "<h2")), screen).toBe(AI_TEXTS.longitudinal.hidden.title);
    }
  });

  it("レポート（状態 4）のスコア比較の変化なしの初めの値は initialFlat（11-6 の aiKeinenFlat。画面の形・印刷の形・描画の部品とも、レポートに渡す。省くと偽で変化なしを隠す）", () => {
    /** スコア比較の入れ物の開きタグと、切り替えのボタンの aria-expanded */
    const flatOf = (html: string) => [
      openTag(elementOf(html, 'id="kh-cmp"')),
      attr(openTag(elementOf(html, 'class="tgl"')), "aria-expanded"),
    ];
    const hidden = ['<div id="kh-cmp">', "false"];
    const shown = ['<div id="kh-cmp" class="show-flat">', "true"];
    expect(flatOf(screenPanel(reportMiddle))).toEqual(hidden);
    expect(flatOf(printPanel(reportMiddle))).toEqual(hidden);
    expect(flatOf(screenPanel(reportMiddle, false))).toEqual(hidden);
    expect(flatOf(screenPanel(reportMiddle, true))).toEqual(shown);
    expect(flatOf(printPanel(reportMiddle, true))).toEqual(shown);
    expect(flatOf(view("report", reportMiddle))).toEqual(hidden);
    expect(flatOf(view("report", reportMiddle, { initialFlat: true }))).toEqual(shown);
  });

  it("作成中（状態 2）: 開いたとき（この画面で始めていない）は別の画面の本文。この画面で始めた作成の最中（startedHere）なら here の本文。画面の形はカードが role=status、印刷の形は role なし", () => {
    const generating = STATES[1]!.dto;
    const elsewhere = elementOf(rootOf(screenPanel(generating)), 'class="card gen"');
    expect(attr(openTag(elsewhere), "role")).toBe("status");
    expect(textOf(elementOf(elsewhere, "<p"))).toBe(
      "別の画面から作成が始まっています。終わると、ここに表示されます。",
    );
    const here = elementOf(
      rootOf(view("generating", generating, { startedHere: true })),
      'class="card gen"',
    );
    expect(textOf(elementOf(here, "<p"))).toBe(
      "1〜2分ほどかかります。画面を閉じずに、このままお待ちください。",
    );
    const print = elementOf(rootOf(printPanel(generating)), 'class="card gen"');
    expect(attr(openTag(print), "role")).toBeUndefined();
  });

  it("確認画面のエラーの枠（11-6 §2.6.4）: 開いたときに状態が failed なら「さきほどの作成に失敗しました。もう一度お試しください。」（画面は role=alert、印刷は role なし）。描画の部品は渡された文と、作成のボタンの locked を描く", () => {
    const failed = dto({ previous: PREVIOUS, enabled: true, status: "failed", error: "refusal" });
    const text = "さきほどの作成に失敗しました。もう一度お試しください。";
    const screenErr = elementOf(rootOf(screenPanel(failed)), 'class="err"');
    expect(attr(openTag(screenErr), "role")).toBe("alert");
    expect(textOf(screenErr)).toBe(text);
    const printErr = elementOf(rootOf(printPanel(failed)), 'class="err"');
    expect(attr(openTag(printErr), "role")).toBeUndefined();
    expect(textOf(printErr)).toBe(text);
    // 生成前は文が無い
    expect(screenPanel(dto({ previous: PREVIOUS, enabled: true }))).not.toContain('class="err"');
    // 描画の部品: 渡された文と locked
    const enabled = dto({ previous: PREVIOUS, enabled: true });
    const viewed = rootOf(view("ready", enabled, { error: "応答の文", locked: true }));
    expect(textOf(elementOf(viewed, 'class="err"'))).toBe("応答の文");
    expect(attr(openTag(elementOf(viewed, 'class="cta"')), "disabled")).toBe("");
    expect(
      attr(openTag(elementOf(rootOf(view("ready", enabled)), 'class="cta"')), "disabled"),
    ).toBeUndefined();
  });

  it("確認画面（途中の回）: 受験回の切り替え → この後の帯 → 確認画面。新しい受験の案内: 受験回の切り替え → 案内（h2 は tabIndex -1）。ロック画面: 並びが 1 件なら受験回の切り替えは無い", () => {
    const readyRoot = rootOf(screenPanel(STATES.find((s) => s.screen === "ready")!.dto));
    expect(childClasses(readyRoot)).toEqual(["sr", "exsw", "note-bar", "card"]);
    expect(textOf(elementOf(readyRoot, 'class="note-bar"'))).toBe(
      "この後に、新しい受験（2027年10月25日）があります。3回目の結果を開く",
    );
    const newerRoot = rootOf(screenPanel(STATES.find((s) => s.screen === "newer")!.dto));
    expect(childClasses(newerRoot)).toEqual(["sr", "exsw", "card moved"]);
    expect(attr(openTag(elementOf(newerRoot, "<h2")), "tabindex")).toBe("-1");
    expect(textOf(elementOf(newerRoot, 'class="cta"'))).toBe("2回目の結果を開く");
    expect(childClasses(rootOf(screenPanel(dto())))).toEqual(["sr", "lock-wrap"]);
    // 並びが 2 件以上ならロック画面にも出す
    const lockWith2 = dto({ links: { ...dto().links, exams: EXAMS_3.slice(0, 2) } });
    expect(childClasses(rootOf(screenPanel(lockWith2)))).toEqual(["sr", "exsw", "lock-wrap"]);
  });

  it("操作の画面: 組み合わせ画面（読み込みの前の形）と専用リンク画面（応答の再受験リンク）", () => {
    const pickRoot = rootOf(view("pick", dto()));
    expect(childClasses(pickRoot)).toEqual(["sr", "card"]);
    expect(textOf(elementOf(pickRoot, 'class="pk-list"'))).toBe("読み込んでいます…");
    const reqRoot = rootOf(view("req", dto()));
    expect(childClasses(reqRoot)).toEqual(["sr", "card", "alt"]);
    expect(textOf(attr(tagsOf(reqRoot, "input")[0]!, "value") ?? "")).toBe(REEXAM_LINK);
  });

  it("印刷の形: 根に data-variant=print と inert、読み上げの要素（role=status・role=alert・aria-live）が無い。描くのは基本の状態だけで、操作の画面（組み合わせ画面・専用リンク画面）は描かない", () => {
    for (const state of [
      ...STATES,
      { name: "状態 4 レポート（途中の回）", screen: "report" as const, dto: reportMiddle },
    ]) {
      const html = printPanel(state.dto);
      const root = rootOf(html);
      expect(attr(openTag(root), "data-variant"), state.name).toBe("print");
      expect(attr(openTag(root), "inert"), state.name).toBe("");
      expect(attr(openTag(root), "data-screen"), state.name).toBe(state.screen);
      expect(html, state.name).not.toContain('role="status"');
      expect(html, state.name).not.toContain('role="alert"');
      expect(html, state.name).not.toContain("aria-live");
      expect(liveRegionsOf(html), state.name).toEqual([]);
      expect(html, state.name).not.toContain("pk-list");
      expect(html, state.name).not.toContain("kh-url");
      // 画面の形から通知の領域を除いた形と同じ
      expect(childClasses(root), state.name).toEqual(
        childClasses(rootOf(screenPanel(state.dto))).filter((c) => c !== "sr"),
      );
    }
    // 印刷の形に操作の画面を渡しても描かない
    expect(childClasses(rootOf(view("pick", dto(), { variant: "print" })))).toEqual([]);
  });

  // フックが返す文（liveText）をパネルがこの通知の領域に入れることは、静的な描画では確かめられないので E2E（M7-keinen-43 の作成中の
  // 受験。タブを選ぶ前から「別の画面でレポートを作成中です」が入る）で確かめる
  it("作成中（状態 2）を開いたときのフックの読み上げのきっかけ: nextLongitudinalLive(null, generating, false) は elsewhere（文は AI_TEXTS.longitudinal.live.elsewhere）。ほかの状態では、開いたときのフックのきっかけが無い。作成中のパネルの子は通知の領域と作成中のカード", () => {
    for (const state of STATES) {
      const key = nextLongitudinalLive(null, state.dto.status, false);
      expect(key, state.name).toBe(state.screen === "generating" ? "elsewhere" : null);
    }
    expect(AI_TEXTS.longitudinal.live.elsewhere).toBe("別の画面でレポートを作成中です");
    expect(childClasses(rootOf(screenPanel(STATES[1]!.dto)))).toEqual(["sr", "card gen"]);
  });

  it("K-31 ⑤: 氏名のタグや & は文字として逃がして描く（ロック画面・組み合わせ画面・確認画面の警告）", () => {
    const evil = "<img src=x onerror=alert(1)> & <b>x</b>";
    const lock = render(LongitudinalLock, {
      respondentName: evil,
      submittedAt: tokyo(2026, 10, 13),
      generatedAt: tokyo(2026, 11, 5),
      onRequest: noop,
      onPick: noop,
    });
    expect(lock).not.toContain("<img");
    expect(textOf(elementOf(lock, "<h2 tabindex"))).toContain("<img");
    const picked = pick({
      respondentName: evil,
      load: { kind: "loaded", candidates: [{ ...CANDIDATES[0]!, name: evil }] },
      selectedId: "result-a",
    });
    expect(picked).not.toContain("<img");
    expect(picked).not.toContain("<b>x</b>");
    expect(textOf(elementOf(picked, 'class="pn"'))).toBe(evil);
    const readyHtml = render(LongitudinalReady, {
      dto: dto({
        previous: exam({
          resultId: "result-prev",
          submittedAt: tokyo(2025, 10, 3),
          respondentName: evil,
        }),
      }),
      status: "not_generated",
      startedHere: false,
      locked: false,
      error: `${evil} の文`,
      variant: "screen",
      onGenerate: noop,
      onPick: noop,
    });
    expect(readyHtml).not.toContain("<img");
    expect(textOf(readyHtml)).toContain(`（前回：${evil}）`);
    expect(textOf(elementOf(readyHtml, 'class="err"'))).toBe(`${evil} の文`);
  });
});

// ---- AI 解説の領域（11-6 §2.1・§2.2）

describe("M7-ai-38・40 の描画の分 AiArea（3 つのタブと経年比較のパネルの枠）", () => {
  const recruitment = {
    status: "not_generated",
    startedAt: null,
    error: null,
    enabled: true,
    latest: null,
  } as const;
  const area = (initial: AiAreaDto, initialTab: AiAreaDto["visibleTabs"][number]) =>
    renderInToast(AiArea, { resultId: "result-now", initial, initialTab });

  it("採用向け・育成・定着・経年比較の 3 つのタブ。経年比較のパネルの枠は div.ai-panel.ai-panel--longitudinal（role=tabpanel・aria-labelledby=ai-tab-longitudinal）で、選んでいなければ hidden。中は根 div.kh で、通知の領域は 1 つ", () => {
    const html = area(
      {
        visibleTabs: ["recruitment", "training", "longitudinal"],
        recruitment,
        training: { ...recruitment, context: null },
        longitudinal: dto(),
      },
      "recruitment",
    );
    expect(
      tagsOf(html, "button")
        .filter((tag) => attr(tag, "role") === "tab")
        .map((tag) => attr(tag, "id")),
    ).toEqual(["ai-tab-recruitment", "ai-tab-training", "ai-tab-longitudinal"]);
    const frame = elementOf(html, 'id="ai-panel-longitudinal"');
    const tag = openTag(frame);
    expect(attr(tag, "class")).toBe("ai-panel ai-panel--longitudinal");
    expect(attr(tag, "role")).toBe("tabpanel");
    expect(attr(tag, "aria-labelledby")).toBe("ai-tab-longitudinal");
    expect(attr(tag, "hidden")).toBe("");
    expect(childClasses(frame)).toEqual(["kh"]);
    expect(attr(openTag(childElements(frame)[0]!), "data-screen")).toBe("lock");
    expect(countOf(frame, 'role="status"')).toBe(1);
    expect(attr(openTag(elementOf(html, 'id="ai-panel-recruitment"')), "hidden")).toBeUndefined();
  });

  it("責任者の受験（タブは経年比較だけ）: タブ 1 つが選ばれ、経年比較のパネルだけが見える", () => {
    const html = area(
      { visibleTabs: ["longitudinal"], recruitment: null, training: null, longitudinal: dto() },
      "longitudinal",
    );
    const tabs = tagsOf(html, "button").filter((tag) => attr(tag, "role") === "tab");
    expect(
      tabs.map((tag) => [attr(tag, "id"), attr(tag, "aria-selected"), attr(tag, "tabindex")]),
    ).toEqual([["ai-tab-longitudinal", "true", "0"]]);
    expect(html).not.toContain('id="ai-panel-recruitment"');
    expect(html).not.toContain('id="ai-panel-training"');
    expect(attr(openTag(elementOf(html, 'id="ai-panel-longitudinal"')), "hidden")).toBeUndefined();
  });
});

// ---- ID の無い分

describe("（ID なし）AiArea のレポートの変化なしの初めの値（11-6 §3.7.6・§3.9）", () => {
  it("経年比較のレポートのスコア比較の変化なしの初めの値は、画面の状態の aiKeinenFlat（AiArea が useResultViewState() から経年比較のパネルに渡す）。画面の形の状態の初めはいつも偽（結果詳細のページは URL の kflat を読まない）。名字の置き換えは応答の current.respondentName（AiArea の props には氏名が無い）", () => {
    const initial: AiAreaDto = {
      visibleTabs: ["longitudinal"],
      recruitment: null,
      training: null,
      longitudinal: dto({ status: "completed", previous: PREVIOUS, latest: LATEST }),
    };
    /** 画面の状態の Provider の中で描く（印刷の Provider は初めの状態 initialViewState で始め、画面の Provider は既定で始める） */
    const inViewState = (variant: "screen" | "print", aiKeinenFlat: boolean) =>
      renderToStaticMarkup(
        createElement(ResultViewStateProvider, {
          variant,
          initialViewState: { ...DEFAULT_RESULT_VIEW_STATE, aiKeinenFlat },
          children: createElement(ToastProvider, {
            children: createElement(AiArea, {
              resultId: "result-now",
              initial,
              initialTab: "longitudinal",
            }),
          }),
        }),
      );
    const flatOf = (html: string) => [
      openTag(elementOf(html, 'id="kh-cmp"')),
      attr(openTag(elementOf(html, 'class="tgl"')), "aria-expanded"),
    ];
    expect(flatOf(inViewState("print", true))).toEqual([
      '<div id="kh-cmp" class="show-flat">',
      "true",
    ]);
    expect(flatOf(inViewState("print", false))).toEqual(['<div id="kh-cmp">', "false"]);
    expect(flatOf(inViewState("screen", true))).toEqual(['<div id="kh-cmp">', "false"]);
    expect(textOf(elementOf(inViewState("screen", false), 'class="rp-head"'))).toContain(
      LATEST.output.headline.replaceAll("{氏名}", "見本"),
    );
  });
});

describe("（ID なし）linkFailureOf（決定の失敗の分け方。§2.10.4）", () => {
  it("409・404 と 422 は選び直し（conflict）、401・403 は管理画面の共通の扱い（session）、通信の失敗（0）・500 以上と表に無いほかは slow", () => {
    const of = (status: number) => linkFailureOf(new AdminApiError(status, "X", "x"));
    expect([409, 404, 422].map(of)).toEqual(["conflict", "conflict", "conflict"]);
    expect([401, 403].map(of)).toEqual(["session", "session"]);
    expect([0, 500, 502, 503, 504, 400].map(of)).toEqual([
      "slow",
      "slow",
      "slow",
      "slow",
      "slow",
      "slow",
    ]);
    expect(linkFailureOf(new TypeError("x"))).toBe("slow");
  });
});

describe("（ID なし）scrollPanelIntoView（先頭まで戻す。§2.14）", () => {
  /** .rd-scroll（上端 100・下端 900・内側の余白 4px）の中の根。上端を top にする */
  function panelAt(top: number, inScroller = true) {
    vi.stubGlobal("getComputedStyle", () => ({ paddingTop: "4px", paddingBottom: "4px" }));
    const scroller = { getBoundingClientRect: () => ({ top: 100, bottom: 900 }) };
    const scrollIntoView = vi.fn();
    const root = {
      closest: (selector: string) => (inScroller && selector === ".rd-scroll" ? scroller : null),
      getBoundingClientRect: () => ({ top }),
      scrollIntoView,
    };
    scrollPanelIntoView(root as unknown as HTMLElement);
    return scrollIntoView;
  }
  // 領域の見える範囲は 104〜896。60% の位置は 104 + 792 × 0.6 = 579.2
  it("根の上端が領域の上端（内側の余白の下）より上なら、block: start で先頭に合わせる", () => {
    expect(panelAt(103.5)).toHaveBeenCalledWith({ block: "start" });
    expect(panelAt(104)).not.toHaveBeenCalled();
  });
  it("見えている高さの 60% より下なら先頭に合わせ、60% ちょうどまでは動かさない", () => {
    expect(panelAt(579.3)).toHaveBeenCalledWith({ block: "start" });
    expect(panelAt(579.2)).not.toHaveBeenCalled();
    expect(panelAt(300)).not.toHaveBeenCalled();
  });
  it("スクロールする領域の外（印刷用ページなど）では何もしない", () => {
    expect(panelAt(-500, false)).not.toHaveBeenCalled();
  });
});
