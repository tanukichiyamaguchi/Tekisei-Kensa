// M7-compare-20（11-5 §5.1）: 類似分析のポップアップ SimilarityDialog の動き（11-5 §2.3.1・§2.3.10・§2.3.11・§3.8・§3.9）。DOM のライブラリは
// 足さず、部品を live-component.ts（フックの小さな代わり）で動かし、中の部品も描いた木から、画面に出る要素の文字と属性を読む。入力欄を書き換え、
// ボタンを押すのは、その要素のイベントの関数で行う。API（fetchSimilarity）は、テストが応答を届けるまで待つ代わりにする。
//   - 本体: 読み込み中・失敗・0 人・2 人の比較と一覧（§2.3.3 の検算の 2 人の値）。ほかの部分は、どの形でも出ること
//   - 操作: 一覧の人を押すと、相手（2 人の行・レーダー・チップ）と aria-pressed が替わる。人数を変えると 1 位に戻り、境目と重ねるでは
//     変わらない。数の入力の欄を作り直さない。入力の 6 つの値と、結果ごとの相手が resultUiMemory に残り、ほかの人の氏名と値は残らない
//   - 応答: 開くたびに 1 回呼ぶ。閉じる・別の人の結果に移る・開発の StrictMode の 2 回目で取り消し、取り消した要求の応答と失敗は捨てる
//   - 開いたときだけすること: 書体の CSS を読む（startTransition の中で、Next.js の受け口を外して読み始める。失敗しても何も変わらない）、
//     背景の層を先頭に戻す
// ID なし: 見出しの塊のボタン（SimilarityAction）、結果詳細のページがボタンに渡すもの、印刷用ページが類似分析の部品を読み込まないこと。
// どのテストでも、console に何も出ないこと（§2.3.13）を合わせて見る。
// 相手の決め方の純関数は similarity-view.test.ts、中の部品の HTML は similarity-parts.test.ts。実際の開閉・焦点・スクロール・書体の表示と、
// 書体の CSS を待つ間も画面の移動が待たされないことは、DOM と build した読み込みの処理が要るので、ここでは見ない（E2E の M7-compare-35・
// 36・38）
import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";

import {
  cloneElement,
  createElement,
  Fragment,
  isValidElement,
  type Key,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ResultDetailBody } from "@/components/admin/result/ResultDetailBody";
import { ResultDetailPage } from "@/components/admin/result/ResultDetailPage";
import type { ResultHeadActions } from "@/components/admin/result/ResultHead";
import type { resultUiMemory as ResultUiMemory } from "@/components/admin/result/result-ui-memory";
import { SimilarityAction } from "@/components/admin/result/SimilarityAction";
import {
  SimilarityBody,
  SimilarityDialog,
  type SimilarityLoad,
} from "@/components/admin/result/SimilarityDialog";
import type { SimilarityTraitLabel } from "@/components/admin/result/similarity/PairPanel";
import { TRAIT_DEFINITIONS } from "@/lib/masters/indicators/traits";
import { buildResultDetailView } from "@/lib/presentation/result-detail-view";
import { SIMILARITY_TEXTS } from "@/lib/presentation/similarity-texts";
import {
  SIMILARITY_INPUT_DEFAULTS,
  SIMILARITY_RADAR,
  similarityPolygon,
  traitValues,
  type SimilarityInputs,
} from "@/lib/presentation/similarity-view";
import { scoreAnswers } from "@/lib/scoring/score";
import { traitDistance } from "@/lib/scoring/similarity";
import { TRAIT_KEYS, type TraitScores } from "@/lib/scoring/types";
import type { ResultDetailDto, SimilarityDto } from "@/lib/services/dto/result";
import { AdminApiError } from "@/lib/utils/admin-api";

import { cyclicAnswers } from "../scoring/helpers";
import {
  click,
  elementsIn,
  heldRequest,
  onlyElement,
  propsWith,
  settle,
  typeInto,
  withLiveComponents,
  type LiveComponent,
  type Mount,
  type TreeElement,
} from "./live-component";

// ---- 見本（架空の人。本人と 1 位の相手は §3.3 の応答の例の 2 人）

const SUBJECT: TraitScores = {
  cooperativeness: 11.5,
  adaptability: 16.5,
  deliberateness: 9.5,
  humility: 9,
  reflectiveness: 11.5,
  rule_compliance: 9.5,
  persistence: 13,
  emotionality: 23.5,
  sensitivity: 15.5,
  self_esteem: 17.5,
  innovativeness: 17.5,
  activeness: 10,
  positiveness: 15,
  leadership: 17.5,
  creativity: 21.5,
  communication: 17.5,
};
const NEAREST: TraitScores = {
  cooperativeness: 6.5,
  adaptability: 18.5,
  deliberateness: 4.5,
  humility: 6,
  reflectiveness: 8.5,
  rule_compliance: 11.5,
  persistence: 13,
  emotionality: 19,
  sensitivity: 17.5,
  self_esteem: 22,
  innovativeness: 21,
  activeness: 9,
  positiveness: 19,
  leadership: 17.5,
  creativity: 21.5,
  communication: 17,
};
/** n 位の人の値（1 位の人のどの値も 0.5 × (n − 1) だけ小さい。本人から順に遠くなる） */
const traitsOf = (n: number): TraitScores =>
  Object.fromEntries(
    TRAIT_KEYS.map((key) => [key, NEAREST[key] - 0.5 * (n - 1)]),
  ) as unknown as TraitScores;
/** 10 人の類似度（%）。1 位から（√150・√158・√174・√198・√230・√270・√318・√374・√438・√510 の距離から §2.3.3 の式で計算した数） */
const PERCENTS = [86, 86, 85, 84, 83, 81, 80, 78, 76, 74];

/** 相手が、ranks の順位の人だけの応答（1 位から。結果 ID は Res1、氏名は「見本 1」） */
const responseOf = (...ranks: readonly number[]): SimilarityDto => ({
  resultId: "ResSelf",
  subject: { name: "見本 本人", traits: SUBJECT },
  candidates: ranks.map((n) => ({
    resultId: `Res${n}`,
    name: `見本 ${n}`,
    traits: traitsOf(n),
    distance: traitDistance(SUBJECT, traitsOf(n)),
  })),
  computedAt: "2026-12-23T00:00:00.000Z",
});
const TEN = responseOf(1, 2, 3, 4, 5, 6, 7, 8, 9, 10);

const LABELS = new Map(TRAIT_DEFINITIONS.map(({ key, label }) => [key, label]));
/** 特性の名前（項目順の 16 件） */
const TRAITS: readonly SimilarityTraitLabel[] = TRAIT_KEYS.map((key) => ({
  key,
  label: LABELS.get(key) ?? "",
}));

