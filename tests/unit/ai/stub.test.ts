// U-12（08 §3.2.2）: lib/ai/providers/stub.ts（07 §5.4、D07-24、11-6 §3.7.3。スタブの出力は採用向け・育成・定着・経年比較）。
// 育成・定着の判定の決め方は 11-6 §3.7.3（8 項目と離職リスクの 4 項目の平均から。別表A の判定基準の離職リスクの (a)(b) と、
// サポートの必要度の (b)）。経年比較は固定の文と、入力文のスコアの最初の 3 行から作る根拠（ev）
import { describe, expect, it } from "vitest";

import { AI_FAILURE_REASONS, AiProviderError } from "@/lib/ai/errors";
import { buildLongitudinalUserText } from "@/lib/ai/prompts/longitudinal-v1";
import {
  buildLongitudinalStubOutput,
  buildStubOutput,
  buildTrainingStubOutput,
  createStubProvider,
  STUB_DEFAULT_DELAY_MS,
  STUB_INVALID_JSON_NAME,
} from "@/lib/ai/providers/stub";
import {
  AiAnalysisOutputSchema,
  LongitudinalAiOutputSchema,
  TrainingAiOutputSchema,
} from "@/lib/ai/schema";
import type { GenerateOptions, LongitudinalAiInput, TrainingAiInput } from "@/lib/ai/types";
import type { TrainingContext } from "@/lib/masters/training-context";
import { toComparableExam } from "@/lib/presentation/longitudinal-calc";

import { longitudinalExample } from "../presentation/longitudinal-example";
import { longitudinalInput, t06Input, t06TrainingInput } from "./helpers";

const options = (signal: AbortSignal = new AbortController().signal): GenerateOptions => ({
  model: "claude-opus-5",
  promptVersion: "recruitment-v1",
  signal,
});

async function caught(promise: Promise<unknown>): Promise<AiProviderError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AiProviderError);
    return error as AiProviderError;
  }
  throw new Error("例外が投げられませんでした");
}

