// ポップアップを開け閉めする操作を、続けて押したとき・押し続けたときの手当て（ID なし。components/ui/repeated-presses.ts。06 §2.4、11-2 §3.12、
// 11-8 §2.2.4）。DOM のライブラリは足さず、window の代わりに、付けた関数を順に呼ぶ偽のブラウザ（fakeBrowser）で、押した分・キーが画面に届くかを
// 見る。時刻はテストが進める。
//   - 続けて押した分（同じ所を、前に押してから 0.5 秒たたないうち）と、押し続けた Enter の繰り返しを止める範囲と、止めるのをやめるとき
//   - 背景を押したかの見分け方（pressedBackdrop）: 中から背景まで引きずって離した分は数えない
//   - dialog 要素を開け閉めする部品のどれも（共通の Dialog・useModalDialog と、自分で dialog 要素を持つ 4 つ。背景の役の部品を中に持つ、狭い
//     表示のメニューも）、開くボタンと背景を続けて押したときと、中から背景まで引きずって離したときの結果が同じこと。dialog 要素を自分で開け閉め
//     する部品と、背景を押したかを自分で見分ける部品が、ほかに無いこと
//   - 開いたまま中身を切り替えたときと、開いたまま部品が外れたとき（狭い表示のメニューから、ほかの画面へ移ったとき）も同じこと
// お知らせの「閉じる」（ignoreRepeatedPresses を直に使う）は announcement-components.test.ts。実際のブラウザで、2 回目が下の画面の行などに当たらない
// ことは E2E（list-operations・classification・employment の「続けて押したとき」）、引きずって離しても入れかけの値が残ることも E2E（list-operations）
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type * as RepeatedPressesModule from "@/components/ui/repeated-presses";
import { pressedBackdrop } from "@/components/ui/repeated-presses";
import type { ModalDialogOptions } from "@/components/ui/useModalDialog";
import { summarizeClassification } from "@/lib/presentation/classification-view";
import type { Employment } from "@/lib/presentation/employment";

import {
  click,
  elementsIn,
  onlyElement,
  withLiveComponents,
  type LiveComponent,
  type Mount,
  type TreeElement,
} from "./live-component";

afterEach(() => {
  vi.unstubAllGlobals();
});

type Listener = (event: object) => void;
type Point = readonly [x: number, y: number];

