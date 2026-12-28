// （ID なし）失敗の画面を renderToStaticMarkup で静的な HTML に描いて確かめる: 管理画面の失敗の画面（app/(admin)/admin/error.tsx と
// components/admin/AdminErrorScreen.tsx）と、いちばん外の失敗の画面（app/global-error.tsx）、無いアドレスの画面（app/not-found.tsx）。どの画面に
// どの枠で出すか、出す文が見出しと 1 文だけで、例外の中身が出ないこと、外の 2 つの画面が CSS のファイルを読み込まず、管理画面の失敗の画面と
// 同じ値で描くこと（components/ui/PlainScreen.tsx）を見る。
// 前に出した例外がもう一度来たときにだけページを読み込み直すこと（useReloadIfReused）は、部品を描き直す補助（live-component.ts）で見る。
// 本物の失敗と無いアドレスで出ること、直ったあとに開き直せること（項目・「戻る」）、HTTP の状態は E2E（admin-frame.spec.ts と
// ai-and-pdf.spec.ts）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type * as NextNavigationModule from "next/navigation";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/** usePathname が返すパス */
let pathname = "/admin";
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof NextNavigationModule>()),
  usePathname: () => pathname,
  useRouter: () => ({}),
}));

import AdminError from "@/app/(admin)/admin/error";
import ResultNotFound from "@/app/(admin)/admin/results/[resultId]/not-found";
import GlobalError from "@/app/global-error";
import NotFound from "@/app/not-found";
import { navKeyOfPath } from "@/components/admin/AdminErrorScreen";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { EXAM_TEXTS } from "@/lib/presentation/exam-texts";

import {
  decl,
  normalizeCss,
  parseCssRules,
  readCss,
  resolveVars,
  sameValue,
  variablesOf,
} from "./css-rules";
import { withLiveComponents } from "./live-component";

const render = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(component, props));

/** サーバの例外（Next.js がブラウザに渡す形。message は決まった文、digest はログとの突き合わせの番号）と、ブラウザで出た例外 */
const ERRORS = [
  Object.assign(new Error("An error occurred in the Server Components render."), {
    digest: "3517034569",
  }),
  new TypeError("Cannot read properties of undefined (reading 'secret')"),
];
const noop = () => undefined;
const adminError = (path: string, error: unknown = ERRORS[0]): string => {
  pathname = path;
  return render(AdminError, { error, reset: noop });
};

const MESSAGE =
  '<div class="admin-unavailable" role="alert"><h1>エラーが発生しました</h1>' +
  "<p>時間をおいて、もう一度お試しください。</p></div>";

describe("（ID なし）管理画面の失敗の画面（error.tsx・AdminErrorScreen）", () => {
  it.each([
    ["/admin", "results", "回答一覧"],
    ["/admin/classification", "classification", "組織内分類"],
    ["/admin/employment", "employment", "在籍・退職"],
    ["/admin/account", "account", "アカウント"],
    ["/admin/results/abc123", "results", "回答一覧"],
  ])(
    "%s: 標準の枠（サイドメニューと狭い表示の上の帯。%s の項目「%s」が選ばれている）の本文に、見出し 1 と 1 文だけ",
    (path, key, label) => {
      expect(navKeyOfPath(path)).toBe(key);
      const html = adminError(path);
      expect(html).toContain('<div class="adm-shell" data-frame="default" data-menu="auto">');
      expect(html).toContain('<div class="adm-mobile-bar">');
      const current = html.match(/<a [^>]*aria-current="page"[^>]*>.*?<\/a>/g) ?? [];
      expect(current).toHaveLength(1);
      expect(current[0]).toContain(`<span class="adm-nav__label">${label}</span>`);
      expect(/<main.*<\/main>/.exec(html)?.[0]).toBe(
        `<main class="adm-content" data-padding="default">${MESSAGE}</main>`,
      );
    },
  );

  it.each(["/admin/login", "/admin/signup", "/admin/password-reset"])(
    "%s: 枠を描かず、main の中に同じ見出しと文だけ",
    (path) => {
      expect(navKeyOfPath(path)).toBeNull();
      expect(adminError(path)).toBe(`<main>${MESSAGE}</main>`);
    },
  );

  it("印刷用ページ: 枠を描かず、同じ見出しと文を、書体を読み込まない字（sans-serif）で描く（PDF の作成が失敗と見分けるのを遅らせない）", () => {
    const path = "/admin/results/abc123/print";
    expect(navKeyOfPath(path)).toBeNull();
    expect(adminError(path)).toBe(`<main style="font-family:sans-serif">${MESSAGE}</main>`);
  });

  it("例外の中身（message・digest・種類の名前）を出さない", () => {
    for (const path of ["/admin", "/admin/login"]) {
      for (const error of ERRORS) {
        const html = adminError(path, error);
        for (const secret of [error.message, "3517034569", "secret", "TypeError", "digest"]) {
          expect(html, `${path} ${secret}`).not.toContain(secret);
        }
      }
    }
  });

  it("文は、受験者の画面の予期しない失敗（X-08・X-09）と同じ", () => {
    expect([ADMIN_TEXTS.unexpectedErrorTitle, ADMIN_TEXTS.unexpectedErrorBody]).toEqual([
      EXAM_TEXTS["X-08"],
      EXAM_TEXTS["X-09"],
    ]);
  });
});

