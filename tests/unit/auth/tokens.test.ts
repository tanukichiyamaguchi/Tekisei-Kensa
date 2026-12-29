// U-02 PDF 印刷トークン（04 §7.2）と M7-compare-16（画面の状態 view。11-5 §3.5・§5.1）、クレーム・乱数トークン・受検者トークン・
// 招待トークンの純関数（02 §9.2、§9.7、§9.10）と、乱数のパスワード（02 §9.6、01 §5.3）
import type * as NodeCrypto from "node:crypto";
import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  canManageOrganization,
  canViewExecutives,
  parseAdminClaims,
  toCustomClaims,
} from "@/lib/auth/claims";
import {
  hashInviteToken,
  inviteLink,
  isInviteTokenFormat,
  issueInviteToken,
} from "@/lib/auth/invite-token";
import { issuePdfToken, PDF_TOKEN_TTL_SECONDS, verifyPdfToken } from "@/lib/auth/pdf-token";
import {
  newRandomPassword,
  newRandomToken,
  safeEqualHex,
  sha256Hex,
  TOKEN_PATTERN,
} from "@/lib/auth/random-token";
import {
  extendRespondentToken,
  hashRespondentToken,
  issueRespondentToken,
  respondentCookieOptions,
  RESPONDENT_COOKIE_NAME,
  RESPONDENT_TOKEN_TTL_MS,
} from "@/lib/auth/respondent-token";
import { passwordProblem } from "@/lib/presentation/form-errors";
import { ApiError } from "@/lib/services/errors";

const SECRET = "unit-test-secret-0123456789abcdef0123456789";
const NOW = new Date("2026-09-23T00:00:00Z");
const payload = {
  resultId: "res1",
  organizationId: "org1",
  adminUid: "uid1",
  role: "owner" as const,
  mode: "full" as const,
  scope: null,
  view: "",
};

function expectNotFound(run: () => unknown) {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(404);
    expect((e as ApiError).code).toBe("NOT_FOUND");
    return;
  }
  throw new Error("例外が投げられませんでした");
}

describe("U-02 PDF 印刷トークン", () => {
  it("発行 → 検証の往復（scope なし・組織・チーム）", () => {
    for (const scope of [
      null,
      { kind: "organization" as const },
      { kind: "team" as const, teamCode: "B" as const },
    ]) {
      const token = issuePdfToken({ ...payload, scope }, NOW, SECRET);
      const verified = verifyPdfToken(token, NOW, SECRET);
      expect(verified).toEqual({
        ...payload,
        scope,
        exp: NOW.getTime() / 1000 + PDF_TOKEN_TTL_SECONDS,
      });
    }
  });

  it("有効期限（120 秒）の経過で 404", () => {
    const token = issuePdfToken(payload, NOW, SECRET);
    expect(() => verifyPdfToken(token, new Date(NOW.getTime() + 119_000), SECRET)).not.toThrow();
    expectNotFound(() => verifyPdfToken(token, new Date(NOW.getTime() + 120_000), SECRET));
  });

  it("署名・本文の改ざん、別の鍵、形式不正で 404", () => {
    const token = issuePdfToken(payload, NOW, SECRET);
    const [body, sig] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify({ ...payload, role: "super_admin", exp: 9_999_999_999 }),
    ).toString("base64url");
    for (const bad of [
      `${body}.${sig}x`,
      `${body}.${sig?.slice(0, -1)}A`,
      `${forged}.${sig}`,
      `${body}`,
      `${body}.${sig}.extra`,
      "",
    ]) {
      expectNotFound(() => verifyPdfToken(bad, NOW, SECRET));
    }
    expectNotFound(() => verifyPdfToken(token, NOW, `${SECRET}-other`));
  });

  it("正しく署名されていてもペイロードが不正なら 404", () => {
    const body = Buffer.from(
      JSON.stringify({ ...payload, mode: "secret", exp: 9_999_999_999 }),
    ).toString("base64url");
    const sig = createHmac("sha256", SECRET).update(body, "utf8").digest("base64url");
    expectNotFound(() => verifyPdfToken(`${body}.${sig}`, NOW, SECRET));
  });
});

