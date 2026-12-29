// components/ui/Dialog.tsx の chrome・labelledBy・describedBy（ID なし。11-5 §3.9・§2.4.5）。renderToStaticMarkup で静的な HTML に描いて
// 確かめる（DOM のライブラリは足さない）。chrome="none" は見出し・閉じるボタン・本文と足元の枠を描かず、children を dialog 要素の直下に
// 置き、dialog・dialog--wide のクラスを付けない（className だけ）。dialog の名前は labelledBy、説明は describedBy（chrome に関わらず）。
// 既定（chrome を省くか "standard"）の HTML は、この改修の前（PR-7.11b まで）の HTML と同じ（下の見本は改修の前の Dialog が描いた HTML。
// useId の id は置き換えて比べる）。背景のクリックで onClose を呼ぶかは、dialog 要素に付けた関数を呼んで見る。実際の開閉と、開いたときの焦点の
// 移動・閉じたときの戻り・Esc の扱いは E2E（11-5 の M7-compare-39・43）
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { Dialog, type DialogProps } from "@/components/ui/Dialog";

import { onlyElement, withLiveComponents } from "./live-component";

const noop = () => undefined;
const render = (props: DialogProps): string => renderToStaticMarkup(createElement(Dialog, props));
const body: ReactNode = createElement("p", null, "本文");

/** 既定の形の HTML の useId の id（aria-labelledby と見出しの id が同じこと）を ID に置き換える */
function withIdPlaceholder(html: string): string {
  const id = /^<dialog [^>]*aria-labelledby="([^"]+)"/.exec(html)?.[1];
  if (id === undefined) throw new Error(`aria-labelledby が無い: ${html}`);
  expect(html).toContain(`<h2 class="dialog__title" id="${id}">`);
  return html.split(`"${id}"`).join('"ID"');
}

describe("（ID なし）Dialog の chrome=none（11-5 §3.9）", () => {
  it('chrome="none" は children を dialog 要素の直下に置き、class は className だけ、名前は labelledBy・説明は describedBy', () => {
    const html = render({
      chrome: "none",
      labelledBy: "t",
      describedBy: "d",
      className: "dl-layer",
      open: false,
      onClose: noop,
      children: createElement("div", { className: "dl-dialog" }, "中身"),
    });
    expect(html).toBe(
      '<dialog class="dl-layer" aria-labelledby="t" aria-describedby="d"><div class="dl-dialog">中身</div></dialog>',
    );
  });

  it('chrome="none" は footer・wide・closeIcon・bodyRegionLabel を渡しても、見出し・閉じるボタン・本文と足元の枠（dialog__*）と dialog・dialog--wide のクラスを描かない。className・describedBy を省くと class・aria-describedby も無い', () => {
    const html = render({
      chrome: "none",
      labelledBy: "t",
      open: true,
      onClose: noop,
      footer: createElement("button", { type: "button" }, "保存"),
      wide: true,
      closeIcon: createElement("svg"),
      bodyRegionLabel: "表",
      children: body,
    });
    expect(html).toBe('<dialog aria-labelledby="t"><p>本文</p></dialog>');
    expect(html).not.toContain("dialog__");
    expect(html).not.toContain("閉じる");
  });
});

