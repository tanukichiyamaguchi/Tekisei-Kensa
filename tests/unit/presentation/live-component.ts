// 部品の単体テストの補助。部品が返した React の要素の木を読む・押す関数と、部品 1 つを、
// 状態と effect を持ったまま描き直す withLiveComponents。後ろの補助は、DOM のライブラリを足さずに、押した・書き換えた・応答が届いた・外れた
// あとの部品を見るためのもの（renderToStaticMarkup は 1 回描くだけで、状態が変わらず、effect も動かない）。react のフックを下の小さな代わりに
// 差し替えて部品を読み込み直し、部品の関数を直接呼ぶ。
//   - 代わりがあるのは useState・useRef・useEffect・useLayoutEffect・useId・useCallback・useMemo。ほかのフック（useContext など）を使う
//     部品には使えない（通知の useToast などは mocks で差し替える）
//   - 返るのは部品が返した React の要素の木で、子の部品は描かない（props とイベントの関数を読む）。子を見るときは、その要素の type と props を
//     もう 1 つ mount する
//   - 描き直しは、tree() を呼んだときにまとめて行う。前に取り出した木の関数を続けて呼ぶと、描き直す前にもう一度押したのと同じになる
//   - ref は空のまま（DOM が無い）。要るときは、attach で、描いた木の ref に偽の要素を入れる（effect の前に 1 度だけ呼ぶ）
import type * as ReactModule from "react";
import { isValidElement, type EffectCallback, type ReactElement, type ReactNode } from "react";
import { expect, vi } from "vitest";

// ---- 部品が返した木を読む・押す（子の部品は描く前の要素のまま。props とイベントの関数を読む）

export type TreeElement = ReactElement<Record<string, unknown>>;

/** 木の中の要素を上から（children をたどる） */
export function elementsIn(node: ReactNode): TreeElement[] {
  if (Array.isArray(node)) return node.flatMap(elementsIn);
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [node, ...elementsIn(node.props.children as ReactNode)];
}
/** 木の中のただ 1 つの要素（type が部品か要素の名前） */
export function onlyElement(node: ReactNode, type: unknown): TreeElement {
  const hits = elementsIn(node).filter((element) => element.type === type);
  expect(hits).toHaveLength(1);
  return hits[0]!;
}
/**
 * 木の中の、name の props を持つただ 1 つの要素の props（withLiveComponents が読み込み直した部品の子は、テストの上で import した部品とは
 * 別のものなので、type でなく props の名前で引く）
 */
export function propsWith(node: ReactNode, name: string): Record<string, unknown> {
  const hits = elementsIn(node).filter((element) => name in element.props);
  expect(hits, name).toHaveLength(1);
  return hits[0]!.props;
}
/** ボタンを押す。focus は、押したボタンの focus()（ポップアップを開くボタンが呼ぶ） */
export const click = (element: TreeElement, focus: () => void = () => undefined): void =>
  (element.props.onClick as (event: object) => void)({ currentTarget: { focus } });
/** 欄（input）を書き換える */
export const typeInto = (input: TreeElement, value: string): void =>
  (input.props.onChange as (event: object) => void)({ target: { value } });
/** form の submit（ページを読み込み直さないことも見る） */
export function submitForm(form: TreeElement): void {
  const preventDefault = vi.fn();
  (form.props.onSubmit as (event: object) => void)({ preventDefault });
  expect(preventDefault).toHaveBeenCalledTimes(1);
}

/** 待っている Promise の続きを終わらせる */
export const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** 応答を待っている要求。succeed・fail は、そのあとの処理まで終わるのを待つ */
export function heldRequest<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const answered = new Promise<T>((ok, ng) => {
    resolve = ok;
    reject = ng;
  });
  return {
    answered,
    succeed: (value: T) => {
      resolve(value);
      return settle();
    },
    fail: (error: unknown) => {
      reject(error);
      return settle();
    },
  };
}

// ---- 状態と effect を持ったまま描き直す

type Deps = readonly unknown[] | undefined;

/** フック 1 つの覚え（呼ばれた順に並ぶ） */
interface Slot {
  value: unknown;
  deps: Deps;
  /** 動かした effect が返した片付け */
  cleanup: ReturnType<EffectCallback>;
}

interface Instance {
  readonly slots: Slot[];
  /** 次に呼ばれるフックの番号 */
  next: number;
  /** この描画のあとに動かす effect（useLayoutEffect と useEffect） */
  effects: Record<"layout" | "passive", { readonly slot: Slot; readonly run: EffectCallback }[]>;
  dirty: boolean;
  mounted: boolean;
}

let rendering: Instance | null = null;

/** 今の描画の、次のフックの覚え（初めての描画では init の値で作る） */
function useSlot(init: () => unknown): { readonly slot: Slot; readonly instance: Instance } {
  const instance = rendering;
  if (instance === null) throw new Error("フックを部品の描画の外で呼んでいる");
  const at = instance.next;
  instance.next += 1;
  const slot = (instance.slots[at] ??= { value: init(), deps: undefined, cleanup: undefined });
  return { slot, instance };
}

const changed = (before: Deps, after: Deps): boolean =>
  before === undefined ||
  after === undefined ||
  after.length !== before.length ||
  after.some((value, i) => !Object.is(value, before[i]));

