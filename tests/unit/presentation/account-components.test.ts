// アカウント画面の部品（11-8 §2.9、別表C のクラス）を renderToStaticMarkup で静的な HTML に描いて確かめる（DOM のライブラリは足さない。
// admin-shell.test.ts と同じ作り）。押したときの動きは、部品を描いたときに返した React の要素の木からイベントの関数を取り出して呼び、
// 呼んだ先（クリップボード・通知・API・画面の読み直し）を見る（サーバの描画のあとなので、状態は変わらない）。状態が変わったあとの木と effect は、
// live-component.ts（フックの小さな代わり）で見る。
//   - M7-misc-10 のうち AccountLinkCards の HTML: 3 枚のカードの見出し・説明・欄・ボタン・チップ、欄の読み上げの名前、リンクが null の形、
//     「リンクを作り直す」が責任者の権限だけに出ること。押すと、そのカードのリンクを書き、そのカードの見出しで知らせ、書けたときだけボタンの
//     「コピーしました」を始めること（コピーの動きの関数と 1.8 秒は account-actions.test.ts）
//   - M7-misc-17 のうち ProfileCard・CredentialCard: 欄の種類・名前・お名前の form に欄が 1 つだけ。お名前の欄を外したとき・Enter・書き換え・
//     JS が動き出す前に打った値を保存の動き（createNameSaver）につなぐこと、保存と読み直しのあとの欄の値、画面を離れたあとに終わった保存の
//     扱い。パスワードの欄とボタンが順に出ること。「メールアドレスを変更」を押したあとの画面の扱い（submitEmailChange）と、欄の誤りの色が
//     付くとき・消えるとき。保存の動きそのものと、再認証・API の失敗の分け方は account-actions.test.ts
//   - ID なし: 作り直しの確認（RotateInviteDialog）、管理者一覧（AdminUserListCard）、画面の組み立て（AccountPage。役割ごとに出るもの、
//     ポップアップの置き場所、作り直しとお名前の保存のあとの読み直し、作り直しの送信中の形・リンクの欄・通知を出すところ）
// 実際の焦点の移動と戻り、作り直しの通知がポップアップの外に出ること、管理者一覧の入れ物がはみ出すときだけ焦点を受けることは、DOM が要るので、
// ここでは見ない（E2E の M7-misc-34〜37・40）。CSS の値は account-auth-css.test.ts
import type * as NextNavigationModule from "next/navigation";
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

const { refresh, show, rotateInviteToken, fetchMe, updateMe, reauthenticate } = vi.hoisted(() => ({
  refresh: vi.fn<() => void>(),
  show: vi.fn<(message: string, kind?: string) => void>(),
  rotateInviteToken: vi.fn<() => Promise<{ adminInvite: string; rotatedAt: string }>>(),
  fetchMe: vi.fn<() => Promise<MeDto>>(),
  updateMe: vi.fn<(patch: { readonly name?: string }) => Promise<{ name: string }>>(),
  reauthenticate: vi.fn<(email: string, password: string) => Promise<string>>(),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof NextNavigationModule>()),
  useRouter: () => ({ refresh }),
}));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ show }) }));
vi.mock("@/lib/utils/admin-api", async (importOriginal) => ({
  ...(await importOriginal<typeof AdminApiModule>()),
  rotateInviteToken,
  fetchMe,
  updateMe,
}));
vi.mock("@/lib/utils/admin-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof AdminAuthModule>()),
  reauthenticate,
}));

import { AccountLinkCards } from "@/components/admin/account/AccountLinkCards";
import { AccountPage } from "@/components/admin/account/AccountPage";
import { AdminUserListCard } from "@/components/admin/account/AdminUserListCard";
import type * as CopyLinkModule from "@/components/admin/account/copy-link";
import {
  CredentialCard,
  EmailChangeForm,
  submitEmailChange,
  type SubmitEmailChangeInput,
} from "@/components/admin/account/CredentialCard";
import type { NameSaver, NameSaverEnv } from "@/components/admin/account/name-saver";
import { ProfileCard } from "@/components/admin/account/ProfileCard";
import { RotateInviteDialog } from "@/components/admin/account/RotateInviteDialog";
import { PasswordResetDialog } from "@/components/admin/auth/PasswordResetDialog";
import { useModalDialog, type ModalDialogOptions } from "@/components/ui/useModalDialog";
import type { AdminRole } from "@/lib/db/types";
import type { AdminUserListDto, MeDto } from "@/lib/services/dto/admin";
import { AdminApiError } from "@/lib/utils/admin-api";
import type * as AdminApiModule from "@/lib/utils/admin-api";
import { AdminAuthError } from "@/lib/utils/admin-auth";
import type * as AdminAuthModule from "@/lib/utils/admin-auth";

import {
  click,
  elementsIn,
  heldRequest,
  onlyElement,
  propsWith,
  settle,
  submitForm,
  typeInto,
  withLiveComponents,
  type LiveComponent,
  type MountOptions,
  type TreeElement,
} from "./live-component";

// ---- HTML を読む補助（admin-shell.test.ts と同じ形）

