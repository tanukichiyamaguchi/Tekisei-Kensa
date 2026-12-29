// 認証の画面の部品（11-8 §2.10〜§2.13、別表D のクラス）と、招待のリンクの通知（§2.12.4）を renderToStaticMarkup で静的な HTML に描いて
// 確かめる（DOM のライブラリは足さない。admin-shell.test.ts と同じ作り。next/link は node でもそのまま a 要素に描ける）。
//   - ID なし: AuthLayout（共通の形）の HTML。main が 1 つ、ロゴはリンクでも見出しでもない、通知の領域がある。3 つのページ（page.tsx）の、
//     ログイン済み（有効なセッション Cookie）の人の扱い（ログインと登録はほかの画面へ移し、新しいパスワードは移さない）と、クエリから部品に
//     渡すもの（Cookie・その検証・転送を差し替え、返した要素の木を読む）
//   - M7-misc-11・14 の HTML のうち入力欄（AuthIconInput）: 名前・種類・autocomplete・誤りの aria-invalid と、パスワードの表示の
//     切り替え（隠している形と表示している形の名前・aria-pressed・アイコン・input の type）
//   - M7-misc-11 の HTML の分: 登録（SignupForm）の並びと文言・リンク、パスワードの欄がメールアドレスに文字があるときだけ出ること、
//     誤りの欄の aria-invalid。招待のリンクの通知は form の外に閉じた形で置く
//   - M7-misc-12 の HTML の分: 再設定のポップアップ（PasswordResetDialog）。閉じているときは dialog の中が空、開いているときは入力の形と
//     渡されたメールアドレス、空と送信中は「送信する」が押せない、誤りの aria-invalid、送信のあとの形。Esc で閉じ、暗幕では閉じない設定で
//     ポップアップのフック（useModalDialog）を呼ぶこと（フックを差し替えて引数を読む）
//   - M7-misc-13 の HTML の分: 新しいパスワード（NewPasswordForm）。コードが無いときは T-23 と「ログイン画面へ」が初めの描画から出る、
//     コードがあるときは確かめている間の文、カード（NewPasswordCard）の並び
//   - M7-misc-14 の HTML の分: ログイン（LoginForm）の並びと文言・リンク。再設定のポップアップは form の外に閉じた形で置く
//   - M7-misc-16 の HTML の分: 通知（SweetAlert）の警告のアイコンの有無、className が根の dialog に足されること、呼び出した部品の中に描かれる
//     こと。時間・Esc・背景・差し替えは exam-alert-dialog.test.ts
//   - 状態が変わったあとの部品（live-component.ts で状態を持たせる）: ログイン画面が reset=1 を URL から外すときに渡す履歴の状態、二重の
//     送信（画面を移る間も）、失敗のあとの形・欄の誤りの色、閉じたあとに届いた結果、前の失敗の通知を消すとき、登録と新しいパスワードが
//     できたあとの順
//   - 押したときの流れ（呼ぶ順・失敗の文・行き先・reset=1 の取り出し）は auth-flows.test.ts、CSS の値は account-auth-css.test.ts。流れの結果を
//     通知・欄の色・焦点・画面の切り替えに渡すところのほとんどと、実際の焦点の移動・Esc は E2E（M7-misc-37〜39・M7-list-46）
import { createElement, isValidElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthIconInputView } from "@/components/admin/auth/AuthIconInput";
import { AuthLayout } from "@/components/admin/auth/AuthLayout";
import { LoginForm } from "@/components/admin/auth/LoginForm";
import { NewPasswordCard, NewPasswordForm } from "@/components/admin/auth/NewPasswordForm";
import {
  PasswordResetDialog,
  PasswordResetView,
  type PasswordResetViewProps,
} from "@/components/admin/auth/PasswordResetDialog";
import type * as PasswordResetDialogModule from "@/components/admin/auth/PasswordResetDialog";
import type { SignupField } from "@/components/admin/auth/signup-flow";
import { SignupFields, SignupForm } from "@/components/admin/auth/SignupForm";
import { BrandLogo } from "@/components/admin/shell/BrandLogo";
import {
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  MailOutlineIcon,
  UserIcon,
  type ShellIconProps,
} from "@/components/admin/shell/shell-icons";
import { SweetAlert } from "@/components/ui/SweetAlert";
import type * as SweetAlertModule from "@/components/ui/SweetAlert";
import { ToastProvider, useToast } from "@/components/ui/Toast";
import type { ModalDialogOptions } from "@/components/ui/useModalDialog";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import type * as AdminApiModule from "@/lib/utils/admin-api";
import type * as AdminAuthModule from "@/lib/utils/admin-auth";

