// U-16（08 §3.2.2）・M7-ai-18（11-6 §5.1。採用向け・育成・定着・経年比較）: lib/ai/providers/anthropic.ts。
// SDK の fetch をモックする（07 §4.2、§4.6、§5.3、11-6 §2.9・§3.7.3）
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { type AiFailureReason, AiProviderError } from "@/lib/ai/errors";
import { AI_MAX_TOKENS } from "@/lib/ai/kinds";
import { buildMessages } from "@/lib/ai/prompt-builder";
import { createAnthropicProvider, toAiProviderError } from "@/lib/ai/providers/anthropic";
import type { GenerateOptions } from "@/lib/ai/types";

import {
  longitudinalInput,
  t06Input,
  t06TrainingInput,
  validLongitudinalOutput,
  validOutput,
  validTrainingOutput,
} from "./helpers";

interface Captured {
  url: string;
  body: Record<string, unknown>;
  headers: Headers;
}

type Handler = (captured: Captured, init: RequestInit) => Response | Promise<Response>;

function mockFetch(handler: Handler): { fetch: typeof fetch; calls: Captured[] } {
  const calls: Captured[] = [];
  const fn = async (input: string | URL | Request, init?: RequestInit) => {
    const captured: Captured = {
      url: String(input),
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      headers: new Headers(init?.headers),
    };
    calls.push(captured);
    return handler(captured, init ?? {});
  };
  return { fetch: fn as typeof fetch, calls };
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "request-id": "req_test_123",
      // SDK の自動再試行を止める（再試行の待ち時間をテストに持ち込まない）
      "x-should-retry": "false",
      ...headers,
    },
  });
}

function messageBody(overrides: Record<string, unknown> = {}) {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-20260601",
    content: [
      { type: "thinking", thinking: "", signature: "sig" },
      { type: "text", text: JSON.stringify(validOutput()) },
    ],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: {
      input_tokens: 812,
      output_tokens: 2345,
      cache_read_input_tokens: 6000,
      cache_creation_input_tokens: 0,
    },
    ...overrides,
  };
}

function errorBody(type: string) {
  return { type: "error", error: { type, message: "テスト用のエラー" } };
}

const options = (signal: AbortSignal = new AbortController().signal): GenerateOptions => ({
  model: "claude-opus-5",
  promptVersion: "recruitment-v1",
  signal,
});

async function failure(promise: Promise<unknown>): Promise<AiProviderError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AiProviderError);
    return error as AiProviderError;
  }
  throw new Error("例外が投げられませんでした");
}

