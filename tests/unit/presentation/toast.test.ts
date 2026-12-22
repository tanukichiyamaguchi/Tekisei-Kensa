// 通知の部品（components/ui/Toast.tsx。11-2 §2.20）の、出ている通知を消す clear（ID なし。11-8 §2.11〜§2.13 の画面が、もう一度送り始めるときに
// 呼ぶ）と、画面のキーボードで隠れる分だけ上げること（ID なし）。出す・置き換える・時間がたつと消えるところは、clear と組み合わせる分だけを
// 見る（画面での見え方と時間は E2E）
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { elementsIn, onlyElement, propsWith, withLiveComponents } from "./live-component";

describe("（ID なし）通知の clear（ToastProvider。11-2 §2.20）", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("出ている通知をすぐに消す（無ければ何もしない）。消した通知の残りの時間は、そのあとに出した通知を消さない", async () => {
    await withLiveComponents(
      () => import("@/components/ui/Toast"),
      ({ ToastProvider: Provider }, mount) => {
        const provider = mount(Provider, { children: null });
        const { show, clear } = propsWith(provider.tree(), "value").value as {
          readonly show: (message: string, kind?: "error") => void;
          readonly clear: () => void;
        };
        /** 出ている通知の role と文 */
        const shown = () =>
          elementsIn(provider.tree())
            .filter(({ props }) => "role" in props)
            .map(({ props }) => [props.role, (props.children as ReactNode[]).at(-1)]);
        clear();
        expect(shown()).toEqual([]);
        show("失敗しました", "error"); // 6 秒
        expect(shown()).toEqual([["alert", "失敗しました"]]);
        vi.advanceTimersByTime(5_000);
        clear();
        expect(shown()).toEqual([]);

        show("完了しました"); // 2.2 秒
        vi.advanceTimersByTime(2_199);
        expect(shown()).toEqual([["status", "完了しました"]]);
        vi.advanceTimersByTime(1);
        expect(shown()).toEqual([]);
      },
    );
  });
});

describe("（ID なし）通知を画面のキーボードの上に出す（ToastProvider。11-2 §2.20）", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** 高さ 844px の画面の、下端から 28px に置いた通知の領域と、見えている範囲（visualViewport）。領域に付いた margin-bottom を返す */
  async function withToast(
    visible: object | undefined,
    run: (api: {
      readonly show: (message: string, options?: { durationMs: number }) => void;
      /** 描き直してから、領域に付いている margin-bottom */
      readonly lift: () => string;
    }) => void,
  ) {
    vi.stubGlobal("visualViewport", visible);
    vi.stubGlobal("getComputedStyle", () => ({ bottom: "28px" }));
    const region = {
      style: { marginBottom: "" },
      getBoundingClientRect: () => ({
        bottom: 844 - 28 - (Number.parseFloat(region.style.marginBottom) || 0),
      }),
    };
    await withLiveComponents(
      () => import("@/components/ui/Toast"),
      ({ ToastProvider: Provider }, mount) => {
        const provider = mount(
          Provider,
          { children: null },
          {
            attach: (tree) => {
              (onlyElement(tree, "div").props.ref as { current: unknown }).current = region;
            },
          },
        );
        const { show } = propsWith(provider.tree(), "value").value as Parameters<typeof run>[0];
        run({
          show,
          lift: () => {
            provider.tree();
            return region.style.marginBottom;
          },
        });
        provider.unmount();
      },
    );
  }

  it("出ている間、見えている範囲の下端から 28px になるように上げ、範囲が変わると合わせ直す。隠れていなければ、CSS の位置のまま", async () => {
    const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 508 });
    /** 見えている範囲を変える（event は、ブラウザが知らせる出来事） */
    const see = (offsetTop: number, height: number, event: "resize" | "scroll") => {
      Object.assign(viewport, { offsetTop, height });
      viewport.dispatchEvent(new Event(event));
    };
    await withToast(viewport, ({ show, lift }) => {
      show("失敗しました"); // キーボードが出ている（下の 336px が隠れている）ときは、初めから上げて出す
      expect(lift()).toBe("336px");
      see(100, 508, "scroll"); // 見えている範囲が下へ動いた
      expect(lift()).toBe("236px");
      see(0, 844, "resize"); // キーボードを閉じた
      expect(lift()).toBe("");
      see(0, 508, "resize"); // もう一度キーボードが出た
      expect(lift()).toBe("336px");
    });
  });

  it("visualViewport の無い古いブラウザでは、CSS の位置のまま出す", async () => {
    await withToast(undefined, ({ show, lift }) => {
      show("失敗しました");
      expect(lift()).toBe("");
    });
  });
});