describe("（ID なし）Dialog の既定の形（chrome を省くか standard。改修の前と同じ HTML）", () => {
  it("見出し（h2.dialog__title。dialog の名前）・閉じるボタン（aria-label「閉じる」・中身「×」）・本文の枠が、改修の前と同じ HTML", () => {
    const expected =
      '<dialog class="dialog" aria-labelledby="ID"><div class="dialog__inner"><div class="dialog__header">' +
      '<h2 class="dialog__title" id="ID">題</h2><button type="button" class="icon-btn" aria-label="閉じる">×</button>' +
      '</div><div class="dialog__body"><p>本文</p></div></div></dialog>';
    const omitted = render({ title: "題", open: false, onClose: noop, children: body });
    const standard = render({
      chrome: "standard",
      title: "題",
      open: false,
      onClose: noop,
      children: body,
    });
    expect(withIdPlaceholder(omitted)).toBe(expected);
    expect(withIdPlaceholder(standard)).toBe(expected);
  });

  it("footer・wide・className・closeDisabled・closeIcon を渡したときも、改修の前と同じ HTML（足元の枠、dialog dialog--wide の後ろに className、閉じるボタンの aria-disabled と中身）", () => {
    const html = render({
      title: "題",
      open: true,
      onClose: noop,
      footer: createElement("button", { type: "button" }, "保存"),
      wide: true,
      className: "rd-pop",
      closeDisabled: true,
      closeIcon: createElement("svg", { "aria-hidden": "true" }),
      bodyRegionLabel: "表",
      children: body,
    });
    expect(withIdPlaceholder(html)).toBe(
      '<dialog class="dialog dialog--wide rd-pop" aria-labelledby="ID"><div class="dialog__inner"><div class="dialog__header">' +
        '<h2 class="dialog__title" id="ID">題</h2><button type="button" class="icon-btn" aria-label="閉じる" aria-disabled="true">' +
        '<svg aria-hidden="true"></svg></button></div><div class="dialog__body"><p>本文</p></div>' +
        '<div class="dialog__footer"><button type="button">保存</button></div></div></dialog>',
    );
  });

  it("describedBy を渡したときだけ、既定の形の dialog 要素にも aria-describedby が付く（ほかは同じ HTML）", () => {
    const without = render({ title: "題", open: false, onClose: noop, children: body });
    const withDescription = render({
      title: "題",
      describedBy: "d",
      open: false,
      onClose: noop,
      children: body,
    });
    expect(withIdPlaceholder(without)).not.toContain("aria-describedby");
    expect(withIdPlaceholder(withDescription)).toBe(
      withIdPlaceholder(without).replace(
        '<dialog class="dialog" aria-labelledby="ID">',
        '<dialog class="dialog" aria-labelledby="ID" aria-describedby="d">',
      ),
    );
  });
});

describe("（ID なし）Dialog の背景のクリック（11-2 §3.12）", () => {
  // DOM が無いので、閉じた形で描く（付ける関数は、開閉によらず同じ）
  const COMMON = { open: false, children: body } as const;
  const SHAPES = [
    ["standard", { ...COMMON, title: "題" }],
    ["none", { ...COMMON, chrome: "none", labelledBy: "t" }],
  ] as const;

  it("背景（dialog 要素自身）を押すと onClose。中の要素を押したとき・closeOnBackdrop が偽・closeDisabled では呼ばない。続けて押した 2 回目から（detail が 2 以上）も呼ばない（開くボタンをダブルクリックすると、2 回目は、いま開いた背景に当たるため）", async () => {
    await withLiveComponents(
      () => import("@/components/ui/Dialog"),
      (module, mountLive) => {
        for (const [chrome, shape] of SHAPES) {
          /** 背景か中の要素を、続けて detail 回目に押したときに、onClose を呼んだ回数 */
          const closes = (
            click: { readonly onSelf?: boolean; readonly detail: number },
            options: Partial<Pick<DialogProps, "closeOnBackdrop" | "closeDisabled">> = {},
          ): number => {
            const onClose = vi.fn();
            const live = mountLive(module.Dialog, { ...shape, ...options, onClose });
            const { onClick } = onlyElement(live.tree(), "dialog").props;
            const self = {};
            const target = (click.onSelf ?? true) ? self : {};
            (onClick as (event: object) => void)({
              target,
              currentTarget: self,
              detail: click.detail,
            });
            live.unmount();
            return onClose.mock.calls.length;
          };
          expect(closes({ detail: 1 }), chrome).toBe(1);
          expect(closes({ detail: 2 }), chrome).toBe(0);
          expect(closes({ detail: 3 }), chrome).toBe(0);
          expect(closes({ detail: 1, onSelf: false }), chrome).toBe(0);
          expect(closes({ detail: 1 }, { closeOnBackdrop: false }), chrome).toBe(0);
          expect(closes({ detail: 1 }, { closeDisabled: true }), chrome).toBe(0);
        }
      },
    );
  });
});