describe("U-16 Anthropic provider: 成功", () => {
  it("構造化出力の応答から AiGenerateResult を組み立てる", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(200, messageBody()));
    const provider = createAnthropicProvider({ apiKey: "sk-test-dummy", fetch });
    const result = await provider.generate("recruitment", t06Input(), options());

    expect(provider.name).toBe("anthropic");
    expect(result.output).toEqual(validOutput());
    expect(result.rawText).toBe(JSON.stringify(validOutput()));
    expect(result.model).toBe("claude-opus-5-20260601");
    expect(result.promptVersion).toBe("recruitment-v1");
    expect(result.analysisKind).toBe("recruitment");
    expect(result.usage).toEqual({
      inputTokens: 812,
      outputTokens: 2345,
      cacheReadInputTokens: 6000,
      cacheCreationInputTokens: 0,
    });
    expect(result.stopReason).toBe("end_turn");
    expect(result.requestId).toBe("req_test_123");
    expect(calls).toHaveLength(1);
  });

  it("text ブロックが複数なら結合し、cache_* が null なら 0", async () => {
    const json = JSON.stringify(validOutput());
    const { fetch } = mockFetch(() =>
      jsonResponse(
        200,
        messageBody({
          content: [
            { type: "text", text: json.slice(0, 10) },
            { type: "text", text: json.slice(10) },
          ],
          usage: {
            input_tokens: 1,
            output_tokens: 2,
            cache_read_input_tokens: null,
            cache_creation_input_tokens: null,
          },
        }),
      ),
    );
    const result = await createAnthropicProvider({ apiKey: "k", fetch }).generate(
      "recruitment",
      t06Input(),
      options(),
    );
    expect(result.rawText).toBe(json);
    expect(result.usage?.cacheReadInputTokens).toBe(0);
    expect(result.usage?.cacheCreationInputTokens).toBe(0);
  });

  it("リクエスト: 07 §4.2 のパラメータ。max_tokens は採用向けの上限 16000（AI_MAX_TOKENS）。temperature 等を送らず、system に cache_control が付く", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(200, messageBody()));
    await createAnthropicProvider({ apiKey: "sk-test-dummy", fetch }).generate(
      "recruitment",
      t06Input(),
      options(),
    );
    const call = calls[0]!;
    expect(call.url).toMatch(/\/v1\/messages$/);
    expect(call.headers.get("x-api-key")).toBe("sk-test-dummy");
    const body = call.body;
    const expected = buildMessages("recruitment", t06Input(), "recruitment-v1");

    expect(body.model).toBe("claude-opus-5");
    expect(body.max_tokens).toBe(AI_MAX_TOKENS.recruitment);
    expect(body.max_tokens).toBe(16000);
    expect(body.thinking).toEqual({ type: "adaptive", display: "omitted" });
    const outputConfig = body.output_config as { effort: string; format: Record<string, unknown> };
    expect(outputConfig.effort).toBe("high");
    expect(outputConfig.format.type).toBe("json_schema");
    const schema = outputConfig.format.schema as Record<string, unknown>;
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(Object.keys(schema.properties as object).sort()).toEqual(
      ["cautions", "questions", "retention", "strengths", "summary", "verdict"].sort(),
    );
    expect(body.system).toEqual([
      { type: "text", text: expected.system, cache_control: { type: "ephemeral" } },
    ]);
    expect(body.messages).toEqual([{ role: "user", content: expected.user }]);
    for (const key of ["temperature", "top_p", "top_k", "tools", "tool_choice", "stream"]) {
      expect(body).not.toHaveProperty(key);
    }
    expect(JSON.stringify(body)).not.toContain("budget_tokens");
  });
});

describe("U-16 Anthropic provider: 応答の検証（07 §3.4）", () => {
  const run = async (overrides: Record<string, unknown>) => {
    const { fetch } = mockFetch(() => jsonResponse(200, messageBody(overrides)));
    return failure(
      createAnthropicProvider({ apiKey: "k", fetch }).generate(
        "recruitment",
        t06Input(),
        options(),
      ),
    );
  };

  it("stop_reason = refusal → refusal（本文の検証より先に判定）", async () => {
    const error = await run({ stop_reason: "refusal", content: [{ type: "text", text: "" }] });
    expect(error.reason).toBe("refusal");
    expect(error.retryable).toBe(false);
    expect(error.requestId).toBe("req_test_123");
  });

  it("stop_reason = max_tokens → truncated（途中で切れた JSON でも truncated）", async () => {
    const text = JSON.stringify(validOutput()).slice(0, 50);
    const error = await run({ stop_reason: "max_tokens", content: [{ type: "text", text }] });
    expect(error.reason).toBe("truncated");
  });

  it("スキーマ検証の失敗 → invalid_json（本文・氏名を例外に含めない）", async () => {
    const bad = { ...validOutput(), strengths: [] };
    const error = await run({ content: [{ type: "text", text: JSON.stringify(bad) }] });
    expect(error.reason).toBe("invalid_json");
    expect(error.message).not.toContain("山田");
    const empty = await run({ content: [] });
    expect(empty.reason).toBe("invalid_json");
  });
});

