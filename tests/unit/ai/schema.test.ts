// U-10（08 §3.2.2）: lib/ai/schema.ts の AiAnalysisOutputSchema と parseAiOutputText()（07 §3.2、§3.4、D07-07）。
// 種類ごとのスキーマの表 AI_OUTPUT_SCHEMAS（3 種類すべて）と、保存した出力の確かめ parseStoredAiOutput()（11-6 §3.7.3）。
// M7-ai-17（11-6 §5.1）の育成・定着と経年比較の分: TrainingAiOutputSchema（11-6 §2.8.2）・LongitudinalAiOutputSchema（11-6 §2.8.3）
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { AiProviderError } from "@/lib/ai/errors";
import { AI_ANALYSIS_KINDS, type AiAnalysisKind } from "@/lib/ai/kinds";
import { buildLongitudinalUserText } from "@/lib/ai/prompts/longitudinal-v1";
import {
  buildLongitudinalStubOutput,
  buildStubOutput,
  buildTrainingStubOutput,
} from "@/lib/ai/providers/stub";
import {
  AI_OUTPUT_SCHEMAS,
  AiAnalysisOutputSchema,
  HYPOTHESIS_LEVELS,
  LEVER_LABELS,
  LONGITUDINAL_LABELS,
  LONGITUDINAL_MODES,
  LongitudinalAiOutputSchema,
  parseAiOutputText,
  parseStoredAiOutput,
  READING_TYPES,
  TrainingAiOutputSchema,
} from "@/lib/ai/schema";

import { longitudinalExample } from "../presentation/longitudinal-example";
import {
  longitudinalInput,
  t06Input,
  t06TrainingInput,
  validLongitudinalOutput,
  validOutput,
  validTrainingOutput,
} from "./helpers";

type Mutable = Record<string, unknown> & {
  verdict: Record<string, unknown>;
  strengths: unknown[];
  cautions: unknown[];
  questions: Record<string, unknown>[];
  retention: Record<string, unknown> & { levers: Record<string, unknown>[] };
};

function sample(): Mutable {
  return structuredClone(validOutput()) as unknown as Mutable;
}

const accepts = (value: unknown) =>
  expect(AiAnalysisOutputSchema.safeParse(value).success).toBe(true);
const rejects = (value: unknown) =>
  expect(AiAnalysisOutputSchema.safeParse(value).success).toBe(false);

function expectInvalidJson(
  text: string,
  kind: AiAnalysisKind = "recruitment",
  words: readonly string[] = ["山田", "潤滑油"],
) {
  let caught: unknown;
  try {
    parseAiOutputText(kind, text);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AiProviderError);
  const error = caught as AiProviderError;
  expect(error.reason).toBe("invalid_json");
  expect(error.retryable).toBe(false);
  // 入力テキスト（氏名を含み得る）を例外メッセージに含めない（07 §4.8）
  for (const word of words) expect(error.message).not.toContain(word);
}

