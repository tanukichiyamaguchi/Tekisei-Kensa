// 配色の単体テストが CSS を読む補助（exam-css.test.ts と同じ書き方。11 総論 8.3 の配色の取り決め）。
// コメントを除いて規則を書かれた順に取り出し（@media・@container の中は 1 段まで。@keyframes は飛ばす。読めない形は例外にする）、宣言を読む。
// 色は #hex（6 けたと 3 けた）・rgb()・rgba() を読み、var() は指定したセレクタの規則の変数で解く。WCAG 2 の相対輝度とコントラスト比を求め、
// 半透明の色・不透明度は下の地に重ねて、各成分を四捨五入（0.5 は切り上げ）して 8 ビットにする。
// 11-8 の別表の css の塊を admin.css と照らすテスト（admin-frame-layout-css.test.ts・account-auth-css.test.ts・announcement-css.test.ts）が
// 使う、文書の節と css の塊の取り出し・規則の見分け・値と @media の書き方のそろえ方・@keyframes の取り出しと、グラデーションの色（両端と途中）も、
// ここに置く
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface CssRule {
  readonly selectors: readonly string[];
  /** 宣言の表（同じ性質を 2 回書いたときは後の値だけ） */
  readonly declarations: ReadonlyMap<string, string>;
  /** 宣言の並び（書かれた順。同じ性質を 2 回書いたとき（min-height の 100vh と 100dvh など）も両方） */
  readonly entries: ReadonlyArray<readonly [string, string]>;
  /** @media・@container の条件（無ければ null） */
  readonly at: string | null;
}

export const normalizeCss = (s: string) => s.trim().replace(/\s+/g, " ");

/** CSS のコメントを除く */
export const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** リポジトリの根からの道筋のファイルを読み、コメントを除く */
export function readCss(pathFromRoot: string): string {
  return withoutComments(
    readFileSync(fileURLToPath(new URL(`../../../${pathFromRoot}`, import.meta.url)), "utf8"),
  );
}

/** 文書の、start の位置から end の手前まで */
export function sectionBetween(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`見つからない: ${start}`);
  return text.slice(from, to);
}

/** 文書（Markdown）の中の css のコードの塊の中身（書かれた順。コメントを含む） */
export const cssBlocksIn = (text: string): string[] =>
  [...text.matchAll(/```css\n([\s\S]*?)```/g)].map((m) => m[1] ?? "");