describe("U-12 stub provider", () => {
  it("決定的な出力を返し、U-10 のスキーマを通る", async () => {
    const provider = createStubProvider({ delayMs: 0 });
    const a = await provider.generate("recruitment", t06Input(), options());
    const b = await provider.generate("recruitment", t06Input(), options());
    expect(a).toEqual(b);
    expect(AiAnalysisOutputSchema.safeParse(a.output).success).toBe(true);
    expect(provider.name).toBe("stub");
  });

  it("summary の冒頭に氏名、cautions の 1 件目にリスクの最大項目名と値", () => {
    const output = buildStubOutput(t06Input());
    expect(output.summary.startsWith("山田 太郎")).toBe(true);
    // T-06 のリスク最大は不注意ミス 57.5（07 §2.4）
    expect(output.cautions[0]).toContain("不注意ミス");
    expect(output.cautions[0]).toContain("57.5");
    expect(output.verdict.sougou).toBe("要検討");
    // 離職リスク 4 項目の平均 = (42.5 + 42.5 + 30 + 52.5) / 4 = 41.875 → 「低い」（25〜41 は低い、42〜59 は中）
    expect(output.verdict.teichaku_risk).toBe("低い");
  });

  it("rawText は出力の JSON.stringify、model は options.model、usage は null、stopReason は end_turn", async () => {
    const provider = createStubProvider({ delayMs: 0 });
    const result = await provider.generate("recruitment", t06Input(), {
      ...options(),
      model: "claude-sonnet-5",
    });
    expect(result.rawText).toBe(JSON.stringify(result.output));
    expect(result.model).toBe("claude-sonnet-5");
    expect(result.usage).toBeNull();
    expect(result.stopReason).toBe("end_turn");
    expect(result.requestId).toBeNull();
    expect(result.promptVersion).toBe("recruitment-v1");
    expect(result.analysisKind).toBe("recruitment");
  });

  it("delayMs で遅延が変わる（既定 500 ms）", async () => {
    expect(STUB_DEFAULT_DELAY_MS).toBe(500);
    const started = Date.now();
    await createStubProvider({ delayMs: 120 }).generate("recruitment", t06Input(), options());
    expect(Date.now() - started).toBeGreaterThanOrEqual(100);
  });

  it.each(AI_FAILURE_REASONS)("failWith: %s の AiProviderError を投げる", async (reason) => {
    const error = await caught(
      createStubProvider({ delayMs: 0, failWith: reason }).generate(
        "recruitment",
        t06Input(),
        options(),
      ),
    );
    expect(error.reason).toBe(reason);
  });

  it("氏名が __INVALID_JSON__（trim 後）なら invalid_json", async () => {
    expect(STUB_INVALID_JSON_NAME).toBe("__INVALID_JSON__");
    const error = await caught(
      createStubProvider({ delayMs: 0 }).generate(
        "recruitment",
        t06Input({ respondentName: "  __INVALID_JSON__ " }),
        options(),
      ),
    );
    expect(error.reason).toBe("invalid_json");
  });

  it("中断済みの signal、または遅延中の中断は timeout", async () => {
    const aborted = new AbortController();
    aborted.abort();
    expect(
      (
        await caught(
          createStubProvider({ delayMs: 0 }).generate(
            "recruitment",
            t06Input(),
            options(aborted.signal),
          ),
        )
      ).reason,
    ).toBe("timeout");

    const controller = new AbortController();
    const pending = createStubProvider({ delayMs: 10_000 }).generate(
      "recruitment",
      t06Input(),
      options(controller.signal),
    );
    controller.abort();
    const error = await caught(pending);
    expect(error.reason).toBe("timeout");
    expect(error.retryable).toBe(true);
  });

  it("種類の違う版は config_error（経年比較に採用向け・育成・定着の版、採用向け・育成・定着に longitudinal-v1）", async () => {
    const stub = createStubProvider({ delayMs: 0 });
    expect((await caught(stub.generate("training", t06TrainingInput(), options()))).reason).toBe(
      "config_error",
    );
    expect(
      (
        await caught(
          stub.generate("recruitment", t06Input(), { ...options(), promptVersion: "training-v1" }),
        )
      ).reason,
    ).toBe("config_error");
    expect(
      (await caught(stub.generate("longitudinal", longitudinalInput(), options()))).reason,
    ).toBe("config_error");
    for (const [kind, input] of [
      ["recruitment", t06Input()],
      ["training", t06TrainingInput()],
    ] as const) {
      expect(
        (
          await caught(
            stub.generate(kind, input, { ...options(), promptVersion: "longitudinal-v1" }),
          )
        ).reason,
        kind,
      ).toBe("config_error");
    }
    // failWith があっても、受け付けない種類・版は config_error のまま（failWith は生成の失敗だけを作る）
    const failing = createStubProvider({ delayMs: 0, failWith: "timeout" });
    expect(
      (await caught(failing.generate("longitudinal", longitudinalInput(), options()))).reason,
    ).toBe("config_error");
  });

  it("未知のプロンプト版は config_error", async () => {
    const error = await caught(
      createStubProvider({ delayMs: 0 }).generate("recruitment", t06Input(), {
        ...options(),
        promptVersion: "unknown",
      }),
    );
    expect(error.reason).toBe("config_error");
  });
});

/** 現場のサインが 1 つも無い 8 項目（離職リスクは (a) の平均のまま） */
const NO_SIGNS: TrainingContext = {
  tenure: "year_2",
  evaluation: "meets",
  expectedRole: "trainer",
  recentState: "stable",
  relationship: "good",
  wish: "skill_up",
  changeSinceJoining: "growing",
  concern: "none",
};

/** 離職リスクの 4 項目をすべて value にし、8 項目を context にした入力 */
function trainingInputWith(value: number, context: Partial<TrainingContext> = {}): TrainingAiInput {
  const base = t06TrainingInput();
  return {
    ...base,
    result: {
      ...base.result,
      risks: {
        ...base.result.risks,
        low_motivation: value,
        resignation_trouble: value,
        mental_distress: value,
        communication_issue: value,
      },
    },
    context: { ...NO_SIGNS, ...context },
  };
}

const trainingOptions = (signal: AbortSignal = new AbortController().signal): GenerateOptions => ({
  model: "claude-opus-5",
  promptVersion: "training-v1",
  signal,
});

