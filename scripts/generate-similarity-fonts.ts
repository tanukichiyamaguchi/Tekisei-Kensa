// 類似分析だけが使う日本語の書体の CSS（components/admin/result/similarity-fonts.css）を、npm のパッケージ @fontsource/noto-sans-jp の
// 400・500・700・900 の CSS から作る（11-5 §2.3.5）。
//
//   pnpm fonts:generate   生成して書き込む（パッケージの版を上げたら作り直す）
//
// 変えるのは次の 2 つだけで、字の範囲（unicode-range）・太さ・font-display はパッケージの CSS のまま写す。
//   - 書体の名前を "Sim Noto Sans JP" にする。"Noto Sans JP" の名前で読み込むと、その名前を並びに持つ管理画面のほかの部分
//     （11-8 §2.2.2 の --font-jp）の日本語の字形も変わる
//   - ファイルは woff2 だけにし（管理画面のポップアップが使う dialog の showModal に対応するブラウザは、どれも woff2 を読める）、場所を、
//     生成物から見たパッケージの中の相対の道筋に直す
// パッケージの CSS に @font-face のほかの規則があるとき、太さの CSS に @font-face が無いとき、@font-face の 6 つの宣言（名前・style・太さ・
// font-display・ファイル・字の範囲）のどれかが欠けるか想定と違うときは、何も書き込まずに失敗する。生成物が、入っているパッケージから作り直した
// 結果と同じことは、単体テスト（tests/unit/presentation/similarity-fonts.test.ts）が確かめる。
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { fail, GenerationError, ROOT } from "./lib/generator";

/** 元のパッケージ（SIL Open Font License 1.1）と、その CSS が付けている書体の名前 */
const PACKAGE = "@fontsource/noto-sans-jp";
const PACKAGE_FAMILY = "Noto Sans JP";

/** 類似分析の文字の太さ（11-5 §2.3.5）。生成物もこの順に並べる */
const WEIGHTS = [400, 500, 700, 900] as const;
type Weight = (typeof WEIGHTS)[number];

/** 類似分析だけが使う書体の名前（similarity.css の --font・--num の並びにある名前） */
const FAMILY = "Sim Noto Sans JP";

const OUT_FILE = "components/admin/result/similarity-fonts.css";
/** 生成物から見た、パッケージの書体のファイルの場所 */
const FILES_FROM_OUT = path.posix.relative(
  path.posix.dirname(OUT_FILE),
  `node_modules/${PACKAGE}/files`,
);

/** パッケージから読むもの */
export interface FontPackage {
  readonly version: string;
  /** 太さごとの CSS（{太さ}.css）の中身 */
  readonly css: Readonly<Record<Weight, string>>;
}

export function readFontPackage(): FontPackage {
  const read = (name: string) =>
    readFileSync(path.join(ROOT, "node_modules", PACKAGE, name), "utf8");
  return {
    version: (JSON.parse(read("package.json")) as { version: string }).version,
    css: { 400: read("400.css"), 500: read("500.css"), 700: read("700.css"), 900: read("900.css") },
  };
}

/** @font-face 1 つの、名前とファイルの宣言だけを書き換える。ほかの宣言は、想定の値であることを確かめてそのまま残す */
function rewriteFace(face: string, weight: Weight, where: string): string {
  const declaration = (name: string): string => {
    const hits = [...face.matchAll(new RegExp(`^  ${name}: (.+);$`, "gm"))];
    if (hits.length !== 1)
      fail(`${where}: @font-face の ${name} が 1 つではありません（${hits.length} 件）`);
    return hits[0]![1]!;
  };
  const family = declaration("font-family");
  if (family !== `'${PACKAGE_FAMILY}'`) fail(`${where}: 書体の名前が違います: ${family}`);
  const fontWeight = declaration("font-weight");
  if (fontWeight !== String(weight)) fail(`${where}: 太さが違います: ${fontWeight}`);
  const style = declaration("font-style");
  if (style !== "normal") fail(`${where}: font-style が違います: ${style}`);
  const display = declaration("font-display");
  if (display !== "swap") fail(`${where}: font-display が違います: ${display}`);
  // 字の範囲が無い @font-face は、どの字にも使われる（使わない字の範囲のファイルまで読まれる）
  const range = declaration("unicode-range");
  if (!/^U\+[\dA-F?-]+(?:,U\+[\dA-F?-]+)*$/i.test(range))
    fail(`${where}: unicode-range が想定の形ではありません: ${range.slice(0, 80)}`);
  const src = declaration("src");
  const file =
    /^url\(\.\/files\/([\w-]+)\.woff2\) format\('woff2'\), url\(\.\/files\/\1\.woff\) format\('woff'\)$/.exec(
      src,
    )?.[1] ?? fail(`${where}: src が想定の形ではありません: ${src}`);
  return face
    .replace(`font-family: ${family};`, `font-family: "${FAMILY}";`)
    .replace(`src: ${src};`, `src: url("${FILES_FROM_OUT}/${file}.woff2") format("woff2");`);
}

/** 太さ 1 つの CSS を書き換える。@font-face が無いとき・@font-face と注記のほかのものがあるときは失敗する */
function rewriteCss(css: string, weight: Weight): string {
  const where = `${PACKAGE}/${weight}.css`;
  const faces = /@font-face \{[^{}]*\}/g;
  if (css.match(faces) === null) fail(`${where}: @font-face がありません`);
  const rest = css
    .replace(faces, "")
    .replace(/\/\*[^*]*\*\//g, "")
    .trim();
  if (rest !== "") fail(`${where}: @font-face のほかのものがあります: ${rest.slice(0, 80)}`);
  return css.replace(faces, (face) => rewriteFace(face, weight, where)).trim();
}

/** パッケージの 4 つの太さの CSS から、生成物の中身を作る（ファイルは書かない） */
export function buildSimilarityFontsCss({ version, css }: FontPackage): string {
  const header = `/* 類似分析だけが使う日本語の書体 "${FAMILY}"（11-5 §2.3.5）。pnpm fonts:generate で作る。手で直さない。パッケージの版を上げたら作り直す。
   元: ${PACKAGE} ${version} の ${WEIGHTS.join("・")} の CSS（書体は SIL Open Font License 1.1） */`;
  return `${[header, ...WEIGHTS.map((weight) => rewriteCss(css[weight], weight))].join("\n\n")}\n`;
}

function main(): void {
  const source = readFontPackage();
  const css = buildSimilarityFontsCss(source);
  writeFileSync(path.join(ROOT, OUT_FILE), css);
  console.log(
    `${OUT_FILE} を生成しました（${PACKAGE} ${source.version}、@font-face ${css.split("@font-face").length - 1} 個）。`,
  );
}

/** テストが、失敗の種類を見分けるために使う */
export { GenerationError };

const isEntryPoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntryPoint) {
  try {
    main();
  } catch (error) {
    if (error instanceof GenerationError) {
      console.error(`類似分析の書体の CSS の生成に失敗しました: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
}