/** marker を含む開きタグから、その要素の終わりまで */
function elementOf(html: string, marker: string, from = 0): string {
  const at = html.indexOf(marker, from);
  if (at < 0) throw new Error(`見つからない: ${marker}`);
  const start = html.lastIndexOf("<", at);
  const name = /^<([a-z0-9]+)/i.exec(html.slice(start))?.[1];
  if (!name) throw new Error(`タグが読めない: ${marker}`);
  const re = new RegExp(`<(/?)${name}\\b[^>]*?(/?)>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[1] === "/") depth -= 1;
    else if (m[2] !== "/") depth += 1;
    if (depth === 0) return html.slice(start, re.lastIndex);
  }
  throw new Error(`閉じタグが無い: ${marker}`);
}
/** 開きタグをすべて（要素名で） */
const tagsOf = (html: string, name: string): string[] =>
  html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
const attr = (tag: string, name: string): string | undefined =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
/** 開きタグの属性をすべて（名前 → 値） */
const attrsOf = (tag: string): Record<string, string> =>
  Object.fromEntries([...tag.matchAll(/\s([\w:-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
/** 最初の開きタグ */
const openTag = (element: string): string => element.slice(0, element.indexOf(">") + 1);
/** 文字だけ（タグを除き、React がエスケープした文字を戻す） */
const textOf = (fragment: string): string =>
  fragment
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
/** 子の要素を上から（直下だけ） */
function childElements(element: string): string[] {
  const inner = element.slice(element.indexOf(">") + 1, element.lastIndexOf("<"));
  const out: string[] = [];
  let pos = 0;
  while (pos < inner.length) {
    const lt = inner.indexOf("<", pos);
    if (lt < 0) break;
    const child = elementOf(inner, inner.slice(lt, inner.indexOf(">", lt) + 1), lt);
    out.push(child);
    pos = lt + child.length;
  }
  return out;
}
/** 要素の名前 */
const tagName = (element: string): string => /^<([a-z0-9]+)/i.exec(element)?.[1] ?? "";
/** 要素を「名前.クラス.クラス」に */
const nameOf = (element: string): string =>
  [tagName(element), ...(attr(openTag(element), "class")?.split(" ") ?? [])].join(".");
/** 見出し（h1〜h6）を上から（要素の名前と文字） */
const headingsOf = (html: string): string[] =>
  [...html.matchAll(/<(h[1-6])\b[^>]*>(.*?)<\/\1>/g)].map((m) => `${m[1]} ${textOf(m[2]!)}`);

const render = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(component, props));

// ---- 部品が返した React の要素の木（子の部品は描く前の要素のまま。木を読む・押す補助は live-component.ts）

/** 部品を描いたときに返した木 */
function treeOf<P extends object>(component: (props: P) => ReactNode, props: P): ReactNode {
  let tree: ReactNode = null;
  render(function Probe() {
    tree = component(props);
    return tree;
  }, {});
  return tree;
}
/** 木の中の、クラスが className（スペース区切りの全体）のただ 1 つの要素 */
function byClass(node: ReactNode, className: string): TreeElement {
  const hits = elementsIn(node).filter((element) => element.props.className === className);
  expect(hits, className).toHaveLength(1);
  return hits[0]!;
}

const NETWORK_TEXT = "通信に失敗しました。ネットワーク接続を確認して再度お試しください";

beforeEach(() => {
  const mocks = [refresh, show, rotateInviteToken, fetchMe, updateMe, reauthenticate];
  for (const mock of mocks) mock.mockReset();
  fetchMe.mockRejectedValue(new Error("通信できない"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// ---- 見本（架空の値）

const LINKS = {
  applicant: "http://localhost:3000/exam?q=org-example&p=user",
  executive: "http://localhost:3000/exam?q=org-example&p=executives",
  adminInvite: `http://localhost:3000/admin/signup?q=${"a".repeat(43)}`,
};
const NEW_INVITE = `http://localhost:3000/admin/signup?q=${"b".repeat(43)}`;
const meOf = (role: AdminRole, email: string | null = "hanako@example.com"): MeDto => ({
  adminUserId: "uid-hanako",
  name: "見本 花子",
  email,
  role,
  canViewExecutives: role !== "admin",
  organization: {
    organizationId: "org-example",
    name: "見本サロン",
    code: null,
    customerNumber: null,
  },
  links: LINKS,
  pendingAnnouncements: [],
});
const ADMINS: AdminUserListDto = {
  items: [
    {
      adminUserId: "uid-hanako",
      name: "見本 花子",
      email: "hanako@example.com",
      role: "owner",
      isSuspended: false,
      createdAt: "2026-11-30T15:05:00.000Z",
    },
    {
      adminUserId: "uid-taro",
      name: "見本 <b>太郎</b>",
      email: null,
      role: "admin",
      isSuspended: true,
      createdAt: "2026-12-01T03:00:00.000Z",
    },
    {
      adminUserId: "uid-jiro",
      name: "見本 次郎",
      email: "jiro@example.com",
      role: "super_admin",
      isSuspended: false,
      createdAt: "2026-12-02T03:00:00.000Z",
    },
  ],
  total: 3,
};

describe("M7-misc-10 回答リンクのカード（AccountLinkCards。11-8 §2.9.3・§2.9.4）の HTML", () => {
  const cardsHtml = (props: Partial<Parameters<typeof AccountLinkCards>[0]> = {}): string =>
    render(AccountLinkCards, {
      links: LINKS,
      canRotate: true,
      onRotate: () => undefined,
      ...props,
    });
  const html = cardsHtml();
  const cards = childElements(html);

  it("div.acc-grid の中に、求職者用・既存スタッフ用・管理者を追加するリンク（acc-full・acc-warn）の 3 枚。どれも上から、見出し h2・説明・リンクの行（見えないラベル・欄・ボタン）で、1・2 枚目はその下に「結果を見られる人」", () => {
    expect(nameOf(html)).toBe("div.acc-grid");
    expect(cards.map(nameOf)).toEqual([
      "div.acc-card",
      "div.acc-card",
      "div.acc-card.acc-full.acc-warn",
    ]);
    expect(cards.map((card) => childElements(card).map(nameOf))).toEqual([
      ["h2", "p.acc-d", "div.acc-lk", "div.acc-who"],
      ["h2", "p.acc-d", "div.acc-lk", "div.acc-who"],
      ["h2", "p.acc-d", "div.acc-lk", "div.acc-rotate-row"],
    ]);
    expect(
      cards.map((card) => childElements(elementOf(card, 'class="acc-lk"')).map(nameOf)),
    ).toEqual([
      ["label.adm-visually-hidden", "input", "button.acc-btn"],
      ["label.adm-visually-hidden", "input", "button.acc-btn"],
      ["label.adm-visually-hidden", "input", "button.acc-btn.acc-amber"],
    ]);
  });

  it("見出し・説明・ボタンの文言と欄の値。3 枚目は、見出しの右に札「回答者には送らない」、説明の初めが太字", () => {
    expect(
      cards.map((card) => ({
        heading: textOf(elementOf(card, "<h2")),
        lead: textOf(elementOf(card, 'class="acc-d"')),
        link: attr(tagsOf(card, "input")[0]!, "value")?.replace("&amp;", "&"),
        button: textOf(elementOf(card, '"acc-btn')),
      })),
    ).toEqual([
      {
        heading: "求職者用の回答リンク",
        lead: "採用候補者に送ります。回答すると「回答一覧」の求職者に入ります。",
        link: LINKS.applicant,
        button: "コピー",
      },
      {
        heading: "既存スタッフ用の回答リンク",
        lead: "今いるスタッフに送ります。結果は責任者のアカウントでのみ表示されます。",
        link: LINKS.executive,
        button: "コピー",
      },
      {
        heading: "管理者を追加するリンク回答者には送らない",
        lead: "受験する人には送らないでください。このリンクで登録した人は、求職者の診断結果をすべて見られるようになります。",
        link: LINKS.adminInvite,
        button: "管理者追加リンクをコピー",
      },
    ]);
    expect(tagsOf(html, "span").filter((tag) => attr(tag, "class") === "acc-tag")).toHaveLength(1);
    expect(textOf(elementOf(cards[2]!, 'class="acc-tag"'))).toBe("回答者には送らない");
    expect(tagsOf(html, "b")).toHaveLength(1);
    expect(textOf(elementOf(cards[2]!, "<b>"))).toBe("受験する人には送らないでください。");
  });

  it("「結果を見られる人：」とチップは、1 枚目が「責任者」「すべての管理者」、2 枚目が「責任者のみ」", () => {
    const who = cards.slice(0, 2).map((card) => elementOf(card, 'class="acc-who"'));
    expect(
      who.map((row) => childElements(row).map((chip) => [nameOf(chip), textOf(chip)])),
    ).toEqual([
      [
        ["span.acc-chip", "責任者"],
        ["span.acc-chip", "すべての管理者"],
      ],
      [["span.acc-chip", "責任者のみ"]],
    ]);
    expect(who.map(textOf)).toEqual([
      "結果を見られる人：責任者すべての管理者",
      "結果を見られる人：責任者のみ",
    ]);
  });

  it("欄は読み取り専用で、読み上げの名前は見えないラベル（カードの見出し。札の文字は入らない）。ボタンはカードの見出しを説明（aria-describedby）に結ぶ。id は 3 枚で重ならない", () => {
    const names = cards.map((card) => {
      const label = elementOf(card, "<label");
      const input = tagsOf(card, "input")[0]!;
      const button = tagsOf(card, "button")[0]!;
      const heading = tagsOf(card, "h2")[0]!;
      expect(attrsOf(input)).toEqual({
        id: attr(openTag(label), "for"),
        type: "text",
        readOnly: "",
        value: attr(input, "value"),
      });
      expect(attr(button, "type")).toBe("button");
      expect(attr(button, "aria-describedby")).toBe(attr(heading, "id"));
      return textOf(label);
    });
    expect(names).toEqual([
      "求職者用の回答リンク",
      "既存スタッフ用の回答リンク",
      "管理者を追加するリンク",
    ]);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
  });

  it("招待トークンが無い組織（adminInvite が null）では、3 枚目の欄が空になるだけで、ほかは同じ", () => {
    const empty = cardsHtml({ links: { ...LINKS, adminInvite: null } });
    expect(attr(tagsOf(childElements(empty)[2]!, "input")[0]!, "value")).toBe("");
    expect(empty).toBe(html.replace(`value="${LINKS.adminInvite}"`, 'value=""'));
  });

  it("「リンクを作り直す」は canRotate（責任者の権限）のときだけ 3 枚目に出て、押すと onRotate を呼ぶ。ほかは同じ", () => {
    const row = elementOf(html, 'class="acc-rotate-row"');
    expect(childElements(row).map(nameOf)).toEqual(["button.acc-rotate"]);
    expect(textOf(row)).toBe("リンクを作り直す");
    expect(cardsHtml({ canRotate: false })).toBe(html.replace(row, ""));

    // 押したボタンに焦点を移してから開く（閉じたときの焦点の戻り先。Safari は、クリックしたボタンに焦点を移さない）
    const order: string[] = [];
    const onRotate = () => order.push("開く");
    click(
      byClass(treeOf(AccountLinkCards, { links: LINKS, canRotate: true, onRotate }), "acc-rotate"),
      () => order.push("焦点"),
    );
    expect(order).toEqual(["焦点", "開く"]);
  });
});

describe("M7-misc-10 コピーのボタンを押したとき（カードとリンク・見出しの対応）", () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();
  /** 3 枚のカードの部品が返した木 */
  const cardTrees = (links: Parameters<typeof AccountLinkCards>[0]["links"]) => {
    const tree = treeOf(AccountLinkCards, { links, canRotate: false, onRotate: () => undefined });
    const cards = elementsIn(tree).filter((element) => "copyLabel" in element.props);
    expect(cards).toHaveLength(3);
    return cards.map((card) =>
      treeOf(card.type as (props: Record<string, unknown>) => ReactNode, card.props),
    );
  };
  const copyButton = (tree: ReactNode) => onlyElement(tree, "button");

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    vi.stubGlobal("window", { isSecureContext: true });
  });

  it("そのカードのリンクを書き、情報の通知「{そのカードの見出し}をコピーしました」を 1 回出す", async () => {
    for (const [i, [link, message]] of [
      [LINKS.applicant, "求職者用の回答リンクをコピーしました"],
      [LINKS.executive, "既存スタッフ用の回答リンクをコピーしました"],
      [LINKS.adminInvite, "管理者を追加するリンクをコピーしました"],
    ].entries()) {
      writeText.mockClear();
      show.mockClear();
      click(copyButton(cardTrees(LINKS)[i]));
      await settle();
      expect(writeText.mock.calls).toEqual([[link]]);
      expect(show.mock.calls).toEqual([[message]]);
    }
  });

  it("安全でない接続・クリップボードが無いときは、書かずに「選択しました。コピーしてください」", async () => {
    const [applicant] = cardTrees(LINKS);
    vi.stubGlobal("window", { isSecureContext: false });
    click(copyButton(applicant));
    await settle();
    vi.stubGlobal("window", { isSecureContext: true });
    vi.stubGlobal("navigator", {});
    click(copyButton(applicant));
    await settle();
    expect(writeText).not.toHaveBeenCalled();
    expect(show.mock.calls).toEqual([
      ["選択しました。コピーしてください"],
      ["選択しました。コピーしてください"],
    ]);
  });

  it("招待トークンが無い組織の 3 枚目は「リンクを用意できませんでした」", async () => {
    click(copyButton(cardTrees({ ...LINKS, adminInvite: null })[2]));
    await settle();
    expect(writeText).not.toHaveBeenCalled();
    expect(show.mock.calls).toEqual([["リンクを用意できませんでした"]]);
  });

  it("ボタンの「コピーしました」（createCopiedFlag の mark）は、書けたときだけ始める。カードが外れるときに止める", async () => {
    const flags: { readonly mark: () => void; readonly dispose: () => void }[] = [];
    await withLiveComponents(
      () => import("@/components/admin/account/AccountLinkCards"),
      async ({ AccountLinkCards: Cards }, mount) => {
        const [first] = elementsIn(
          mount(Cards, { links: LINKS, canRotate: false, onRotate: () => undefined }).tree(),
        ).filter((element) => "copyLabel" in element.props);
        const card = mount(
          first!.type as (props: Record<string, unknown>) => ReactNode,
          first!.props,
        );
        expect(flags).toHaveLength(1);
        click(copyButton(card.tree()));
        await settle();
        expect(flags[0]!.mark).toHaveBeenCalledTimes(1);
        writeText.mockRejectedValueOnce(new Error("denied"));
        click(copyButton(card.tree()));
        await settle();
        expect(show).toHaveBeenLastCalledWith("選択しました。コピーしてください");
        expect(flags[0]!.mark).toHaveBeenCalledTimes(1);
        expect(flags[0]!.dispose).not.toHaveBeenCalled();
        card.unmount();
        expect(flags[0]!.dispose).toHaveBeenCalledTimes(1);
      },
      {
        "@/components/admin/account/copy-link": async () => ({
          ...(await vi.importActual<typeof CopyLinkModule>("@/components/admin/account/copy-link")),
          createCopiedFlag: () => {
            const flag = { mark: vi.fn(), dispose: vi.fn() };
            flags.push(flag);
            return flag;
          },
        }),
      },
    );
  });
});

