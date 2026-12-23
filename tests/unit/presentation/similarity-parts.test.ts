// 類似分析のポップアップの部分の部品（11-5 §2.3.4〜§2.3.9・§2.3.13・別表A・別表B。ID なし）: レーダー（SimilarityRadarSvg・
// SimilarityMiniRadarSvg）、チップのアイコン（SkillIcon。別表B の表を読んで照らす）、ヘッダーと説明の枠・操作の帯・左の枠・ゲージ・スキル別の
// 一致・右の枠の一覧を、renderToStaticMarkup の HTML で確かめる（構成とクラス・文言の置き場所・読み上げの名前・数の入力の属性・線と丸の位置・
// 見出しの段・氏名の扱い）。入力を変えたとき・押したときは、部品が返した要素の関数を呼び、呼ぶ側へ何を渡すかを見る。
// 図の期待の座標は、仕様書の式から、このテストの中で別に計算する（部品が使う similarity-view.ts の関数を使わない）。文言そのものが §2.3.4 の表と
// 同じことは similarity-texts.test.ts、段階・位置の計算は similarity-view.test.ts、見た目の値と色は similarity-css.test.ts が確かめる。
// 一覧のボタンを見える所へ出す処理（reveal-rank-button.ts・sticky-release.ts）は、動かす量の計算と、位置の数だけを持つ偽の要素での動きを
// 確かめる（実際の画面でのキーボードの動きは E2E）。読み込み中・失敗・0 人と、状態の変わり方は similarity-components.test.ts（M7-compare-20）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { click, elementsIn, typeInto, withLiveComponents } from "./live-component";
import {
  PairPanel,
  type SimilarityPerson,
  type SimilarityTraitLabel,
} from "@/components/admin/result/similarity/PairPanel";
import {
  rankButtonScroll,
  revealRankButton,
} from "@/components/admin/result/similarity/reveal-rank-button";
import { SimilarityControls } from "@/components/admin/result/similarity/SimilarityControls";
import { SimilarityGauge } from "@/components/admin/result/similarity/SimilarityGauge";
import {
  SimilarityHero,
  SimilarityHowto,
} from "@/components/admin/result/similarity/SimilarityHero";
import {
  SimilarRankList,
  type SimilarRankPerson,
} from "@/components/admin/result/similarity/SimilarRankList";
import { SkillIcon } from "@/components/admin/result/similarity/skill-icons";
import { SkillMatchGrid } from "@/components/admin/result/similarity/SkillMatchGrid";
import { stickyReleaseDistance } from "@/components/admin/result/sticky-release";
import { SimilarityMiniRadarSvg, SimilarityRadarSvg } from "@/components/charts/SimilarityRadarSvg";
import { TRAIT_DEFINITIONS } from "@/lib/masters/indicators/traits";
import { SIMILARITY_TEXTS as T } from "@/lib/presentation/similarity-texts";
import {
  SIMILARITY_INPUT_DEFAULTS,
  type SimilarityInputs,
} from "@/lib/presentation/similarity-view";
import { TRAIT_KEYS, type TraitKey, type TraitScores } from "@/lib/scoring/types";

const SPEC = readFileSync(
  fileURLToPath(
    new URL("../../../docs/基本設計/11_参照元の更新/11-5_比較・類似分析・PDF.md", import.meta.url),
  ),
  "utf8",
);

// ---- HTML を読む補助（pdf-download-components.test.ts と同じ形）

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
    // 中身の無い要素（input）は閉じタグが無い
    if (depth === 0 || name === "input") return html.slice(start, re.lastIndex);
  }
  throw new Error(`閉じタグが無い: ${marker}`);
}
const attr = (tag: string, name: string): string | undefined =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const openTag = (element: string): string => element.slice(0, element.indexOf(">") + 1);
const tagName = (element: string): string => /^<([a-z0-9]+)/i.exec(element)?.[1] ?? "";
const classOf = (element: string): string => attr(openTag(element), "class") ?? "";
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
/** 直下の子の「要素の名前.クラス」（クラスが無ければ名前だけ） */
const outline = (element: string): string[] =>
  childElements(element).map((child) => {
    const name = classOf(child);
    return name === "" ? tagName(child) : `${tagName(child)}.${name.replace(/ /g, ".")}`;
  });
/** 開きタグの属性をすべて（書かれた順によらない） */
const attributesOf = (element: string): Record<string, string> =>
  Object.fromEntries(
    [...openTag(element).matchAll(/\s([a-zA-Z][\w-]*)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]),
  );

const render = <P extends object>(component: ComponentType<P>, props: P): string =>
  renderToStaticMarkup(createElement(component, props));
const noop = () => undefined;

// ---- 見本の値（架空の人。本人と相手は §2.3.3 の検算の差 5, 2, 5, 3, 3, 2, 0, 4.5, 2, 4.5, 3.5, 1, 4, 0, 0, 0.5 になる組）

const A = [
  11.5, 16.5, 9.5, 9, 11.5, 9.5, 13, 23.5, 15.5, 17.5, 17.5, 10, 15, 17.5, 21.5, 17.5,
] as const;
const B = [6.5, 18.5, 4.5, 6, 8.5, 11.5, 13, 19, 17.5, 22, 21, 9, 19, 17.5, 21.5, 17] as const;
/** すべての軸で値の違う人（取り違えが見えるように） */
const C = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] as const;

const scoresOf = (values: readonly number[]): TraitScores =>
  Object.fromEntries(TRAIT_KEYS.map((key, i) => [key, values[i]])) as Record<TraitKey, number>;
const TRAITS: readonly SimilarityTraitLabel[] = TRAIT_DEFINITIONS.map(({ key, label }) => ({
  key,
  label,
}));
const LABELS = TRAITS.map((trait) => trait.label);

const SUBJECT: SimilarityPerson = { name: "テスト 本人", traits: scoresOf(A) };
const PARTNER: SimilarityPerson = { name: "テスト 一子", traits: scoresOf(B) };
const inputsWith = (change: Partial<SimilarityInputs> = {}): SimilarityInputs => ({
  ...SIMILARITY_INPUT_DEFAULTS,
  ...change,
});

/** 仕様書の式の点（§2.3.6。−90° + 360° × i ÷ 16 の向き、中心から 半径 × 値 ÷ 30。小数第 1 位の文字） */
function at(i: number, value: number, cx: number, cy: number, radius: number): [string, string] {
  const angle = ((-90 + (360 * i) / 16) * Math.PI) / 180;
  const r = (radius * value) / 30;
  return [(cx + Math.cos(angle) * r).toFixed(1), (cy + Math.sin(angle) * r).toFixed(1)];
}
const big = (i: number, value: number) => at(i, value, 340, 308, 200);
const small = (i: number, value: number) => at(i, value, 26, 26, 22);
const points = (values: readonly number[], point: typeof big): string =>
  values.map((value, i) => point(i, value).join(",")).join(" ");
