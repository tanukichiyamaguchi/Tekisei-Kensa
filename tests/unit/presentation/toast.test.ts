// 通知の部品（components/ui/Toast.tsx。11-2 §2.20）の、出ている通知を消す clear（ID なし。11-8 §2.11〜§2.13 の画面が、もう一度送り始めるときに
// 呼ぶ）と、位置（ID なし。画面のキーボードで隠れる分だけ上げること、渡した要素（avoid）に重なるときに、そのすぐ上に出すこと）。出す・置き換える・
// 時間がたつと消えるところは、clear と組み合わせる分だけを見る（画面での見え方と時間は E2E）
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

describe("（ID なし）通知の位置（ToastProvider。11-2 §2.20）", () => {
  afterEach(() => vi.unstubAllGlobals());

  interface ShowOptions {
    readonly avoid?: Element;
  }

  /**
   * 幅 390px・高さ 844px の画面の、下端から 28px に置いた通知の領域（2 行の文。左右 16px、754px から 816px まで）と、見えている範囲
   * （visualViewport）。領域は、付いた margin-bottom の分だけ上がる
   */
  async function withToast(
    visible: object | undefined,
    run: (api: {
      readonly show: (message: string, options?: ShowOptions) => void;
      readonly clear: () => void;
      /** 描き直してから、領域に付いている margin-bottom */
      readonly lift: () => string;
      /** ページの出来事（画面の大きさが変わった・スクロールした） */
      readonly page: EventTarget;
    }) => void,
  ) {
    const page = new EventTarget();
    vi.stubGlobal("window", page);
    vi.stubGlobal("visualViewport", visible);
    vi.stubGlobal("getComputedStyle", () => ({ bottom: "28px" }));
    const region = {
      style: { marginBottom: "" },
      getBoundingClientRect: () => {
        const bottom = 844 - 28 - (Number.parseFloat(region.style.marginBottom) || 0);
        return { left: 16, right: 374, top: bottom - 62, bottom };
      },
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
        const { show, clear } = propsWith(provider.tree(), "value").value as Pick<
          Parameters<typeof run>[0],
          "show" | "clear"
        >;
        run({
          show,
          clear,
          lift: () => {
            provider.tree();
            return region.style.marginBottom;
          },
          page,
        });
        provider.unmount();
      },
    );
  }
  /** 見えている範囲と、それを変える関数（event は、ブラウザが知らせる出来事） */
  function visibleArea(offsetTop: number, height: number) {
    const viewport = Object.assign(new EventTarget(), { offsetTop, height });
    const see = (nextTop: number, nextHeight: number, event: "resize" | "scroll" = "resize") => {
      Object.assign(viewport, { offsetTop: nextTop, height: nextHeight });
      viewport.dispatchEvent(new Event(event));
    };
    return { viewport, see };
  }
  /** 上の端が top のボタン（幅 150px・高さ 45px。左の端は、省くと画面の中央の 120px）と、動かす関数 */
  function buttonAt(top: number, left = 120) {
    let at = { top, left };
    const button = {
      getBoundingClientRect: () => ({ ...at, right: at.left + 150, bottom: at.top + 45 }),
    };
    return {
      button: button as Element,
      moveTo: (nextTop: number, nextLeft = left) => {
        at = { top: nextTop, left: nextLeft };
      },
    };
  }

  it("画面のキーボード: 出ている間、見えている範囲の下端から 28px になるように上げ、範囲が変わると合わせ直す。隠れていなければ、CSS の位置のまま", async () => {
    const { viewport, see } = visibleArea(0, 508);
    await withToast(viewport, ({ show, lift }) => {
      show("失敗しました"); // キーボードが出ている（下の 336px が隠れている）ときは、初めから上げて出す
      expect(lift()).toBe("336px");
      see(100, 508, "scroll"); // 見えている範囲が下へ動いた
      expect(lift()).toBe("236px");
      see(0, 844); // キーボードを閉じた
      expect(lift()).toBe("");
      see(0, 508); // もう一度キーボードが出た
      expect(lift()).toBe("336px");
    });
  });

  it("visualViewport の無い古いブラウザでは、CSS の位置のまま出す。渡した要素は、よける", async () => {
    await withToast(undefined, ({ show, lift }) => {
      show("失敗しました");
      expect(lift()).toBe("");
      show("失敗しました", { avoid: buttonAt(783).button });
      expect(lift()).toBe("45px");
    });
  });

  it("渡した要素に重なるときだけ、その上（12px 空ける）まで上げる。重ならない（接するだけ・上・下・横）ときは、CSS の位置のまま", async () => {
    await withToast(visibleArea(0, 844).viewport, ({ show, lift }) => {
      for (const [where, { button }, expected] of [
        ["アカウント画面の「ログアウト」（下の端から 16px）", buttonAt(783), "45px"],
        ["位置に端数があるときは、広いほうに丸める", buttonAt(783.4), "45px"],
        ["通知の下の端に 1px だけ重なる", buttonAt(815), "13px"],
        ["通知の上の端に 1px だけ重なる", buttonAt(710), "118px"],
        ["通知のすぐ下に接する", buttonAt(816), ""],
        ["通知のすぐ上に接する", buttonAt(709), ""],
        ["離れて上にある", buttonAt(300), ""],
        ["通知の左に接する", buttonAt(783, 16 - 150), ""],
        ["通知の右に接する", buttonAt(783, 374), ""],
      ] as const) {
        show("失敗しました", { avoid: button });
        expect(lift(), where).toBe(expected);
      }
      // 渡さなければ、下に何があっても動かない（前の通知の分も残らない）
      show("失敗しました", { avoid: buttonAt(783).button });
      expect(lift()).toBe("45px");
      show("保存しました");
      expect(lift()).toBe("");
    });
  });

  it("キーボードと要素の両方: キーボードの上に出した位置で要素に重なるときだけ、さらに要素の上まで上げる", async () => {
    const { viewport, see } = visibleArea(0, 508);
    const { button, moveTo } = buttonAt(783);
    await withToast(viewport, ({ show, lift, page }) => {
      show("失敗しました", { avoid: button }); // ボタンはキーボードの下
      expect(lift()).toBe("336px"); // 通知は 418px から 480px まで
      moveTo(440);
      page.dispatchEvent(new Event("scroll"));
      expect(lift()).toBe("388px"); // 816 − 440 + 12。通知の下の端は 428px
      see(0, 844); // キーボードを閉じた（ボタンは、ふだんの位置の通知に重ならない）
      expect(lift()).toBe("");
    });
  });

  it("上げると見えている範囲の上に出るほど低い画面では、要素に重なっても上げない（キーボードの分だけ上げる）", async () => {
    const { viewport, see } = visibleArea(0, 130); // 通知は 40px から 102px まで
    const { button, moveTo } = buttonAt(73);
    await withToast(viewport, ({ show, lift, page }) => {
      show("失敗しました", { avoid: button });
      expect(lift()).toBe("714px"); // 上げると、上の端が −1px
      moveTo(74);
      page.dispatchEvent(new Event("scroll"));
      expect(lift()).toBe("754px"); // 上げても、上の端が 0px
      see(10, 130); // 見えている範囲の上の端が 10px。上げると、その上に出る
      expect(lift()).toBe("704px");
    });
  });

  it("要素をよけている間、ページや中の部品のスクロールで要素が動いたとき・画面の大きさが変わったときに、位置を決め直す。通知が消えたら、やめる", async () => {
    const { button, moveTo } = buttonAt(783);
    await withToast(visibleArea(0, 844).viewport, ({ show, clear, lift, page }) => {
      const added = vi.spyOn(page, "addEventListener");
      show("保存しました");
      lift();
      expect(added).not.toHaveBeenCalled(); // よける要素が無い通知は、ページのスクロールを見ない

      show("失敗しました", { avoid: button });
      expect(lift()).toBe("45px");
      // 中の部品のスクロールは、上へ伝わらないので、捕捉で受ける
      expect(added.mock.calls.map(([type, , options]) => [type, options])).toEqual([
        ["resize", undefined],
        ["scroll", { capture: true }],
      ]);
      moveTo(800); // ページが上へ戻って、ボタンが下がった
      page.dispatchEvent(new Event("scroll"));
      expect(lift()).toBe("28px");
      moveTo(830);
      page.dispatchEvent(new Event("scroll"));
      expect(lift()).toBe("");
      moveTo(760);
      page.dispatchEvent(new Event("resize"));
      expect(lift()).toBe("68px");

      clear();
      lift();
      moveTo(783);
      page.dispatchEvent(new Event("scroll"));
      page.dispatchEvent(new Event("resize"));
      expect(lift()).toBe("68px");
    });
  });
});