/** 偽のブラウザ。window（globalThis も同じ）に付けた捕捉の関数を、付いた順に呼ぶ。others は、window のほかの関数 */
function fakeBrowser(others: object = {}) {
  const listeners = new Map<string, Set<Listener>>();
  const of = (type: string) => {
    const found = listeners.get(type) ?? new Set();
    listeners.set(type, found);
    return found;
  };
  const target = {
    addEventListener: (type: string, listener: Listener, capture: unknown) => {
      expect(capture, `${type} を捕捉で受ける`).toBe(true);
      of(type).add(listener);
    },
    removeEventListener: (type: string, listener: Listener, capture: unknown) => {
      expect(capture, `${type} を捕捉で受ける`).toBe(true);
      of(type).delete(listener);
    },
  };
  vi.stubGlobal("window", { ...others, ...target });
  vi.stubGlobal("addEventListener", target.addEventListener);
  vi.stubGlobal("removeEventListener", target.removeEventListener);
  let now = 5_000;
  /** event を届け、既定の動きが止められたか（prevented）と、ほかの部品に届くことが止められたか（stopped）を返す */
  const send = (type: string, init: object) => {
    const result = { prevented: false, stopped: false };
    const event = {
      type,
      timeStamp: now,
      preventDefault: () => (result.prevented = true),
      stopPropagation: () => (result.stopped = true),
      ...init,
    };
    for (const listener of [...of(type)]) listener(event);
    return result;
  };
  return {
    send,
    /**
     * 前の操作から after ミリ秒あとに at を押し、その所にあるものに届いたかを返す（押し下げ・クリックのどれも、届くか、どれも届かないか）。
     * pointerdown の detail は、いつも 0。on は、クリックの相手の要素、from は、押し始めた所の要素（省くと on と同じ）
     */
    press: (
      [clientX, clientY]: Point,
      {
        after = 1_000,
        detail = 1,
        on,
        from = on,
      }: { after?: number; detail?: number; on?: object; from?: object } = {},
    ): boolean => {
      now += after;
      const at = { clientX, clientY };
      const results = [
        send("pointerdown", { ...at, target: from, detail: 0 }),
        send("mousedown", { ...at, target: from, detail }),
        send("click", { ...at, target: on, detail }),
      ];
      const reaches = results[0]?.stopped === false;
      for (const result of results) {
        expect(result).toEqual({ prevented: !reaches, stopped: !reaches });
      }
      return reaches;
    },
    /** キー（か、スクリプトの click()）で押したときのクリックが、焦点のある部品に届いたか（クリックだけが届き、detail は 0、座標は 0） */
    pressByKey: ({ after = 0 } = {}): boolean => {
      now += after;
      return !send("click", { clientX: 0, clientY: 0, detail: 0 }).stopped;
    },
    /** キーを押し下げ、その既定の動き（ボタンを押したことにする、欄の改行など）が残っているかを返す。repeat は、押し続けたときの自動の繰り返し */
    key: (key: string, { after = 1_000, repeat = false } = {}): boolean => {
      now += after;
      const { prevented, stopped } = send("keydown", { key, repeat });
      expect(stopped, "keydown はほかの部品に届ける").toBe(false);
      return !prevented;
    },
    /** 押した分を見張っている関数の数（押し始めた所とクリックを覚えるもの（どの event にも 1 つずつ）を除く） */
    watching: () => of("pointerdown").size + of("mousedown").size + of("click").size - 3,
  };
}

/** 偽の dialog 要素 */
function fakeDialog() {
  const dialog = {
    open: false,
    showModal: () => {
      expect(dialog.open, "閉じた形から開く").toBe(false);
      dialog.open = true;
    },
    close: () => {
      dialog.open = false;
    },
    querySelector: () => null,
  };
  return dialog as typeof dialog & HTMLDialogElement;
}

/** 開くボタンの所と、ポップアップの中・背景の所（どれも 48px より離れている） */
const OPENER: Point = [1200, 50];
const INSIDE: Point = [700, 600];