import {
  elementsIn,
  heldRequest,
  onlyElement,
  propsWith,
  settle,
  submitForm,
  typeInto,
  withLiveComponents,
  type LiveComponent,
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
/** 開きタグの属性をすべて（名前は小文字 → 値） */
const attrsOf = (tag: string): Record<string, string> =>
  Object.fromEntries(
    [...tag.matchAll(/\s([\w:-]+)="([^"]*)"/g)].map((m) => [m[1]!.toLowerCase(), m[2]!]),
  );
/** 最初の開きタグ */
const openTag = (element: string): string => element.slice(0, element.indexOf(">") + 1);
/** 文字だけ（タグを除く） */
const textOf = (fragment: string): string => fragment.replace(/<[^>]+>/g, "");
/** 要素の名前 */
const tagName = (element: string): string => /^<([a-z0-9]+)/i.exec(element)?.[1] ?? "";
/** 子の要素を上から（直下だけ） */
function childElements(element: string): string[] {
  if (openTag(element).endsWith("/>")) return [];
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
/** 子の要素を上から、「要素の名前.class」で（class の無い要素は名前だけ） */
const outline = (element: string): string[] =>
  childElements(element).map((child) => {
    const className = attrsOf(openTag(child)).class;
    return className === undefined
      ? tagName(child)
      : `${tagName(child)}.${className.split(" ").join(".")}`;
  });
/** 兄弟で並ぶ要素（Fragment の描画）をまとめた要素 */
const wrap = (html: string): string => `<x>${html}</x>`;

const render = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(component, props));
/** 通知の領域（ToastProvider）の中に描く。返すのは部品の HTML だけ */
function renderInToast<P extends object>(component: ComponentType<P>, props: P): string {
  const html = renderToStaticMarkup(
    createElement(ToastProvider, null, createElement(component, props)),
  );
  const region = '<div class="toast-region"></div>';
  expect(html.endsWith(region)).toBe(true);
  return html.slice(0, -region.length);
}
const iconHtml = (icon: ComponentType<ShellIconProps>): string => render(icon, {});
const noop = () => undefined;

describe("（ID なし）認証の画面の共通の形（AuthLayout。11-8 §2.10）", () => {
  const html = render(AuthLayout, { children: createElement("p", { id: "content" }, "中身") });

  it("main.auth-layout が 1 つで、その後ろに通知の領域。main の中は上から、ロゴの行と入力のまとまりで、children は入力のまとまりの中", () => {
    expect(tagsOf(html, "main")).toEqual(['<main class="auth-layout">']);
    expect(outline(wrap(html))).toEqual(["main.auth-layout", "div.toast-region"]);
    const main = elementOf(html, 'class="auth-layout"');
    expect(outline(main)).toEqual(["div.auth-layout__inner"]);
    expect(outline(elementOf(main, 'class="auth-layout__inner"'))).toEqual([
      "div.auth-layout__logo",
      "div.auth-layout__box",
    ]);
    expect(elementOf(main, 'class="auth-layout__box"')).toBe(
      '<div class="auth-layout__box"><p id="content">中身</p></div>',
    );
  });

  it("ロゴの行は文字のロゴ（展開の形）だけで、リンクでもボタンでも見出しでもない", () => {
    expect(elementOf(html, 'class="auth-layout__logo"')).toBe(
      `<div class="auth-layout__logo">${render(BrandLogo, { variant: "full" })}</div>`,
    );
    expect(html).not.toMatch(/<(a|button|h[1-6]|nav|header)\b/);
  });

  it("中の部品は通知（useToast）を使える", () => {
    function UsesToast(): ReactNode {
      return createElement("i", null, typeof useToast().show);
    }
    expect(render(AuthLayout, { children: createElement(UsesToast) })).toContain("<i>function</i>");
  });
});

describe("M7-misc-11・M7-misc-14 入力欄（AuthIconInput。11-8 §2.11.2・§2.11.4）の HTML", () => {
  const BASE = {
    icon: createElement(MailIcon),
    label: "メールアドレス",
    placeholder: "メールアドレスを入力",
    type: "email",
    autoComplete: "email",
    value: "taro@example.com",
    onChange: noop,
    revealed: false,
    onToggleReveal: noop,
  } as const;
  const PASSWORD = {
    ...BASE,
    icon: createElement(LockIcon),
    label: "パスワード",
    placeholder: "パスワードを入力",
    type: "password",
    autoComplete: "new-password",
    value: "sample-pass-1",
    reveal: true,
  } as const;

  it("div.auth-input-wrap の中は、左のアイコンの枠と input（必須）だけ。名前は aria-label で、見えるラベルは無い。誤りでなければ aria-invalid が無い", () => {
    const html = render(AuthIconInputView, BASE);
    expect(outline(html)).toEqual(["span.auth-input__icon", "input.auth-input"]);
    expect(elementOf(html, 'class="auth-input__icon"')).toBe(
      `<span class="auth-input__icon">${iconHtml(MailIcon)}</span>`,
    );
    expect(attrsOf(tagsOf(html, "input")[0]!)).toEqual({
      class: "auth-input",
      type: "email",
      autocomplete: "email",
      required: "",
      placeholder: "メールアドレスを入力",
      "aria-label": "メールアドレス",
      value: "taro@example.com",
    });
  });

  it("誤りのときは aria-invalid=true（枠の色は CSS が決める）", () => {
    const [input] = tagsOf(render(AuthIconInputView, { ...BASE, invalid: true }), "input");
    expect(attrsOf(input!)["aria-invalid"]).toBe("true");
  });

  it("パスワードの欄は、右に表示の切り替えのボタン。隠している形: type=password、「パスワードを表示」・aria-pressed=false・EyeIcon。表示している間の先頭の大文字への変換・自動修正・スペルチェックを止める属性も付ける", () => {
    const html = render(AuthIconInputView, PASSWORD);
    expect(outline(html)).toEqual([
      "span.auth-input__icon",
      "input.auth-input.auth-input--reveal",
      "button.auth-reveal",
    ]);
    expect(attrsOf(tagsOf(html, "input")[0]!)).toEqual({
      class: "auth-input auth-input--reveal",
      type: "password",
      autocomplete: "new-password",
      spellcheck: "false",
      autocapitalize: "none",
      autocorrect: "off",
      required: "",
      placeholder: "パスワードを入力",
      "aria-label": "パスワード",
      value: "sample-pass-1",
    });
    expect(elementOf(html, 'class="auth-reveal"')).toBe(
      `<button type="button" class="auth-reveal" aria-label="パスワードを表示" aria-pressed="false">${iconHtml(EyeIcon)}</button>`,
    );
  });

  it("表示している形: type=text、「パスワードを隠す」・aria-pressed=true・EyeOffIcon。ほかは隠している形と同じ", () => {
    const html = render(AuthIconInputView, { ...PASSWORD, revealed: true });
    expect(elementOf(html, 'class="auth-reveal"')).toBe(
      `<button type="button" class="auth-reveal" aria-label="パスワードを隠す" aria-pressed="true">${iconHtml(EyeOffIcon)}</button>`,
    );
    expect(tagsOf(html, "input")).toEqual(
      tagsOf(render(AuthIconInputView, PASSWORD), "input").map((tag) =>
        tag.replace('type="password"', 'type="text"'),
      ),
    );
  });
});

/** 欄（input）の属性のうち、並びの確かめに使うもの */
const fieldsOf = (html: string) =>
  tagsOf(html, "input").map((tag) => {
    const a = attrsOf(tag);
    return [a["aria-label"], a.placeholder, a.type, a.autocomplete, a["aria-invalid"] ?? null];
  });
/** 欄の左のアイコン（上から） */
const fieldIconsOf = (html: string): string[] =>
  html
    .split('<span class="auth-input__icon">')
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf("</span>")));

