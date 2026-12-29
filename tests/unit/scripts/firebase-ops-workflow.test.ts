// .github/workflows/firebase-ops.yml（02 §9.9、10 K-12・K-17・K-55。ID なし）: 画面の入力で、ジョブの段を上から順に動かし、どの運用の
// スクリプトがどの引数で呼ばれるか、入れ間違いを本番につなぐ前に止めるか、公開のログに個人情報が出ないかを確かめる。段の動かし方は
// workflow-job.ts（pnpm は偽物で、Firebase には接続しない）
import { describe, expect, it, vi } from "vitest";

import { readWorkflow, runJob as runWorkflowJob, type Inputs } from "./workflow-job";

// 段を子プロセスで何度も動かすので、混んだ機械でも時間切れにならないようにする
vi.setConfig({ testTimeout: 30_000 });

const OPS = readWorkflow("firebase-ops.yml");
const { text: WORKFLOW, job: JOB, inputs: INPUTS, initial: INITIAL, steps: STEPS } = OPS;
const optionsOf = (name: string) => INPUTS.find((i) => i.name === name)!.options;

/** 画面の入力でジョブを動かす。運用のスクリプトは、標準出力と標準エラーに 1 行ずつ出して pnpmCode で終わる */
const runJob = (given: Inputs, pnpmCode = 0) =>
  runWorkflowJob(OPS, given, {
    pnpm: `echo "結果の行"\necho "知らせの行" >&2\nexit ${pnpmCode}\n`,
  });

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
      `メールアドレスが入っていますが、「実行する処理」が ${name} です。管理者の操作は set-admin-role、責任者の作成は create-owner を選んでください`;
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
      const { code, installed, calls, log, summary } = runJob(given);
      const label = JSON.stringify(given);
      expect({ code, installed, calls, summary }, label).toEqual({
        code: 2,
        installed: false,
        calls: [],
        summary: "",
      });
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
    // create-owner に「試し」は効かない（チェックが入っている初めのままで作る。画面の説明のとおり）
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

  it("画面に出る言葉は「責任者」で、「オーナー」を使わない（10 K-19）。create-owner の段の名前は「組織と初期の責任者の作成（pnpm owner:create）」で、「試し」の説明に、create-owner には効かないことを書く", () => {
    expect(WORKFLOW).not.toContain("オーナー");
    expect(WORKFLOW).toMatch(
      /^ {6}- name: 組織と初期の責任者の作成（pnpm owner:create）\n {8}if: inputs\.task == 'create-owner'$/m,
    );
    expect(WORKFLOW).toMatch(
      /^ {6}dry_run:\n {8}description: ".*create-owner には効かない（チェックが入っていても本当に作る）"$/m,
    );
  });
});
