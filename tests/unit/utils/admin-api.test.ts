// lib/utils/admin-api.ts の adminFetch（06 §10.4）: 401 → ログイン、403（停止・未登録）→ 再読み込み、その他 → AdminApiError（アプリの API の
// ものでない応答は、04 §2.4 の code と文にする。11-8 §2.12.3 の 5）。
// サーバで済んだかどうかが分からない失敗を見分ける isUnknownOutcome（11-8 §3.12）。
// 管理者追加の登録の acceptInvite と、アカウントの fetchMe・updateMe（11-8 §3.12・§5.5）: 送る本文と、401・403 で画面を移すか。ログアウト
// logout とログインの記録 recordLoginEvent: 失敗の扱いと、画面を移さないこと。
// 新機能のお知らせの既読 dismissAnnouncement（11-8 §3.10・§3.12・§5.5）: 送る要求（本文なし）と、失敗の種類ごとに画面を移すか。
// 回答一覧の updatePerson・fetchUsageLogs（11-2 §3.6・§3.8・§5.5）。AI 解説の requestAiKind・fetchAiKind（11-6 §3.4。育成・定着と
// 経年比較の生成の要求の本文、経年比較の前提の 409 LONGITUDINAL_* を含む）。経年比較の組み合わせの fetchLongitudinalCandidates・
// linkLongitudinal（M7-keinen-14。11-7 §3.5.2・§3.5.3）。PDF の downloadPdf と filenameFromDisposition（M7-compare-14 の読む側。
// 11-5 §2.6・§3.8）: 見出しを作る側（lib/pdf/filename.ts の contentDispositionFor）との往復、filename* → filename → 代わりの名前の
// 順、クエリの並び（mode・scope・teamCode の後に画面の状態）。類似分析の fetchSimilarity（11-5 §3.3・§3.8）: 送る要求、失敗の種類、
// 取り消しの届き方
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import { contentDispositionFor, pdfFilename } from "@/lib/pdf/filename";
import { DEFAULT_RESULT_VIEW_STATE } from "@/lib/presentation/result-view-state";
import { API_ERRORS } from "@/lib/services/errors";
import {
  acceptInvite,
  AdminApiError,
  adminFetch,
  dismissAnnouncement,
  downloadPdf,
  fetchAiKind,
  fetchLongitudinalCandidates,
  fetchMe,
  fetchSimilarity,
  fetchUsageLogs,
  filenameFromDisposition,
  isUnknownOutcome,
  linkLongitudinal,
  logout,
  recordLoginEvent,
  requestAiKind,
  updateMe,
  updatePerson,
} from "@/lib/utils/admin-api";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
const errorBody = (code: string, message = "エラー", details = {}) => ({
  error: { code, message, details },
});

function setup(res: Response | Error) {
  const navigate = { toLogin: vi.fn(), reload: vi.fn() };
  const fetchImpl = vi.fn(async () => {
    if (res instanceof Error) throw res;
    return res;
  });
  return { navigate, fetchImpl };
}