describe("M7-misc-14 ログイン（LoginForm。11-8 §2.11.2）の HTML", () => {
  const html = renderInToast(LoginForm, { next: "/admin" });
  const form = elementOf(html, 'class="auth-form"');

  it("form（novalidate。JS が動き出す前に押してもページを読み込み直さない method=dialog）の中は上から、見出し 1「ログイン」・入力のまとまり・「ログイン」・下の行。再設定のポップアップは form の外に閉じた形（open なし・中は空）で置く", () => {
    expect(outline(wrap(html))).toEqual(["form.auth-form", "dialog.pwr-dialog"]);
    expect(attrsOf(openTag(form))).toEqual({
      class: "auth-form",
      method: "dialog",
      novalidate: "",
    });
    expect(outline(form)).toEqual([
      "h1.auth-title",
      "div.auth-fields",
      "button.auth-submit",
      "div.auth-switch",
    ]);
    expect(elementOf(form, "<h1")).toBe('<h1 class="auth-title">ログイン</h1>');
    expect(tagsOf(html, "h1")).toHaveLength(1);
    const dialog = elementOf(html, 'class="pwr-dialog"');
    expect(attrsOf(openTag(dialog))).not.toHaveProperty("open");
    expect(childElements(dialog)).toEqual([]);
  });

  it("入力のまとまり: メールアドレス（username・MailIcon）、パスワード（current-password・LockIcon・表示の切り替え）、「パスワードを忘れた方はこちら」（押しても送信しないボタン）", () => {
    const fields = elementOf(form, 'class="auth-fields"');
    expect(outline(fields)).toEqual([
      "div.auth-input-wrap",
      "div.auth-input-wrap",
      "button.auth-forgot",
    ]);
    expect(fieldsOf(fields)).toEqual([
      ["メールアドレス", "メールアドレス", "email", "username", null],
      ["パスワード", "パスワード", "password", "current-password", null],
    ]);
    expect(fieldIconsOf(fields)).toEqual([iconHtml(MailIcon), iconHtml(LockIcon)]);
    expect(outline(childElements(fields)[1]!).at(-1)).toBe("button.auth-reveal");
    expect(elementOf(fields, 'class="auth-forgot"')).toBe(
      '<button type="button" class="auth-forgot">パスワードを忘れた方はこちら</button>',
    );
  });

  it("「ログイン」は押せる送信のボタン。下の行は「アカウントをお持ちでない方はこちら」と、リンク「アカウント作成」（/admin/signup。クエリなし）", () => {
    expect(elementOf(form, 'class="auth-submit"')).toBe(
      '<button type="submit" class="auth-submit">ログイン</button>',
    );
    expect(elementOf(form, 'class="auth-switch"')).toBe(
      '<div class="auth-switch"><span>アカウントをお持ちでない方はこちら</span><a href="/admin/signup">アカウント作成</a></div>',
    );
  });
});

describe("M7-misc-11 管理者追加の登録（SignupForm。11-8 §2.12.2）の HTML", () => {
  const html = renderInToast(SignupForm, { inviteToken: "a".repeat(43) });
  const form = elementOf(html, 'class="auth-form auth-form--signup"');

  it("form（novalidate・method=dialog）の中は上から、見出し 1「アカウント登録」・入力のまとまり・「登録する」・下の行（リンク「ログイン」は /admin/login。クエリなし）", () => {
    expect(attrsOf(openTag(form))).toEqual({
      class: "auth-form auth-form--signup",
      method: "dialog",
      novalidate: "",
    });
    expect(outline(form)).toEqual([
      "h1.auth-title",
      "div.auth-fields",
      "button.auth-submit",
      "div.auth-switch",
    ]);
    expect(elementOf(form, "<h1")).toBe('<h1 class="auth-title">アカウント登録</h1>');
    expect(elementOf(form, 'class="auth-submit"')).toBe(
      '<button type="submit" class="auth-submit">登録する</button>',
    );
    expect(elementOf(form, 'class="auth-switch"')).toBe(
      '<div class="auth-switch"><span>すでにアカウントをお持ちですか？</span><a href="/admin/login">ログイン</a></div>',
    );
  });

  it("招待トークンが無くても同じ HTML（開いたときには確かめず、案内も出さない。§2.12.1）", () => {
    expect(renderInToast(SignupForm, { inviteToken: null })).toBe(html);
  });

  it("招待のリンクの通知は form の外に、閉じた形（open なし）で置く: 警告のアイコン・見出し「エラー」・本文 2 行（改行 1 つ）", () => {
    expect(outline(wrap(html))).toEqual(["form.auth-form.auth-form--signup", "dialog.swal-layer"]);
    const dialog = elementOf(html, 'class="swal-layer"');
    expect(attrsOf(openTag(dialog))).not.toHaveProperty("open");
    expect(outline(elementOf(dialog, 'class="swal-modal"'))).toEqual([
      "div.swal-icon-warning",
      "h2.swal-title",
      "div.swal-content",
    ]);
    expect(textOf(elementOf(dialog, 'class="swal-title"'))).toBe("エラー");
    expect(textOf(elementOf(dialog, 'class="swal-content"'))).toBe(
      "招待リンクが間違っております。\n再度リンクをお確かめください。",
    );
  });

  const NAME = ["お名前", "お名前を入力", "text", "name"] as const;
  const EMAIL = ["メールアドレス", "メールアドレスを入力", "email", "email"] as const;
  const PASSWORD = ["パスワード", "パスワードを入力", "password", "new-password"] as const;
  const fields = (email: string, ...invalid: SignupField[]) =>
    render(SignupFields, {
      values: { name: "見本 太郎", email, password: "sample-pass-1" },
      invalid,
      onEdit: noop,
    });

  it("入力のまとまり: 初めはお名前（UserIcon）とメールアドレス（MailIcon）だけ。メールアドレスに文字があるときだけ、パスワード（LockIcon・表示の切り替え）が下に出る", () => {
    // 初めの描画（どの欄も空）と、メールアドレスだけが空のときは 2 つ
    const initial = elementOf(form, 'class="auth-fields"');
    for (const two of [initial, fields("")]) {
      expect(outline(two)).toEqual(["div.auth-input-wrap", "div.auth-input-wrap"]);
      expect(fieldsOf(two)).toEqual([
        [...NAME, null],
        [...EMAIL, null],
      ]);
      expect(fieldIconsOf(two)).toEqual([iconHtml(UserIcon), iconHtml(MailIcon)]);
      expect(two).not.toContain("auth-reveal");
    }
    // 1 文字でも（形が正しくなくても）出る。入れてあった値も残っている
    const three = fields("t");
    expect(fieldsOf(three)).toEqual([
      [...NAME, null],
      [...EMAIL, null],
      [...PASSWORD, null],
    ]);
    expect(fieldIconsOf(three).at(-1)).toBe(iconHtml(LockIcon));
    expect(outline(childElements(three)[2]!).at(-1)).toBe("button.auth-reveal");
    expect(tagsOf(three, "input").map((tag) => attrsOf(tag).value)).toEqual([
      "見本 太郎",
      "t",
      "sample-pass-1",
    ]);
  });

  it("誤りの欄だけに aria-invalid（2 つ以上でも）", () => {
    const invalidOf = (html: string) => fieldsOf(html).map((field) => field.at(-1));
    expect(invalidOf(fields("t", "email"))).toEqual([null, "true", null]);
    expect(invalidOf(fields("t", "name", "password"))).toEqual(["true", null, "true"]);
  });
});

