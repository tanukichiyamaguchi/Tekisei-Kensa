// lib/presentation/admin-frame-texts.ts の ADMIN_FRAME_TEXTS と lib/presentation/brand.ts の BRAND（11-8 §2.15・§2.3.3。ID なし）:
// §2.15 の表の brand.ts・admin-texts.ts の nav・admin-frame-texts.ts の行を読み、キーと文言が一字一句同じこと（「／」は文言の区切り、
// 「（改行）」は改行 1 つ。文言の後ろの「（アプリ）」などのかっこ書きは仕様書の注記で、文言に含めない）。依頼主に確認いただいた
// 文言（11 総論 7.2 の 32〜34）が表の文のままであること（「」の中の文を読んで比べる）。利用停止の本文の改行がちょうど 1 つで、サービス名が
// 今の ADMIN_TEXTS.appTitle と同じ「適性検査」、折りたたみの 2 行を連ねるとサービス名、画像のロゴは無い（両方 null）こと
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ADMIN_FRAME_TEXTS } from "@/lib/presentation/admin-frame-texts";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { BRAND } from "@/lib/presentation/brand";

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), "utf8");
const SPEC = read("docs/基本設計/11_参照元の更新/11-8_管理画面の枠・アカウント・お知らせ.md");
const OVERVIEW = read("docs/基本設計/11_参照元の更新への追従.md");

/** §2.15 の表の行（置き場所・キー・文言）。置き場所の「同」は前の行の置き場所 */
const SPEC_TEXT_ROWS = (() => {
  const from = SPEC.indexOf("### 2.15 文言の一覧");
  const to = SPEC.indexOf("\n## 3. ", from);
  if (from < 0 || to < 0) throw new Error("§2.15 が見つからない");
  const rows: Array<{ file: string; keys: string[]; texts: string[] }> = [];
  let file = "";
  for (const m of SPEC.slice(from, to).matchAll(/^\| (.+?) \| (.+?) \| (.+) \|$/gm)) {
    if (m[1] !== "同") file = m[1]!.replace(/`/g, "");
    rows.push({
      file,
      keys: m[2]!.split("・").map((key) => key.replace(/`/g, "")),
      // 文言の後ろのかっこ書き（「（アプリ）」「（11-3 が足す）」など）は仕様書の注記
      texts: m[3]!
        .replace(/（改行）/g, "\n")
        .split("／")
        .map((text) => text.replace(/（[^（）]*）$/, "")),
    });
  }
  return rows;
})();

const rowsOf = (file: string) => SPEC_TEXT_ROWS.filter((row) => row.file === file);

/** 11 総論 7.2 の # の行の「文言（案）・内容」の列の、「」の中の文 */
function overviewQuotes(no: number): string[] {
  const line = OVERVIEW.split("\n").find((l) => l.startsWith(`| ${no} | 11-8 の `));
  if (line === undefined) throw new Error(`総論 7.2 の ${no} の行が無い`);
  const cell = line.slice(2, -2).split(" | ")[3] ?? "";
  return [...cell.matchAll(/「([^」]*)」/g)].map((m) => m[1]!);
}

/** オブジェクトと、その中のオブジェクト・配列がすべて凍結されているか */
function deeplyFrozen(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return true;
  return Object.isFrozen(value) && Object.values(value).every(deeplyFrozen);
}

describe("ADMIN_FRAME_TEXTS（11-8 §2.15 の admin-frame-texts.ts の行）", () => {
  it("§2.15 の表の 10 のキーと文言が、同じ並びで一字一句同じ（suspendedBody は 2 行、logout は今の ADMIN_TEXTS.logout）", () => {
    const rows = rowsOf("lib/presentation/admin-frame-texts.ts");
    expect(rows).toHaveLength(7);
    for (const row of rows) expect(row.texts, row.keys.join("・")).toHaveLength(row.keys.length);
    const spec = rows.flatMap((row) => row.keys.map((key, i) => [key, row.texts[i]]));
    expect(spec).toHaveLength(10);
    expect(Object.entries(ADMIN_FRAME_TEXTS)).toEqual(spec);
    expect(ADMIN_FRAME_TEXTS.logout).toBe(ADMIN_TEXTS.logout);
  });

  it("利用停止の本文は改行がちょうど 1 つの 2 行で、行の前後に空白が無い", () => {
    const lines = ADMIN_FRAME_TEXTS.suspendedBody.split("\n");
    expect(lines).toEqual([
      "現在アカウントが利用停止中です。",
      "詳細は、事務局にお問い合わせください。",
    ]);
    expect(lines.every((line) => line === line.trim())).toBe(true);
    expect(ADMIN_FRAME_TEXTS.suspendedBody).not.toMatch(/\r/);
  });
});

