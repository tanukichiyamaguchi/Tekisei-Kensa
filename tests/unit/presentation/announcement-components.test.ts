// 新機能のお知らせの部品（components/admin/announcements/ の AnnouncementGate・AnnouncementDialog・announcement-state・after-close。11-8
// §2.8.1〜§2.8.6・§3.15。M7-misc-15）を確かめる（DOM のライブラリは足さない）。
//   - お知らせ 1 つ（AnnouncementDialog）の HTML は、renderToStaticMarkup で描いた全体を、別表B の「部品の構成」から組み立てた形と比べる。使う
//     クラスが、admin.css のお知らせの規則のクラスと過不足なく合うことも見る。文が仕様書と一字一句同じことは announcement-texts.test.ts、
//     アイコンの形は announcement-icons.test.ts
//   - 動きは、live-component.ts で状態と effect を持ったまま動かす。dialog には、開閉・焦点・位置を順に記録する偽の要素を入れ、時刻と描画の
//     フレームはテストが進める。続けて押したときは、AnnouncementGate が返したお知らせを、React と同じに key が替わるたびに作り直して、2 つの
//     お知らせと、最後のお知らせの下の画面にまたがって見る
//   - 実際の焦点・Esc・層の位置と、画面の移動・読み込み直しは E2E（M7-misc-33・40）。renderAdminPage が本文の後ろに置くことは
//     admin-shell.test.ts、CSS の値と色は announcement-css.test.ts・admin-frame-css.test.ts
import { createElement, type ComponentProps, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { dismissAnnouncement } = vi.hoisted(() => ({
  dismissAnnouncement: vi.fn<(key: AnnouncementKey) => Promise<void>>(),
}));
// vi.fn の返した Promise は vitest が結果を見る（失敗も受けたことになる）ので、部品には別の Promise を渡す。部品が失敗を捨て忘れると、捕まらない
// 例外になる
vi.mock("@/lib/utils/admin-api", () => ({
  dismissAnnouncement: async (key: AnnouncementKey) => dismissAnnouncement(key),
}));

import { HandshakeIcon, TargetIcon } from "@/components/admin/announcements/announcement-icons";
import {
  ANNOUNCEMENT_DIALOG_OPTIONS,
  AnnouncementDialog,
} from "@/components/admin/announcements/AnnouncementDialog";
import type * as AnnouncementDialogModule from "@/components/admin/announcements/AnnouncementDialog";
import { AnnouncementGate } from "@/components/admin/announcements/AnnouncementGate";
import type * as AnnouncementGateModule from "@/components/admin/announcements/AnnouncementGate";
import { ChatIcon, SparkIcon, SproutIcon, UserIcon } from "@/components/admin/result/ai/ai-icons";
import type { ModalDialogOptions } from "@/components/ui/useModalDialog";
import {
  ANNOUNCEMENTS,
  type AnnouncementContent,
  type AnnouncementKey,
} from "@/lib/presentation/announcements";

import { parseCssRules, readCss } from "./css-rules";
import {
  heldRequest,
  onlyElement,
  settle,
  withLiveComponents,
  type LiveComponent,
  type Mount,
} from "./live-component";

const E = "employment_analysis";
const D = "ai_training";
const A = "ai_recruitment";
/** 3 つとも未読のとき、サーバが渡す並び（11-8 §2.8.1） */
const ALL: readonly AnnouncementKey[] = [E, D, A];
/** 記録に書くお知らせの名前（11-8 の呼び方） */
const NAMES = { [E]: "E", [D]: "D", [A]: "A" } as const satisfies Record<AnnouncementKey, string>;

beforeEach(() => {
  dismissAnnouncement.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---- HTML

/** お知らせ 1 つの HTML。dialog の aria-labelledby の先（useId の id。見出し 2 だけが持つ）は ID に置き換える */
function htmlOf(key: AnnouncementKey): string {
  const html = renderToStaticMarkup(
    createElement(AnnouncementDialog, {
      content: ANNOUNCEMENTS[key],
      last: true,
      onClose: () => undefined,
    }),
  );
  const id = /^<dialog [^>]*aria-labelledby="([^"]+)"/.exec(html)?.[1];
  if (id === undefined) throw new Error(`aria-labelledby が無い: ${html.slice(0, 200)}`);
  expect(html.match(/ id="[^"]*"/g)).toEqual([` id="${id}"`]);
  return html.split(`"${id}"`).join('"ID"');
}
const iconHtml = (icon: ComponentType): string => renderToStaticMarkup(createElement(icon));
const SPARK = iconHtml(SparkIcon);

/** 3 つに共通の、層・箱・「閉じる」・注記（別表B の部品の構成）。body は本文 */
const dialogHtml = (variant: string, body: string): string =>
  '<dialog class="ann-layer" role="dialog" aria-modal="true" aria-labelledby="ID">' +
  `<div class="ann-box ann-box--${variant}">${body}` +
  '<button type="button" class="ann-close">閉じる</button>' +
  '<p class="ann-footnote">※ このお知らせは一度閉じると表示されません</p></div></dialog>';

/** お知らせ A・D の本文（別表B の部品の構成（A・D））。lead と howto は、太字と星を描いた HTML */
const advisorHtml = (
  { variant, badge, titleLines, items }: AnnouncementContent,
  icons: readonly ComponentType[],
  { lead, howto }: { readonly lead: string; readonly howto: string },
): string => {
  expect(icons).toHaveLength(items.length);
  return (
    `<div class="ann-${variant}"><div class="ann-head"><span class="ann-badge">${badge}</span>` +
    `<h2 id="ID">${titleLines.join("<br/>")}</h2><p class="ann-lead">${lead}</p></div>` +
    '<div class="ann-body">' +
    items
      .map(
        ({ title, text }, i) =>
          `<div class="ann-feat"><span class="ann-ic ann-ic${i + 1}" aria-hidden="true">${iconHtml(icons[i]!)}</span>` +
          `<div><p class="ann-ft-t">${title}</p><p class="ann-ft-d">${text}</p></div></div>`,
      )
      .join("") +
    `<div class="ann-howto"><span class="ann-ht-k">使い方</span><p class="ann-ht-v">${howto}</p></div>` +
    "</div></div>"
  );
};

describe("M7-misc-15 お知らせ 1 つの HTML（AnnouncementDialog。11-8 §2.8.2〜§2.8.6・別表B の部品の構成）", () => {
  it("A は、名前が見出し 2 の閉じた dialog（role=dialog・aria-modal。open は無い）の中の箱に、本文・「閉じる」・注記。本文は、見出しの帯（札・2 行の見出し・リード）と、人・吹き出し・芽のアイコンの付いた 3 つの項目と、使い方。使い方の太字は「「✦ 採用向けAI解説を生成」」（星は SVG）。style・aria-disabled などのほかの属性は無い", () => {
    const content = ANNOUNCEMENTS[A];
    expect(content.items).toHaveLength(3);
    expect(htmlOf(A)).toBe(
      dialogHtml(
        "a",
        advisorHtml(content, [UserIcon, ChatIcon, SproutIcon], {
          lead: "診断結果を、そのまま使える<b>採用と定着のアドバイス</b>に変換します。",
          howto: `診断結果ページの <b>「</b><b>${SPARK} 採用向けAI解説を生成」</b> ボタンを押すだけ。数十秒でレポートが生成されます。`,
        }),
      ),
    );
  });

  it("D は A と同じ構成で、的・芽・吹き出し・握手のアイコンの付いた 4 つの項目と、使い方の太字「「✦ 育成・定着AI解説」」", () => {
    const content = ANNOUNCEMENTS[D];
    expect(content.items).toHaveLength(4);
    expect(htmlOf(D)).toBe(
      dialogHtml(
        "d",
        advisorHtml(content, [TargetIcon, SproutIcon, ChatIcon, HandshakeIcon], {
          lead: "在籍スタッフの診断結果を、現場の状況と掛け合わせて<b>育成と定着の打ち手</b>に変換します。",
          howto: `診断結果ページで <b>「</b><b>${SPARK} 育成・定着AI解説」</b> に切り替えて、現場の状況（8項目）を選ぶだけ。数十秒でレポートが生成されます。`,
        }),
      ),
    );
  });

  it("E は、札・2 行の見出し・リード・番号 1〜3 の付いた 3 つの文・注記（アイコンと使い方は無い）", () => {
    const { badge, titleLines, lead, items, note } = ANNOUNCEMENTS[E];
    const numbered = [1, 2, 3].map(
      (n) =>
        `<li><span class="ann-num">${n}</span><span>${items[n - 1]?.text ?? "なし"}</span></li>`,
    );
    expect(htmlOf(E)).toBe(
      dialogHtml(
        "e",
        '<div class="ann-box__body--e"><div class="ann-e">' +
          `<span class="ann-bd">${badge}</span><h2 id="ID">${titleLines.join("<br/>")}</h2>` +
          `<p class="ann-ld">${lead.map((part) => part.text).join("")}</p>` +
          `<ol>${numbered.join("")}</ol><p class="ann-nt">${note}</p></div></div>`,
      ),
    );
  });

  it("3 つのお知らせで使うクラス（.ann-）は、admin.css のお知らせの規則のクラスと過不足なく合う", () => {
    const used = ALL.flatMap((key) => [...htmlOf(key).matchAll(/ class="([^"]*)"/g)])
      .flatMap((match) => match[1]!.split(" "))
      .filter((name) => name.startsWith("ann-"));
    const styled = parseCssRules(readCss("app/(admin)/admin.css"))
      .flatMap((rule) => rule.selectors)
      .flatMap((selector) => selector.match(/\.ann-[\w-]+/g) ?? [])
      .map((name) => name.slice(1));
    expect(new Set(used).size).toBeGreaterThan(20);
    expect([...new Set(used)].sort()).toEqual([...new Set(styled)].sort());
  });
});

// ---- 動かす道具

type Modules = typeof AnnouncementGateModule & typeof AnnouncementDialogModule;
type DialogProps = ComponentProps<typeof AnnouncementDialogModule.AnnouncementDialog>;

/** 部品を読み込み直す（withLiveComponents が呼ぶたびに、閉じたキーの記憶も空から始まる。ページを読み込み直したのと同じ） */
const load = async (): Promise<Modules> => ({
  ...(await import("@/components/admin/announcements/AnnouncementGate")),
  ...(await import("@/components/admin/announcements/AnnouncementDialog")),
});

type Listener = (event: object) => void;
type Area = Readonly<Record<"left" | "right" | "top" | "bottom", number>>;
type Point = readonly [x: number, y: number];

/** 「閉じる」のある所（画面の座標。1440×900 でのおおよその位置。E と A は縁の 2px だけが重なる） */
const CLOSE_AREA = {
  E: { left: 464, right: 976, top: 667, bottom: 711 },
  D: { left: 464, right: 976, top: 817, bottom: 861 },
  A: { left: 464, right: 976, top: 709, bottom: 753 },
} as const satisfies Record<string, Area>;
/** E と A の「閉じる」が重なる所 */
const E_AND_A: Point = [720, 710];
const contains = (area: Area, [x, y]: Point): boolean =>
  area.left <= x && x <= area.right && area.top <= y && y <= area.bottom;

/**
 * 1 回押したこと。detail は、続けて押した何回目か（Enter・空白のキーは 0）。after は、今から何ミリ秒あとに押したか（離してクリックになった時刻）、
 * late は、押してから届くまでにかかった時間（画面が忙しいとき）。at は押した所（決めなければ「閉じる」の真ん中。キーで押したときの座標は 0, 0）
 */
interface Press {
  readonly detail?: number;
  readonly after?: number;
  readonly late?: number;
  readonly at?: Point;
}

/**
 * 偽の画面。お知らせの出来事を log に順に書き、時刻（clock.now。ページを開いてからのミリ秒）と描画のフレームは、テストが進める。focused は、
 * お知らせが開く前から焦点のある部品（無ければ body）
 */
function fakeWindow(focused: object | null = null) {
  const log: string[] = [];
  const clock = { now: 5_000 };
  const keydowns = new Set<Listener>();
  const presses = {
    pointerdown: new Set<Listener>(),
    mousedown: new Set<Listener>(),
    click: new Set<Listener>(),
  };
  const frames = new Map<number, () => void>();
  let lastFrame = 0;
  vi.spyOn(performance, "now").mockImplementation(() => clock.now);
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => {
    lastFrame += 1;
    frames.set(lastFrame, run);
    return lastFrame;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  const body = {
    tabIndex: 0,
    focus: (options: object) =>
      log.push(`body: 焦点 tabIndex=${body.tabIndex} ${JSON.stringify(options)}`),
    removeAttribute: (name: string) => log.push(`body: ${name} を外す`),
  };
  const page = { activeElement: focused ?? body };
  vi.stubGlobal("document", {
    body,
    get activeElement() {
      return page.activeElement;
    },
    addEventListener: (_type: string, listener: Listener) => keydowns.add(listener),
    removeEventListener: (_type: string, listener: Listener) => keydowns.delete(listener),
  });
  /** window に付けた関数の置き場所（React より先に受ける、捕捉（true）のものだけ） */
  const capturedOn = (type: string, capture: unknown): Set<Listener> => {
    if (capture !== true) throw new Error(`捕捉でない: ${type}`);
    return presses[type as keyof typeof presses];
  };
  vi.stubGlobal("window", {
    addEventListener: (type: string, listener: Listener, capture: unknown) =>
      capturedOn(type, capture).add(listener),
    removeEventListener: (type: string, listener: Listener, capture: unknown) =>
      capturedOn(type, capture).delete(listener),
  });
  return {
    log,
    clock,
    page,
    /** document に付けた keydown の関数（フックが Esc を止める） */
    keydowns,
    /** window に付けた関数の数（続けて押した分を見ていれば 3（押し下げの 2 つとクリック）、見ていなければ 0） */
    watching: () => presses.pointerdown.size + presses.mousedown.size + presses.click.size,
    /**
     * 画面の at を押し、押し下げ（down。pointerdown と mousedown）と、離したあとのクリック（click）が、その所にあるものへ届いたか（window で
     * 止められなかったか）を返す。止めるときは、既定の動き（リンクの移動・文字の選択）と、React に届くことの両方を止めることも見る。キーで
     * 押したとき（detail が 0）は、クリックだけ
     */
    pressAt: (at: Point, { detail = 1, after = 0, late = 0 }: Press = {}) => {
      const pressedAt = clock.now + after;
      clock.now = pressedAt + late;
      const [clientX, clientY] = at;
      const reaches = (type: keyof typeof presses, timeStamp: number): boolean => {
        const [preventDefault, stopPropagation] = [vi.fn(), vi.fn()];
        for (const listener of [...presses[type]]) {
          listener({ type, timeStamp, clientX, clientY, preventDefault, stopPropagation });
        }
        const stopped = [preventDefault, stopPropagation].map((stop) => stop.mock.calls.length > 0);
        expect(stopped[0], type).toBe(stopped[1]);
        return !stopped[0];
      };
      const [down = false, mousedown = false] =
        detail > 0
          ? (["pointerdown", "mousedown"] as const).map((type) => reaches(type, pressedAt - HOLD))
          : [];
      expect(mousedown, "mousedown").toBe(down);
      return { down, click: reaches("click", pressedAt), pressedAt };
    },
    /** 次の描画のフレーム */
    nextFrame: () => {
      const runs = [...frames.values()];
      frames.clear();
      for (const run of runs) run();
    },
  };
}
type FakeWindow = ReturnType<typeof fakeWindow>;

/** 描いてから開く（effect が動く）までの時間（ミリ秒） */
const MOUNT = 50;
/** ボタンを押し下げてから、離してクリックになるまでの時間（ミリ秒） */
const HOLD = 80;

/**
 * お知らせ 1 つを開く。dialog の代わりに、出来事を記録する偽の要素を入れる。焦点は、ブラウザと同じに、開くと「閉じる」へ移り（フックが指す要素に
 * ボタンが入っているときだけ）、閉じると開く前の部品へ戻る。「閉じる」の大きさは、開いている間だけ測れる
 */
function openDialog(
  { AnnouncementDialog: Dialog }: Modules,
  mount: Mount,
  { log, clock, page, pressAt }: FakeWindow,
  props: DialogProps,
) {
  const name = NAMES[props.content.key];
  const area: Area = CLOSE_AREA[name];
  const closeButton = {
    focus: () => {
      page.activeElement = closeButton;
      log.push(`${name}: 焦点`);
    },
    getBoundingClientRect: () => (layer.open ? area : { left: 0, right: 0, top: 0, bottom: 0 }),
  };
  let before: object = page.activeElement;
  const layer = {
    open: false,
    showModal: () => {
      layer.open = true;
      before = page.activeElement;
      log.push(`${name}: 開く`);
    },
    close: () => {
      layer.open = false;
      page.activeElement = before;
      log.push(`${name}: 閉じる`);
    },
    contains: (element: unknown) => element === closeButton,
    scrollTo: (left: number, top: number) => log.push(`${name}: 位置 ${left}, ${top}`),
    querySelector: (selector: string) => (/(^|, )button\b/.test(selector) ? closeButton : null),
  };
  const live: LiveComponent<DialogProps> = mount(Dialog, props, {
    attach: (tree) => {
      clock.now += MOUNT;
      (onlyElement(tree, "dialog").props.ref as { current: unknown }).current = layer;
    },
  });
  const button = () => onlyElement(live.tree(), "button").props;
  const center: Point = [(area.left + area.right) / 2, (area.top + area.bottom) / 2];
  return {
    layer,
    live,
    /** 押す。キーは焦点のある「閉じる」に、マウスと指は at にあるものに届く（「閉じる」の外なら、何も起きない） */
    press: (options: Press = {}) => {
      const { detail = 1, at = center } = options;
      const { click, pressedAt } = pressAt(detail === 0 ? [0, 0] : at, options);
      if (!click || (detail > 0 && !contains(area, at))) return;
      (button().onClick as Listener)({ detail, timeStamp: pressedAt, currentTarget: closeButton });
    },
    /** キーを押し下げ、ブラウザの既定の動きを止めたかを返す（repeat は、押し続けたときの自動の繰り返し） */
    keyDown: (key: string, repeat: boolean): boolean => {
      const preventDefault = vi.fn();
      (button().onKeyDown as Listener)({ key, repeat, preventDefault });
      return preventDefault.mock.calls.length > 0;
    },
  };
}

/** 開いたときの出来事（先頭に戻すのは、すぐと、次のフレームの 2 回） */
const opened = (name: string): string[] => [
  `${name}: 開く`,
  `${name}: 焦点`,
  `${name}: 位置 0, 0`,
  `${name}: 位置 0, 0`,
];

/** 次の Tab がページの先頭から始まるようにしたときの出来事（body に一度だけ焦点を移し、焦点を受けない元の形に戻す） */
const FOCUS_RESTARTED = ['body: 焦点 tabIndex=-1 {"preventScroll":true}', "body: tabindex を外す"];

/**
 * 管理画面 1 つ。AnnouncementGate が返したお知らせを、React と同じに、key が替わるたびに前のものを外してから作り直す（同じ key なら props だけを
 * 替える）
 */
function openPage(
  modules: Modules,
  mount: Mount,
  screen: FakeWindow,
  pending: readonly AnnouncementKey[],
) {
  const gate = mount(modules.AnnouncementGate, { pending });
  let shown: {
    readonly key: string | null;
    readonly name: string;
    readonly dialog: ReturnType<typeof openDialog>;
  } | null = null;
  const redraw = () => {
    const node = gate.tree();
    if (node === null) {
      shown?.dialog.live.unmount();
      shown = null;
      return;
    }
    const { key, props } = onlyElement(node, modules.AnnouncementDialog);
    const dialogProps = props as unknown as DialogProps;
    if (shown !== null && shown.key === key) {
      shown.dialog.live.update(dialogProps);
      return;
    }
    shown?.dialog.live.unmount();
    shown = {
      key,
      name: NAMES[dialogProps.content.key],
      dialog: openDialog(modules, mount, screen, dialogProps),
    };
  };
  const dialogNow = () => {
    if (shown === null) throw new Error("お知らせが出ていない");
    return shown.dialog;
  };
  const press = (options: Press = {}) => {
    dialogNow().press(options);
    redraw();
  };
  redraw();
  return {
    /** 出ているお知らせ（無ければ null）。応答が届いて部品の状態が変わっていれば、描き直してから見る */
    shown: () => {
      redraw();
      return shown?.name ?? null;
    },
    press,
    /** Enter を押し下げる。止められなければ、ブラウザは、焦点のある「閉じる」を押したことにする（detail は 0） */
    enter: (repeat: boolean, after: number) => {
      screen.clock.now += after;
      if (!dialogNow().keyDown("Enter", repeat)) press({ detail: 0 });
    },
    /** 画面の読み直し（router.refresh()）で、サーバが渡し直した */
    refresh: (next: readonly AnnouncementKey[]) => {
      gate.update({ pending: next });
      redraw();
    },
    /** 別の画面へ移る（この画面の部品が外れる） */
    leave: () => {
      shown?.dialog.live.unmount();
      gate.unmount();
    },
  };
}

/** 見てから押すまでの時間（ミリ秒。操作を受けない 0.5 秒より長い） */
const READ = 3_000;

describe("M7-misc-15 お知らせ 1 つの開閉（AnnouncementDialog。11-8 §2.8.2）", () => {
  /** お知らせ 1 つ（content は key のもの）を開いて動かす。onClose も log に書く */
  const withDialog = (
    key: AnnouncementKey,
    run: (dialog: ReturnType<typeof openDialog>, screen: FakeWindow) => void,
  ) =>
    withLiveComponents(load, (modules, mount) => {
      const screen = fakeWindow();
      const onClose = () => screen.log.push(`${NAMES[key]}: onClose`);
      const content = ANNOUNCEMENTS[key];
      run(openDialog(modules, mount, screen, { content, last: false, onClose }), screen);
    });

  it("ポップアップのフック（useModalDialog）を、open=true と、Esc でも暗幕のクリックでも閉じない指定（ANNOUNCEMENT_DIALOG_OPTIONS）だけで呼ぶ（onClose は渡さない）", async () => {
    const calls: ModalDialogOptions[] = [];
    await withLiveComponents(
      load,
      (modules, mount) => {
        fakeWindow();
        const props = { content: ANNOUNCEMENTS[E], last: false, onClose: () => undefined };
        mount(modules.AnnouncementDialog, props);
      },
      {
        "@/components/ui/useModalDialog": () => ({
          useModalDialog: (options: ModalDialogOptions) => {
            calls.push(options);
            return { ref: { current: null } };
          },
        }),
      },
    );
    expect(calls).toEqual([{ open: true, closeOnEsc: false, closeOnBackdrop: false }]);
    expect(ANNOUNCEMENT_DIALOG_OPTIONS).toEqual({ closeOnEsc: false, closeOnBackdrop: false });
  });

  it("Esc（keydown と cancel）を止め、暗幕（dialog 要素自身）のクリックでも閉じない。Esc のほかのキーは止めない。ブラウザの側で閉じたとき（close の事件）は見ない（既読にせず、次も開かない）。外れたら、keydown を見るのをやめる", async () => {
    await withDialog(E, ({ layer, live }, { keydowns, log }) => {
      log.length = 0;
      const [onKeyDown, ...others] = [...keydowns];
      expect(others).toEqual([]);
      const stopped = (key: string) => {
        const preventDefault = vi.fn();
        onKeyDown!({ key, preventDefault });
        return preventDefault.mock.calls.length;
      };
      expect([stopped("Escape"), stopped("Tab"), stopped("PageDown")]).toEqual([1, 0, 0]);
      const { onCancel, onClick, ...rest } = onlyElement(live.tree(), "dialog").props;
      expect(Object.keys(rest).filter((name) => name.startsWith("on"))).toEqual([]);
      const preventDefault = vi.fn();
      (onCancel as Listener)({ preventDefault });
      expect(preventDefault).toHaveBeenCalledTimes(1);
      const self = {};
      (onClick as Listener)({ target: self, currentTarget: self, detail: 1 });
      expect(log).toEqual([]);
      expect(layer.open).toBe(true);
      live.unmount();
      expect(keydowns.size).toBe(0);
    });
  });

  it("開いて「閉じる」に焦点を移したあと、層を先頭に戻す。戻すのは、すぐに 1 回と、次の描画のフレームでもう 1 回だけ（焦点は動かさない）", async () => {
    await withDialog(D, (_dialog, { log, nextFrame }) => {
      expect(log).toEqual(opened("D").slice(0, 3));
      nextFrame();
      expect(log).toEqual(opened("D"));
      nextFrame();
      expect(log).toEqual(opened("D"));
    });
  });

  it("次のフレームより前に外れたら、待っている分を取り消す", async () => {
    await withDialog(D, ({ live }, { log, nextFrame }) => {
      live.unmount();
      nextFrame();
      expect(log).toEqual(opened("D").slice(0, 3));
    });
  });

  it("「閉じる」を 1 回押すと（マウス・指は detail 1、Enter・空白のキーは 0）、dialog を閉じてから onClose を 1 回呼ぶ", async () => {
    for (const detail of [0, 1]) {
      await withDialog(A, ({ layer, press }, { log }) => {
        log.length = 0;
        press({ detail, after: READ });
        expect(log, String(detail)).toEqual(["A: 閉じる", "A: onClose"]);
        expect(layer.open).toBe(false);
      });
    }
  });

  it("開いてから 0.5 秒までに押した分では閉じない（499 ミリ秒では閉じず、500 ミリ秒からは閉じる）。0.5 秒は開いた時から数え、次のフレームで数え直さない。押した時刻で見るので、画面が忙しくて遅れて届いた分も、開くより前に押した分も閉じない。その間も「閉じる」の属性は変わらない", async () => {
    for (const detail of [0, 1]) {
      for (const [after, late, closes] of [
        [0, 0, false],
        [499, 0, false],
        [499, 1_000, false],
        [-200, 1_000, false],
        [-2_000, 3_000, false],
        [500, 0, true],
        [501, 0, true],
      ] as const) {
        await withDialog(A, ({ live, press }, { clock, log, nextFrame }) => {
          clock.now += 16;
          nextFrame();
          log.length = 0;
          const before = Object.keys(onlyElement(live.tree(), "button").props).sort();
          expect(before).toEqual(["children", "className", "onClick", "onKeyDown", "type"]);
          press({ detail, after: after - 16, late });
          expect(log, `${detail}・${after}・${late}`).toEqual(
            closes ? ["A: 閉じる", "A: onClose"] : [],
          );
          expect(Object.keys(onlyElement(live.tree(), "button").props).sort()).toEqual(before);
        });
      }
    }
  });

  it("前に押してから 0.5 秒までに押した分では閉じない。閉じなかった分も「前に押した」に数えるので、続けて押している間は、何回押しても（detail が 1 に戻っても）閉じない。0.5 秒あけて押すと、detail が 2 以上でも閉じる", async () => {
    for (const detail of [0, 1, 2]) {
      await withDialog(A, ({ press }, { log }) => {
        log.length = 0;
        for (let count = 0; count < 12; count += 1) press({ detail: (count % 3) + 1, after: 499 });
        expect(log, String(detail)).toEqual([]);
        press({ detail, after: 500 });
        expect(log, String(detail)).toEqual(["A: 閉じる", "A: onClose"]);
      });
    }
  });

  it("開くより前に押した分が遅れて届いたあと、開いてから 0.5 秒までにもう一度押しても閉じない（前に押してから 0.5 秒より後でも）", async () => {
    await withDialog(A, ({ press }, { clock, log }) => {
      log.length = 0;
      press({ after: -450, late: 460 }); // 開く 0.45 秒前に押した分が、開いた 0.01 秒あとに届く
      press({ after: 90 }); // 開いてから 0.1 秒（前に押してから 0.55 秒）
      expect(log).toEqual([]);
      clock.now += READ;
      press();
      expect(log).toEqual(["A: 閉じる", "A: onClose"]);
    });
  });

  it("ページの時計と合わない、小さい値の timeStamp が届くブラウザがあっても、閉じられなくならない（2 回目からは、前に押した時刻との差で決まる）", async () => {
    await withDialog(A, ({ live }, { log }) => {
      log.length = 0;
      const currentTarget = { getBoundingClientRect: () => CLOSE_AREA.A };
      const press = (timeStamp: number) =>
        (onlyElement(live.tree(), "button").props.onClick as Listener)({
          detail: 0,
          timeStamp,
          currentTarget,
        });
      press(1);
      expect(log).toEqual([]);
      press(600);
      expect(log).toEqual(["A: 閉じる", "A: onClose"]);
    });
  });

  it("Enter を押し続けたときの自動の繰り返し（repeat）だけを止める。1 回目の Enter と、空白のキー・Tab は止めない", async () => {
    await withDialog(A, ({ keyDown }) => {
      expect(keyDown("Enter", true)).toBe(true);
      expect(keyDown("Enter", false)).toBe(false);
      for (const key of [" ", "Tab"]) {
        expect([keyDown(key, false), keyDown(key, true)], key).toEqual([false, false]);
      }
    });
  });
});

describe("M7-misc-15 1 つずつ順に出す（AnnouncementGate。11-8 §2.8.1・§2.8.2）", () => {
  it("サーバの描画は、渡された並びの先頭のお知らせ 1 つだけ（閉じた形）。何度描いても同じで、空なら何も描かない", () => {
    const gate = (pending: readonly AnnouncementKey[]) =>
      renderToStaticMarkup(createElement(AnnouncementGate, { pending })).replace(
        / (aria-labelledby|id)="[^"]*"/g,
        ' $1="ID"',
      );
    for (const pending of [[E, D, A], [E, D, A], [E, A], [D, A], [A], [E]] as const) {
      expect(gate(pending), pending.join()).toBe(htmlOf(pending[0]));
    }
    expect(gate([])).toBe("");
  });

  it("渡された順（E → D → A）に 1 つずつ開く。「閉じる」を押すと、dialog を閉じ、そのキーで既読の API を 1 回呼び、応答を待たずに次を開く。最後を閉じると、何も描かず、body に一度だけ焦点を移す", async () => {
    await withLiveComponents(load, async (modules, mount) => {
      const screen = fakeWindow();
      const requests = [
        heldRequest<undefined>(),
        heldRequest<undefined>(),
        heldRequest<undefined>(),
      ];
      dismissAnnouncement.mockImplementation((key) => {
        screen.log.push(`${NAMES[key]}: 既読の API`);
        return requests[dismissAnnouncement.mock.calls.length - 1]!.answered;
      });
      const page = openPage(modules, mount, screen, ALL);
      const shown = [page.shown()];
      for (let count = 0; count < 3; count += 1) {
        screen.nextFrame();
        page.press({ after: READ });
        shown.push(page.shown());
      }
      expect(shown).toEqual(["E", "D", "A", null]);
      const flow = ["E", "D", "A"].flatMap((name) => [
        ...opened(name),
        `${name}: 閉じる`,
        ...(name === "A" ? FOCUS_RESTARTED : []),
        `${name}: 既読の API`,
      ]);
      expect(screen.log).toEqual(flow);
      expect(dismissAnnouncement.mock.calls).toEqual([[E], [D], [A]]);
      // 応答が届いても、何も起きない
      for (const request of requests) await request.succeed(undefined);
      expect(page.shown()).toBeNull();
      expect(screen.log).toEqual(flow);
    });
  });

  it("既読の API が失敗しても、次を開く。通知を出さず、API を呼び直さず、捕まらない例外も残らない", async () => {
    const show = vi.fn();
    const uncaught = vi.fn();
    process.on("unhandledRejection", uncaught);
    try {
      await withLiveComponents(
        load,
        async (modules, mount) => {
          dismissAnnouncement.mockImplementation(() => Promise.reject(new Error("通信の失敗")));
          const page = openPage(modules, mount, fakeWindow(), [E, D]);
          page.press({ after: READ });
          await settle();
          expect(page.shown()).toBe("D");
          page.press({ after: READ });
          await settle();
          expect(page.shown()).toBeNull();
        },
        { "@/components/ui/Toast": () => ({ useToast: () => ({ show }) }) },
      );
      expect(dismissAnnouncement.mock.calls).toEqual([[E], [D]]);
      expect(show).not.toHaveBeenCalled();
      expect(uncaught).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", uncaught);
    }
  });

  it("閉じたお知らせは、サーバがまだ未読として渡しても、同じタブの別の画面では出さない（保存の途中でも、失敗したあとでも）。ページを読み込み直すと、渡された先頭からまた出す", async () => {
    for (const save of ["途中", "失敗"]) {
      dismissAnnouncement.mockImplementation(() =>
        save === "途中" ? new Promise(() => undefined) : Promise.reject(new Error("失敗")),
      );
      await withLiveComponents(load, async (modules, mount) => {
        const screen = fakeWindow();
        const list = openPage(modules, mount, screen, ALL);
        expect(list.shown(), save).toBe("E");
        list.press({ after: READ });
        list.press({ after: READ });
        await settle();
        list.leave();
        const classification = openPage(modules, mount, screen, ALL);
        expect(classification.shown(), save).toBe("A");
        classification.press({ after: READ });
        classification.leave();
        const detail = openPage(modules, mount, screen, ALL);
        expect(detail.shown(), save).toBeNull();
        detail.leave();
      });
      await withLiveComponents(load, (modules, mount) => {
        expect(openPage(modules, mount, fakeWindow(), ALL).shown(), save).toBe("E");
      });
    }
  });

  it("画面の読み直しで渡された並びが変わっても、次を飛ばさず、閉じたものを出し直さない。出ているお知らせは、開き直さない", async () => {
    await withLiveComponents(load, (modules, mount) => {
      const screen = fakeWindow();
      const page = openPage(modules, mount, screen, ALL);
      page.press({ after: READ });
      screen.nextFrame();
      screen.log.length = 0;
      page.refresh([D, A]); // E の既読が保存されたあとの読み直し
      expect(page.shown()).toBe("D");
      page.refresh(ALL); // 保存される前に読んだものが届いた
      expect(page.shown()).toBe("D");
      expect(screen.log).toEqual([]);
      page.press({ after: READ });
      expect(page.shown()).toBe("A");
      page.refresh([A]);
      expect(page.shown()).toBe("A");
      page.press({ after: READ });
      page.refresh([]);
      expect(page.shown()).toBeNull();
      expect(dismissAnnouncement.mock.calls).toEqual([[E], [D], [A]]);
    });
  });
});

describe("M7-misc-15 続けて押したとき・押し続けたとき（E → A。前のお知らせの続きの操作で、次のお知らせを閉じない。11-8 §2.8.2）", () => {
  it.each([
    ["二重クリック（0.15 秒おき）", { gap: 150, details: [1, 2] }],
    ["間のあいた二重クリック（0.45 秒おき）", { gap: 450, details: [1, 2] }],
    [
      "マウスで 0.25 秒おきに 8 回（detail が 1 に戻る）",
      { gap: 250, details: [1, 2, 3, 1, 2, 3, 1, 2] },
    ],
    [
      "マウスで 0.45 秒おきに 8 回（detail が増え続ける）",
      { gap: 450, details: [1, 2, 3, 4, 5, 6, 7, 8] },
    ],
    ["指で 0.3 秒おきに 6 回（detail が 1 のまま）", { gap: 300, details: [1, 1, 1, 1, 1, 1] }],
    ["Enter を 0.2 秒おきに 6 回（detail は 0）", { gap: 200, details: [0, 0, 0, 0, 0, 0] }],
  ] as const)(
    "%s: 押すのが E と A の「閉じる」の重なる所でも、E だけが閉じ、A は出たままで、既読の API も E の 1 回だけ。見てから 1 回押すと A も閉じる",
    async (_label, { gap, details }) => {
      await withLiveComponents(load, (modules, mount) => {
        const page = openPage(modules, mount, fakeWindow(), [E, A]);
        details.forEach((detail, i) => {
          // 2 回目は、A が開くまでの時間を含めて、前に押してから gap
          const after = i === 0 ? READ : i === 1 ? gap - MOUNT : gap;
          page.press({ detail, after, at: E_AND_A });
        });
        expect(page.shown()).toBe("A");
        expect(dismissAnnouncement.mock.calls).toEqual([[E]]);
        page.press({ after: READ, at: E_AND_A });
        expect(page.shown()).toBeNull();
        expect(dismissAnnouncement.mock.calls).toEqual([[E], [A]]);
      });
    },
  );

  it("続けて押した分は、次のお知らせの文にも届かない（文字の選択などの既定の動きも止める）。止めるのは、押した「閉じる」のあった所だけで、ほかの所を押した分は届く。次のお知らせの「閉じる」の上に動かして押しても、開いてから 0.5 秒までは閉じない", async () => {
    await withLiveComponents(load, (modules, mount) => {
      const screen = fakeWindow();
      const page = openPage(modules, mount, screen, [E, A]);
      const text: Point = [720, 680]; // E の「閉じる」の中ほど。A では使い方の文の下
      page.press({ after: READ, at: text });
      for (const detail of [2, 3]) {
        const reached = screen.pressAt(text, { detail, after: 150 });
        expect(reached, String(detail)).toMatchObject({ down: false, click: false });
      }
      expect(screen.watching()).toBe(3);
      page.press({ after: 50 }); // A の「閉じる」の真ん中（開いてから 0.35 秒）
      expect(screen.watching()).toBe(0);
      expect(page.shown()).toBe("A");
      page.press({ after: READ });
      expect(page.shown()).toBeNull();
    });
  });

  it("0.56 秒おきに 1 回ずつ押すと、押すたびに 1 つ閉じる（間は、クリックからクリックまで。押し下げている時間は数えない）", async () => {
    await withLiveComponents(load, (modules, mount) => {
      const page = openPage(modules, mount, fakeWindow(), [E, A]);
      page.press({ after: READ, at: E_AND_A });
      expect(page.shown()).toBe("A");
      page.press({ after: 560 - MOUNT, at: E_AND_A });
      expect(page.shown()).toBeNull();
      expect(dismissAnnouncement.mock.calls).toEqual([[E], [A]]);
    });
  });

  it("Enter を押し続けても（0.5 秒あとから 30 ミリ秒ごとの自動の繰り返し）、E だけが閉じ、A は出たまま。離してからもう一度押すと A も閉じる", async () => {
    await withLiveComponents(load, (modules, mount) => {
      const page = openPage(modules, mount, fakeWindow(), [E, A]);
      page.enter(false, READ);
      expect(page.shown()).toBe("A");
      page.enter(true, 500);
      for (let count = 0; count < 20; count += 1) page.enter(true, 30);
      expect(page.shown()).toBe("A");
      expect(dismissAnnouncement.mock.calls).toEqual([[E]]);
      page.enter(false, READ);
      expect(page.shown()).toBeNull();
      expect(dismissAnnouncement.mock.calls).toEqual([[E], [A]]);
    });
  });
});

describe("M7-misc-15 最後のお知らせを閉じて、下の画面に戻ったとき（11-8 §2.8.2）", () => {
  /** A だけのお知らせを開き、閉じてから run を呼ぶ */
  const afterLast = (run: (screen: FakeWindow) => void, focused: object | null = null) =>
    withLiveComponents(load, (modules, mount) => {
      const screen = fakeWindow(focused);
      const page = openPage(modules, mount, screen, [A]);
      page.press({ after: READ });
      expect(page.shown()).toBeNull();
      run(screen);
    });
  const { left, right, top, bottom } = CLOSE_AREA.A;

  it("「閉じる」のあった所を続けて押した分（前のクリックから 0.5 秒まで。止めた分も数える）は、何回でも、押し下げもクリックも下の画面に届かない。0.5 秒あけたクリックから届き、そのあとは見ない", async () => {
    await afterLast(({ pressAt, watching }) => {
      const at: Point = [720, 731];
      for (let count = 0; count < 5; count += 1) {
        expect(pressAt(at, { after: 499 })).toMatchObject({ down: false, click: false });
      }
      expect(watching()).toBe(3);
      expect(pressAt(at, { after: 500 }).click).toBe(true);
      expect(watching()).toBe(0);
      expect(pressAt(at, { after: 10 })).toMatchObject({ down: true, click: true });
    });
  });

  it.each<[string, Point, boolean]>([
    ["左上の角", [left, top], false],
    ["右下の角", [right, bottom], false],
    ["左へ 1px 外", [left - 1, top], true],
    ["右へ 1px 外", [right + 1, bottom], true],
    ["上へ 1px 外", [left, top - 1], true],
    ["下へ 1px 外", [right, bottom + 1], true],
  ])(
    "止めるのは「閉じる」のあった所だけ: %s（すぐ押したとき）",
    async (_label, at, reachesPage) => {
      await afterLast(({ pressAt, watching }) => {
        const reached = pressAt(at, { after: 100 });
        expect(reached).toMatchObject({ down: reachesPage, click: reachesPage });
        expect(watching()).toBe(reachesPage ? 0 : 3);
      });
    },
  );

  it("開く前にどの部品にも焦点が無ければ（ページを開いた直後と同じ）、body に一度だけ焦点を移す（次の Tab を先頭の部品から始めるため。ページは動かさず、body は焦点を受けない元の形に戻す）。閉じたお知らせの中に焦点が残るブラウザでも同じ", async () => {
    await afterLast(({ log }) => expect(log.slice(-2)).toEqual(FOCUS_RESTARTED));
    await withLiveComponents(load, (modules, mount) => {
      const screen = fakeWindow();
      const onClose = () => screen.log.push("A: onClose");
      const props = { content: ANNOUNCEMENTS[A], last: true, onClose };
      const { layer, press } = openDialog(modules, mount, screen, props);
      layer.close = () => void screen.log.push("A: 閉じる"); // 焦点を動かさない
      screen.log.length = 0;
      press({ after: READ });
      expect(screen.log).toEqual(["A: 閉じる", ...FOCUS_RESTARTED, "A: onClose"]);
    });
  });

  it("開く前から焦点のあった部品（入力の途中だった欄など）があれば、焦点はそこへ戻ったままで、body に移さない", async () => {
    const field = {};
    await afterLast(({ log, page }) => {
      expect(page.activeElement).toBe(field);
      expect(log.filter((line) => line.startsWith("body"))).toEqual([]);
    }, field);
  });
});