describe("M7-misc-12 パスワード再設定のポップアップ（PasswordResetDialog。11-8 §2.13.1）の HTML", () => {
  const VIEW: PasswordResetViewProps = {
    titleId: "title",
    email: "taro@example.com",
    sent: false,
    invalid: false,
    busy: false,
    onEdit: noop,
    onSubmit: noop,
    onClose: noop,
  };
  const view = (patch: Partial<PasswordResetViewProps> = {}) =>
    render(PasswordResetView, { ...VIEW, ...patch });

  it("閉じているときは、dialog.pwr-dialog（open なし）の中が空（ログイン画面で、名前「メールアドレス」の欄は 1 つだけ）", () => {
    const html = renderInToast(PasswordResetDialog, {
      open: false,
      initialEmail: "taro@example.com",
      onClose: noop,
    });
    expect(html).toMatch(/^<dialog class="pwr-dialog" aria-labelledby="[^"]+"><\/dialog>$/);
  });

  it("開いているとき（showModal() はマウントのあと）は入力の形で、欄の初めの値は渡されたメールアドレス。dialog の名前は見出し", () => {
    const html = renderInToast(PasswordResetDialog, {
      open: true,
      initialEmail: "taro@example.com",
      onClose: noop,
    });
    const labelledBy = attrsOf(openTag(html))["aria-labelledby"]!;
    expect(html).toBe(
      `<dialog class="pwr-dialog" aria-labelledby="${labelledBy}">${view({ titleId: labelledBy })}</dialog>`,
    );
  });

  it("入力の形: 見出し 2 と本文、メールアドレスの欄（開いたときに焦点が来る印 data-autofocus）、「閉じる」（送信しない）と「送信する」。後ろに、空の読み上げの領域（role=status）", () => {
    const html = view();
    expect(outline(wrap(html))).toEqual(["form.pwr-form", "span.adm-visually-hidden"]);
    const form = elementOf(html, 'class="pwr-form"');
    expect(attrsOf(openTag(form))).toEqual({ class: "pwr-form", novalidate: "" });
    expect(outline(form)).toEqual(["div.pwr-texts", "input.pwr-input", "div.pwr-actions"]);
    expect(elementOf(form, 'class="pwr-texts"')).toBe(
      '<div class="pwr-texts"><h2 id="title" class="pwr-title">パスワード再設定</h2><p class="pwr-text">ご登録したメールアドレスを入力してください。パスワード再設定用のリンクをお送りします。</p></div>',
    );
    expect(attrsOf(tagsOf(form, "input")[0]!)).toEqual({
      class: "pwr-input",
      type: "email",
      autocomplete: "email",
      placeholder: "メールアドレスを入力",
      "aria-label": "メールアドレス",
      "data-autofocus": "true",
      value: "taro@example.com",
    });
    expect(elementOf(form, 'class="pwr-actions"')).toBe(
      '<div class="pwr-actions"><button type="button" class="pwr-close">閉じる</button><button type="submit" class="pwr-send">送信する</button></div>',
    );
    expect(elementOf(html, 'role="status"')).toBe(
      '<span class="adm-visually-hidden" role="status"></span>',
    );
  });

  it("「送信する」は、欄が空のときと送信中は押せない（aria-disabled）。「閉じる」はいつも押せる。形の誤りは欄の aria-invalid", () => {
    const disabledOf = (html: string) =>
      tagsOf(html, "button").map((tag) => attrsOf(tag)["aria-disabled"] ?? null);
    expect(disabledOf(view())).toEqual([null, null]);
    expect(disabledOf(view({ email: "" }))).toEqual([null, "true"]);
    expect(disabledOf(view({ busy: true }))).toEqual([null, "true"]);
    const [input] = tagsOf(view({ invalid: true }), "input");
    expect(attrsOf(input!)["aria-invalid"]).toBe("true");
  });

  it("送信のあとの形: メールのアイコンと見出し 2「メールをご確認ください」（同じ id で dialog の名前になる）、本文、迷惑メールのフォルダの案内（本文と同じ見た目の段落。10 K-62）、「閉じる」。欄は無い。読み上げの領域には見出しの文だけ", () => {
    const html = view({ sent: true });
    expect(outline(wrap(html))).toEqual(["div.pwr-sent", "span.adm-visually-hidden"]);
    expect(elementOf(html, 'class="pwr-sent"')).toBe(
      [
        '<div class="pwr-sent">',
        `<div class="pwr-sent-head">${iconHtml(MailOutlineIcon)}<h2 id="title" class="pwr-title">メールをご確認ください</h2></div>`,
        '<p class="pwr-text">パスワード再設定用リンクを送信しました。</p>',
        '<p class="pwr-text pwr-hint">届かないときは、迷惑メールのフォルダもご確認ください。</p>',
        '<div class="pwr-actions"><button type="button" class="pwr-close">閉じる</button></div>',
        "</div>",
      ].join(""),
    );
    expect(elementOf(html, 'role="status"')).toBe(
      '<span class="adm-visually-hidden" role="status">メールをご確認ください</span>',
    );
  });

  it("ポップアップのフック（useModalDialog）を、渡された open・onClose と、Esc で閉じる（closeOnEsc は既定の真）・暗幕のクリックでは閉じない（closeOnBackdrop=false）で呼ぶ", async () => {
    const calls: ModalDialogOptions[] = [];
    vi.resetModules();
    vi.doMock("@/components/ui/useModalDialog", () => ({
      useModalDialog: (options: ModalDialogOptions) => {
        calls.push(options);
        return { ref: { current: null }, onCancel: noop, onClick: noop };
      },
    }));
    const { PasswordResetDialog: Mocked } = await vi.importActual<typeof PasswordResetDialogModule>(
      "@/components/admin/auth/PasswordResetDialog",
    );
    const onClose = () => undefined;
    render(Mocked, { open: false, initialEmail: "", onClose });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ open: false, closeOnBackdrop: false });
    expect(calls[0]!.closeOnEsc ?? true).toBe(true);
    expect(calls[0]!.onClose).toBe(onClose);
  });
  afterEach(() => {
    vi.doUnmock("@/components/ui/useModalDialog");
    vi.resetModules();
  });
});

