// M7-result-13 result-view-state.ts（11-4 §2.18・§3.5・§5.1）。画面の状態 5 項目（たたみ方・並び・項目の説明・第二候補・接し方の
// タブ）とクエリ（fold・sort・help・second・viewer）の往復、寛容な読み取り。セクションの id は 11-4 §2.1 の表を読んで比べる。
// M7-ai-03（11-6 §3.7.6・§5.1）: AI 解説の表示中のタブ aiTab とクエリ ai（既定 recruitment は省く、知らない値は既定。PR-7.9 の分）と、
// 経年比較のスコア比較で変化なしも出しているか aiKeinenFlat とクエリ kflat（既定の偽は省き、真は kflat=1。"1" のほかは偽。
// PR-7.11b の分）。11-6 §3.7.6 の表を読んで比べる。
// ID の無い分（11-5 §2.4.4・§3.5）: 画面の状態を PDF に写す形。7 項目をすべて既定でない値にした状態と、たたみ方の 128 通り・
// ほかの 6 項目の値の 2,448 通りが、印刷トークンの view の文字（encodeResultViewState(…).toString()）から元に戻ることと、
// いちばん長い view が 11-5 §3.5 の上限（1024 文字）より十分に短いこと
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { AI_ANALYSIS_KINDS } from "@/lib/ai/kinds";
import type { TraitSortOrder } from "@/lib/presentation/result-detail-rules";
import {
  decodeResultViewState,
  DEFAULT_RESULT_VIEW_STATE,
  encodeResultViewState,
  RESULT_SECTION_IDS,
  type ResultSectionId,
  type ResultViewState,
} from "@/lib/presentation/result-view-state";
import { SOCIAL_STYLE_KEYS, TRAIT_KEYS } from "@/lib/scoring/types";

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-4_結果詳細.md", import.meta.url),
  ),
  "utf8",
);
const AI_SPEC = readFileSync(
  fileURLToPath(new URL("../../../docs/基本設計/11_参照元の更新/11-6_AI解説.md", import.meta.url)),
  "utf8",
);
const PDF_SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-5_比較・類似分析・PDF.md", import.meta.url),
  ),
  "utf8",
);

/**
 * 往復を確かめる状態（たたみ方 [rs-tr, rs-rk]・平均との差・優劣性・第二候補あり・エミアブル・AI 解説は育成・定着のタブ・経年比較の
 * スコア比較は変化なしも出す）
 */
const FULL: ResultViewState = {
  folded: ["rs-tr", "rs-rk"],
  traitSort: "diff",
  traitHelp: "deliberateness",
  secondOpen: true,
  viewerStyle: "amiable",
  aiTab: "training",
  aiKeinenFlat: true,
};