describe("M7-ai-18 Anthropic provider: 種類と版（11-6 §3.7.3）", () => {
  it("種類の違う版（training に recruitment-v2、recruitment に training-v1、longitudinal に recruitment-v1、recruitment・training に longitudinal-v1）・登録されていない版は config_error で、API（fetch）を呼ばない", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(200, messageBody()));
    const provider = createAnthropicProvider({ apiKey: "k", fetch });
    const training = await failure(
      provider.generate("training", t06TrainingInput(), {
        ...options(),
        promptVersion: "recruitment-v2",
      }),
    );
    expect(training.reason).toBe("config_error");
    const recruitment = await failure(
      provider.generate("recruitment", t06Input(), { ...options(), promptVersion: "training-v1" }),
    );
    expect(recruitment.reason).toBe("config_error");
    const longitudinal = await failure(
      provider.generate("longitudinal", longitudinalInput(), options()),
    );
    expect(longitudinal.reason).toBe("config_error");
    for (const [kind, input] of [
      ["recruitment", t06Input()],
      ["training", t06TrainingInput()],
    ] as const) {
      const error = await failure(
        provider.generate(kind, input, { ...options(), promptVersion: "longitudinal-v1" }),
      );
      expect(error.reason, kind).toBe("config_error");
    }
    const unknown = await failure(
      provider.generate("recruitment", t06Input(), {
        ...options(),
        promptVersion: "recruitment-v9",
      }),
    );
    expect(unknown.reason).toBe("config_error");
    expect(calls).toHaveLength(0);
  });

  it("採用向けの版 recruitment-v2 でも同じ要求の形（max_tokens 16000・effort high・思考の表示なし・採用向けのスキーマ）", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(200, messageBody()));
    const result = await createAnthropicProvider({ apiKey: "k", fetch }).generate(
      "recruitment",
      t06Input(),
      { ...options(), promptVersion: "recruitment-v2" },
    );
    expect(result.promptVersion).toBe("recruitment-v2");
    expect(result.analysisKind).toBe("recruitment");
    const body = calls[0]!.body;
    expect(body.max_tokens).toBe(16000);
    expect(body.thinking).toEqual({ type: "adaptive", display: "omitted" });
    const outputConfig = body.output_config as { effort: string; format: Record<string, unknown> };
    expect(outputConfig.effort).toBe("high");
    expect(
      Object.keys((outputConfig.format.schema as { properties: object }).properties).sort(),
    ).toEqual(["cautions", "questions", "retention", "strengths", "summary", "verdict"].sort());
    const expected = buildMessages("recruitment", t06Input(), "recruitment-v2");
    expect(body.system).toEqual([
      { type: "text", text: expected.system, cache_control: { type: "ephemeral" } },
    ]);
  });
});