// ---- どのテストでも、console に何も出ない（氏名・16 の値・相手の結果 ID を出さない。§2.3.13）

const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug"] as const;
let consoleCalls: unknown[][] = [];
beforeEach(() => {
  consoleCalls = [];
  for (const method of CONSOLE_METHODS) {
    vi.spyOn(console, method).mockImplementation((...args) => void consoleCalls.push(args));
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(consoleCalls).toEqual([]);
});

// ---- 画面に出る要素を読む

/**
 * 中の部品も描いた、画面に出る要素だけの木（部品を、その部品が返した木で置き換える）。mountLive は、部品を読み込み直した
 * withLiveComponents のもの
 */
function painted(node: ReactNode, mountLive: Mount): ReactNode {
  if (Array.isArray(node)) return node.map((child: ReactNode) => painted(child, mountLive));
  if (!isValidElement<Record<string, unknown>>(node)) return node;
  if (typeof node.type === "function") {
    const component = node.type as (props: object) => ReactNode;
    const tree = mountLive(component, node.props).tree();
    return createElement(Fragment, { key: node.key }, painted(tree, mountLive));
  }
  const children = node.props.children as ReactNode;
  if (children === undefined) return node;
  const list: readonly ReactNode[] = Array.isArray(children) ? children : [children];
  return cloneElement(node, {}, ...list.map((child) => painted(child, mountLive)));
}

/** 中の文字（要素の中もたどる） */
function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ readonly children?: ReactNode }>(node)) return textOf(node.props.children);
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}
const classesOf = (element: TreeElement): string[] =>
  typeof element.props.className === "string" ? element.props.className.split(" ") : [];

/** 描いた木の中を、クラスとラベルで引く */
function screenOf(node: ReactNode) {
  const elements = elementsIn(node);
  const all = (className: string) => elements.filter((e) => classesOf(e).includes(className));
  return {
    elements,
    all,
    /** クラスがその名前の要素の文字（上から） */
    texts: (className: string) => all(className).map(textOf),
    /** ラベルがその文字で始まる入力欄 */
    input: (label: string) => {
      const labels = elements.filter((e) => e.type === "label" && textOf(e).startsWith(label));
      expect(labels, label).toHaveLength(1);
      return onlyElement(labels[0], "input");
    },
    /** 一覧の人のボタン（1 位から） */
    people: () => elements.filter((e) => e.type === "button" && "aria-pressed" in e.props),
  };
}
type Screen = ReturnType<typeof screenOf>;

/** 大きいレーダーの多角形の points（className は、本人 shape-a・相手 shape-b・ほかの人 shape-bg） */
const polygonsIn = (screen: Screen, className: string) =>
  elementsIn(screen.all("radar"))
    .filter((e) => classesOf(e).includes(className))
    .map((e) => e.props.points);
/** 16 の値の、大きいレーダーの多角形 */
const polygonOf = (traits: TraitScores): string =>
  similarityPolygon(
    traitValues(traits),
    SIMILARITY_RADAR.cx,
    SIMILARITY_RADAR.cy,
    SIMILARITY_RADAR.radius,
  );

/**
 * 一覧に出ている人（names）・選んでいる人（pressed。aria-pressed が真の人）・2 人の行（who）。大きいレーダーの相手の線とチップの相手の値が、
 * 2 人の行に出ている相手のものであることも確かめる
 */
function shownIn(screen: Screen) {
  const names = screen.texts("n");
  const people = screen.people();
  expect(people).toHaveLength(names.length);
  const pressed = names.filter((_, i) => people[i]!.props["aria-pressed"] === true);
  const who = screen.texts("who");
  const partner = traitsOf(Number(who[1]?.replace("見本 ", "")));
  expect(polygonsIn(screen, "shape-a")).toEqual([polygonOf(SUBJECT)]);
  expect(polygonsIn(screen, "shape-b")).toEqual([polygonOf(partner)]);
  const chips = screen.all("chip").map((e) => elementsIn(e).filter((child) => child.type === "b"));
  expect(chips.map((values) => values.map(textOf))).toEqual(
    TRAIT_KEYS.map((key) => [String(SUBJECT[key]), String(partner[key])]),
  );
  return { names, pressed, who };
}
/** 1 位から n 人の氏名 */
const namesTo = (n: number) => Array.from({ length: n }, (_, i) => `見本 ${i + 1}`);

// ---- ポップアップを動かす

/** 送った要求（応答は answer で届ける） */
interface SentRequest {
  readonly resultId: string;
  readonly signal: AbortSignal;
  readonly answer: ReturnType<typeof heldRequest<SimilarityDto>>;
}
interface LiveDialog {
  /** 呼ぶ側が props を変えて描き直した（開閉・別の人の結果） */
  readonly update: (change: { readonly open?: boolean; readonly resultId?: string }) => void;
  /** 開いている間の画面（閉じている間は、中身が無いので失敗する） */
  readonly screen: () => Screen;
  readonly isOpen: () => boolean;
  /** 送った要求（古い順） */
  readonly sent: readonly SentRequest[];
  /** 今の中身が送った要求に、応答を届ける */
  readonly answer: (data: SimilarityDto) => Promise<void>;
  /** Dialog に渡しているもの */
  readonly dialogProps: () => TreeElement["props"];
  /** 描いた木の根の要素（Dialog） */
  readonly root: () => TreeElement;
  readonly onClose: () => void;
  readonly memory: typeof ResultUiMemory;
}
interface DialogOptions {
  readonly open?: boolean;
  /** 開発の StrictMode のように、中身の初めの effect をもう一度動かす */
  readonly strict?: boolean;
  /** 書体のモジュール（読み込まれるたびに呼ぶ） */
  readonly fonts?: () => object;
  /** 背景の層の scrollTo */
  readonly scrollTo?: (x: number, y: number) => void;
  /** react の startTransition の代わり（省くと本物） */
  readonly startTransition?: (scope: () => unknown) => void;
}

/**
 * ポップアップを動かして run に渡す。中身（開いている間だけ描く部品）は、React と同じく、key が替わると作り直し、描かれなくなると外す。
 * resultUiMemory も部品と一緒に読み込み直すので、テストごとに初めの値から始まる。書体を読み終わるのを待ってから片付ける
 */