/** 軸の数（16）だけ並べる */
const all = <V>(value: V): V[] => Array.from({ length: 16 }, () => value);

// ---- レーダー

describe("（ID なし）SimilarityRadarSvg（左の枠の大きいレーダー。11-5 §2.3.6）", () => {
  const props = { labels: LABELS, subject: A, other: B, others: [] };
  const html = render(SimilarityRadarSvg, props);
  const children = childElements(html);
  const only = (name: string) => children.filter((child) => classOf(child) === name);
  /** 軸ごとの頂点の組（クラスの無い g） */
  const vertices = children.filter((child) => tagName(child) === "g" && classOf(child) === "");

  it("svg.radar は viewBox 0 0 680 610、role=img と読み上げの名前「2人の検査結果をレーダーチャートで重ねた図」", () => {
    expect(attributesOf(html)).toEqual({
      class: "radar",
      viewBox: "0 0 680 610",
      role: "img",
      "aria-label": "2人の検査結果をレーダーチャートで重ねた図",
    });
  });

  it("描く順: 輪（値 30・20・10）→ 軸の線 16 → 目盛の数字 3 → ほかの人 → 本人と相手のまとまり g.blend → 頂点（軸ごとに本人・相手）→ 軸の名前と値 16", () => {
    const expected = (others: number) => [
      "polygon.bandA",
      "polygon.bandB",
      "polygon.bandA",
      ...all("line.axis"),
      "text.scale",
      "text.scale",
      "text.scale",
      ...Array.from({ length: others }, () => "polygon.shape-bg"),
      "g.blend",
      ...all("g"),
      ...all("text.alab"),
    ];
    expect(outline(html)).toEqual(expected(0));
    expect(outline(render(SimilarityRadarSvg, { ...props, others: [C, B] }))).toEqual(expected(2));
    expect(outline(only("blend")[0]!)).toEqual(["polygon.shape-a", "polygon.shape-b"]);
    for (const pair of vertices) expect(outline(pair)).toEqual(["circle.vx-a", "circle.vx-b"]);
  });

  it("輪は値 30・20・10 の 16 角形、軸の線は中心 (340, 308) から値 30 の点まで（0 番が真上、時計回り。座標は小数第 1 位）", () => {
    const rings = children.slice(0, 3).map((ring) => attr(ring, "points"));
    expect(rings).toEqual([points(all(30), big), points(all(20), big), points(all(10), big)]);
    const outer = rings[0]!.split(" ");
    expect([outer[0], outer[4], outer[8], outer[12]]).toEqual([
      "340.0,108.0",
      "540.0,308.0",
      "340.0,508.0",
      "140.0,308.0",
    ]);
    only("axis").forEach((axis, i) => {
      const [x2, y2] = big(i, 30);
      expect(attributesOf(axis), `軸 ${i}`).toEqual({
        class: "axis",
        x1: "340.0",
        y1: "308.0",
        x2,
        y2,
      });
    });
  });

  it("目盛の数字 10・20・30 は、0 番と 1 番の軸のまん中の向きの点から、右に 3・上に 2", () => {
    expect(only("scale").map((t) => [textOf(t), attr(t, "x"), attr(t, "y")])).toEqual([
      ["10", "356.0", "240.6"],
      ["20", "369.0", "175.2"],
      ["30", "382.0", "109.8"],
    ]);
  });

  it("本人（shape-a・vx-a）は subject、相手（shape-b・vx-b）は other の値の位置。頂点は半径 4", () => {
    const [a, b] = childElements(only("blend")[0]!);
    expect(attr(a!, "points")).toBe(points(A, big));
    expect(attr(b!, "points")).toBe(points(B, big));
    vertices.forEach((pair, i) => {
      const dots = childElements(pair).map((dot) => attributesOf(dot));
      const dot = (name: string, value: number) => {
        const [cx, cy] = big(i, value);
        return { class: name, cx, cy, r: "4" };
      };
      expect(dots, `軸 ${i}`).toEqual([dot("vx-a", A[i]!), dot("vx-b", B[i]!)]);
    });
  });

  it("ほかの人（others）は、渡した順に 1 人 1 つの多角形 shape-bg（本人と相手より先に描く）。空なら描かない", () => {
    const overlaid = childElements(render(SimilarityRadarSvg, { ...props, others: [C, B] }));
    const lines = overlaid.filter((child) => classOf(child) === "shape-bg");
    expect(lines.map((line) => attr(line, "points"))).toEqual([points(C, big), points(B, big)]);
    expect(only("shape-bg")).toEqual([]);
  });

  it("軸の名前は、半径 216 の点から上の側は 18 上・下の側は 6 下・真横は 6 上。揃えは真上と真下が中央、右が左揃え、左が右揃え。2 行目（x は同じ、15 下）に本人の値、6 あけて相手の値（小数第 1 位。整数は小数を付けない）", () => {
    const labels = only("alab");
    labels.forEach((label, i) => {
      const angle = ((-90 + 22.5 * i) * Math.PI) / 180;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const x = (340 + 216 * cos).toFixed(1);
      const y = (308 + 216 * sin + (sin < -0.2 ? -18 : sin > 0.2 ? 6 : -6)).toFixed(1);
      const anchor = Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end";
      expect(attributesOf(label), LABELS[i]).toEqual({
        class: "alab",
        x,
        y,
        "text-anchor": anchor,
      });
      const [a, b] = childElements(label);
      expect(attributesOf(a!), LABELS[i]).toEqual({ class: "aval a", x, dy: "15" });
      expect(attributesOf(b!), LABELS[i]).toEqual({ class: "aval b", dx: "6" });
      // 名前と 2 つの値の間に、空白の文字を入れない（字の間は dx だけで決める）
      expect(label.replace(/<text[^>]*>|<\/text>/g, "")).toBe(
        `${LABELS[i]!}${openTag(a!)}${A[i]!}</tspan>${openTag(b!)}${B[i]!}</tspan>`,
      );
    });
    // 値の文字の見本（整数の 9 は「9」、小数の 11.5 は「11.5」）
    expect(textOf(labels[0]!)).toBe("協力性11.56.5");
    expect(textOf(labels[3]!)).toBe("謙虚さ96");
    expect(textOf(labels[15]!)).toBe("コミュニケーション力17.517");
  });

  it("色と太さは CSS のクラスで付け、属性（fill・stroke・stroke-width・style・font-size）に書かない", () => {
    const overlaid = render(SimilarityRadarSvg, { ...props, others: [C] });
    const mini = render(SimilarityMiniRadarSvg, { subject: A, other: B });
    for (const markup of [overlaid, mini]) {
      expect(markup).not.toMatch(/\s(?:fill|stroke|stroke-width|style|font-size)=/);
    }
  });
});

