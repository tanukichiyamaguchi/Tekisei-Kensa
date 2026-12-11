// M7-compare-18（11-5 §5.1）: PDF の要求のクエリの読み方 readPdfQuery（11-5 §3.4。lib/services/schemas/admin-results.ts。ルートが呼ぶ）。
// mode・scope の形の誤りは ZodError（handle() の変換 toApiError で 422 VALIDATION_ERROR）。画面の状態は寛容に読み、知らない値は既定。
// 読んだ画面の状態を encodeResultViewState(view).toString() にした文字が、印刷トークンの view（11-5 §3.5）の正規の形になる
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { toApiError } from "@/lib/services/http";
import { readPdfQuery } from "@/lib/services/schemas/admin-results";
import {
  DEFAULT_RESULT_VIEW_STATE,
  encodeResultViewState,
} from "@/lib/presentation/result-view-state";

const read = (query: string) => readPdfQuery(new URLSearchParams(query));

/** 読んで ZodError になり、handle() では 422 VALIDATION_ERROR（issue の path）になること */
function expect422(query: string, path: string) {
  let thrown: unknown;
  try {
    read(query);
  } catch (error) {
    thrown = error;
  }
  expect(thrown, query).toBeInstanceOf(ZodError);
  const apiError = toApiError(thrown);
  expect(apiError.status, query).toBe(422);
  expect(apiError.code, query).toBe("VALIDATION_ERROR");
  const issues = (apiError.details as { issues: ReadonlyArray<{ path: string }> }).issues;
  expect(
    issues.map((i) => i.path),
    query,
  ).toContain(path);
}

describe("M7-compare-18 readPdfQuery（11-5 §3.4）", () => {
  it("mode・scope・teamCode を読む（scope も teamCode も無ければ null）。画面の状態が無ければ既定", () => {
    expect(read("mode=full")).toEqual({
      mode: "full",
      scope: null,
      view: DEFAULT_RESULT_VIEW_STATE,
    });
    expect(read("mode=restricted&scope=organization")).toEqual({
      mode: "restricted",
      scope: { kind: "organization" },
      view: DEFAULT_RESULT_VIEW_STATE,
    });
    expect(read("mode=full&scope=team&teamCode=C").scope).toEqual({
      kind: "team",
      teamCode: "C",
    });
  });

  it("mode が無い・決まった値でないと 422（path は mode）", () => {
    expect422("", "mode");
    expect422("scope=organization", "mode");
    expect422("mode=x", "mode");
    expect422("mode=", "mode");
    expect422("mode=FULL", "mode");
  });

  it("scope・teamCode の形の誤りは 422（scope=team で teamCode が無い・teamCode が小文字・scope が決まった値でない・teamCode だけ・組織全体に teamCode）", () => {
    expect422("mode=full&scope=team", "teamCode");
    expect422("mode=full&scope=team&teamCode=a", "teamCode");
    expect422("mode=full&scope=x", "scope");
    expect422("mode=full&teamCode=A", "scope");
    expect422("mode=full&scope=organization&teamCode=A", "teamCode");
  });

  it("同じキーが 2 つあるときは最初の値を使う（mode・scope・teamCode と画面の状態。11-5 §3.4 の 1.1 版）", () => {
    expect(read("mode=full&mode=x").mode).toBe("full");
    expect422("mode=x&mode=full", "mode");
    expect(read("mode=full&scope=organization&scope=team").scope).toEqual({
      kind: "organization",
    });
    expect(read("mode=full&scope=team&teamCode=B&teamCode=C").scope).toEqual({
      kind: "team",
      teamCode: "B",
    });
    expect(read("mode=full&sort=diff&sort=def").view.traitSort).toBe("diff");
    expect(read("mode=full&ai=training&ai=longitudinal").view.aiTab).toBe("training");
  });

  it("画面の状態の知らない値は例外にせず既定にする（422 にしない）", () => {
    const { view } = read("mode=full&fold=rs-zz&sort=x&help=x&second=yes&viewer=x&ai=x&kflat=2");
    expect(view).toEqual(DEFAULT_RESULT_VIEW_STATE);
    expect(encodeResultViewState(view).toString()).toBe("");
  });

  it("画面の状態の 7 項目を読み、encodeResultViewState(view).toString() が正規の形になる（fold は RESULT_SECTION_IDS の順・カンマは %2C、項目は決まった順）", () => {
    const { mode, scope, view } = read(
      "mode=full&scope=team&teamCode=B&fold=rs-rk,rs-tr&sort=diff&viewer=amiable&ai=training&kflat=1&second=1&help=deliberateness",
    );
    expect({ mode, scope }).toEqual({ mode: "full", scope: { kind: "team", teamCode: "B" } });
    expect(view).toEqual({
      folded: ["rs-tr", "rs-rk"],
      traitSort: "diff",
      traitHelp: "deliberateness",
      secondOpen: true,
      viewerStyle: "amiable",
      aiTab: "training",
      aiKeinenFlat: true,
    });
    expect(encodeResultViewState(view).toString()).toBe(
      "fold=rs-tr%2Crs-rk&sort=diff&help=deliberateness&second=1&viewer=amiable&ai=training&kflat=1",
    );
  });
});