describe("adminFetch", () => {
  it("200 は本文を返し、本文ありの要求は JSON で送る", async () => {
    const { navigate, fetchImpl } = setup(jsonResponse(200, { ok: 1 }));
    await expect(
      adminFetch("/api/v1/admin/x", { method: "PATCH", body: { a: 1 }, fetchImpl, navigate }),
    ).resolves.toEqual({ ok: 1 });
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/v1/admin/x",
      expect.objectContaining({
        method: "PATCH",
        credentials: "same-origin",
        cache: "no-store",
        body: '{"a":1}',
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  it("204 は undefined", async () => {
    const { navigate, fetchImpl } = setup(new Response(null, { status: 204 }));
    await expect(
      adminFetch("/x", { method: "DELETE", fetchImpl, navigate }),
    ).resolves.toBeUndefined();
  });

  it("401 UNAUTHENTICATED はログイン画面へ移り、AdminApiError を投げる", async () => {
    const { navigate, fetchImpl } = setup(jsonResponse(401, errorBody("UNAUTHENTICATED")));
    await expect(adminFetch("/x", { method: "GET", fetchImpl, navigate })).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHENTICATED",
    });
    expect(navigate.toLogin).toHaveBeenCalledTimes(1);
    expect(navigate.reload).not.toHaveBeenCalled();
  });

  it.each(["ADMIN_SUSPENDED", "ADMIN_NOT_REGISTERED"])("403 %s は再読み込み", async (code) => {
    const { navigate, fetchImpl } = setup(jsonResponse(403, errorBody(code)));
    await expect(adminFetch("/x", { method: "GET", fetchImpl, navigate })).rejects.toBeInstanceOf(
      AdminApiError,
    );
    expect(navigate.reload).toHaveBeenCalledTimes(1);
  });

  it("403 ROLE_REQUIRED は遷移せず AdminApiError（message・details を保つ）", async () => {
    const { navigate, fetchImpl } = setup(
      jsonResponse(403, errorBody("ROLE_REQUIRED", "権限がありません", { a: 1 })),
    );
    await expect(adminFetch("/x", { method: "POST", fetchImpl, navigate })).rejects.toMatchObject({
      status: 403,
      code: "ROLE_REQUIRED",
      message: "権限がありません",
      details: { a: 1 },
    });
    expect(navigate.reload).not.toHaveBeenCalled();
    expect(navigate.toLogin).not.toHaveBeenCalled();
  });

  it("handleSession: false なら 401・403 でも遷移しない（認証系 API）", async () => {
    const { navigate, fetchImpl } = setup(jsonResponse(403, errorBody("ADMIN_SUSPENDED")));
    await expect(
      adminFetch("/x", { method: "POST", fetchImpl, navigate, handleSession: false }),
    ).rejects.toMatchObject({ code: "ADMIN_SUSPENDED" });
    expect(navigate.reload).not.toHaveBeenCalled();
  });

  it("アプリの API の応答（04 §2.4。API_ERRORS の全部と、知らないコード）は、どの状態でも code・message・details をそのまま渡す", async () => {
    const errors = [
      ...Object.values(API_ERRORS).map((make) => make("x" as never)),
      { status: 429, code: "SOME_NEW_CODE", message: "あとから足した誤りの文", details: { a: 1 } },
      { status: 502, code: "SOME_NEW_CODE", message: "あとから足した誤りの文", details: { a: 1 } },
    ];
    expect(errors.length).toBeGreaterThan(20);
    for (const { status, code, message, details } of errors) {
      const { navigate, fetchImpl } = setup(
        jsonResponse(status, errorBody(code, message, details)),
      );
      await expect(
        adminFetch("/x", { method: "GET", fetchImpl, navigate }),
        code,
      ).rejects.toMatchObject({ status, code, message, details });
    }
  });

  it.each([
    [429, API_ERRORS.rateLimited()],
    [502, API_ERRORS.internal()],
    [503, API_ERRORS.internal()],
  ])(
    "アプリの API のものでない %i の応答（文字・HTML・別の形の JSON・空）は、04 §2.4 の code と文にする（「HTTP …」や英語の文を出さない）",
    async (status, { code, message }) => {
      const bodies = [
        "Too Many Requests",
        "<!doctype html><title>Bad Gateway</title>",
        '{"message":"Too Many Requests"}',
        '{"error":"Too Many Requests"}',
        '{"error":{"code":"429","message":"Too Many Requests"}}',
        '{"error":{"code":"RATE_LIMITED"}}',
        '{"error":{"message":"コードの無い誤りの文"}}',
        "null",
        "",
      ];
      for (const body of bodies) {
        const { navigate, fetchImpl } = setup(new Response(body, { status }));
        await expect(
          adminFetch("/x", { method: "POST", fetchImpl, navigate }),
          body,
        ).rejects.toMatchObject({ name: "AdminApiError", status, code, message, details: {} });
      }
    },
  );

  it("ネットワーク例外は NETWORK_ERROR（T-33 の文言）", async () => {
    const { navigate, fetchImpl } = setup(new TypeError("fetch failed"));
    await expect(adminFetch("/x", { method: "GET", fetchImpl, navigate })).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
      message: "通信に失敗しました。ネットワーク接続を確認して再度お試しください",
    });
  });
});

describe("isUnknownOutcome（サーバで済んだかどうかが分からない失敗。11-8 §3.12）", () => {
  /** adminFetch が実際に投げるもの */
  const failureOf = (res: Response | Error): Promise<unknown> =>
    adminFetch("/api/v1/admin/me", { method: "PATCH", ...setup(res) }).then(
      () => expect.unreachable(),
      (error: unknown) => error,
    );

  it("通信の失敗・5xx（アプリのものでない 502・504 も）・途中で切れた 200 の応答は、済んだか分からない。4xx は断られているので違う", async () => {
    for (const [name, res, unknown] of [
      ["通信の失敗", new TypeError("fetch failed"), true],
      ["500", jsonResponse(500, errorBody("INTERNAL_ERROR")), true],
      ["504", new Response("An error occurred", { status: 504 }), true],
      ["途中で切れた応答", new Response('{"adminInvite":"http', { status: 200 }), true],
      ["422", jsonResponse(422, errorBody("VALIDATION_ERROR")), false],
      ["429", new Response("Too Many Requests", { status: 429 }), false],
    ] as const) {
      expect(isUnknownOutcome(await failureOf(res)), name).toBe(unknown);
    }
  });
});

