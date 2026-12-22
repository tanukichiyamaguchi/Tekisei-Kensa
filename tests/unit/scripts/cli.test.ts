// scripts/lib/cli の runMain（ID なし）: 運用のスクリプトの終わり方。firebase-ops は終了コードで緑か赤になるので（02 §9.9）、返事が来ない
// まま待つものが無くなったときも、成功（終了コード 0）で終わらせない。実物と同じ tsx の子プロセスで確かめる（Firebase には接続しない）
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { expect, it, vi } from "vitest";

// Node を子プロセスで 4 回動かすので、混んだ機械でも時間切れにならないようにする
vi.setConfig({ testTimeout: 30_000 });

const CLI = fileURLToPath(new URL("../../../scripts/lib/cli.ts", import.meta.url));

/** main の式を runMain で動かし、終了コードと標準エラーを返す */
function run(main: string) {
  const code = `import { runMain, UsageError } from ${JSON.stringify(CLI)}; void runMain(${main});`;
  const args = ["--import", "tsx", "--input-type=module", "-e", code];
  const { status, stderr } = spawnSync(process.execPath, args, { encoding: "utf8" });
  return { status, stderr };
}

it("終わった処理は 0、使い方の誤りは文だけで 2、失敗と、返事が来ないまま待つものが無くなったときは「失敗しました」で 1", () => {
  expect(run("async () => undefined")).toEqual({ status: 0, stderr: "" });
  expect(run('async () => { throw new UsageError("使い方の誤り"); }')).toEqual({
    status: 2,
    stderr: "使い方の誤り\n",
  });
  expect(run('async () => { throw new Error("通信の失敗"); }')).toEqual({
    status: 1,
    stderr: "失敗しました: 通信の失敗\n",
  });
  expect(run("() => new Promise(() => undefined)")).toEqual({
    status: 1,
    stderr: "失敗しました: 返事が来ないまま終わりました\n",
  });
});