describe("（ID なし）続けて押した分・押し続けた分（repeated-presses）", () => {
  /** 偽のブラウザの中で部品を読み込み直して、覚えの無い形から始める */
  async function start() {
    const browser = fakeBrowser();
    vi.resetModules();
    const module: typeof RepeatedPressesModule = await import("@/components/ui/repeated-presses");
    return { ...browser, ...module, dialog: fakeDialog() };
  }

  it("開いたとき: 開くのに押した所を続けて押した分は、何回でも届かない（前のクリックから 0.5 秒まで。止めた分も数える）。0.5 秒あけると届き、そのあとは見ない", async () => {
    const { press, openModal, dialog, watching } = await start();
    expect(press(OPENER)).toBe(true);
    openModal(dialog);
    expect(dialog.open).toBe(true);
    for (let count = 0; count < 5; count += 1) {
      expect(press(OPENER, { after: 499, detail: (count % 3) + 1 })).toBe(false);
    }
    expect(watching()).toBe(3);
    expect(press(OPENER, { after: 500 })).toBe(true);
    expect(watching()).toBe(0);
    expect(press(OPENER, { after: 10 })).toBe(true);
  });

  it.each<[string, Point, boolean]>([
    ["左上へ 24px", [OPENER[0] - 24, OPENER[1] - 24], false],
    ["右下へ 24px", [OPENER[0] + 24, OPENER[1] + 24], false],
    ["左へ 25px", [OPENER[0] - 25, OPENER[1]], true],
    ["右へ 25px", [OPENER[0] + 25, OPENER[1]], true],
    ["上へ 25px", [OPENER[0], OPENER[1] - 25], true],
    ["下へ 25px", [OPENER[0], OPENER[1] + 25], true],
  ])(
    "止めるのは、押した所のまわりだけ: %s（0.1 秒あと）。ほかの所を押したら、もう見ない",
    async (_label, at, reaches) => {
      const { press, openModal, dialog } = await start();
      press(OPENER);
      openModal(dialog);
      expect(press(at, { after: 100 })).toBe(reaches);
      expect(press(OPENER, { after: 100 })).toBe(reaches);
    },
  );

  it("閉じたとき: 閉じるのに押した所（中のボタンか背景）を続けて押した分は、下の画面に届かない。応答を待ってから閉じたとき（削除など）も、前に押してから 0.5 秒までは届かない", async () => {
    const { press, openModal, closeModal, dialog } = await start();
    press(OPENER);
    openModal(dialog);
    expect(press(INSIDE)).toBe(true);
    closeModal(dialog);
    expect(dialog.open).toBe(false);
    expect(press(INSIDE, { after: 200, detail: 2 })).toBe(false);
    expect(press(INSIDE, { after: 200, detail: 3 })).toBe(false);
    expect(press(INSIDE, { after: 500 })).toBe(true);

    // 応答を待つ間に 2 回押し（どちらもポップアップの中に届く）、そのあとに閉じた
    openModal(dialog);
    expect(press(INSIDE)).toBe(true);
    expect(press(INSIDE, { after: 200, detail: 2 })).toBe(true);
    closeModal(dialog);
    expect(press(INSIDE, { after: 200, detail: 3 })).toBe(false);
  });

  it("開いてから何も押さずに閉じたとき（画面の幅が変わったときなど）と、キーで閉じたときは、すぐに押した分も届く", async () => {
    const { press, key, openModal, closeModal, dialog } = await start();
    press(OPENER);
    openModal(dialog);
    closeModal(dialog);
    expect(press(OPENER, { after: 100 })).toBe(true);

    openModal(dialog);
    expect(press(INSIDE, { after: 100 })).toBe(true);
    key("Escape", { after: 100 });
    closeModal(dialog);
    expect(press(INSIDE, { after: 100 })).toBe(true);
    expect(press(OPENER, { after: 100 })).toBe(true);
  });

  it("1 回押したことで、閉じて別のものが開いたとき（メニューの項目から開くダイアログなど）も、続けて押した分は届かない。そのあとに何も押さずに閉じたら届く", async () => {
    const { press, popupOpened, popupClosed, openModal, closeModal, dialog } = await start();
    press(OPENER);
    popupOpened(); // メニュー
    expect(press(INSIDE, { after: 300 })).toBe(true); // 項目
    popupClosed();
    openModal(dialog);
    expect(press(INSIDE, { after: 200, detail: 2 })).toBe(false);
    closeModal(dialog);
    popupOpened();
    popupClosed();
    expect(press(INSIDE, { after: 600 })).toBe(true);
  });

  it("キーで押して開け閉めしたとき（クリックの detail は 0 で、座標は画面の左上のすみ）は、マウスで押した分を止めない", async () => {
    const { press, key, pressByKey, openModal, closeModal, dialog } = await start();
    press(OPENER);
    key("Enter", { after: 100 });
    expect(pressByKey()).toBe(true);
    openModal(dialog);
    expect(press([0, 0], { after: 100 })).toBe(true);
    closeModal(dialog);
    openModal(dialog);
    expect(press(OPENER, { after: 100 })).toBe(true);
  });

  it("画面の左上のすみの背景を押して閉じたあとも、すぐにキー（か、スクリプトの click()）で押した分は止めない（クリックの座標が、すみになるため）。すみを続けて押した分は止める", async () => {
    const { press, pressByKey, openModal, closeModal, dialog } = await start();
    const corner: Point = [5, 5];
    for (const [again, reaches] of [
      [() => pressByKey({ after: 100 }), true],
      [() => press(corner, { after: 100 }), false],
    ] as const) {
      openModal(dialog);
      expect(press(corner)).toBe(true);
      closeModal(dialog);
      expect(again()).toBe(reaches);
    }
  });

  it("Enter を押し続けている間に開くか閉じると、自動の繰り返しは、離すまで（次に新しくキーを押すまで）どこにも効かない。1 回ずつ押す Enter は効く", async () => {
    const { key, openModal, closeModal, dialog } = await start();
    expect(key("Enter")).toBe(true);
    openModal(dialog);
    for (let count = 0; count < 20; count += 1) {
      expect(key("Enter", { after: count === 0 ? 500 : 30, repeat: true })).toBe(false);
    }
    // 離してから、もう一度押す（閉じるボタンが押される）。押し続けても、開くボタンには効かない
    expect(key("Enter")).toBe(true);
    closeModal(dialog);
    expect(key("Enter", { after: 500, repeat: true })).toBe(false);
    expect(key("Enter")).toBe(true);
  });

  it("文字の入力や改行には効かない: 開いた・閉じたあとに新しく押したキーを押し続けた分と、Enter のほかのキーを押し続けた分は止めない", async () => {
    const { key, openModal, dialog } = await start();
    expect(key("Enter", { repeat: true })).toBe(true); // 何も開いていない
    key(" ");
    openModal(dialog);
    for (const other of [" ", "a", "Tab", "ArrowDown", "Backspace"]) {
      expect(key(other, { after: 30, repeat: true }), other).toBe(true);
    }
    // 欄で改行を押し続ける（1 回目は新しく押した Enter）
    expect(key("Enter")).toBe(true);
    expect(key("Enter", { after: 500, repeat: true })).toBe(true);
    expect(key("Enter", { after: 30, repeat: true })).toBe(true);
  });

  it.each<[label: string, before: string, detail: number, counted: boolean]>([
    ["背景を押した", "pointerdown 背景, mousedown 背景", 1, true],
    ["中から引きずって離した", "pointerdown 中, mousedown 中", 1, false],
    ["中から引きずって離し、押し下げた分の既定の動きが止められていた", "pointerdown 中", 1, false],
    [
      "指で、縁のすぐ中から押した。mousedown は、離したあとに、クリックと同じ所に届く",
      "pointerdown 中, mousedown 背景",
      1,
      true,
    ],
    [
      "中で押してクリックにならなかった（画面の外で離したなど）あとに、背景を押した",
      "pointerdown 中, mousedown 中, pointerdown 背景, mousedown 背景",
      1,
      true,
    ],
    [
      "中を押したあとに、押し始めた所が分からないクリックが届いた",
      "pointerdown 中, mousedown 中, click 中",
      1,
      true,
    ],
    [
      "中を押したあとの、スクリプトのクリック（押した所が無い）",
      "pointerdown 中, mousedown 中, click 中",
      0,
      true,
    ],
  ])(
    "背景を押したか（pressedBackdrop）: クリックの相手が背景でも、押し始めた所が中なら数えない。%s（%s のあとの、背景のクリック。detail は %s） → %s",
    async (_label, before, detail, counted) => {
      const { send, press, pressedBackdrop } = await start();
      const inside = {};
      const backdrop = {};
      const at = { clientX: INSIDE[0], clientY: INSIDE[1], detail: 1 };
      const click = { target: backdrop, currentTarget: backdrop, detail };
      const pressed = () =>
        pressedBackdrop(click as unknown as Parameters<typeof pressedBackdrop>[0]);
      for (const step of before.split(", ")) {
        const [type = "", place] = step.split(" ");
        send(type, { ...at, target: place === "中" ? inside : backdrop });
      }
      send("click", { ...at, target: backdrop, detail });
      expect(pressed()).toBe(counted);

      // そのあとに背景を 1 回押すと、いつも数える
      press(INSIDE, { on: backdrop });
      expect(pressed()).toBe(true);
    },
  );

  it("背景を押したか（pressedBackdrop）: 背景の要素自身の 1 回目のクリックだけ。中の部品と、続けて押した 2 回目から（detail が 2 以上）は数えない", () => {
    const self = {};
    const pressed = (target: object, detail: number): boolean =>
      pressedBackdrop({ target, currentTarget: self, detail } as Parameters<
        typeof pressedBackdrop
      >[0]);
    expect([pressed(self, 1), pressed(self, 2), pressed(self, 3), pressed({}, 1)]).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });
});