describe("BRAND（11-8 §2.15 の brand.ts の行・§2.3.3。K-37）", () => {
  it("§2.15 の表の BRAND.name「適性検査」と BRAND.compactLines「適性」「検査」と同じで、サービス名は今の ADMIN_TEXTS.appTitle と同じ", () => {
    const rows = rowsOf("lib/presentation/brand.ts");
    expect(rows.map((row) => row.keys)).toEqual([["BRAND.name"], ["BRAND.compactLines"]]);
    expect([BRAND.name]).toEqual(rows[0]?.texts);
    expect([...BRAND.compactLines]).toEqual(rows[1]?.texts);
    expect(BRAND.name).toBe("適性検査");
    expect(BRAND.name).toBe(ADMIN_TEXTS.appTitle);
  });

  it("折りたたみの 2 行を連ねるとサービス名。画像のロゴは無く（両方 null。文字のロゴを出す）、どの階層も凍結されている", () => {
    expect(BRAND.compactLines.join("")).toBe(BRAND.name);
    expect(BRAND.logo).toEqual({ full: null, compact: null });
    expect(deeplyFrozen(BRAND)).toBe(true);
  });
});

describe("サイドメニューの項目名（§2.15 の admin-texts.ts の nav の行）", () => {
  it("ADMIN_TEXTS.nav の 4 つが、§2.15 の表の「回答一覧／組織内分類／在籍・退職／アカウント」と同じ並び", () => {
    const rows = rowsOf("lib/presentation/admin-texts.ts").filter((row) =>
      row.keys.includes("ADMIN_TEXTS.nav"),
    );
    expect(rows).toHaveLength(1);
    expect(Object.values(ADMIN_TEXTS.nav)).toEqual(rows[0]?.texts);
  });
});

describe("依頼主に確認いただいた文言（11 総論 7.2 の 32〜34）が、表の文のまま", () => {
  it("32: 利用停止の表示の「ログアウト」と「利用停止中」", () => {
    expect(overviewQuotes(32)).toEqual([
      ADMIN_FRAME_TEXTS.logout,
      ADMIN_FRAME_TEXTS.suspendedTitle,
    ]);
  });

  it("33（枠の分）: 読み上げの名前 6 つと読み込み中の文。残りの「パスワードを表示」「パスワードを隠す」は認証の画面（PR-7.13b）の文言で、ここに無い", () => {
    const quotes = overviewQuotes(33);
    expect(quotes.slice(0, 7)).toEqual([
      ADMIN_FRAME_TEXTS.openMenu,
      ADMIN_FRAME_TEXTS.closeMenu,
      ADMIN_FRAME_TEXTS.menuDialog,
      ADMIN_FRAME_TEXTS.menuLabel,
      ADMIN_FRAME_TEXTS.collapseMenu,
      ADMIN_FRAME_TEXTS.expandMenu,
      ADMIN_FRAME_TEXTS.loading,
    ]);
    expect(quotes.slice(7)).toEqual(["パスワードを表示", "パスワードを隠す"]);
    const values: readonly string[] = Object.values(ADMIN_FRAME_TEXTS);
    expect(quotes.slice(7).filter((quote) => values.includes(quote))).toEqual([]);
  });

  it("34: 文字のロゴ「適性検査」と、折りたたみの 2 行「適性」「検査」", () => {
    expect(overviewQuotes(34)).toEqual([BRAND.name, ...BRAND.compactLines]);
  });
});