describe("U-10 AiAnalysisOutputSchema", () => {
  it("(1) 付録D §2 の形の出力と stub の出力が通る", () => {
    accepts(validOutput());
    accepts(buildStubOutput(t06Input()));
  });

  it("(2) verdict 3 種の enum 外の値を拒否する", () => {
    for (const key of ["sokusenryoku", "teichaku_risk", "sougou"]) {
      const v = sample();
      v.verdict[key] = "普通";
      rejects(v);
    }
  });

  it("(2) summary が空文字・空白のみなら拒否する", () => {
    for (const summary of ["", "   \n "]) {
      const v = sample();
      v.summary = summary;
      rejects(v);
    }
  });

  it("(2) strengths / cautions / questions が 0 件なら拒否する", () => {
    for (const key of ["strengths", "cautions", "questions"] as const) {
      const v = sample();
      v[key] = [];
      rejects(v);
    }
  });

  it("(2) levers は 4 件・この順・正しい label でなければ拒否する", () => {
    const three = sample();
    three.retention.levers = three.retention.levers.slice(0, 3);
    rejects(three);

    const five = sample();
    five.retention.levers = [...five.retention.levers, { label: "関わり方", text: "x" }];
    rejects(five);

    const swapped = sample();
    const [a, b, ...rest] = swapped.retention.levers;
    swapped.retention.levers = [b!, a!, ...rest];
    rejects(swapped);

    const badLabel = sample();
    badLabel.retention.levers[0]!.label = "接し方";
    rejects(badLabel);

    expect(LEVER_LABELS).toEqual(["関わり方", "任せ方", "認め方", "伸ばし方"]);
  });

  it("(2) 余分なキーをトップレベル・verdict・questions[]・levers[] のいずれでも拒否する（.strict()）", () => {
    const top = sample();
    top.extra = 1;
    rejects(top);

    const verdict = sample();
    verdict.verdict.extra = "x";
    rejects(verdict);

    const question = sample();
    question.questions[0]!.extra = "x";
    rejects(question);

    const lever = sample();
    lever.retention.levers[0]!.extra = "x";
    rejects(lever);

    const retention = sample();
    retention.retention.extra = "x";
    rejects(retention);
  });

  it("(3) 付録D の個数指定より緩い上限まで受け入れ、それを超えると拒否する（07 D07-07）", () => {
    const items = (n: number) => Array.from({ length: n }, (_, i) => `項目${i + 1}`);
    const questions = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ q: `質問${i + 1}`, intent: `意図${i + 1}` }));

    for (const n of [5, 6]) {
      const v = sample();
      v.strengths = items(n);
      accepts(v);
    }
    const cautions6 = sample();
    cautions6.cautions = items(6);
    accepts(cautions6);
    const q8 = sample();
    q8.questions = questions(8);
    accepts(q8);

    const strengths7 = sample();
    strengths7.strengths = items(7);
    rejects(strengths7);
    const cautions7 = sample();
    cautions7.cautions = items(7);
    rejects(cautions7);
    const q9 = sample();
    q9.questions = questions(9);
    rejects(q9);
  });
});