describe("（ID なし）SimilarityMiniRadarSvg（一覧の小さいレーダー。11-5 §2.3.6）", () => {
  const html = render(SimilarityMiniRadarSvg, { subject: A, other: B });

  it("svg.mini は viewBox 0 0 52 52 で、読み上げない（aria-hidden・focusable=false。role と名前が無い）", () => {
    expect(attributesOf(html)).toEqual({
      class: "mini",
      viewBox: "0 0 52 52",
      "aria-hidden": "true",
      focusable: "false",
    });
  });

  it("値 30 の輪だけの上に、本人と相手の多角形のまとまり g.blend。軸の線・目盛・頂点・文字は無い（中心 (26, 26)・半径 22）", () => {
    expect(outline(html)).toEqual(["polygon.miniweb", "g.blend"]);
    const [web, blend] = childElements(html);
    expect(attr(web!, "points")).toBe(points(all(30), small));
    expect(attr(web!, "points")!.split(" ")[0]).toBe("26.0,4.0");
    expect(outline(blend!)).toEqual(["polygon.shape-a", "polygon.shape-b"]);
    expect(childElements(blend!).map((shape) => attr(shape, "points"))).toEqual([
      points(A, small),
      points(B, small),
    ]);
  });
});

// ---- チップのアイコン（別表B）

/** 別表B の表の行（特性の名前と、形の文）。初めの 1 行は表の見出し */
const ICON_ROWS: ReadonlyArray<readonly [string, string]> = (() => {
  const from = SPEC.indexOf("\n## 別表B ");
  const to = SPEC.indexOf("\n## 別表C ", from);
  if (from < 0 || to < 0) throw new Error("別表B が見つからない");
  return [...SPEC.slice(from, to).matchAll(/^\| (.+?) \| (.+) \|$/gm)]
    .slice(1)
    .map((m) => [m[1]!, m[2]!] as const);
})();

/** 別表B の 1 行の形の文を、SVG の要素（名前と属性）の並びに読む。読めない文字が残れば例外にする */
function shapesOf(text: string): Record<string, string>[] {
  const shapes: Record<string, string>[] = [];
  let rest = text;
  const take = (pattern: RegExp): RegExpExecArray | null => {
    const m = pattern.exec(rest);
    if (m === null || m.index !== 0) return null;
    rest = rest.slice(m[0].length);
    return m;
  };
  while (rest !== "") {
    let m: RegExpExecArray | null;
    if ((m = take(/^円 \(([\d.]+), ([\d.]+)\) 半径 ([\d.]+)/))) {
      shapes.push({ tag: "circle", cx: m[1]!, cy: m[2]!, r: m[3]! });
    } else if (
      (m = take(/^(?:四角 )?x ([\d.]+)・y ([\d.]+)・幅 ([\d.]+)・高さ ([\d.]+)・角丸 ([\d.]+)/))
    ) {
      shapes.push({ tag: "rect", x: m[1]!, y: m[2]!, width: m[3]!, height: m[4]!, rx: m[5]! });
    } else if ((m = take(/^パス `([^`]+)`/))) {
      shapes.push({ tag: "path", d: m[1]! });
    } else {
      throw new Error(`別表B の形が読めない: ${rest}`);
    }
    const shape = shapes.at(-1)!;
    if ((m = take(/^（塗りなし、線の太さ (\d+)(、端は丸|、端と角は丸)?）/))) {
      Object.assign(shape, { fill: "none", stroke: "currentColor", "stroke-width": m[1]! });
      if (m[2] !== undefined) shape["stroke-linecap"] = "round";
      if (m[2] === "、端と角は丸") shape["stroke-linejoin"] = "round";
    } else if (take(/^（`fill-rule="evenodd"`）/)) {
      shape["fill-rule"] = "evenodd";
    }
    take(/^(?:と、|、)/);
  }
  return shapes;
}

describe("（ID なし）SkillIcon（スキル別の一致のチップのアイコン。11-5 §2.3.8・別表B）", () => {
  it("別表B の表は 16 行で、項目順の特性の名前", () => {
    expect(ICON_ROWS.map(([name]) => name)).toEqual(LABELS);
    expect(TRAITS.map((trait) => trait.key)).toEqual([...TRAIT_KEYS]);
  });

  it("16 個の形（円・四角・パスの値、塗りなしの線の太さと端・角、fill-rule）が、別表B の表と同じ", () => {
    TRAIT_KEYS.forEach((trait, i) => {
      const [name, text] = ICON_ROWS[i]!;
      const drawn = childElements(render(SkillIcon, { trait })).map((shape) => ({
        tag: tagName(shape),
        ...attributesOf(shape),
      }));
      expect(drawn, name).toEqual(shapesOf(text));
    });
  });

  it("svg.bgi は viewBox 0 0 24 24・塗りは文字の色で、読み上げない（大きさと色は CSS）", () => {
    for (const trait of TRAIT_KEYS) {
      expect(attributesOf(render(SkillIcon, { trait })), trait).toEqual({
        class: "bgi",
        viewBox: "0 0 24 24",
        fill: "currentColor",
        "aria-hidden": "true",
        focusable: "false",
      });
    }
  });
});

// ---- ヘッダー・説明の枠・操作の帯

describe("（ID なし）SimilarityHero・SimilarityHowto（ヘッダーと説明の枠。11-5 §2.3.4・別表A）", () => {
  const html = render(SimilarityHero, { titleId: "title-id", onClose: noop });

  it("ヘッダー: 飾りの 2 つの輪（読み上げない）・「×」・小見出し p.eyebrow・題 h2.title（渡した id）・説明 p の順。文字は SIMILARITY_TEXTS", () => {
    expect(classOf(html)).toBe("hero");
    expect(outline(html)).toEqual([
      "span.ring1",
      "span.ring2",
      "button.close",
      "p.eyebrow",
      "h2.title",
      "p",
    ]);
    const [ring1, ring2, , eyebrow, title, lead] = childElements(html);
    expect([ring1!, ring2!].map((ring) => attr(ring, "aria-hidden"))).toEqual(["true", "true"]);
    expect(textOf(eyebrow!)).toBe(T.eyebrow);
    expect(textOf(title!)).toBe(T.title);
    expect(attr(openTag(title!), "id")).toBe("title-id");
    expect(textOf(lead!)).toBe(T.lead);
  });

  it("「×」は読み上げの名前「閉じる」のボタンで、線は別表A の後書きのとおり。押すと onClose を呼ぶ", () => {
    const close = childElements(html)[2]!;
    expect(attributesOf(close)).toEqual({ type: "button", class: "close", "aria-label": "閉じる" });
    expect(textOf(close)).toBe("");
    const icon =
      /閉じるアイコン: `viewBox="([^"]+)"`、塗りなし、線は文字の色・太さ ([\d.]+)・端は丸、パス `([^`]+)`/.exec(
        SPEC,
      );
    expect(icon).not.toBeNull();
    const [svg] = childElements(close);
    expect(attributesOf(svg!)).toEqual({
      viewBox: icon![1],
      fill: "none",
      stroke: "currentColor",
      "stroke-width": icon![2],
      "stroke-linecap": "round",
      "aria-hidden": "true",
      focusable: "false",
    });
    expect(childElements(svg!).map((path) => attr(path, "d"))).toEqual([icon![3]]);

    const onClose = vi.fn();
    const buttons = elementsIn(SimilarityHero({ titleId: "t", onClose })).filter(
      (element) => element.type === "button",
    );
    expect(buttons).toHaveLength(1);
    click(buttons[0]!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("説明の枠: h3 と箇条書き 4 行で、太字の部分だけが b", () => {
    const howto = render(SimilarityHowto, {});
    expect(classOf(howto)).toBe("howto");
    expect(outline(howto)).toEqual(["h3", "ul"]);
    const [heading, list] = childElements(howto);
    expect(textOf(heading!)).toBe(T.howto.heading);
    const rows = childElements(list!);
    expect(rows.map(tagName)).toEqual(["li", "li", "li", "li"]);
    rows.forEach((row, i) => {
      const parts = T.howto.items[i]!;
      const inner = parts.map(({ text, strong }) => (strong ? `<b>${text}</b>` : text)).join("");
      expect(row, `${i + 1} 行目`).toBe(`<li>${inner}</li>`);
    });
    // 太字は 1 行目に 1 つ、2 行目に 3 つ、4 行目に 1 つ（§2.3.4 の表）
    expect(rows.map((row) => row.match(/<b>/g)?.length ?? 0)).toEqual([1, 3, 0, 1]);
  });
});