describe("育成・定着のスタブ（11-6 §3.7.3）", () => {
  it("決まった出力を返し（同じ入力で同じ出力）、育成・定着のスキーマを通る。結果の形は採用向けと同じ", async () => {
    const provider = createStubProvider({ delayMs: 0 });
    const a = await provider.generate("training", t06TrainingInput(), trainingOptions());
    const b = await provider.generate("training", t06TrainingInput(), trainingOptions());
    expect(a).toEqual(b);
    expect(TrainingAiOutputSchema.safeParse(a.output).success).toBe(true);
    expect(a.output).toEqual(buildTrainingStubOutput(t06TrainingInput()));
    expect(a.rawText).toBe(JSON.stringify(a.output));
    expect(a).toMatchObject({
      model: "claude-opus-5",
      promptVersion: "training-v1",
      analysisKind: "training",
      usage: null,
      stopReason: "end_turn",
      requestId: null,
    });
  });

  it("出力に氏名が入らない（氏名を変えても判定と文は同じ）", () => {
    const output = buildTrainingStubOutput(t06TrainingInput());
    expect(JSON.stringify(output)).not.toContain("山田");
    const renamed = buildTrainingStubOutput({
      ...t06TrainingInput(),
      respondentName: "テストテスト 01",
    });
    expect(renamed).toEqual(output);
    expect(JSON.stringify(renamed)).not.toContain("テストテスト");
  });

  it("表示の条件（11-6 §2.5.5）を確かめられる値: 原因は 高・中・診断外、ステップと日常の接し方に空と空でない値、1on1 は 3 つ。一手の札は表示の条件が無い（空でも文字の無い札を描く）ので、どれも空にしない（別表A の「今週」「聞き方」）", () => {
    const output = buildTrainingStubOutput(t06TrainingInput());
    expect(output.urgent.hypotheses.map((h) => h.level)).toEqual(["高", "中", "診断外"]);
    expect(output.urgent.actions.map((a) => a.label)).toEqual(["今週", "聞き方"]);
    expect(
      output.role.steps.map((st) => [st.target === "", st.say === "", st.note === ""]),
    ).toEqual([
      [false, false, false],
      [true, true, true],
    ]);
    expect(output.daily.map((d) => d.say === "")).toEqual([false, true]);
    expect(output.oneonone).toHaveLength(3);
    expect(output.role.cond).not.toBe("");
    expect(output.role.have.length).toBeGreaterThan(0);
    expect(output.role.lack.length).toBeGreaterThan(0);
  });

  it("離職リスク (a): 4 項目の平均の境目（24.9・25・41.9・42・59.9・60・74.9・75）。サインが無ければ (a) のまま", () => {
    const cases: [number, string][] = [
      [24.9, "非常に低い"],
      [25, "低い"],
      [41.9, "低い"],
      [42, "中"],
      [59.9, "中"],
      [60, "高い"],
      [74.9, "高い"],
      [75, "非常に高い"],
    ];
    for (const [value, risk] of cases) {
      expect(buildTrainingStubOutput(trainingInputWith(value)).verdict.risk, String(value)).toBe(
        risk,
      );
    }
    // 負の値は 0 にしてから平均する: (0 + 55 + 25 + 25) / 4 = 26.25 → 低い（負のまま平均すると 21.25 で非常に低い）
    const negative = trainingInputWith(25);
    const withNegative: TrainingAiInput = {
      ...negative,
      result: {
        ...negative.result,
        risks: { ...negative.result.risks, low_motivation: -20, resignation_trouble: 55 },
      },
    };
    expect(buildTrainingStubOutput(withNegative).verdict.risk).toBe("低い");
  });

  it("離職リスク (b): 4 つのサインのそれぞれのコードが 1 つと数える。1 つで (a) を 1 段上げ、2 つで高い、3 つ以上で非常に高い（高い方を採る）", () => {
    const one: [string, Partial<TrainingContext>][] = [
      ["low_energy", { recentState: "low_energy" }],
      ["complaining", { recentState: "complaining" }],
      ["less_proactive", { changeSinceJoining: "less_proactive" }],
      ["few_reports", { concern: "few_reports" }],
      ["late_absent", { concern: "late_absent" }],
      ["specific_mismatch", { relationship: "specific_mismatch" }],
      ["isolated", { relationship: "isolated" }],
    ];
    for (const [label, context] of one) {
      // (a) 中 → 1 つで 1 段上げて高い
      expect(buildTrainingStubOutput(trainingInputWith(50, context)).verdict.risk, label).toBe(
        "高い",
      );
    }
    // サインにならないコード（同じ項目のほかの値）は数えない
    const notSigns: Partial<TrainingContext>[] = [
      { recentState: "motivated" },
      { changeSinceJoining: "unchanged" },
      { concern: "many_mistakes" },
      { concern: "stalled" },
      { relationship: "unknown" },
    ];
    for (const context of notSigns) {
      expect(
        buildTrainingStubOutput(trainingInputWith(50, context)).verdict.risk,
        JSON.stringify(context),
      ).toBe("中");
    }
    // 1 つ: 非常に低い → 低い、非常に高いは非常に高いで止まる
    expect(buildTrainingStubOutput(trainingInputWith(10, one[0]![1])).verdict.risk).toBe("低い");
    expect(buildTrainingStubOutput(trainingInputWith(90, one[0]![1])).verdict.risk).toBe(
      "非常に高い",
    );
    // 2 つ: 高い（(a) が非常に高いなら高い方の非常に高い）
    const two = { recentState: "low_energy", concern: "late_absent" };
    expect(buildTrainingStubOutput(trainingInputWith(10, two)).verdict.risk).toBe("高い");
    expect(buildTrainingStubOutput(trainingInputWith(90, two)).verdict.risk).toBe("非常に高い");
    // 3 つ・4 つ: 非常に高い
    const three = { ...two, relationship: "isolated" };
    const four = { ...three, changeSinceJoining: "less_proactive" };
    expect(buildTrainingStubOutput(trainingInputWith(10, three)).verdict.risk).toBe("非常に高い");
    expect(buildTrainingStubOutput(trainingInputWith(10, four)).verdict.risk).toBe("非常に高い");
    // 0 つ: (a) のまま
    expect(buildTrainingStubOutput(trainingInputWith(10)).verdict.risk).toBe("非常に低い");
  });

  it("期待役割へのマッチ度は現在の評価から、サポートの必要度はマッチ度との差から決める", () => {
    const cases: [string, string, string][] = [
      ["above", "高い", "非常に低い"],
      ["meets", "中", "低い"],
      ["growing", "低い", "中"],
      ["issues", "非常に低い", "中"],
    ];
    for (const [evaluation, match, support] of cases) {
      const { verdict } = buildTrainingStubOutput(trainingInputWith(30, { evaluation }));
      expect([verdict.match, verdict.support], evaluation).toEqual([match, support]);
    }
  });

  it("氏名が __INVALID_JSON__（trim 後）なら invalid_json。failWith は失敗、delayMs は遅れ", async () => {
    const invalid = await caught(
      createStubProvider({ delayMs: 0 }).generate(
        "training",
        { ...t06TrainingInput(), respondentName: " __INVALID_JSON__ " },
        trainingOptions(),
      ),
    );
    expect(invalid.reason).toBe("invalid_json");
    const failed = await caught(
      createStubProvider({ delayMs: 0, failWith: "rate_limited" }).generate(
        "training",
        t06TrainingInput(),
        trainingOptions(),
      ),
    );
    expect(failed.reason).toBe("rate_limited");
    expect(failed.retryable).toBe(true);
    const started = Date.now();
    await createStubProvider({ delayMs: 120 }).generate(
      "training",
      t06TrainingInput(),
      trainingOptions(),
    );
    expect(Date.now() - started).toBeGreaterThanOrEqual(100);
  });
});