describe("M7-misc-13 新しいパスワードの設定（NewPasswordForm。11-8 §2.13.3）の HTML", () => {
  const TITLE = '<h1 class="auth-reset__title">パスワード再設定</h1>';

  it("コードが無いときは、初めの描画（サーバの描画）から、見出し 1 の下に T-23（role=alert）の行と「ログイン画面へ」（/admin/login）の行。カードは無い", () => {
    expect(ADMIN_TEXTS.resetLinkInvalid).toBe(
      "認証リンクが無効か期限切れです。もう一度お試しください",
    );
    expect(renderInToast(NewPasswordForm, { oobCode: null })).toBe(
      [
        `<div class="auth-reset">${TITLE}`,
        '<div class="auth-reset__notice" role="alert">認証リンクが無効か期限切れです。もう一度お試しください</div>',
        '<div class="auth-reset__notice"><a class="auth-reset__login" href="/admin/login">ログイン画面へ</a></div>',
        "</div>",
      ].join(""),
    );
  });

  it("コードがあるときの初めは、確かめている間の文だけ（T-23 もカードも出さない）", () => {
    expect(renderInToast(NewPasswordForm, { oobCode: "code-1" })).toBe(
      `<div class="auth-reset">${TITLE}<div class="auth-reset__notice">確認しています…</div></div>`,
    );
  });

  it("カード: form（novalidate）の中は上から、ラベルと欄の組 2 つ（どちらも password・new-password・********。ラベルは欄に結ぶ）と「変更する」。表示の切り替えは無い", () => {
    const card = renderInToast(NewPasswordCard, { oobCode: "code-1" });
    expect(attrsOf(openTag(card))).toEqual({ class: "auth-reset__card", novalidate: "" });
    expect(outline(card)).toEqual([
      "div.auth-reset__field",
      "div.auth-reset__field",
      "button.auth-reset__submit",
    ]);
    const ids = childElements(card)
      .slice(0, 2)
      .map((field, i) => {
        expect(outline(field)).toEqual(["label.auth-reset__label", "input.auth-reset__input"]);
        const label = elementOf(field, "<label");
        expect(textOf(label)).toBe(["新しいパスワード", "新しいパスワードを再入力"][i]);
        const { id, ...input } = attrsOf(tagsOf(field, "input")[0]!);
        expect(input).toEqual({
          class: "auth-reset__input",
          type: "password",
          autocomplete: "new-password",
          placeholder: "********",
          value: "",
        });
        expect(attrsOf(openTag(label)).for).toBe(id);
        return id;
      });
    expect(new Set(ids).size).toBe(2);
    expect(elementOf(card, 'class="auth-reset__submit"')).toBe(
      '<button type="submit" class="auth-reset__submit">変更する</button>',
    );
  });
});

describe("M7-misc-16 招待のリンクの通知（SweetAlert。11-8 §2.12.4）の HTML", () => {
  type Props = Parameters<typeof SweetAlertModule.SweetAlert>[0];
  const ICON = '<div class="swal-icon-warning" aria-hidden="true">!</div>';
  const props: Props = { open: false, title: "エラー", text: "本文", onClose: noop };

  it("警告のアイコン（読み上げない「!」）は icon=warning のときだけ、箱の先頭に出る", () => {
    const boxOf = (html: string) => childElements(elementOf(html, 'class="swal-modal"'));
    const warned = boxOf(render(SweetAlert, { ...props, icon: "warning" }));
    expect(warned[0]).toBe(ICON);
    expect(warned.slice(1).map(tagName)).toEqual(["h2", "div"]);
    expect(boxOf(render(SweetAlert, props)).map(tagName)).toEqual(["h2", "div"]);
  });

  it("className は根の dialog（.swal-layer）に足す。省くと swal-layer だけ", () => {
    const classOf = (html: string) => attrsOf(tagsOf(html, "dialog")[0]!).class;
    expect(classOf(render(SweetAlert, props))).toBe("swal-layer");
    expect(classOf(render(SweetAlert, { ...props, className: "extra" }))).toBe("swal-layer extra");
  });

  it("dialog は、呼び出した部品の中（部品を置いたその場）に描く", () => {
    const html = renderToStaticMarkup(
      createElement("section", { id: "caller" }, createElement(SweetAlert, props)),
    );
    expect(html.startsWith('<section id="caller"><dialog class="swal-layer"')).toBe(true);
    expect(html.endsWith("</dialog></section>")).toBe(true);
  });
});

