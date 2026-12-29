// .github/workflows/firebase-deploy.yml（01 §6.4、08 §8.2。ID なし）: 画面の「消す本数」の欄（delete_count）で、ジョブの段を上から順に動かし、
// 定義に無いインデックスを消す配り方（--force）をするのが、main で新しく始めた実行で、欄の数が CLI の知らせる本数と同じで、単一フィールドの
// 除外が消える形でないときだけのことと、ほかのときは消さずに終わることを確かめる。段の動かし方は workflow-job.ts（pnpm は偽物で、Firebase には
// 接続しない）。偽物が出す CLI の知らせの文は、入っている firebase-tools の文と照らす
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { readWorkflow, runJob } from "./workflow-job";

// 段を子プロセスで何度も動かすので、混んだ機械でも時間切れにならないようにする
vi.setConfig({ testTimeout: 30_000 });

const WORKFLOW = readWorkflow("firebase-deploy.yml");
const MAIN = "refs/heads/main";
const BRANCH = "refs/heads/feature";

/** CLI の知らせの文。定義に無いインデックスか、単一フィールドの除外があるときに、消さずに 1 行ずつ出る */
const noticeText = (count: number | string, what: string) =>
  `there are ${count} ${what} defined in your project that are not present in your firestore indexes file. To delete them, run this command with the --force flag.`;
/** ログに出る形（GitHub Actions では、CLI が見出しに色の符号を付ける） */
const notice = (count: number, what: string) =>
  `\u001b[36m\u001b[1mi  firestore:\u001b[22m\u001b[39m ${noticeText(count, what)}\n`;

/** 呼ばれる CLI の引数: 一覧・配る・消す配り方 */
const LIST = ["-s", "firebase", "firestore:indexes", "--project", "production", "--pretty"];
const DEPLOY = [
  ...["firebase", "deploy", "--only", "firestore"],
  ...["--project", "production", "--non-interactive"],
];
const DELETE = [...DEPLOY, "--force"];

interface Setting {
  /** 本番にある、定義に無いインデックスの本数と、単一フィールドの除外の件数 */
  readonly extra: number;
  readonly overrides: number;
  /** CLI が配り直したときに、もう一度出る本数の知らせ（配る途中で 404 が返ると、CLI は 1 回だけ配り直す） */
  readonly again: readonly number[];
  /** CLI が配るときに、標準エラーに出す文字 */
  readonly errors: string;
  /** 「Use workflow from」で選んだもの */
  readonly ref: string;
  /** 何回目の実行か（やり直し（Re-run）は 2 から） */
  readonly attempt: string;
  /** CLI の終了コード（配る前の一覧・配る・消す配り方・配った後の一覧） */
  readonly codes: Partial<Record<"before" | "plain" | "force" | "after", number>>;
}
/** 欄に deleteCount を入れてジョブを動かす。CLI は、鍵のファイルが無ければ失敗する */
function deploy(
  deleteCount: string,
  {
    extra = 0,
    overrides = 0,
    again = [],
    errors = "",
    ref = MAIN,
    attempt = "1",
    codes = {},
  }: Partial<Setting> = {},
) {
  const { before = 0, plain = 0, force = 0, after = 0 } = codes;
  return runJob(
    WORKFLOW,
    { delete_count: deleteCount },
    {
      env: {
        GITHUB_REF: ref,
        GITHUB_RUN_ATTEMPT: attempt,
        NOTICES:
          (extra ? notice(extra, "indexes") : "") +
          (overrides ? notice(overrides, "field overrides") : "") +
          again.map((count) => notice(count, "indexes")).join(""),
        ERRORS: errors,
      },
      pnpm: `if [ ! -s "$GOOGLE_APPLICATION_CREDENTIALS" ]; then echo "鍵が無い"; exit 9; fi
case "$*" in
  *" firestore:indexes "*) if [ "$(grep -c firestore:indexes "$CALLS")" = 1 ]; then exit ${before}; else exit ${after}; fi ;;
  *" --force"*) exit ${force} ;;
  *) printf '%s' "$NOTICES"; printf '%s' "$ERRORS" >&2; exit ${plain} ;;
esac
`,
    },
  );
}