describe("M7-compare-16 印刷トークンの画面の状態 view（11-5 §3.5）", () => {
  const VIEW = "fold=rs-tr%2Crs-rk&sort=diff";
  /** 本文の JSON をそのまま署名したトークン（issuePdfToken を通さない形を作る） */
  const signed = (json: unknown) => {
    const body = Buffer.from(JSON.stringify(json), "utf8").toString("base64url");
    return `${body}.${createHmac("sha256", SECRET).update(body, "utf8").digest("base64url")}`;
  };
  const exp = NOW.getTime() / 1000 + PDF_TOKEN_TTL_SECONDS;

  it("view を含めて発行 → 検証で往復できる", () => {
    const token = issuePdfToken({ ...payload, view: VIEW }, NOW, SECRET);
    expect(verifyPdfToken(token, NOW, SECRET)).toEqual({ ...payload, view: VIEW, exp });
    // 比べ: 本文をそのまま署名した同じ形も通る（下の 404 は view の書き換え・形の誤りによる）
    expect(verifyPdfToken(signed({ ...payload, view: VIEW, exp }), NOW, SECRET).view).toBe(VIEW);
  });

  it("本文の JSON の view だけを書き換えて元の署名のままにすると 404 NOT_FOUND", () => {
    const token = issuePdfToken({ ...payload, view: VIEW }, NOW, SECRET);
    const [body, sig] = token.split(".");
    const json = JSON.parse(Buffer.from(body!, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    expect(json.view).toBe(VIEW);
    const forged = Buffer.from(JSON.stringify({ ...json, view: "fold=rs-ov" }), "utf8").toString(
      "base64url",
    );
    expectNotFound(() => verifyPdfToken(`${forged}.${sig}`, NOW, SECRET));
  });

  it("view は 1024 文字まで: 1024 文字は通り、1025 文字は正しく署名されていても検証で 404", () => {
    const at = (length: number) =>
      issuePdfToken({ ...payload, view: "a".repeat(length) }, NOW, SECRET);
    expect(verifyPdfToken(at(1024), NOW, SECRET).view).toHaveLength(1024);
    expectNotFound(() => verifyPdfToken(at(1025), NOW, SECRET));
  });

  it("view が無い（前の版の形）・文字でない・ほかのキーがある本文は、正しく署名されていても 404", () => {
    const { view: _view, ...withoutView } = { ...payload, exp };
    expect(_view).toBe("");
    expectNotFound(() => verifyPdfToken(signed(withoutView), NOW, SECRET));
    expectNotFound(() => verifyPdfToken(signed({ ...payload, view: null, exp }), NOW, SECRET));
    expectNotFound(() => verifyPdfToken(signed({ ...payload, view: 1, exp }), NOW, SECRET));
    expectNotFound(() =>
      verifyPdfToken(signed({ ...payload, view: "", viewState: VIEW, exp }), NOW, SECRET),
    );
  });
});

describe("クレーム（02 §9.2）", () => {
  it("organizationId と 3 値の role だけを受理する", () => {
    expect(parseAdminClaims({ organizationId: "abc123", role: "admin" })).toEqual({
      organizationId: "abc123",
      role: "admin",
    });
    for (const bad of [
      {},
      { organizationId: "abc" },
      { role: "owner" },
      { organizationId: "a/b", role: "owner" },
      { organizationId: "", role: "owner" },
      { organizationId: "a".repeat(129), role: "owner" },
      { organizationId: "abc", role: "manager" },
      { organizationId: 1, role: "owner" },
    ]) {
      expect(parseAdminClaims(bad)).toBeNull();
    }
  });
  it("幹部の閲覧・組織管理は owner と super_admin のみ", () => {
    expect([
      canViewExecutives("owner"),
      canViewExecutives("super_admin"),
      canViewExecutives("admin"),
    ]).toEqual([true, true, false]);
    expect([
      canManageOrganization("owner"),
      canManageOrganization("super_admin"),
      canManageOrganization("admin"),
    ]).toEqual([true, true, false]);
  });
  it("toCustomClaims は 2 キーだけを返す（余分なキーを載せない）", () => {
    expect(toCustomClaims({ organizationId: "o", role: "owner", extra: 1 } as never)).toEqual({
      organizationId: "o",
      role: "owner",
    });
  });
});

describe("乱数トークン（受検者・招待）", () => {
  it("32 バイトの base64url（43 文字）で毎回異なる", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => newRandomToken()));
    expect(tokens.size).toBe(50);
    for (const t of tokens) expect(t).toMatch(TOKEN_PATTERN);
  });
  it("SHA-256 hex と定数時間比較", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(safeEqualHex("ab", "ab")).toBe(true);
    expect(safeEqualHex("ab", "ac")).toBe(false);
    expect(safeEqualHex("ab", "abc")).toBe(false);
  });
  it("受検者トークン: 7 日の期限、ハッシュのみ保存、Cookie 属性", () => {
    const issued = issueRespondentToken(NOW);
    expect(issued.expiresAt.getTime() - NOW.getTime()).toBe(RESPONDENT_TOKEN_TTL_MS);
    expect(issued.tokenHash).toBe(hashRespondentToken(issued.token));
    expect(extendRespondentToken(NOW).getTime() - NOW.getTime()).toBe(RESPONDENT_TOKEN_TTL_MS);
    const cookie = respondentCookieOptions(issued.expiresAt, false);
    expect(cookie).toMatchObject({
      name: RESPONDENT_COOKIE_NAME,
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
    });
    expect(respondentCookieOptions(issued.expiresAt, true).secure).toBe(false);
  });
  it("招待トークンとリンク", () => {
    const invite = issueInviteToken();
    expect(isInviteTokenFormat(invite.token)).toBe(true);
    expect(isInviteTokenFormat("short")).toBe(false);
    expect(invite.tokenHash).toBe(hashInviteToken(invite.token));
    expect(inviteLink("https://example.com/", invite.token)).toBe(
      `https://example.com/admin/signup?q=${invite.token}`,
    );
  });
});