describe("状態が変わったあとの認証の画面（通知・API・Firebase・画面の移動は差し替える）", () => {
  const NETWORK_TEXT = "通信に失敗しました。ネットワーク接続を確認して再度お試しください";
  const toast = {
    show: vi.fn<(message: string, options?: unknown) => void>(),
    clear: vi.fn<() => void>(),
  };
  /** 通知の呼び出し（呼ばれた順。出した文か、消したこと） */
  const toastLog: string[] = [];
  const CLEARED = "（通知を消す）";
  const establishSession = vi.fn<(email: string, password: string) => Promise<void>>();
  const requestPasswordReset = vi.fn<(email: string) => Promise<void>>();
  const completePasswordReset = vi.fn<(code: string, password: string) => Promise<void>>();
  const logout = vi.fn<() => Promise<void>>();
  const recordLoginEvent = vi.fn<() => Promise<void>>();
  const acceptInvite = vi.fn<(input: object) => Promise<unknown>>();
  const MOCKS = {
    "@/components/ui/Toast": () => ({ useToast: () => toast }),
    "@/lib/utils/admin-auth": async () => ({
      ...(await vi.importActual<typeof AdminAuthModule>("@/lib/utils/admin-auth")),
      establishSession,
      requestPasswordReset,
      completePasswordReset,
    }),
    "@/lib/utils/admin-api": async () => ({
      ...(await vi.importActual<typeof AdminApiModule>("@/lib/utils/admin-api")),
      logout,
      recordLoginEvent,
      acceptInvite,
    }),
  };
  beforeEach(() => {
    toastLog.length = 0;
    toast.show.mockReset().mockImplementation((message) => void toastLog.push(message));
    toast.clear.mockReset().mockImplementation(() => void toastLog.push(CLEARED));
    establishSession.mockReset();
    requestPasswordReset.mockReset();
    completePasswordReset.mockReset();
    acceptInvite.mockReset();
    logout.mockReset().mockResolvedValue(undefined);
    recordLoginEvent.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("M7-misc-14 ログイン画面を reset=1 で開くと、URL から reset だけを外し（今の履歴の状態を付ける。消すと、あとで「戻る」で来ても画面が変わらない）、「リセット完了」を 1 回だけ出す（開発の StrictMode のように effect がもう一度動いても）。reset が無ければ出さない。どちらも、回答一覧の絞り込みの保存を消す", async () => {
    await withLiveComponents(
      () => import("@/components/admin/auth/LoginForm"),
      async ({ LoginForm: Form }, mount) => {
        const state = { tree: "今の画面の状態" };
        const location = { href: "http://localhost:3000/admin/login?next=%2Fadmin%2Faccount" };
        const replaceState = vi.fn((_: unknown, __: string, path: string) => {
          location.href = new URL(path, location.href).href;
        });
        const removeItem = vi.fn();
        vi.stubGlobal("window", {
          location,
          history: { state, replaceState },
          sessionStorage: { removeItem },
        });
        mount(Form, { next: "/admin/account" });
        await settle();
        expect(replaceState).not.toHaveBeenCalled();
        expect(toast.show).not.toHaveBeenCalled();
        expect(removeItem.mock.calls).toEqual([["ad-filter"]]);

        location.href += "&reset=1";
        mount(Form, { next: "/admin/account" }, { strict: true });
        await settle();
        expect(replaceState.mock.calls).toEqual([
          [state, "", "/admin/login?next=%2Fadmin%2Faccount"],
        ]);
        expect(toast.show.mock.calls).toEqual([
          ["パスワードのリセットが完了しました。", { title: "リセット完了" }],
        ]);
        expect(removeItem.mock.calls.length).toBeGreaterThan(1);
      },
      MOCKS,
    );
  });

  it("M7-misc-14 「ログイン」を押すと、前の失敗の通知を消してから送る。描き直す前にもう一度押しても 1 回だけ送り、送信中と、画面を移る間は押せない", async () => {
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { href: "http://localhost:3000/admin/login", assign } });
    await withLiveComponents(
      () => import("@/components/admin/auth/LoginForm"),
      async ({ LoginForm: Form }, mount) => {
        const form = mount(Form, { next: "/admin/account" });
        const submitDisabled = () =>
          elementsIn(form.tree()).find(({ props }) => props.className === "auth-submit")!.props[
            "aria-disabled"
          ];
        const press = () => {
          const request = heldRequest<undefined>();
          establishSession.mockReturnValueOnce(request.answered);
          const pressed = onlyElement(form.tree(), "form");
          submitForm(pressed);
          submitForm(pressed);
          expect(submitDisabled()).toBe("true");
          return request;
        };
        await press().fail(new Error("誤ったパスワード"));
        expect(toastLog.splice(0)).toEqual([CLEARED, ADMIN_TEXTS.loginFailed]);
        expect(submitDisabled()).toBeUndefined();
        const succeeding = press();
        expect(toastLog.splice(0)).toEqual([CLEARED]);
        await succeeding.succeed(undefined);
        expect(establishSession).toHaveBeenCalledTimes(2);
        expect(assign.mock.calls).toEqual([["/admin/account"]]);
        expect(submitDisabled()).toBe("true");
        expect(toastLog).toEqual([]);
      },
      MOCKS,
    );
  });

  describe("M7-misc-12 再設定のポップアップの「送信する」（11-8 §2.13.1）", () => {
    /** 開いているポップアップの中身を mount して、run に渡す（view は、今の形の props） */
    const withContent = (
      run: (
        content: LiveComponent<Record<string, unknown>>,
        view: () => PasswordResetViewProps,
      ) => Promise<void>,
    ) =>
      withLiveComponents(
        () => import("@/components/admin/auth/PasswordResetDialog"),
        async ({ PasswordResetDialog: Dialog, PasswordResetView: View }, mount) => {
          const dialog = mount(Dialog, {
            open: true,
            initialEmail: "taro@example.com",
            onClose: noop,
          });
          const inner = elementsIn(dialog.tree()).find(
            (element) => "initialEmail" in element.props,
          );
          const content = mount(
            inner!.type as (props: Record<string, unknown>) => ReactNode,
            inner!.props,
          );
          await run(
            content,
            () => onlyElement(content.tree(), View).props as unknown as PasswordResetViewProps,
          );
        },
        MOCKS,
      );
    const hold = () => {
      const request = heldRequest<undefined>();
      requestPasswordReset.mockReturnValueOnce(request.answered);
      return request;
    };

    it("描き直す前にもう一度押しても 1 回だけ送る。通信の失敗は、エラーの通知（T-33）だけで、入力の形と入れた値のまま（欄に誤りの色を付けず、また押せる）。もう一度押すと、前の失敗の通知を消してから送り、送れたら、通知の無い、送信のあとの形になる", async () => {
      await withContent(async (_, view) => {
        const failing = hold();
        const pressed = view();
        pressed.onSubmit();
        pressed.onSubmit();
        expect(requestPasswordReset.mock.calls).toEqual([["taro@example.com"]]);
        expect(view()).toMatchObject({ busy: true, sent: false });
        await failing.fail(new Error("network"));
        expect(toastLog.splice(0)).toEqual([CLEARED, NETWORK_TEXT]);
        const failed = { email: "taro@example.com", busy: false, sent: false, invalid: false };
        expect(view()).toMatchObject(failed);

        const sending = hold();
        view().onSubmit();
        expect(toastLog.splice(0)).toEqual([CLEARED]);
        await sending.succeed(undefined);
        expect(view()).toMatchObject({ sent: true, busy: false });
        expect(toastLog).toEqual([]);
      });
    });

    it("メールアドレスの形が正しくなければ、送らずに、欄の誤りの色とエラーの通知で知らせる（入力の形のまま）。書き換えると、色が消える", async () => {
      await withContent(async (_, view) => {
        view().onEdit("taro");
        view().onSubmit();
        await settle();
        expect(view()).toMatchObject({ email: "taro", invalid: true, busy: false, sent: false });
        expect(toastLog).toEqual([CLEARED, "メールアドレスの形式が正しくありません"]);
        expect(requestPasswordReset).not.toHaveBeenCalled();
        view().onEdit("taro@example.com");
        expect(view()).toMatchObject({ email: "taro@example.com", invalid: false });
      });
    });

    it("応答を待つ間に閉じたら、届いた結果を捨てる（成功でも通信の失敗でも、閉じたあとの画面の通知を変えない）", async () => {
      for (const answer of ["succeed", "fail"] as const) {
        await withContent(async (content, view) => {
          const request = hold();
          view().onSubmit();
          content.unmount();
          toastLog.length = 0;
          if (answer === "succeed") await request.succeed(undefined);
          else await request.fail(new Error("network"));
          expect(toastLog, answer).toEqual([]);
        });
      }
      expect(requestPasswordReset).toHaveBeenCalledTimes(2);
    });
  });

  describe("M7-misc-13 新しいパスワードの「変更する」（11-8 §2.13.3）", () => {
    /** カードを mount して、run に渡す（fields は 1 つ目と 2 つ目の欄、button は「変更する」。今の描画のもの） */
    const withCard = (
      run: (card: {
        readonly form: () => ReturnType<typeof onlyElement>;
        readonly fields: () => ReturnType<typeof elementsIn>;
        readonly button: () => ReturnType<typeof onlyElement>;
      }) => Promise<void> | void,
    ) =>
      withLiveComponents(
        () => import("@/components/admin/auth/NewPasswordForm"),
        ({ NewPasswordCard: Card }, mount) => {
          const card = mount(Card, { oobCode: "code-1" });
          return run({
            form: () => onlyElement(card.tree(), "form"),
            fields: () => elementsIn(card.tree()).filter(({ type }) => type === "input"),
            button: () => onlyElement(card.tree(), "button"),
          });
        },
        MOCKS,
      );
    /** 誤りの色の付いた欄（1 つ目・2 つ目） */
    const invalidOf = (fields: ReturnType<typeof elementsIn>) =>
      fields.map(({ props }) => props["aria-invalid"] === "true");

    it("描き直す前にもう一度押しても 1 回だけ送る（2 回目は使い終わったコードになり、変えられたのに T-23 が出るため）。送信中と、ログイン画面へ移る間は押せない。失敗したらまた押せて、前の失敗の通知を消してから送る。変えられたら、ログアウトしてから移る（ログインしたままの別の人の画面に戻らない）", async () => {
      const assign = vi.fn();
      vi.stubGlobal("window", { location: { assign } });
      await withCard(async ({ form, fields, button }) => {
        for (const i of [0, 1]) typeInto(fields()[i]!, "sample-pass-1");
        const press = () => {
          const request = heldRequest<undefined>();
          completePasswordReset.mockReturnValueOnce(request.answered);
          const pressed = form();
          submitForm(pressed);
          submitForm(pressed);
          return request;
        };
        const failing = press();
        expect(completePasswordReset.mock.calls).toEqual([["code-1", "sample-pass-1"]]);
        expect(button().props["aria-disabled"]).toBe("true");
        await failing.fail(new Error("使えないコード"));
        expect(toastLog.splice(0)).toEqual([CLEARED, ADMIN_TEXTS.resetLinkInvalid]);
        expect(button().props["aria-disabled"]).toBeUndefined();
        expect(invalidOf(fields())).toEqual([false, false]);
        expect(logout).not.toHaveBeenCalled();

        await press().succeed(undefined);
        expect(completePasswordReset).toHaveBeenCalledTimes(2);
        expect(logout).toHaveBeenCalledTimes(1);
        expect(assign.mock.calls).toEqual([["/admin/login?reset=1"]]);
        expect(logout).toHaveBeenCalledBefore(assign);
        expect(button().props["aria-disabled"]).toBe("true");
        expect(toastLog).toEqual([CLEARED]);
      });
    });

    it("「確認用のパスワードが一致しません」の誤りの色（2 つ目の欄）は、どちらの欄を書き換えても消える。1 つ目の欄の誤りの色は、1 つ目の欄を書き換えたときだけ消える", async () => {
      await withCard(async ({ form, fields }) => {
        for (const rewritten of [0, 1]) {
          typeInto(fields()[0]!, "sample-pass-1");
          typeInto(fields()[1]!, "sample-pass-2");
          submitForm(form());
          await settle();
          expect(invalidOf(fields())).toEqual([false, true]);
          typeInto(fields()[rewritten]!, "sample-pass-3");
          expect(invalidOf(fields()), `${rewritten + 1} つ目`).toEqual([false, false]);
        }
        typeInto(fields()[0]!, "short");
        submitForm(form());
        await settle();
        expect(invalidOf(fields())).toEqual([true, false]);
        typeInto(fields()[1]!, "short");
        expect(invalidOf(fields())).toEqual([true, false]);
        typeInto(fields()[0]!, "sample-pass-1");
        expect(invalidOf(fields())).toEqual([false, false]);
        expect(completePasswordReset).not.toHaveBeenCalled();
      });
    });
  });

  it("M7-misc-11 「登録する」を押すと、前の失敗の通知を消してから確かめる（描き直す前にもう一度押しても 1 回だけ）。欄の誤りの色は、書き換えると消える。招待のリンクが使えなかったら、欄の誤りの色を消し、「登録する」に焦点を移してから、招待のリンクの通知を開く（ほかの通知は出さない）", async () => {
    await withLiveComponents(
      () => import("@/components/admin/auth/SignupForm"),
      async ({ SignupForm: Form }, mount) => {
        const { AdminApiError } = await import("@/lib/utils/admin-api");
        const form = mount(
          Form,
          { inviteToken: "a".repeat(43) },
          {
            attach: (tree) => {
              const { ref } = onlyElement(tree, "button").props;
              (ref as { current: unknown }).current = { focus: () => toastLog.push("焦点") };
            },
          },
        );
        const fields = () => propsWith(form.tree(), "values");
        const alertOpen = () => propsWith(form.tree(), "icon").open;
        const press = async () => {
          const pressed = onlyElement(form.tree(), "form");
          submitForm(pressed);
          submitForm(pressed);
          await settle();
        };
        const edit = (field: SignupField, value: string) =>
          (fields().onEdit as (field: SignupField, value: string) => void)(field, value);
        edit("email", "taro@example.com");
        edit("password", "sample-pass-1");
        await press();
        expect(toastLog.splice(0)).toEqual([CLEARED, "お名前を入力してください"]);
        expect(fields().invalid).toEqual(["name"]);
        expect(alertOpen()).toBe(false);

        edit("name", "見本 太郎");
        expect(fields().invalid).toEqual([]);
        acceptInvite.mockRejectedValueOnce(
          new AdminApiError(409, "EMAIL_ALREADY_REGISTERED", "登録されています"),
        );
        await press();
        expect(toastLog.splice(0)).toEqual([CLEARED, "登録されています"]);
        expect(fields().invalid).toEqual(["email"]);
        acceptInvite.mockRejectedValueOnce(new AdminApiError(404, "INVITE_TOKEN_INVALID", "無効"));
        await press();
        expect(toastLog).toEqual([CLEARED, "焦点"]);
        expect(fields().invalid).toEqual([]);
        expect(alertOpen()).toBe(true);
        expect(acceptInvite).toHaveBeenCalledTimes(2);
      },
      MOCKS,
    );
  });

  it("M7-misc-11 「登録する」で登録できたら、そのままログインして記録し、/admin へ移る。どの応答を待つ間も、画面を移る間も、押せず、もう一度は送らない（登録できているのに「すでに登録されています」を出さない）。メールアドレスを消して入れ直しても、入れておいたパスワードは残っている", async () => {
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    await withLiveComponents(
      () => import("@/components/admin/auth/SignupForm"),
      async ({ SignupForm: Form }, mount) => {
        const form = mount(Form, { inviteToken: "a".repeat(43) });
        const fields = () => propsWith(form.tree(), "values");
        const edit = (field: SignupField, value: string) =>
          (fields().onEdit as (field: SignupField, value: string) => void)(field, value);
        edit("name", "見本 太郎");
        edit("email", "hanako@example.com");
        edit("password", "sample-pass-1");
        edit("email", "");
        edit("email", "taro@example.com");
        const values = { name: "見本 太郎", email: "taro@example.com", password: "sample-pass-1" };
        expect(fields().values).toEqual(values);

        const press = async () => {
          submitForm(onlyElement(form.tree(), "form"));
          await settle();
          expect(onlyElement(form.tree(), "button").props["aria-disabled"]).toBe("true");
        };
        // 登録・ログイン・記録の応答を、この順に 1 つずつ届ける。届く前と後に、もう一度ずつ押す
        const accepting = heldRequest<object>();
        const entering = heldRequest<undefined>();
        const recording = heldRequest<undefined>();
        acceptInvite.mockReturnValueOnce(accepting.answered);
        establishSession.mockReturnValueOnce(entering.answered);
        recordLoginEvent.mockReturnValueOnce(recording.answered);
        await press();
        await press();
        await accepting.succeed({});
        await press();
        await entering.succeed(undefined);
        await press();
        expect(assign).not.toHaveBeenCalled();
        await recording.succeed(undefined);
        await press();
        expect(acceptInvite.mock.calls).toEqual([[{ inviteToken: "a".repeat(43), ...values }]]);
        expect(establishSession.mock.calls).toEqual([[values.email, values.password]]);
        expect(recordLoginEvent).toHaveBeenCalledTimes(1);
        expect(assign.mock.calls).toEqual([["/admin"]]);
      },
      MOCKS,
    );
  });
});

