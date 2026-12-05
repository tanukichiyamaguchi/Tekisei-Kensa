// M7-keinen-11（11-7 §5.1）: 11-7 の画面の文言 lib/presentation/longitudinal-texts.ts の KH_TEXTS。11-7 §2.18 の ts の塊を読み
// （文字列・テンプレート文字列・配列・(引数: string) => 値 の関数・入れ子のオブジェクトだけを読む小さな読み取りで、コードとしては
// 実行しない）、キーの並びと集合が同じで、値が同じであること（差し込みのある関数は、塊の `${引数}` を印に置き換えた文字列と、関数を
// 印で呼んだ値が同じ）、K-19 の対象語（院長・医院・クリニック・歯科）と費用の文言（費用）が無いこと、reqFacts が 1 行（K-36）、
// 太字を含む文言が [前, 太字, 後] の 3 つであること、参照元の文字（「―」U+2015・「…」U+2026・「→」「←」）のままであることを確かめる
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-7_再受験と経年比較.md", import.meta.url),
  ),
  "utf8",
);

/** start の位置から end の手前まで（仕様書の節を切り出す） */
function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`見つからない: ${start}`);
  return text.slice(from, to);
}

const SECTION_2_18 = between(SPEC, "### 2.18 ", "## 3. ");
/** §2.18 の ts の塊（export const KH_TEXTS = … as const;） */
const BLOCK = (() => {
  const m = /```ts\n(export const KH_TEXTS = [\s\S]+? as const;)\n```/.exec(SECTION_2_18);
  if (m === null) throw new Error("§2.18 の ts の塊が無い");
  return m[1]!;
})();

/** 塊の値（関数は引数の名前と、`${引数}` を印に置き換えた戻り値） */
type SpecValue =
  | string
  | readonly SpecValue[]
  | { readonly kind: "fn"; readonly param: string; readonly body: SpecValue }
  | { readonly kind: "object"; readonly entries: readonly (readonly [string, SpecValue])[] };

/** 関数の引数に渡す印 */
const mark = (param: string) => `〔${param}〕`;

/** §2.18 の塊の読み取り（文言の定数の書き方だけを読む。ほかの書き方があれば例外にする） */
function parseBlock(source: string): SpecValue {
  const body = source.slice(source.indexOf("= ") + 2, source.lastIndexOf(" as const;"));
  let pos = 0;
  const fail = (what: string): never => {
    throw new Error(`${what}: ${body.slice(pos, pos + 40)}`);
  };
  const skip = () => {
    for (;;) {
      const rest = body.slice(pos);
      const space = /^\s+/.exec(rest);
      if (space !== null) {
        pos += space[0].length;
        continue;
      }
      if (rest.startsWith("//")) {
        const end = body.indexOf("\n", pos);
        pos = end < 0 ? body.length : end;
        continue;
      }
      return;
    }
  };
  const value = (params: readonly string[]): SpecValue => {
    skip();
    const ch = body[pos];
    if (ch === "{") {
      pos += 1;
      const entries: Array<readonly [string, SpecValue]> = [];
      for (;;) {
        skip();
        if (body[pos] === "}") {
          pos += 1;
          return { kind: "object", entries };
        }
        const key = /^(\w+):/.exec(body.slice(pos));
        if (key === null) return fail("キーが無い");
        pos += key[0].length;
        entries.push([key[1]!, value(params)]);
        skip();
        if (body[pos] === ",") pos += 1;
      }
    }
    if (ch === "[") {
      pos += 1;
      const items: SpecValue[] = [];
      for (;;) {
        skip();
        if (body[pos] === "]") {
          pos += 1;
          return items;
        }
        items.push(value(params));
        skip();
        if (body[pos] === ",") pos += 1;
      }
    }
    if (ch === '"') {
      const end = body.indexOf('"', pos + 1);
      const text = body.slice(pos + 1, end);
      if (text.includes("\\")) fail("文字列にエスケープがある");
      pos = end + 1;
      return text;
    }
    if (ch === "`") {
      const end = body.indexOf("`", pos + 1);
      const raw = body.slice(pos + 1, end);
      pos = end + 1;
      return raw.replace(/\$\{(\w+)\}/g, (_, name: string) => {
        if (!params.includes(name)) fail(`引数に無い差し込み: ${name}`);
        return mark(name);
      });
    }
    if (ch === "(") {
      const head = /^\((\w+): string\) =>/.exec(body.slice(pos));
      if (head === null) return fail("関数の形が違う");
      pos += head[0].length;
      return { kind: "fn", param: head[1]!, body: value([head[1]!]) };
    }
    return fail("知らない値");
  };
  const result = value([]);
  skip();
  if (pos !== body.length) fail("塊の終わりの後に文字がある");
  return result;
}

