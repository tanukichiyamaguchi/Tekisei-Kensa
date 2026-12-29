// GitHub Actions のワークフローの単体テスト（firebase-ops-workflow.test.ts・firebase-deploy-workflow.test.ts）の補助。
// .github/workflows のファイルを読み、画面の入力で、ジョブの段を上から順に動かす。段の run は GitHub Actions と同じ bash -e で動かし、pnpm は
// 引数を書き出すだけのものに替える（Firebase には接続しない。bash と jq を使う）。読めない書き方（知らない式・if・run）は、飛ばさずに失敗にする
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect } from "vitest";

export type Inputs = Readonly<Record<string, string>>;
type Env = readonly (readonly [name: string, value: string])[];

export interface Workflow {
  readonly text: string;
  /** ジョブの段（steps）より前の文字と、ジョブの env */
  readonly job: string;
  readonly jobEnv: Env;
  /** 入力の定義（画面の並び）。初めの値は、default か、無ければ選択肢の先頭（どちらも無ければ空） */
  readonly inputs: readonly {
    readonly name: string;
    readonly type: string;
    readonly options: readonly string[];
    readonly initial: string;
  }[];
  readonly initial: Inputs;
  /** run が null の段は uses（動かさない） */
  readonly steps: readonly {
    readonly condition: string | null;
    readonly env: Env;
    readonly run: string | null;
  }[];
}

/** 字下げ indent の env: の、名前と値（値は ${{ … }} のまま） */
function envOf(text: string, indent: string): Env {
  const body = new RegExp(`^${indent}env:\\n((?:${indent}  .+\\n?)+)`, "m").exec(text)?.[1] ?? "";
  return [...body.matchAll(/^ +(\w+): (.+)$/gm)].map(([, name, value]) => [name!, value!]);
}

/** .github/workflows の、ジョブが 1 つのワークフローを読む */
export function readWorkflow(name: string): Workflow {
  const text = readFileSync(
    fileURLToPath(new URL(`../../../.github/workflows/${name}`, import.meta.url)),
    "utf8",
  );
  const inputs = [...text.matchAll(/^ {6}(\w+):\n((?: {8}.+\n)+)/gm)].map(([, name, body]) => {
    const value = (key: string) => new RegExp(`^ {8}${key}: (.+)$`, "m").exec(body!)?.[1];
    const options = value("options")?.slice(1, -1).split(", ") ?? [];
    const initial = value("default") ?? options[0] ?? "";
    return { name: name!, type: value("type")!, options, initial };
  });
  const [job, stepsText] = text.split("\n    steps:\n") as [string, string];
  const steps = stepsText
    .split(/^ {6}- /m)
    .slice(1)
    .map((step) => ({
      condition: /^ {8}if: (.+)$/m.exec(step)?.[1] ?? null,
      env: envOf(step, "        "),
      run:
        /^ {8}run: \|\n((?: {10}.+\n?)+)/m.exec(step)?.[1]!.replace(/^ {10}/gm, "") ??
        /^(?: {8})?run: ([^|>].*)$/m.exec(step)?.[1] ??
        (/^(?: {8})?uses: /m.test(step) ? null : "exit 99"), // 読めない書き方の run は、飛ばさずに失敗にする
    }));
  const initial = Object.fromEntries(inputs.map((input) => [input.name, input.initial]));
  return { text, job, jobEnv: envOf(job, "    "), inputs, initial, steps };
}

/** ${{ … }} を値にする。この 3 つの形だけ（ほかの形を使ったら失敗にする）。Secret は、鍵の JSON の形にする */
function evaluate(text: string, inputs: Inputs): string {
  return text.replace(/\$\{\{(.*?)\}\}/g, (_, expression: string) => {
    const [, context, name] = /^ (inputs|vars|secrets)\.(\w+) $/.exec(expression) ?? [];
    if (!context) throw new Error(`テストの知らない式: ${expression}`);
    if (context === "inputs") return inputs[name!]!;
    return context === "secrets" ? `{"dummy":"${name}"}` : `dummy-${name}`;
  });
}

/** 段の if。inputs.task == '…' と always() だけ。always() の段だけは、前の段が失敗したあとも動く */
function isMet(condition: string | null, inputs: Inputs, failed: boolean): boolean {
  if (condition === "always()") return true;
  const task = /^inputs\.task == '([\w-]+)'$/.exec(condition ?? "")?.[1];
  if (condition !== null && !task) throw new Error(`テストの知らない if: ${condition}`);
  return !failed && (condition === null || inputs.task === task);
}