describe("acceptInvite・fetchMe・updateMe・logout・recordLoginEvent・dismissAnnouncement（11-8 §3.7・§3.8・§3.10〜§3.12）", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** グローバルの fetch と、画面を移す window.location を差し替え、呼び出しを記録する（アカウント画面にいるとする） */
  function stubBrowser(res: () => Response) {
    const fetchMock = vi.fn<(input: string, init: RequestInit) => Promise<Response>>(async () =>
      res(),
    );
    const location = { pathname: "/admin/account", search: "", assign: vi.fn(), reload: vi.fn() };
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", { location });
    return { fetchMock, location };
  }
  /** 送った要求（パスと method） */
  const sentBy = ({ fetchMock }: ReturnType<typeof stubBrowser>) =>
    fetchMock.mock.calls.map(([url, { method }]) => [url, method]);
  /** 画面を移した呼び出し */
  const movesOf = ({ location }: ReturnType<typeof stubBrowser>) => ({
    assign: location.assign.mock.calls,
    reload: location.reload.mock.calls,
  });
  const NO_MOVE = { assign: [], reload: [] };

  const invite = {
    inviteToken: "A".repeat(43),
    name: "見本 太郎",
    email: "taro@example.com",
    password: "sample-pass-1",
  };
  const JSON_REQUEST = {
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
  };

  it("acceptInvite は招待トークン・お名前・メールアドレス・パスワードの 4 つを JSON で POST /auth/invite に送り、応答を返す", async () => {
    const dto = { email: invite.email, nextUrl: "/admin" };
    const { fetchMock } = stubBrowser(() => jsonResponse(200, dto));
    await expect(acceptInvite(invite)).resolves.toEqual(dto);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/auth/invite");
    expect(init).toMatchObject({ method: "POST", ...JSON_REQUEST });
    expect(JSON.parse(init.body as string)).toEqual(invite);
  });

  it("fetchMe は本文なしの GET /api/v1/admin/me を送り、応答を返す", async () => {
    const dto = { name: "見本 花子", links: { adminInvite: null } };
    const browser = stubBrowser(() => jsonResponse(200, dto));
    await expect(fetchMe()).resolves.toEqual(dto);
    expect(sentBy(browser)).toEqual([["/api/v1/admin/me", "GET"]]);
    expect(browser.fetchMock.mock.calls[0]![1].body).toBeUndefined();
  });

  it("updateMe は PATCH /api/v1/admin/me に、渡した項目だけ（お名前、メールアドレスと再認証の ID トークン）を JSON で送り、応答を返す", async () => {
    const change = { email: "new@example.com", reauthIdToken: "id-token" };
    for (const patch of [{ name: "見本 花子" }, change, { name: "見本 花子", ...change }]) {
      const dto = { name: "見本 花子", reloginRequired: "email" in patch };
      const { fetchMock } = stubBrowser(() => jsonResponse(200, dto));
      await expect(updateMe(patch)).resolves.toEqual(dto);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe("/api/v1/admin/me");
      expect(init).toMatchObject({ method: "PATCH", ...JSON_REQUEST });
      expect(JSON.parse(init.body as string)).toEqual(patch);
    }
  });

  it.each([
    [
      401,
      "UNAUTHENTICATED",
      "ログイン画面へ移る",
      { assign: [["/admin/login?next=%2Fadmin%2Faccount"]], reload: [] },
    ],
    [403, "ADMIN_SUSPENDED", "読み込み直す", { assign: [], reload: [[]] }],
    [403, "ADMIN_NOT_REGISTERED", "読み込み直す", { assign: [], reload: [[]] }],
  ])(
    "%i %s: acceptInvite（ログインの前の画面から送る）は画面を移さず、updateMe は%s。どちらも AdminApiError を投げる",
    async (status, code, _, moved) => {
      const browser = stubBrowser(() => jsonResponse(status, errorBody(code)));
      const failure = { name: "AdminApiError", status, code };
      await expect(acceptInvite(invite)).rejects.toMatchObject(failure);
      expect(movesOf(browser)).toEqual(NO_MOVE);
      await expect(updateMe({ name: "見本 花子" })).rejects.toMatchObject(failure);
      expect(movesOf(browser)).toEqual(moved);
    },
  );

  it("logout は DELETE /auth/session を 1 回送り、204 なら済む。ほかの応答（サーバの処理が終わらなかったとき。Vercel の Firewall・ゲートウェイ・関数の打ち切りの、アプリのものでない応答を含む）と通信の失敗では、Cookie が残っているので、画面に出せる文の AdminApiError を投げる。どれも画面は移さない（呼ぶ側が、済めばログイン画面へ移り、失敗なら知らせる）", async () => {
    const done = stubBrowser(() => new Response(null, { status: 204 }));
    await expect(logout()).resolves.toBeUndefined();
    expect(sentBy(done)).toEqual([["/auth/session", "DELETE"]]);
    expect(movesOf(done)).toEqual(NO_MOVE);

    const SERVER = "サーバ内部でエラーが発生しました";
    for (const [name, res, status, message] of [
      ["401（HTML）", () => new Response("<html>", { status: 401 }), 401, SERVER],
      ["403（HTML）", () => new Response("Forbidden", { status: 403 }), 403, SERVER],
      [
        "429（文字）",
        () => new Response("Too Many Requests", { status: 429 }),
        429,
        "アクセスが集中しています。しばらくしてから再度お試しください",
      ],
      ["500（アプリ）", () => jsonResponse(500, errorBody("INTERNAL_ERROR", SERVER)), 500, SERVER],
      ["502（HTML）", () => new Response("<html>", { status: 502 }), 502, SERVER],
      ["504（空）", () => new Response(null, { status: 504 }), 504, SERVER],
      [
        "通信の失敗",
        () => {
          throw new TypeError("fetch failed");
        },
        0,
        "通信に失敗しました。ネットワーク接続を確認して再度お試しください",
      ],
      // アプリの API の 401・403 の code でも、ほかの API と違って、ログイン画面へ移ったり読み込み直したりしない
      ["401", () => jsonResponse(401, errorBody("UNAUTHENTICATED", "文")), 401, "文"],
      ["403", () => jsonResponse(403, errorBody("ADMIN_SUSPENDED", "文")), 403, "文"],
    ] as const) {
      const browser = stubBrowser(res);
      await expect(logout(), name).rejects.toMatchObject({
        name: "AdminApiError",
        status,
        message,
      });
      expect(sentBy(browser), name).toEqual([["/auth/session", "DELETE"]]);
      expect(movesOf(browser), name).toEqual(NO_MOVE);
    }
  });

  it("recordLoginEvent は POST /api/v1/admin/me/login-events を送る。401・403 では AdminApiError を投げるだけで、画面を移さない（呼ぶ側が、失敗を捨てて管理画面へ移る）", async () => {
    for (const [status, code] of [
      [401, "UNAUTHENTICATED"],
      [403, "ADMIN_SUSPENDED"],
      [403, "ADMIN_NOT_REGISTERED"],
    ] as const) {
      const browser = stubBrowser(() => jsonResponse(status, errorBody(code)));
      await expect(recordLoginEvent()).rejects.toMatchObject({ name: "AdminApiError", code });
      expect(sentBy(browser), code).toEqual([["/api/v1/admin/me/login-events", "POST"]]);
      expect(movesOf(browser), code).toEqual(NO_MOVE);
    }
    stubBrowser(() => new Response(null, { status: 204 }));
    await expect(recordLoginEvent()).resolves.toBeUndefined();
  });

  it("dismissAnnouncement は、お知らせのキーごとに POST /api/v1/admin/me/announcements/{key}/dismiss を 1 回送る。本文も Content-Type も付けず、204 で undefined になり、画面を移さない", async () => {
    for (const key of ["employment_analysis", "ai_training", "ai_recruitment"] as const) {
      const browser = stubBrowser(() => new Response(null, { status: 204 }));
      await expect(dismissAnnouncement(key)).resolves.toBeUndefined();
      expect(browser.fetchMock.mock.calls).toEqual([
        [
          `/api/v1/admin/me/announcements/${key}/dismiss`,
          { method: "POST", credentials: "same-origin", cache: "no-store" },
        ],
      ]);
      expect(movesOf(browser), key).toEqual(NO_MOVE);
    }
  });

  it("dismissAnnouncement の失敗は、どれも AdminApiError を投げる（呼ぶ側が捨てる）。401 はログイン画面へ移り、403（停止・未登録）は読み込み直す。404・500・通信の失敗では画面を移さない", async () => {
    for (const [status, code, moved] of [
      [401, "UNAUTHENTICATED", { assign: [["/admin/login?next=%2Fadmin%2Faccount"]], reload: [] }],
      [403, "ADMIN_SUSPENDED", { assign: [], reload: [[]] }],
      [403, "ADMIN_NOT_REGISTERED", { assign: [], reload: [[]] }],
      [404, "NOT_FOUND", NO_MOVE],
      [500, "INTERNAL_ERROR", NO_MOVE],
      [0, "NETWORK_ERROR", NO_MOVE],
    ] as const) {
      const browser = stubBrowser(() => {
        if (status === 0) throw new TypeError("fetch failed");
        return jsonResponse(status, errorBody(code));
      });
      await expect(dismissAnnouncement("ai_training"), code).rejects.toMatchObject({
        name: "AdminApiError",
        status,
        code,
      });
      expect(browser.fetchMock, code).toHaveBeenCalledTimes(1);
      expect(movesOf(browser), code).toEqual(moved);
    }
  });

  it("acceptInvite はパスワードを必ず受け取り、updateMe は受け取らない（落ちるのは型検査。実行では何も確かめない）", () => {
    expectTypeOf<Parameters<typeof acceptInvite>[0]>().toEqualTypeOf<Readonly<typeof invite>>();
    expectTypeOf<keyof Parameters<typeof updateMe>[0]>().toEqualTypeOf<
      "name" | "email" | "reauthIdToken"
    >();
  });
});

