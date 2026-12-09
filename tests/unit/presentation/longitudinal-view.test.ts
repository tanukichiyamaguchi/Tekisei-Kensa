// M7-keinen-01〜06（11-7 §5.1）: 経年比較のタブの画面の規則 lib/presentation/longitudinal-view.ts（11-7 §2.4・§2.6・§2.7・§2.10・
// §2.11・§3.8）。状態の決め方（decideLongitudinalScreen。PR-7.11b から、決め方に渡す見えている状態 shownLongitudinalStatus（この画面の
// 生成の要求の応答を待つ間は作成中、読み直しの 10 分の打ち切りの後は確認画面）を含む）、受験回の「{n}回目の」と受験日（nthLabel・
// formatExamDate）、ロック画面の本文（lockBody）、確認画面の警告（readyWarnings）、作成のボタンを押せるか（canPressGenerate。PR-7.11b
// から 404 の後の locked を含む）、氏名の比べ方と呼び方と検索
// （normName・shortName・filterCandidates）。ID の無い分: 表示制限か（isLongitudinalHidden）、§2.18 に無い固定の文字の関数
// （examButtonText・hereText）と組み合わせ画面の氏名（nameOrNone）、ほかの受験回を開く URL（longitudinalHref）、確認の枠の前回と今回
// （confirmPairOf）。
// 見本の氏名と ID は架空の値
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { AI_GENERATION_STATUSES, type AiGenerationStatus } from "@/lib/ai/types";
import { parseComparisonScope } from "@/lib/presentation/comparison-scope-params";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";
import {
  canPressGenerate,
  confirmPairOf,
  decideLongitudinalScreen,
  examButtonText,
  filterCandidates,
  formatExamDate,
  hereText,
  isLongitudinalHidden,
  lockBody,
  longitudinalHref,
  nameOrNone,
  normName,
  nthLabel,
  readyWarnings,
  shortName,
  shownLongitudinalStatus,
  type LongitudinalScreen,
  type LongitudinalSubView,
} from "@/lib/presentation/longitudinal-view";
import { decodeResultViewState } from "@/lib/presentation/result-view-state";
import { COMPATIBILITY_KEYS, RISK_KEYS, SOCIAL_STYLE_KEYS, TRAIT_KEYS } from "@/lib/scoring/types";
import type { LongitudinalAiDto, LongitudinalExamDto } from "@/lib/services/dto/ai";
import type { LongitudinalCandidateDto } from "@/lib/services/dto/longitudinal";

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-7_再受験と経年比較.md", import.meta.url),
  ),
  "utf8",
);

/** start の位置から end の手前まで（仕様書の節を切り出す） */
function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`見つからない: ${start}`);
  return text.slice(from, to);
}

const SECTION_2_4 = between(SPEC, "### 2.4 ", "### 2.5 ");
const SECTION_2_6_1 = between(SPEC, "#### 2.6.1 ", "#### 2.6.2 ");
const SECTION_2_7 = between(SPEC, "### 2.7 ", "### 2.8 ");
const SECTION_2_10_1 = between(SPEC, "#### 2.10.1 ", "#### 2.10.2 ");

const IDEOGRAPHIC_SPACE = "\u3000";

/** Asia/Tokyo（UTC+9）の年月日と時刻の Date */
function tokyo(y: number, m: number, d: number, h = 12, min = 0): Date {
  return new Date(Date.UTC(y, m - 1, d, h - 9, min));
}

const allOf = <K extends string>(keys: readonly K[], value: number) =>
  Object.fromEntries(keys.map((key) => [key, value])) as Record<K, number>;