function withDialog(
  run: (dialog: LiveDialog) => Promise<void> | void,
  {
    open = true,
    strict = false,
    fonts = () => ({}),
    scrollTo,
    startTransition,
  }: DialogOptions = {},
): Promise<void> {
  const sent: SentRequest[] = [];
  const loadFonts = vi.fn(fonts);
  return withLiveComponents(
    async () => {
      if (startTransition !== undefined) {
        const live = await import("react");
        vi.doMock("react", () => ({ ...live, startTransition }));
      }
      const { SimilarityDialog: Dialog } =
        await import("@/components/admin/result/SimilarityDialog");
      const { resultUiMemory } = await import("@/components/admin/result/result-ui-memory");
      return { Dialog, resultUiMemory };
    },
    async ({ Dialog, resultUiMemory }, mountLive) => {
      const onClose = vi.fn();
      let props = { open, resultId: "ResSelf", traits: TRAITS, onClose };
      const attach = (tree: ReactNode) => {
        const [frame] = elementsIn(tree).filter((e) => classesOf(e).includes("sim-dialog"));
        (frame!.props.ref as { current: unknown }).current = { parentElement: { scrollTo } };
      };
      const dialog = mountLive(Dialog, props, scrollTo === undefined ? {} : { attach });
      let content: {
        readonly key: Key | null;
        readonly live: LiveComponent<TreeElement["props"]>;
      } | null = null;
      /** 中身の木（閉じている間は null） */
      const contentTree = (): ReactNode => {
        const [element, ...rest] = elementsIn(dialog.tree()).filter((e) => "resultId" in e.props);
        expect(rest).toEqual([]);
        if (content !== null && content.key !== element?.key) {
          content.live.unmount();
          content = null;
        }
        if (element === undefined) return null;
        if (content === null) {
          const component = element.type as (props: TreeElement["props"]) => ReactNode;
          content = { key: element.key, live: mountLive(component, element.props, { strict }) };
        } else {
          content.live.update(element.props);
        }
        return content.live.tree();
      };
      contentTree();
      await run({
        update: (change) => {
          props = { ...props, ...change };
          dialog.update(props);
          contentTree();
        },
        screen: () => {
          const tree = contentTree();
          if (tree === null) throw new Error("閉じている");
          return screenOf(painted(tree, mountLive));
        },
        isOpen: () => contentTree() !== null,
        sent,
        answer: (data) => sent.at(-1)!.answer.succeed(data),
        dialogProps: () => propsWith(dialog.tree(), "chrome"),
        root: () => dialog.tree() as TreeElement,
        onClose,
        memory: resultUiMemory,
      });
      if (sent.length > 0) await vi.waitFor(() => expect(loadFonts).toHaveBeenCalled());
    },
    {
      "@/lib/utils/admin-api": () => ({
        fetchSimilarity: (resultId: string, signal: AbortSignal) => {
          const answer = heldRequest<SimilarityDto>();
          sent.push({ resultId, signal, answer });
          return answer.answered;
        },
      }),
      "@/components/admin/result/similarity-fonts": loadFonts,
    },
  );
}
const typeNumber = (dialog: LiveDialog, label: string, value: string) =>
  typeInto(dialog.screen().input(label), value);
/** チェックボックス「一覧の人を全員うすく重ねる」を切り替える */
const setShowAll = (dialog: LiveDialog, checked: boolean) => {
  const { onChange } = dialog.screen().input(SIMILARITY_TEXTS.controls.showAll).props;
  (onChange as (event: object) => void)({ target: { checked } });
};
/** 一覧の n 位の人を押す */
const pick = (dialog: LiveDialog, n: number) => click(dialog.screen().people()[n - 1]!);