/** 部品が返した木の中の input（上から） */
const inputsIn = (tree: Parameters<typeof elementsIn>[0]) =>
  elementsIn(tree).filter((element) => element.type === "input");

/** 数の入力を包む label: 前の文字・入力・後ろの文字の順（入力の前後の文字で名前が付く） */
function expectNumberLabel(
  label: string,
  before: string,
  after: string,
  input: Record<string, string>,
): void {
  expect(tagName(label)).toBe("label");
  const field = elementOf(label, "<input");
  expect(attributesOf(field)).toEqual({ type: "number", ...input });
  const [head, tail] = label.split(field) as [string, string];
  expect(textOf(head)).toBe(before);
  expect(textOf(tail)).toBe(after);
}

describe("（ID なし）SimilarityControls（操作の帯。11-5 §2.3.4・§2.3.10）", () => {
  it("「表示する人数」の数の入力（最小 3・最大 10）と「一覧の人を全員うすく重ねる」のチェックボックス。文字のラベルで名前を付け、値は渡したまま（補正しない）", () => {
    const html = render(SimilarityControls, { inputs: inputsWith(), onChange: noop });
    expect(classOf(html)).toBe("controls");
    expect(outline(html)).toEqual(["label.ctl", "label.chk"]);
    const [topN, showAll] = childElements(html);
    expectNumberLabel(topN!, T.controls.topN, "", { min: "3", max: "10", value: "7" });
    expect(textOf(showAll!)).toBe(T.controls.showAll);
    expect(attributesOf(elementOf(showAll!, "<input"))).toEqual({ type: "checkbox" });

    const changed = render(SimilarityControls, {
      inputs: inputsWith({ topN: "11", showAll: true }),
      onChange: noop,
    });
    expect(attr(elementOf(changed, 'type="number"'), "value")).toBe("11");
    expect(attributesOf(elementOf(changed, 'type="checkbox"'))).toEqual({
      type: "checkbox",
      checked: "",
    });
  });

  it("変えた項目だけを、入力欄の文字のまま渡す", () => {
    const onChange = vi.fn();
    const [topN, showAll] = inputsIn(SimilarityControls({ inputs: inputsWith(), onChange }));
    for (const value of ["3", "", "11", "5.9"]) typeInto(topN!, value);
    for (const checked of [true, false]) {
      (showAll!.props.onChange as (event: object) => void)({ target: { checked } });
    }
    expect(onChange.mock.calls).toEqual([
      [{ topN: "3" }],
      [{ topN: "" }],
      [{ topN: "11" }],
      [{ topN: "5.9" }],
      [{ showAll: true }],
      [{ showAll: false }],
    ]);
  });
});

// ---- ゲージ

describe("（ID なし）SimilarityGauge（類似度ゲージ。11-5 §2.3.7）", () => {
  const gauge = (percent: number, limits = { ok: 80, mid: 65 }, change = {}) => ({
    percent,
    limits,
    inputs: inputsWith(change),
    onChange: noop,
  });
  const styled = (element: string) => [classOf(element), textOf(element), attr(element, "style")];

  it("見出し h3、帯とピン、境目の入力の順。86%・高 80・中 65 で、帯は左から低 65%・中 15%・高 20%、ピンは 86% の位置に「86%」、帯の下に段階の名前と目盛（0 と 100 は CSS が端に揃える）", () => {
    const html = render(SimilarityGauge, gauge(86));
    expect(classOf(html)).toBe("zone");
    expect(outline(html)).toEqual(["h3", "div.gwrap", "div.zin"]);
    expect(textOf(elementOf(html, "<h3"))).toBe(T.gauge.heading);
    const wrap = elementOf(html, 'class="gwrap"');
    expect(outline(wrap)).toEqual(["div.pin", "div.gauge", "div.glab"]);
    const [pin, bar, below] = childElements(wrap);
    expect(styled(pin!)).toEqual(["pin", "86%", "left:86%"]);
    expect(outline(pin!)).toEqual(["b", "i"]);
    expect(childElements(bar!).map(styled)).toEqual([
      ["seg l", "", "width:65%"],
      ["seg m", "", "width:15%"],
      ["seg h", "", "width:20%"],
    ]);
    expect(childElements(below!).map(styled)).toEqual([
      ["nm z-red", "低", "left:32.5%"],
      ["nm z-yel", "中", "left:72.5%"],
      ["nm z-ok", "高", "left:90%"],
      ["tk first", "0", undefined],
      ["tk", "65", "left:65%"],
      ["tk", "80", "left:80%"],
      ["tk last", "100", undefined],
    ]);
  });

  it("境目と類似度を変えると、帯・名前・目盛・ピンが動く。高の境目が 100 のときは「100」が 2 つ並ぶが、key は重ならない", () => {
    const props = gauge(40, { ok: 100, mid: 30 });
    const html = render(SimilarityGauge, props);
    expect(styled(elementOf(html, 'class="pin"'))).toEqual(["pin", "40%", "left:40%"]);
    expect(childElements(elementOf(html, 'class="gauge"')).map((s) => attr(s, "style"))).toEqual([
      "width:30%",
      "width:70%",
      "width:0%",
    ]);
    expect(childElements(elementOf(html, 'class="glab"')).slice(3).map(styled)).toEqual([
      ["tk first", "0", undefined],
      ["tk", "30", "left:30%"],
      ["tk", "100", "left:100%"],
      ["tk last", "100", undefined],
    ]);
    const keys = elementsIn(SimilarityGauge(props))
      .filter((element) => String(element.props.className).startsWith("tk"))
      .map((element) => element.key);
    expect(new Set(keys).size).toBe(4);
  });

  it("境目の入力 2 つ（最小 1・最大 100。値は入力欄の文字のままで、補正した境目にしない）。変えた項目だけを渡す", () => {
    // 高 150 は 100、中 abc は 65 と読む（補正した後の境目 limits は呼ぶ側が渡す）
    const props = gauge(86, { ok: 100, mid: 65 }, { highMin: "150", midMin: "abc" });
    const zin = elementOf(render(SimilarityGauge, props), 'class="zin"');
    const [high, mid] = childElements(zin);
    const range = { min: "1", max: "100" };
    expectNumberLabel(high!, T.gauge.high, T.gauge.unit, { ...range, value: "150" });
    expectNumberLabel(mid!, T.gauge.mid, T.gauge.unit, { ...range, value: "abc" });

    const onChange = vi.fn();
    const fields = inputsIn(SimilarityGauge({ ...props, onChange }));
    typeInto(fields[0]!, "90");
    typeInto(fields[1]!, "");
    expect(onChange.mock.calls).toEqual([[{ highMin: "90" }], [{ midMin: "" }]]);
  });
});