describe("U-16 Anthropic provider: SDK 例外の分類（07 §4.6 の表）", () => {
  const cases: [number, string, AiFailureReason, boolean][] = [
    [429, "rate_limit_error", "rate_limited", true],
    [401, "authentication_error", "auth_error", false],
    [403, "permission_error", "auth_error", false],
    [402, "billing_error", "auth_error", false],
    [400, "invalid_request_error", "invalid_request", false],
    [404, "not_found_error", "invalid_request", false],
    [422, "invalid_request_error", "invalid_request", false],
    [500, "api_error", "provider_error", true],
    [529, "overloaded_error", "provider_error", true],
  ];

  it.each(cases)("HTTP %i（%s）→ %s（retryable: %s）", async (status, type, reason, retryable) => {
    const { fetch, calls } = mockFetch(() => jsonResponse(status, errorBody(type)));
    const error = await failure(
      createAnthropicProvider({ apiKey: "k", fetch }).generate(
        "recruitment",
        t06Input(),
        options(),
      ),
    );
    expect(error.reason).toBe(reason);
    expect(error.retryable).toBe(retryable);
    expect(error.requestId).toBe("req_test_123");
    expect(error.message).not.toContain("山田");
    expect(calls).toHaveLength(1);
  });

  it("API のエラー本文の message を例外の message に残す（原因調査用。300 文字まで）", async () => {
    const body = { type: "error", error: { type: "not_found_error", message: "model: claude-x" } };
    const { fetch } = mockFetch(() => jsonResponse(404, body));
    const error = await failure(
      createAnthropicProvider({ apiKey: "k", fetch }).generate(
        "recruitment",
        t06Input(),
        options(),
      ),
    );
    expect(error.message).toContain("status=404");
    expect(error.message).toContain("message=model: claude-x");
  });

  it("接続エラー → provider_error（SDK が 1 回だけ再試行する: maxRetries 1）", async () => {
    const { fetch, calls } = mockFetch(() => {
      throw new TypeError("fetch failed");
    });
    const error = await failure(
      createAnthropicProvider({ apiKey: "k", fetch }).generate(
        "recruitment",
        t06Input(),
        options(),
      ),
    );
    expect(error.reason).toBe("provider_error");
    expect(error.retryable).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("生成中の AbortSignal 発火 → timeout", async () => {
    const controller = new AbortController();
    const { fetch } = mockFetch(
      (_captured, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted.", "AbortError"));
          });
          setTimeout(() => controller.abort(), 10);
        }),
    );
    const error = await failure(
      createAnthropicProvider({ apiKey: "k", fetch }).generate(
        "recruitment",
        t06Input(),
        options(controller.signal),
      ),
    );
    expect(error.reason).toBe("timeout");
    expect(error.retryable).toBe(true);
  });

  it("toAiProviderError: タイムアウト・中断・その他", () => {
    expect(toAiProviderError(new Anthropic.APIConnectionTimeoutError()).reason).toBe("timeout");
    expect(
      toAiProviderError(new Anthropic.APIConnectionError({ message: "Request timed out." })).reason,
    ).toBe("timeout");
    expect(
      toAiProviderError(new Anthropic.APIConnectionError({ message: "Connection error." })).reason,
    ).toBe("provider_error");
    expect(toAiProviderError(new Anthropic.APIUserAbortError()).reason).toBe("timeout");
    expect(toAiProviderError(new DOMException("aborted", "AbortError")).reason).toBe("timeout");
    const passthrough = new AiProviderError("config_error", "x");
    expect(toAiProviderError(passthrough)).toBe(passthrough);
    const other = toAiProviderError(new Error("山田 太郎"));
    expect(other.reason).toBe("provider_error");
    expect(other.message).not.toContain("山田");
  });
});