/** かっこの外の区切り文字で分ける（:where(a, b) の中の , で分けない） */
export function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "(") depth += 1;
    else if (c === ")") depth -= 1;
    else if (c === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

function parseDeclarations(body: string): ReadonlyArray<readonly [string, string]> {
  const entries: Array<readonly [string, string]> = [];
  for (const part of splitTopLevel(body, ";")) {
    const colon = part.indexOf(":");
    if (colon < 0) continue;
    entries.push([normalizeCss(part.slice(0, colon)), normalizeCss(part.slice(colon + 1))]);
  }
  return entries;
}

/**
 * 規則を書かれた順に取り出す（@media・@container の中は 1 段まで。@keyframes は飛ばす）。読めない形（@media・@container の入れ子、
 * @supports・@layer など、規則の中の規則）は、中の規則を黙って見落とさないように例外にする
 */
export function parseCssRules(text: string, at: string | null = null): CssRule[] {
  const out: CssRule[] = [];
  let pos = 0;
  while (pos < text.length) {
    const open = text.indexOf("{", pos);
    if (open < 0) break;
    const prelude = normalizeCss(text.slice(pos, open));
    let depth = 1;
    let end = open + 1;
    while (end < text.length && depth > 0) {
      if (text[end] === "{") depth += 1;
      else if (text[end] === "}") depth -= 1;
      end += 1;
    }
    const inner = text.slice(open + 1, end - 1);
    if (prelude.startsWith("@media") || prelude.startsWith("@container")) {
      if (at !== null) throw new Error(`入れ子は読めない: ${at} { ${prelude} }`);
      out.push(...parseCssRules(inner, prelude));
    } else if (!prelude.startsWith("@keyframes")) {
      if (/^@(?!font-face$|page$)/.test(prelude) || inner.includes("{")) {
        throw new Error(`読めない規則: ${prelude}`);
      }
      const entries = parseDeclarations(inner);
      out.push({
        selectors: splitTopLevel(prelude, ",").map(normalizeCss),
        declarations: new Map(entries),
        entries,
        at,
      });
    }
    pos = end;
  }
  return out;
}

/** 規則の見分け（@media・@container とセレクタ） */
export const keyOf = (rule: CssRule) => `${rule.at ?? ""} ${rule.selectors.join(", ")}`.trim();

/**
 * 宣言の値の書き方をそろえる（16 進の色の大文字小文字と、空白の数・区切りの記号のまわりの空白）。開きかっこの前の空白は残す
 * （min (…) のように関数の名前と離れていると、ブラウザは宣言を捨てる）
 */
export const sameValue = (value: string) =>
  normalizeCss(value)
    .replace(/#[0-9a-f]{3,8}\b/gi, (hex) => hex.toLowerCase())
    .replace(/\s*([,/){}:;])\s*/g, "$1")
    .replace(/\(\s+/g, "(");

/**
 * 宣言の値の書き方を、prettier が書き換える所までそろえる（sameValue に、小数の先頭の 0 と末尾の 0 を足す。prettier は .14em を 0.14em に、
 * .10 を 0.1 に書く）。設計書の、prettier にかけていない css の塊と比べるときに使う
 */
export const normalizeValue = (value: string) =>
  sameValue(value)
    .replace(
      /(^|[^\w.])(-?)\.(\d)/g,
      (_, before: string, sign: string, digit: string) => `${before}${sign}0.${digit}`,
    )
    .replace(/(\.\d*[1-9])0+(?!\d)/g, "$1")
    .replace(/(\d)\.0+(?!\d)/g, "$1");

/** @media・@container の条件の書き方をそろえる（空白を除く。prettier は @media(max-width:520px) を @media (max-width: 520px) に書く） */
export const normalizeAt = (at: string | null) =>
  at === null ? null : at.replace(/\s+/g, "").toLowerCase();

/** 規則の中の、ある性質の宣言の値（書かれた順。同じ性質を 2 回書いたときも両方） */
export const valuesOf = (rule: CssRule, property: string): string[] =>
  rule.entries.filter(([name]) => name === property).map(([, value]) => value);

/** @keyframes の文字（名前から閉じかっこまで） */
export function keyframesText(text: string, name: string): string {
  const from = text.search(new RegExp(`@keyframes ${name}(?![\\w-])`));
  if (from < 0) throw new Error(`@keyframes ${name} が無い`);
  let depth = 0;
  for (let i = text.indexOf("{", from); i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(from, i + 1);
    }
  }
  throw new Error(`@keyframes ${name} が閉じていない`);
}

/** セレクタの宣言（後に書いたものが勝つ）。at を指定しなければ @media・@container の外だけ。無ければ undefined */
export function findDecl(
  rules: readonly CssRule[],
  selector: string,
  property: string,
  at: string | null = null,
): string | undefined {
  const hits = rules.filter((r) => r.at === at && r.selectors.includes(selector));
  for (const rule of [...hits].reverse()) {
    const value = rule.declarations.get(property);
    if (value !== undefined) return value;
  }
  return undefined;
}

/** findDecl の、無ければ例外を投げる形 */
export function decl(
  rules: readonly CssRule[],
  selector: string,
  property: string,
  at: string | null = null,
): string {
  const value = findDecl(rules, selector, property, at);
  if (value === undefined) throw new Error(`${at ?? ""} ${selector} { ${property} } がありません`);
  return value;
}

/** セレクタの規則（@media・@container の外）の CSS 変数 */
export function variablesOf(
  rules: readonly CssRule[],
  selector: string,
): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const rule of rules) {
    if (rule.at !== null || !rule.selectors.includes(selector)) continue;
    for (const [name, value] of rule.declarations) if (name.startsWith("--")) map.set(name, value);
  }
  return map;
}

/** var(--x) を変数の値に置き換える */
export function resolveVars(value: string, variables: ReadonlyMap<string, string>): string {
  return value.replace(/var\((--[a-z0-9-]+)\)/g, (_, name: string) => {
    const token = variables.get(name);
    if (token === undefined) throw new Error(`変数 ${name} がありません`);
    return token;
  });
}

export type Rgb = readonly [number, number, number];
export interface Rgba {
  readonly rgb: Rgb;
  readonly alpha: number;
}

/** #hex（6 けたと 3 けた）・rgb()・rgba() を読む（var() は先に解いておく） */
export function parseColor(value: string): Rgba {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{6})$/.exec(v);
  if (hex?.[1]) {
    const n = hex[1];
    return {
      rgb: [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)],
      alpha: 1,
    };
  }
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (short) {
    const digit = (c: string | undefined) => parseInt(`${c ?? ""}${c ?? ""}`, 16);
    return { rgb: [digit(short[1]), digit(short[2]), digit(short[3])], alpha: 1 };
  }
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(v);
  if (rgba) {
    return {
      rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])],
      alpha: rgba[4] === undefined ? 1 : Number(rgba[4]),
    };
  }
  throw new Error(`色として読めません: ${value}`);
}

/** 不透明度を整数にするときの 1（小数第 4 位まで） */
const OPACITY_ONE = 10_000;