describe("乱数のパスワード（newRandomPassword。02 §9.6、01 §5.3）", () => {
  afterEach(() => {
    vi.doUnmock("node:crypto");
    vi.resetModules();
  });

  it("乱数トークンの後ろに英字と数字を付けた形で、毎回異なる", () => {
    const passwords = Array.from({ length: 50 }, () => newRandomPassword());
    expect(new Set(passwords).size).toBe(50);
    for (const password of passwords) {
      expect(password.slice(0, 43)).toMatch(TOKEN_PATTERN);
      expect(password.slice(43)).toMatch(/^[A-Za-z][0-9]$/);
    }
  });

  it("乱数トークンに数字が 1 つも無くても（乱数がすべて 0 の「AAA…」）、英字が 1 つも無くても（「000…」）、英字と数字の両方が入り、アプリのパスワードの規則に合う", async () => {
    for (const char of ["A", "0"]) {
      const token = char.repeat(43);
      vi.resetModules();
      vi.doMock("node:crypto", async (importOriginal) => ({
        ...(await importOriginal<typeof NodeCrypto>()),
        randomBytes: () => Buffer.from(token, "base64url"),
      }));
      const fixed = await import("@/lib/auth/random-token");
      expect(fixed.newRandomToken()).toBe(token);
      expect(passwordProblem(token), token).not.toBeNull();
      expect(passwordProblem(fixed.newRandomPassword()), token).toBeNull();
    }
  });
});