describe("M7-compare-14 filenameFromDisposition（11-5 §2.6・§3.8。見出しを読む側）", () => {
  it("日本語・空白・' ( ) * を含む名前で、contentDispositionFor の見出しを filenameFromDisposition で戻すと元の名前", () => {
    for (const filename of [
      pdfFilename("見本 花子", "full"),
      pdfFilename("見本 花子", "restricted"),
      "見本 花子 (O'Brien)*様_診断結果（評価・リスクなし）.pdf",
      "100% 'a' (b)*~!#&+.pdf",
    ]) {
      expect(filenameFromDisposition(contentDispositionFor(filename), "代わり.pdf")).toBe(filename);
    }
  });

  it('filename* が無ければ filename="…"（空でないとき）、どちらも無ければ代わりの名前', () => {
    expect(filenameFromDisposition('attachment; filename="a.pdf"', "b.pdf")).toBe("a.pdf");
    expect(filenameFromDisposition('attachment; filename=""', "b.pdf")).toBe("b.pdf");
    expect(filenameFromDisposition("attachment", "b.pdf")).toBe("b.pdf");
    expect(filenameFromDisposition(null, "b.pdf")).toBe("b.pdf");
  });

  it('filename* を filename="…" より先に読む（並びによらない）。値の前後の空白は除く', () => {
    expect(
      filenameFromDisposition(
        "attachment; filename=\"result.pdf\"; filename*=UTF-8''%E8%A6%8B%E6%9C%AC.pdf",
        "b.pdf",
      ),
    ).toBe("見本.pdf");
    expect(
      filenameFromDisposition(
        "attachment; filename*=UTF-8''a%20b.pdf; filename=\"result.pdf\"",
        "b.pdf",
      ),
    ).toBe("a b.pdf");
    expect(filenameFromDisposition("attachment; filename*=UTF-8'' a.pdf ", "b.pdf")).toBe("a.pdf");
  });

  it('filename* の %xx が壊れている・値が空なら filename="…"、filename="…" も無ければ代わりの名前', () => {
    for (const encoded of ["%E8%A6%8B%ZZ.pdf", "%E8", "", " "]) {
      expect(
        filenameFromDisposition(
          `attachment; filename="result.pdf"; filename*=UTF-8''${encoded}`,
          "b.pdf",
        ),
        encoded,
      ).toBe("result.pdf");
    }
    expect(filenameFromDisposition("attachment; filename*=UTF-8''%ZZ", "b.pdf")).toBe("b.pdf");
  });
});