function useMemoized(create: () => unknown, deps: Deps): unknown {
  const { slot } = useSlot(() => undefined);
  if (changed(slot.deps, deps)) {
    slot.value = create();
    slot.deps = deps;
  }
  return slot.value;
}

const effectHook =
  (phase: "layout" | "passive") =>
  (run: EffectCallback, deps?: Deps): void => {
    const { slot, instance } = useSlot(() => undefined);
    if (changed(slot.deps, deps)) instance.effects[phase].push({ slot, run });
    slot.deps = deps;
  };

let lastId = 0;

const HOOKS = {
  useState: (initial: unknown) => {
    const { slot, instance } = useSlot(() =>
      typeof initial === "function" ? (initial as () => unknown)() : initial,
    );
    const set = (update: unknown) => {
      if (!instance.mounted) return; // 外れたあとの変更は捨てる
      const value =
        typeof update === "function"
          ? (update as (current: unknown) => unknown)(slot.value)
          : update;
      if (Object.is(value, slot.value)) return;
      slot.value = value;
      instance.dirty = true;
    };
    return [slot.value, set];
  },
  useRef: (initial: unknown) => useSlot(() => ({ current: initial })).slot.value,
  useId: () =>
    useSlot(() => {
      lastId += 1;
      return `live-${lastId}`;
    }).slot.value,
  useMemo: useMemoized,
  useCallback: (callback: unknown, deps: Deps) => useMemoized(() => callback, deps),
  useEffect: effectHook("passive"),
  useLayoutEffect: effectHook("layout"),
};

/** mount した部品 */
export interface LiveComponent<P> {
  /** 今の木（状態が変わっていれば、描き直しと effect を済ませてから返す） */
  readonly tree: () => ReactNode;
  /** 呼ぶ側が props を変えて描き直した */
  readonly update: (props: P) => void;
  /** 部品が外れた（effect の片付けを動かす） */
  readonly unmount: () => void;
}

export interface MountOptions {
  /** 描いた木の ref に偽の要素を入れる（初めの effect の前に 1 度だけ） */
  readonly attach?: (tree: ReactNode) => void;
  /** 開発の StrictMode のように、初めの effect を、片付けてもう一度動かす */
  readonly strict?: boolean;
  /**
   * 初めの useLayoutEffect のあと、useEffect の前に、ブラウザがほかの操作（クリックなど）を処理するところ（描いた木を渡す）。useLayoutEffect が
   * 状態を変えたときは、React はブラウザに戻る前に描き直しまで済ませるので、呼ばない
   */
  readonly beforePassive?: (tree: ReactNode) => void;
}

function mount<P extends object>(
  component: (props: P) => ReactNode,
  initialProps: P,
  { attach, strict = false, beforePassive }: MountOptions = {},
): LiveComponent<P> {
  let props = initialProps;
  let tree: ReactNode = null;
  const instance: Instance = {
    slots: [],
    next: 0,
    effects: { layout: [], passive: [] },
    dirty: true,
    mounted: true,
  };
  const cleanUp = (slot: Slot) => {
    slot.cleanup?.();
    slot.cleanup = undefined;
  };
  const render = () => {
    const before = rendering;
    rendering = instance;
    instance.next = 0;
    instance.effects = { layout: [], passive: [] };
    try {
      tree = component(props);
    } finally {
      rendering = before;
    }
  };
  /** 依存が変わった effect を、片付けを全部済ませてから、書いた順に動かす */
  const runEffects = (between?: (tree: ReactNode) => void) => {
    const { layout, passive } = instance.effects;
    for (const effects of [layout, passive]) {
      if (effects === passive && !instance.dirty) between?.(tree);
      for (const { slot } of effects) cleanUp(slot);
      for (const { slot, run } of effects) slot.cleanup = run();
    }
  };
  const flush = () => {
    for (let count = 0; instance.dirty; count += 1) {
      if (count > 50) throw new Error("描き直しが止まらない");
      instance.dirty = false;
      render();
      runEffects();
    }
  };

  instance.dirty = false;
  render();
  attach?.(tree);
  runEffects(beforePassive);
  if (strict) runEffects();
  return {
    tree: () => {
      flush();
      return tree;
    },
    update: (next) => {
      props = next;
      instance.dirty = true;
      flush();
    },
    unmount: () => {
      instance.mounted = false;
      for (const slot of instance.slots) cleanUp(slot);
    },
  };
}

export type Mount = typeof mount;

/**
 * react のフックを代わりに差し替えて部品を読み込み直し（load）、run に渡す。mocks は、ほかに差し替えるもの（vi.doMock）。使い終わったら
 * 元に戻す
 */
export async function withLiveComponents<T>(
  load: () => Promise<T>,
  run: (module: T, mountLive: Mount) => Promise<void> | void,
  mocks: Readonly<Record<string, () => object | Promise<object>>> = {},
): Promise<void> {
  vi.resetModules();
  vi.doMock("react", async (importOriginal) => ({
    ...(await importOriginal<typeof ReactModule>()),
    ...HOOKS,
  }));
  for (const [path, factory] of Object.entries(mocks)) vi.doMock(path, factory);
  try {
    await run(await load(), mount);
  } finally {
    vi.doUnmock("react");
    for (const path of Object.keys(mocks)) vi.doUnmock(path);
    vi.resetModules();
  }
}
