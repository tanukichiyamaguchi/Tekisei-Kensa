// お知らせのアイコン（components/admin/announcements/announcement-icons.tsx。11-8 §2.8.6・§3.15。K-05。ID なし）。renderToStaticMarkup で描いた
// HTML で確かめる。
// - 新しい 2 つ（TargetIcon・HandshakeIcon）の形（円・path の値と並び）が、§2.8.6 の「新しい 2 つの形」の文と同じこと
// - svg の属性が §2.8.6 の文のとおりで、11-6 の線のアイコン（ai-icons.tsx の UserIcon ほか）とクラスのほかは同じこと。読み上げず、クラス・style・
//   title は無いこと
// - §2.8.6 の表（どのお知らせのどの項目が、どの部品か）が、文言の定数の icon の並びと合い、使う部品がどれも名前で出ていること
// 大きさと色（19px・お知らせごとの主の色）は CSS のテスト（announcement-css.test.ts）、部品の中の置き方はお知らせの部品のテストで確かめる
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import * as announcementIcons from "@/components/admin/announcements/announcement-icons";
import * as aiIcons from "@/components/admin/result/ai/ai-icons";
import { ANNOUNCEMENTS, type AnnouncementIcon } from "@/lib/presentation/announcements";

const SPEC = readFileSync(
  fileURLToPath(
    new URL(
      "../../../docs/基本設計/11_参照元の更新/11-8_管理画面の枠・アカウント・お知らせ.md",
      import.meta.url,
    ),
  ),
  "utf8",
);
/** §2.8.6 */
const SECTION = (() => {
  const from = SPEC.indexOf("\n#### 2.8.6 ");
  const to = SPEC.indexOf("\n#### 2.8.7 ", from);
  if (from < 0 || to < 0) throw new Error("§2.8.6 が見つからない");
  return SPEC.slice(from, to);
})();

const render = (component: ComponentType): string => renderToStaticMarkup(createElement(component));
const openTag = (svg: string): string => svg.slice(0, svg.indexOf(">") + 1);

/** §2.8.6 の「新しい 2 つの形」の 1 行（「円 (12, 12) 半径 9、…」「path `…`、…」）を、svg の中の HTML にする */
function shapesOf(name: string): string {
  const line = new RegExp(`^  - \`${name}\`: (.+)。$`, "m").exec(SECTION)?.[1];
  if (line === undefined) throw new Error(`§2.8.6 に形が無い: ${name}`);
  return line
    .split("、")
    .map((part) => {
      const path = /^path `([^`]+)`$/.exec(part);
      if (path) return `<path d="${path[1]}"></path>`;
      const circle = /^円 \((\d+), (\d+)\) 半径 (\d+)$/.exec(part);
      if (circle === null) throw new Error(`読めない形: ${part}`);
      return `<circle cx="${circle[1]}" cy="${circle[2]}" r="${circle[3]}"></circle>`;
    })
    .join("");
}

/** §2.8.6 の線のアイコンの属性（viewBox・幅と高さ・読み上げない・塗りなし・文字の色の線・太さ 2・端と角は丸） */
const LINE_ICON =
  '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';

describe("（ID なし）お知らせのアイコン（11-8 §2.8.6）", () => {
  it("足すのは TargetIcon（円 3 つ）と HandshakeIcon（path 4 つ）の 2 つだけで、形の値と並びが §2.8.6 の文と同じ。属性も文のとおりで、クラス・style・title は無い", () => {
    expect(SECTION).toContain(
      '足す 2 つは 11-6 の線のアイコンと同じく `viewBox="0 0 24 24"`・塗りなし・線 `currentColor`・線の太さ 2・端と角は丸・`width="1em" height="1em"`・`aria-hidden="true"`。',
    );
    expect(Object.keys(announcementIcons).sort()).toEqual(["HandshakeIcon", "TargetIcon"]);
    for (const [name, component, count] of [
      ["TargetIcon", announcementIcons.TargetIcon, 3],
      ["HandshakeIcon", announcementIcons.HandshakeIcon, 4],
    ] as const) {
      const html = render(component);
      expect(html, name).toBe(`${LINE_ICON}${shapesOf(name)}</svg>`);
      expect(html.match(/<(?:circle|path) /g), name).toHaveLength(count);
    }
  });

  it("svg の属性は、クラスのほかは 11-6 の線のアイコン（人・吹き出し・芽）と同じ", () => {
    for (const component of [aiIcons.UserIcon, aiIcons.ChatIcon, aiIcons.SproutIcon]) {
      const tag = openTag(render(component));
      expect(tag).toMatch(/ class="ai-ico[^"]*"/);
      expect(tag.replace(/ class="[^"]*"/, "")).toBe(LINE_ICON);
    }
  });

  it("§2.8.6 の表の、お知らせ A・D の項目のアイコンの部品が、文言の定数の icon の並びと合う（人 UserIcon・吹き出し ChatIcon・芽 SproutIcon は 11-6、的 TargetIcon・握手 HandshakeIcon は新しい部品）。使い方の文の星は 11-6 の SparkIcon", () => {
    const names: Readonly<Record<AnnouncementIcon, string>> = {
      user: "`UserIcon`（11-6）",
      chat: "`ChatIcon`（11-6）",
      sprout: "`SproutIcon`（11-6）",
      target: "`TargetIcon`（新）",
      handshake: "`HandshakeIcon`（新）",
    };
    const rows = [...SECTION.matchAll(/^\| ([AD]|A・D) \| (.+?) \| .+? \| (.+?) \| .+ \|$/gm)].map(
      (m) => m.slice(1, 4),
    );
    const itemsOf = (letter: string, key: "ai_recruitment" | "ai_training") =>
      ANNOUNCEMENTS[key].items.map(({ icon }, i) => [
        letter,
        `項目 ${i + 1}`,
        icon === null ? "なし" : names[icon],
      ]);
    expect(rows).toEqual([
      ...itemsOf("A", "ai_recruitment"),
      ...itemsOf("D", "ai_training"),
      ["A・D", "使い方の文の「✦」", "`SparkIcon`（11-6）"],
    ]);
    for (const [, , component = ""] of rows) {
      const [, name = "", source] = /^`(\w+)`（(11-6|新)）$/.exec(component) ?? [];
      const module: Readonly<Record<string, unknown>> =
        source === "新" ? announcementIcons : aiIcons;
      expect(module[name], component).toBeTypeOf("function");
    }
  });
});