const SPEC_TEXTS = parseBlock(BLOCK);

/** 塊の値と定数の値が同じか（違う所を道筋で返す） */
function differences(spec: SpecValue, actual: unknown, path: string): string[] {
  if (typeof spec === "string") {
    return actual === spec ? [] : [`${path}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(spec)}`];
  }
  if (Array.isArray(spec)) {
    if (!Array.isArray(actual) || actual.length !== spec.length) {
      return [`${path}: 配列の長さが違う`];
    }
    return spec.flatMap((item: SpecValue, i) => differences(item, actual[i], `${path}[${i}]`));
  }
  const node = spec as Exclude<SpecValue, string | readonly SpecValue[]>;
  if (node.kind === "fn") {
    if (typeof actual !== "function") return [`${path}: 関数でない`];
    return differences(
      node.body,
      (actual as (v: string) => unknown)(mark(node.param)),
      `${path}()`,
    );
  }
  if (typeof actual !== "object" || actual === null || Array.isArray(actual)) {
    return [`${path}: オブジェクトでない`];
  }
  const keys = node.entries.map(([key]) => key);
  const actualKeys = Object.keys(actual);
  if (JSON.stringify(actualKeys) !== JSON.stringify(keys)) {
    return [`${path}: キーが違う（${actualKeys.join(",")} ≠ ${keys.join(",")}）`];
  }
  return node.entries.flatMap(([key, v]) =>
    differences(v, (actual as Record<string, unknown>)[key], path === "" ? key : `${path}.${key}`),
  );
}

/** 定数の文言をすべて（関数は見本の値で呼ぶ） */
function allTexts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return allTexts((value as (v: string) => unknown)("見本"));
  if (Array.isArray(value)) return value.flatMap(allTexts);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(allTexts);
  return [];
}

