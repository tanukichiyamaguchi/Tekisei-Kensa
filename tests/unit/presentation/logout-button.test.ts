// （ID なし）「ログアウト」（LogoutButton。11-8 §2.9.9。アカウント画面と利用停止の表示が使う）を押したときの順: セッションを消す要求の応答を
// 待ってから、クエリの無いログイン画面へ、ページの読み込みで移る。応答の前に移ると、まだ有効なセッションでログイン画面を開くので、サーバが
// /admin へ移してしまうことがある。画面の中の移動（router.push）では、ブラウザの「戻る」で、前の人の画面がそのまま出る（E2E の E-10）。HTML は
// account-components.test.ts と admin-shell.test.ts
import { afterEach, describe, expect, it, vi } from "vitest";

import { click, heldRequest, onlyElement, withLiveComponents } from "./live-component";

afterEach(() => vi.unstubAllGlobals());

describe("（ID なし）「ログアウト」（LogoutButton。11-8 §2.9.9）を押したとき", () => {
  it("応答を待つ間は移らず、押せない形になって、もう一度押しても送らない。応答のあとに 1 回だけ、/admin/login（クエリなし）へページの読み込みで移る。移る間も押せない", async () => {
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    const logout = vi.fn<() => Promise<void>>();
    await withLiveComponents(
      () => import("@/components/admin/LogoutButton"),
      async ({ LogoutButton: Button }, mount) => {
        const component = mount(Button, { className: "acc-logout" });
        const button = () => onlyElement(component.tree(), "button");
        expect(button().props["aria-disabled"]).toBeUndefined();
        const request = heldRequest<undefined>();
        logout.mockReturnValueOnce(request.answered);
        click(button());
        expect(button().props["aria-disabled"]).toBe("true");
        click(button());
        expect(assign).not.toHaveBeenCalled();
        await request.succeed(undefined);
        expect(assign.mock.calls).toEqual([["/admin/login"]]);
        expect(button().props["aria-disabled"]).toBe("true");
        expect(logout).toHaveBeenCalledTimes(1);
      },
      { "@/lib/utils/admin-api": () => ({ logout }) },
    );
  });
});
