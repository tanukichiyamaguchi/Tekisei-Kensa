// .github/workflows/firebase-ops.yml（02 §9.9、10 K-12・K-17・K-55。ID なし）: 画面の入力で、ジョブの段を上から順に動かし、どの運用の
// スクリプトがどの引数で呼ばれるか、入れ間違いを本番につなぐ前に止めるか、公開のログに個人情報が出ないかを確かめる。段の run は
// GitHub Actions と同じ bash -e で動かし、pnpm は引数を書き出すだけのものに替える（Firebase には接続しない。bash と jq を使う）
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// 段を子プロセスで何度も動かすので、混んだ機械でも時間切れにならないようにする
vi.setConfig({ testTimeout: 30_000 });

const WORKFLOW = readFileSync(
  fileURLToPath(new URL("../../../.github/workflows/firebase-ops.yml", import.meta.url)),
  "utf8",
);

/** 入力の定義（画面の並び）。初めの値は、default か、無ければ選択肢の先頭 */
const INPUTS = [...WORKFLOW.matchAll(/^ {6}(\w+):\n((?: {8}.+\n)+)/gm)].map(([, name, body]) => {
  const value = (key: string) => new RegExp(`^ {8}${key}: (.+)$`, "m").exec(body!)?.[1];
  const options = value("options")?.slice(1, -1).split(", ") ?? [];
  return { name: name!, type: value("type")!, options, initial: value("default") ?? options[0] };
});
type Inputs = Readonly<Record<string, string>>;
const INITIAL: Inputs = Object.fromEntries(INPUTS.map((i) => [i.name, i.initial ?? ""]));
const optionsOf = (name: string) => INPUTS.find((i) => i.name === name)!.options;

type Env = readonly (readonly [name: string, value: string])[];
/** 字下げ indent の env: の、名前と値（値は ${{ … }} のまま） */
function envOf(text: string, indent: string): Env {
  const body = new RegExp(`^${indent}env:\\n((?:${indent}  .+\\n?)+)`, "m").exec(text)?.[1] ?? "";
  return [...body.matchAll(/^ +(\w+): (.+)$/gm)].map(([, name, value]) => [name!, value!]);
}
const [JOB, STEPS_TEXT] = WORKFLOW.split("\n    steps:\n") as [string, string];
const JOB_ENV = envOf(JOB, "    ");
const STEPS = STEPS_TEXT.split(/^ {6}- /m)
  .slice(1)
  .map((text) => ({
    condition: /^ {8}if: (.+)$/m.exec(text)?.[1] ?? null,
    env: envOf(text, "        "),
    run:
      /^ {8}run: \|\n((?: {10}.+\n?)+)/m.exec(text)?.[1]!.replace(/^ {10}/gm, "") ??
      /^(?: {8})?run: ([^|>].*)$/m.exec(text)?.[1] ??
      (/^(?: {8})?uses: /m.test(text) ? null : "exit 99"), // 読めない書き方の run は、飛ばさずに失敗にする
  }));

/** ${{ … }} を値にする。この 3 つの形だけ（ほかの形を使ったら失敗にする） */
function evaluate(text: string, inputs: Inputs): string {
  return text.replace(/\$\{\{(.*?)\}\}/g, (_, expression: string) => {
    const [, context, name] = /^ (inputs|vars|secrets)\.(\w+) $/.exec(expression) ?? [];
    if (!context) throw new Error(`テストの知らない式: ${expression}`);
    return context === "inputs" ? inputs[name!]! : `dummy-${name}`;
  });
}

/** 段の if。inputs.task == '…' だけ */
function isMet(condition: string | null, inputs: Inputs): boolean {
  if (condition === null) return true;
  const task = /^inputs\.task == '([\w-]+)'$/.exec(condition)?.[1];
  if (!task) throw new Error(`テストの知らない if: ${condition}`);
  return inputs.task === task;
}