describe("M7-result-13 result-view-state（画面の状態とクエリ）", () => {
  it("セクションの id は §2.1 の表の 7 つを上からの順（rs-ov〜rs-ss）", () => {
    const from = SPEC.indexOf("セクションと、目次・PDF（11-5）・テストが使う要素の id");
    const table = SPEC.slice(from, SPEC.indexOf("\n\n- ", from));
    const ids = [...table.matchAll(/^\| \S+ \| `(rs-[a-z]+)` \|/gm)].map((m) => m[1]);
    expect(ids).toEqual([...RESULT_SECTION_IDS]);
    expect(RESULT_SECTION_IDS).toEqual([
      "rs-ov",
      "rs-tr",
      "rs-rk",
      "rs-fit",
      "rs-pf",
      "rs-ln",
      "rs-ss",
    ]);
  });

  it("既定はすべて開く・点数の高い順・説明なし・第二候補なし・ドライビング・採用向けのタブ・変化なしを隠すで、クエリは空", () => {
    expect(DEFAULT_RESULT_VIEW_STATE).toEqual({
      folded: [],
      traitSort: "score",
      traitHelp: null,
      secondOpen: false,
      viewerStyle: "driving",
      aiTab: "recruitment",
      aiKeinenFlat: false,
    });
    expect(Object.isFrozen(DEFAULT_RESULT_VIEW_STATE)).toBe(true);
    expect(encodeResultViewState(DEFAULT_RESULT_VIEW_STATE).toString()).toBe("");
    expect(decodeResultViewState(new URLSearchParams())).toEqual(DEFAULT_RESULT_VIEW_STATE);
    expect(decodeResultViewState({})).toEqual(DEFAULT_RESULT_VIEW_STATE);
  });

  it("5 項目は fold・sort・help・second・viewer の 5 つのクエリで往復する（AI 解説のタブの ai と、経年比較の kflat と一緒に）", () => {
    const params = encodeResultViewState(FULL);
    expect([...params.entries()]).toEqual([
      ["fold", "rs-tr,rs-rk"],
      ["sort", "diff"],
      ["help", "deliberateness"],
      ["second", "1"],
      ["viewer", "amiable"],
      ["ai", "training"],
      ["kflat", "1"],
    ]);
    expect(decodeResultViewState(params)).toEqual(FULL);
    // 文字にしてから読む（PDF の要求・印刷トークンの形）、Next.js の searchParams の形（Record）
    expect(decodeResultViewState(new URLSearchParams(params.toString()))).toEqual(FULL);
    expect(decodeResultViewState(Object.fromEntries(params))).toEqual(FULL);
  });

  it("既定と同じ項目は省く", () => {
    const only = (state: Partial<ResultViewState>) =>
      encodeResultViewState({ ...DEFAULT_RESULT_VIEW_STATE, ...state }).toString();
    expect(only({ traitSort: "def" })).toBe("sort=def");
    expect(only({ traitHelp: "communication" })).toBe("help=communication");
    expect(only({ secondOpen: true })).toBe("second=1");
    expect(only({ viewerStyle: "analytical" })).toBe("viewer=analytical");
    expect(only({ viewerStyle: "driving", traitSort: "score", folded: [] })).toBe("");
    expect(new URLSearchParams(only({ folded: ["rs-ov"] })).get("fold")).toBe("rs-ov");
  });

  it("たたみ方は RESULT_SECTION_IDS の順に並べ直す（書くときも読むときも）", () => {
    expect(
      encodeResultViewState({
        ...DEFAULT_RESULT_VIEW_STATE,
        folded: ["rs-ss", "rs-ov", "rs-fit"],
      }).get("fold"),
    ).toBe("rs-ov,rs-fit,rs-ss");
    expect(decodeResultViewState({ fold: "rs-ss,rs-ov,rs-fit" }).folded).toEqual([
      "rs-ov",
      "rs-fit",
      "rs-ss",
    ]);
  });

  it("寛容に読む: 知らない id と重複は捨てる、決まった値以外は既定", () => {
    expect(decodeResultViewState({ fold: "rs-xx,rs-tr,rs-tr" }).folded).toEqual(["rs-tr"]);
    expect(decodeResultViewState({ fold: "" }).folded).toEqual([]);
    expect(decodeResultViewState({ sort: "zzz" }).traitSort).toBe("score");
    expect(decodeResultViewState({ help: "zzz" }).traitHelp).toBeNull();
    expect(decodeResultViewState({ second: "yes" }).secondOpen).toBe(false);
    expect(decodeResultViewState({ second: "1" }).secondOpen).toBe(true);
    expect(decodeResultViewState({ viewer: "zzz" }).viewerStyle).toBe("driving");
    expect(
      decodeResultViewState(
        new URLSearchParams(
          "fold=rs-xx,rs-tr,rs-tr&sort=zzz&help=zzz&second=yes&viewer=zzz&ai=zzz&kflat=yes",
        ),
      ),
    ).toEqual({ ...DEFAULT_RESULT_VIEW_STATE, folded: ["rs-tr"] });
    expect(decodeResultViewState({ sort: undefined, help: undefined })).toEqual(
      DEFAULT_RESULT_VIEW_STATE,
    );
  });

  it("配列のクエリは最初の値を読む（URLSearchParams も同じ名前の最初の値）", () => {
    expect(
      decodeResultViewState({
        fold: ["rs-rk,rs-tr", "rs-ov"],
        sort: ["def", "diff"],
        help: ["humility", "zzz"],
        second: ["1", "0"],
        viewer: ["expressive", "amiable"],
        ai: ["longitudinal", "training"],
        kflat: ["1", "0"],
      }),
    ).toEqual({
      folded: ["rs-tr", "rs-rk"],
      traitSort: "def",
      traitHelp: "humility",
      secondOpen: true,
      viewerStyle: "expressive",
      aiTab: "longitudinal",
      aiKeinenFlat: true,
    });
    expect(decodeResultViewState(new URLSearchParams("sort=def&sort=diff")).traitSort).toBe("def");
    expect(decodeResultViewState({ sort: [] }).traitSort).toBe("score");
  });

  it("読んだ状態は凍結され、書き換えられない", () => {
    const state = decodeResultViewState({ fold: "rs-tr" });
    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(state.folded)).toBe(true);
  });
});