/**
 * 色を下の地に重ねた色（各成分を四捨五入して 8 ビットに。0.5 は切り上げ）。浮動小数の誤差でちょうど 0.5 の成分が切り下がらないように、
 * 不透明度を整数にして計算する（11-8 §5.1 の M7-misc-45）
 */
export function over(color: Rgba, background: Rgb, opacity = 1): Rgb {
  const one = OPACITY_ONE ** 2;
  const a = Math.round(color.alpha * OPACITY_ONE) * Math.round(opacity * OPACITY_ONE);
  return [0, 1, 2].map((i) =>
    Math.floor((2 * (a * color.rgb[i]! + (one - a) * background[i]!) + one) / (2 * one)),
  ) as unknown as Rgb;
}

/** linear-gradient の両端の色（向きの指定は除く。位置の指定の無い、不透明の 2 色の形だけを読む。var() は先に解いておく） */
export function gradientEnds(value: string): readonly [Rgb, Rgb] {
  const inner = /^linear-gradient\((.*)\)$/.exec(value.trim())?.[1];
  if (inner === undefined) throw new Error(`グラデーションとして読めません: ${value}`);
  const args = splitTopLevel(inner, ",").map((part) => part.trim());
  const colors = (/^(?:-?[\d.]+deg|to [a-z ]+)$/.test(args[0] ?? "") ? args.slice(1) : args).map(
    parseColor,
  );
  const [from, to, ...others] = colors;
  if (from === undefined || to === undefined || others.length > 0) {
    throw new Error(`2 色のグラデーションではありません: ${value}`);
  }
  if (from.alpha !== 1 || to.alpha !== 1) throw new Error(`不透明の色ではありません: ${value}`);
  return [from.rgb, to.rgb];
}

/** グラデーションの色を調べる位置の数（0.1% 刻み） */
const GRADIENT_STEPS = 1000;

/**
 * グラデーションの両端と途中の色（位置を 0.1% 刻みにした 1001 色。始めから順に）。各成分を四捨五入（0.5 は切り上げ）して 8 ビットにする。over() と
 * 同じに、浮動小数の誤差でちょうど 0.5 の成分が切り下がらないように、割る前に整数でまとめる
 */
export function gradientColors([from, to]: readonly [Rgb, Rgb]): Rgb[] {
  const n = GRADIENT_STEPS;
  return Array.from(
    { length: n + 1 },
    (_, i) =>
      [0, 1, 2].map((k) =>
        Math.floor((2 * ((n - i) * from[k]! + i * to[k]!) + n) / (2 * n)),
      ) as unknown as Rgb,
  );
}

export function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** 比は小数第 3 位を四捨五入して書く */
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const hexOf = (rgb: Rgb) =>
  `#${rgb.map((c) => c.toString(16).padStart(2, "0").toUpperCase()).join("")}`;

/**
 * セレクタの詳細度 [ID, クラス・属性・疑似クラス, 要素・疑似要素]。:where() は 0、:is()・:not()・:has() は中のいちばん強いもの。
 * 配色の単体テストで使う形（子孫・子の結合子、疑似要素 ::x）だけを読む
 */
export function specificity(selector: string): readonly [number, number, number] {
  let a = 0;
  let b = 0;
  let c = 0;
  let rest = selector;
  const pseudoWithArgs = /:(where|is|not|has)\(/;
  for (;;) {
    const m = pseudoWithArgs.exec(rest);
    if (!m) break;
    const start = m.index;
    let depth = 0;
    let end = start + m[0].length - 1;
    for (; end < rest.length; end += 1) {
      if (rest[end] === "(") depth += 1;
      else if (rest[end] === ")") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const inner = rest.slice(start + m[0].length, end);
    if (m[1] !== "where") {
      const best = splitTopLevel(inner, ",")
        .map((s) => specificity(s.trim()))
        .sort((x, y) => y[0] - x[0] || y[1] - x[1] || y[2] - x[2])[0];
      if (best) {
        a += best[0];
        b += best[1];
        c += best[2];
      }
    }
    rest = `${rest.slice(0, start)} ${rest.slice(end + 1)}`;
  }
  a += (rest.match(/#[\w-]+/g) ?? []).length;
  b += (rest.match(/\.[\w-]+/g) ?? []).length;
  b += (rest.match(/\[[^\]]*\]/g) ?? []).length;
  b += (rest.match(/(?<!:):[\w-]+/g) ?? []).length;
  c += (rest.match(/::[\w-]+/g) ?? []).length;
  c += (rest.match(/(^|[\s>+~])[a-z][\w-]*/gi) ?? []).length;
  return [a, b, c];
}

/** 詳細度の比較（x が y より強ければ正） */
export function compareSpecificity(
  x: readonly [number, number, number],
  y: readonly [number, number, number],
): number {
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}