describe("downloadPdf（11-5 §2.4.4・§3.4・§3.8）", () => {
  /** PDF の応答（見出しは Content-Type と渡したものだけ） */
  const pdfResponse = (headers: Readonly<Record<string, string>> = {}) =>
    new Response(new Uint8Array([37, 80, 68, 70]), {
      status: 200,
      headers: { "Content-Type": "application/pdf", ...headers },
    });

  it("クエリは mode・scope・teamCode の後に画面の状態（fold・sort）。Blob と、見出しの filename* のファイル名を返す", async () => {
    const filename = pdfFilename("見本 花子", "full");
    const { navigate, fetchImpl } = setup(
      pdfResponse({ "Content-Disposition": contentDispositionFor(filename) }),
    );
    const result = await downloadPdf(
      "AbcdefghIJ",
      {
        mode: "full",
        scope: { kind: "team", teamCode: "B" },
        view: { ...DEFAULT_RESULT_VIEW_STATE, folded: ["rs-tr", "rs-rk"], traitSort: "diff" },
        fallbackFilename: "代わり.pdf",
      },
      { fetchImpl, navigate },
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/v1/admin/results/AbcdefghIJ/pdf?mode=full&scope=team&teamCode=B&fold=rs-tr%2Crs-rk&sort=diff",
      expect.objectContaining({ method: "GET" }),
    );
    expect(result.filename).toBe("見本 花子様_診断結果.pdf");
    expect(result.blob.size).toBe(4);
  });

  it("画面の状態の 7 項目は encodeResultViewState の並び（fold は RESULT_SECTION_IDS の順）で、組織全体は teamCode を付けない", async () => {
    const { navigate, fetchImpl } = setup(pdfResponse());
    await downloadPdf(
      "R1",
      {
        mode: "restricted",
        scope: { kind: "organization" },
        view: {
          folded: ["rs-rk", "rs-tr"],
          traitSort: "diff",
          traitHelp: "deliberateness",
          secondOpen: true,
          viewerStyle: "amiable",
          aiTab: "training",
          aiKeinenFlat: true,
        },
        fallbackFilename: "代わり.pdf",
      },
      { fetchImpl, navigate },
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/v1/admin/results/R1/pdf?mode=restricted&scope=organization&fold=rs-tr%2Crs-rk&sort=diff&help=deliberateness&second=1&viewer=amiable&ai=training&kflat=1",
      expect.anything(),
    );
  });

  it("見出しが無ければ fallbackFilename（旧の result-{8 文字}-{mode}.pdf は使わない）。scope なし・既定の画面の状態は mode だけ", async () => {
    const fallbackFilename = pdfFilename("見本 花子", "restricted");
    const { navigate, fetchImpl } = setup(pdfResponse());
    const result = await downloadPdf(
      "R1",
      { mode: "restricted", scope: null, view: DEFAULT_RESULT_VIEW_STATE, fallbackFilename },
      { fetchImpl, navigate },
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/v1/admin/results/R1/pdf?mode=restricted",
      expect.anything(),
    );
    expect(result.filename).toBe("見本 花子様_診断結果（評価・リスクなし）.pdf");
  });

  it("2xx 以外は AdminApiError（status・code・message・details を保つ）。401 はログイン画面へ移る", async () => {
    const params = {
      mode: "full",
      scope: null,
      view: DEFAULT_RESULT_VIEW_STATE,
      fallbackFilename: "代わり.pdf",
    } as const;
    const failed = setup(
      jsonResponse(
        500,
        errorBody("PDF_GENERATION_FAILED", "PDF の生成に失敗しました。再度お試しください", {
          reason: "pagination_failed",
        }),
      ),
    );
    const error = await downloadPdf("R1", params, failed).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AdminApiError);
    expect(error).toMatchObject({
      status: 500,
      code: "PDF_GENERATION_FAILED",
      message: "PDF の生成に失敗しました。再度お試しください",
      details: { reason: "pagination_failed" },
    });
    expect(failed.navigate.toLogin).not.toHaveBeenCalled();

    const unauthenticated = setup(jsonResponse(401, errorBody("UNAUTHENTICATED")));
    await expect(downloadPdf("R1", params, unauthenticated)).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHENTICATED",
    });
    expect(unauthenticated.navigate.toLogin).toHaveBeenCalledTimes(1);
  });
});