let dir: string;
const file = (name: string) => join(dir, name);
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "firebase-ops-"));
  // 引数を 1 行ずつ calls に書く。install のほかは、標準出力と標準エラーに 1 行ずつ出して PNPM_CODE で終わる
  writeFileSync(
    file("pnpm"),
    `#!/bin/sh
printf '%s\\n' "$@" "" >> "$CALLS"
if [ "$1" = install ]; then exit 0; fi
echo "結果の行"
echo "知らせの行" >&2
exit "$PNPM_CODE"
`,
  );
  chmodSync(file("pnpm"), 0o755);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/**
 * 画面の入力（given のほかは初めの値）で、ジョブの段を順に動かす。uses の段は飛ばし、失敗した段で止まる。
 * log は公開のログに出る文字: 段ごとに run の文字・env の値・出力（::add-mask:: で登録した値は、登録のあとの行で *** になる）
 */
function runJob(given: Inputs, pnpmCode = 0) {
  const inputs = { ...INITIAL, ...given };
  writeFileSync(file("event.json"), JSON.stringify({ inputs }));
  for (const name of ["calls", "summary"]) writeFileSync(file(name), "");
  const masks: string[] = [];
  const log: string[] = [];
  const print = (text: string) =>
    log.push(masks.reduce((masked, value) => masked.replaceAll(value, "***"), text));
  let code = 0;
  for (const step of STEPS) {
    if (step.run === null || !isMet(step.condition, inputs)) continue;
    const run = evaluate(step.run, inputs);
    const env = [...JOB_ENV, ...step.env].map(([name, value]) => [name, evaluate(value, inputs)]);
    print(run);
    for (const [name, value] of env) print(`${name}: ${value}`);
    const result = spawnSync("bash", ["-e", "-c", run], {
      encoding: "utf8",
      env: {
        ...process.env,
        ...Object.fromEntries(env),
        PATH: `${dir}:${process.env.PATH}`,
        GITHUB_EVENT_PATH: file("event.json"),
        GITHUB_STEP_SUMMARY: file("summary"),
        RUNNER_TEMP: dir,
        CALLS: file("calls"),
        PNPM_CODE: String(pnpmCode),
      },
    });
    // 標準エラーを先に見る（ランナーは、同じころに出た 2 つを、標準エラーから先に処理する。伏せ字の登録に間に合わない値を見落とさない）
    for (const line of (result.stderr + result.stdout).split("\n")) {
      const mask = /^::add-mask::(.*)$/.exec(line);
      if (mask) masks.push(mask[1]!);
      else print(line);
    }
    code = result.status ?? -1;
    if (code !== 0) break;
  }
  /** 呼ばれた pnpm の引数（依存を入れる 1 回目を除く） */
  const [install, ...calls] = readFileSync(file("calls"), "utf8")
    .split("\n\n")
    .slice(0, -1)
    .map((call) => call.split("\n"));
  if (install) expect(install).toEqual(["install", "--frozen-lockfile"]);
  const summary = readFileSync(file("summary"), "utf8");
  return { code, calls, log: log.join("\n"), summary, masks };
}

/** set-admin-role を動かす入力。シェルの記号の入ったメールアドレスで、引数がそのまま渡ることも見る */
const EMAIL = "o'hara+$(id)@example.com";
const READY: Inputs = { task: "set-admin-role", admin_action: "suspend", dry_run: "false" };