describe("M7-compare-20 類似分析のポップアップの本体（SimilarityDialog。11-5 §2.3.11）", () => {
  const FAILED = "データを読み込めませんでした通信状況をご確認のうえ、もう一度お試しください。";
  /** 中身の上からの並び（クラス）と、本体（操作の帯と注記の間）の文字 */
  function layoutOf(screen: Screen) {
    const [wrap] = screen.all("wrap");
    const parts = (wrap!.props.children as readonly ReactNode[]).map((part) =>
      elementsIn(part).find((e) => e.type !== Fragment)!,
    );
    return { order: parts.map((e) => e.props.className), body: textOf(parts[3]) };
  }

  it("応答の状態で替わるのは本体だけで、ヘッダー・説明の枠・操作の帯・注記は、読み込み中・失敗・0 人・2 人の比較と一覧の、どの形でも同じ順に出す", async () => {
    const message = ["hero", "howto", "controls", "panel", "note"];
    await withDialog(async (dialog) => {
      expect(layoutOf(dialog.screen())).toEqual({
        order: message,
        body: "データを読み込んでいます",
      });
      await dialog.answer(responseOf());
      expect(layoutOf(dialog.screen())).toEqual({
        order: message,
        body: "比べられる人がまだいません同じ組織で、結果が出ている人が増えると、ここに表示されます。",
      });
    });
    await withDialog(async (dialog) => {
      await dialog.sent[0]!.answer.fail(new AdminApiError(0, "NETWORK_ERROR", "通信の失敗"));
      expect(layoutOf(dialog.screen())).toEqual({ order: message, body: FAILED });
    });
    await withDialog(async (dialog) => {
      await dialog.answer(TEN);
      expect(layoutOf(dialog.screen()).order).toEqual([
        "hero",
        "howto",
        "controls",
        "main",
        "note",
      ]);
      const panels = dialog.screen().all("panel");
      expect(panels.map((e) => e.props["aria-label"])).toEqual([
        "波形の重ね合わせ",
        "類似が高い順の一覧",
      ]);
    });
  });

  it("本体の HTML: 読み込み中は、白い枠に文だけ（上の余白は 0）。失敗と 0 人は、白い枠に見出し h2 と説明。氏名は文字として描き（HTML として解釈しない）、空なら「（名前なし）」", () => {
    const bodyHtml = (load: SimilarityLoad, inputs: Partial<SimilarityInputs> = {}) =>
      renderToStaticMarkup(
        createElement(SimilarityBody, {
          load,
          inputs: { ...SIMILARITY_INPUT_DEFAULTS, ...inputs },
          picked: null,
          traits: TRAITS,
          onChange: () => undefined,
          onPick: () => undefined,
        }),
      );
    expect(bodyHtml({ kind: "loading" })).toBe(
      '<section class="panel"><p class="note left" style="margin-top:0">データを読み込んでいます</p></section>',
    );
    expect(bodyHtml({ kind: "failed" })).toBe(
      '<section class="panel"><h2 class="ttl">データを読み込めませんでした</h2><p class="note left">通信状況をご確認のうえ、もう一度お試しください。</p></section>',
    );
    expect(bodyHtml({ kind: "ready", data: responseOf() })).toBe(
      '<section class="panel"><h2 class="ttl">比べられる人がまだいません</h2><p class="note left">同じ組織で、結果が出ている人が増えると、ここに表示されます。</p></section>',
    );
    const [first, ...others] = TEN.candidates;
    const data: SimilarityDto = {
      ...TEN,
      subject: { name: "見本 <i>本人</i>", traits: SUBJECT },
      candidates: [{ ...first!, name: "" }, ...others],
    };
    const html = bodyHtml({ kind: "ready", data }, { topN: "10", highMin: "100", showAll: true });
    expect(html).toContain(
      "<b>見本 &lt;i&gt;本人&lt;/i&gt;</b> さんと <b>（名前なし）</b> さんの、16の特性のかたちの近さです。",
    );
  });

  it("失敗の表示は、理由によらず同じ（通信の失敗・404・500・途中で切れた応答）", async () => {
    for (const error of [
      new AdminApiError(0, "NETWORK_ERROR", "通信の失敗"),
      new AdminApiError(404, "RESULT_NOT_FOUND", "見つからない"),
      new AdminApiError(500, "INTERNAL_ERROR", "サーバの失敗"),
      new SyntaxError("途中で切れた応答"),
    ]) {
      await withDialog(async (dialog) => {
        await dialog.sent[0]!.answer.fail(error);
        expect(layoutOf(dialog.screen()).body, error.message).toBe(FAILED);
      });
    }
  });

  it("§2.3.3 の検算の 2 人で、類似度 86%・類似 高・「高 10」「中 6」「低 0」。レーダーの軸とチップには、渡された特性の名前を項目順に出す", async () => {
    await withDialog(async (dialog) => {
      await dialog.answer({
        ...responseOf(1),
        candidates: [
          {
            resultId: "Res1",
            name: "見本 1",
            traits: NEAREST,
            distance: 12.24744871391589, // §3.3 の応答の例の値
          },
        ],
      });
      const screen = dialog.screen();
      expect(shownIn(screen)).toEqual({
        names: ["見本 1"],
        pressed: ["見本 1"],
        who: ["見本 本人", "見本 1"],
      });
      expect(screen.texts("v")).toEqual(["86%"]);
      expect(screen.texts("pin")).toEqual(["86%"]);
      expect(screen.texts("pc")).toEqual(["86%類似度"]);
      expect([screen.texts("slv"), screen.texts("shead"), screen.texts("zbadge")]).toEqual([
        ["類似 高"],
        ["とても近いタイプです"],
        ["類似 高"],
      ]);
      const counts = screen.all("sk-sum").flatMap((e) => elementsIn(e).slice(1));
      expect(counts.map(textOf)).toEqual(["高 10", "中 6", "低 0"]);
      const labels = TRAITS.map((trait) => trait.label);
      expect(screen.texts("tn")).toEqual(labels);
      const axes = screen.all("alab").map((e) => (e.props.children as readonly ReactNode[])[0]);
      expect(axes).toEqual(labels);
    });
  });

  it("一覧は、応答の上から「表示する人数」まで（足りなければ全員）で、初めは 7 人・相手は 1 位。類似度は、応答の距離から求める。右の枠の人数は、一覧に出している人の数", async () => {
    await withDialog(async (dialog) => {
      await dialog.answer(TEN);
      expect(shownIn(dialog.screen())).toEqual({
        names: namesTo(7),
        pressed: ["見本 1"],
        who: ["見本 本人", "見本 1"],
      });
      expect(dialog.screen().texts("listhead")).toEqual(["類似が高い順7人"]);
      typeNumber(dialog, "表示する人数", "10");
      expect(dialog.screen().texts("pc")).toEqual(PERCENTS.map((percent) => `${percent}%類似度`));
      expect(dialog.screen().texts("zbadge")).toEqual([
        ...Array<string>(7).fill("類似 高"), // 80% まで
        ...Array<string>(3).fill("類似 中"),
      ]);
      expect(dialog.screen().texts("listhead")).toEqual(["類似が高い順10人"]);
    });
    await withDialog(async (dialog) => {
      await dialog.answer(responseOf(1, 2));
      expect(shownIn(dialog.screen()).names).toEqual(namesTo(2));
      expect(dialog.screen().texts("listhead")).toEqual(["類似が高い順2人"]);
    });
  });
});