describe("M7-ai-03 画面の状態の aiTab（11-6 §3.7.6。PR-7.9 の分）", () => {
  it("11-6 §3.7.6 の表: aiTab は既定 recruitment、クエリは ai=training・ai=longitudinal（既定なら省く）", () => {
    expect(AI_SPEC).toContain(
      '| `aiTab`（AI 解説の表示中のタブ） | `AiAnalysisKind` | `"recruitment"` | `ai=training`・`ai=longitudinal`（既定なら省く） |',
    );
    expect(DEFAULT_RESULT_VIEW_STATE.aiTab).toBe("recruitment");
  });

  it("書くとき: training → ai=training、longitudinal → ai=longitudinal、既定の recruitment は省く", () => {
    const only = (aiTab: ResultViewState["aiTab"]) =>
      encodeResultViewState({ ...DEFAULT_RESULT_VIEW_STATE, aiTab }).toString();
    expect(only("training")).toBe("ai=training");
    expect(only("longitudinal")).toBe("ai=longitudinal");
    expect(only("recruitment")).toBe("");
    expect(encodeResultViewState(DEFAULT_RESULT_VIEW_STATE).toString()).toBe("");
  });

  it("読むとき: ai=training・ai=longitudinal・ai=recruitment を読み、無い・知らない値（大文字・空を含む）は recruitment", () => {
    expect(decodeResultViewState({ ai: "training" }).aiTab).toBe("training");
    expect(decodeResultViewState({ ai: "longitudinal" }).aiTab).toBe("longitudinal");
    expect(decodeResultViewState({ ai: "recruitment" }).aiTab).toBe("recruitment");
    expect(decodeResultViewState(new URLSearchParams("ai=training")).aiTab).toBe("training");
    for (const ai of ["foo", "Training", "TRAINING", "", " training"]) {
      expect(decodeResultViewState({ ai }).aiTab, JSON.stringify(ai)).toBe("recruitment");
    }
    expect(decodeResultViewState({}).aiTab).toBe("recruitment");
    expect(decodeResultViewState({ ai: undefined }).aiTab).toBe("recruitment");
  });

  it("配列は最初の値を読む（URLSearchParams も同じ名前の最初の値）", () => {
    expect(decodeResultViewState({ ai: ["training", "longitudinal"] }).aiTab).toBe("training");
    expect(decodeResultViewState({ ai: ["foo", "training"] }).aiTab).toBe("recruitment");
    expect(decodeResultViewState({ ai: [] }).aiTab).toBe("recruitment");
    expect(decodeResultViewState(new URLSearchParams("ai=longitudinal&ai=training")).aiTab).toBe(
      "longitudinal",
    );
  });

  it("ほかの項目と一緒に往復する（書いて読むと元に戻る。文字にしてから読んでも、Record で読んでも同じ）", () => {
    for (const aiTab of ["recruitment", "training", "longitudinal"] as const) {
      const state: ResultViewState = { ...FULL, aiTab };
      const params = encodeResultViewState(state);
      expect(decodeResultViewState(params), aiTab).toEqual(state);
      expect(decodeResultViewState(new URLSearchParams(params.toString())), aiTab).toEqual(state);
      expect(decodeResultViewState(Object.fromEntries(params)), aiTab).toEqual(state);
    }
  });
});

