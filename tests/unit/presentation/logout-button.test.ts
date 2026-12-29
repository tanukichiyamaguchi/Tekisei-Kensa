// （ID なし）「ログアウト」（LogoutButton。11-8 §2.9.9。アカウント画面と利用停止の表示が使う）を押したときの順: セッションを消す要求の応答を
// 待ってから、クエリの無いログイン画面へ、ページの読み込みで移る。応答の前に移ると、まだ有効なセッションでログイン画面を開くので、サーバが
// /admin へ移してしまうことがある。画面の中の移動（router.push）では、ブラウザの「戻る」で、前の人の画面がそのまま出る（E2E の E-10）。
// 失敗では、ログインしたままなので、移らずに知らせる（どの応答が失敗かは、logout の admin-api.test.ts。通知が見えて、出ている間にもう一度押せる
// ことは、E2E の account.spec.ts）。HTML は account-components.test.ts と admin-shell.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as AdminApiModule from "@/lib/utils/admin-api";

import { click, heldRequest, onlyElement, withLiveComponents } from "./live-component";

/** 画面を移した・通知を消した・通知を出した順 */
const log: unknown[][] = [];
const logout = vi.fn<() => Promise<void>>();
const toast = {
  show: (...args: unknown[]) => void log.push(["通知", ...args]),
  clear: () => void log.push(["通知を消す"]),
};
const MOCKS = {
  "@/lib/utils/admin-api": async () => ({
    ...(await vi.importActual<typeof AdminApiModule>("@/lib/utils/admin-api")),
    logout,
  }),
  "@/components/ui/Toast": () => ({ useToast: () => toast }),
};
const NETWORK_TEXT = "通信に失敗しました。ネットワーク接続を確認して再度お試しください"; // T-33

beforeEach(() => {
  log.length = 0;
  logout.mockReset();
  vi.stubGlobal("window", {
    location: { assign: (url: string) => void log.push(["移る", url]) },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("（ID なし）「ログアウト」（LogoutButton。11-8 §2.9.9）を押したとき", () => {
  /** 押したボタンの focus()（通知に渡ったボタンが、押したボタンかを見分ける） */
  const focus = () => undefined;
  /** ボタンを mount して、run に渡す（button は今の描画のもの、press は応答を待つ要求を 1 つ用意して押す） */
  const withButton = (
    run: (
      button: () => ReturnType<typeof onlyElement>,
      press: () => ReturnType<typeof heldRequest<undefined>>,
    ) => Promise<void>,
  ) =>
    withLiveComponents(
      () => import("@/components/admin/LogoutButton"),
      ({ LogoutButton: Button }, mount) => {
        const component = mount(Button, { className: "acc-logout" });
        const button = () => onlyElement(component.tree(), "button");
        return run(button, () => {
          const request = heldRequest<undefined>();
          logout.mockReturnValueOnce(request.answered);
          click(button(), focus);
          return request;
        });
      },
      MOCKS,
    );

  it("応答を待つ間は移らず、押せない形になって、もう一度押しても送らない。応答のあとに 1 回だけ、/admin/login（クエリなし）へページの読み込みで移る。移る間も押せない", async () => {
    await withButton(async (button, press) => {
      expect(button().props["aria-disabled"]).toBeUndefined();
      const request = press();
      expect(button().props["aria-disabled"]).toBe("true");
      click(button());
      expect(log).toEqual([["通知を消す"]]);
      await request.succeed(undefined);
      expect(log).toEqual([["通知を消す"], ["移る", "/admin/login"]]);
      expect(button().props["aria-disabled"]).toBe("true");
      expect(logout).toHaveBeenCalledTimes(1);
    });
  });

  it("失敗したら（通信の失敗・失敗の応答・読めない応答）、移らずに、その文をエラーの通知で出し（押したボタンに重ならないように、ボタンを渡す）、また押せる。もう一度押すと、前の通知を消してから送り、済めばログイン画面へ移る", async () => {
    await withButton(async (button, press) => {
      const { AdminApiError } = await import("@/lib/utils/admin-api");
      for (const [error, text] of [
        [new AdminApiError(0, "NETWORK_ERROR", NETWORK_TEXT), NETWORK_TEXT],
        [new AdminApiError(502, "INTERNAL_ERROR", "失敗の応答の文"), "失敗の応答の文"],
        [new AdminApiError(429, "RATE_LIMITED", "混んでいるときの文"), "混んでいるときの文"],
        [new SyntaxError("Unexpected token '<'"), NETWORK_TEXT],
      ] as const) {
        await press().fail(error);
        expect(log.splice(0), text).toEqual([
          ["通知を消す"],
          ["通知", text, { kind: "error", avoid: { focus } }],
        ]);
        expect(button().props["aria-disabled"], text).toBeUndefined();
      }

      await press().succeed(undefined);
      expect(log).toEqual([["通知を消す"], ["移る", "/admin/login"]]);
      expect(logout).toHaveBeenCalledTimes(5);
    });
  });

  it("Enter を押し続けたときの自動の繰り返し（repeat）では、押したことにしない（失敗するとまたすぐ押せるので、失敗が続くと、離すまで要求と通知をくり返す）。1 回目の Enter と、ほかのキーは止めない", async () => {
    await withButton((button) => {
      /** キーを押し下げ、ブラウザの既定の動き（ボタンを押したことにする）を止めたかを返す */
      const keyDown = (key: string, repeat: boolean): boolean => {
        const preventDefault = vi.fn();
        (button().props.onKeyDown as (event: object) => void)({ key, repeat, preventDefault });
        return preventDefault.mock.calls.length > 0;
      };
      expect(keyDown("Enter", true)).toBe(true);
      expect(keyDown("Enter", false)).toBe(false);
      for (const key of [" ", "Tab"]) expect(keyDown(key, true), key).toBe(false);
      return Promise.resolve();
    });
  });
});
