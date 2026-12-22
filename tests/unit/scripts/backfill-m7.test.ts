// scripts/backfill-m7 のうち、Emulator では確かめにくいもの（11-8 §3.5。ID なし）: 1 つのバッチの書き込みの数、試しの途中で失敗したときの
// 出力と、途中の失敗を、公開の記録に出してよい決めた文にする backfillFailure（10 K-17）。Firestore には接続せず、メモリ上の文書に
// 差し替える（Emulator での移行と CLI の出力は tests/integration/scripts/backfill-m7.test.ts）
import { inspect } from "node:util";

import { Timestamp } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { backfillFailure, backfillM7 } from "@/scripts/backfill-m7";

const world = vi.hoisted(() => ({
  /** コレクションの文書（ID の順） */
  docs: new Map<string, readonly unknown[]>(),
  /** commit したバッチごとの書き込み先（{コレクション}/{ID}） */
  commits: [] as string[][],
  /** 読み取りを失敗させる */
  failReads: false,
}));

vi.mock("@/lib/firebase/admin", () => {
  let newId = 0;
  const query = (name: string, limit: number, after: unknown): object => ({
    orderBy: () => query(name, limit, after),
    limit: (count: number) => query(name, count, after),
    startAfter: (doc: unknown) => query(name, limit, doc),
    get: async () => {
      if (world.failReads) throw new Error("読めない");
      const all = world.docs.get(name) ?? [];
      const from = after === null ? 0 : all.indexOf(after) + 1;
      const docs = all.slice(from, from + limit);
      return { docs, size: docs.length };
    },
  });
  const firestore = {
    collection: (name: string) => ({
      ...query(name, Infinity, null),
      doc: (id = `new${(newId += 1)}`) => ({ id, path: `${name}/${id}` }),
    }),
    batch: () => {
      const writes: string[] = [];
      const add = (ref: { readonly path: string }) => writes.push(ref.path);
      return { update: add, create: add, commit: async () => world.commits.push(writes) };
    },
  };
  return { adminFirestore: () => firestore };
});

/** 同じ中身の文書を count 件置く */
function put(name: string, count: number, data: Record<string, unknown>): void {
  const docs = Array.from({ length: count }, (_, i) => {
    const id = `doc${String(i).padStart(4, "0")}`;
    return { id, ref: { path: `${name}/${id}` }, updateTime: Timestamp.now(), data: () => data };
  });
  world.docs.set(name, docs);
}

beforeEach(() => {
  world.docs.clear();
  world.commits.length = 0;
  world.failReads = false;
});

describe("1 つのバッチの書き込みの数（11-8 §3.5）", () => {
  it("どの手順も 400 書き込みまで。organizations は、1 件に組織の文書と監査ログの 2 書き込みなので、200 件ずつにする", async () => {
    // M7 より前の形の文書（M7 の項目が無い）
    put("results", 401, { respondentKind: "applicant" });
    put("adminUsers", 401, {});
    put("organizations", 401, { deletedAt: null });
    await backfillM7({ dryRun: false }, { print: () => undefined });
    const batchesOf = (name: string) =>
      world.commits.filter((writes) => writes[0]!.startsWith(`${name}/`));
    expect(batchesOf("results").map((w) => w.length)).toEqual([400, 1]);
    expect(batchesOf("adminUsers").map((w) => w.length)).toEqual([400, 1]);
    expect(batchesOf("organizations").map((w) => w.length)).toEqual([400, 400, 2]);
    // 監査ログは、その組織の文書と同じバッチに、同じ数だけある
    for (const writes of batchesOf("organizations")) {
      const logs = writes.filter((path) => path.startsWith("auditLogs/"));
      expect(logs).toHaveLength(writes.length / 2);
    }
  });
});

describe("途中の失敗の出力（10 K-17）", () => {
  it("試しの途中で失敗しても、書き込まない試しだったことは、先に出ている", async () => {
    world.failReads = true;
    const lines: string[] = [];
    await expect(
      backfillM7({ dryRun: true }, { print: (line) => lines.push(line) }),
    ).rejects.toThrow("読めない");
    expect(lines).toEqual(["--dry-run: 書き込まずに件数だけを出します"]);
  });

  const CHANGED =
    "読んだあとに変わった組織がありました。もう一度動かしてください（残りだけを書きます）";
  const STOPPED = "途中で止まりました。もう一度動かすと、残りだけを書きます";
  const TRIAL = "途中で止まりました（試しなので、何も書いていません）。もう一度動かしてください";
  const PATH = "projects/demo-tekisei/databases/(default)/documents/organizations/SampleOrg01";

  it.each([
    {
      code: 9,
      original: `9 FAILED_PRECONDITION: ${PATH}`,
      text: CHANGED,
      name: "failed-precondition",
    },
    {
      code: 5,
      original: `5 NOT_FOUND: No document to update: ${PATH}`,
      text: STOPPED,
      name: "not-found",
    },
    { code: undefined, original: `読めない文書: ${PATH}`, text: STOPPED, name: undefined },
  ])(
    "誤りのコードが $code のとき、決めた文（試しでは、書いていないことの文）とコードの名前だけにする（文書のパスの入った元の文は、どこにも残さない）",
    ({ code, original, text, name }) => {
      const error = Object.assign(new Error(original), { code, details: original });
      expect(backfillFailure(error, { dryRun: true }).message).toBe(TRIAL);
      const failure = backfillFailure(error, { dryRun: false });
      expect(failure.message).toBe(text);
      expect((failure as { readonly code?: string }).code).toBe(name);
      // stack・cause・列挙されない項目まで見る
      expect(inspect(failure, { showHidden: true, depth: null })).not.toContain("SampleOrg01");
    },
  );
});