describe("firebase-deploy の「消す本数」（01 §6.4、08 §8.2）", () => {
  it("空（初めの値）なら、定義に無いものがあっても、--force を付けずに 1 回だけ配り、成功で終わる。main のほかのブランチからも配れ、やり直し（Re-run）もできる。CLI の知らせる本数は、ログに出る", () => {
    expect(WORKFLOW.initial).toEqual({ delete_count: "" });
    for (const setting of [
      ...[{}, { extra: 6 }, { extra: 6, overrides: 1 }, { ref: BRANCH }],
      ...[
        { extra: 6, attempt: "2" },
        { extra: 6, ref: BRANCH, attempt: "3" },
      ],
    ]) {
      expect(deploy("", setting), JSON.stringify(setting)).toMatchObject({
        code: 0,
        calls: [LIST, DEPLOY, LIST],
      });
    }
    // 消す前に、人がログで本数を見る（08 §8.2）
    expect(deploy("", { extra: 6 }).log).toContain(noticeText(6, "indexes"));
  });

  it("CLI の知らせる本数と同じ数なら、まず消さずに配り、そのあとに --force を付けて 1 回だけ配る", () => {
    for (const count of [6, 1, 10]) {
      expect(deploy(String(count), { extra: count }), String(count)).toMatchObject({
        code: 0,
        calls: [LIST, DEPLOY, DELETE, LIST],
      });
    }
  });

  it("本数が違うか、単一フィールドの除外も消える形なら、--force を付けずに終了コード 2 で止め、理由を出す", () => {
    const differs = (found: number | string) =>
      `定義に無いインデックスは ${found} 本で、入れた数と違います。数を入れ直す前に、「一覧（配る前）」のログで、何が消えるのかを確かめてください（何も消していません）`;
    const overrides = "単一フィールドの除外も消える形です（何も消していません）";
    const cases: readonly (readonly [string, Partial<Setting>, string])[] = [
      ["5", { extra: 6 }, differs(6)],
      ["6", { extra: 7 }, differs(7)],
      ["6", { extra: 16 }, differs(16)],
      ["6", {}, differs(0)],
      ["6", { overrides: 6 }, differs(0)],
      ["6", { extra: 6, overrides: 1 }, overrides],
      // CLI が配り直して、本数の行が 2 つ出たとき（同じ数でも）は、数をつないで 1 行で出す
      ["6", { extra: 6, again: [6] }, differs("6/6")],
      ["6", { extra: 6, again: [7] }, differs("6/7")],
      // 知らせが標準エラーに出ても、見落とさない
      ["6", { extra: 6, errors: notice(1, "field overrides") }, overrides],
    ];
    for (const [count, setting, message] of cases) {
      const { code, calls, log } = deploy(count, setting);
      const label = JSON.stringify([count, setting]);
      expect({ code, calls }, label).toEqual({ code: 2, calls: [LIST, DEPLOY] });
      expect(log.split("\n"), label).toContain(`::error title=消す数の確認::${message}`);
    }
  });

  it("1 以上の半角の数字だけでない値、main のほかから消そうとしたとき、消す実行のやり直し（Re-run）は、pnpm を 1 回も動かさずに終了コード 2 で止める（入れた値は出さない）", () => {
    const digits = "消す本数には、1 以上の数を半角の数字だけで入れてください";
    const main = "消すときは「Use workflow from」で main を選んでください";
    const rerun =
      "消す実行は、やり直し（Re-run）では動かせません。「Run workflow」から新しく実行してください";
    /** 欄の値・「Use workflow from」で選んだもの・何回目の実行か・止める文 */
    const cases: readonly (readonly [string, string, string, string])[] = [
      ...["0", "06", "６", "6本", " 6", "-6", "6.0", "テスト太郎"].map(
        (value) => [value, MAIN, "1", digits] as const,
      ),
      // ほかのブランチ（名前に main を含むものも）と、main という名前のタグ
      ...[BRANCH, "refs/heads/main2", "refs/heads/main/x", "refs/heads/feature/main"].map(
        (ref) => ["6", ref, "1", main] as const,
      ),
      ["6", "refs/tags/main", "1", main],
      // やり直しは、初めの実行と同じコミットの定義で動く（そのあとに足したインデックスを、数が合えば消してしまう）
      ...["2", "3", "10"].map((attempt) => ["6", MAIN, attempt, rerun] as const),
    ];
    for (const [value, ref, attempt, message] of cases) {
      const { code, installed, calls, log } = deploy(value, { extra: 6, ref, attempt });
      const label = JSON.stringify([value, ref, attempt]);
      expect({ code, installed, calls }, label).toEqual({ code: 2, installed: false, calls: [] });
      expect(log.split("\n"), label).toContain(
        `::error title=入力の確認::${message}（何も変えずに終わりました）`,
      );
      expect(log, label).not.toContain("太郎");
    }
  });

  it("配る前の一覧を読めないとき、空なら知らせて配り、数があれば配らずに止まる。配った後の一覧は、読めなくても知らせるだけ", () => {
    const warning = "::warning title=一覧::一覧を読めませんでした。配る作業は続けます";
    const error = "::error title=一覧::一覧を読めないので、消さずに終わりました";
    const after = "::warning title=一覧::配った後の一覧を読めませんでした";
    for (const [count, codes, code, calls, message] of [
      ["", { before: 1 }, 0, [LIST, DEPLOY, LIST], warning],
      ["6", { before: 2 }, 1, [LIST], error],
      ["", { after: 1 }, 0, [LIST, DEPLOY, LIST], after],
      ["6", { after: 1 }, 0, [LIST, DEPLOY, DELETE, LIST], after],
    ] as const) {
      const result = deploy(count, { extra: 6, codes });
      const label = JSON.stringify([count, codes]);
      expect(result, label).toMatchObject({ code, calls });
      expect(
        result.log.split("\n").filter((line) => /^::(?:error|warning) /.test(line)),
        label,
      ).toEqual([message]);
    }
  });

  it("配るのに失敗したら、--force を付けずに、その終了コードで終わる。消す配り方の失敗も、その終了コードで終わる。どちらも鍵のファイルは残らない", () => {
    for (const [count, codes, calls] of [
      ["", { plain: 1 }, [LIST, DEPLOY]],
      ["6", { plain: 2 }, [LIST, DEPLOY]],
      ["6", { force: 1 }, [LIST, DEPLOY, DELETE]],
    ] as const) {
      const { code, left, ...result } = deploy(count, { extra: 6, codes });
      const label = JSON.stringify([count, codes]);
      expect(code, label).toBe(Object.values(codes)[0]);
      expect(result.calls, label).toEqual(calls);
      expect(left, label).toEqual(["deploy.txt"]);
    }
  });

  it("知らせの文は、入っている firebase-tools の文と同じ（版を上げて文が変わると、段が数を読めなくなる）", () => {
    const source = readFileSync(
      fileURLToPath(
        new URL("../../../node_modules/firebase-tools/lib/firestore/api.js", import.meta.url),
      ),
      "utf8",
    );
    const texts = [...source.matchAll(/`(there are )\$\{\w+\.length\}( .*?)` \+\s*"(.*?)"/g)].map(
      ([, head, middle, tail]) => `${head}N${middle}${tail}`,
    );
    expect(texts).toEqual([noticeText("N", "indexes"), noticeText("N", "field overrides")]);
  });

  it("手で始めたときだけ、承認のある Environment で 1 つずつ動き、待っている実行を取り消さない。欄は、空のままで動かせる文字の欄。欄の値を式で使うのは実行の名前（run-name）だけで、値があるときに決まった文を足し、値は出さない", () => {
    const { text, job, inputs } = WORKFLOW;
    // 始め方は workflow_dispatch だけで、欄は 1 つ。リポジトリには読むだけの権限
    expect(job).toMatch(
      /^on:\n {2}workflow_dispatch:\n {4}inputs:\n(?: {6}.*\n)+\npermissions:\n {2}contents: read\n\n/m,
    );
    expect(inputs).toEqual([{ name: "delete_count", type: "string", options: [], initial: "" }]);
    expect(job).toMatch(/^ {6}delete_count:\n(?: {8}.+\n)* {8}required: false\n/m);
    expect(job).toMatch(/^ {4}environment: production\b/m);
    // 消す実行が本数を確かめてから --force で配るまでの間に、ほかの実行がインデックスを足すと、それも消える。どのブランチの実行とも
    // 1 つずつ動かす（組の名前にブランチを入れない）
    expect(job).toMatch(
      /^concurrency:\n {2}group: firebase-deploy\n {2}cancel-in-progress: false\n {2}queue: max\b/m,
    );
    // 段の名前（止めるときの文と公開の手順（08 §8.2）が、この名前でログの場所を示す）
    expect([...text.matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1])).toEqual([
      "入力の確認",
      "CI 用サービスアカウント鍵をファイルに書き出す（ジョブ終了時に破棄される一時領域）",
      "一覧（配る前）",
      "ルールとインデックスをデプロイ",
      "一覧（配った後）",
      "鍵ファイルを削除",
    ]);
    expect(text).not.toMatch(/continue-on-error|shell:|defaults:/);
    // 足す文に「: 」があるので、全体を二重引用符で囲む（囲まないと、YAML として読めない）
    expect(/^run-name: (.*)$/m.exec(text)?.[1]).toBe(
      `"firebase-deploy\${{ inputs.delete_count && ': 定義に無いものを消す' || '' }}"`,
    );
    expect(text.match(/\$\{\{.*?\}\}/gs)).toEqual([
      "${{ inputs.delete_count && ': 定義に無いものを消す' || '' }}",
      "${{ secrets.FIREBASE_CI_SERVICE_ACCOUNT_KEY }}",
    ]);
  });
});