describe("updatePerson・fetchUsageLogs（11-2 §3.6・§3.8）", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** グローバルの fetch を差し替え、呼び出しを記録する */
  function stubFetch(res: Response) {
    const fetchMock = vi.fn<(input: string, init: RequestInit) => Promise<Response>>(
      async () => res,
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("updatePerson は ID をエンコードした URL に、渡した patch だけを JSON で PATCH し、応答を返す", async () => {
    const dto = {
      respondentId: "R/1",
      resultIds: ["Res1"],
      teamCode: "C",
      isExcluded: false,
      employment: { status: "employed", hiredOn: null, leftOn: null },
      staffRole: null,
      isVisibleAfterUpdate: true,
      updatedAt: "2026-11-10T00:00:00.000Z",
    };
    const fetchMock = stubFetch(jsonResponse(200, dto));
    await expect(updatePerson("R/1", { teamCode: "C" })).resolves.toEqual(dto);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/admin/respondents/R%2F1");
    expect(init).toMatchObject({ method: "PATCH", body: '{"teamCode":"C"}' });

    const second = stubFetch(jsonResponse(200, dto));
    const employment = { status: "left", hiredOn: "2025-04-01", leftOn: "2026-10-31" } as const;
    await updatePerson("R1", { employment, staffRole: "leader" });
    expect(JSON.parse(second.mock.calls[0]![1].body as string)).toEqual({
      employment,
      staffRole: "leader",
    });
  });

  it("updatePerson の 404 は AdminApiError（code と message を保つ）", async () => {
    stubFetch(jsonResponse(404, errorBody("RESPONDENT_NOT_FOUND", "受検者が見つかりません")));
    await expect(updatePerson("R1", { isExcluded: true })).rejects.toMatchObject({
      status: 404,
      code: "RESPONDENT_NOT_FOUND",
      message: "受検者が見つかりません",
    });
  });

  it("fetchUsageLogs はクエリなしの GET で { items, total } を返す", async () => {
    const body = { items: [], total: 0 };
    const fetchMock = stubFetch(jsonResponse(200, body));
    await expect(fetchUsageLogs()).resolves.toEqual(body);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/admin/usage-logs");
    expect(init).toMatchObject({ method: "GET" });
    expect(init).not.toHaveProperty("body");
  });
});

describe("requestAiKind・fetchAiKind（11-6 §3.4）", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(res: () => Response) {
    const fetchMock = vi.fn<(input: string, init: RequestInit) => Promise<Response>>(async () =>
      res(),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  const recruitment = {
    resultId: "R/1",
    kind: "recruitment",
    status: "completed",
    startedAt: null,
    error: null,
    enabled: true,
    latest: null,
  };

  /** 育成・定着の要求の本文（11-6 §3.4 の形。8 項目のコード） */
  const trainingBody = {
    context: {
      tenure: "year_2",
      evaluation: "meets",
      expectedRole: "trainer",
      recentState: "low_energy",
      relationship: "specific_mismatch",
      wish: "skill_up",
      changeSinceJoining: "unchanged",
      concern: "few_reports",
    },
  };

  it("POST・GET を種類のパス …/ai-analysis/{kind} に送り、ID はエンコードする。本文を渡さない POST（採用向け）と GET に本文も Content-Type も無い", async () => {
    const fetchMock = stubFetch(() => jsonResponse(200, recruitment));
    await expect(requestAiKind("R/1", "recruitment")).resolves.toEqual(recruitment);
    await expect(fetchAiKind("R/1", "recruitment")).resolves.toEqual(recruitment);
    await fetchAiKind("R1", "training");
    await fetchAiKind("R1", "longitudinal");
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
      ["/api/v1/admin/results/R%2F1/ai-analysis/recruitment", "POST"],
      ["/api/v1/admin/results/R%2F1/ai-analysis/recruitment", "GET"],
      ["/api/v1/admin/results/R1/ai-analysis/training", "GET"],
      ["/api/v1/admin/results/R1/ai-analysis/longitudinal", "GET"],
    ]);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init).not.toHaveProperty("body");
      expect(init).not.toHaveProperty("headers");
    }
  });

  it("本文を渡すと、その本文を JSON で POST する（育成・定着の { context: 8 項目のコード }。Content-Type は application/json）", async () => {
    const training = {
      resultId: "R/1",
      kind: "training",
      status: "completed",
      startedAt: null,
      error: null,
      enabled: true,
      context: trainingBody.context,
      latest: null,
    };
    const fetchMock = stubFetch(() => jsonResponse(200, training));
    await expect(requestAiKind("R/1", "training", trainingBody)).resolves.toEqual(training);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/admin/results/R%2F1/ai-analysis/training");
    expect(init).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
    });
    expect(JSON.parse(init.body as string)).toEqual(trainingBody);
  });

  it("経年比較は本文 { previousResultId }（確認画面に出している前回の結果の ID。11-6 §3.4）を JSON で POST し、経年比較の応答を返す", async () => {
    const longitudinal = {
      resultId: "R/1",
      kind: "longitudinal",
      status: "completed",
      startedAt: null,
      error: null,
      enabled: true,
      latest: null,
    };
    const fetchMock = stubFetch(() => jsonResponse(200, longitudinal));
    await expect(
      requestAiKind("R/1", "longitudinal", { previousResultId: "Prev1" }),
    ).resolves.toEqual(longitudinal);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/admin/results/R%2F1/ai-analysis/longitudinal");
    expect(init).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
    });
    expect(init.body).toBe('{"previousResultId":"Prev1"}');
  });

  it("経年比較の前提の 409 LONGITUDINAL_*（前回なし・前回が変わった・受験日の前後。11-6 §3.4）は AdminApiError（status・code・message を保つ）で返す", async () => {
    for (const [code, message] of [
      [
        "LONGITUDINAL_PREVIOUS_REQUIRED",
        "前回の受験が見つかりません。ページを再読み込みしてください",
      ],
      ["LONGITUDINAL_PAIR_CHANGED", "比較する受験が変わりました。ページを再読み込みしてください"],
      [
        "LONGITUDINAL_ORDER_INVALID",
        "前回の受験日が、今回より後になっています。組み合わせを選び直してください",
      ],
    ] as const) {
      stubFetch(() => jsonResponse(409, errorBody(code, message)));
      const error = await requestAiKind("R1", "longitudinal", { previousResultId: "Prev1" }).catch(
        (e: unknown) => e,
      );
      expect(error, code).toBeInstanceOf(AdminApiError);
      expect(error, code).toMatchObject({ status: 409, code, message, details: {} });
    }
  });

  it("GET は中断の signal を渡す", async () => {
    const fetchMock = stubFetch(() => jsonResponse(200, recruitment));
    const controller = new AbortController();
    await fetchAiKind("R1", "recruitment", controller.signal);
    expect(fetchMock.mock.calls[0]![1].signal).toBe(controller.signal);
  });

  it("2xx 以外は AdminApiError（status・code・message・details を保つ）", async () => {
    stubFetch(() =>
      jsonResponse(
        502,
        errorBody("AI_GENERATION_FAILED", "AI 解説の生成に失敗しました。再度お試しください", {
          reason: "invalid_json",
        }),
      ),
    );
    const error = await requestAiKind("R1", "recruitment").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AdminApiError);
    expect(error).toMatchObject({
      status: 502,
      code: "AI_GENERATION_FAILED",
      message: "AI 解説の生成に失敗しました。再度お試しください",
      details: { reason: "invalid_json" },
    });
    stubFetch(() => jsonResponse(503, errorBody("AI_KIND_DISABLED", "この AI 解説は準備中です")));
    await expect(requestAiKind("R1", "training", trainingBody)).rejects.toMatchObject({
      status: 503,
      code: "AI_KIND_DISABLED",
      message: "この AI 解説は準備中です",
    });
    stubFetch(() =>
      jsonResponse(
        422,
        errorBody("VALIDATION_ERROR", "入力内容に誤りがあります", {
          issues: [{ path: "context.tenure", message: "Invalid option" }],
        }),
      ),
    );
    await expect(requestAiKind("R1", "training", { context: {} })).rejects.toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
      details: { issues: [{ path: "context.tenure", message: "Invalid option" }] },
    });
  });
});

