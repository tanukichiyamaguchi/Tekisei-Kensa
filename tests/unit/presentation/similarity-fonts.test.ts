// 類似分析の書体（ID なし。11-5 §2.3.5・§3.10、08 §1.2 の「生成物は再生成しても差分がない」）。数字の Outfit と、類似分析だけが使う名前
// "Sim Noto Sans JP" で読み込む Noto Sans JP について、次を確かめる。
// - 生成物 components/admin/result/similarity-fonts.css が、入っているパッケージ（@fontsource/noto-sans-jp）の CSS から作り直した結果
//   （pnpm fonts:generate）と同じ。作り直しのスクリプトを通さずに読んだパッケージの CSS と比べても、違うのは書体の名前とファイルの
//   指定（woff2 だけ・場所）だけで、字の範囲・太さ・font-display が同じ。指しているファイルがどれもある
// - パッケージの CSS が想定と違うとき（太さの欠け、@font-face の宣言の欠けや違いなど）は、スクリプトが書かずに失敗する
// - similarity-fonts.ts が読み込むのは 5 つの CSS だけ。app・components・lib で similarity-fonts を読み込む所は、ブラウザの部品の import()
//   だけ（ほかの読み方では、重い CSS が、読み込んだページの CSS に入る）。2 つのパッケージの CSS を、ほかから読み込む所も無い
// - 2 つのパッケージの版を固定している
// ポップアップを開いたときに読むことは、読む側（SimilarityDialog）のテストで見る
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  buildSimilarityFontsCss,
  GenerationError,
  readFontPackage,
} from "../../../scripts/generate-similarity-fonts";
import { parseCssRules, withoutComments, type CssRule } from "./css-rules";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const readText = (pathFromRoot: string) => readFileSync(path.join(ROOT, pathFromRoot), "utf8");

const CSS_PATH = "components/admin/result/similarity-fonts.css";
const MODULE_PATH = "components/admin/result/similarity-fonts.ts";
const NOTO = "@fontsource/noto-sans-jp";
const OUTFIT = "@fontsource/outfit";
const WEIGHTS = ["400", "500", "700", "900"];

const CSS = readText(CSS_PATH);
/** 生成物の @font-face（書かれた順） */
const FACES: readonly CssRule[] = parseCssRules(withoutComments(CSS));
/** パッケージの @font-face（スクリプトを通さずに読む。400・500・700・900 の順） */
const PACKAGE_FACES: readonly CssRule[] = WEIGHTS.flatMap((weight) =>
  parseCssRules(withoutComments(readText(`node_modules/${NOTO}/${weight}.css`))),
);
const valuesOf = (rules: readonly CssRule[], property: string) =>
  rules.map((rule) => rule.declarations.get(property));

describe("（ID なし）生成物 similarity-fonts.css（11-5 §2.3.5、08 §1.2）", () => {
  it("入っているパッケージの CSS から作り直した結果と同じ", () => {
    // 大きいので、違うときに差分を全部は出さない
    expect(
      CSS === buildSimilarityFontsCss(readFontPackage()),
      "pnpm fonts:generate を実行して、生成物をコミットする",
    ).toBe(true);
  });

  it('@font-face だけで、名前はどれも "Sim Noto Sans JP"、太さは 400・500・700・900 の 4 つ、font-display は swap。数・並び・太さ・style・font-display・字の範囲（unicode-range）は、パッケージの CSS と同じ', () => {
    expect(new Set(FACES.map((rule) => rule.selectors.join(", ")))).toEqual(
      new Set(["@font-face"]),
    );
    expect(new Set(valuesOf(FACES, "font-family"))).toEqual(new Set(['"Sim Noto Sans JP"']));
    expect([...new Set(valuesOf(FACES, "font-weight"))]).toEqual(WEIGHTS);
    expect(new Set(valuesOf(FACES, "font-display"))).toEqual(new Set(["swap"]));
    expect(FACES).toHaveLength(PACKAGE_FACES.length);
    // 字の範囲ごとにファイルが分かれている（使う字の範囲のファイルだけが読まれる。§2.3.5）
    for (const weight of WEIGHTS) {
      const ranges = FACES.filter((rule) => rule.declarations.get("font-weight") === weight).map(
        (rule) => rule.declarations.get("unicode-range"),
      );
      expect(new Set(ranges).size, weight).toBe(ranges.length);
      expect(ranges.length, weight).toBeGreaterThan(100);
    }
    for (const property of ["font-weight", "font-style", "font-display", "unicode-range"]) {
      const before = valuesOf(PACKAGE_FACES, property);
      expect(before).not.toContain(undefined);
      expect(
        valuesOf(FACES, property).findIndex((value, i) => value !== before[i]),
        `${property} がパッケージと違う最初の @font-face`,
      ).toBe(-1);
    }
  });

  it("どの @font-face も、ファイルは woff2 の 1 つだけで、パッケージの同じ @font-face が指す woff2 のファイルを、生成物から見た相対の道筋で指す。そのファイルがある", () => {
    const files = FACES.map((rule, i) => {
      const src = rule.declarations.get("src") ?? "";
      const url = /^url\("([^"]+)"\) format\("woff2"\)$/.exec(src)?.[1];
      if (url === undefined) throw new Error(`src の形が違う: ${src}`);
      const original = /url\(\.\/files\/([\w-]+\.woff2)\)/.exec(
        PACKAGE_FACES[i]?.declarations.get("src") ?? "",
      )?.[1];
      const file = path.join(ROOT, path.dirname(CSS_PATH), url);
      expect(file).toBe(path.join(ROOT, "node_modules", NOTO, "files", original ?? ""));
      return file;
    });
    expect(new Set(files).size).toBe(FACES.length);
    expect(files.filter((file) => !existsSync(file))).toEqual([]);
  });
});