describe("M7-keinen-11 KH_TEXTS（11-7 §2.18）", () => {
  it("§2.18 の塊を読み落とし無く読める（「キー:」を数えた数と、読み取ったキーの数が同じ）", () => {
    expect((SPEC_TEXTS as { kind: string }).kind).toBe("object");
    const countKeys = (value: SpecValue): number => {
      if (typeof value === "string") return 0;
      if (Array.isArray(value))
        return value.reduce((n: number, v: SpecValue) => n + countKeys(v), 0);
      const node = value as Exclude<SpecValue, string | readonly SpecValue[]>;
      if (node.kind === "fn") return countKeys(node.body);
      return node.entries.reduce((n, [, v]) => n + 1 + countKeys(v), 0);
    };
    // 引数の「(ymd: string)」は「(」の後なので数えない。文言の中の「：」は全角
    const keysInBlock = [...BLOCK.matchAll(/(?:^|[\s,{])(\w+): /gm)].length;
    expect(countKeys(SPEC_TEXTS)).toBe(keysInBlock);
    expect(keysInBlock).toBeGreaterThan(70);
    expect(Object.keys(KH_TEXTS.live)).toEqual(["pick", "req", "ready", "linked"]);
  });

  it("キー（並びと入れ子を含む）と値が §2.18 の塊と同じ（差し込みは印で呼んで比べる）", () => {
    expect(differences(SPEC_TEXTS, KH_TEXTS, "")).toEqual([]);
  });

  it("差し込みのある文言は、引数の値をそのまま入れる（見本の値で呼んだ例）", () => {
    expect(KH_TEXTS.openNth("2回目の")).toBe("2回目の結果を開く");
    expect(KH_TEXTS.openNth("新しい")).toBe("新しい結果を開く");
    expect(KH_TEXTS.lockTitle1("見本さん")).toBe("前回の受験から、見本さんは");
    expect(KH_TEXTS.lockYoung("2027年10月")).toBe(
      "再受験の目安は2027年10月です。役割が変わった時などは、今すぐ依頼できます。",
    );
    expect(KH_TEXTS.lockOld("2025年11月")).toBe(
      "再受験すると、この結果（2025年11月受験）とAIが比較します。",
    );
    expect(KH_TEXTS.examOn("2026年10月4日 00:30")).toBe("2026年10月4日 00:30 受験");
    expect(KH_TEXTS.warnName("見本 太郎")).toEqual([
      "前回と今回で氏名が一致していません（前回：見本 太郎）。",
      "同じ人の受験か",
      "ご確認ください。",
    ]);
  });

  it("どの文言（差し込みのある関数は見本の値で呼んだもの）にも「院長」「医院」「クリニック」「歯科」「費用」が無い", () => {
    const texts = allTexts(KH_TEXTS);
    expect(texts.length).toBeGreaterThan(90);
    for (const word of ["院長", "医院", "クリニック", "歯科", "費用"]) {
      expect(
        texts.filter((text) => text.includes(word)),
        word,
      ).toEqual([]);
    }
  });

  it("専用リンク画面の箇条は 1 行（K-36: 参照元の 2 行目「再受験には、受験1回分の費用がかかります」を出さない）", () => {
    expect(KH_TEXTS.reqFacts).toEqual([
      "受験が終わると、新しい受験結果のページで経年比較レポートを作成できます",
    ]);
    expect(SPEC).toContain("「再受験には、受験1回分の費用がかかります」／アプリ: 出さない（K-36。");
  });

  it("太字を含む文言は [前, 太字, 後] の 3 つ（§2.18 の注記）", () => {
    const emphasis = [
      KH_TEXTS.nameMismatch,
      KH_TEXTS.warnOrder,
      KH_TEXTS.warnFinal,
      KH_TEXTS.warnName("見本"),
      KH_TEXTS.warnTrust("前回 35.5%"),
      KH_TEXTS.warnBlank("今回：リスク"),
    ];
    for (const parts of emphasis) {
      expect(parts, parts.join("")).toHaveLength(3);
      expect(parts[1], parts.join("")).not.toBe("");
    }
    expect(SECTION_2_18).toContain(
      "- 配列で書いた文言（警告など）は、[前, 太字の部分, 後] の 3 つ。",
    );
  });

  it("参照元の文字のまま: 見本の「―」は U+2015、「…」は U+2026、「→」は U+2192、「←」は U+2190。作成のボタンに「✦」の文字を入れない", () => {
    expect(KH_TEXTS.lockPreviewDash.codePointAt(0)).toBe(0x2015);
    expect(KH_TEXTS.lockPreviewDash).toHaveLength(1);
    expect(KH_TEXTS.loading.endsWith(String.fromCodePoint(0x2026))).toBe(true);
    expect(KH_TEXTS.deciding.endsWith(String.fromCodePoint(0x2026))).toBe(true);
    expect(KH_TEXTS.lockPreviewSpan).toBe(`前回 ${String.fromCodePoint(0x2192)} 今回`);
    expect(KH_TEXTS.back).toBe(`${String.fromCodePoint(0x2190)} 戻る`);
    expect(KH_TEXTS.generate).toBe("経年比較レポートを作成する");
    expect(
      allTexts(KH_TEXTS).filter((text) => text.includes(String.fromCodePoint(0x2726))),
    ).toEqual([]);
    // 「...」（ピリオド 3 つ）・「--」は使わない
    expect(
      allTexts(KH_TEXTS).filter((text) => text.includes("...") || text.includes("--")),
    ).toEqual([]);
  });
});