// ---- スキル別の一致

describe("（ID なし）SkillMatchGrid（スキル別の一致。11-5 §2.3.8）", () => {
  const grid = (change: Partial<SimilarityInputs> = {}) => ({
    traits: TRAITS,
    subject: SUBJECT.traits,
    other: PARTNER.traits,
    inputs: inputsWith(change),
    onChange: noop,
  });
  const chipsOf = (html: string) => childElements(elementOf(html, 'class="sk-grid"'));
  const countsOf = (html: string) =>
    childElements(elementOf(html, 'class="sk-sum"')).map((c) => [classOf(c), textOf(c)]);

  it("見出し h3 と件数（高・中・低の順。検算の 2 人で 高 10・中 6・低 0）、境目の入力、チップ 16 個の順", () => {
    const html = render(SkillMatchGrid, grid());
    expect(classOf(html)).toBe("skills");
    expect(outline(html)).toEqual(["div.sk-head", "div.zin", "div.sk-grid"]);
    expect(outline(elementOf(html, 'class="sk-head"'))).toEqual(["h3", "div.sk-sum"]);
    expect(textOf(elementOf(html, "<h3"))).toBe(T.skills.heading);
    expect(countsOf(html)).toEqual([
      ["z-ok", "高 10"],
      ["z-yel", "中 6"],
      ["z-red", "低 0"],
    ]);
    expect(chipsOf(html)).toHaveLength(16);
  });

  it("チップ: 特性のアイコン・特性名と段階の札・2 人の値の位置の線（読み上げない）・本人の値と相手の値と差。項目順で、段階のクラスは差で決まる", () => {
    const zones = { ok: "高", yel: "中", red: "低" } as const;
    const chips = chipsOf(render(SkillMatchGrid, grid()));
    chips.forEach((chip, i) => {
      const [a, b] = [A[i]!, B[i]!];
      const diff = Math.abs(a - b);
      const zone = diff <= 3 ? "ok" : diff <= 6 ? "yel" : "red";
      expect(classOf(chip), LABELS[i]).toBe(`chip z-${zone}`);
      expect(outline(chip), LABELS[i]).toEqual(["svg.bgi", "div.ct", "div.trk", "div.sc"]);
      const [icon, top, track, bottom] = childElements(chip);
      expect(icon, LABELS[i]).toBe(render(SkillIcon, { trait: TRAIT_KEYS[i]! }));
      expect(childElements(top!).map((e) => [classOf(e), textOf(e)])).toEqual([
        ["tn", LABELS[i]],
        ["lvp", zones[zone]],
      ]);
      expect(attr(openTag(track!), "aria-hidden"), LABELS[i]).toBe("true");
      expect(childElements(bottom!).map((e) => [tagName(e), classOf(e), textOf(e)])).toEqual([
        ["b", "a", String(a)],
        ["b", "b", String(b)],
        ["span", "", `差 ${diff}`],
      ]);
    });
  });

  it("線: 小さいほうの位置（値 ÷ 30 × 100 %）から差の幅の塗りと、本人（mk a）・相手（mk b）の丸。差が 0・0.5 の項目は、中間に 2 人分の丸 1 つ（mk ab）", () => {
    const chips = chipsOf(render(SkillMatchGrid, grid()));
    chips.forEach((chip, i) => {
      const [pa, pb] = [(A[i]! / 30) * 100, (B[i]! / 30) * 100];
      const marks = childElements(elementOf(chip, 'class="trk"')).map((mark) => ({
        class: classOf(mark),
        ...Object.fromEntries(
          attr(mark, "style")!
            .split(";")
            .map((rule) => rule.split(":") as [string, string])
            .map(([name, value]) => [name, Number(value.replace(/%$/, ""))]),
        ),
      }));
      const near = (value: number) => expect.closeTo(value, 6) as number;
      const range = { class: "rng", left: near(Math.min(pa, pb)), width: near(Math.abs(pa - pb)) };
      const dots =
        Math.abs(pa - pb) < 3
          ? [{ class: "mk ab", left: near((pa + pb) / 2) }]
          : [
              { class: "mk a", left: near(pa) },
              { class: "mk b", left: near(pb) },
            ];
      expect(marks, LABELS[i]).toEqual([range, ...dots]);
    });
    // 差 0（こだわり・リーダーシップ・発想力）と 0.5（コミュニケーション力）の 4 つだけが、2 人分の丸 1 つ
    expect(chips.map((chip) => chip.includes('class="mk ab"')).filter(Boolean)).toHaveLength(4);
  });

  it("境目の入力 2 つ（最小 0・最大 30・0.5 刻み。値は入力欄の文字のまま）。変えた項目だけを渡す", () => {
    const zin = elementOf(render(SkillMatchGrid, grid({ matchMid: "abc" })), 'class="zin"');
    const [high, mid] = childElements(zin);
    const range = { min: "0", max: "30", step: "0.5" };
    expectNumberLabel(high!, T.skills.high, T.skills.unit, { ...range, value: "3" });
    expectNumberLabel(mid!, T.skills.mid, T.skills.unit, { ...range, value: "abc" });

    const onChange = vi.fn();
    const fields = inputsIn(SkillMatchGrid({ ...grid(), onChange }));
    typeInto(fields[0]!, "0.5");
    typeInto(fields[1]!, "2");
    expect(onChange.mock.calls).toEqual([[{ matchHigh: "0.5" }], [{ matchMid: "2" }]]);
  });

  it("境目の入力で、チップの段階と件数が変わる（高 2・中 4 なら、差 2 以下が高、4.5 以上が低）。特性の名前はキーで引く（渡した並びによらない）", () => {
    const html = render(SkillMatchGrid, {
      ...grid({ matchHigh: "2", matchMid: "4" }),
      traits: [...TRAITS].reverse(),
    });
    expect(countsOf(html).map(([, text]) => text)).toEqual(["高 8", "中 4", "低 4"]);
    const chips = chipsOf(html);
    expect(chips.map((chip) => textOf(elementOf(chip, 'class="tn"')))).toEqual(LABELS);
    expect(classOf(chips[0]!)).toBe("chip z-red"); // 協力性（差 5）
    expect(classOf(chips[3]!)).toBe("chip z-yel"); // 謙虚さ（差 3）
    expect(classOf(chips[1]!)).toBe("chip z-ok"); // 適応力（差 2）
  });
});

