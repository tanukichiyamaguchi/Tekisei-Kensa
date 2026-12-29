// lib/presentation/account-texts.ts の ACCOUNT_TEXTS と lib/presentation/auth-texts.ts の AUTH_TEXTS（11-8 §2.15。ID なし）: §2.15 の表の
// 2 つのファイルの行をすべて読み、キーの並びと文言が一字一句同じこと（読み方は admin-frame-texts.test.ts と同じ。「／」は文言の区切り、
// 「（改行）」は改行 1 つ、文言の後ろの「（アプリ）」などのかっこ書きは仕様書の注記）。回答リンクのカードは §2.9.3 の表とも比べる。
// 依頼主に確認いただいた文言（11 総論 7.2 の 29〜31・33 の後ろ 2 つ・36〜38）が、表の「」の中の文のままであること。役割の表示
// ADMIN_ROLE_LABELS（§0.5 の 4・§2.9.5）と、欄の読み上げの名前に使う 3 つの文言（§2.11.2・§2.12.2）と、ADMIN_TEXTS に残して使う
// 5 つの文言（T-23 ほか）も、仕様書の文と比べる
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { ADMIN_ROLE_LABELS } from "@/lib/presentation/admin-roles";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { AUTH_TEXTS } from "@/lib/presentation/auth-texts";

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), "utf8");
const SPEC = read("docs/基本設計/11_参照元の更新/11-8_管理画面の枠・アカウント・お知らせ.md");
const OVERVIEW = read("docs/基本設計/11_参照元の更新への追従.md");

/** 仕様書の、見出し from の行から見出し to の行の手前まで */
function section(from: string, to: string): string {
  const start = SPEC.indexOf(`\n${from}`);
  const end = SPEC.indexOf(`\n${to}`, start + 1);
  if (start < 0 || end < 0) throw new Error(`${from} が見つからない`);
  return SPEC.slice(start, end);
}

/** 「」の中の文 */
const quotesOf = (text: string): string[] => [...text.matchAll(/「([^」]*)」/g)].map((m) => m[1]!);

interface SpecRow {
  readonly file: string;
  readonly keys: readonly string[];
  /** 文言の列（注記を含むそのままの文字） */
  readonly cell: string;
}

/** §2.15 の表の行。置き場所の「同」は前の行の置き場所 */
const SPEC_ROWS: readonly SpecRow[] = (() => {
  const rows: SpecRow[] = [];
  let file = "";
  const table = section("### 2.15 文言の一覧", "## 3. ");
  for (const m of table.matchAll(/^\| (.+?) \| (.+?) \| (.+) \|$/gm)) {
    if (m[1] !== "同") file = m[1]!.replace(/`/g, "");
    rows.push({ file, keys: m[2]!.replace(/`/g, "").split("・"), cell: m[3]! });
  }
  return rows;
})();
const rowsOf = (file: string) => SPEC_ROWS.filter((row) => row.file === file);

/** 文言の後ろのかっこ書き（「（アプリ）」「（今の文言）」など）は仕様書の注記 */
const withoutNote = (text: string): string => text.replace(/（[^（）]*）$/, "");
const textsOf = (cell: string): string[] =>
  cell
    .replace(/（改行）/g, "\n")
    .split("／")
    .map(withoutNote);

/** キーと文言が 1 対 1 に並ぶ行の [キー, 文言] */
function pairs(row: SpecRow): Array<[string, string]> {
  const texts = textsOf(row.cell);
  if (texts.length !== row.keys.length) throw new Error(`数が合わない: ${row.keys.join("・")}`);
  return row.keys.map((key, i) => [key, texts[i]!]);
}

/** 11 総論 7.2 の # の行の「文言（案）・内容」の列の、「」の中の文 */
function overviewQuotes(no: number): string[] {
  const line = OVERVIEW.split("\n").find((l) => l.startsWith(`| ${no} | 11-8 の `));
  if (line === undefined) throw new Error(`総論 7.2 の ${no} の行が無い`);
  return quotesOf(line.slice(2, -2).split(" | ")[3] ?? "");
}