describe("M7-keinen-14 fetchLongitudinalCandidates・linkLongitudinal（11-7 §3.5.2・§3.5.3・§3.9）", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(res: () => Response) {
    const fetchMock = vi.fn<(input: string, init: RequestInit) => Promise<Response>>(async () =>
      res(),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  const candidates = {
    resultId: "R/1",
    current: { name: "見本 花子", submittedAt: "2026-10-04T05:30:00.000Z" },
    candidates: [
      {
        resultId: "Old1",
        name: "見本 花子",
        submittedAt: "2025-09-12T01:00:00.000Z",
        later: false,
        sameName: true,
      },
    ],
  };

  it("fetchLongitudinalCandidates は ID をエンコードした …/longitudinal/candidates に本文なしの GET を送り、中断の signal を渡す", async () => {
    const fetchMock = stubFetch(() => jsonResponse(200, candidates));
    const controller = new AbortController();
    await expect(
      fetchLongitudinalCandidates("R/1", { signal: controller.signal }),
    ).resolves.toEqual(candidates);
    await fetchLongitudinalCandidates("R1");
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
      ["/api/v1/admin/results/R%2F1/longitudinal/candidates", "GET"],
      ["/api/v1/admin/results/R1/longitudinal/candidates", "GET"],
    ]);
    expect(fetchMock.mock.calls[0]![1].signal).toBe(controller.signal);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init).not.toHaveProperty("body");
      expect(init).not.toHaveProperty("headers");
    }
  });

  it("linkLongitudinal は …/longitudinal/link に本文 { otherResultId } を JSON で POST し、経年比較の応答を返す", async () => {
    const response = { resultId: "R/1", kind: "longitudinal", status: "not_generated" };
    const fetchMock = stubFetch(() => jsonResponse(200, response));
    await expect(linkLongitudinal("R/1", "Old1")).resolves.toEqual(response);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/admin/results/R%2F1/longitudinal/link");
    expect(init).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
    });
    expect(init.body).toBe('{"otherResultId":"Old1"}');
  });

  it("2xx 以外は AdminApiError（status・code・message・details を保つ）。通信の失敗は status 0・NETWORK_ERROR", async () => {
    stubFetch(() =>
      jsonResponse(
        409,
        errorBody(
          "LONGITUDINAL_LINK_CONFLICT",
          "この受験は、すでに別の受験と組み合わされています。選び直してください。",
          { reason: "already_linked" },
        ),
      ),
    );
    const error = await linkLongitudinal("R1", "Old1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AdminApiError);
    expect(error).toMatchObject({
      status: 409,
      code: "LONGITUDINAL_LINK_CONFLICT",
      message: "この受験は、すでに別の受験と組み合わされています。選び直してください。",
      details: { reason: "already_linked" },
    });
    stubFetch(() => jsonResponse(404, errorBody("RESULT_NOT_FOUND", "診断結果が見つかりません")));
    await expect(fetchLongitudinalCandidates("R1")).rejects.toMatchObject({
      status: 404,
      code: "RESULT_NOT_FOUND",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await expect(linkLongitudinal("R1", "Old1")).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
    });
  });
});

