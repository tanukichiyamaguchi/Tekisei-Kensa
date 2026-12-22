// 通知の部品（components/ui/Toast.tsx。11-2 §2.20）の、出ている通知を消す clear（ID なし。11-8 §2.11〜§2.13 の画面が、もう一度送り始めるときに
// 呼ぶ）。出す・置き換える・時間がたつと消えるところは、clear と組み合わせる分だけを見る（画面での見え方と時間は E2E）
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { elementsIn, propsWith, withLiveComponents } from "./live-component";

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