describe("firebase-ops の set-admin-role（02 §9.9、10 K-55）", () => {
  it("none のほかのどの操作も、pnpm admin:set-role の操作 1 つと対象（--email か --uid）になる", () => {
    const flags: Readonly<Record<string, readonly string[]>> = {
      suspend: ["--suspend"],
      unsuspend: ["--unsuspend"],
      "role-owner": ["--role", "owner"],
      "role-admin": ["--role", "admin"],
      sync: ["--sync"],
      delete: ["--delete"],
    };
    expect(optionsOf("admin_action")).toEqual(["none", ...Object.keys(flags)]);
    for (const [admin_action, flag] of Object.entries(flags)) {
      const command = ["-s", "admin:set-role", ...flag];
      expect(runJob({ ...READY, admin_action, email: EMAIL }), admin_action).toMatchObject({
        code: 0,
        calls: [[...command, "--email", EMAIL]],
      });
      expect(runJob({ ...READY, admin_action, admin_uid: "Uid1" }), admin_action).toMatchObject({
        code: 0,
        calls: [[...command, "--uid", "Uid1"]],
      });
    }
  });

  it("入れ間違いは、pnpm を 1 回も動かさずに終了コード 2 で止め、画面の言葉で理由を出す（入れた値は出さない）", () => {
    const task = (name: string) =>
      `「操作」か uid が入っていますが、「実行する処理」が ${name} です。管理者の操作は set-admin-role を選んでください`;
    const onlyEmail = (name: string) =>
      `メールアドレスが入っていますが、「実行する処理」が ${name} です。管理者の操作は set-admin-role、オーナーの作成は create-owner を選んでください`;
    const space = "メールアドレスに空白が入っています";
    const uid =
      "uid の欄に英数字でない文字（空白を含む）が入っています。メールアドレスは、メールアドレスの欄に入れてください";
    const cases: readonly (readonly [Inputs, string])[] = [
      // 処理の選び忘れ（初めの verify のまま）と取り違え
      [{ admin_action: "suspend", email: EMAIL }, task("verify")],
      [{ admin_uid: "Uid1" }, task("verify")],
      [{ email: EMAIL }, onlyEmail("verify")],
      [{ task: "backfill-m7", email: EMAIL, dry_run: "false" }, onlyEmail("backfill-m7")],
      [{ task: "create-owner", admin_action: "delete", email: EMAIL }, task("create-owner")],
      [{ task: "backfill-m7", admin_uid: "Uid1" }, task("backfill-m7")],
      // 操作と対象
      [{ ...READY, admin_action: "none", email: EMAIL }, "「操作」を選んでください"],
      [READY, "対象の管理者のメールアドレスか uid を入れてください"],
      [
        { ...READY, email: EMAIL, admin_uid: "Uid1" },
        "メールアドレスと uid は、どちらか 1 つだけ入れてください",
      ],
      [{ ...READY, email: ` ${EMAIL}` }, space],
      [{ ...READY, email: `${EMAIL} ` }, space],
      [{ ...READY, admin_uid: EMAIL }, uid],
      [{ ...READY, admin_uid: "テスト 太郎" }, uid],
      [{ ...READY, admin_uid: "Uid1 " }, uid],
      // 「試し」のチェックを外し忘れ（初めは入っている）
      [
        { ...READY, email: EMAIL, dry_run: INITIAL.dry_run! },
        "「試し」のチェックが入っています。動かすときは、チェックを外してもう一度実行してください",
      ],
    ];
    for (const [given, message] of cases) {
      const { code, calls, log, summary } = runJob(given);
      const label = JSON.stringify(given);
      expect({ code, calls, summary }, label).toEqual({ code: 2, calls: [], summary: "" });
      expect(readFileSync(file("calls"), "utf8"), label).toBe("");
      expect(log.split("\n"), label).toContain(
        `::error title=入力の確認::${message}（何も変えずに終わりました）`,
      );
      for (const value of [given.email, given.admin_uid]) {
        if (value) expect(log, label).not.toContain(value.trim());
      }
    }
  });

  it("スクリプトの出力（標準出力と標準エラー）をログと Summary に出し、終了コードをそのまま段の結果にする", () => {
    for (const code of [0, 1, 2]) {
      const result = runJob({ ...READY, email: EMAIL }, code);
      expect(result.code).toBe(code);
      expect(result.log).toContain("結果の行\n知らせの行\n");
      expect(result.summary).toBe("```\n結果の行\n知らせの行\n```\n");
    }
  });
});