describe("（ID なし）パッケージの CSS が想定と違うとき（scripts/generate-similarity-fonts.ts）", () => {
  const source = readFontPackage();
  const replaceFirst = (text: string, from: string, to: string): string => {
    if (!text.includes(from)) throw new Error(`見つからない: ${from}`);
    return text.replace(from, to);
  };
  const broken: ReadonlyArray<readonly [string, (css: string) => string, RegExp]> = [
    ["@font-face が無い（太さが 1 つ欠ける）", () => "", /@font-face がありません/],
    ["別の太さの CSS", () => source.css[400], /太さが違います: 400/],
    [
      "書体の名前が違う",
      (css) => replaceFirst(css, "'Noto Sans JP'", "'Noto Sans KR'"),
      /書体の名前が違います/,
    ],
    [
      "斜体の書体",
      (css) => replaceFirst(css, "font-style: normal;", "font-style: italic;"),
      /font-style が違います: italic/,
    ],
    [
      "font-display が swap でない",
      (css) => replaceFirst(css, "font-display: swap;", "font-display: block;"),
      /font-display が違います: block/,
    ],
    [
      "字の範囲（unicode-range）が無い",
      (css) => css.replace(/ {2}unicode-range: [^;]+;\n/, ""),
      /unicode-range が 1 つではありません（0 件）/,
    ],
    [
      "字の範囲の書き方が違う",
      (css) => replaceFirst(css, "unicode-range: U+", "unicode-range: latin, U+"),
      /unicode-range が想定の形ではありません/,
    ],
    [
      "woff2 が無い",
      (css) => css.replace(/url\(\.\/files\/[\w-]+\.woff2\) format\('woff2'\), /, ""),
      /src が想定の形ではありません/,
    ],
    [
      "ファイルの指定が 1 つ多い",
      (css) => replaceFirst(css, " format('woff');", " format('woff'), local('Noto Sans JP');"),
      /src が想定の形ではありません/,
    ],
    [
      "@font-face のほかの規則がある",
      (css) => `${css}\nbody { font-family: 'Noto Sans JP'; }\n`,
      /@font-face のほかのものがあります/,
    ],
  ];

  it.each(broken)("%s: 失敗する", (_, breakCss, message) => {
    const css = { ...source.css, 700: breakCss(source.css[700]) };
    const build = () => buildSimilarityFontsCss({ ...source, css });
    expect(build).toThrow(GenerationError);
    expect(build).toThrow(message);
  });
});

describe("（ID なし）書体の CSS の読み込み（11-5 §2.3.5・§3.10）", () => {
  /** app・components・lib のコードと CSS（根からの道筋。今は .ts・.tsx・.css だけだが、.js・.jsx・.mjs なども見る） */
  const SOURCES = ["app", "components", "lib"].flatMap((dir) =>
    readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
      .filter((name) => /\.(?:[cm]?[jt]sx?|css)$/.test(name))
      .map((name) => `${dir}/${name}`),
  );
  /** コメントを除いた中身 */
  const codeOf = (file: string) => withoutComments(readText(file)).replace(/(^|\s)\/\/.*$/gm, "$1");
  /** 中身（コメントを除く）に text がある所 */
  const filesWith = (text: string, code = codeOf) =>
    SOURCES.filter((file) => readText(file).includes(text) && code(file).includes(text));

  it("similarity-fonts.ts は、Outfit の 500・600・700・800 の CSS と similarity-fonts.css をこの順で読み込むだけ", () => {
    expect(
      codeOf(MODULE_PATH)
        .split("\n")
        .filter((line) => line.trim() !== ""),
    ).toEqual([
      'import "@fontsource/outfit/500.css";',
      'import "@fontsource/outfit/600.css";',
      'import "@fontsource/outfit/700.css";',
      'import "@fontsource/outfit/800.css";',
      'import "./similarity-fonts.css";',
    ]);
  });

  it('similarity-fonts を読み込む所は、ブラウザの部品（"use client" で始まるファイル）の import() だけ（similarity-fonts.ts が similarity-fonts.css を読み込む 1 行を除く）。ふつうの import・export … from・CSS の @import と、Server Component の import() では、書体の CSS が、読み込んだページの CSS に入る', () => {
    const withoutBrowserImports = (file: string) => {
      const code = codeOf(file);
      return /^\s*"use client";/.test(code) ? code.replace(/\bimport\(\s*"[^"]*"\s*\)/g, "") : code;
    };
    expect(SOURCES).toContain("app/(admin)/admin/layout.tsx");
    expect(filesWith("similarity-fonts", withoutBrowserImports)).toEqual([MODULE_PATH]);
  });

  it('2 つのパッケージの CSS を、ほかから読み込む所が無い（パッケージの Noto Sans JP の CSS をそのまま読み込むと、"Noto Sans JP" の名前を使うほかの画面の字形が変わる）', () => {
    expect(filesWith(NOTO)).toEqual([CSS_PATH]);
    expect(filesWith(OUTFIT)).toEqual([MODULE_PATH]);
  });

  it("2 つのパッケージの版を固定している（^・~ が無い）", () => {
    const { dependencies } = JSON.parse(readText("package.json")) as {
      dependencies: Record<string, string>;
    };
    expect(dependencies[OUTFIT]).toMatch(/^\d+\.\d+\.\d+$/);
    expect(dependencies[NOTO]).toMatch(/^\d+\.\d+\.\d+$/);
    expect(readFontPackage().version).toBe(dependencies[NOTO]);
  });
});