describe("M7-ai-03 画面の状態の aiKeinenFlat（11-6 §3.7.6。kflat の分）", () => {
  it("11-6 §3.7.6 の表: aiKeinenFlat は真偽で既定は偽、クエリは kflat=1（偽なら省く）", () => {
    expect(AI_SPEC).toContain(
      "| `aiKeinenFlat`（経年比較のスコア比較で変化なしも出しているか） | 真偽 | 偽 | `kflat=1`（偽なら省く） |",
    );
    expect(DEFAULT_RESULT_VIEW_STATE.aiKeinenFlat).toBe(false);
  });

  it("書くとき: 真 → kflat=1、偽（既定）は省く。ai と一緒なら ai=training&kflat=1", () => {
    const only = (state: Partial<ResultViewState>) =>
      encodeResultViewState({ ...DEFAULT_RESULT_VIEW_STATE, ...state }).toString();
    expect(only({ aiKeinenFlat: true })).toBe("kflat=1");
    expect(only({ aiKeinenFlat: false })).toBe("");
    expect(only({ aiTab: "training", aiKeinenFlat: true })).toBe("ai=training&kflat=1");
    expect(only({ aiTab: "longitudinal", aiKeinenFlat: true })).toBe("ai=longitudinal&kflat=1");
  });

  it("読むとき: kflat=1 だけ真。無い・知らない値（0・true・空・空白の付いた 1 を含む）は偽", () => {
    expect(decodeResultViewState({ kflat: "1" }).aiKeinenFlat).toBe(true);
    expect(decodeResultViewState(new URLSearchParams("ai=training&kflat=1"))).toEqual({
      ...DEFAULT_RESULT_VIEW_STATE,
      aiTab: "training",
      aiKeinenFlat: true,
    });
    for (const kflat of ["0", "true", "yes", "", " 1", "1 ", "01"]) {
      expect(decodeResultViewState({ kflat }).aiKeinenFlat, JSON.stringify(kflat)).toBe(false);
    }
    expect(decodeResultViewState({}).aiKeinenFlat).toBe(false);
    expect(decodeResultViewState({ kflat: undefined }).aiKeinenFlat).toBe(false);
  });

  it("配列は最初の値を読む（URLSearchParams も同じ名前の最初の値）", () => {
    expect(decodeResultViewState({ kflat: ["1", "0"] }).aiKeinenFlat).toBe(true);
    expect(decodeResultViewState({ kflat: ["0", "1"] }).aiKeinenFlat).toBe(false);
    expect(decodeResultViewState({ kflat: [] }).aiKeinenFlat).toBe(false);
    expect(decodeResultViewState(new URLSearchParams("kflat=0&kflat=1")).aiKeinenFlat).toBe(false);
  });

  it("ほかの項目と一緒に往復する（書いて読むと元に戻る。文字にしてから読んでも、Record で読んでも同じ）", () => {
    for (const aiKeinenFlat of [false, true]) {
      for (const aiTab of ["recruitment", "longitudinal"] as const) {
        const state: ResultViewState = { ...FULL, aiTab, aiKeinenFlat };
        const params = encodeResultViewState(state);
        const name = `${aiTab} ${aiKeinenFlat}`;
        expect(decodeResultViewState(params), name).toEqual(state);
        expect(decodeResultViewState(new URLSearchParams(params.toString())), name).toEqual(state);
        expect(decodeResultViewState(Object.fromEntries(params)), name).toEqual(state);
      }
    }
  });
});