// ---- 部品ごとの結果

const EMPLOYMENT: Employment = { status: "employed", hiredOn: null, leftOn: null };
const noop = () => undefined;
const nowhere = { current: null };
/** 組織内分類の詳細パネルの、中身と閉じ方のほかの props（回答者のいない組織） */
const PANEL = {
  opener: null,
  people: [],
  team: "",
  mode: "all",
  summary: summarizeClassification([], "", "all"),
  onSelectType: noop,
} as const;

/** 部品 1 つの読み込みと props（open は開いているか。onClose は背景などで閉じるとき） */
interface Popup {
  readonly mount: (mount: Mount, props: PopupProps, dialog: object) => Promise<LivePopup>;
  /** 背景を押しても閉じない部品 */
  readonly keepsOnBackdrop?: true;
}
interface PopupProps {
  readonly open: boolean;
  readonly onClose: () => void;
}
interface LivePopup {
  readonly tree: () => ReactNode;
  readonly update: (props: PopupProps) => void;
}

/** 部品を、dialog 要素の代わりを入れて動かす */
const live = <P extends object>(
  component: (props: P) => ReactNode,
  propsOf: (props: PopupProps) => P,
  mount: Mount,
  props: PopupProps,
  dialog: object,
): LivePopup => {
  const mounted: LiveComponent<P> = mount(component, propsOf(props), {
    attach: (tree) => {
      (onlyElement(tree, "dialog").props.ref as { current: unknown }).current = dialog;
    },
  });
  return { tree: mounted.tree, update: (next) => mounted.update(propsOf(next)) };
};