describe("ACCOUNT_TEXTS（11-8 §2.15 の account-texts.ts の行）", () => {
  const rows = rowsOf("lib/presentation/account-texts.ts");
  const { links, ...rest } = ACCOUNT_TEXTS;

  it("3 枚のカード（links）のほかの 14 行 34 のキーと文言が、同じ並びで一字一句同じ（copiedToast は {見出し} を差し込む関数、adminColumns は 5 つの配列、adminStates は有効と停止中）", () => {
    const others = rows.filter((row) => !row.keys[0]!.startsWith("links."));
    expect(others).toHaveLength(14);
    const expected = others.flatMap((row): Array<[string, unknown]> => {
      if (row.keys[0] === "copiedToast(title)") return [["copiedToast", row.cell]];
      if (row.keys[0] === "adminColumns") {
        const [columns, states] = withoutNote(row.cell).split("、");
        const [active, suspended] = states!.split("／");
        return [
          ["adminColumns", columns!.split("／")],
          ["adminStates", { active, suspended }],
        ];
      }
      return pairs(row);
    });
    expect(expected).toHaveLength(34);
    const actual = Object.entries(rest).map(([key, value]) => [
      key,
      typeof value === "function" ? value("{見出し}") : value,
    ]);
    expect(actual).toEqual(expected);
  });

  it("求職者用・既存スタッフ用のカードは §2.9.3 の表のカード 1・2（見出し・説明・チップ・「結果を見られる人：」・ボタン「コピー」）", () => {
    const cards = [
      ...section("#### 2.9.3", "#### 2.9.4").matchAll(
        /^\| (\d) \| (.+?) \| (.+?) \| `links\.(\w+)` \| (.+?) \| (.+) \|$/gm,
      ),
    ].map((m) => ({ no: m[1], title: m[2], lead: m[3], key: m[4], button: m[5], who: m[6]! }));
    expect(cards.map((card) => [card.no, card.key])).toEqual([
      ["1", "applicant"],
      ["2", "executive"],
      ["3", "adminInvite"],
    ]);
    const viewersOf = (card: (typeof cards)[number]) => quotesOf(card.who).slice(1);
    const [applicant, executive, adminInvite] = cards;
    expect(links.applicant).toEqual({
      title: applicant!.title,
      lead: applicant!.lead,
      viewers: viewersOf(applicant!),
    });
    expect(links.executive).toEqual({
      title: executive!.title,
      lead: executive!.lead,
      viewers: viewersOf(executive!),
    });
    for (const card of [applicant!, executive!]) {
      expect(quotesOf(card.who)[0]).toBe(ACCOUNT_TEXTS.viewersLabel);
      expect(card.button).toBe(ACCOUNT_TEXTS.copy);
    }
    // カード 3 の見出しとボタン（説明は §2.9.4、結果を見られる人は「なし」）
    expect(links.adminInvite).toMatchObject({
      title: adminInvite!.title,
      copy: adminInvite!.button,
    });
    expect(adminInvite!.who).toBe("なし");
  });

  it("管理者を追加するリンクのカードは、§2.15 の行の見出し・札・太字・説明・ボタン。リンクのカードはこの 3 枚だけ", () => {
    const linkRows = rows.filter((row) => row.keys[0]!.startsWith("links."));
    expect(linkRows.map((row) => row.keys)).toEqual([
      ["links.applicant"],
      ["links.executive"],
      ["links.adminInvite"],
    ]);
    expect(Object.keys(links)).toEqual(["applicant", "executive", "adminInvite"]);
    const cell = linkRows[2]!.cell;
    expect([...cell.matchAll(/([^、」]+)「/g)].map((m) => m[1])).toEqual([
      "見出し",
      "札",
      "太字",
      "説明",
      "ボタン",
    ]);
    const [title, tag, warning, lead, copy] = quotesOf(cell);
    expect(links.adminInvite).toEqual({ title, tag, warning, lead, copy });
  });
});

describe("AUTH_TEXTS（11-8 §2.15 の auth-texts.ts の行）", () => {
  it("§2.15 の表の 11 行 37 のキーと文言が、同じ並びで一字一句同じ。表に無いのは、再設定のリンクを確かめている間の verifying だけ", () => {
    const rows = rowsOf("lib/presentation/auth-texts.ts");
    expect(rows).toHaveLength(11);
    const spec = rows.flatMap(pairs);
    expect(spec).toHaveLength(37);
    const { verifying, ...rest } = AUTH_TEXTS;
    expect(Object.entries(rest)).toEqual(spec);
    expect(verifying).toBe("確認しています\u2026"); // 3 点リーダー 1 字
  });

  it("招待のリンクの通知の本文は改行がちょうど 1 つの 2 行で、行の前後に空白が無い", () => {
    const lines = AUTH_TEXTS.inviteErrorText.split("\n");
    expect(lines).toEqual(["招待リンクが間違っております。", "再度リンクをお確かめください。"]);
    expect(lines.every((line) => line === line.trim())).toBe(true);
    expect(AUTH_TEXTS.inviteErrorText).not.toMatch(/\r/);
  });

  it("欄の読み上げの名前に使う文言（お名前は ACCOUNT_TEXTS.name、メールアドレスは emailPlaceholder、パスワードは passwordPlaceholder）が、§2.11.2・§2.12.2 の表の名前と同じ", () => {
    /** 節の表の行にある、読み上げの名前 */
    const names = (from: string, to: string) =>
      [...section(from, to).matchAll(/^\|.*読み上げの名前「([^」]*)」/gm)].map((m) => m[1]);
    const { emailPlaceholder, passwordPlaceholder } = AUTH_TEXTS;
    expect(names("#### 2.11.2", "#### 2.11.3")).toEqual([emailPlaceholder, passwordPlaceholder]);
    expect(names("#### 2.12.2", "#### 2.12.3")).toEqual([
      ACCOUNT_TEXTS.name,
      emailPlaceholder,
      passwordPlaceholder,
    ]);
  });
});