describe("M7-ai-18 Anthropic provider: 育成・定着（11-6 §2.9・§3.7.3）", () => {
  const trainingOptions = (): GenerateOptions => ({ ...options(), promptVersion: "training-v1" });
  const trainingBody = (overrides: Record<string, unknown> = {}) =>
    messageBody({
      content: [
        { type: "thinking", thinking: "", signature: "sig" },
        { type: "text", text: JSON.stringify(validTrainingOutput()) },
      ],
      ...overrides,
    });

  it("要求: max_tokens 16000・effort high・思考は適応で表示なし・育成・定着のスキーマの format・system の cache_control・user に 8 項目の表示名", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(200, trainingBody()));
    await createAnthropicProvider({ apiKey: "k", fetch }).generate(
      "training",
      t06TrainingInput(),
      trainingOptions(),
    );
    expect(calls).toHaveLength(1);
    const body = calls[0]!.body;
    expect(body.max_tokens).toBe(AI_MAX_TOKENS.training);
    expect(body.max_tokens).toBe(16000);
    expect(body.thinking).toEqual({ type: "adaptive", display: "omitted" });
    const outputConfig = body.output_config as { effort: string; format: Record<string, unknown> };
    expect(outputConfig.effort).toBe("high");
    expect(outputConfig.format.type).toBe("json_schema");
    const schema = outputConfig.format.schema as Record<string, unknown>;
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(Object.keys(schema.properties as object).sort()).toEqual(
      ["daily", "oneonone", "role", "urgent", "verdict"].sort(),
    );
    const expected = buildMessages("training", t06TrainingInput(), "training-v1");
    expect(body.system).toEqual([
      { type: "text", text: expected.system, cache_control: { type: "ephemeral" } },
    ]);
    expect(body.messages).toEqual([{ role: "user", content: expected.user }]);
    const user = (body.messages as { content: string }[])[0]!.content;
    expect(user).toContain("【責任者・幹部の入力】\n勤続年数:2年目\n現在の評価:期待どおり\n");
    expect(user).toContain("気になっていること:報告が少ない\n");
    for (const key of ["temperature", "top_p", "top_k", "tools", "tool_choice", "stream"]) {
      expect(body).not.toHaveProperty(key);
    }
  });

  it("応答から AiGenerateResult<'training'> を組み立てる", async () => {
    const { fetch } = mockFetch(() => jsonResponse(200, trainingBody()));
    const result = await createAnthropicProvider({ apiKey: "k", fetch }).generate(
      "training",
      t06TrainingInput(),
      trainingOptions(),
    );
    expect(result.output).toEqual(validTrainingOutput());
    expect(result.rawText).toBe(JSON.stringify(validTrainingOutput()));
    expect(result.promptVersion).toBe("training-v1");
    expect(result.analysisKind).toBe("training");
    expect(result.usage?.outputTokens).toBe(2345);
    expect(result.requestId).toBe("req_test_123");
  });

  it("確かめの順: refusal → refusal、stop_reason max_tokens → truncated、形の違う出力 → invalid_json", async () => {
    const run = async (overrides: Record<string, unknown>) => {
      const { fetch } = mockFetch(() => jsonResponse(200, trainingBody(overrides)));
      return failure(
        createAnthropicProvider({ apiKey: "k", fetch }).generate(
          "training",
          t06TrainingInput(),
          trainingOptions(),
        ),
      );
    };
    expect(
      (await run({ stop_reason: "refusal", content: [{ type: "text", text: "" }] })).reason,
    ).toBe("refusal");
    const cut = JSON.stringify(validTrainingOutput()).slice(0, 40);
    expect(
      (await run({ stop_reason: "max_tokens", content: [{ type: "text", text: cut }] })).reason,
    ).toBe("truncated");
    // 採用向けの形の出力、数の上限を超える出力
    const recruitmentShape = await run({
      content: [{ type: "text", text: JSON.stringify(validOutput()) }],
    });
    expect(recruitmentShape.reason).toBe("invalid_json");
    expect(recruitmentShape.message).not.toContain("山田");
    const tooMany = { ...validTrainingOutput(), oneonone: Array(6).fill({ q: "q", intent: "i" }) };
    expect((await run({ content: [{ type: "text", text: JSON.stringify(tooMany) }] })).reason).toBe(
      "invalid_json",
    );
  });
});