describe("画面の状態を PDF に写す形（11-5 §2.4.4・§3.5。印刷トークンの view）", () => {
  /** 印刷トークンの view の文字（encodeResultViewState(view).toString()。11-5 §3.5）と、印刷用ページが読む画面の状態 */
  const toView = (state: ResultViewState) => encodeResultViewState(state).toString();
  const fromView = (view: string) => decodeResultViewState(new URLSearchParams(view));

  /** 16の特性の並びのすべての値（足し忘れと余分は型で落ちる） */
  const TRAIT_SORT_ORDERS = Object.keys({
    score: true,
    diff: true,
    def: true,
  } satisfies Record<TraitSortOrder, true>) as TraitSortOrder[];

  /** たたみ方のすべての組み合わせ（7 つのセクションの部分集合。RESULT_SECTION_IDS の順） */
  const FOLDINGS: readonly (readonly ResultSectionId[])[] = Array.from(
    { length: 2 ** RESULT_SECTION_IDS.length },
    (_, mask) => RESULT_SECTION_IDS.filter((_, index) => (mask & (1 << index)) !== 0),
  );

  /** たたみ方のほかの 6 項目のすべての値の組み合わせ */
  function* otherItems(): Generator<Omit<ResultViewState, "folded">> {
    for (const traitSort of TRAIT_SORT_ORDERS) {
      for (const traitHelp of [null, ...TRAIT_KEYS]) {
        for (const secondOpen of [false, true]) {
          for (const viewerStyle of SOCIAL_STYLE_KEYS) {
            for (const aiTab of AI_ANALYSIS_KINDS) {
              for (const aiKeinenFlat of [false, true]) {
                yield { traitSort, traitHelp, secondOpen, viewerStyle, aiTab, aiKeinenFlat };
              }
            }
          }
        }
      }
    }
  }

  /** view の上限（11-5 §3.5 の検証のスキーマ） */
  const VIEW_MAX_LENGTH = Number(/`view: z\.string\(\)\.max\((\d+)\)`/.exec(PDF_SPEC)?.[1]);

  it("11-5 §3.5: 印刷トークンの view は 1024 文字まで", () => {
    expect(VIEW_MAX_LENGTH).toBe(1024);
  });

  it("既定だけなら view は空の文字で、空の文字は既定に戻る", () => {
    expect(toView(DEFAULT_RESULT_VIEW_STATE)).toBe("");
    expect(fromView("")).toEqual(DEFAULT_RESULT_VIEW_STATE);
  });

  it("7 項目をすべて既定でない値にしても、view の文字から元に戻る", () => {
    const changed: ResultViewState = {
      folded: [...RESULT_SECTION_IDS],
      traitSort: "def",
      traitHelp: "rule_compliance",
      secondOpen: true,
      viewerStyle: "analytical",
      aiTab: "longitudinal",
      aiKeinenFlat: true,
    };
    for (const key of Object.keys(changed) as (keyof ResultViewState)[]) {
      expect(changed[key], key).not.toEqual(DEFAULT_RESULT_VIEW_STATE[key]);
    }
    expect(fromView(toView(changed))).toEqual(changed);
  });

  it("たたみ方の 128 通り（ほかは既定）と、ほかの 6 項目の値の 2,448 通り（すべてたたむ）が、view の文字から元に戻る", () => {
    for (const folded of FOLDINGS) {
      const state = { ...DEFAULT_RESULT_VIEW_STATE, folded };
      expect(fromView(toView(state)), folded.join(",")).toEqual(state);
    }
    let count = 0;
    for (const items of otherItems()) {
      const state: ResultViewState = { folded: [...RESULT_SECTION_IDS], ...items };
      const view = toView(state);
      expect(fromView(view), view).toEqual(state);
      count += 1;
    }
    expect(count).toBe(3 * 17 * 2 * 4 * 3 * 2);
  });

  it("いちばん長い view（すべてたたむ・平均との差・名前のいちばん長い特性とスタイル・第二候補・経年比較・変化なしも）でも 200 文字未満で、上限の 1024 文字に届かない", () => {
    const longest: ResultViewState = {
      folded: [...RESULT_SECTION_IDS],
      traitSort: "diff",
      traitHelp: "rule_compliance",
      secondOpen: true,
      viewerStyle: "analytical",
      aiTab: "longitudinal",
      aiKeinenFlat: true,
    };
    const view = toView(longest);
    expect(view).toBe(
      "fold=rs-ov%2Crs-tr%2Crs-rk%2Crs-fit%2Crs-pf%2Crs-ln%2Crs-ss&sort=diff&help=rule_compliance" +
        "&second=1&viewer=analytical&ai=longitudinal&kflat=1",
    );
    // 項目ごとのクエリは互いに独立なので、たたみ方の 128 通り（ほかはいちばん長い値）と、ほかの 6 項目の 2,448 通り（すべて
    // たたむ）のどれもこの長さを超えなければ、どの組み合わせも超えない
    const lengths = [
      ...FOLDINGS.map((folded) => toView({ ...longest, folded }).length),
      ...Array.from(otherItems(), (items) => toView({ folded: longest.folded, ...items }).length),
    ];
    expect(Math.max(...lengths)).toBe(view.length);
    expect(view.length).toBe(141);
    expect(view.length).toBeLessThan(200);
    expect(view.length).toBeLessThan(VIEW_MAX_LENGTH);
  });
});