describe("firebase-ops のどの処理でも（10 K-12・K-17）", () => {
  it("選択肢のどの処理にも、その処理だけで動く段が 1 つずつある。ほかの 3 つは、admin:set-role の欄に触れなければ今までどおり動く", () => {
    expect(STEPS.flatMap((s) => s.condition ?? [])).toEqual(
      optionsOf("task").map((task) => `inputs.task == '${task}'`),
    );
    expect(runJob({ task: "verify" })).toMatchObject({
      code: 0,
      calls: [
        [
          ...["-s", "firebase:verify"],
          ...["--confirm-project", "dummy-NEXT_PUBLIC_FIREBASE_PROJECT_ID"],
          ...["--referer", "dummy-NEXT_PUBLIC_APP_BASE_URL/"],
        ],
      ],
    });
    const owner = { task: "create-owner", email: EMAIL, display_name: "責任者" };
    const ownerArgs = ["-s", "owner:create", "--email", EMAIL, "--display-name", "責任者"];
    expect(
      runJob({ ...owner, org_name: "組織", org_code: "S-001", customer_number: "C-001" }),
    ).toMatchObject({
      code: 0,
      calls: [
        [
          ...[...ownerArgs, "--hide-invite-link", "--org-name", "組織"],
          ...["--org-code", "S-001", "--customer-number", "C-001"],
        ],
      ],
    });
    expect(runJob({ ...owner, organization_id: "Org1" })).toMatchObject({
      code: 0,
      calls: [[...ownerArgs, "--hide-invite-link", "--organization-id", "Org1"]],
    });
    // 「試し」は、外したときだけ書き込む
    const backfill = (dry_run: string) => runJob({ task: "backfill-m7", dry_run }).calls;
    expect(backfill(INITIAL.dry_run!)).toEqual([["-s", "m7:backfill", "--dry-run"]]);
    expect(backfill("false")).toEqual([["-s", "m7:backfill"]]);
  });

  it("自由に入れる欄の値（メールアドレス・氏名・組織名ほか）は、どの処理でも、公開のログと Summary に出ない", () => {
    const values = INPUTS.filter((i) => i.options.length === 0 && i.type !== "boolean").map(
      ({ name }, i) => [name, name === "email" ? "someone@example.com" : `テスト太郎${i}`] as const,
    );
    expect(values.map(([name]) => name)).toEqual(
      expect.arrayContaining(["email", "admin_uid", "org_name", "display_name"]),
    );
    for (const task of optionsOf("task")) {
      const base = { ...READY, task, admin_action: task === READY.task ? "suspend" : "none" };
      // 対象の 2 つの欄は、入っていると「入力の確認」で止まることがあるので、両方とも空・片方だけの 3 通りに分ける
      for (const skipped of [["email", "admin_uid"], ["admin_uid"], ["email"]]) {
        const given = values.filter(([name]) => !skipped.includes(name));
        const { log, summary } = runJob({ ...base, ...Object.fromEntries(given) });
        for (const [name, value] of given) {
          expect(log + summary, `${task} ${name}`).not.toContain(value);
        }
      }
    }
    // メールアドレスは、思わぬ所（エラーの文など）に出たときのために、伏せ字にも登録する
    expect(runJob({ ...READY, email: EMAIL }).masks).toEqual([EMAIL]);
    // 式（${{ … }}）で使うのは、選択肢と「試し」の入力・変数・Secret だけ。env・with・段の名前・実行の一覧の名前（run-name）の
    // どこに書いても、自由に入れる欄の値が見える所に出るため
    const used = [...WORKFLOW.matchAll(/\$\{\{(.*?)\}\}/gs)].flatMap(
      ([, expression]) =>
        expression!.match(/\b(?:inputs|github|env|steps|vars|secrets)\b[\w.[\]'"]*/gi) ?? [],
    );
    expect(new Set(used.filter((name) => !/^(?:vars|secrets)\.\w+$/.test(name)))).toEqual(
      new Set(["inputs.task", "inputs.admin_action", "inputs.dry_run"]),
    );
    expect(WORKFLOW).toMatch(/^run-name: .*inputs\.task.*inputs\.admin_action/m);
  });

  it("承認のある Environment で 1 つずつ動き、待っている実行を取り消さない。初めの値のままでは、管理者の操作もデータの書き込みもしない", () => {
    expect(WORKFLOW.match(/^ {4}steps:$/gm)).toHaveLength(1);
    expect(JOB).toMatch(/^ {4}environment: production\b/m);
    expect(JOB).toMatch(
      /^concurrency:\n {2}group: firebase-ops\n {2}cancel-in-progress: false\n {2}queue: max\b/m,
    );
    expect(WORKFLOW).not.toMatch(/continue-on-error|shell:|defaults:/);
    expect(INITIAL).toMatchObject({ admin_action: "none", dry_run: "true" });
  });
});
