// （ID なし）管理者のセッション Cookie と ID トークンの検証（lib/auth/session-cookie.ts。02 §9.11、04 §2.5.1・§6.1）が、失効の確かめ付き
// （第 2 引数が true）で Firebase を呼ぶこと。パスワードの再設定（11-8 §2.13.3）では、ほかの端末のセッションを Firebase が失効させ、サーバは
// この確かめでそれを断る。Auth Emulator は、指定が無くても失効を確かめる（firebase-admin の作り）ので、指定が外れても、結合テストと E2E では
// 見分けられない。Firebase の Admin SDK を差し替え、接続はしない
import { beforeEach, describe, expect, it, vi } from "vitest";

import { verifyAdminSessionCookie, verifyRecentIdToken } from "@/lib/auth/session-cookie";

const { verifySessionCookie, verifyIdToken } = vi.hoisted(() => ({
  verifySessionCookie: vi.fn<(cookie: string, checkRevoked?: boolean) => Promise<object>>(),
  verifyIdToken: vi.fn<(idToken: string, checkRevoked?: boolean) => Promise<object>>(),
}));
vi.mock("@/lib/firebase/admin", () => ({
  adminAuth: () => ({ verifySessionCookie, verifyIdToken }),
}));

beforeEach(() => {
  verifySessionCookie.mockReset();
  verifyIdToken.mockReset();
});

const firebaseError = (code: string) => Object.assign(new Error(code), { code });

describe("（ID なし）失効の確かめ付きの検証（lib/auth/session-cookie.ts）", () => {
  it("セッション Cookie: 失効を確かめる指定で検証し、使えれば中身を返す。失効していれば null（未ログインと同じ扱い）、Firebase の障害は投げる", async () => {
    verifySessionCookie.mockResolvedValueOnce({ uid: "uid-1" });
    await expect(verifyAdminSessionCookie("cookie-1")).resolves.toEqual({ uid: "uid-1" });
    expect(verifySessionCookie.mock.calls).toEqual([["cookie-1", true]]);

    verifySessionCookie.mockRejectedValueOnce(firebaseError("auth/session-cookie-revoked"));
    await expect(verifyAdminSessionCookie("cookie-1")).resolves.toBeNull();
    verifySessionCookie.mockRejectedValueOnce(firebaseError("auth/internal-error"));
    await expect(verifyAdminSessionCookie("cookie-1")).rejects.toThrow("auth/internal-error");
  });

  it("ID トークン（ログインと再認証）: 失効を確かめる指定で検証する。失効していれば 401 ID_TOKEN_INVALID", async () => {
    const now = new Date("2026-12-22T00:00:00Z");
    const decoded = { uid: "uid-1", auth_time: now.getTime() / 1000 };
    verifyIdToken.mockResolvedValueOnce(decoded);
    await expect(verifyRecentIdToken("token-1", now)).resolves.toEqual(decoded);
    expect(verifyIdToken.mock.calls).toEqual([["token-1", true]]);

    verifyIdToken.mockRejectedValueOnce(firebaseError("auth/id-token-revoked"));
    await expect(verifyRecentIdToken("token-1", now)).rejects.toMatchObject({
      status: 401,
      code: "ID_TOKEN_INVALID",
    });
  });
});