const POPUPS: Readonly<Record<string, Popup>> = {
  "Dialog（見出しのある形）": {
    mount: async (mount, props, dialog) => {
      const { Dialog } = await import("@/components/ui/Dialog");
      return live(Dialog, (p) => ({ ...p, title: "題", children: null }), mount, props, dialog);
    },
  },
  "Dialog（枠を描かない形）": {
    mount: async (mount, props, dialog) => {
      const { Dialog } = await import("@/components/ui/Dialog");
      const shape = { chrome: "none", labelledBy: "t", children: null } as const;
      return live(Dialog, (p) => ({ ...p, ...shape }), mount, props, dialog);
    },
  },
  useModalDialog: {
    mount: async (mount, props, dialog) => {
      const { useModalDialog } = await import("@/components/ui/useModalDialog");
      const Popup = (options: ModalDialogOptions) =>
        createElement("dialog", useModalDialog(options));
      return live(Popup, (p) => p, mount, props, dialog);
    },
  },
  組織内分類の詳細パネル: {
    mount: async (mount, props, dialog) => {
      const { ClassificationPanel } =
        await import("@/components/admin/classification/ClassificationPanel");
      const target = { kind: "quadrant", quadrant: "analytical" } as const;
      return live(
        ClassificationPanel,
        ({ open, onClose }) => ({ ...PANEL, target: open ? target : null, onClose }),
        mount,
        props,
        dialog,
      );
    },
  },
  "「組織内分類とは」": {
    mount: async (mount, props, dialog) => {
      const { ClassificationAboutDialog } =
        await import("@/components/admin/classification/ClassificationAboutDialog");
      const propsOf = (p: PopupProps) => ({ ...p, openerRef: nowhere });
      return live(ClassificationAboutDialog, propsOf, mount, props, dialog);
    },
    keepsOnBackdrop: true,
  },
  "在籍・退職の「変更」": {
    mount: async (mount, props, dialog) => {
      const { EmploymentEditDialog } =
        await import("@/components/admin/employment/EmploymentEditDialog");
      const target = { name: "テストテスト", employment: EMPLOYMENT };
      return live(
        EmploymentEditDialog,
        ({ open, onClose }) => ({
          target: open ? target : null,
          openKey: 1,
          opener: null,
          fallbackFocusRef: nowhere,
          onClose,
          onSave: noop,
        }),
        mount,
        props,
        dialog,
      );
    },
  },
  "回答一覧の入社日・退職日": {
    mount: async (mount, props, dialog) => {
      const { EmploymentDatesDialog } =
        await import("@/components/admin/results/EmploymentDatesDialog");
      const target = { name: "テストテスト", employment: EMPLOYMENT };
      return live(
        EmploymentDatesDialog,
        ({ open, onClose }) => ({
          target: open ? target : null,
          openKey: 1,
          onClose,
          onSave: noop,
        }),
        mount,
        props,
        dialog,
      );
    },
  },
};