describe("（ID なし）3 つのページ（page.tsx。11-8 §2.11.1・§2.12.1・§2.13.3・§3.15）", () => {
  type SearchParams = Record<string, string | string[] | undefined>;
  type Page = (props: { readonly searchParams: Promise<SearchParams> }) => Promise<ReactNode>;
  class Redirected extends Error {}
  const TOKEN = "a".repeat(43);
  const cookies = vi.fn<() => Promise<{ get: (name: string) => { value: string } | undefined }>>();
  const verify = vi.fn<(cookie: string) => Promise<object | null>>();
  const redirect = vi.fn((url: string): never => {
    throw new Redirected(url);
  });
  let pages: Record<"login" | "signup" | "passwordReset", Page>;

  beforeEach(async () => {
    cookies.mockReset();
    verify.mockReset();
    redirect.mockClear();
    vi.resetModules();
    vi.doMock("next/headers", () => ({ cookies }));
    vi.doMock("next/navigation", () => ({ redirect }));
    vi.doMock("@/lib/auth/session-cookie", () => ({
      sessionCookieName: () => "admin_session",
      verifyAdminSessionCookie: verify,
    }));
    pages = {
      login: (await import("@/app/(admin)/admin/login/page")).default,
      signup: (await import("@/app/(admin)/admin/signup/page")).default,
      passwordReset: (await import("@/app/(admin)/admin/password-reset/page")).default,
    };
  });
  afterEach(() => {
    for (const name of ["next/headers", "next/navigation", "@/lib/auth/session-cookie"]) {
      vi.doUnmock(name);
    }
    vi.resetModules();
  });

  /** ブラウザの Cookie（null は無い）。検証は、値が "valid" のときだけ有効 */
  function givenCookie(value: string | null) {
    cookies.mockResolvedValue({
      get: (name) => (name === "admin_session" && value !== null ? { value } : undefined),
    });
    verify.mockImplementation(async (cookie) => (cookie === "valid" ? { uid: "u" } : null));
  }
  /** ページが返した AuthLayout の中の部品（名前と props） */
  async function open(page: Page, searchParams: SearchParams = {}) {
    const layout = await page({ searchParams: Promise.resolve(searchParams) });
    if (!isValidElement<{ children: ReactNode }>(layout)) throw new Error("要素でない");
    expect((layout.type as { name?: string }).name).toBe("AuthLayout");
    const form = layout.props.children;
    if (!isValidElement<Record<string, unknown>>(form)) throw new Error("部品が 1 つでない");
    return [(form.type as { name?: string }).name, form.props] as const;
  }

  it("ログイン: Cookie が無い・無効なら LoginForm に、確かめた行き先 next だけを渡す（無い・外のサイト・2 つ以上は /admin。reset は渡さない）", async () => {
    for (const cookie of [null, "expired"]) {
      givenCookie(cookie);
      expect(await open(pages.login)).toEqual(["LoginForm", { next: "/admin" }]);
      expect(await open(pages.login, { next: "/admin/account", reset: "1" })).toEqual([
        "LoginForm",
        { next: "/admin/account" },
      ]);
      for (const next of ["https://example.com/admin", ["/admin/account", "/admin"]]) {
        expect(await open(pages.login, { next })).toEqual(["LoginForm", { next: "/admin" }]);
      }
    }
    expect(redirect).not.toHaveBeenCalled();
  });

  it("ログイン: 有効なセッションがあれば、next（無ければ /admin）へ移す", async () => {
    givenCookie("valid");
    await expect(open(pages.login, { next: "/admin/account" })).rejects.toThrow("/admin/account");
    await expect(open(pages.login)).rejects.toThrow(/^\/admin$/);
  });

  it("登録: SignupForm に招待トークン（q）を渡す。無い・形が違う・2 つ以上は null。有効なセッションがあれば、q があっても /admin へ移す", async () => {
    givenCookie(null);
    expect(await open(pages.signup, { q: TOKEN })).toEqual(["SignupForm", { inviteToken: TOKEN }]);
    for (const q of [undefined, "", "short", `${TOKEN}a`, [TOKEN, TOKEN]]) {
      expect(await open(pages.signup, { q })).toEqual(["SignupForm", { inviteToken: null }]);
    }
    givenCookie("expired");
    expect(await open(pages.signup, { q: TOKEN })).toEqual(["SignupForm", { inviteToken: TOKEN }]);
    expect(redirect).not.toHaveBeenCalled();
    givenCookie("valid");
    await expect(open(pages.signup, { q: TOKEN })).rejects.toThrow(/^\/admin$/);
  });

  it("新しいパスワード: mode=resetPassword と oobCode がそろったときだけ、コードを NewPasswordForm に渡す（ほかは null）。ログイン済みでも移さない（Cookie を読まない）", async () => {
    givenCookie("valid");
    const mode = "resetPassword";
    expect(await open(pages.passwordReset, { mode, oobCode: "code-1" })).toEqual([
      "NewPasswordForm",
      { oobCode: "code-1" },
    ]);
    for (const params of [
      {},
      { mode },
      { mode, oobCode: "" },
      { mode, oobCode: ["code-1", "code-2"] },
      { oobCode: "code-1" },
      { mode: "verifyEmail", oobCode: "code-1" },
    ]) {
      expect(await open(pages.passwordReset, params), JSON.stringify(params)).toEqual([
        "NewPasswordForm",
        { oobCode: null },
      ]);
    }
    expect(cookies).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});