/** 応答の 1 回分の受験（架空の値） */
function exam(overrides: Partial<LongitudinalExamDto> = {}): LongitudinalExamDto {
  return {
    resultId: "result-now",
    submittedAt: tokyo(2026, 10, 20).toISOString(),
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

const PREVIOUS = exam({ resultId: "result-prev", submittedAt: tokyo(2025, 10, 3).toISOString() });

/** 生成済みのレポート（7.11a の応答では作らない形。状態の決め方と押せる条件だけに使う） */
const LATEST = {
  aiAnalysisId: "analysis-1",
  provider: "stub",
  model: "claude-opus-5",
  promptVersion: "longitudinal-v1",
  generatedAt: "2026-10-21T00:00:00.000Z",
  reliability: 80,
  output: {},
  previousResultId: "result-prev",
  trainingContext: null,
  usedTrainingAction: false,
} as unknown as NonNullable<LongitudinalAiDto["latest"]>;

/** 経年比較の応答（既定は前回も次の受験も無い、生成前） */
function dto(overrides: Partial<LongitudinalAiDto> = {}): LongitudinalAiDto {
  return {
    status: "not_generated",
    startedAt: null,
    error: null,
    enabled: true,
    access: "visible",
    current: exam(),
    previous: null,
    next: null,
    links: {
      exams: [],
      nextResultId: null,
      reexamLink: null,
      generatedAt: "2026-11-05T03:00:00.000Z",
    },
    latest: null,
    ...overrides,
  };
}

const NEXT_VISIBLE = { visible: true, submittedAt: "2027-10-25T03:00:00.000Z" } as const;
const NEXT_HIDDEN = { visible: false, submittedAt: null } as const;

describe("M7-keinen-01 decideLongitudinalScreen（§2.4 の表の順）", () => {
  const decide = (d: LongitudinalAiDto, sub: LongitudinalSubView = null, status = d.status) =>
    decideLongitudinalScreen({ dto: d, status, sub });

  it("表示制限（access が hidden）は、操作の画面が開いていても、作成中でも hidden", () => {
    const hidden = dto({ access: "hidden", next: NEXT_VISIBLE });
    for (const sub of [null, "pick", "req"] as const) {
      expect(decide(hidden, sub), String(sub)).toBe("hidden");
      expect(decide(hidden, sub, "generating"), String(sub)).toBe("hidden");
    }
  });

  it("状態が generating（フックの値）なら、専用リンク画面・組み合わせ画面が開いていても generating", () => {
    for (const sub of [null, "pick", "req"] as const) {
      expect(decide(dto({ previous: PREVIOUS }), sub, "generating"), String(sub)).toBe(
        "generating",
      );
      expect(decide(dto(), sub, "generating"), String(sub)).toBe("generating");
    }
    // 応答の status ではなく、渡した status で決める
    expect(decide(dto({ status: "generating", previous: PREVIOUS }), null, "failed")).toBe("ready");
  });

  it("組み合わせ画面（pick）は、レポートがあっても、次の受験があっても pick", () => {
    expect(decide(dto({ previous: PREVIOUS, latest: LATEST }), "pick")).toBe("pick");
    expect(decide(dto({ next: NEXT_VISIBLE }), "pick")).toBe("pick");
    expect(decide(dto({ next: NEXT_HIDDEN }), "pick")).toBe("pick");
    expect(decide(dto(), "pick")).toBe("pick");
  });

  it("専用リンク画面（req）は next が null のときだけ。次の受験があれば基本の状態", () => {
    expect(decide(dto(), "req")).toBe("req");
    expect(decide(dto({ previous: PREVIOUS }), "req")).toBe("req");
    expect(decide(dto({ next: NEXT_VISIBLE }), "req")).toBe("newer");
    expect(decide(dto({ next: NEXT_HIDDEN }), "req")).toBe("hiddenNext");
    expect(decide(dto({ previous: PREVIOUS, next: NEXT_VISIBLE }), "req")).toBe("ready");
    expect(decide(dto({ previous: PREVIOUS, latest: LATEST, next: NEXT_HIDDEN }), "req")).toBe(
      "report",
    );
  });

  it("そのあと report（latest あり）→ ready（previous あり）→ newer（next が見える）→ hiddenNext（next が見えない）→ lock", () => {
    expect(decide(dto({ previous: PREVIOUS, latest: LATEST, next: NEXT_VISIBLE }))).toBe("report");
    expect(decide(dto({ previous: PREVIOUS, next: NEXT_VISIBLE }))).toBe("ready");
    expect(decide(dto({ previous: PREVIOUS, next: NEXT_HIDDEN }))).toBe("ready");
    expect(decide(dto({ next: NEXT_VISIBLE }))).toBe("newer");
    expect(decide(dto({ next: NEXT_HIDDEN }))).toBe("hiddenNext");
    expect(decide(dto())).toBe("lock");
    // 生成済み（completed）でも latest が無ければ確認画面、failed も確認画面
    expect(decide(dto({ previous: PREVIOUS, status: "completed" }))).toBe("ready");
    expect(decide(dto({ previous: PREVIOUS, status: "failed" }))).toBe("ready");
  });

  it("§2.4 の表の 8 つの状態の並び（1 表示制限・2 作成中・3 組み合わせと専用リンク・4 レポート・5 確認画面・6 案内・7 表示制限・8 ロック画面）", () => {
    const rows = [...SECTION_2_4.matchAll(/^\| (\d) \| ([^|]+) \| /gm)].map((m) => m[2]!.trim());
    expect(rows).toEqual([
      "表示制限",
      "作成中",
      "組み合わせ・専用リンク",
      "レポート",
      "確認画面",
      "新しい受験の案内",
      "表示制限",
      "ロック画面",
    ]);
    const screens: LongitudinalScreen[] = [
      decide(dto({ access: "hidden" })),
      decide(dto(), null, "generating"),
      decide(dto(), "pick"),
      decide(dto({ previous: PREVIOUS, latest: LATEST })),
      decide(dto({ previous: PREVIOUS })),
      decide(dto({ next: NEXT_VISIBLE })),
      decide(dto({ next: NEXT_HIDDEN })),
      decide(dto()),
    ];
    expect(screens).toEqual([
      "hidden",
      "generating",
      "pick",
      "report",
      "ready",
      "newer",
      "hiddenNext",
      "lock",
    ]);
  });

  it("見えている状態（shownLongitudinalStatus）: この画面の生成の要求の応答を待つ間は generating、読み直しが 10 分たっても generating なら not_generated、それ以外は status のまま", () => {
    for (const status of AI_GENERATION_STATUSES) {
      for (const pollingTimedOut of [false, true]) {
        expect(
          shownLongitudinalStatus({ status, requesting: true, pollingTimedOut }),
          `${status} ${pollingTimedOut}`,
        ).toBe("generating");
      }
      expect(shownLongitudinalStatus({ status, requesting: false, pollingTimedOut: false })).toBe(
        status,
      );
      expect(shownLongitudinalStatus({ status, requesting: false, pollingTimedOut: true })).toBe(
        status === "generating" ? "not_generated" : status,
      );
    }
  });

  it("見えている状態で決める: 押したらすぐ作成中（確認画面・失敗の後でも）、読み直しの 10 分の打ち切りの後は確認画面に戻る（作成中の画面のままにしない。11-6 §2.6.4）", () => {
    const shown = (
      d: LongitudinalAiDto,
      requesting: boolean,
      pollingTimedOut: boolean,
      sub: LongitudinalSubView = null,
    ) =>
      decideLongitudinalScreen({
        dto: d,
        status: shownLongitudinalStatus({ status: d.status, requesting, pollingTimedOut }),
        sub,
      });
    const ready = dto({ previous: PREVIOUS });
    expect(shown(ready, false, false)).toBe("ready");
    expect(shown(ready, true, false)).toBe("generating");
    expect(
      shown(dto({ previous: PREVIOUS, status: "failed", error: "timeout" }), true, false),
    ).toBe("generating");
    const stuck = dto({ previous: PREVIOUS, status: "generating" });
    expect(shown(stuck, false, false)).toBe("generating");
    expect(shown(stuck, false, true)).toBe("ready");
    // 表示制限は、作成中でも打ち切りの後でも hidden（状態を出さない）
    const hidden = dto({ access: "hidden", status: "generating" });
    expect(shown(hidden, false, false)).toBe("hidden");
    expect(shown(hidden, true, false)).toBe("hidden");
    expect(shown(hidden, false, true)).toBe("hidden");
    // 打ち切りの後に組み合わせ画面を開いたときは pick
    expect(shown(stuck, false, true, "pick")).toBe("pick");
  });
});

describe("（ID なし）isLongitudinalHidden（§2.3 の状態 1・7）", () => {
  it("access が hidden（状態 1）か、前回が無く次の受験が見えない（状態 7）ときだけ真", () => {
    expect(isLongitudinalHidden(dto({ access: "hidden" }))).toBe(true);
    expect(isLongitudinalHidden(dto({ access: "hidden", next: NEXT_VISIBLE }))).toBe(true);
    expect(isLongitudinalHidden(dto({ next: NEXT_HIDDEN }))).toBe(true);
    expect(isLongitudinalHidden(dto({ next: NEXT_VISIBLE }))).toBe(false);
    expect(isLongitudinalHidden(dto({ previous: PREVIOUS, next: NEXT_HIDDEN }))).toBe(false);
    expect(isLongitudinalHidden(dto())).toBe(false);
  });

  it("基本の状態（操作の画面なし・作成中でない）が hidden か hiddenNext のときと同じ（応答に起き得る組み合わせで）", () => {
    for (const access of ["visible", "hidden"] as const) {
      for (const previous of [null, PREVIOUS]) {
        for (const next of [null, NEXT_VISIBLE, NEXT_HIDDEN]) {
          for (const latest of [null, LATEST]) {
            // latest は前回があり表示制限でないときだけ入る（11-6 §3.6）
            if (latest !== null && (previous === null || access === "hidden")) continue;
            const d = dto({ access, previous, next, latest });
            const screen = decideLongitudinalScreen({ dto: d, status: "not_generated", sub: null });
            expect(
              isLongitudinalHidden(d),
              `${access} ${previous?.resultId} ${next?.visible} ${screen}`,
            ).toBe(screen === "hidden" || screen === "hiddenNext");
          }
        }
      }
    }
  });
});

describe("M7-keinen-02 nthLabel・formatExamDate（§2.6.1・§2.6.2）", () => {
  const exams = [
    { resultId: "result-a", submittedAt: "2025-10-03T03:00:00.000Z" },
    { resultId: "result-b", submittedAt: "2026-10-20T03:00:00.000Z" },
    { resultId: "result-c", submittedAt: "2027-10-25T03:00:00.000Z" },
  ];

  it("並び [A, B, C] の B は「2回目の」、並びに無ければ「新しい」（「2回目の結果を開く」「新しい結果を開く」）", () => {
    expect(nthLabel(exams, "result-a")).toBe("1回目の");
    expect(nthLabel(exams, "result-b")).toBe("2回目の");
    expect(nthLabel(exams, "result-c")).toBe("3回目の");
    expect(nthLabel(exams, "result-z")).toBe("新しい");
    expect(nthLabel([], "result-a")).toBe("新しい");
    expect(KH_TEXTS.openNth(nthLabel(exams, "result-b"))).toBe("2回目の結果を開く");
    expect(KH_TEXTS.openNth(nthLabel(exams, "result-z"))).toBe("新しい結果を開く");
    expect(between(SPEC, "#### 2.6.2 ", "#### 2.6.3 ")).toContain(
      "並びに見つからなければ「新しい」（「新しい結果を開く」）",
    );
  });

  it("東京で同じ日の 2026-10-03T15:30Z と 2026-10-04T05:30Z を並べると「2026年10月4日 00:30」「2026年10月4日 14:30」。1 つだけなら時刻なし", () => {
    const a = new Date("2026-10-03T15:30:00.000Z");
    const b = new Date("2026-10-04T05:30:00.000Z");
    expect(formatExamDate(a, [a, b])).toBe("2026年10月4日 00:30");
    expect(formatExamDate(b, [a, b])).toBe("2026年10月4日 14:30");
    expect(formatExamDate(a, [a])).toBe("2026年10月4日");
    expect(formatExamDate(b, [b])).toBe("2026年10月4日");
  });

  it("時刻は同じ日の受験にだけ付ける（ほかの日の受験は時刻なし。並びに 3 つ以上でも同じ）", () => {
    const a = new Date("2026-10-03T15:30:00.000Z"); // 東京 10-04 00:30
    const b = new Date("2026-10-04T05:30:00.000Z"); // 東京 10-04 14:30
    const c = new Date("2026-10-03T14:59:00.000Z"); // 東京 10-03 23:59
    const d = new Date("2026-10-04T15:00:00.000Z"); // 東京 10-05 00:00
    const all = [c, a, b, d];
    expect(all.map((x) => formatExamDate(x, all))).toEqual([
      "2026年10月3日",
      "2026年10月4日 00:30",
      "2026年10月4日 14:30",
      "2026年10月5日",
    ]);
    // 時と分は 2 けた（ゼロ埋め）
    const early = new Date("2026-10-04T00:05:00.000Z"); // 東京 10-04 09:05
    expect(formatExamDate(early, [early, a])).toBe("2026年10月4日 09:05");
    expect(SECTION_2_6_1).toContain("「 HH:MM」（24 時間・ゼロ埋め。前に半角の空白）");
  });

  it("実行環境の時間帯（TZ）に左右されない", () => {
    const original = process.env.TZ;
    try {
      for (const tz of ["UTC", "Asia/Tokyo", "America/Los_Angeles"]) {
        process.env.TZ = tz;
        const a = new Date("2026-10-03T15:30:00.000Z");
        const b = new Date("2026-10-04T05:30:00.000Z");
        expect(formatExamDate(a, [a, b]), tz).toBe("2026年10月4日 00:30");
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
});

describe("M7-keinen-03 lockBody（§2.7）", () => {
  const bodyText = (submittedAt: Date, now: Date) => {
    const body = lockBody(submittedAt, now);
    return body.young ? KH_TEXTS.lockYoung(body.ym) : KH_TEXTS.lockOld(body.ym);
  };

  it("受験日 東京 2026-10-13・基準時刻 2026-11-05 → young・「2027年10月」で、本文は参照元の画面と同じ", () => {
    const submittedAt = tokyo(2026, 10, 13, 10);
    const now = tokyo(2026, 11, 5, 9);
    expect(lockBody(submittedAt, now)).toEqual({ young: true, ym: "2027年10月" });
    expect(bodyText(submittedAt, now)).toBe(
      "再受験の目安は2027年10月です。役割が変わった時などは、今すぐ依頼できます。",
    );
    expect(SECTION_2_7).toContain(`「${bodyText(submittedAt, now)}」（参照元の画面と同じ）`);
  });

  it("月数 10 は young、11 は young でなく受験の年月の文（2025-11-05 → 2026-10-04 と 2026-10-05）", () => {
    const submittedAt = tokyo(2025, 11, 5);
    expect(lockBody(submittedAt, tokyo(2026, 10, 4))).toEqual({ young: true, ym: "2026年11月" });
    expect(lockBody(submittedAt, tokyo(2026, 10, 5))).toEqual({ young: false, ym: "2025年11月" });
    expect(bodyText(submittedAt, tokyo(2026, 10, 5))).toBe(
      "再受験すると、この結果（2025年11月受験）とAIが比較します。",
    );
    expect(bodyText(submittedAt, tokyo(2026, 10, 4))).toBe(
      "再受験の目安は2026年11月です。役割が変わった時などは、今すぐ依頼できます。",
    );
  });

  it("月数は東京の暦日で数える（UTC では前日の受験も、東京の日付で 11 か月になる）", () => {
    const submittedAt = new Date("2025-11-04T15:30:00.000Z"); // 東京 2025-11-05 00:30
    expect(lockBody(submittedAt, new Date("2026-10-04T15:00:00.000Z")).young).toBe(false); // 東京 10-05
    expect(lockBody(submittedAt, new Date("2026-10-04T14:59:59.999Z")).young).toBe(true); // 東京 10-04
  });
});

describe("M7-keinen-04 readyWarnings（§2.11 の 3）", () => {
  it("5 つの警告は 前回の受験日が後 → 氏名 → 信頼係数 → 算出されていない項目 → 常に最後 の順", () => {
    const previous = exam({
      resultId: "result-prev",
      submittedAt: tokyo(2026, 10, 21).toISOString(),
      respondentName: "見本 太郎",
      reliability: 35.55,
    });
    const current = exam({
      submittedAt: tokyo(2026, 10, 20).toISOString(),
      scores: { ...exam().scores, risks: allOf(RISK_KEYS, 0) },
    });
    expect(readyWarnings({ previous, current })).toEqual([
      { kind: "order" },
      { kind: "name", prevName: "見本 太郎" },
      { kind: "trust", text: "前回 35.5%" },
      { kind: "blank", text: "今回：リスク" },
      { kind: "final" },
    ]);
  });

  it("当てはまらない警告は出ず、最後の 1 つはいつも出る", () => {
    expect(readyWarnings({ previous: PREVIOUS, current: exam() })).toEqual([{ kind: "final" }]);
  });

  it("氏名は半角・全角の空白を除いて比べる（「見本」と「花子」を全角の空白で区切った氏名と半角の空白で区切った氏名は同じ、「見本 太郎」は違い、prevName は前回の氏名）", () => {
    const named = (prevName: string, nowName: string) =>
      readyWarnings({
        previous: exam({ ...PREVIOUS, respondentName: prevName }),
        current: exam({ respondentName: nowName }),
      });
    expect(named(`見本${IDEOGRAPHIC_SPACE}花子`, "見本 花子")).toEqual([{ kind: "final" }]);
    expect(named("見本花子", " 見本 花子 ")).toEqual([{ kind: "final" }]);
    expect(named("見本 太郎", "見本 花子")).toEqual([
      { kind: "name", prevName: "見本 太郎" },
      { kind: "final" },
    ]);
  });

  it("信頼係数 35.55 の前回 → 括弧の中は「前回 35.5%」。今回だけ・両方の形も 11-6 の lowTrustText のまま", () => {
    const trustOf = (prev: number, now: number) =>
      readyWarnings({
        previous: exam({ ...PREVIOUS, reliability: prev }),
        current: exam({ reliability: now }),
      }).find((w) => w.kind === "trust");
    expect(trustOf(35.55, 80)).toEqual({ kind: "trust", text: "前回 35.5%" });
    expect(trustOf(80, 39.99)).toEqual({ kind: "trust", text: "今回 39.9%" });
    expect(trustOf(35.55, 38.9)).toEqual({ kind: "trust", text: "前回 35.5%・今回 38.9%" });
    expect(trustOf(40, 82)).toBeUndefined();
    expect(KH_TEXTS.warnTrust("前回 35.5%")[0]).toBe(
      "信頼係数が40%未満の回があります（前回 35.5%）。落ち着いて答えられなかった可能性があり、",
    );
  });

  it("リスクがすべて 0 の今回 → 「今回：リスク」。前回と今回の両方の形も 11-6 の blankNoteText のまま", () => {
    const blankOf = (previous: LongitudinalExamDto, current: LongitudinalExamDto) =>
      readyWarnings({ previous, current }).find((w) => w.kind === "blank");
    const noRisk = { ...exam().scores, risks: allOf(RISK_KEYS, 0) };
    const noStyle = { ...exam().scores, socialStyles: allOf(SOCIAL_STYLE_KEYS, 0) };
    expect(blankOf(PREVIOUS, exam({ scores: noRisk }))).toEqual({
      kind: "blank",
      text: "今回：リスク",
    });
    expect(blankOf(exam({ ...PREVIOUS, scores: noStyle }), exam({ scores: noRisk }))).toEqual({
      kind: "blank",
      text: "前回：ソーシャルスタイル／今回：リスク",
    });
    expect(KH_TEXTS.warnBlank("今回：リスク")[0]).toBe(
      "算出されていない項目があります（今回：リスク）。",
    );
  });

  it("前回の受験日が今回と同じ日時なら order は出ない（後のときだけ）", () => {
    const at = tokyo(2026, 10, 20).toISOString();
    expect(
      readyWarnings({
        previous: exam({ ...PREVIOUS, submittedAt: at }),
        current: exam({ submittedAt: at }),
      }),
    ).toEqual([{ kind: "final" }]);
  });
});

describe("M7-keinen-05 canPressGenerate（§2.11.1）", () => {
  const ready = dto({ previous: PREVIOUS });
  const press = (
    d: LongitudinalAiDto,
    status: AiGenerationStatus = d.status,
    startedHere = false,
    locked?: boolean,
  ) =>
    canPressGenerate(
      locked === undefined
        ? { dto: d, status, startedHere }
        : { dto: d, status, startedHere, locked },
    );

  it("確認画面ですべての条件を満たすと真（失敗の後も押し直せる）", () => {
    expect(press(ready)).toBe(true);
    expect(press(dto({ previous: PREVIOUS, status: "failed", error: "timeout" }))).toBe(true);
  });

  it("この画面で作成中、状態 generating、前回なし、表示制限、レポートあり、前回の受験日が後、enabled が偽のどれかで偽", () => {
    expect(press(ready, "not_generated", true)).toBe(false); // この画面で作成中
    expect(press(ready, "generating")).toBe(false); // 状態が generating
    expect(press(dto())).toBe(false); // 前回なし
    expect(press(dto({ previous: PREVIOUS, access: "hidden" }))).toBe(false); // 表示制限
    expect(press(dto({ previous: PREVIOUS, latest: LATEST }))).toBe(false); // レポートあり
    const later = exam({ ...PREVIOUS, submittedAt: tokyo(2026, 10, 21).toISOString() });
    expect(press(dto({ previous: later }))).toBe(false); // 前回の受験日が後
    expect(press(dto({ previous: PREVIOUS, enabled: false }))).toBe(false); // 有効でない
  });

  it("どの状態でも、条件の 1 つが欠ければ押せない（状態は渡した値で見る）", () => {
    for (const status of AI_GENERATION_STATUSES) {
      expect(press(ready, status), status).toBe(status !== "generating");
      expect(press(ready, status, true), status).toBe(false);
      expect(press(dto({ previous: PREVIOUS, enabled: false }), status), status).toBe(false);
      expect(press(ready, status, false, true), status).toBe(false);
    }
  });

  it("この画面の生成の要求が 404 だった後（locked）は、ほかの条件を満たしても押せない（11-6 §2.6.4 の表の 404）。locked を省くか偽なら今のまま", () => {
    expect(press(ready, "not_generated", false, true)).toBe(false);
    expect(press(dto({ previous: PREVIOUS, status: "failed" }), "failed", false, true)).toBe(false);
    expect(press(ready, "not_generated", false, false)).toBe(true);
    expect(press(ready, "not_generated", false)).toBe(true);
    expect(
      canPressGenerate({
        dto: ready,
        status: "not_generated",
        startedHere: false,
        locked: undefined,
      }),
    ).toBe(true);
  });

  it("読み直しの 10 分の打ち切りの後は、見えている状態（not_generated）で押せる（この画面で始めた作成の最中でなければ）", () => {
    const stuck = dto({ previous: PREVIOUS, status: "generating" });
    const status = shownLongitudinalStatus({
      status: stuck.status,
      requesting: false,
      pollingTimedOut: true,
    });
    expect(press(stuck, status)).toBe(true);
    expect(press(stuck, stuck.status)).toBe(false);
  });
});

describe("M7-keinen-06 normName・shortName・filterCandidates（§2.10.1・§3.8）", () => {
  it("normName は半角・全角の空白をすべて除く（タブなどほかの文字は残す）", () => {
    expect(normName(`見本${IDEOGRAPHIC_SPACE}花子 `)).toBe("見本花子");
    expect(normName(" 見 本 ")).toBe("見本");
    expect(normName("見本\t花子")).toBe("見本\t花子");
    expect(normName("")).toBe("");
  });

  it("shortName は名字があれば「{名字}さん」、氏名が空・空白だけなら「この方」", () => {
    expect(shortName("見本 花子")).toBe("見本さん");
    expect(shortName(`見本${IDEOGRAPHIC_SPACE}花子`)).toBe("見本さん");
    expect(shortName("見本花子")).toBe("見本花子さん");
    expect(shortName("")).toBe("この方");
    expect(shortName(`${IDEOGRAPHIC_SPACE} `)).toBe("この方");
    expect(KH_TEXTS.lockTitle1(shortName("見本 花子"))).toBe("前回の受験から、見本さんは");
  });

  const list = [
    { resultId: "result-1", name: "見本 花子" },
    { resultId: "result-2", name: "見本花子" },
    { resultId: "result-3", name: "別人 一郎" },
  ];
  const idsOf = (rows: readonly { resultId: string }[]) => rows.map((row) => row.resultId);

  it("検索「見本」で「見本 花子」「見本花子」が残り、「別人 一郎」が消える。「見本」の後に全角の空白を付けても同じ。空の検索は全件", () => {
    expect(idsOf(filterCandidates(list, "見本"))).toEqual(["result-1", "result-2"]);
    expect(idsOf(filterCandidates(list, `見本${IDEOGRAPHIC_SPACE}`))).toEqual([
      "result-1",
      "result-2",
    ]);
    expect(idsOf(filterCandidates(list, "本花"))).toEqual(["result-1", "result-2"]); // 空白を除いた氏名で比べる
    expect(idsOf(filterCandidates(list, "一郎"))).toEqual(["result-3"]);
    expect(idsOf(filterCandidates(list, "別人 太郎"))).toEqual([]);
    expect(filterCandidates(list, "")).toEqual(list);
    expect(filterCandidates(list, `  ${IDEOGRAPHIC_SPACE}`)).toEqual(list);
  });

  it("大文字小文字はそのまま比べる", () => {
    const latin = [
      { resultId: "result-1", name: "Mihon Hanako" },
      { resultId: "result-2", name: "mihon hanako" },
    ];
    expect(idsOf(filterCandidates(latin, "mihon"))).toEqual(["result-2"]);
    expect(idsOf(filterCandidates(latin, "Mihon"))).toEqual(["result-1"]);
    expect(idsOf(filterCandidates(latin, "MIHON"))).toEqual([]);
  });
});

describe("（ID なし）examButtonText・hereText・nameOrNone（§2.18 に無い固定の文字と、空の氏名の表示）", () => {
  it("受験回のボタンは「{n}回目｜{受験日}」（区切りは全角の縦線 U+FF5C）", () => {
    expect(examButtonText(2, "2026年10月4日 14:30")).toBe("2回目｜2026年10月4日 14:30");
    expect(examButtonText(1, "2025年10月3日").codePointAt(3)).toBe(0xff5c);
    expect(SECTION_2_6_1).toContain("ボタン「{n}回目｜{受験日}」");
  });

  it("いま開いている結果は「{氏名}｜{受験日} 受験」。氏名が空なら「（氏名なし）」", () => {
    expect(hereText("見本 花子", "2026年10月20日")).toBe("見本 花子｜2026年10月20日 受験");
    expect(hereText("", "2026年10月20日")).toBe("（氏名なし）｜2026年10月20日 受験");
    expect(SECTION_2_10_1).toContain("太字（#2C3540・太さ 900）で「{氏名}｜{受験日} 受験」");
  });

  it("組み合わせ画面の氏名（nameOrNone。いま開いている結果・候補の行・確認の枠が使う）: 空なら「（氏名なし）」（KH_TEXTS.noName）、ほかはそのまま", () => {
    expect(nameOrNone("")).toBe("（氏名なし）");
    expect(nameOrNone("")).toBe(KH_TEXTS.noName);
    expect(nameOrNone("見本 花子")).toBe("見本 花子");
    expect(nameOrNone(" ")).toBe(" ");
    expect(SECTION_2_10_1).toContain("氏名 `.pn`（13.5px・太さ 900。空なら「（氏名なし）」）");
  });
});

describe("（ID なし）longitudinalHref（§2.6.1 の開き方）", () => {
  it("/admin/results/{resultId} に今の URL の scope・teamCode を残し、ai=longitudinal を付ける（ほかのクエリは残さない）", () => {
    expect(longitudinalHref("result-b", "")).toBe("/admin/results/result-b?ai=longitudinal");
    expect(longitudinalHref("result-b", "?scope=organization&fold=rs-tr&ai=training&kflat=1")).toBe(
      "/admin/results/result-b?scope=organization&ai=longitudinal",
    );
    expect(longitudinalHref("result-b", "scope=team&teamCode=A")).toBe(
      "/admin/results/result-b?scope=team&teamCode=A&ai=longitudinal",
    );
  });

  it("正しくない比較組織は残さない。結果の ID は encodeURIComponent する", () => {
    expect(longitudinalHref("result-b", "?scope=team&teamCode=a")).toBe(
      "/admin/results/result-b?ai=longitudinal",
    );
    expect(longitudinalHref("result-b", "?scope=all")).toBe(
      "/admin/results/result-b?ai=longitudinal",
    );
    expect(longitudinalHref("a/b&c", "")).toBe("/admin/results/a%2Fb%26c?ai=longitudinal");
  });

  it("開いた先の結果詳細は、画面の状態の aiTab が経年比較で、比較組織も同じ（11-6 §3.7.6 の ai=longitudinal）", () => {
    const query = new URLSearchParams(
      longitudinalHref("result-b", "?scope=team&teamCode=B").split("?")[1],
    );
    expect(decodeResultViewState(Object.fromEntries(query)).aiTab).toBe("longitudinal");
    expect(
      parseComparisonScope({
        scope: query.get("scope") ?? undefined,
        teamCode: query.get("teamCode") ?? undefined,
      }),
    ).toEqual({ kind: "team", teamCode: "B" });
  });
});

describe("（ID なし）confirmPairOf（§2.10.3）", () => {
  const current = { name: "見本 花子", submittedAt: "2026-10-20T03:00:00.000Z" };
  const candidate = (later: boolean): LongitudinalCandidateDto => ({
    resultId: "result-other",
    name: "見本 花子",
    submittedAt: later ? "2027-10-25T03:00:00.000Z" : "2025-10-03T03:00:00.000Z",
    later,
    sameName: true,
  });

  it("候補が今回より後なら 前回 = 今回・今回 = 候補で、いま開いている結果は前回の側", () => {
    const pair = confirmPairOf(current, candidate(true));
    expect(pair).toEqual({ prev: current, now: candidate(true), hereIsPrev: true });
  });

  it("候補が今回より前なら 前回 = 候補・今回 = 今回で、いま開いている結果は今回の側", () => {
    const pair = confirmPairOf(current, candidate(false));
    expect(pair).toEqual({ prev: candidate(false), now: current, hereIsPrev: false });
  });
});