const longitudinalOptions = (
  signal: AbortSignal = new AbortController().signal,
): GenerateOptions => ({ model: "claude-opus-5", promptVersion: "longitudinal-v1", signal });

/**
 * 出力の文のすべて（入れ子の配列を含む）。ev は入力文から作るので除き、札（label・mode・type と、別表B の決まった語の tag）も除く
 */
function fixedTexts(output: ReturnType<typeof buildLongitudinalStubOutput>): string[] {
  const texts: string[] = [];
  const walk = (value: unknown, key: string) => {
    if (typeof value === "string") {
      if (!["ev", "label", "mode", "type", "tag"].includes(key)) texts.push(value);
    } else if (Array.isArray(value)) {
      for (const item of value) walk(item, key);
    } else if (value !== null && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, k);
    }
  };
  walk(output, "");
  return texts;
}

describe("経年比較のスタブ（11-6 §3.7.3）", () => {
  it("決まった出力を返し（同じ入力で同じ出力）、経年比較のスキーマを通る。結果の形は採用向けと同じ", async () => {
    const provider = createStubProvider({ delayMs: 0 });
    const a = await provider.generate("longitudinal", longitudinalInput(), longitudinalOptions());
    const b = await provider.generate("longitudinal", longitudinalInput(), longitudinalOptions());
    expect(a).toEqual(b);
    expect(LongitudinalAiOutputSchema.safeParse(a.output).success).toBe(true);
    expect(a.output).toEqual(buildLongitudinalStubOutput(longitudinalInput()));
    expect(a.rawText).toBe(JSON.stringify(a.output));
    expect(a).toMatchObject({
      model: "claude-opus-5",
      promptVersion: "longitudinal-v1",
      analysisKind: "longitudinal",
      usage: null,
      stopReason: "end_turn",
      requestId: null,
    });
  });

  it("ev は入力文の【前回→今回のスコア】の後の「■」で始まらない最初の 3 行の「（」の前までを「／」でつないだもの（3 つの readings に同じ ev）", () => {
    const output = buildLongitudinalStubOutput(longitudinalInput());
    const ev = "コミュニケーション力 12→15.5／協力性 18→17／適応力 14→14";
    expect(output.readings.map((r) => r.ev)).toEqual([ev, ev, ev]);
    // 比較できない行も除かない
    const { previousDto, currentDto } = longitudinalExample();
    const blank = Object.fromEntries(Object.keys(currentDto.scores.traits).map((k) => [k, 0]));
    const userText = buildLongitudinalUserText({
      previous: toComparableExam(previousDto),
      current: toComparableExam({
        ...currentDto,
        scores: { ...currentDto.scores, traits: blank },
      } as typeof currentDto),
      context: null,
      trainingAction: null,
    });
    expect(buildLongitudinalStubOutput({ userText }).readings[0]?.ev).toBe(
      "コミュニケーション力 12→-／協力性 18→-／適応力 14→-",
    );
    // スコアの見出しの行が無ければ空の文字。見出しの後が 3 行に満たなければ、ある分だけ
    expect(buildLongitudinalStubOutput({ userText: "【職種】アイリスト" }).readings[0]?.ev).toBe(
      "",
    );
    expect(
      buildLongitudinalStubOutput({
        userText: "【前回→今回のスコア】（見出し）\n■性格特性｜0〜30\n行動力 10→14（+4・変化あり）",
      }).readings[0]?.ev,
    ).toBe("行動力 10→14");
  });

  it("表示の条件（11-6 §2.6.7）を確かめられる値: readings は a・b・c、sign は b だけ、b は ask と面談の項目が空、a と c の follow は 2 つの文字の組 2 つと 1 つの文字の組 1 つ（fwhy は follow と同じ位置）、levers 2 つ（2 つ目は say が空）、checks 3 つ", () => {
    const output = buildLongitudinalStubOutput(longitudinalInput());
    expect(output.readings.map((r) => r.type)).toEqual(["a", "b", "c"]);
    expect(output.readings.map((r) => r.sign !== "")).toEqual([false, true, false]);
    expect(output.readings.map((r) => r.ask !== "")).toEqual([true, false, true]);
    for (const reading of output.readings) expect(reading.title.trim(), reading.type).not.toBe("");
    const [a, b, c] = output.readings;
    for (const reading of [a, c]) {
      expect(reading?.follow.map((pair) => pair.length)).toEqual([2, 1, 2]);
      expect(reading?.fwhy).toHaveLength(3);
      for (const key of ["qwhy", "ng", "ngwhy", "goal", "goalwhy", "intent"] as const) {
        expect(reading?.[key], `${reading?.type} ${key}`).not.toBe("");
      }
    }
    expect(b).toMatchObject({
      ask: "",
      intent: "",
      follow: [],
      ng: "",
      goal: "",
      qwhy: "",
      fwhy: [],
      ngwhy: "",
      goalwhy: "",
    });
    expect(output.levers.map((l) => [l.label, l.mode, l.say === ""])).toEqual([
      ["認める", "変える", false],
      ["教える", "続ける", true],
    ]);
    expect(output.top.label).toBe("任せる");
    expect(output.checks).toHaveLength(3);
  });

  it("固定の文は「（スタブ）」で始まり、本人は headline と top.say の「{氏名}さん」。理由に太字にする「協力性 12→15」の形がある。札の tag は別表B の語", () => {
    const output = buildLongitudinalStubOutput(longitudinalInput());
    for (const text of fixedTexts(output)) {
      if (text !== "") expect(text.startsWith("（スタブ）"), text).toBe(true);
    }
    expect(output.readings.map((r) => r.tag)).toEqual([
      "良い変化",
      "注意したい変化",
      "変わらない点",
    ]);
    expect(output.headline).toContain("{氏名}さん");
    expect(output.top.say).toContain("{氏名}さん");
    expect(fixedTexts(output).filter((text) => text.includes("{氏名}"))).toEqual([
      output.headline,
      output.top.say,
    ]);
    for (const reason of [
      output.top.why,
      ...output.levers.map((l) => l.why),
      ...[output.readings[0]!, output.readings[2]!].flatMap((r) => [
        r.qwhy,
        ...r.fwhy,
        r.ngwhy,
        r.goalwhy,
      ]),
    ]) {
      expect(reason).toMatch(/協力性 12→15/);
    }
  });

  it("top.ref は入力文に【育成・定着AIの一手】の見出しの行があるときだけ空でない（ほかの値は同じ）", () => {
    const { previous, current } = longitudinalExample();
    const input = (
      trainingAction: { why: string; actions: string[] } | null,
    ): LongitudinalAiInput => ({
      userText: buildLongitudinalUserText({ previous, current, context: null, trainingAction }),
    });
    const without = buildLongitudinalStubOutput(input(null));
    const withAction = buildLongitudinalStubOutput(input({ why: "理由です。", actions: ["一手"] }));
    expect(without.top.ref).toBe("");
    expect(withAction.top.ref).not.toBe("");
    expect({ ...withAction, top: { ...withAction.top, ref: "" } }).toEqual(without);
    // 行の途中の【育成・定着AIの一手】（6 の続きの文）では空のまま
    expect(
      buildLongitudinalStubOutput({
        userText:
          "※算出されていない項目があります。【育成・定着AIの一手】は今回の受験をもとにしています。",
      }).top.ref,
    ).toBe("");
  });

  it("__INVALID_JSON__ は当てない（経年比較の入力は氏名を持たない）。failWith は失敗、delayMs は遅れ、中断は timeout", async () => {
    const named = await createStubProvider({ delayMs: 0 }).generate(
      "longitudinal",
      { userText: `【職種】${STUB_INVALID_JSON_NAME}` },
      longitudinalOptions(),
    );
    expect(LongitudinalAiOutputSchema.safeParse(named.output).success).toBe(true);
    const failed = await caught(
      createStubProvider({ delayMs: 0, failWith: "invalid_json" }).generate(
        "longitudinal",
        longitudinalInput(),
        longitudinalOptions(),
      ),
    );
    expect(failed.reason).toBe("invalid_json");
    const started = Date.now();
    await createStubProvider({ delayMs: 120 }).generate(
      "longitudinal",
      longitudinalInput(),
      longitudinalOptions(),
    );
    expect(Date.now() - started).toBeGreaterThanOrEqual(100);
    const controller = new AbortController();
    const pending = createStubProvider({ delayMs: 10_000 }).generate(
      "longitudinal",
      longitudinalInput(),
      longitudinalOptions(controller.signal),
    );
    controller.abort();
    expect((await caught(pending)).reason).toBe("timeout");
  });
});