describe("（ID なし）リンクの作り直しの確認（RotateInviteDialog。11-8 §2.9.4）", () => {
  const propsOf = (props: Partial<Parameters<typeof RotateInviteDialog>[0]> = {}) => ({
    open: false,
    busy: false,
    onCancel: () => undefined,
    onConfirm: () => undefined,
    ...props,
  });
  const html = render(RotateInviteDialog, propsOf());

  it("dialog.adm-popup-std.acc-confirm（サーバの描画では閉じた形）に、見出し h2（名前）・本文 p（説明）・「キャンセル」（開いたときに焦点が来る）・「作り直す」をこの順に置く", () => {
    expect(nameOf(html)).toBe("dialog.adm-popup-std.acc-confirm");
    const [title, body, actions] = childElements(html);
    expect(childElements(html).map(nameOf)).toEqual(["h2", "p", "div.acc-confirm__actions"]);
    expect(attrsOf(openTag(html))).toEqual({
      class: "adm-popup-std acc-confirm",
      "aria-labelledby": attr(openTag(title!), "id"),
      "aria-describedby": attr(openTag(body!), "id"),
    });
    expect(attr(openTag(title!), "id")).not.toBe(attr(openTag(body!), "id"));
    expect(openTag(html)).not.toMatch(/\sopen\b/);
    expect(textOf(title!)).toBe("管理者を追加するリンクを作り直しますか？");
    expect(textOf(body!)).toBe(
      "作り直すと、今のリンクは使えなくなります。まだ登録していない人には、新しいリンクを送り直してください。",
    );
    expect(
      childElements(actions!).map((button) => [textOf(button), attrsOf(openTag(button))]),
    ).toEqual([
      ["キャンセル", { type: "button", class: "acc-confirm__cancel", "data-autofocus": "true" }],
      ["作り直す", { type: "button", class: "acc-confirm__ok" }],
    ]);
  });

  it("送信中は 2 つのボタンを aria-disabled にし、押しても何もしない。送信中でなければ「キャンセル」は onCancel、「作り直す」は onConfirm を呼ぶ", () => {
    const busy = render(RotateInviteDialog, propsOf({ open: true, busy: true }));
    expect(tagsOf(busy, "button").map((tag) => attr(tag, "aria-disabled"))).toEqual([
      "true",
      "true",
    ]);
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const press = (busyNow: boolean) => {
      const tree = treeOf(
        RotateInviteDialog,
        propsOf({ open: true, busy: busyNow, onCancel, onConfirm }),
      );
      click(byClass(tree, "acc-confirm__cancel"));
      click(byClass(tree, "acc-confirm__ok"));
    };
    press(true);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    press(false);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("ポップアップのフック（useModalDialog）に渡す設定: 閉じるのは onCancel、Esc では送信中でないときだけ閉じる、暗幕のクリックでは閉じない", async () => {
    const calls: ModalDialogOptions[] = [];
    vi.resetModules();
    vi.doMock("@/components/ui/useModalDialog", () => ({
      useModalDialog: (options: ModalDialogOptions) => {
        calls.push(options);
        return useModalDialog(options);
      },
    }));
    const onCancel = () => undefined;
    try {
      const { RotateInviteDialog: Dialog } =
        await import("@/components/admin/account/RotateInviteDialog");
      render(Dialog, propsOf({ onCancel }));
      render(Dialog, propsOf({ open: true, onCancel }));
      render(Dialog, propsOf({ open: true, busy: true, onCancel }));
    } finally {
      vi.doUnmock("@/components/ui/useModalDialog");
      vi.resetModules();
    }
    expect(calls).toEqual([
      { open: false, onClose: onCancel, closeOnEsc: true, closeOnBackdrop: false },
      { open: true, onClose: onCancel, closeOnEsc: true, closeOnBackdrop: false },
      { open: true, onClose: onCancel, closeOnEsc: false, closeOnBackdrop: false },
    ]);
  });
});

describe("（ID なし）管理者一覧（AdminUserListCard。11-8 §2.9.5）", () => {
  const html = render(AdminUserListCard, { list: ADMINS });

  it("回答リンクのカードと同じ div（領域の role と名前が無い）に、見出し「管理者一覧」・説明・表の入れ物。サーバの描画では、入れ物は焦点を受けない（tabindex・role・名前が無い）", () => {
    expect(openTag(html)).toBe('<div class="acc-card acc-admins">');
    const [title, lead, scroll] = childElements(html);
    expect(childElements(html).map(nameOf)).toEqual(["h2", "p.acc-d", "div.acc-admins__scroll"]);
    expect(textOf(title!)).toBe("管理者一覧");
    expect(textOf(lead!)).toBe(
      "この組織で管理画面を使える人の一覧です。責任者にだけ表示されます。",
    );
    expect(attrsOf(openTag(scroll!))).toEqual({ class: "acc-admins__scroll" });
    expect(childElements(scroll!).map((table) => attrsOf(openTag(table)))).toEqual([
      { "data-testid": "admin-user-table" },
    ]);
  });

  it("列は お名前・メールアドレス・役割・状態・登録日。役割は「責任者」「管理者」「スーパーアドミン」、状態は「有効」「停止中」、メールアドレスが無ければ「—」、登録日は Asia/Tokyo の YYYY/MM/DD HH:mm。お名前の記号は文字のまま出す", () => {
    const [head, body] = childElements(elementOf(html, "<table"));
    expect(tagsOf(head!, "th").map((tag) => attr(tag, "scope"))).toEqual(Array(5).fill("col"));
    const cells = (row: string) => childElements(row).map(textOf);
    expect(childElements(head!).map(cells)).toEqual([
      ["お名前", "メールアドレス", "役割", "状態", "登録日"],
    ]);
    expect(childElements(body!).map(cells)).toEqual([
      ["見本 花子", "hanako@example.com", "責任者", "有効", "2026/12/01 00:05"],
      ["見本 <b>太郎</b>", "—", "管理者", "停止中", "2026/12/01 12:00"],
      ["見本 次郎", "jiro@example.com", "スーパーアドミン", "有効", "2026/12/02 12:00"],
    ]);
    expect(html).toContain("見本 &lt;b&gt;太郎&lt;/b&gt;");
  });
});

describe("M7-misc-17 お名前とメールアドレスのカード（ProfileCard。11-8 §2.9.6）の HTML", () => {
  const html = render(ProfileCard, {
    name: "見本 花子",
    email: "hanako@example.com",
    onSaved: () => undefined,
  });
  const [form, emailField] = childElements(html);

  it("カードの中は、お名前の欄だけの form（Enter で送れるように。ボタンは無い。JS が動き出す前に押してもページを読み込み直さない method=dialog）と、form の外の読み取り専用のメールアドレスの欄", () => {
    expect(nameOf(html)).toBe("div.acc-pcard.acc-pcard--profile");
    expect(childElements(html).map(nameOf)).toEqual(["form.acc-field", "div.acc-field"]);
    expect(attrsOf(openTag(form!))).toEqual({
      class: "acc-field",
      method: "dialog",
      noValidate: "",
    });
    for (const field of [form!, emailField!]) {
      expect(childElements(field).map(nameOf)).toEqual(["label.acc-label", "input.acc-input"]);
      expect(attr(openTag(childElements(field)[0]!), "for")).toBe(
        attr(tagsOf(field, "input")[0]!, "id"),
      );
    }
    expect(tagsOf(html, "button")).toHaveLength(0);
  });

  it("お名前の欄: ラベル「お名前」・プレースホルダー「お名前を入力」・初めの値は今のお名前・必須・autocomplete name。文字の数の上限（maxlength）は付けず、初めは誤りの色でない", () => {
    expect(textOf(childElements(form!)[0]!)).toBe("お名前");
    const input = tagsOf(form!, "input")[0]!;
    expect(attrsOf(input)).toEqual({
      id: attr(input, "id"),
      class: "acc-input",
      type: "text",
      autoComplete: "name",
      required: "",
      placeholder: "お名前を入力",
      value: "見本 花子",
    });
  });

  it("メールアドレスの欄: ラベル「メールアドレス」・今のメールアドレス・readonly。メールアドレスが無ければ空", () => {
    expect(textOf(childElements(emailField!)[0]!)).toBe("メールアドレス");
    const input = tagsOf(emailField!, "input")[0]!;
    expect(attrsOf(input)).toEqual({
      id: attr(input, "id"),
      class: "acc-input",
      type: "email",
      readOnly: "",
      value: "hanako@example.com",
    });
    const none = render(ProfileCard, { name: "見本 花子", email: null, onSaved: () => undefined });
    expect(none).toBe(html.replace('value="hanako@example.com"', 'value=""'));
  });
});

describe("M7-misc-17 お名前の欄と保存の動き（createNameSaver）のつなぎ（ProfileCard。11-8 §2.9.6）", () => {
  type CardProps = Parameters<typeof ProfileCard>[0];
  /** お名前の form と欄（今の描画のもの） */
  const nameForm = (card: LiveComponent<CardProps>) => {
    const form = onlyElement(card.tree(), "form");
    return { form, input: onlyElement(form.props.children as ReactNode, "input") };
  };
  const valueOf = (card: LiveComponent<CardProps>) => nameForm(card).input.props.value;
  /** 欄を書き換える（保存の動きには、まだ渡らない） */
  const typeName = (card: LiveComponent<CardProps>, value: string) =>
    typeInto(nameForm(card).input, value);
  /** 欄からフォーカスが外れた */
  const leaveField = (card: LiveComponent<CardProps>) =>
    (nameForm(card).input.props.onBlur as () => void)();
  /** 送った要求を、応答を待たせて集める */
  function holdUpdates() {
    const held: ReturnType<typeof heldRequest<{ name: string }>>[] = [];
    updateMe.mockImplementation(() => {
      const request = heldRequest<{ name: string }>();
      held.push(request);
      return request.answered;
    });
    return held;
  }
  const sentNames = () => updateMe.mock.calls.map(([patch]) => patch.name);
  /** 開いた画面のカードと、呼ばれた onSaved（画面の読み直し） */
  interface OpenedCard {
    readonly card: LiveComponent<CardProps>;
    readonly onSaved: Mock<() => void>;
  }
  /** run に、今のお名前が name の画面を開く関数を渡す（開くたびに別の画面。1 つのタブの中の移動と同じく、モジュールは同じもの） */
  const withProfileCard = (
    run: (open: (name: string, options?: MountOptions) => OpenedCard) => Promise<void>,
  ) =>
    withLiveComponents(
      () => import("@/components/admin/account/ProfileCard"),
      ({ ProfileCard: Card }, mount) =>
        run((name, options) => {
          const onSaved = vi.fn<() => void>();
          return { card: mount<CardProps>(Card, { name, email: null, onSaved }, options), onSaved };
        }),
    );

  it("保存の動きは、開いたあとに今のお名前で作り（描いたときには作らない）、片付けで終わらせる。開発の StrictMode のように effect がもう一度動いたら、作り直した方につなぐ。外したとき・Enter（form の submit。ページは読み込み直さない）は欄の値で commit、書き換えは edited を呼ぶ。保存できたら onSaved を呼び、通知は Toast に出す", async () => {
    const savers: Record<keyof NameSaver, ReturnType<typeof vi.fn>>[] = [];
    const createNameSaver = vi.fn<(initial: string, env: NameSaverEnv) => NameSaver>(() => {
      const saver = {
        commit: vi.fn(),
        edited: vi.fn(),
        synced: vi.fn(() => false),
        dispose: vi.fn(() => null),
      };
      savers.push(saver);
      return saver;
    });
    await withLiveComponents(
      () => import("@/components/admin/account/ProfileCard"),
      ({ ProfileCard: Card }, mount) => {
        const onSaved = vi.fn();
        const card = mount<CardProps>(
          Card,
          { name: "見本 花子", email: null, onSaved },
          { strict: true, attach: () => expect(createNameSaver).not.toHaveBeenCalled() },
        );
        expect(savers.map((saver) => saver.dispose.mock.calls.length)).toEqual([1, 0]);
        expect(createNameSaver.mock.calls.map(([initial]) => initial)).toEqual([
          "見本 花子",
          "見本 花子",
        ]);

        const { form, input } = nameForm(card);
        (input.props.onBlur as () => void)();
        submitForm(form);
        typeInto(input, "見本 太郎");
        expect(savers[1]!.commit.mock.calls).toEqual([["見本 花子"], ["見本 花子"]]);
        expect(savers[1]!.edited).toHaveBeenCalledTimes(1);
        expect(savers[0]!.commit).not.toHaveBeenCalled();
        expect(savers[0]!.edited).not.toHaveBeenCalled();

        const env = createNameSaver.mock.calls[1]![1];
        env.onSaved("見本 太郎", true);
        env.onSaved("見本 太郎", false);
        expect(onSaved).toHaveBeenCalledTimes(2);
        env.notify("保存しました", "info");
        expect(show.mock.calls).toEqual([["保存しました", "info"]]);
        expect(savers[1]!.dispose).not.toHaveBeenCalled();
        card.unmount();
        expect(savers.map((saver) => saver.dispose.mock.calls.length)).toEqual([1, 1]);
      },
      { "@/components/admin/account/name-saver": () => ({ createNameSaver }) },
    );
  });

  it("保存できたら、欄は保存した値（前後の空白を除いたもの）になる。Enter のあとに続けて打った文字は、応答が届いても残る。断られたら欄は誤りの色になり、入れた値は残り、書き換えると色が消える", async () => {
    await withProfileCard(async (open) => {
      const held = holdUpdates();
      const { card, onSaved } = open("見本 花子");
      typeName(card, " 見本 太郎　");
      leaveField(card);
      await settle();
      expect(sentNames()).toEqual(["見本 太郎"]);
      expect(valueOf(card)).toBe(" 見本 太郎　");
      await held[0]!.succeed({ name: "見本 太郎" });
      expect(valueOf(card)).toBe("見本 太郎");

      typeName(card, "見本 次郎");
      submitForm(nameForm(card).form);
      typeName(card, "見本 次郎 さん");
      await settle();
      await held[1]!.succeed({ name: "見本 次郎" });
      expect(valueOf(card)).toBe("見本 次郎 さん");
      expect(onSaved).toHaveBeenCalledTimes(2);

      leaveField(card);
      await settle();
      expect(sentNames()).toEqual(["見本 太郎", "見本 次郎", "見本 次郎 さん"]);
      await held[2]!.fail(new Error("boom"));
      expect(nameForm(card).input.props["aria-invalid"]).toBe("true");
      expect(valueOf(card)).toBe("見本 次郎 さん");
      typeName(card, "見本 次郎");
      expect(nameForm(card).input.props["aria-invalid"]).toBeUndefined();
    });
  });

  it("画面を読み直してお名前が変わったら、欄が前のお名前のままなら新しいお名前にし（そのまま外しても送らない）、書き換えている途中の文字は消さない（外すと送る）", async () => {
    await withProfileCard(async (open) => {
      updateMe.mockResolvedValue({ name: "見本 四郎" });
      const { card, onSaved } = open("見本 花子");
      const reread = (name: string) => card.update({ name, email: null, onSaved });
      reread("見本 太郎");
      expect(valueOf(card)).toBe("見本 太郎");
      leaveField(card);
      await settle();
      expect(sentNames()).toEqual([]);

      typeName(card, "見本 四郎");
      reread("見本 次郎");
      expect(valueOf(card)).toBe("見本 四郎");
      leaveField(card);
      await settle();
      expect(sentNames()).toEqual(["見本 四郎"]);
    });
  });

  it("書き換えてすぐ画面を離れても保存し、次に開いた画面が、その保存が終わったあとに 1 回だけ読み直す（開く前に終わっていても、開いたあとに終わっても。通知は出さない）。離れたときに残っていなければ、読み直さない", async () => {
    await withProfileCard(async (open) => {
      const held = holdUpdates();
      const leaveWith = async (card: LiveComponent<CardProps>, name: string) => {
        typeName(card, name);
        leaveField(card);
        await settle();
        card.unmount();
      };
      // 開く前に終わった
      const first = open("見本 花子");
      await leaveWith(first.card, "見本 一");
      await held[0]!.succeed({ name: "見本 一" });
      expect(first.onSaved).not.toHaveBeenCalled();
      const second = open("見本 花子");
      await settle();
      expect(second.onSaved).toHaveBeenCalledTimes(1);
      second.card.unmount();
      const third = open("見本 一");
      await settle();
      expect(third.onSaved).not.toHaveBeenCalled();

      // 開いたあとに終わった。待つ間にまた離れたら、その次に開いた画面が読み直す
      await leaveWith(third.card, "見本 二");
      const fourth = open("見本 一");
      await settle();
      expect(fourth.onSaved).not.toHaveBeenCalled();
      fourth.card.unmount();
      const fifth = open("見本 一");
      await held[1]!.succeed({ name: "見本 二" });
      expect(fourth.onSaved).not.toHaveBeenCalled();
      expect(fifth.onSaved).toHaveBeenCalledTimes(1);
      expect(sentNames()).toEqual(["見本 一", "見本 二"]);
      expect(show).not.toHaveBeenCalled();
    });
  });

  it("前に離れた画面の保存が終わっていない間に、次の画面でもう一度変えたときは、前の保存が終わってから送る（順が入れ替わって、前の値に戻らない）", async () => {
    await withProfileCard(async (open) => {
      const held = holdUpdates();
      const { card: left } = open("見本 花子");
      typeName(left, "見本 一");
      leaveField(left);
      await settle();
      left.unmount();
      const { card, onSaved } = open("見本 花子");
      typeName(card, "見本 二");
      leaveField(card);
      await settle();
      expect(sentNames()).toEqual(["見本 一"]);
      await held[0]!.succeed({ name: "見本 一" });
      expect(sentNames()).toEqual(["見本 一", "見本 二"]);
      // 読み直しの結果が先に届いても、送っている値はそのまま
      card.update({ name: "見本 一", email: null, onSaved });
      expect(valueOf(card)).toBe("見本 二");
      await held[1]!.succeed({ name: "見本 二" });
      expect(valueOf(card)).toBe("見本 二");
      expect(onSaved).toHaveBeenCalledTimes(2);
    });
  });

  it("JS が動き出す前に打ったお名前を受け取る: もう欄から外れていれば、その場で保存する。まだ焦点があれば、外したときに保存する（それまでに読み直しがあっても消さない）", async () => {
    updateMe.mockImplementation(async (patch) => ({ name: patch.name! }));
    await withProfileCard(async (open) => {
      for (const focused of [false, true]) {
        updateMe.mockClear();
        const { card, onSaved } = open("見本 花子", {
          attach: (tree) => {
            const input = { value: "見本 先に" };
            const { ref } = onlyElement(onlyElement(tree, "form"), "input").props;
            (ref as { current: unknown }).current = input;
            vi.stubGlobal("document", { activeElement: focused ? input : null });
          },
        });
        expect(valueOf(card)).toBe("見本 先に");
        await settle();
        expect(sentNames()).toEqual(focused ? [] : ["見本 先に"]);
        if (!focused) continue;
        card.update({ name: "見本 太郎", email: null, onSaved });
        expect(valueOf(card)).toBe("見本 先に");
        leaveField(card);
        await settle();
        expect(sentNames()).toEqual(["見本 先に"]);
      }
    });
  });
});

describe("M7-misc-17 メールアドレスとパスワードの変更のカード（CredentialCard。11-8 §2.9.7・§2.9.8）", () => {
  const html = render(CredentialCard, {
    email: "hanako@example.com",
    onChangePassword: () => undefined,
  });
  const formHtml = (props: Partial<Parameters<typeof EmailChangeForm>[0]> = {}): string =>
    render(EmailChangeForm, {
      newEmail: "",
      password: "",
      invalid: null,
      busy: false,
      onEdit: () => undefined,
      onSubmit: () => undefined,
      ...props,
    });
  /** 組の中の、見出しより下に出ているもの（欄はラベルの文字、ボタンは要素の名前と文字） */
  const shown = (form: string): string[] =>
    childElements(form)
      .slice(1)
      .map((child) =>
        tagName(child) === "button"
          ? `button ${textOf(child)}`
          : textOf(elementOf(child, "<label")),
      );

  it("左の組（form.acc-cred-email。JS が動き出す前に押してもページを読み込み直さない method=dialog）と右の組（div.acc-cred-pass）。初めは、左が見出しと新しいメールアドレスの欄だけ、右が見出しと「変更する」", () => {
    expect(nameOf(html)).toBe("div.acc-pcard.acc-pcard--cred");
    const [email, password] = childElements(html);
    expect(childElements(html).map(nameOf)).toEqual(["form.acc-cred-email", "div.acc-cred-pass"]);
    expect(attrsOf(openTag(email!))).toEqual({
      class: "acc-cred-email",
      method: "dialog",
      noValidate: "",
    });
    expect(childElements(email!).map(nameOf)).toEqual(["h3.acc-ctitle", "div.acc-field"]);
    expect(childElements(password!).map((child) => [nameOf(child), textOf(child)])).toEqual([
      ["h3.acc-ctitle", "パスワードを変更"],
      ["button.acc-btn-grey", "変更する"],
    ]);
    expect(textOf(childElements(email!)[0]!)).toBe("メールアドレスを変更");
    expect(shown(email!)).toEqual(["新しいメールアドレス"]);
  });

  it("パスワードの欄は新しいメールアドレスに文字があるとき、ボタン「メールアドレスを変更」は 2 つとも文字があるときだけ出る（新しいメールアドレスを消すと、パスワードが残っていても 2 つとも隠れる）", () => {
    expect(shown(formHtml())).toEqual(["新しいメールアドレス"]);
    expect(shown(formHtml({ newEmail: "t" }))).toEqual(["新しいメールアドレス", "パスワード"]);
    expect(shown(formHtml({ newEmail: "t", password: "p" }))).toEqual([
      "新しいメールアドレス",
      "パスワード",
      "button メールアドレスを変更",
    ]);
    expect(shown(formHtml({ password: "p" }))).toEqual(["新しいメールアドレス"]);
  });

  it("欄の種類とプレースホルダー・autocomplete。誤りの色（aria-invalid）は指した欄だけ、送信中はボタンを aria-disabled にする", () => {
    const filled = { newEmail: "taro@example.com", password: "sample-pass-1" };
    const [email, password] = tagsOf(formHtml(filled), "input");
    expect(attrsOf(email!)).toEqual({
      id: attr(email!, "id"),
      class: "acc-input",
      type: "email",
      autoComplete: "email",
      placeholder: "新しいメールアドレスを入力",
      value: "taro@example.com",
    });
    expect(attrsOf(password!)).toEqual({
      id: attr(password!, "id"),
      class: "acc-input",
      type: "password",
      autoComplete: "current-password",
      placeholder: "パスワードを入力",
      value: "sample-pass-1",
    });
    const invalidOf = (invalid: "newEmail" | "password" | null) =>
      tagsOf(formHtml({ ...filled, invalid }), "input").map((tag) => attr(tag, "aria-invalid"));
    expect(invalidOf(null)).toEqual([undefined, undefined]);
    expect(invalidOf("newEmail")).toEqual(["true", undefined]);
    expect(invalidOf("password")).toEqual([undefined, "true"]);

    const buttonOf = (busy: boolean) => tagsOf(formHtml({ ...filled, busy }), "button")[0]!;
    expect(attrsOf(buttonOf(false))).toEqual({ type: "submit", class: "acc-btn-primary" });
    expect(attrsOf(buttonOf(true))).toEqual({
      type: "submit",
      class: "acc-btn-primary",
      "aria-disabled": "true",
    });
  });

  it("「変更する」を押すと、押したボタンに焦点を移してから onChangePassword を呼ぶ（閉じたときの焦点の戻り先。Safari は、クリックしたボタンに焦点を移さない）", () => {
    const order: string[] = [];
    const onChangePassword = () => order.push("開く");
    click(byClass(treeOf(CredentialCard, { email: null, onChangePassword }), "acc-btn-grey"), () =>
      order.push("焦点"),
    );
    expect(order).toEqual(["焦点", "開く"]);
  });

  it("失敗した欄の誤りの色は、その欄を書き換えると消え、ほかの欄を書き換えても消えない。応答を待つ間にその欄を書き換えていたら、通知だけで色は付けない。送信中はボタンを押せない", async () => {
    await withLiveComponents(
      () => import("@/components/admin/account/CredentialCard"),
      async ({ CredentialCard: Card, EmailChangeForm: Form }, mount) => {
        const card = mount(Card, {
          email: "hanako@example.com",
          onChangePassword: () => undefined,
        });
        type FormProps = Parameters<typeof EmailChangeForm>[0];
        const form = () => onlyElement(card.tree(), Form).props as unknown as FormProps;
        const press = () => {
          const request = heldRequest<string>();
          reauthenticate.mockReturnValueOnce(request.answered);
          form().onSubmit({ preventDefault: () => undefined } as Parameters<
            FormProps["onSubmit"]
          >[0]);
          return request;
        };
        form().onEdit("newEmail", "taro@example.com");
        form().onEdit("password", "wrong-pass-1");
        expect(form()).toMatchObject({ newEmail: "taro@example.com", password: "wrong-pass-1" });

        const first = press();
        expect(form()).toMatchObject({ busy: true, invalid: null });
        await first.fail(new Error("誤ったパスワード"));
        expect(form()).toMatchObject({ busy: false, invalid: "password" });
        form().onEdit("newEmail", "jiro@example.com");
        expect(form().invalid).toBe("password");
        form().onEdit("password", "wrong-pass-2");
        expect(form().invalid).toBeNull();
        form().onEdit("password", "wrong-pass-1"); // 断られた値に打ち直しても、送り直すまで付けない
        expect(form().invalid).toBeNull();

        const second = press();
        form().onEdit("password", "sample-pass-1");
        await second.fail(new Error("誤ったパスワード"));
        expect(form()).toMatchObject({ busy: false, invalid: null, password: "sample-pass-1" });
        expect(show.mock.calls).toEqual([
          ["現在のパスワードが正しくありません", "error"],
          ["現在のパスワードが正しくありません", "error"],
        ]);
        expect(updateMe).not.toHaveBeenCalled();
      },
    );
  });

  it("JS が動き出す前に打った新しいメールアドレスを受け取る（パスワードの欄が出る）。何も打っていなければ、何もしない", async () => {
    await withLiveComponents(
      () => import("@/components/admin/account/CredentialCard"),
      ({ EmailChangeForm: Form }, mount) => {
        vi.stubGlobal("document", { activeElement: null });
        for (const entered of ["taro@example.com", ""]) {
          const onEdit = vi.fn();
          mount(
            Form,
            {
              newEmail: "",
              password: "",
              invalid: null,
              busy: false,
              onEdit,
              onSubmit: () => undefined,
            },
            {
              attach: (tree) => {
                const { ref } = onlyElement(tree, "input").props;
                (ref as { current: unknown }).current = { value: entered };
              },
            },
          );
          expect(onEdit.mock.calls).toEqual(entered === "" ? [] : [["newEmail", entered]]);
        }
      },
    );
  });
});

describe("M7-misc-17 「メールアドレスを変更」を押したとき（submitEmailChange。11-8 §2.9.7）", () => {
  const INPUT: SubmitEmailChangeInput = {
    currentEmail: "hanako@example.com",
    newEmail: "taro@example.com",
    password: "sample-pass-1",
    busy: false,
  };
  /** 呼ばれた順の記録と env。failures の誤りを投げる */
  function setup(failures: { readonly reauthenticate?: Error; readonly updateMe?: Error } = {}) {
    const log: unknown[] = [];
    const env = {
      reauthenticate: async (...args: readonly string[]) => {
        log.push(["reauthenticate", ...args]);
        if (failures.reauthenticate) throw failures.reauthenticate;
        return "id-token";
      },
      updateMe: async (patch: unknown) => {
        log.push(["updateMe", patch]);
        if (failures.updateMe) throw failures.updateMe;
      },
      setBusy: (busy: boolean) => log.push(["busy", busy]),
      setInvalid: (field: string | null) => log.push(["invalid", field]),
      notify: (message: string, kind: string) => log.push([kind, message]),
      assign: (url: string) => log.push(["assign", url]),
    };
    return { env, log };
  }

  it("成功: 送信中にし、前の誤りの色を消してから、再認証・更新の順に送る。通知（T-37）を出し、1.5 秒後に /admin/login（reset を付けない）へ移る。移るまで送信中のまま", async () => {
    vi.useFakeTimers();
    const { env, log } = setup();
    await submitEmailChange(INPUT, env);
    expect(log.splice(0)).toEqual([
      ["busy", true],
      ["invalid", null],
      ["reauthenticate", "hanako@example.com", "sample-pass-1"],
      ["updateMe", { email: "taro@example.com", reauthIdToken: "id-token" }],
      ["info", "メールアドレスを変更しました。もう一度ログインしてください"],
    ]);
    vi.advanceTimersByTime(1499);
    expect(log).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(log).toEqual([["assign", "/admin/login"]]);
    vi.advanceTimersByTime(60_000);
    expect(log).toHaveLength(1);
  });

  it("失敗: 送信中を解き、その欄を誤りの色にして、エラーの通知を出す。画面は移らない", async () => {
    vi.useFakeTimers();
    for (const [failures, field, message] of [
      [
        { reauthenticate: new AdminAuthError("invalid_credential") },
        "password",
        "現在のパスワードが正しくありません",
      ],
      [{ reauthenticate: new AdminAuthError("network") }, null, NETWORK_TEXT],
      [
        {
          updateMe: new AdminApiError(
            409,
            "EMAIL_ALREADY_REGISTERED",
            "このメールアドレスはすでに登録されています",
          ),
        },
        "newEmail",
        "このメールアドレスはすでに登録されています",
      ],
    ] as const) {
      const { env, log } = setup(failures);
      await submitEmailChange(INPUT, env);
      vi.advanceTimersByTime(60_000);
      expect(log.slice(-3)).toEqual([
        ["busy", false],
        ["invalid", field],
        ["error", message],
      ]);
    }
  });

  it("送信中・今のメールアドレスが無い・どちらかの欄が空のときは、何もしない", async () => {
    for (const change of [
      { busy: true },
      { currentEmail: null },
      { newEmail: "" },
      { password: "" },
    ]) {
      const { env, log } = setup();
      await submitEmailChange({ ...INPUT, ...change }, env);
      expect(log, JSON.stringify(change)).toEqual([]);
    }
  });
});

describe("（ID なし）アカウント画面の組み立て（AccountPage。11-8 §2.9.1・§2.9.2）", () => {
  const pageHtml = (role: AdminRole, adminUsers: AdminUserListDto | null) =>
    render(AccountPage, { me: meOf(role), adminUsers });
  const admin = pageHtml("admin", null);
  const partsOf = (html: string) =>
    childElements(html).map((part) => [nameOf(part), childElements(part).map(nameOf)]);

  it("役割 admin: 見出しの部（見出しと説明・カード 3 枚・見出し 2 と説明）、ログイン情報の部（2 枚のカードと「ログアウト」）、パスワード再設定のポップアップ。「リンクを作り直す」・その確認・管理者一覧は無い", () => {
    expect(nameOf(admin)).toBe("div.acc-page");
    expect(partsOf(admin)).toEqual([
      ["div.acc-root", ["div.acc-ph", "div.acc-grid", "h2.acc-sec", "p.acc-sd"]],
      [
        "div.acc-profile",
        ["div.acc-pcard.acc-pcard--profile", "div.acc-pcard.acc-pcard--cred", "button.acc-logout"],
      ],
      ["dialog.pwr-dialog", []],
    ]);
    expect(childElements(elementOf(admin, 'class="acc-grid"'))).toHaveLength(3);
    expect(admin).not.toContain("リンクを作り直す");
    // 一覧を渡されても、責任者の権限でなければ出さない
    expect(pageHtml("admin", ADMINS)).toBe(admin);
  });

  it.each(["owner", "super_admin"] as const)(
    "役割 %s: カード 3 枚の下に管理者一覧、3 枚目に「リンクを作り直す」。その確認のポップアップは、再設定のポップアップと同じく .acc-root の外・.acc-page の直下に、閉じた形で置く",
    (role) => {
      const html = pageHtml(role, ADMINS);
      expect(partsOf(html)).toEqual([
        [
          "div.acc-root",
          ["div.acc-ph", "div.acc-grid", "div.acc-card.acc-admins", "h2.acc-sec", "p.acc-sd"],
        ],
        partsOf(admin)[1],
        ["dialog.adm-popup-std.acc-confirm", ["h2", "p", "div.acc-confirm__actions"]],
        ["dialog.pwr-dialog", []],
      ]);
      expect(html).toContain(
        render(AdminUserListCard, { list: ADMINS }).match(/<table.*<\/table>/)![0],
      );
      expect(textOf(elementOf(html, 'class="acc-rotate-row"'))).toBe("リンクを作り直す");
      for (const dialog of tagsOf(html, "dialog")) expect(dialog).not.toMatch(/\sopen\b/);
      // 一覧の取得を渡さなければ、一覧だけが出ない
      expect(pageHtml(role, null)).not.toContain("acc-admins");
    },
  );

  it("見出しは、アカウント（h1）、カードの見出しと「ログイン情報」（h2）、2 つの変更（h3）の順。説明 2 つの文言", () => {
    expect(headingsOf(childElements(admin)[0]! + childElements(admin)[1]!)).toEqual([
      "h1 アカウント",
      "h2 求職者用の回答リンク",
      "h2 既存スタッフ用の回答リンク",
      "h2 管理者を追加するリンク回答者には送らない",
      "h2 ログイン情報",
      "h3 メールアドレスを変更",
      "h3 パスワードを変更",
    ]);
    expect(textOf(childElements(elementOf(admin, 'class="acc-ph"'))[1]!)).toBe(
      "受験してもらうための回答リンクと、ログイン情報を管理します。",
    );
    expect(textOf(elementOf(admin, 'class="acc-sd"'))).toBe(
      "お名前とメールアドレスの確認、メールアドレス・パスワードの変更ができます。",
    );
  });

  it("自分の役割の行・リンクの発行日時・「再表示できません」の文は出さない（前の画面にあったもの）", () => {
    const text = textOf(admin);
    for (const gone of ["役割", "発行", "再表示"]) {
      expect(text, gone).not.toContain(gone);
    }
  });

  it("カード・お名前・メールアドレスには me の値を渡す。再設定のポップアップには今のメールアドレスを渡し（無ければ空）、初めは閉じている", () => {
    const links = tagsOf(elementOf(admin, 'class="acc-grid"'), "input").map((tag) =>
      attr(tag, "value")?.replace("&amp;", "&"),
    );
    expect(links).toEqual([LINKS.applicant, LINKS.executive, LINKS.adminInvite]);
    const inputs = tagsOf(elementOf(admin, "acc-pcard--profile"), "input");
    expect(inputs.map((tag) => attr(tag, "value"))).toEqual(["見本 花子", "hanako@example.com"]);
    for (const [email, initialEmail] of [
      ["hanako@example.com", "hanako@example.com"],
      [null, ""],
    ] as const) {
      const tree = treeOf(AccountPage, { me: meOf("admin", email), adminUsers: null });
      expect(onlyElement(tree, PasswordResetDialog).props).toEqual({
        open: false,
        initialEmail,
        onClose: expect.any(Function),
      });
      expect(onlyElement(tree, CredentialCard).props.email).toBe(email);
    }
  });

  it("お名前が保存できたら、画面を読み直す（管理者一覧の自分の行を新しくする）", () => {
    const tree = treeOf(AccountPage, { me: meOf("owner"), adminUsers: ADMINS });
    expect(refresh).not.toHaveBeenCalled();
    (onlyElement(tree, ProfileCard).props.onSaved as () => void)();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("「リンクを作り直す」で確認のポップアップ、「変更する」で再設定のポップアップが開き、「キャンセル」「閉じる」（と Esc）で閉じる", async () => {
    await withLiveComponents(
      () => import("@/components/admin/account/AccountPage"),
      ({ AccountPage: Page }, mount) => {
        const page = mount(Page, { me: meOf("owner"), adminUsers: ADMINS });
        for (const [opener, closer] of [
          ["onRotate", "onCancel"],
          ["onChangePassword", "onClose"],
        ] as const) {
          const call = (name: string) => (propsWith(page.tree(), name)[name] as () => void)();
          const isOpen = () => propsWith(page.tree(), closer).open;
          expect(isOpen(), opener).toBe(false);
          call(opener);
          expect(isOpen(), opener).toBe(true);
          call(closer);
          expect(isOpen(), opener).toBe(false);
        }
      },
    );
  });

  describe("「作り直す」を押したとき", () => {
    const ROTATED = { adminInvite: NEW_INVITE, rotatedAt: "2026-12-22T00:00:00.000Z" };
    const confirm = async () => {
      const tree = treeOf(AccountPage, { me: meOf("owner"), adminUsers: ADMINS });
      (onlyElement(tree, RotateInviteDialog).props.onConfirm as () => void)();
      await settle();
    };

    it("応答を待つ間は、確認のポップアップを開いたまま送信中（busy）にし、もう一度押しても送らない。失敗したら、送信中を解いて開いたまま（「キャンセル」で閉じても、成功の通知は出さない）。成功したら、閉じて、欄を応答のリンクにし（読み直しを待たない）、画面を読み直し、閉じたあとに成功の通知を 1 回だけ出す", async () => {
      await withLiveComponents(
        () => import("@/components/admin/account/AccountPage"),
        async ({ AccountPage: Page }, mount) => {
          const page = mount(Page, { me: meOf("owner"), adminUsers: ADMINS });
          const dialog = () => propsWith(page.tree(), "onConfirm");
          const link = () =>
            (propsWith(page.tree(), "onRotate").links as MeDto["links"]).adminInvite;
          const press = () => {
            const request = heldRequest<typeof ROTATED>();
            rotateInviteToken.mockReturnValueOnce(request.answered);
            (dialog().onConfirm as () => void)();
            return request;
          };
          (propsWith(page.tree(), "onRotate").onRotate as () => void)();
          expect(dialog()).toMatchObject({ open: true, busy: false });

          const failing = press();
          expect(dialog()).toMatchObject({ open: true, busy: true });
          (dialog().onConfirm as () => void)();
          expect(rotateInviteToken).toHaveBeenCalledTimes(1);
          await failing.fail(new Error("boom"));
          expect(dialog()).toMatchObject({ open: true, busy: false });
          expect(link()).toBe(LINKS.adminInvite);
          expect(show.mock.calls).toEqual([[NETWORK_TEXT, "error"]]);
          expect(refresh).not.toHaveBeenCalled();
          (dialog().onCancel as () => void)();
          expect(dialog()).toMatchObject({ open: false });
          expect(show).toHaveBeenCalledTimes(1);

          (propsWith(page.tree(), "onRotate").onRotate as () => void)();
          show.mockClear();
          await press().succeed(ROTATED);
          expect(show).not.toHaveBeenCalled(); // 描き直す前（ポップアップがまだ開いている）
          expect(dialog()).toMatchObject({ open: false, busy: false });
          expect(link()).toBe(NEW_INVITE);
          expect(refresh).toHaveBeenCalledTimes(1);
          page.update({ me: meOf("owner"), adminUsers: ADMINS });
          expect(show.mock.calls).toEqual([["管理者を追加するリンクを作り直しました"]]);
        },
      );
    });

    it("済んだか分からない失敗では、応答だけが届かず、サーバでは済んでいることがあるので、今のリンクを読んで欄に入れる（ポップアップは開いたまま）。待つ間にもう一度作り直したら、あとから届いた前のリンクは使わない", async () => {
      await withLiveComponents(
        () => import("@/components/admin/account/AccountPage"),
        async ({ AccountPage: Page }, mount) => {
          const me = meOf("owner");
          const page = mount(Page, { me, adminUsers: ADMINS });
          const link = () =>
            (propsWith(page.tree(), "onRotate").links as MeDto["links"]).adminInvite;
          const press = async (answer: Promise<typeof ROTATED>) => {
            rotateInviteToken.mockReturnValueOnce(answer);
            (propsWith(page.tree(), "onConfirm").onConfirm as () => void)();
            await settle();
          };
          (propsWith(page.tree(), "onRotate").onRotate as () => void)();

          const lost = "http://localhost:3000/admin/signup?q=lost-example";
          fetchMe.mockResolvedValueOnce({ ...me, links: { ...LINKS, adminInvite: lost } });
          await press(Promise.reject(new Error("途中で切れた応答")));
          expect(link()).toBe(lost);
          expect(propsWith(page.tree(), "onConfirm")).toMatchObject({ open: true, busy: false });
          expect(show.mock.calls).toEqual([[NETWORK_TEXT, "error"]]);

          const late = heldRequest<MeDto>();
          fetchMe.mockReturnValueOnce(late.answered);
          await press(Promise.reject(new Error("途中で切れた応答")));
          await press(Promise.resolve(ROTATED));
          await late.succeed({ ...me, links: { ...LINKS, adminInvite: lost } });
          expect(link()).toBe(NEW_INVITE);
          expect(refresh).toHaveBeenCalledTimes(1);
        },
      );
    });

    it("画面を読み直してリンクが変わったら（ほかの責任者が作り直していた）、欄をそのリンクにする", async () => {
      await withLiveComponents(
        () => import("@/components/admin/account/AccountPage"),
        ({ AccountPage: Page }, mount) => {
          const me = meOf("owner");
          const page = mount(Page, { me, adminUsers: ADMINS });
          page.update({
            me: { ...me, links: { ...LINKS, adminInvite: NEW_INVITE } },
            adminUsers: ADMINS,
          });
          expect(propsWith(page.tree(), "onRotate").links).toEqual({
            ...LINKS,
            adminInvite: NEW_INVITE,
          });
        },
      );
    });

    it("失敗: エラーの通知に応答の文を出し（API の誤りでなければ T-33）、画面は読み直さない。今のリンクを読むのは、済んだか分からない失敗（通信の失敗・5xx・途中で切れた応答）だけで、断られたとき（4xx）は読まない", async () => {
      const refused = "この操作には責任者の権限が必要です";
      const internal = "サーバ内部でエラーが発生しました";
      for (const [error, message, reads] of [
        [new AdminApiError(403, "ROLE_REQUIRED", refused), refused, 0],
        [new AdminApiError(500, "INTERNAL_ERROR", internal), internal, 1],
        [new AdminApiError(0, "NETWORK_ERROR", NETWORK_TEXT), NETWORK_TEXT, 1],
        [new Error("途中で切れた応答"), NETWORK_TEXT, 1],
      ] as const) {
        show.mockClear();
        fetchMe.mockClear();
        rotateInviteToken.mockRejectedValueOnce(error);
        await confirm();
        expect(show.mock.calls).toEqual([[message, "error"]]);
        expect(fetchMe, message).toHaveBeenCalledTimes(reads);
      }
      expect(refresh).not.toHaveBeenCalled();
    });
  });
});