// ---- 左の枠

describe("（ID なし）PairPanel（左の枠「波形の重ね合わせ」。11-5 §2.3.4・§2.3.7・§2.3.13）", () => {
  const pair = (change: Partial<Parameters<typeof PairPanel>[0]> = {}) => ({
    traits: TRAITS,
    subject: SUBJECT,
    partner: PARTNER,
    percent: 86,
    others: [],
    inputs: inputsWith(),
    onChange: noop,
    ...change,
  });
  const html = render(PairPanel, pair());

  it("読み上げの名前「波形の重ね合わせ」の section。見出し h2・2 人の行・類似度のカード・レーダー・ゲージ・スキル別の一致の順", () => {
    expect(tagName(html)).toBe("section");
    expect(attributesOf(html)).toEqual({ class: "panel", "aria-label": "波形の重ね合わせ" });
    expect(outline(html)).toEqual([
      "h2.ttl",
      "div.pairline",
      "div.simcard.z-ok",
      "svg.radar",
      "div.zone",
      "div.skills",
    ]);
    expect(textOf(childElements(html)[0]!)).toBe(T.pair.heading);
  });

  it("2 人の行: 本人の丸 i.a と氏名・VS・相手の丸 i.b と氏名（丸は読み上げない）", () => {
    const line = elementOf(html, 'class="pairline"');
    expect(outline(line)).toEqual(["span.who", "span.vs", "span.who"]);
    expect(childElements(line).map(textOf)).toEqual(["テスト 本人", "VS", "テスト 一子"]);
    const [me, , other] = childElements(line);
    expect([me!, other!].map((who) => attributesOf(childElements(who)[0]!))).toEqual([
      { class: "a", "aria-hidden": "true" },
      { class: "b", "aria-hidden": "true" },
    ]);
  });

  it("類似度のカード: 輪（中心 65・半径 56。地の輪と、上から始まる値の弧。読み上げない）、輪の中の「86」「%」「類似度」、段階の帯・大きい文・説明（氏名は太字）", () => {
    const card = elementOf(html, 'class="simcard z-ok"');
    expect(outline(card)).toEqual(["div.ringwrap", "div.stxt"]);
    const [ringwrap, texts] = childElements(card);
    expect(outline(ringwrap!)).toEqual(["svg", "div.rnum"]);
    const [ring, numbers] = childElements(ringwrap!);
    expect(attributesOf(ring!)).toEqual({
      viewBox: "0 0 130 130",
      "aria-hidden": "true",
      focusable: "false",
    });
    const circle = { cx: "65", cy: "65", r: "56" };
    expect(childElements(ring!).map(attributesOf)).toEqual([
      { class: "rtrack", ...circle },
      {
        class: "rval",
        ...circle,
        "stroke-dasharray": "302.6 351.9",
        transform: "rotate(-90 65 65)",
      },
    ]);
    expect(numbers).toBe(
      '<div class="rnum"><span class="v"><b>86</b><em>%</em></span><small>類似度</small></div>',
    );
    expect(texts).toBe(
      '<div class="stxt"><span class="slv">類似 高</span><div class="shead">とても近いタイプです</div>' +
        '<div class="sdesc"><b>テスト 本人</b> さんと <b>テスト 一子</b> さんの、16の特性のかたちの近さです。</div></div>',
    );
  });

  it("段階は、渡した類似度と、境目の入力（補正した後の値）で決まる", () => {
    const stateOf = (percent: number, change: Partial<SimilarityInputs> = {}) => {
      const markup = render(PairPanel, pair({ percent, inputs: inputsWith(change) }));
      const card = elementOf(markup, 'class="simcard');
      return [
        classOf(card),
        ...["slv", "shead"].map((name) => textOf(elementOf(card, `class="${name}"`))),
        attr(elementOf(markup, 'class="seg h"'), "style"), // ゲージの高の帯の幅
      ];
    };
    const ok = ["simcard z-ok", "類似 高", "とても近いタイプです"];
    const yel = ["simcard z-yel", "類似 中", "やや近いタイプです"];
    const red = ["simcard z-red", "類似 低", "タイプが異なります"];
    expect(stateOf(80)).toEqual([...ok, "width:20%"]);
    expect(stateOf(79)).toEqual([...yel, "width:20%"]);
    expect(stateOf(64)).toEqual([...red, "width:20%"]);
    expect(stateOf(86, { highMin: "90" })).toEqual([...yel, "width:10%"]);
    expect(stateOf(100, { highMin: "150" })).toEqual([...ok, "width:0%"]);
    expect(stateOf(64, { midMin: "60" })).toEqual([...yel, "width:20%"]);
  });

  it("レーダーとチップに、本人と相手の値と、重ねるほかの人の値を渡す（取り違えない）", () => {
    const markup = render(
      PairPanel,
      pair({ partner: { name: "テスト 二子", traits: scoresOf(C) }, others: [B] }),
    );
    expect(elementOf(markup, 'class="radar"')).toBe(
      render(SimilarityRadarSvg, { labels: LABELS, subject: A, other: C, others: [B] }),
    );
    const first = elementOf(markup, 'class="chip');
    expect(childElements(elementOf(first, 'class="sc"')).map(textOf)).toEqual([
      "11.5",
      "1",
      "差 10.5",
    ]);
  });

  it("氏名は React の文字として描く（HTML として解釈しない）。空の氏名は、2 人の行も説明も「（名前なし）」", () => {
    const markup = render(
      PairPanel,
      pair({
        subject: { ...SUBJECT, name: '<img src="x">&amp;' },
        partner: { ...PARTNER, name: "" },
      }),
    );
    expect(markup).not.toContain("<img");
    const names = childElements(elementOf(markup, 'class="pairline"')).map(textOf);
    expect(names).toEqual(['<img src="x">&amp;', "VS", "（名前なし）"]);
    expect(textOf(elementOf(markup, 'class="sdesc"'))).toBe(
      '<img src="x">&amp; さんと （名前なし） さんの、16の特性のかたちの近さです。',
    );
  });

  it("境目の入力の変更は、ゲージもスキル別の一致も、そのまま呼ぶ側へ渡る", () => {
    const onChange = vi.fn();
    const nested = elementsIn(PairPanel(pair({ onChange }))).filter(
      (element) => element.type === SimilarityGauge || element.type === SkillMatchGrid,
    );
    expect(nested.map((element) => element.type)).toEqual([SimilarityGauge, SkillMatchGrid]);
    for (const element of nested) expect(element.props.onChange).toBe(onChange);
  });
});

// ---- 右の枠