describe("（ID なし）dialog 要素を開け閉めする部品のどれでも、続けて押した分・押し続けた分の結果が同じ", () => {
  it.each(Object.entries(POPUPS))(
    "%s: 開くボタンを続けて押しても開いたままで、中から背景まで引きずって離しても閉じず、背景を 1 回押すと閉じる（背景で閉じないものは閉じない）。背景を続けて押した分は下の画面に届かない。Enter を押し続けても、開くのは 1 回だけ",
    async (_name, popup) => {
      const { press, key } = fakeBrowser();
      vi.stubGlobal("document", {
        activeElement: null,
        addEventListener: noop,
        removeEventListener: noop,
      });
      vi.stubGlobal("HTMLElement", Object);
      const dialog = fakeDialog();
      const onClose = vi.fn();
      await withLiveComponents(
        () => Promise.resolve(null),
        async (_module, mount) => {
          const { tree, update } = await popup.mount(mount, { open: false, onClose }, dialog);
          expect(dialog.open).toBe(false);
          /** 背景を押す（from は、押し始めた所）。届いたら、React と同じに dialog 要素の onClick を呼ぶ */
          const pressBackdrop = (after: number, detail: number, from: object = dialog): boolean => {
            const reached = press(INSIDE, { after, detail, on: dialog, from });
            const onClick = onlyElement(tree(), "dialog").props.onClick as Listener | undefined;
            if (reached) onClick?.({ target: dialog, currentTarget: dialog, detail });
            return reached;
          };

          // 開くボタンを続けて 2 回押す（detail が 2 のブラウザと、1 のままのブラウザ）
          for (const detail of [2, 1]) {
            expect(press(OPENER)).toBe(true);
            update({ open: true, onClose });
            expect(dialog.open).toBe(true);
            expect(press(OPENER, { after: 200, detail }), String(detail)).toBe(false);

            // 中の部品から背景まで引きずって離す
            onClose.mockClear();
            expect(pressBackdrop(1_000, 1, { tagName: "INPUT" })).toBe(true);
            expect(onClose, "引きずって離したあと").not.toHaveBeenCalled();

            // 背景を続けて 2 回押す。1 回目で閉じ、2 回目は下の画面に届かない
            expect(pressBackdrop(1_000, 1)).toBe(true);
            expect(onClose).toHaveBeenCalledTimes(popup.keepsOnBackdrop ? 0 : 1);
            update({ open: false, onClose });
            expect(dialog.open).toBe(false);
            expect(press(INSIDE, { after: 200, detail }), String(detail)).toBe(false);
          }

          // 2 回目からのクリック（detail が 2）が背景に当たっても、閉じない
          update({ open: true, onClose });
          onClose.mockClear();
          expect(pressBackdrop(1_000, 2)).toBe(true);
          expect(onClose).not.toHaveBeenCalled();
          update({ open: false, onClose });

          // Enter: 開くボタンで押し続けても、閉じるボタンで押し続けても、繰り返しは効かない
          for (const open of [true, false]) {
            expect(key("Enter")).toBe(true);
            update({ open, onClose });
            expect(dialog.open).toBe(open);
            expect(key("Enter", { after: 500, repeat: true }), String(open)).toBe(false);
          }
        },
        { "@/components/ui/Toast": () => ({ useToast: () => ({ show: noop, clear: noop }) }) },
      );
    },
  );

  it("狭い表示のメニュー（MobileMenuBar。背景の役は、dialog の中の、板の外側の部分）も同じ: 「メニューを開く」を続けて押しても開いたままで、外側の 1 回目のクリックで閉じる（2 回目から（detail が 2）と、外側の「×」から外側へ引きずって離した分では閉じない）。閉じるのに押した所を続けて押した分は、下の画面に届かない", async () => {
    const { press } = fakeBrowser({
      matchMedia: () => ({ matches: true, addEventListener: noop, removeEventListener: noop }),
    });
    vi.stubGlobal("document", {
      activeElement: null,
      documentElement: { style: { overflow: "" } },
      addEventListener: noop,
      removeEventListener: noop,
    });
    vi.stubGlobal("HTMLElement", Object);
    const dialog = fakeDialog();
    await withLiveComponents(
      () => import("@/components/admin/shell/MobileMenuBar"),
      ({ MobileMenuBar }, mount) => {
        const { tree } = mount(
          MobileMenuBar,
          { current: "results" },
          {
            attach: (first) => {
              (onlyElement(first, "dialog").props.ref as { current: unknown }).current = dialog;
            },
          },
        );
        const part = (className: string): TreeElement => {
          const [hit, ...others] = elementsIn(tree()).filter(
            (element) => element.props.className === className,
          );
          expect([hit === undefined, others], className).toEqual([false, []]);
          return hit!;
        };

        expect(press(OPENER)).toBe(true);
        click(part("adm-mobile-bar__button"));
        const exit = part("adm-mobile-menu__exit");
        expect(dialog.open).toBe(true);
        expect(press(OPENER, { after: 200, detail: 2 })).toBe(false);
        for (const [detail, from, stays] of [
          [2, exit, true],
          [1, part("adm-mobile-menu__close"), true],
          [1, exit, false],
        ] as const) {
          expect(press(INSIDE, { detail, on: exit, from })).toBe(true);
          (exit.props.onClick as Listener)({ target: exit, currentTarget: exit, detail });
          tree();
          expect(dialog.open, `${detail} ${String(from.props.className)}`).toBe(stays);
        }
        expect(press(INSIDE, { after: 200, detail: 2 })).toBe(false);
      },
      {
        "@/components/admin/shell/navigation-pending": () => ({
          useNavigationPending: () => false,
          useAdminNavigate: () => noop,
        }),
      },
    );
  });

  it("開いたまま中身を切り替えたとき（組織内分類の詳細パネルを、ほかの分類に。パスワードの再設定を、送信のあとの形に。PDF の作成中の表示を、失敗の表示に）も、切り替わる前から Enter を押し続けた分は、焦点の移った「×」・「閉じる」に効かない", async () => {
    const { key } = fakeBrowser();
    vi.stubGlobal("document", { activeElement: null });
    const dialog = fakeDialog();
    await withLiveComponents(
      () => Promise.resolve(null),
      async (_module, mount) => {
        const { ClassificationPanel } =
          await import("@/components/admin/classification/ClassificationPanel");
        const panel = (quadrant: "analytical" | "driving") =>
          ({ ...PANEL, target: { kind: "quadrant", quadrant }, onClose: noop }) as const;
        const { update } = mount(ClassificationPanel, panel("analytical"), {
          attach: (tree) => {
            (onlyElement(tree, "dialog").props.ref as { current: unknown }).current = dialog;
          },
        });
        expect(dialog.open).toBe(true);
        expect(key("Enter")).toBe(true);
        update(panel("driving"));
        expect(key("Enter", { after: 500, repeat: true }), "詳細パネル").toBe(false);

        const { PasswordResetView } = await import("@/components/admin/auth/PasswordResetDialog");
        const view = mount(PasswordResetView, {
          titleId: "t",
          email: "taro@example.com",
          sent: true,
          invalid: false,
          busy: false,
          onEdit: noop,
          onSubmit: noop,
          onClose: noop,
        });
        const sent = elementsIn(view.tree()).find(({ type }) => typeof type === "function")!;
        expect(key("Enter")).toBe(true); // 「送信する」
        mount(sent.type as (props: object) => ReactNode, sent.props);
        expect(key("Enter", { after: 500, repeat: true }), "再設定").toBe(false);
        expect(key("Enter"), "離してから押した分").toBe(true);

        const { PdfProgressOverlay } = await import("@/components/admin/result/PdfProgressOverlay");
        const progress = mount(PdfProgressOverlay, { phase: "preparing", onClose: noop });
        expect(key("Enter")).toBe(true); // 作成中
        expect(key("Enter", { after: 500, repeat: true }), "作成中").toBe(true);
        progress.update({ phase: "failed", onClose: noop });
        expect(key("Enter", { after: 30, repeat: true }), "PDF の失敗").toBe(false);
        expect(key("Enter"), "離してから押した分").toBe(true);
      },
      {
        "@/components/ui/Toast": () => ({ useToast: () => ({ show: noop, clear: noop }) }),
        "@/lib/utils/admin-auth": () => ({ requestPasswordReset: noop }),
      },
    );
  });

  it("開いたまま部品が外れたとき（useModalDialog。狭い表示のメニューの項目で、ほかの画面へ移ったとき）は、続けて押した分も、押し続けた Enter も、移った先の画面に届かない。閉じたあとに外れたときは、止めない", async () => {
    const { press, key } = fakeBrowser();
    vi.stubGlobal("document", { activeElement: null });
    await withLiveComponents(
      () => import("@/components/ui/useModalDialog"),
      ({ useModalDialog }, mount) => {
        const Popup = (options: ModalDialogOptions) =>
          createElement("dialog", useModalDialog(options));
        for (const open of [true, false]) {
          for (const again of [
            () => press(INSIDE, { after: 200, detail: 2 }),
            () => key("Enter", { after: 500, repeat: true }),
          ]) {
            const dialog = fakeDialog();
            const { unmount } = mount(
              Popup,
              { open },
              {
                attach: (tree) => {
                  (onlyElement(tree, "dialog").props.ref as { current: unknown }).current = dialog;
                },
              },
            );
            expect(dialog.open).toBe(open);
            expect(key("Enter")).toBe(true);
            expect(press(INSIDE)).toBe(true);
            unmount();
            expect(again(), `${String(open)} ${String(again)}`).toBe(!open);
          }
        }
      },
    );
  });

  /** 注記を除いた中に pattern のある、components/ のファイル */
  const filesWith = (pattern: RegExp): string[] => {
    const root = fileURLToPath(new URL("../../../components/", import.meta.url));
    return readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((path) => /\.tsx?$/.test(path))
      .filter((path) =>
        pattern.test(readFileSync(`${root}${path}`, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "")),
      )
      .sort();
  };

  it("dialog 要素を自分で開け閉めする部品（showModal()・close() を呼ぶ所）は、openModal・closeModal のほかには無い。押して閉じる所の無い SweetAlert（時間と Esc で閉じる）と、自分で手当てをするお知らせだけが別", () => {
    expect(filesWith(/\.showModal\(\)|\b(dialog|current)\??\.close\(\)/)).toEqual([
      "admin/announcements/AnnouncementDialog.tsx",
      "ui/SweetAlert.tsx",
      "ui/repeated-presses.ts",
    ]);
  });

  it("背景を押したかを自分で見分ける部品（クリックの target と currentTarget を比べる所）は、pressedBackdrop のほかには無い。背景を押しても閉じない SweetAlert だけが別", () => {
    expect(
      filesWith(/\btarget\s*[!=]==?\s*(\w+\.)*currentTarget\b|\bcurrentTarget\s*[!=]==?/),
    ).toEqual(["ui/SweetAlert.tsx", "ui/repeated-presses.ts"]);
  });
});