describe("（ID なし）前の失敗の使い回し（AdminErrorScreen の useReloadIfReused）", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("前に出した例外がもう一度来たとき（「戻る」・読めなかった JS）だけ、ページを読み込み直す。初めての例外と、出している間の描き直しでは読み込み直さない（効果が 2 回動く開発の StrictMode でも。読み込み直しが止まらなくなるため）", async () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    await withLiveComponents(
      () => import("@/components/admin/AdminErrorScreen"),
      ({ useReloadIfReused }, mount) => {
        const Probe = ({ error }: { readonly error: unknown }) => String(useReloadIfReused(error));
        /** 例外が出て、画面の部品が作られた（もう 1 度描き直してから外す）。返るのは「読み込み直すか」 */
        const show = (error: unknown) => {
          const screen = mount(Probe, { error }, { strict: true });
          screen.update({ error });
          const reused = screen.tree();
          screen.unmount();
          return reused;
        };
        const first = new Error("同じ文");
        expect(show(first)).toBe("false");
        expect(show(new Error("同じ文"))).toBe("false");
        // Error でない値は見分けられないので、いつも失敗の画面を出す
        for (const value of ["文字", undefined, "文字", undefined]) {
          expect(show(value)).toBe("false");
        }
        expect(reload).not.toHaveBeenCalled();

        expect(show(first)).toBe("true");
        expect(reload).toHaveBeenCalled();
      },
    );
  });
});

const sourceOf = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), "utf8");
/** ソースの import の行（書いた順） */
const importsOf = (path: string): string[] => sourceOf(path).match(/^import .*$/gm) ?? [];