const PEOPLE: readonly SimilarRankPerson[] = [
  { resultId: "result-1", name: "テスト 一子", traits: scoresOf(B), percent: 86 },
  { resultId: "result-2", name: "", traits: scoresOf(C), percent: 79 },
  { resultId: "result-3", name: "<b>テスト</b>", traits: scoresOf(A), percent: 64 },
];
const list = (change: Partial<Parameters<typeof SimilarRankList>[0]> = {}) => ({
  listed: PEOPLE,
  subjectTraits: SUBJECT.traits,
  partnerId: "result-2",
  limits: { ok: 80, mid: 65 },
  onPick: noop,
  ...change,
});

describe("（ID なし）SimilarRankList（右の枠「類似が高い順」。11-5 §2.3.9・§2.3.13）", () => {
  const html = render(SimilarRankList, list());
  const buttonsOf = (markup: string) =>
    childElements(elementOf(markup, 'class="rank"')).map((row) => {
      expect(tagName(row)).toBe("li");
      const [button, ...rest] = childElements(row);
      expect(rest).toEqual([]);
      return button!;
    });

  it("読み上げの名前「類似が高い順の一覧」の section。見出し h2 と、一覧に出している人の数、順位の一覧 ol", () => {
    expect(tagName(html)).toBe("section");
    expect(attributesOf(html)).toEqual({ class: "panel side", "aria-label": "類似が高い順の一覧" });
    expect(outline(html)).toEqual(["div.listhead", "ol.rank"]);
    const head = elementOf(html, 'class="listhead"');
    expect(outline(head)).toEqual(["h2.ttl", "span"]);
    expect(childElements(head).map(textOf)).toEqual(["類似が高い順", "3人"]);
  });

  it("ボタン: 小さいレーダー（本人とその人）・順位・氏名・段階の札・類似度。段階のクラスと札は境目で決まり、中は span・small・svg だけ", () => {
    const buttons = buttonsOf(html);
    expect(
      buttons.map((button) => [
        classOf(button),
        ...["rk", "n", "zbadge", "pc"].map((name) => textOf(elementOf(button, `class="${name}"`))),
      ]),
    ).toEqual([
      ["z-ok", "1位", "テスト 一子", "類似 高", "86%類似度"],
      ["z-yel", "2位", "（名前なし）", "類似 中", "79%類似度"],
      ["z-red", "3位", "<b>テスト</b>", "類似 低", "64%類似度"],
    ]);
    buttons.forEach((button, i) => {
      expect(outline(button)).toEqual(["svg.mini", "span.nm2", "span.pc"]);
      expect(outline(elementOf(button, 'class="nm2"'))).toEqual([
        "span.rk",
        "span.n",
        "span.zbadge",
      ]);
      expect(outline(elementOf(button, 'class="pc"'))).toEqual(["small"]);
      expect(childElements(button)[0]).toBe(
        render(SimilarityMiniRadarSvg, {
          subject: A,
          other: TRAIT_KEYS.map((key) => PEOPLE[i]!.traits[key]),
        }),
      );
    });
  });

  it("選んでいる人だけが aria-pressed=true。ボタンは type=button", () => {
    const pressed = (partnerId: string) =>
      buttonsOf(render(SimilarRankList, list({ partnerId }))).map((button) =>
        attr(openTag(button), "aria-pressed"),
      );
    expect(pressed("result-2")).toEqual(["false", "true", "false"]);
    expect(pressed("result-1")).toEqual(["true", "false", "false"]);
    expect(buttonsOf(html).map((button) => attr(openTag(button), "type"))).toEqual([
      "button",
      "button",
      "button",
    ]);
  });

  it("境目を変えると、並びは変わらず、段階だけが変わる", () => {
    const changed = buttonsOf(render(SimilarRankList, list({ limits: { ok: 90, mid: 60 } })));
    expect(changed.map((button) => classOf(button))).toEqual(["z-yel", "z-yel", "z-yel"]);
    expect(changed.map((button) => textOf(elementOf(button, 'class="rk"')))).toEqual([
      "1位",
      "2位",
      "3位",
    ]);
  });

  it("押すと、その人の結果 ID を渡す（一覧の key も結果 ID で、同じ氏名の人がいても重ならない）。ボタンに焦点が移ったときと、相手が変わった描画のあとだけ、焦点のあるボタンを見える所へ出す処理を呼ぶ", async () => {
    const reveal = vi.fn();
    const focused = { name: "焦点のあるボタン" };
    /** 一覧の中の焦点（無いときは null） */
    let focusInside: object | null = null;
    await withLiveComponents(
      () => import("@/components/admin/result/similarity/SimilarRankList"),
      (module, mountLive) => {
        const onPick = vi.fn();
        const props = list({ onPick });
        const live = mountLive(module.SimilarRankList, props, {
          attach: (tree) => {
            const ol = elementsIn(tree).find((element) => element.type === "ol")!;
            (ol.props.ref as { current: object }).current = {
              querySelector: (selector: string) => (selector === ":focus" ? focusInside : null),
            };
          },
        });
        const rank = () => elementsIn(live.tree()).filter((element) => element.type === "button");
        const keys = elementsIn(live.tree())
          .filter((element) => element.type === "li")
          .map((element) => element.key);
        expect(keys).toEqual(PEOPLE.map((person) => person.resultId));
        click(rank()[2]!);
        expect(onPick.mock.calls).toEqual([["result-3"]]);
        expect(reveal).not.toHaveBeenCalled(); // 描いた直後は、一覧の中に焦点が無い

        const ol = elementsIn(live.tree()).find((element) => element.type === "ol")!;
        (ol.props.onFocus as (event: object) => void)({ target: focused });
        expect(reveal.mock.calls).toEqual([[focused]]);

        // 相手が変わったら、一覧の中の焦点のあるボタンを渡す。境目だけを変えたときと、一覧の中に焦点が無いときは呼ばない
        focusInside = focused;
        live.update({ ...props, partnerId: "result-3" });
        expect(reveal).toHaveBeenCalledTimes(2);
        expect(reveal).toHaveBeenLastCalledWith(focused);
        live.update({ ...props, partnerId: "result-3", limits: { ok: 90, mid: 60 } });
        expect(reveal).toHaveBeenCalledTimes(2);
        focusInside = null;
        live.update({ ...props, partnerId: "result-1" });
        expect(reveal).toHaveBeenCalledTimes(2);
        live.unmount();
      },
      {
        "@/components/admin/result/similarity/reveal-rank-button": () => ({
          revealRankButton: reveal,
        }),
      },
    );
  });
});