describe("M7-compare-20 類似分析の操作と、保つ値（11-5 §2.3.10・§3.8）", () => {
  it("一覧の人を押すと、その人が相手になる: 2 人の行・類似度・レーダーの相手の線・チップの値が替わり、aria-pressed がその人だけに付く（選んでいる人をもう一度押しても、その人のまま）", async () => {
    await withDialog(async (dialog) => {
      await dialog.answer(TEN);
      for (const n of [4, 4, 7, 1]) {
        pick(dialog, n);
        expect(shownIn(dialog.screen()), `${n} 位`).toEqual({
          names: namesTo(7),
          pressed: [`見本 ${n}`],
          who: ["見本 本人", `見本 ${n}`],
        });
        expect(dialog.screen().texts("v")).toEqual([`${PERCENTS[n - 1]}%`]);
        expect(dialog.screen().texts("sdesc")).toEqual([
          `見本 本人 さんと 見本 ${n} さんの、16の特性のかたちの近さです。`,
        ]);
      }
    });
  });

  it("表示する人数を変えると、一覧がその人数になり、相手が 1 位に戻って、保っていた選択も消える（同じ人数になる入力でも）。欄の文字は、範囲の外や空でも、入れたまま", async () => {
    await withDialog(async (dialog) => {
      await dialog.answer(TEN);
      for (const [topN, count] of [
        ["3", 3],
        ["10", 10],
        ["", 7],
        ["7", 7], // 前の回と同じ人数
        ["2", 3],
        ["99", 10],
        ["10", 10], // 前の回と同じ人数
      ] as const) {
        pick(dialog, 2);
        expect(dialog.memory.similarityPick.get("ResSelf")).toBe("Res2");
        typeNumber(dialog, "表示する人数", topN);
        expect(shownIn(dialog.screen()), topN).toEqual({
          names: namesTo(count),
          pressed: ["見本 1"],
          who: ["見本 本人", "見本 1"],
        });
        expect(dialog.screen().input("表示する人数").props.value).toBe(topN);
        expect([...dialog.memory.similarityPick]).toEqual([]);
      }
    });
  });

  it("数の入力を変えて描き直しても、欄を作り直さない: 根から欄までの要素の名前・key・並びの番号が変わらない（変わると、React が欄を作り直し、1 字打つごとに焦点が外れる）", async () => {
    /** 根から欄までの道（要素の名前と key、並びの中の番号） */
    const roadTo = (node: ReactNode, target: TreeElement): string | null => {
      if (Array.isArray(node)) {
        for (const [i, child] of (node as readonly ReactNode[]).entries()) {
          const rest = roadTo(child, target);
          if (rest !== null) return `${i}/${rest}`;
        }
        return null;
      }
      if (!isValidElement<{ readonly children?: ReactNode }>(node)) return null;
      const name = `${typeof node.type === "string" ? node.type : "部品"}(${node.key})`;
      if (node === target) return name;
      const rest = roadTo(node.props.children, target);
      return rest === null ? null : `${name}/${rest}`;
    };
    await withDialog(async (dialog) => {
      await dialog.answer(TEN);
      for (const [label, value] of [
        ["表示する人数", "1"],
        ["類似 高：", "8"],
        ["類似 中：", "6"],
        ["一致 高：", "2"],
        ["一致 中：", "5"],
      ] as const) {
        const road = () => {
          const screen = dialog.screen();
          return roadTo(screen.elements[0], screen.input(label));
        };
        const before = road();
        expect(before, label).toMatch(/label\(null\)\/.*input\(null\)$/);
        typeNumber(dialog, label, value);
        expect(road(), label).toBe(before);
      }
    });
  });

  it("類似の境目・一致の境目・「一覧の人を全員うすく重ねる」を変えても、相手は変わらず、保っている選択も残る。変えたものは、その場で描き直す（一覧の段階も、補正した後の境目で決まる）", async () => {
    await withDialog(async (dialog) => {
      await dialog.answer(TEN);
      pick(dialog, 3);
      const zones = () => dialog.screen().texts("slv");
      const counts = () => dialog.screen().texts("sk-sum");
      const unchanged = () => {
        expect(shownIn(dialog.screen()).pressed).toEqual(["見本 3"]);
        expect([...dialog.memory.similarityPick]).toEqual([["ResSelf", "Res3"]]);
      };
      expect([zones(), counts()]).toEqual([["類似 高"], ["高 10中 6低 0"]]);
      typeNumber(dialog, "類似 高：", "86");
      expect(zones()).toEqual(["類似 中"]);
      expect(dialog.screen().texts("zbadge").slice(0, 3)).toEqual([
        "類似 高",
        "類似 高",
        "類似 中",
      ]);
      unchanged();
      typeNumber(dialog, "類似 高：", "90");
      typeNumber(dialog, "類似 中：", "85.5");
      expect(zones()).toEqual(["類似 低"]);
      expect(dialog.screen().texts("zbadge").slice(0, 3)).toEqual([
        "類似 中",
        "類似 中",
        "類似 低",
      ]);
      unchanged();
      typeNumber(dialog, "類似 高：", "85");
      typeNumber(dialog, "類似 中：", "90"); // 高より大きいので、84（高 − 1）と読む
      expect(zones()).toEqual(["類似 高"]);
      expect(dialog.screen().texts("zbadge")).toEqual([
        ...Array<string>(3).fill("類似 高"), // 85% まで
        "類似 中", // 84%
        ...Array<string>(3).fill("類似 低"),
      ]);
      unchanged();
      typeNumber(dialog, "一致 高：", "1");
      expect(counts()).toEqual(["高 6中 10低 0"]);
      unchanged();
      typeNumber(dialog, "一致 中：", "3.5");
      expect(counts()).toEqual(["高 6中 5低 5"]);
      unchanged();

      // ほかの人は、一覧の人のうち相手以外の全員（相手を替えると、線の人も替わる）
      const overlaid = () => polygonsIn(dialog.screen(), "shape-bg");
      const linesOf = (...ranks: readonly number[]) => ranks.map((n) => polygonOf(traitsOf(n)));
      expect(overlaid()).toEqual([]);
      setShowAll(dialog, true);
      expect(overlaid()).toEqual(linesOf(1, 2, 4, 5, 6, 7));
      unchanged();
      pick(dialog, 1);
      expect(overlaid()).toEqual(linesOf(2, 3, 4, 5, 6, 7));
      setShowAll(dialog, false);
      expect(overlaid()).toEqual([]);
      expect(shownIn(dialog.screen()).pressed).toEqual(["見本 1"]);
    });
  });

  it("入力の 6 つの値は、読み込み中や 0 人でも変えられて resultUiMemory に残り、開き直しても、別の人の結果でも、同じ値から始まる（どれを変えても、ほかの値は残る）", async () => {
    await withDialog(async (dialog) => {
      expect(dialog.memory.similarityInputs).toEqual(SIMILARITY_INPUT_DEFAULTS);
      typeNumber(dialog, "表示する人数", "5"); // 読み込み中
      setShowAll(dialog, true);
      await dialog.answer(TEN);
      expect(shownIn(dialog.screen()).names).toEqual(namesTo(5));
      typeNumber(dialog, "類似 高：", "90");
      typeNumber(dialog, "類似 中：", "70");
      typeNumber(dialog, "一致 高：", "2.5");
      typeNumber(dialog, "一致 中：", "");
      const inputs = {
        topN: "5",
        highMin: "90",
        midMin: "70",
        matchHigh: "2.5",
        matchMid: "",
        showAll: true,
      };
      expect(dialog.memory.similarityInputs).toEqual(inputs);

      const shown = () => {
        const { input } = dialog.screen();
        const value = (label: string) => input(label).props.value;
        return {
          topN: value("表示する人数"),
          highMin: value("類似 高："),
          midMin: value("類似 中："),
          matchHigh: value("一致 高："),
          matchMid: value("一致 中："),
          showAll: input(SIMILARITY_TEXTS.controls.showAll).props.checked,
        };
      };
      expect(shown()).toEqual(inputs);
      dialog.update({ open: false });
      dialog.update({ open: true });
      await dialog.answer(TEN);
      expect(shown()).toEqual(inputs);
      dialog.update({ resultId: "ResOther" });
      await dialog.answer(TEN);
      expect(shown()).toEqual(inputs);
      expect(shownIn(dialog.screen()).names).toEqual(namesTo(5));
    });
    await withDialog(async (dialog) => {
      await dialog.answer(responseOf());
      typeNumber(dialog, "表示する人数", "4");
      expect(dialog.memory.similarityInputs.topN).toBe("4");
      expect(dialog.screen().texts("ttl")).toEqual(["比べられる人がまだいません"]);
    });
  });

  it("選んだ相手は結果ごとに保つ: 開き直すと、まだ一覧にいればその人、いなければ（応答にいない・人数で切った一覧の外）1 位。別の人の結果は、その結果で選んだ人（選んでいなければ 1 位）。人数を変えて消えるのは、開いている結果で選んだ相手だけ（応答を待つ間に変えても消える）", async () => {
    await withDialog(async (dialog) => {
      const partner = () => shownIn(dialog.screen()).pressed;
      await dialog.answer(TEN);
      pick(dialog, 6);
      dialog.update({ open: false });
      dialog.update({ open: true });
      await dialog.answer(TEN);
      expect(partner()).toEqual(["見本 6"]);

      dialog.update({ resultId: "ResOther" });
      await dialog.answer(TEN);
      expect(partner()).toEqual(["見本 1"]);
      pick(dialog, 2);
      dialog.update({ resultId: "ResSelf" });
      await dialog.answer(TEN);
      expect(partner()).toEqual(["見本 6"]);
      dialog.update({ resultId: "ResOther" });
      await dialog.answer(TEN);
      expect(partner()).toEqual(["見本 2"]);

      dialog.update({ open: false });
      dialog.update({ open: true });
      typeNumber(dialog, "表示する人数", "8"); // 読み込み中
      expect([...dialog.memory.similarityPick]).toEqual([["ResSelf", "Res6"]]);
      await dialog.answer(TEN);
      expect(partner()).toEqual(["見本 1"]);
      pick(dialog, 2);

      dialog.update({ open: false });
      dialog.update({ open: true });
      await dialog.answer(responseOf(3, 4, 5)); // 「集計から除外」されるなどで、いなくなった
      expect(partner()).toEqual(["見本 3"]);
      typeNumber(dialog, "表示する人数", "5");
      dialog.update({ resultId: "ResSelf" });
      await dialog.answer(TEN); // 選んだ 6 位は、5 人の一覧の外
      expect(partner()).toEqual(["見本 1"]);
    });
  });

  it("resultUiMemory に置くのは、入力の 6 つの値と、結果 ID の組だけ（応答の氏名・16 の値・距離は置かない）", async () => {
    await withDialog(async (dialog) => {
      const before = { ...dialog.memory };
      await dialog.answer(TEN);
      pick(dialog, 5);
      typeNumber(dialog, "類似 高：", "70");
      setShowAll(dialog, true);
      expect(dialog.memory).toEqual({
        ...before, // ほかの項目は変わらず、増えてもいない
        similarityInputs: { ...SIMILARITY_INPUT_DEFAULTS, highMin: "70", showAll: true },
        similarityPick: new Map([["ResSelf", "Res5"]]),
      });
    });
  });
});