describe("（ID なし）いちばん外の失敗の画面（global-error.tsx）", () => {
  const html = render(GlobalError, {});
  /** 要素の style（性質 → 値） */
  const styleOf = (tag: RegExp): Record<string, string> => {
    const style = tag.exec(html)?.[1];
    if (style === undefined) throw new Error(`見つからない: ${tag.source}`);
    return Object.fromEntries(
      style
        .replaceAll("&quot;", '"')
        .split(";")
        .map((part) => [part.slice(0, part.indexOf(":")), part.slice(part.indexOf(":") + 1)]),
    );
  };

  it("html（日本語）から描き、画面の幅の指定・題・見出し 1 と 1 文だけを出す", () => {
    expect(html.replace(/ style="[^"]*"/g, "")).toBe(
      '<html lang="ja"><head><meta name="viewport" content="width=device-width, initial-scale=1"/>' +
        `<title>適性検査</title></head><body><main>${MESSAGE.replace(' class="admin-unavailable"', "")}</main></body></html>`,
    );
  });

  it("CSS のファイルを読み込まない（読み込むと、その CSS の preload が、失敗していないページにも入る）", () => {
    expect(importsOf("app/global-error.tsx")).toEqual([
      'import { PLAIN_SCREEN_STYLE, PlainScreen } from "@/components/ui/PlainScreen";',
      'import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";',
      'import { BRAND } from "@/lib/presentation/brand";',
    ]);
    expect(importsOf("components/ui/PlainScreen.tsx")).toEqual([
      'import type { CSSProperties } from "react";',
    ]);
  });

  it("見た目は、管理画面の失敗の画面と同じ値（admin.css の .admin-root・.admin-unavailable と見出し）。文には、行の長さをそろえて折り返す指定を足す（携帯の幅で、終わりの 1〜3 字だけが次の行に落ちないように）", () => {
    const rules = parseCssRules(readCss("app/(admin)/admin.css"));
    const variables = variablesOf(rules, ".admin-root");
    /** セレクタの宣言の値（変数は、中の変数まで解く） */
    const valueOf = (selector: string, property: string): string => {
      let value = decl(rules, selector, property);
      while (value.includes("var(")) value = resolveVars(value, variables);
      return normalizeCss(value);
    };
    const expectSame = (
      style: Record<string, string>,
      selector: string,
      properties: readonly string[],
    ) => {
      for (const property of properties) {
        expect(sameValue(style[property] ?? ""), `${selector} { ${property} }`).toBe(
          sameValue(valueOf(selector, property)),
        );
      }
    };

    const body = styleOf(/<body style="([^"]*)"/);
    const root = [
      "min-height",
      "background",
      "color",
      "font-family",
      "font-size",
      "line-height",
      "color-scheme",
    ];
    expect(Object.keys(body).sort()).toEqual(["margin", ...root].sort());
    expect(body.margin).toBe(valueOf("body", "margin"));
    expectSame(body, ".admin-root", root);

    const message = styleOf(/<div style="([^"]*)"/);
    const box = rules.find((rule) => rule.selectors.join() === ".admin-unavailable");
    expect(Object.keys(message).sort()).toEqual([...(box?.declarations.keys() ?? [])].sort());
    expectSame(message, ".admin-unavailable", Object.keys(message));

    const title = styleOf(/<h1 style="([^"]*)"/);
    expect(Object.keys(title).sort()).toEqual(["font-size", "margin"]);
    expectSame(title, ".admin-root h1", ["font-size"]);
    expectSame(title, ".admin-unavailable h1", ["margin"]);
    const text = styleOf(/<p style="([^"]*)"/);
    expect(Object.keys(text)).toEqual(["margin", "text-wrap"]);
    expectSame(text, ".admin-unavailable h1 + p", ["margin"]);
    expect(text["text-wrap"]).toBe("balance");
  });

  it("失敗の画面のために足した見出しと文の余白の規則は、見出しの無い見つからない画面（結果詳細の not-found.tsx）には当たらない", () => {
    const notFound = render(ResultNotFound, {});
    expect(notFound).toContain('<main class="admin-unavailable"><p role="alert">');
    expect(notFound).not.toContain("<h1");
  });
});

describe("（ID なし）無いアドレスの画面（not-found.tsx）", () => {
  const html = render(NotFound, {});

  it("見出し 1「ページが見つかりません」と 1 文だけを出す（ボタンもリンクも無い）", () => {
    expect(html.replace(/ style="[^"]*"/g, "")).toBe(
      '<div><style>body{margin:0}</style><main><div role="alert"><h1>ページが見つかりません</h1>' +
        "<p>アドレス（URL）が正しいか、もう一度ご確認ください。</p></div></main></div>",
    );
  });

  it("形と値は、文のほかは、いちばん外の失敗の画面と同じ（html と body はレイアウトのものなので、body の style は、画面の全体を占める div に付ける）", () => {
    const failure = render(GlobalError, {});
    /** body の中身を、文だけ取り替えて、div の中に置いた形 */
    const expected = failure
      .slice(failure.indexOf("<body"), failure.indexOf("</html>"))
      .replace("<body", "<div")
      .replace("</body>", "</div>")
      .replace(ADMIN_TEXTS.unexpectedErrorTitle, ADMIN_TEXTS.pageNotFoundTitle)
      .replace(ADMIN_TEXTS.unexpectedErrorBody, ADMIN_TEXTS.pageNotFoundBody);
    expect(html.replace("<style>body{margin:0}</style>", "")).toBe(expected);
  });

  it("CSS のファイルも画面の部品（JS）も読み込まない（この画面は、ほかの全部のページの応答に入るので、読み込むと、どのページにも足される）", () => {
    expect(importsOf("app/not-found.tsx")).toEqual([
      'import { PLAIN_SCREEN_STYLE, PlainScreen } from "@/components/ui/PlainScreen";',
      'import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";',
    ]);
    for (const path of ["app/not-found.tsx", "components/ui/PlainScreen.tsx"]) {
      expect(sourceOf(path), path).not.toMatch(/^"use client"/m);
    }
  });
});