describe("（ID なし）見出しの段（11-5 §2.3.13・別表A の後書き）", () => {
  it("ポップアップの上から h2 題 → h3 説明の枠 → h2 左の枠 → h3 ゲージ → h3 スキル別の一致 → h2 右の枠（h1 と、段を飛ばした見出しは無い）", () => {
    const html = [
      render(SimilarityHero, { titleId: "t", onClose: noop }),
      render(SimilarityHowto, {}),
      render(SimilarityControls, { inputs: inputsWith(), onChange: noop }),
      render(PairPanel, {
        traits: TRAITS,
        subject: SUBJECT,
        partner: PARTNER,
        percent: 86,
        others: [],
        inputs: inputsWith(),
        onChange: noop,
      }),
      render(SimilarRankList, list()),
    ].join("");
    expect([...html.matchAll(/<h([1-6])\b[^>]*>(.*?)<\/h\1>/g)].map((m) => [m[1], m[2]])).toEqual([
      ["2", "類似分析"],
      ["3", "類似分析とは"],
      ["2", "波形の重ね合わせ"],
      ["3", "類似度ゲージ"],
      ["3", "スキル別の一致"],
      ["2", "類似が高い順"],
    ]);
  });
});

// ---- 一覧のボタンを見える所へ出す処理

describe("（ID なし）一覧のボタンを見える所へ出す処理（reveal-rank-button.ts・sticky-release.ts。11-5 §2.3.5・§2.3.9）", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("rankButtonScroll: 焦点の枠の外側（ボタンの下 5px）が下の縁に収まっていれば（0.5px までは）0。はみ出していれば、留まりが外れるまでの距離とはみ出しの和を切り上げる", () => {
    const scroll = (buttonBottom: number, release: number) =>
      rankButtonScroll({ buttonBottom, layerBottom: 650, release });
    expect(scroll(600, 300)).toBe(0);
    expect(scroll(645, 300)).toBe(0); // 枠の外側がちょうど縁
    expect(scroll(645.5, 300)).toBe(0);
    expect(scroll(645.75, 300)).toBe(301); // 0.75 はみ出す
    expect(scroll(665.7, 752.3)).toBe(773); // 20.7 はみ出す
    expect(scroll(660, 0)).toBe(15); // 留まっていない（流れている）
  });

  /** 位置の数だけを持つ偽の要素（留まる一覧の枠 .side と、その親 .main、背景の層 dialog、ボタン） */
  function fakePopup(options: {
    readonly focusVisible?: boolean;
    readonly position?: "sticky" | "static";
    readonly buttonBottom: number;
  }) {
    const boxed = (bottom: number) => ({ getBoundingClientRect: () => ({ bottom }) });
    const main = { ...boxed(1400), style: { paddingBottom: "0px", borderBottomWidth: "0px" } };
    const side = {
      ...boxed(740),
      parentElement: main,
      style: { position: options.position ?? "sticky" },
    };
    const layer = { ...boxed(650), scrollTop: 1000 };
    const scrollIntoView = vi.fn();
    const button = {
      ...boxed(options.buttonBottom),
      scrollIntoView,
      matches: (selector: string) =>
        selector === ":focus-visible" && (options.focusVisible ?? true),
      closest: (selector: string) =>
        selector === ".side" ? side : selector === "dialog" ? layer : null,
    };
    const frames: (() => void)[] = [];
    const page = { activeElement: button as object | null };
    vi.stubGlobal("document", page);
    vi.stubGlobal("getComputedStyle", (element: { style: object }) => element.style);
    vi.stubGlobal("requestAnimationFrame", (frame: () => void) => frames.push(frame));
    return {
      button,
      layer,
      scrollIntoView,
      frames,
      page,
      reveal: () => revealRankButton(button as unknown as HTMLElement),
      nextFrame: () => frames.splice(0).forEach((frame) => frame()),
    };
  }

  it("留まった一覧のボタンが下の縁で切れていれば、次のフレームで、留まりが外れる所まで層を動かしてから見せる", () => {
    const popup = fakePopup({ buttonBottom: 665.7 });
    popup.reveal();
    expect(popup.layer.scrollTop).toBe(1000); // まだ動かさない（ブラウザが焦点のために動かしたあとで測る）
    popup.nextFrame();
    expect(popup.scrollIntoView.mock.calls).toEqual([[{ block: "nearest" }]]);
    expect(popup.layer.scrollTop).toBe(1000 + 681); // 留まりが外れるまで 1400 − 740 = 660、はみ出し 20.7
  });

  it("見えていれば、層の位置を変えない。留めない幅（position: static）と、丸ごと上の縁の外にあるときは、留まりの分を動かさず、縁に合わせるだけ", () => {
    const visible = fakePopup({ buttonBottom: 600 });
    visible.reveal();
    visible.nextFrame();
    expect(visible.layer.scrollTop).toBe(1000);

    const narrow = fakePopup({ buttonBottom: 665.7, position: "static" });
    narrow.reveal();
    narrow.nextFrame();
    expect(narrow.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(narrow.layer.scrollTop).toBe(1000);

    // 丸ごと上の縁の外にあるとき（相手が変わって、左の枠が低くなったあと）も、縁に合わせる
    const above = fakePopup({ buttonBottom: -3 });
    above.reveal();
    above.nextFrame();
    expect(above.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(above.layer.scrollTop).toBe(1000);
  });

  it("縁に合わせるだけで見えるようになれば、それ以上は動かさない（合わせたあとの位置で測る）", () => {
    const popup = fakePopup({ buttonBottom: 700 });
    popup.scrollIntoView.mockImplementation(() => {
      popup.button.getBoundingClientRect = () => ({ bottom: 645 });
    });
    popup.reveal();
    popup.nextFrame();
    expect(popup.layer.scrollTop).toBe(1000);
  });

  it("マウスで押したとき（:focus-visible でない）と、次のフレームまでに焦点がほかへ移ったときは、何もしない", () => {
    const mouse = fakePopup({ buttonBottom: 665.7, focusVisible: false });
    mouse.reveal();
    expect(mouse.frames).toEqual([]);

    const moved = fakePopup({ buttonBottom: 665.7 });
    moved.reveal();
    moved.page.activeElement = null;
    moved.nextFrame();
    expect(moved.scrollIntoView).not.toHaveBeenCalled();
    expect(moved.layer.scrollTop).toBe(1000);
  });

  it("stickyReleaseDistance: 親の中身の下端（下の余白と枠を除く）と、要素の下端の差。留まっていなければ 0、親が無ければ 0", () => {
    const distance = (parentBottom: number, bottom: number, padding = "0px", border = "0px") => {
      vi.stubGlobal("getComputedStyle", () => ({
        paddingBottom: padding,
        borderBottomWidth: border,
      }));
      const rect = (value: number) => () => ({ bottom: value });
      return stickyReleaseDistance({
        getBoundingClientRect: rect(bottom),
        parentElement: { getBoundingClientRect: rect(parentBottom) },
      } as unknown as HTMLElement);
    };
    expect(distance(1400, 740)).toBe(660);
    expect(distance(1400, 740, "20px", "1px")).toBe(639);
    expect(distance(1400, 1400)).toBe(0);
    expect(distance(1390, 1400)).toBe(0);
    expect(stickyReleaseDistance({ parentElement: null } as unknown as HTMLElement)).toBe(0);
  });
});
