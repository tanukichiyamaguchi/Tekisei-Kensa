// （ID なし）「ログアウト」（LogoutButton。11-8 §2.9.9。アカウント画面と利用停止の表示が使う）を押したときの順: セッションを消す要求の応答を
// 待ってから、クエリの無いログイン画面へ、ページの読み込みで移る。応答の前に移ると、まだ有効なセッションでログイン画面を開くので、サーバが
// /admin へ移してしまうことがある。画面の中の移動（router.push）では、ブラウザの「戻る」で、前の人の画面がそのまま出る（E2E の E-10）。
// 通信の失敗では、ログインしたままなので、移らずに知らせる（通知が見えることは E2E の account.spec.ts）。HTML は account-components.test.ts と
// admin-shell.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { click, heldRequest, onlyElement, withLiveComponents } from "./live-component";

/** 画面を移した・通知を消した・通知を出した順 */
const log: unknown[][] = [];
const logout = vi.fn<() => Promise<boolean>>();
const toast = {
  show: (...args: unknown[]) => void log.push(["通知", ...args]),
  clear: () => void log.push(["通知を消す"]),
};
const MOCKS = {
  "@/lib/utils/admin-api": () => ({ logout }),
  "@/components/ui/Toast": () => ({ useToast: () => toast }),
};

beforeEach(() => {
  log.length = 0;
  logout.mockReset();
  vi.stubGlobal("window", {
    location: { assign: (url: string) => void log.push(["移る", url]) },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("（ID なし）「ログアウト」（LogoutButton。11-8 §2.9.9）を押したとき", () => {
  /** ボタンを mount して、run に渡す（button は今の描画のもの、press は応答を待つ要求を 1 つ用意して押す） */
  const withButton = (
    run: (
      button: () => ReturnType<typeof onlyElement>,
      press: () => ReturnType<typeof heldRequest<boolean>>,
    ) => Promise<void>,
  ) =>
    withLiveComponents(
      () => import("@/components/admin/LogoutButton"),
      ({ LogoutButton: Button }, mount) => {
        const component = mount(Button, { className: "acc-logout" });
        const button = () => onlyElement(component.tree(), "button");
        return run(button, () => {
          const request = heldRequest<boolean>();
          logout.mockReturnValueOnce(request.answered);
          click(button());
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
      await request.succeed(true);
      expect(log).toEqual([["通知を消す"], ["移る", "/admin/login"]]);
      expect(button().props["aria-disabled"]).toBe("true");
      expect(logout).toHaveBeenCalledTimes(1);
    });
  });

  it("要求が届かなかったら、移らずにエラーの通知（T-33）を出して、また押せる。もう一度押すと、前の通知を消してから送り、届けばログイン画面へ移る", async () => {
    await withButton(async (button, press) => {
      await press().succeed(false);
      expect(log.splice(0)).toEqual([
        ["通知を消す"],
        ["通知", "通信に失敗しました。ネットワーク接続を確認して再度お試しください", "error"],
      ]);
      expect(button().props["aria-disabled"]).toBeUndefined();

      await press().succeed(true);
      expect(log).toEqual([["通知を消す"], ["移る", "/admin/login"]]);
      expect(logout).toHaveBeenCalledTimes(2);
    });
  });
});