describe("M7-compare-20 開閉と、応答の扱い（11-5 §2.3.1・§2.3.10）", () => {
  const LOADING = [SIMILARITY_TEXTS.loading, SIMILARITY_TEXTS.note];

  it("閉じている間は、dialog の中に空の本体だけを描き、API を呼ばない。サーバの描画でも、題・数の入力が無く、open 属性も無い", async () => {
    await withDialog(
      (dialog) => {
        expect(dialog.isOpen()).toBe(false);
        expect(dialog.dialogProps().open).toBe(false);
        expect(dialog.sent).toEqual([]);
      },
      { open: false },
    );
    const props = { resultId: "ResSelf", traits: TRAITS, onClose: () => undefined };
    expect(
      renderToStaticMarkup(createElement(SimilarityDialog, { ...props, open: false })),
    ).toMatch(
      /^<dialog class="sim-layer" aria-labelledby="[^"]+"><div class="sim-dialog"><\/div><\/dialog>$/,
    );
  });

  it('開くと、dialog 要素（Dialog の chrome="none"・class sim-layer）の名前は題「類似分析」（h2）で、最初の操作の部品（Dialog が、開いたときに焦点を移す先）は「×」（読み上げの名前「閉じる」）。「×」は onClose を呼び、背景と Esc は Dialog の既定（閉じない指定をしない）', async () => {
    await withDialog((dialog) => {
      expect(dialog.dialogProps()).toEqual({
        chrome: "none",
        open: true,
        className: "sim-layer",
        labelledBy: expect.any(String),
        onClose: dialog.onClose,
        children: expect.anything(),
      });
      const title = dialog.screen().all("title")[0]!;
      expect([title.type, title.props.id, textOf(title)]).toEqual([
        "h2",
        dialog.dialogProps().labelledBy,
        "類似分析",
      ]);
      const first = dialog
        .screen()
        .elements.find((e) =>
          ["button", "a", "input", "select", "textarea"].includes(e.type as string),
        );
      expect([first!.type, first!.props["aria-label"]]).toEqual(["button", "閉じる"]);
      click(first!);
      expect(dialog.onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("開閉しても、dialog 要素は作り直さない（根の Dialog の種類と key が変わらない。作り直すと、閉じたときに、焦点が「類似分析」のボタンへ戻らない）", async () => {
    await withDialog(
      (dialog) => {
        const root = () => [dialog.root().type, dialog.root().key, dialog.root().props.chrome];
        const closed = root();
        expect(closed).toEqual([expect.any(Function), null, "none"]);
        for (const open of [true, false, true]) {
          dialog.update({ open });
          expect(root(), String(open)).toEqual(closed);
        }
      },
      { open: false },
    );
  });

  it("開くたびに、読み込み中から始めて、本人の結果 ID で 1 回だけ呼ぶ（前の応答は残さない。入力や相手を変えても、呼び直さない）", async () => {
    await withDialog(async (dialog) => {
      expect(dialog.sent.map((request) => request.resultId)).toEqual(["ResSelf"]);
      expect(dialog.screen().texts("note")).toEqual(LOADING);
      await dialog.answer(TEN);
      typeNumber(dialog, "表示する人数", "3");
      setShowAll(dialog, true);
      pick(dialog, 2);
      expect(dialog.screen().texts("note")).toEqual([SIMILARITY_TEXTS.note]);
      expect(dialog.sent).toHaveLength(1);

      dialog.update({ open: false });
      expect(dialog.isOpen()).toBe(false);
      dialog.update({ open: true });
      expect(dialog.sent.map((request) => request.resultId)).toEqual(["ResSelf", "ResSelf"]);
      expect(dialog.screen().texts("note")).toEqual(LOADING);
    });
  });

  it("失敗のあと、閉じて開き直すと、読み直す（開いている間に入力を変えても、失敗の表示のままで、呼び直さない）", async () => {
    await withDialog(async (dialog) => {
      await dialog.sent[0]!.answer.fail(new AdminApiError(500, "INTERNAL_ERROR", "サーバの失敗"));
      expect(dialog.screen().texts("ttl")).toEqual(["データを読み込めませんでした"]);
      typeNumber(dialog, "表示する人数", "5");
      expect(dialog.screen().texts("ttl")).toEqual(["データを読み込めませんでした"]);
      expect(dialog.sent).toHaveLength(1);
      dialog.update({ open: false });
      dialog.update({ open: true });
      expect(dialog.screen().texts("note")).toEqual(LOADING);
      await dialog.answer(TEN);
      expect(shownIn(dialog.screen()).names).toEqual(namesTo(5));
    });
  });

  it("応答を待つ間に閉じると、要求を取り消す。開き直したあとに、前の要求の応答や失敗が届いても、新しい要求の応答を待つ", async () => {
    for (const late of ["応答", "失敗"]) {
      await withDialog(async (dialog) => {
        const first = dialog.sent[0]!;
        expect(first.signal.aborted).toBe(false);
        dialog.update({ open: false });
        expect(first.signal.aborted, late).toBe(true);
        dialog.update({ open: true });
        if (late === "応答") await first.answer.succeed(responseOf(8, 9));
        else await first.answer.fail(new DOMException("取り消した", "AbortError"));
        expect(dialog.screen().texts("note"), late).toEqual(LOADING);
        expect(dialog.sent[1]!.signal.aborted).toBe(false);
        await dialog.answer(responseOf(1, 2));
        expect(shownIn(dialog.screen()).names, late).toEqual(namesTo(2));
      });
    }
  });

  it("開いたまま別の人の結果に移ると、前の要求を取り消し、前の人の表示を消して、読み込み中からその人の結果を読む。前の要求の応答が遅れて届いても、出さない", async () => {
    await withDialog(async (dialog) => {
      await dialog.answer(TEN);
      dialog.update({ resultId: "ResOther" });
      expect(dialog.sent.map((request) => [request.resultId, request.signal.aborted])).toEqual([
        ["ResSelf", true],
        ["ResOther", false],
      ]);
      expect(dialog.screen().texts("note")).toEqual(LOADING);
      dialog.update({ resultId: "ResThird" });
      await dialog.sent[1]!.answer.succeed(responseOf(8, 9));
      expect(dialog.screen().texts("note")).toEqual(LOADING);
      await dialog.answer(responseOf(1, 2, 3));
      expect(shownIn(dialog.screen()).names).toEqual(namesTo(3));
    });
  });

  it("開発の StrictMode のように、中身の effect がもう一度動いても、取り消した 1 つ目の要求の失敗・応答は捨て、2 つ目の応答を出す", async () => {
    for (const settled of [
      (first: SentRequest) => first.answer.fail(new DOMException("取り消した", "AbortError")),
      // 2xx 以外の応答の本文を読む間に取り消したとき（取り消しの例外にならない）
      (first: SentRequest) => first.answer.fail(new AdminApiError(500, "INTERNAL_ERROR", "")),
      (first: SentRequest) => first.answer.succeed(responseOf(8, 9)),
    ]) {
      await withDialog(
        async (dialog) => {
          expect(dialog.sent.map((request) => request.signal.aborted)).toEqual([true, false]);
          await settled(dialog.sent[0]!);
          expect(dialog.screen().texts("note")).toEqual(LOADING);
          await dialog.answer(TEN);
          expect(shownIn(dialog.screen()).names).toEqual(namesTo(7));
        },
        { strict: true },
      );
    }
  });
});

describe("M7-compare-20 開いたときにすること（書体と、背景の層の位置。11-5 §2.3.5・§3.10）", () => {
  it("書体のモジュールは、閉じている間は読まず、開いたときに 1 回だけ読む（開き直しても読み直さない）。読むのは startTransition の中（中で待つものは返さない）", async () => {
    const fonts = vi.fn(() => ({}));
    const scopes: (() => unknown)[] = [];
    /** 読み始めていれば、読み終わっている頃まで待つ */
    const wait = () => new Promise((resolve) => setTimeout(resolve, 100));
    await withDialog(
      async (dialog) => {
        await wait();
        expect([scopes.length, fonts.mock.calls.length]).toEqual([0, 0]);
        dialog.update({ open: true });
        expect(scopes).toHaveLength(1);
        await wait();
        expect(fonts).not.toHaveBeenCalled(); // startTransition に渡した処理が動くまで、読まない
        expect(scopes[0]!()).toBeUndefined();
        await vi.waitFor(() => expect(fonts).toHaveBeenCalledTimes(1));

        dialog.update({ open: false });
        expect(scopes).toHaveLength(1);
        dialog.update({ open: true });
        for (const scope of scopes.slice(1)) scope();
        await wait();
        expect(fonts).toHaveBeenCalledTimes(1);
      },
      { open: false, fonts, startTransition: (scope) => void scopes.push(scope) },
    );
  });

  it("書体の CSS を読み始める間だけ、Next.js の受け口（動的に読む CSS を React に描かせる _N_E_STYLE_LOAD。外さないと、CSS が届くまで画面の移動が待たされる）を外し、すぐ元に戻す", async () => {
    const styleLoad = vi.fn();
    const written: unknown[] = [];
    Object.defineProperty(globalThis, "_N_E_STYLE_LOAD", {
      configurable: true,
      get: () => (written.length === 0 ? styleLoad : written.at(-1)),
      set: (value) => void written.push(value),
    });
    try {
      const fonts = vi.fn(() => ({}));
      await withDialog(
        async (dialog) => {
          expect(written).toEqual([]);
          dialog.update({ open: true });
          expect(written).toEqual([undefined, styleLoad]);
          await vi.waitFor(() => expect(fonts).toHaveBeenCalledTimes(1));
          expect(written).toHaveLength(2);
        },
        { open: false, fonts },
      );
    } finally {
      Reflect.deleteProperty(globalThis, "_N_E_STYLE_LOAD");
    }
  });

  it("書体を読めなくても、捕まえていない失敗を残さず、表示は変わらない", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const fonts = vi.fn(() => {
        throw new Error("読めない");
      });
      await withDialog(
        async (dialog) => {
          await vi.waitFor(() => expect(fonts).toHaveBeenCalled());
          await settle();
          expect(dialog.screen().texts("note")).toEqual([
            SIMILARITY_TEXTS.loading,
            SIMILARITY_TEXTS.note,
          ]);
          await dialog.answer(TEN);
          expect(shownIn(dialog.screen()).names).toEqual(namesTo(7));
        },
        { fonts },
      );
      await settle();
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("開くたびに、背景の層（本体 .sim-dialog の親）を先頭に戻す。閉じるとき・中の操作・開いている間の描き直しでは動かさない", async () => {
    const scrollTo = vi.fn();
    await withDialog(
      async (dialog) => {
        expect(scrollTo).not.toHaveBeenCalled();
        dialog.update({ open: true });
        expect(scrollTo.mock.calls).toEqual([[0, 0]]);
        await dialog.answer(TEN);
        pick(dialog, 3);
        typeNumber(dialog, "表示する人数", "10");
        dialog.update({});
        dialog.update({ open: false });
        expect(scrollTo).toHaveBeenCalledTimes(1);
        dialog.update({ open: true });
        expect(scrollTo.mock.calls).toEqual([
          [0, 0],
          [0, 0],
        ]);
      },
      { open: false, scrollTo },
    );
  });
});

describe("（ID なし）見出しの塊の「類似分析」のボタン（SimilarityAction。11-5 §2.3.1・§3.9、11-4 §2.3.2）", () => {
  const PROPS = { resultId: "ResSelf", traits: TRAITS };

  it("ボタンの文字「類似分析」と、小さい「似た結果の人を探す」（先頭に全角空白）は、1 つの span の中にある。初めは閉じた形で、ポップアップの中身（題・数の入力）は無い", () => {
    const html = renderToStaticMarkup(createElement(SimilarityAction, PROPS));
    const button =
      '<button type="button" class="rd-btn rd-btn--similar"><span>類似分析<small>\u3000似た結果の人を探す</small></span></button>';
    expect(html.startsWith(button)).toBe(true);
    expect(html.slice(button.length)).toMatch(
      /^<dialog class="sim-layer" aria-labelledby="[^"]+"><div class="sim-dialog"><\/div><\/dialog>$/,
    );
  });

  it("押すと、押したボタンに焦点を移してから開く（閉じたときの焦点の戻り先。Safari は、クリックしたボタンに焦点を移さない）。onClose で閉じ、もう一度押すと開く。開閉しても、ボタンとポップアップは置いたままで、作り直さない。ポップアップには、本人の結果 ID と特性の名前を渡す", async () => {
    await withLiveComponents(
      () => import("@/components/admin/result/SimilarityAction"),
      ({ SimilarityAction: Action }, mountLive) => {
        const action = mountLive(Action, PROPS);
        const dialog = () => propsWith(action.tree(), "open");
        const placed = () => elementsIn(action.tree()).map(({ type, key }) => [type, key]);
        const closed = placed();
        expect(dialog()).toMatchObject({ open: false, ...PROPS });
        const focus = vi.fn(() => expect(dialog().open).toBe(false));
        for (const times of [1, 2]) {
          click(onlyElement(action.tree(), "button"), focus);
          expect(focus).toHaveBeenCalledTimes(times);
          expect(dialog()).toMatchObject({ open: true, ...PROPS });
          expect(placed()).toEqual(closed);
          (dialog().onClose as () => void)();
          expect(dialog().open).toBe(false);
        }
      },
    );
  });

  it("結果詳細のページは、見出しの塊の「類似分析」に、開いている受験の結果 ID と、特性の名前（項目順の 16 件の key と label だけ。点数と説明の文は渡さない）を渡す", () => {
    const scores = scoreAnswers(cyclicAnswers());
    const detail = {
      resultId: "ResSample0001",
      respondent: {
        respondentId: "RspSample0001",
        name: "テストテスト 01",
        occupationCode: 10,
        kind: "applicant",
        diagnosisExperience: "first_time",
        teamCode: "A",
        isExcluded: false,
      },
      submittedAt: "2026-04-04T15:30:00Z",
      scoringVersion: scores.scoringVersion,
      scores,
      reexamBadge: false,
    } as unknown as ResultDetailDto; // AI 解説の領域（ai）は、このページの部品が読まない
    const page = ResultDetailPage({ detail, view: buildResultDetailView(detail), aiArea: null });
    const { headActions } = onlyElement(page, ResultDetailBody).props as {
      readonly headActions: ResultHeadActions;
    };
    const { props } = onlyElement(headActions.similarity, SimilarityAction);
    expect(props).toEqual({ resultId: "ResSample0001", traits: TRAITS });
    expect(TRAITS.every(({ label }) => label !== "")).toBe(true);
  });
});

describe("（ID なし）印刷用ページは、類似分析の部品・文言・計算・CSS を読み込まない（11-5 §2.5.4・§3.8）", () => {
  const ROOT = new URL("../../../", import.meta.url);
  const pathOf = (file: string) => fileURLToPath(new URL(file, ROOT));
  /** import・export の行き先のうち、実行のときに読むもの（CSS を含む。import type・export type は除く） */
  const importsOf = (file: string): string[] => {
    const code = readFileSync(pathOf(file), "utf8").replace(
      /\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm,
      "$1",
    );
    const statement =
      /^(?:import|export)\s+(?!type\b)(?:[\w*{][^;"]*?\sfrom\s+)?"([^"]+)"(?:\s+with\s*\{[^}]*\})?;|\bimport\(\s*"([^"]+)"\s*\)/gm;
    return [...code.matchAll(statement)].flatMap((m) => {
      const target = m[1] ?? m[2]!;
      if (!target.startsWith("@/") && !target.startsWith(".")) return []; // パッケージ
      const base = target.startsWith("@/")
        ? target.slice(2)
        : posix.join(posix.dirname(file), target);
      const found = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, base].find((path) =>
        existsSync(pathOf(path)),
      );
      if (found === undefined) throw new Error(`${file} の行き先が見つからない: ${target}`);
      return [found];
    });
  };
  /** entry から import をたどって読むファイル */
  const filesFrom = (entry: string): Set<string> => {
    const seen = new Set([entry]);
    for (const file of seen) {
      if (/\.tsx?$/.test(file)) for (const target of importsOf(file)) seen.add(target);
    }
    return seen;
  };
  const PAGE = "app/(admin)/admin/results/[resultId]/page.tsx";
  const PRINT_PAGE = "app/(admin)/admin/results/[resultId]/print/page.tsx";
  const similarityFiles = (entry: string) =>
    [...filesFrom(entry)].filter((file) => /similar/i.test(file)).sort();

  it("結果詳細のページから読むファイルには、ポップアップの部品・文言・規則・CSS・書体がある（たどり方の確かめ）。印刷用ページから読むのは、画面の値を保つファイルが使う、入力の初めの値（similarity-inputs.ts）だけ", () => {
    expect(similarityFiles(PAGE)).toEqual(
      expect.arrayContaining([
        "components/admin/result/SimilarityAction.tsx",
        "components/admin/result/SimilarityDialog.tsx",
        "components/admin/result/similarity-fonts.css",
        "components/admin/result/similarity.css",
        "components/admin/result/similarity/PairPanel.tsx",
        "components/charts/SimilarityRadarSvg.tsx",
        "lib/presentation/similarity-inputs.ts",
        "lib/presentation/similarity-texts.ts",
        "lib/presentation/similarity-view.ts",
      ]),
    );
    expect(filesFrom(PRINT_PAGE)).toContain("components/admin/result/ResultHead.tsx");
    expect(similarityFiles(PRINT_PAGE)).toEqual(["lib/presentation/similarity-inputs.ts"]);
  });
});
