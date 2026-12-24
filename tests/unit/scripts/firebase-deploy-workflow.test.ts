// .github/workflows/firebase-deploy.yml（01 §6.4、08 §8.2。ID なし）: 画面の「消す本数」の欄（delete_count）で、ジョブの段を上から順に動かし、
// 定義に無いインデックスを消す配り方（--force）をするのが、main で、欄の数が CLI の知らせる本数と同じで、単一フィールドの除外が消える形で
// ないときだけのことと、ほかのときは消さずに終わることを確かめる。段の動かし方は workflow-job.ts（pnpm は偽物で、Firebase には接続しない）。
// 偽物が出す CLI の知らせの文は、入っている firebase-tools の文と照らす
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
  /** 「Use workflow from」で選んだもの */
  readonly ref: string;
  /** CLI の終了コード（配る前の一覧・配る・消す配り方・配った後の一覧） */
  readonly codes: Partial<Record<"before" | "plain" | "force" | "after", number>>;
}
/** 欄に deleteCount を入れてジョブを動かす。CLI は、鍵のファイルが無ければ失敗する */
function deploy(
  deleteCount: string,
  { extra = 0, overrides = 0, ref = MAIN, codes = {} }: Partial<Setting> = {},
) {
  const { before = 0, plain = 0, force = 0, after = 0 } = codes;
  return runJob(
    WORKFLOW,
    { delete_count: deleteCount },
    {
      env: {
        GITHUB_REF: ref,
        NOTICES:
          (extra ? notice(extra, "indexes") : "") +
          (overrides ? notice(overrides, "field overrides") : ""),
      },
      pnpm: `if [ ! -s "$GOOGLE_APPLICATION_CREDENTIALS" ]; then echo "鍵が無い"; exit 9; fi
case "$*" in
  *" firestore:indexes "*) if [ "$(grep -c firestore:indexes "$CALLS")" = 1 ]; then exit ${before}; else exit ${after}; fi ;;
  *" --force"*) exit ${force} ;;
  *) printf '%s' "$NOTICES"; exit ${plain} ;;
esac
`,
    },
  );
}

describe("firebase-deploy の「消す本数」（01 §6.4、08 §8.2）", () => {
  it("空（初めの値）なら、定義に無いものがあっても、--force を付けずに 1 回だけ配り、成功で終わる。main のほかのブランチからも配れる", () => {
    expect(WORKFLOW.initial).toEqual({ delete_count: "" });
    for (const setting of [{}, { extra: 6 }, { extra: 6, overrides: 1 }, { ref: BRANCH }]) {
      expect(deploy("", setting), JSON.stringify(setting)).toMatchObject({
        code: 0,
        calls: [LIST, DEPLOY, LIST],
      });
    }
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
    const differs = (found: number) =>
      `定義に無いインデックスは ${found} 本で、入れた数と違います（何も消していません）`;
    const cases: readonly (readonly [string, Partial<Setting>, string])[] = [
      ["5", { extra: 6 }, differs(6)],
      ["6", { extra: 7 }, differs(7)],
      ["6", { extra: 16 }, differs(16)],
      ["6", {}, differs(0)],
      ["6", { overrides: 6 }, differs(0)],
      ["6", { extra: 6, overrides: 1 }, "単一フィールドの除外も消える形です（何も消していません）"],
    ];
    for (const [count, setting, message] of cases) {
      const { code, calls, log } = deploy(count, setting);
      const label = JSON.stringify([count, setting]);
      expect({ code, calls }, label).toEqual({ code: 2, calls: [LIST, DEPLOY] });
      expect(log.split("\n"), label).toContain(`::error title=消す数の確認::${message}`);
    }
  });

  it("1 以上の半角の数字だけでない値と、main のほかから消そうとしたときは、pnpm を 1 回も動かさずに終了コード 2 で止める（入れた値は出さない）", () => {
    const digits = "消す本数には、1 以上の数を半角の数字だけで入れてください";
    const main = "消すときは「Use workflow from」で main を選んでください";
    const cases: readonly (readonly [string, string, string])[] = [
      ...["0", "06", "６", "6本", " 6", "-6", "6.0", "テスト太郎"].map(
        (value) => [value, MAIN, digits] as const,
      ),
      ["6", BRANCH, main],
      ["6", "refs/tags/main", main],
    ];
    for (const [value, ref, message] of cases) {
      const { code, installed, calls, log } = deploy(value, { extra: 6, ref });
      const label = JSON.stringify([value, ref]);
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

  it("承認のある Environment で動く。欄の値を式で使うのは実行の名前（run-name）だけで、値があるときに決まった文を足し、値は出さない", () => {
    const { text, job } = WORKFLOW;
    expect(job).toMatch(/^ {4}environment: production\b/m);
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