describe("fetchSimilarity（11-5 §3.3・§3.8）", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  type FetchMock = (input: string, init: RequestInit) => Promise<Response>;
  /** グローバルの fetch と、画面を移す window.location を差し替え、呼び出しを記録する（結果詳細の画面にいるとする） */
  function stubBrowser(respond: FetchMock) {
    const fetchMock = vi.fn<FetchMock>(respond);
    const location = {
      pathname: "/admin/results/R1",
      search: "?scope=organization",
      assign: vi.fn(),
      reload: vi.fn(),
    };
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", { location });
    return { fetchMock, location };
  }

  const similarity = {
    resultId: "R/1",
    subject: { name: "見本 花子", traits: { cooperativeness: 11.5 } },
    candidates: [
      {
        resultId: "Other1",
        name: "見本 太郎",
        traits: { cooperativeness: 6.5 },
        distance: 12.24744871391589,
      },
    ],
    computedAt: "2026-11-05T02:10:00.000Z",
  };

  it("ID をエンコードした …/similarity に、クエリも本文も Content-Type も無い GET を送り、中断の signal を渡して、応答をそのまま返す", async () => {
    const { fetchMock } = stubBrowser(async () => jsonResponse(200, similarity));
    const controller = new AbortController();
    await expect(fetchSimilarity("R/1", controller.signal)).resolves.toEqual(similarity);
    await fetchSimilarity("R1");
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
      ["/api/v1/admin/results/R%2F1/similarity", "GET"],
      ["/api/v1/admin/results/R1/similarity", "GET"],
    ]);
    expect(fetchMock.mock.calls[0]![1].signal).toBe(controller.signal);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init).toMatchObject({ credentials: "same-origin", cache: "no-store" });
      expect(init).not.toHaveProperty("body");
      expect(init).not.toHaveProperty("headers");
    }
  });

  it("2xx 以外は AdminApiError（status・code・message を保つ）。401 はログイン画面へ移り、403 の停止は読み込み直す。通信の失敗は status 0・NETWORK_ERROR", async () => {
    const missing = stubBrowser(async () =>
      jsonResponse(404, errorBody("RESULT_NOT_FOUND", "診断結果が見つかりません")),
    );
    const error = await fetchSimilarity("R1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AdminApiError);
    expect(error).toMatchObject({
      status: 404,
      code: "RESULT_NOT_FOUND",
      message: "診断結果が見つかりません",
    });
    expect(missing.location.assign).not.toHaveBeenCalled();
    expect(missing.location.reload).not.toHaveBeenCalled();

    const signedOut = stubBrowser(async () => jsonResponse(401, errorBody("UNAUTHENTICATED")));
    await expect(fetchSimilarity("R1")).rejects.toMatchObject({
      name: "AdminApiError",
      status: 401,
    });
    expect(signedOut.location.assign.mock.calls).toEqual([
      ["/admin/login?next=%2Fadmin%2Fresults%2FR1%3Fscope%3Dorganization"],
    ]);

    const suspended = stubBrowser(async () => jsonResponse(403, errorBody("ADMIN_SUSPENDED")));
    await expect(fetchSimilarity("R1")).rejects.toMatchObject({
      name: "AdminApiError",
      status: 403,
    });
    expect(suspended.location.reload).toHaveBeenCalledTimes(1);

    stubBrowser(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(fetchSimilarity("R1")).rejects.toMatchObject({
      name: "AdminApiError",
      status: 0,
      code: "NETWORK_ERROR",
    });
  });

  it("signal で取り消すと、応答を待つ間でも本文を読む間でも、AdminApiError でなく取り消しの例外（AbortError）のまま投げる", async () => {
    const failureOf = (signal: AbortSignal): Promise<unknown> =>
      fetchSimilarity("R1", signal).then(
        () => expect.unreachable(),
        (error: unknown) => error,
      );
    // 応答を待つ間
    const waiting = new AbortController();
    const { fetchMock } = stubBrowser(
      (_, { signal }) =>
        new Promise((_resolve, reject) => {
          signal!.addEventListener("abort", () => reject(signal!.reason));
        }),
    );
    const pending = failureOf(waiting.signal);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    waiting.abort();
    expect(await pending).toBe(waiting.signal.reason);

    // 本文を読む間（200 の見出しは届き、最初の断片を読んだところで中断する）
    const reading = new AbortController();
    const body = new ReadableStream({
      start: (stream) => stream.enqueue(new TextEncoder().encode('{"resultId":')),
      pull: (stream) => {
        reading.abort();
        stream.error(reading.signal.reason);
      },
    });
    stubBrowser(async () => new Response(body, { status: 200 }));
    expect(await failureOf(reading.signal)).toBe(reading.signal.reason);

    for (const { signal } of [waiting, reading]) {
      expect(signal.reason).toMatchObject({ name: "AbortError" });
    }
  });
});