describe("M7-ai-18 Anthropic provider: 経年比較（11-6 §2.9・§3.7.3）", () => {
  const longitudinalOptions = (): GenerateOptions => ({
    ...options(),
    promptVersion: "longitudinal-v1",
  });
  const longitudinalBody = (overrides: Record<string, unknown> = {}) =>
    messageBody({
      content: [
        { type: "thinking", thinking: "", signature: "sig" },
        { type: "text", text: JSON.stringify(validLongitudinalOutput()) },
      ],
      ...overrides,
    });

  it("要求: max_tokens 32000・effort high・思考は適応で表示なし・経年比較のスキーマの format・system の cache_control・user は入力文そのまま", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(200, longitudinalBody()));
    await createAnthropicProvider({ apiKey: "k", fetch }).generate(
      "longitudinal",
      longitudinalInput(),
      longitudinalOptions(),
    );
    expect(calls).toHaveLength(1);
    const body = calls[0]!.body;
    expect(body.model).toBe("claude-opus-5");
    expect(body.max_tokens).toBe(AI_MAX_TOKENS.longitudinal);
    expect(body.max_tokens).toBe(32000);
    expect(body.thinking).toEqual({ type: "adaptive", display: "omitted" });
    const outputConfig = body.output_config as { effort: string; format: Record<string, unknown> };
    expect(outputConfig.effort).toBe("high");
    expect(outputConfig.format.type).toBe("json_schema");
    const schema = outputConfig.format.schema as Record<string, unknown>;
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(Object.keys(schema.properties as object).sort()).toEqual(
      ["checks", "focus", "headline", "levers", "readings", "summary", "top"].sort(),
    );
    const expected = buildMessages("longitudinal", longitudinalInput(), "longitudinal-v1");
    expect(body.system).toEqual([
      { type: "text", text: expected.system, cache_control: { type: "ephemeral" } },
    ]);
    expect(body.messages).toEqual([{ role: "user", content: longitudinalInput().userText }]);
    for (const key of ["temperature", "top_p", "top_k", "tools", "tool_choice", "stream"]) {
      expect(body).not.toHaveProperty(key);
    }
    expect(JSON.stringify(body)).not.toContain("budget_tokens");
  });

  it("応答から AiGenerateResult<'longitudinal'> を組み立てる（出力の「{氏名}」はそのまま）", async () => {
    const { fetch } = mockFetch(() => jsonResponse(200, longitudinalBody()));
    const result = await createAnthropicProvider({ apiKey: "k", fetch }).generate(
      "longitudinal",
      longitudinalInput(),
      longitudinalOptions(),
    );
    expect(result.output).toEqual(validLongitudinalOutput());
    expect(result.output.headline).toContain("{氏名}さん");
    expect(result.rawText).toBe(JSON.stringify(validLongitudinalOutput()));
    expect(result.model).toBe("claude-opus-5-20260601");
    expect(result.promptVersion).toBe("longitudinal-v1");
    expect(result.analysisKind).toBe("longitudinal");
    expect(result.usage).toEqual({
      inputTokens: 812,
      outputTokens: 2345,
      cacheReadInputTokens: 6000,
      cacheCreationInputTokens: 0,
    });
    expect(result.stopReason).toBe("end_turn");
    expect(result.requestId).toBe("req_test_123");
  });

  it("確かめの順: refusal → refusal、stop_reason max_tokens → truncated、形の違う出力（ほかの種類の形・数の上限を超える）→ invalid_json", async () => {
    const run = async (overrides: Record<string, unknown>) => {
      const { fetch } = mockFetch(() => jsonResponse(200, longitudinalBody(overrides)));
      return failure(
        createAnthropicProvider({ apiKey: "k", fetch }).generate(
          "longitudinal",
          longitudinalInput(),
          longitudinalOptions(),
        ),
      );
    };
    expect(
      (await run({ stop_reason: "refusal", content: [{ type: "text", text: "" }] })).reason,
    ).toBe("refusal");
    const cut = JSON.stringify(validLongitudinalOutput()).slice(0, 40);
    expect(
      (await run({ stop_reason: "max_tokens", content: [{ type: "text", text: cut }] })).reason,
    ).toBe("truncated");
    for (const shape of [validOutput(), validTrainingOutput()]) {
      const error = await run({ content: [{ type: "text", text: JSON.stringify(shape) }] });
      expect(error.reason).toBe("invalid_json");
      expect(error.retryable).toBe(false);
    }
    const tooMany = { ...validLongitudinalOutput(), checks: Array(7).fill("確かめること") };
    const error = await run({ content: [{ type: "text", text: JSON.stringify(tooMany) }] });
    expect(error.reason).toBe("invalid_json");
    expect(error.message).not.toContain("確かめること");
  });
});