describe("ADMIN_ROLE_LABELS（11-8 §0.5 の 4・§2.9.5。K-19）", () => {
  it("責任者・管理者・スーパーアドミン。§2.9.5 の役割の文と、§0.5 の 4 の置き換えのあとの語と同じ", () => {
    expect(ADMIN_ROLE_LABELS).toEqual({
      owner: "責任者",
      admin: "管理者",
      super_admin: "スーパーアドミン",
    });
    const roles = section("#### 2.9.5", "#### 2.9.6").matchAll(
      /「([^」]*)」（`(owner|admin|super_admin)`/g,
    );
    expect(Object.fromEntries([...roles].map((m) => [m[2], m[1]]))).toEqual(ADMIN_ROLE_LABELS);
    const replaced = /^\| 4 \| 役割の表示.* \| (.+) \|$/m.exec(section("### 0.5", "### 0.6"));
    expect(replaced?.[1]).toBe(ADMIN_ROLE_LABELS.owner);
  });
});

describe("ADMIN_TEXTS に残して、アカウント画面と認証の画面でも使う文言（T-23・T-24・T-33・T-37・T-38）", () => {
  it("11-8 の §2.9.7・§2.11.3・§2.13.3 の、ID の付いた文と同じ", () => {
    for (const [from, to, id, text] of [
      ["#### 2.9.7", "#### 2.9.8", "T-37", ADMIN_TEXTS.reloginRequired("メールアドレス")],
      ["#### 2.9.7", "#### 2.9.8", "T-38", ADMIN_TEXTS.currentPasswordMismatch],
      ["#### 2.9.7", "#### 2.9.8", "T-33", ADMIN_TEXTS.networkError],
      ["#### 2.11.3", "#### 2.11.4", "T-33", ADMIN_TEXTS.networkError],
      ["#### 2.11.3", "#### 2.11.4", "T-24", ADMIN_TEXTS.loginFailed],
      ["#### 2.13.3", "### 2.14", "T-23", ADMIN_TEXTS.resetLinkInvalid],
    ] as const) {
      // 文の中では「…」（T-xx）、表では | …（T-xx）
      const forms = [`「${text}」（${id}）`, `| ${text}（${id}）`];
      expect(
        forms.some((form) => section(from, to).includes(form)),
        id,
      ).toBe(true);
    }
  });
});

describe("依頼主に確認いただいた文言（11 総論 7.2）が、表の文のまま", () => {
  it("29: 管理者を追加するリンクの作り直し（ボタン・確認の見出しと本文・確認の 2 つのボタン・通知）", () => {
    expect(overviewQuotes(29)).toEqual([
      ACCOUNT_TEXTS.rotate,
      ACCOUNT_TEXTS.rotateTitle,
      ACCOUNT_TEXTS.rotateBody,
      ACCOUNT_TEXTS.rotateCancel,
      ACCOUNT_TEXTS.rotateConfirm,
      ACCOUNT_TEXTS.rotated,
    ]);
  });

  it("30: 管理者一覧の説明と、役割の表示「責任者」", () => {
    expect(overviewQuotes(30)).toEqual([ACCOUNT_TEXTS.adminsLead, ADMIN_ROLE_LABELS.owner]);
  });

  it("31: お名前の保存の通知と、空のときの文", () => {
    expect(overviewQuotes(31)).toEqual([ACCOUNT_TEXTS.nameSaved, ACCOUNT_TEXTS.nameRequired]);
  });

  it("33（認証の画面の分。枠の分は admin-frame-texts.test.ts）: 「パスワードを表示」「パスワードを隠す」", () => {
    expect(overviewQuotes(33).slice(-2)).toEqual([
      AUTH_TEXTS.showPassword,
      AUTH_TEXTS.hidePassword,
    ]);
  });

  it("36: 再設定のポップアップの、送信のあとの形の「閉じる」", () => {
    expect(overviewQuotes(36)).toEqual([AUTH_TEXTS.close]);
  });

  it("37: ログインの失敗の文（T-24。ADMIN_TEXTS に残す）", () => {
    expect(overviewQuotes(37)).toEqual([ADMIN_TEXTS.loginFailed]);
  });

  it("38: 管理者追加の登録の誤り（お名前が空・メールアドレスの形）", () => {
    expect(overviewQuotes(38)).toEqual([ACCOUNT_TEXTS.nameRequired, AUTH_TEXTS.emailInvalid]);
  });
});