describe("U-10 parseAiOutputText", () => {
  const json = JSON.stringify(validOutput());

  it("前後の空白を除いた純粋な JSON を受理する", () => {
    expect(parseAiOutputText("recruitment", `\n  ${json}  \n`)).toEqual(validOutput());
  });

  it("育成・定着は育成・定着のスキーマで読み、採用向けの形の JSON は invalid_json", () => {
    const training = JSON.stringify(validTrainingOutput());
    expect(parseAiOutputText("training", ` ${training}\n`)).toEqual(validTrainingOutput());
    let caught: unknown;
    try {
      parseAiOutputText("training", json);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AiProviderError);
    expect((caught as AiProviderError).reason).toBe("invalid_json");
  });

  it("経年比較は経年比較のスキーマで読み、採用向け・育成・定着の形の JSON は invalid_json（ほかの種類も経年比較の形を読まない）", () => {
    const longitudinal = JSON.stringify(validLongitudinalOutput());
    expect(parseAiOutputText("longitudinal", `\n${longitudinal} `)).toEqual(
      validLongitudinalOutput(),
    );
    const words = ["カウンセリング", "{氏名}"];
    expectInvalidJson(json, "longitudinal", words);
    expectInvalidJson(JSON.stringify(validTrainingOutput()), "longitudinal", words);
    expectInvalidJson(longitudinal, "recruitment", words);
    expectInvalidJson(longitudinal, "training", words);
  });

  it("(4) 経年比較も、コードフェンス・前置き・構文不正・スキーマ不一致を invalid_json で拒否し、本文を例外に含めない", () => {
    const longitudinal = JSON.stringify(validLongitudinalOutput());
    const words = ["カウンセリング", "{氏名}", "負担"];
    expectInvalidJson(`\`\`\`json\n${longitudinal}\n\`\`\``, "longitudinal", words);
    expectInvalidJson(`以下が結果です。${longitudinal}`, "longitudinal", words);
    expectInvalidJson(longitudinal.slice(0, -2) + "}", "longitudinal", words);
    expectInvalidJson(
      JSON.stringify({ ...validLongitudinalOutput(), headline: " ", extra: "負担" }),
      "longitudinal",
      words,
    );
  });

  it("(4) コードフェンス・前置き・後置き・構文不正・スキーマ不一致を invalid_json で拒否し、本文を例外に含めない", () => {
    expectInvalidJson(`\`\`\`json\n${json}\n\`\`\``);
    expectInvalidJson(`以下が結果です。${json}`);
    expectInvalidJson(`${json}\n以上です。`);
    expectInvalidJson(json.slice(0, -2) + "}");
    expectInvalidJson(`{"summary": "山田 太郎さんは潤滑油", }`);
    expectInvalidJson(JSON.stringify({ ...validOutput(), summary: "", extra: "山田" }));
  });

  it("(5) スキーマの定義は 1 箇所で、provider と parseAiOutputText が同じ種類ごとの表を参照する", () => {
    const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
    expect(Object.keys(AI_OUTPUT_SCHEMAS).sort()).toEqual([
      "longitudinal",
      "recruitment",
      "training",
    ]);
    expect(Object.keys(AI_OUTPUT_SCHEMAS).sort()).toEqual([...AI_ANALYSIS_KINDS].sort());
    expect(AI_OUTPUT_SCHEMAS.recruitment).toBe(AiAnalysisOutputSchema);
    expect(AI_OUTPUT_SCHEMAS.training).toBe(TrainingAiOutputSchema);
    expect(AI_OUTPUT_SCHEMAS.longitudinal).toBe(LongitudinalAiOutputSchema);
    const anthropic = read("lib/ai/providers/anthropic.ts");
    expect(anthropic).toContain("const schema = AI_OUTPUT_SCHEMAS[kind];");
    expect(anthropic).toContain("zodOutputFormat(schema)");
    const schema = read("lib/ai/schema.ts");
    expect(schema).toContain("recruitment: AiAnalysisOutputSchema,");
    expect(schema).toContain("training: TrainingAiOutputSchema,");
    expect(schema).toContain("longitudinal: LongitudinalAiOutputSchema,");
    expect(schema.split("const schema = AI_OUTPUT_SCHEMAS[kind];").length - 1).toBe(2);
    expect(schema).toContain("schema.safeParse(json)");
    expect(schema).toContain("schema.safeParse(output)");
    // lib/ai の他のファイルで z.object による出力スキーマを再定義していない
    for (const file of ["lib/ai/providers/anthropic.ts", "lib/ai/providers/stub.ts"]) {
      expect(read(file)).not.toMatch(/z\.object\(/);
    }
  });
});

describe("parseStoredAiOutput（11-6 §2.3.4・§3.7.3）", () => {
  it("採用向けの正しい出力は値を返し、stub の出力も通る", () => {
    expect(parseStoredAiOutput("recruitment", validOutput())).toEqual(validOutput());
    const stub = buildStubOutput(t06Input());
    expect(parseStoredAiOutput("recruitment", stub)).toEqual(stub);
  });

  it("欠け・余分なキー・上限を超える配列・形の違う値は null（例外を投げない）", () => {
    const missing = sample();
    delete (missing as Record<string, unknown>).summary;
    const extra = sample();
    extra.extra = "x";
    const tooMany = sample();
    tooMany.strengths = Array.from({ length: 7 }, (_, i) => `項目${i + 1}`);
    const badLevers = sample();
    badLevers.retention.levers = badLevers.retention.levers.slice(0, 1);
    for (const value of [missing, extra, tooMany, badLevers, null, undefined, "text", 1, []]) {
      expect(parseStoredAiOutput("recruitment", value)).toBeNull();
    }
  });

  it("育成・定着は育成・定着のスキーマで確かめる（正しい出力は値、採用向けの形・壊れた値は null）", () => {
    expect(parseStoredAiOutput("training", validTrainingOutput())).toEqual(validTrainingOutput());
    for (const value of [validOutput(), {}, null, "text"]) {
      expect(parseStoredAiOutput("training", value)).toBeNull();
    }
    // 採用向けのスキーマに育成・定着の出力を渡しても読めない
    expect(parseStoredAiOutput("recruitment", validTrainingOutput())).toBeNull();
  });

  it("経年比較は経年比較のスキーマで確かめる（正しい出力は値、ほかの種類の形・壊れた値は null）", () => {
    expect(parseStoredAiOutput("longitudinal", validLongitudinalOutput())).toEqual(
      validLongitudinalOutput(),
    );
    const noReadings = { ...validLongitudinalOutput(), readings: [] };
    for (const value of [validOutput(), validTrainingOutput(), noReadings, {}, null, "text"]) {
      expect(parseStoredAiOutput("longitudinal", value)).toBeNull();
    }
    // 採用向け・育成・定着のスキーマに経年比較の出力を渡しても読めない
    expect(parseStoredAiOutput("recruitment", validLongitudinalOutput())).toBeNull();
    expect(parseStoredAiOutput("training", validLongitudinalOutput())).toBeNull();
  });
});

type TrainingMutable = {
  verdict: Record<string, unknown>;
  urgent: Record<string, unknown> & {
    hypotheses: Record<string, unknown>[];
    actions: Record<string, unknown>[];
  };
  role: Record<string, unknown> & {
    have: unknown[];
    lack: unknown[];
    steps: Record<string, unknown>[];
  };
  daily: Record<string, unknown>[];
  oneonone: Record<string, unknown>[];
} & Record<string, unknown>;

function trainingSample(): TrainingMutable {
  return structuredClone(validTrainingOutput()) as unknown as TrainingMutable;
}

const acceptsTraining = (value: unknown) =>
  expect(TrainingAiOutputSchema.safeParse(value).success).toBe(true);
const rejectsTraining = (value: unknown, label: string) =>
  expect(TrainingAiOutputSchema.safeParse(value).success, label).toBe(false);

describe("M7-ai-17 TrainingAiOutputSchema（11-6 §2.8.2）", () => {
  it("正しい例とスタブの出力を受け入れる。原因の確からしさは 高・中・診断外", () => {
    acceptsTraining(validTrainingOutput());
    acceptsTraining(buildTrainingStubOutput(t06TrainingInput()));
    expect(HYPOTHESIS_LEVELS).toEqual(["高", "中", "診断外"]);
    for (const level of HYPOTHESIS_LEVELS) {
      const v = trainingSample();
      v.urgent.hypotheses[0]!.level = level;
      acceptsTraining(v);
    }
    // 判定はどれも 5 段階のどの値も受け入れる
    for (const value of ["非常に高い", "高い", "中", "低い", "非常に低い"]) {
      for (const key of ["match", "risk", "support"]) {
        const v = trainingSample();
        v.verdict[key] = value;
        acceptsTraining(v);
      }
    }
  });

  it("各段の余分なキーを拒む（.strict()）", () => {
    const cases: [string, (v: TrainingMutable) => void][] = [
      ["トップ", (v) => (v.extra = 1)],
      ["verdict", (v) => (v.verdict.extra = "x")],
      ["urgent", (v) => (v.urgent.extra = "x")],
      ["hypotheses[]", (v) => (v.urgent.hypotheses[0]!.extra = "x")],
      ["actions[]", (v) => (v.urgent.actions[0]!.extra = "x")],
      ["role", (v) => (v.role.extra = "x")],
      ["steps[]", (v) => (v.role.steps[0]!.extra = "x")],
      ["daily[]", (v) => (v.daily[0]!.extra = "x")],
      ["oneonone[]", (v) => (v.oneonone[0]!.extra = "x")],
    ];
    for (const [label, mutate] of cases) {
      const v = trainingSample();
      mutate(v);
      rejectsTraining(v, label);
    }
  });

  it("列挙の外を拒む: level「低」、verdict の 5 段階の外（「やや高い」・空・採用向けの値）", () => {
    const low = trainingSample();
    low.urgent.hypotheses[0]!.level = "低";
    rejectsTraining(low, "level 低");
    for (const value of ["やや高い", "", "推奨", "高い "]) {
      for (const key of ["match", "risk", "support"]) {
        const v = trainingSample();
        v.verdict[key] = value;
        rejectsTraining(v, `${key} ${value}`);
      }
    }
  });

  it("必須のキーが無いと拒む（空にしたいところは空の文字）", () => {
    const cases: [string, (v: TrainingMutable) => void][] = [
      ["oneonone", (v) => delete (v as Record<string, unknown>).oneonone],
      ["verdict.support", (v) => delete v.verdict.support],
      ["role.cond", (v) => delete v.role.cond],
      ["steps[].say", (v) => delete v.role.steps[0]!.say],
      ["daily[].say", (v) => delete v.daily[0]!.say],
    ];
    for (const [label, mutate] of cases) {
      const v = trainingSample();
      mutate(v);
      rejectsTraining(v, label);
    }
    // 空の文字は受け入れる（urgent.why と role.why のほか）
    const empty = trainingSample();
    empty.role.cond = "";
    empty.urgent.actions[0]!.label = "";
    empty.role.steps[0]!.target = "";
    empty.role.steps[0]!.say = "";
    empty.role.steps[0]!.note = "";
    empty.daily[0]!.say = "";
    acceptsTraining(empty);
  });

  it("urgent.why と role.why が空・空白だけなら拒む", () => {
    for (const why of ["", "  ", " \n\t　"]) {
      const urgent = trainingSample();
      urgent.urgent.why = why;
      rejectsTraining(urgent, `urgent.why ${JSON.stringify(why)}`);
      const role = trainingSample();
      role.role.why = why;
      rejectsTraining(role, `role.why ${JSON.stringify(why)}`);
    }
  });

  it("配列の数の上下（hypotheses 1〜5、actions 1〜6、have 1〜5、lack 1〜6、steps 1〜6、daily 1〜8、oneonone 1〜5）", () => {
    const list = <T>(n: number, make: (i: number) => T) =>
      Array.from({ length: n }, (_, i) => make(i));
    const hypothesis = (i: number) => ({ level: "中", text: `原因${i}` });
    const action = (i: number) => ({ label: "", text: `一手${i}` });
    const step = (i: number) => ({
      badge: `STEP ${i + 1}`,
      target: "",
      title: `題${i}`,
      body: `本文${i}`,
      say: "",
      note: "",
    });
    const daily = (i: number) => ({ scene: "教える", ok: `ok${i}`, ng: `ng${i}`, say: "" });
    const question = (i: number) => ({ q: `質問${i}`, intent: `意図${i}` });
    const cases: [string, number, (v: TrainingMutable, n: number) => void][] = [
      ["hypotheses", 5, (v, n) => (v.urgent.hypotheses = list(n, hypothesis))],
      ["actions", 6, (v, n) => (v.urgent.actions = list(n, action))],
      ["have", 5, (v, n) => (v.role.have = list(n, (i) => `力${i}`))],
      ["lack", 6, (v, n) => (v.role.lack = list(n, (i) => `欠け${i}`))],
      ["steps", 6, (v, n) => (v.role.steps = list(n, step))],
      ["daily", 8, (v, n) => (v.daily = list(n, daily))],
      ["oneonone", 5, (v, n) => (v.oneonone = list(n, question))],
    ];
    for (const [label, max, set] of cases) {
      for (const n of [1, max]) {
        const ok = trainingSample();
        set(ok, n);
        expect(TrainingAiOutputSchema.safeParse(ok).success, `${label} ${n}`).toBe(true);
      }
      for (const n of [0, max + 1]) {
        const ng = trainingSample();
        set(ng, n);
        rejectsTraining(ng, `${label} ${n}`);
      }
    }
  });
});

type LongitudinalReadingMutable = Record<string, unknown> & {
  follow: unknown[];
  fwhy: unknown[];
};
type LongitudinalMutable = {
  top: Record<string, unknown>;
  levers: Record<string, unknown>[];
  readings: LongitudinalReadingMutable[];
  checks: unknown[];
} & Record<string, unknown>;

function longitudinalSample(): LongitudinalMutable {
  return structuredClone(validLongitudinalOutput()) as unknown as LongitudinalMutable;
}

const acceptsLongitudinal = (value: unknown, label: string) =>
  expect(LongitudinalAiOutputSchema.safeParse(value).success, label).toBe(true);
const rejectsLongitudinal = (value: unknown, label: string) =>
  expect(LongitudinalAiOutputSchema.safeParse(value).success, label).toBe(false);

describe("M7-ai-17 LongitudinalAiOutputSchema（11-6 §2.8.3）", () => {
  it("正しい例を受け入れる。札は 任せる・教える・認める・直す、接し方は 変える・続ける、種類は a・b・c のどれも受け入れる", () => {
    acceptsLongitudinal(validLongitudinalOutput(), "正しい例");
    expect(LONGITUDINAL_LABELS).toEqual(["任せる", "教える", "認める", "直す"]);
    expect(LONGITUDINAL_MODES).toEqual(["変える", "続ける"]);
    expect(READING_TYPES).toEqual(["a", "b", "c"]);
    for (const label of LONGITUDINAL_LABELS) {
      const top = longitudinalSample();
      top.top.label = label;
      acceptsLongitudinal(top, `top.label ${label}`);
      const lever = longitudinalSample();
      lever.levers[0]!.label = label;
      acceptsLongitudinal(lever, `levers[].label ${label}`);
    }
    for (const mode of LONGITUDINAL_MODES) {
      const v = longitudinalSample();
      v.levers[0]!.mode = mode;
      acceptsLongitudinal(v, `mode ${mode}`);
    }
    // 種類の並びと組み合わせはスキーマでは確かめない（同じ種類だけの 3 つも、c → b → a の並びも受け入れる）
    for (const type of READING_TYPES) {
      const v = longitudinalSample();
      for (const reading of v.readings) reading.type = type;
      acceptsLongitudinal(v, `type ${type} だけ`);
    }
    const reversed = longitudinalSample();
    reversed.readings.reverse();
    acceptsLongitudinal(reversed, "c → b → a");
  });

  it("スタブの出力（入力文の例・一手あり・スコアの見出しの無い入力文）を受け入れる。parseAiOutputText（経年比較）も同じ値で読む", () => {
    const { previous, current } = longitudinalExample();
    const inputs = [
      longitudinalInput(),
      {
        userText: buildLongitudinalUserText({
          previous,
          current,
          context: null,
          trainingAction: { why: "理由です。", actions: ["一手"] },
        }),
      },
      { userText: "" },
    ];
    for (const input of inputs) {
      const stub = buildLongitudinalStubOutput(input);
      acceptsLongitudinal(stub, input.userText.slice(0, 10));
      expect(parseAiOutputText("longitudinal", JSON.stringify(stub))).toEqual(stub);
      expect(parseStoredAiOutput("longitudinal", stub)).toEqual(stub);
    }
  });

  it("各段の余分なキーを拒む（.strict()）", () => {
    const cases: [string, (v: LongitudinalMutable) => void][] = [
      ["トップ", (v) => (v.extra = 1)],
      ["top", (v) => (v.top.extra = "x")],
      ["levers[]", (v) => (v.levers[0]!.extra = "x")],
      ["readings[]", (v) => (v.readings[2]!.extra = "x")],
    ];
    for (const [label, mutate] of cases) {
      const v = longitudinalSample();
      mutate(v);
      rejectsLongitudinal(v, label);
    }
  });

  it("列挙の外を拒む: label「聞く」（top と levers）、mode の外、type「d」", () => {
    for (const value of ["聞く", "", "任せる "]) {
      const top = longitudinalSample();
      top.top.label = value;
      rejectsLongitudinal(top, `top.label ${JSON.stringify(value)}`);
      const lever = longitudinalSample();
      lever.levers[1]!.label = value;
      rejectsLongitudinal(lever, `levers[].label ${JSON.stringify(value)}`);
    }
    for (const value of ["見直す", ""]) {
      const v = longitudinalSample();
      v.levers[0]!.mode = value;
      rejectsLongitudinal(v, `mode ${JSON.stringify(value)}`);
    }
    for (const value of ["d", "A", ""]) {
      const v = longitudinalSample();
      v.readings[1]!.type = value;
      rejectsLongitudinal(v, `type ${JSON.stringify(value)}`);
    }
  });

  it("必須のキーが無いと拒む（空にしたいところは空の文字）。空の文字は、headline と title（すべての readings で空）のほか受け入れる", () => {
    const cases: [string, (v: LongitudinalMutable) => void][] = [
      ["focus", (v) => delete (v as Record<string, unknown>).focus],
      ["checks", (v) => delete (v as Record<string, unknown>).checks],
      ["top.ref", (v) => delete v.top.ref],
      ["levers[].say", (v) => delete v.levers[1]!.say],
      ["readings[].sign", (v) => delete v.readings[0]!.sign],
      ["readings[].intent", (v) => delete v.readings[0]!.intent],
      ["readings[].fwhy", (v) => delete (v.readings[1] as Record<string, unknown>).fwhy],
      ["readings[].goalwhy", (v) => delete v.readings[2]!.goalwhy],
    ];
    for (const [label, mutate] of cases) {
      const v = longitudinalSample();
      mutate(v);
      rejectsLongitudinal(v, label);
    }
    const empty = longitudinalSample();
    empty.summary = "";
    empty.focus = "";
    for (const key of ["action", "scene", "why", "say", "ref"]) empty.top[key] = "";
    for (const key of ["after", "why", "say"]) empty.levers[0]![key] = "";
    for (const key of ["tag", "text", "sign", "ev", "ask", "intent", "ng", "goal", "qwhy"]) {
      empty.readings[0]![key] = "";
    }
    empty.readings[0]!.ngwhy = "";
    empty.readings[0]!.goalwhy = "";
    empty.readings[0]!.follow = [];
    empty.readings[0]!.fwhy = [];
    empty.checks = [""];
    acceptsLongitudinal(empty, "空の文字と、空の follow・fwhy");
  });

  it("headline が空・空白だけなら拒む", () => {
    for (const headline of ["", "  ", " \n\t　"]) {
      const v = longitudinalSample();
      v.headline = headline;
      rejectsLongitudinal(v, `headline ${JSON.stringify(headline)}`);
    }
  });

  it("title がすべて空（空白だけを含む）の readings を拒み、title のあるものが 1 つでもあれば受け入れる", () => {
    const none = longitudinalSample();
    none.readings[0]!.title = "";
    none.readings[1]!.title = "  ";
    none.readings[2]!.title = "　";
    rejectsLongitudinal(none, "title がすべて空");
    const one = longitudinalSample();
    one.readings[0]!.title = "";
    one.readings[1]!.title = "";
    acceptsLongitudinal(one, "title が 1 つ");
  });

  it("配列の数の上下（readings 1〜6、levers 0〜4、checks 0〜6、readings ごとの follow と fwhy 0〜4。follow の組の数は見ない）。外れたら数の確かめで拒む", () => {
    const list = <T>(n: number, make: (i: number) => T) =>
      Array.from({ length: n }, (_, i) => make(i));
    const reading = (i: number) => ({ ...longitudinalSample().readings[0]!, title: `題${i}` });
    const lever = (i: number) => ({ ...longitudinalSample().levers[0]!, after: `接し方${i}` });
    // [名前, 下限, 上限, 数を変える, 外れたときの refine の message]
    const cases: [string, number, number, (v: LongitudinalMutable, n: number) => void, string][] = [
      ["readings", 1, 6, (v, n) => (v.readings = list(n, reading)), "readings length"],
      ["levers", 0, 4, (v, n) => (v.levers = list(n, lever)), "levers length"],
      ["checks", 0, 6, (v, n) => (v.checks = list(n, (i) => `確かめること${i}`)), "checks length"],
      [
        "follow",
        0,
        4,
        (v, n) => (v.readings[1]!.follow = list(n, (i) => [`答え${i}`, `一言${i}`])),
        "follow length",
      ],
      ["fwhy", 0, 4, (v, n) => (v.readings[2]!.fwhy = list(n, (i) => `理由${i}`)), "follow length"],
    ];
    for (const [label, min, max, set, message] of cases) {
      for (const n of [min, max]) {
        const ok = longitudinalSample();
        set(ok, n);
        acceptsLongitudinal(ok, `${label} ${n}`);
      }
      for (const n of min === 0 ? [max + 1] : [min - 1, max + 1]) {
        const ng = longitudinalSample();
        set(ng, n);
        const result = LongitudinalAiOutputSchema.safeParse(ng);
        expect(result.success, `${label} ${n}`).toBe(false);
        // readings 0 は title のある readings も無いが、数の確かめでも拒む
        expect(
          result.error?.issues.map((issue) => issue.message),
          `${label} ${n}`,
        ).toContain(message);
      }
    }
    // follow の組の中の数（[答えの型, 次の一言]）はスキーマでは決めない（2 つ以上の組だけを使うのは表示。§2.6.7）
    const pairs = longitudinalSample();
    pairs.readings[0]!.follow = [[], ["答えだけ"], ["答え", "一言", "余り"]];
    acceptsLongitudinal(pairs, "follow の組の数");
  });

  it("形の違う値を拒む（follow の組が文字の配列でない、checks・fwhy に文字でない値、readings が配列でない、top が null）", () => {
    const cases: [string, (v: LongitudinalMutable) => void][] = [
      ["follow の組が文字", (v) => (v.readings[0]!.follow = ["答え", "一言"])],
      ["follow の組に数", (v) => (v.readings[0]!.follow = [["答え", 1]])],
      ["checks に数", (v) => (v.checks = ["確かめること", 3])],
      ["fwhy に null", (v) => (v.readings[0]!.fwhy = [null])],
      ["readings がオブジェクト", (v) => (v.readings = { 0: v.readings[0] } as never)],
      ["top が null", (v) => (v.top = null as never)],
    ];
    for (const [label, mutate] of cases) {
      const v = longitudinalSample();
      mutate(v);
      rejectsLongitudinal(v, label);
    }
  });
});