/**
 * 画面の入力（given のほかは初めの値）で、ジョブの段を順に動かす。uses の段は飛ばす。段が失敗したあとは、always() の段だけを動かす。
 * pnpm には、install のほかの呼び出しで動かす sh の中身を渡す（env は、段と pnpm に渡す環境変数）
 */
export function runJob(
  { jobEnv, initial, steps }: Workflow,
  given: Inputs,
  { pnpm, env: extraEnv = {} }: Readonly<{ pnpm: string; env?: Readonly<Record<string, string>> }>,
) {
  const inputs = { ...initial, ...given };
  const dir = mkdtempSync(join(tmpdir(), "workflow-"));
  const file = (name: string) => join(dir, name);
  const read = (name: string) => readFileSync(file(name), "utf8");
  try {
    // 引数を 1 行ずつ calls に書く（呼び出しごとに空の行で区切る）
    writeFileSync(
      file("pnpm"),
      `#!/bin/sh
printf '%s\\n' "$@" "" >> "$CALLS"
if [ "$1" = install ]; then exit 0; fi
${pnpm}`,
    );
    chmodSync(file("pnpm"), 0o755);
    writeFileSync(file("event.json"), JSON.stringify({ inputs }));
    for (const name of ["calls", "summary", "env"]) writeFileSync(file(name), "");
    mkdirSync(file("temp"));
    const masks: string[] = [];
    const log: string[] = [];
    const print = (text: string) =>
      log.push(masks.reduce((masked, value) => masked.replaceAll(value, "***"), text));
    let code = 0;
    for (const step of steps) {
      if (step.run === null || !isMet(step.condition, inputs, code !== 0)) continue;
      const run = evaluate(step.run, inputs);
      const env = [...jobEnv, ...step.env].map(
        ([name, value]) => [name, evaluate(value, inputs)] as const,
      );
      print(run);
      for (const [name, value] of env) print(`${name}: ${value}`);
      const result = spawnSync("bash", ["-e", "-c", run], {
        encoding: "utf8",
        // このテストを動かす機械の環境変数は渡さない（CI では、GITHUB_ENV などに本物が入っている）
        env: {
          // 前の段が GITHUB_ENV に書いた環境変数
          ...Object.fromEntries([...read("env").matchAll(/^(\w+)=(.*)$/gm)].map((m) => m.slice(1))),
          ...Object.fromEntries(env),
          ...extraEnv,
          PATH: `${dir}:${process.env.PATH}`,
          LANG: "C.UTF-8",
          GITHUB_EVENT_PATH: file("event.json"),
          GITHUB_STEP_SUMMARY: file("summary"),
          GITHUB_ENV: file("env"),
          RUNNER_TEMP: file("temp"),
          CALLS: file("calls"),
        },
      });
      // 標準エラーを先に見る（ランナーは、同じころに出た 2 つを、標準エラーから先に処理する。伏せ字の登録に間に合わない値を見落とさない）
      for (const line of (result.stderr + result.stdout).split("\n")) {
        const mask = /^::add-mask::(.*)$/.exec(line);
        if (mask) masks.push(mask[1]!);
        else print(line);
      }
      code ||= result.status ?? -1;
    }
    const [install, ...calls] = read("calls")
      .split("\n\n")
      .slice(0, -1)
      .map((call) => call.split("\n"));
    if (install) expect(install).toEqual(["install", "--frozen-lockfile"]);
    return {
      /** 初めに失敗した段の終了コード（どの段も失敗しなければ 0） */
      code,
      /** 依存を入れる段まで進んだか（pnpm を動かす 1 回目。false なら、pnpm は 1 回も動いていない） */
      installed: install !== undefined,
      /** そのあとに呼ばれた pnpm の引数 */
      calls,
      /** 公開のログに出る文字: 段ごとに run の文字・env の値・出力（::add-mask:: で登録した値は、登録のあとの行で *** になる） */
      log: log.join("\n"),
      summary: read("summary"),
      masks,
      /** 一時フォルダ（RUNNER_TEMP）に残ったファイル */
      left: readdirSync(file("temp")),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
