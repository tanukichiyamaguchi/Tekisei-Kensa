// AI 解説の領域の M7-ai-44 狭い幅（K-22）、M7-ai-50 アクセシビリティと焦点の見た目（K-49・K-50）（11-6 §5.3。§2.1〜§2.5・§2.6.6・
// §2.6.7・§2.13・§2.16・§2.17。採用向けの生成前・生成中・失敗・生成済みと、育成・定着の生成前・不正の表示・生成中・失敗・生成済みと、
// 経年比較の作成中・表示制限・レポート（変化の小さい項目も表示した後を含む）。タブの行は 3 つ。経年比較のタブの 11-7 の状態の axe と
// 焦点の枠は longitudinal-layout-a11y.spec.ts の M7-keinen-47）。育成・定着と経年比較は E2E のサーバの環境変数
// AI_TRAINING_PROMPT_VERSION=training-v1・AI_LONGITUDINAL_PROMPT_VERSION=longitudinal-v1 で有効（e2e.yml。11-6 §3.8）。経年比較の
// 2 回の受験は 11-7 の再受験の流れで用意し、今回の育成・定着を生成済みにしてからレポートを作る（反映の帯と一手の関係も描く）。
// axe は color-contrast も検査し、対象から外すのは押せない状態の表示（axe は disabled の属性の部品を調べない。生成中・生成済みの選べない
// 8 項目の選択欄を含む）と、記号だけの印（育成・定着の案内の「！」の丸 .warn-i）と文字のロゴ「適性検査」だけ（expectAccessibleAdmin）。
// AI 解説の領域は、生成済みの表示や経年比較のレポートで画面より高くなるので、どの状態も、画面の高さを伸ばして、スクロールする領域の下の端の
// 文字まで調べる（expectAccessibleWholeDetail）。
// タブ・生成ボタン・8 項目の選択欄の焦点の枠は管理画面に共通の焦点の枠（11-8 §2.2.6。2px・#3F8DA5・2px 外側。11 総論 8.3 の 19）で、
// 不正の表示の選択欄だけ線の色が #1A3943（K-50。11-6 §2.17 の K-50 の表の 2）、経年比較のスコア比較の切り替えのボタンは参照元の
// kh-app の #2C3540（§2.17）。
// 結果詳細の枠 #rd は画面に固定され、11-6 §2.13 の切り替え（640px・680px・900px・1023px）は画面の幅の @media なので、画面の幅を変えて
// .rd-scroll の中が横に動かないことと領域の中の形を確かめ、375×812 では文書が横に動かないことも確かめる（文書は、管理画面の最小幅
// 1280px を外した PR-7.13a から。11-4 の M7-result-34 と同じ）。
// 位置と幅は実行のときに測る（決め打ちしない。比べるときは ±0.5px）。生成中の表示は、生成の要求を page.route で止めて確かめてから放す。
// マウスで生成ボタンを押したときは、焦点は選んでいるタブに移るが焦点の枠は出ず、画面は動かない（11-6 §2.3.2 の 1.1 版）。焦点を移した
// 後に目次の下へ動かす処理（ResultToc。描いた後の次のフレーム）を待つときは、時間ではなく描画のフレームを待つ（nextFrames）
import AxeBuilder from "@axe-core/playwright";
import type { Browser, Locator, Page } from "@playwright/test";

import {
  activeOutline,
  addReexamChanged,
  aiArea,
  COMMON_FOCUS_RING,
  expect,
  expectAccessibleWholeDetail,
  expectInside,
  expectLongitudinalScreen,
  expectNoHorizontalScroll,
  expectRingInsideScroll,
  expectRingVisibleBelowToc,
  focusByKeyboard,
  holdAiPost,
  linkPrevious,
  loginViaUi,
  longitudinal,
  nextFrames,
  openResultDetail,
  overlaps,
  rectOf,
  resultDetail,
  ringOf,
  seedExam,
  selectTrainingContext,
  submitNamed,
  submitType,
  test,
  TRAINING_CONTEXT_SAMPLE,
  type AdminOrg,
  type Rect,
} from "../support/admin-ui";
import { TRAINING_CONTEXT_KEYS } from "@/lib/masters/training-context";

/** M7-ai-44 の画面の大きさ（11-6 §5.3） */
const NARROW_SIZES = [
  { width: 375, height: 812 },
  { width: 900, height: 900 },
] as const;

/** 生成の失敗を起こす氏名（スタブの不正な JSON。07 §5.4、D07-24） */
const INVALID_JSON_NAME = "__INVALID_JSON__";

/** スクロールする領域を動かして、目次を固定の状態にする */
async function stickToc(page: Page, top = 600): Promise<void> {
  await resultDetail(page).scroll.evaluate((el, y) => el.scrollTo(0, y), top);
  await expect(page.locator("#rsn")).toHaveClass("stuck");
}

/** スクロールする領域を dy だけ動かす */
const scrollBy = (page: Page, dy: number): Promise<void> =>
  resultDetail(page).scroll.evaluate((el, y) => {
    el.scrollTop += y;
  }, dy);

/**
 * 部品の上端を .rd-scroll の上端の 6px 下に置く（部品は固定の目次の下に入り、スクロールする領域の外には出ないので、焦点を移しても
 * ブラウザは領域を動かさない）
 */
async function hideUnderToc(page: Page, target: Locator, label: string): Promise<void> {
  const rd = resultDetail(page);
  await scrollBy(page, (await rectOf(target)).top - ((await rectOf(rd.scroll)).top + 6));
  await expect(page.locator("#rsn")).toHaveClass("stuck");
  const box = await rectOf(target);
  expect(box.top, label).toBeLessThan((await rectOf(rd.toc)).bottom);
  expect(box.top, label).toBeGreaterThanOrEqual((await rectOf(rd.scroll)).top);
}

/** スクロールする領域の位置（scrollTop） */
const scrollTopOf = (page: Page): Promise<number> =>
  resultDetail(page).scroll.evaluate((el) => el.scrollTop);

/** 要素の内容の幅（内側の余白と枠を除く） */
const contentWidth = (locator: Locator): Promise<number> =>
  locator.evaluate((el) => {
    const s = getComputedStyle(el);
    return (
      el.getBoundingClientRect().width -
      parseFloat(s.paddingLeft) -
      parseFloat(s.paddingRight) -
      parseFloat(s.borderLeftWidth) -
      parseFloat(s.borderRightWidth)
    );
  });

/** 要素の幅 */
const widthOf = async (locator: Locator): Promise<number> => {
  const r = await rectOf(locator);
  return r.right - r.left;
};

/**
 * M7-ai-44 の共通の確かめ: .rd-scroll が横に動かない。AI 解説の領域は本文（.rd-body）の幅の中で、領域の中の要素（SVG の中を除く）は
 * 領域の左右の縁の内側にある（採用向けの表示と生成中の最小幅 280px が、375px でパネルの内側の幅を超えても、パネルの右の余白に入るだけで
 * 領域の外に出ない。11-6 §2.1・§2.13）
 */
async function expectAiFits(page: Page, label: string): Promise<void> {
  const scroll = await resultDetail(page).scroll.evaluate((el) => ({
    scroll: el.scrollWidth,
    client: el.clientWidth,
  }));
  expect(scroll.scroll, `.rd-scroll（${label}）`).toBeLessThanOrEqual(scroll.client);
  const ai = await rectOf(aiArea(page).root);
  const body = await rectOf(page.locator("#rd .rd-body"));
  expect(ai.left, `#ai の左端（${label}）`).toBeGreaterThanOrEqual(body.left - 0.5);
  expect(ai.right, `#ai の右端（${label}）`).toBeLessThanOrEqual(body.right + 0.5);
  const outside = await aiArea(page).root.evaluate((root) => {
    const box = root.getBoundingClientRect();
    return Array.from(root.querySelectorAll("*"))
      .filter((child) => (child.parentElement?.closest("svg") ?? null) === null)
      .filter((child) => {
        const r = child.getBoundingClientRect();
        return r.width > 0 && (r.left < box.left - 0.5 || r.right > box.right + 0.5);
      })
      .map((child) => child.getAttribute("class") ?? child.tagName.toLowerCase());
  });
  expect(outside, `領域の外に出た要素（${label}）`).toEqual([]);
}

/**
 * タブの行（3 つ。11-6 §2.13。折り返す横並びで、間 12px）: 各タブの幅と、タブの行の内容の幅・横の間を測り、先頭から順に詰めて、行に
 * 収まらないタブを次の行の先頭へ回したときの行の分け方が、実際の並び（同じ行のタブは上端がそろい、次の行のタブは前のタブの下）と
 * 同じ。375px では折り返し（2 行以上）、900px では 1 行
 */
async function expectTabsWrap(page: Page, width: number, label: string): Promise<void> {
  const ai = aiArea(page);
  const tabs = await ai.tabs.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }),
  );
  expect(tabs, `タブの数（${label}）`).toHaveLength(3);
  const row = await ai.tablist.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      inner:
        el.getBoundingClientRect().width -
        parseFloat(s.paddingLeft) -
        parseFloat(s.paddingRight) -
        parseFloat(s.borderLeftWidth) -
        parseFloat(s.borderRightWidth),
      gap: parseFloat(s.columnGap),
    };
  });
  const expected: number[] = [];
  let line = 0;
  let used = 0;
  for (const [i, tab] of tabs.entries()) {
    const w = tab.right - tab.left;
    if (i > 0 && used + row.gap + w > row.inner + 0.5) {
      line += 1;
      used = w;
    } else {
      used = i === 0 ? w : used + row.gap + w;
    }
    expected.push(line);
  }
  const actual: number[] = [0];
  for (let i = 1; i < tabs.length; i += 1) {
    const prev = tabs[i - 1]!;
    const tab = tabs[i]!;
    if (Math.abs(tab.top - prev.top) <= 0.5) {
      actual.push(actual[i - 1]!);
    } else {
      expect(tab.top, `${i + 1} つ目のタブは前のタブの下の行（${label}）`).toBeGreaterThanOrEqual(
        prev.bottom - 0.5,
      );
      actual.push(actual[i - 1]! + 1);
    }
  }
  expect(actual, `タブの行の分け方（${label}）`).toEqual(expected);
  if (width === 375) {
    expect(actual.at(-1), `タブの折り返し（${label}）`).toBeGreaterThan(0);
  } else {
    expect(actual.at(-1), `タブが 1 行（${label}）`).toBe(0);
  }
}

/** 案内・失敗の枠は幅 700px・最大幅 100%（パネルの内側の幅が 700px より狭いときは枠いっぱい）。採用向けの生成の入口も同じ幅になる */
async function expectFullWidthInPanel(page: Page, target: Locator, label: string): Promise<void> {
  const inner = await contentWidth(aiArea(page).panel("recruitment"));
  const expected = Math.min(700, inner);
  expect(Math.abs((await widthOf(target)) - expected), label).toBeLessThanOrEqual(0.5);
}

test("M7-ai-44 狭い幅（375×812・900×900）: 採用向けの生成前・生成中・失敗・生成済みと育成・定着の生成前で .rd-scroll が横に動かず、領域は本文の幅の中。375 ではタブが折り返し、案内・失敗の枠が枠いっぱい（パネルの内側の幅）、強みと注意点は縦に並ぶ。900 ではタブが 1 行、強みと注意点は横に並ぶ", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(180_000);
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  const failed = submitNamed(adminOrg.organizationId, INVALID_JSON_NAME);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId);
  const ai = aiArea(page);
  const panel = ai.panel("recruitment");
  const forEachSize = async (
    state: string,
    check: (width: number, label: string) => Promise<void>,
  ) => {
    for (const size of NARROW_SIZES) {
      await page.setViewportSize(size);
      const label = `${state}（${size.width}×${size.height}）`;
      await expectAiFits(page, label);
      await check(size.width, label);
    }
  };

  // 採用向けの生成前: 案内と生成の入口がパネルの内側いっぱい（375）・700px（900）
  await forEachSize("採用向けの生成前", async (width, label) => {
    await expectTabsWrap(page, width, label);
    await expectFullWidthInPanel(page, panel.locator(".ai-intro"), `案内の幅（${label}）`);
    await expectFullWidthInPanel(page, panel.locator(".ai-start"), `生成の入口の幅（${label}）`);
  });

  // 育成・定着の生成前: 生成の入口はパネルいっぱい（§2.1）、案内は 700px・最大幅 100%
  await ai.tab("training").click();
  await forEachSize("育成・定着の生成前", async (width, label) => {
    await expectTabsWrap(page, width, label);
    const training = ai.panel("training");
    const inner = await contentWidth(training);
    expect(
      Math.abs((await widthOf(training.locator(".ai-start"))) - inner),
      label,
    ).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs((await widthOf(training.locator(".ai-intro"))) - Math.min(700, inner)),
      label,
    ).toBeLessThanOrEqual(0.5);
  });
  await ai.tab("recruitment").click();

  // 採用向けの生成中（要求を止める）
  const release = await holdAiPost(page, resultId);
  await ai.genButton("recruitment").click();
  await expect(ai.loading).toBeVisible();
  await forEachSize("採用向けの生成中", async () => {
    await expect(ai.loading).toBeVisible();
  });
  release();

  // 採用向けの生成済み: 強みと注意点の箱は 680px 以下で 1 列（別表C の C.4）
  await expect(ai.view).toBeVisible({ timeout: 30_000 });
  await forEachSize("採用向けの生成済み", async (width, label) => {
    const strength = await rectOf(ai.view.locator(".mini.strength"));
    const caution = await rectOf(ai.view.locator(".mini.caution"));
    if (width <= 680) {
      expect(caution.top, `強みの下に注意点（${label}）`).toBeGreaterThanOrEqual(strength.bottom);
      expect(Math.abs(caution.left - strength.left), label).toBeLessThanOrEqual(0.5);
    } else {
      expect(
        Math.abs(caution.top - strength.top),
        `強みと注意点が同じ行（${label}）`,
      ).toBeLessThanOrEqual(0.5);
      expect(caution.left, label).toBeGreaterThan(strength.right);
    }
  });

  // 採用向けの失敗: 失敗の枠は案内と同じく 700px・最大幅 100%
  await page.setViewportSize({ width: 1440, height: 900 });
  await openResultDetail(page, failed.resultId);
  await ai.genButton("recruitment").click();
  await expect(ai.fail).toBeVisible();
  await forEachSize("採用向けの失敗", async (_width, label) => {
    await expectFullWidthInPanel(page, ai.fail, `失敗の枠の幅（${label}）`);
  });
});

/** 8 項目の項目（.ai-ctx-item。画面の並び）の矩形 */
const ctxItemRects = (page: Page): Promise<Rect[]> =>
  aiArea(page)
    .ctx.locator(".ai-ctx-item")
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }),
    );

/**
 * 8 項目の並び（11-6 §2.5.3・§2.13）。perLine は 1 行に並ぶ数（901px 以上は 4、900px 以下は 2）。どの項目も幅がそろい、行の中の項目は
 * 上端がそろい、各行の 1 つ目の左端がそろい、行と行の縦の間は 12px（.ai-ctx-row の中の row-gap と、2 つの .ai-ctx-row の間の gap）、
 * 行の中の横の間は 12px。選択欄は項目の幅いっぱい
 */
async function expectCtxGrid(page: Page, perLine: 2 | 4, label: string): Promise<void> {
  const items = await ctxItemRects(page);
  expect(items, label).toHaveLength(8);
  const width = items[0]!.right - items[0]!.left;
  const lines: Rect[][] = [];
  for (let i = 0; i < items.length; i += perLine) lines.push(items.slice(i, i + perLine));
  for (const [n, line] of lines.entries()) {
    for (const [m, item] of line.entries()) {
      const at = `${label} ${n + 1} 行目の ${m + 1} つ目`;
      expect(Math.abs(item.right - item.left - width), `${at}の幅`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(item.top - line[0]!.top), `${at}の上端`).toBeLessThanOrEqual(0.5);
      if (m > 0) {
        expect(Math.abs(item.left - line[m - 1]!.right - 12), `${at}の横の間`).toBeLessThanOrEqual(
          0.5,
        );
      }
    }
    expect(
      Math.abs(line[0]!.left - items[0]!.left),
      `${label} ${n + 1} 行目の左端`,
    ).toBeLessThanOrEqual(0.5);
    if (n > 0) {
      const above = Math.max(...lines[n - 1]!.map((item) => item.bottom));
      expect(
        Math.abs(line[0]!.top - above - 12),
        `${label} ${n + 1} 行目の上の縦の間`,
      ).toBeLessThanOrEqual(0.5);
    }
  }
  const selects = await aiArea(page).selects.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right };
    }),
  );
  for (const [i, select] of selects.entries()) {
    expect(
      Math.abs(select.left - items[i]!.left),
      `${label} ${i + 1} つ目の選択欄の左端`,
    ).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs(select.right - items[i]!.right),
      `${label} ${i + 1} つ目の選択欄の右端`,
    ).toBeLessThanOrEqual(0.5);
  }
}

test("M7-ai-44 狭い幅の育成・定着（375×812・900×900）: 生成前・生成済みで .rd-scroll が横に動かず、領域は本文の幅の中。生成の入口と 8 項目の箱はパネルの内側いっぱい、案内は 700px・最大幅 100%。8 項目は 1 行に 2 つ（幅がそろい、各行の左端がそろい、縦と横の間 12px。選択欄は項目いっぱい）。生成済みの「◎ 足りている」「△ 欠けている」は 375 で縦に、900 で横に並ぶ", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(120_000);
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId, "?ai=training", "none");
  const ai = aiArea(page);
  const training = ai.panel("training");
  const forEachSize = async (
    state: string,
    check: (width: number, label: string) => Promise<void>,
  ) => {
    for (const size of NARROW_SIZES) {
      await page.setViewportSize(size);
      const label = `${state}（${size.width}×${size.height}）`;
      await expectAiFits(page, label);
      await check(size.width, label);
    }
  };

  // 生成前: 生成の入口（.ai-start--training）と 8 項目の箱はパネルの内側いっぱい（§2.1・§2.5.3）、案内は 700px・最大幅 100%
  await forEachSize("育成・定着の生成前", async (width, label) => {
    await expectTabsWrap(page, width, label);
    const inner = await contentWidth(training);
    expect(
      Math.abs((await widthOf(training.locator(".ai-start"))) - inner),
      `生成の入口の幅（${label}）`,
    ).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs((await widthOf(ai.ctx)) - inner),
      `8 項目の箱の幅（${label}）`,
    ).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs((await widthOf(training.locator(".ai-intro"))) - Math.min(700, inner)),
      `案内の幅（${label}）`,
    ).toBeLessThanOrEqual(0.5);
    await expectCtxGrid(page, 2, label);
  });

  // 生成済み: 足りている・欠けているの箱は 680px 以下で 1 列（別表C の C.5）
  await page.setViewportSize({ width: 1440, height: 900 });
  await selectTrainingContext(page, TRAINING_CONTEXT_SAMPLE);
  await ai.genButton("training").click();
  await expect(ai.trainingView).toBeVisible({ timeout: 30_000 });
  await forEachSize("育成・定着の生成済み", async (width, label) => {
    expect(
      Math.abs((await widthOf(ai.ctx)) - (await contentWidth(training))),
      label,
    ).toBeLessThanOrEqual(0.5);
    await expectCtxGrid(page, 2, label);
    const have = await rectOf(ai.trainingView.locator(".mini.a"));
    const lack = await rectOf(ai.trainingView.locator(".mini.b"));
    if (width <= 680) {
      expect(lack.top, `足りているの下に欠けている（${label}）`).toBeGreaterThanOrEqual(
        have.bottom,
      );
      expect(Math.abs(lack.left - have.left), label).toBeLessThanOrEqual(0.5);
    } else {
      expect(
        Math.abs(lack.top - have.top),
        `足りていると欠けているが同じ行（${label}）`,
      ).toBeLessThanOrEqual(0.5);
      expect(lack.left, label).toBeGreaterThan(have.right);
    }
  });
});

/** 経年比較の見本の氏名（11-7 §5 の前提の見本の値。2 回の受験は同じ氏名） */
const LONGITUDINAL_NAME = "E2E-経年 見本";

/**
 * 経年比較の確認画面を開く（オーナー）: 同じ氏名の 2 回の受験（11-7 の再受験の流れ。性格特性の先頭 3 項目が変わり、レポートの良い変化・
 * 注意したい変化に行が出る）を作り、今回の育成・定着を見本の 8 項目で生成済みにする（画面と同じ API。レポートに反映の帯と一手の関係が
 * 出る。11-6 §2.6.8）。今回の結果の ID を返す
 */
async function openLongitudinalReady(page: Page, org: AdminOrg): Promise<string> {
  const first = submitNamed(org.organizationId, LONGITUDINAL_NAME);
  const second = addReexamChanged(org, first.resultId, LONGITUDINAL_NAME);
  await loginViaUi(page, org.ownerEmail);
  const training = await page.request.post(
    `/api/v1/admin/results/${second.resultId}/ai-analysis/training`,
    { data: { context: TRAINING_CONTEXT_SAMPLE } },
  );
  expect(training.status()).toBe(200);
  await openResultDetail(page, second.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "ready");
  return second.resultId;
}

/**
 * 並びの列の数: columns が 1 なら、どの部品も前の部品の下で左端がそろう。それ以外は、すべて同じ行（上端がそろい、前の部品より右）に
 * columns 個（±0.5px）
 */
async function expectColumns(items: Locator, columns: number, label: string): Promise<void> {
  const rects = await items.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }),
  );
  expect(rects.length, label).toBeGreaterThanOrEqual(2);
  for (const [i, rect] of rects.entries()) {
    if (i === 0) continue;
    const prev = rects[i - 1]!;
    if (columns === 1) {
      expect(rect.top, `${i + 1} つ目は前の下（${label}）`).toBeGreaterThanOrEqual(
        prev.bottom - 0.5,
      );
      expect(Math.abs(rect.left - rects[0]!.left), `左端（${label}）`).toBeLessThanOrEqual(0.5);
    } else {
      expect(Math.abs(rect.top - rects[0]!.top), `上端（${label}）`).toBeLessThanOrEqual(0.5);
      expect(rect.left, `${i + 1} つ目は前の右（${label}）`).toBeGreaterThanOrEqual(
        prev.right - 0.5,
      );
    }
  }
  if (columns !== 1) expect(rects, label).toHaveLength(columns);
}

test("M7-ai-44 経年比較のレポートの狭い幅（375×812・900×900。11-6 §2.6.7 の狭い幅・§2.13）: 変化の小さい項目も表示したレポートで .rd-scroll が横に動かず、領域は本文の幅の中。375（640px 以下）では、カード 3 つ・良い変化と注意したい変化・面談の避けたい聞き方とここまで聞ければ十分・答えの表の行・そのほかの接し方の行が 1 列（接し方の札は幅 76px のまま、答えの表の「→」は隠れる）、切り替えのボタンの高さが 44px 以上、スコア比較の行は 2 段（項目名と数値の下に線）で、目盛りの両脇の列が無い。900 では、それぞれ横に並び（「→」が見える）、スコア比較の行は 1 段（項目名・線・数値）で目盛りの両脇の列がある", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(150_000);
  await openLongitudinalReady(page, adminOrg);
  const lg = longitudinal(page);
  await lg.generate.click();
  await expect(lg.report).toBeVisible({ timeout: 30_000 });
  await lg.toggle.click();
  await expect(lg.compare).toHaveClass("show-flat");

  for (const size of NARROW_SIZES) {
    await page.setViewportSize(size);
    const label = `経年比較のレポート（${size.width}×${size.height}）`;
    const narrow = size.width <= 640;
    await expectAiFits(page, label);
    await expectColumns(lg.report.locator(".chips > .chip"), narrow ? 1 : 3, `カード（${label}）`);
    await expectColumns(lg.report.locator(".np > .np-c"), narrow ? 1 : 2, `良い変化（${label}）`);
    await expectColumns(
      lg.report.locator(".q").first().locator(".q-b > div"),
      narrow ? 1 : 2,
      `避けたい聞き方とここまで聞ければ十分（${label}）`,
    );

    // 答えの表の行（答えの型・「→」・次の一言と理由）
    const answer = lg.report.locator(".fw-r").first();
    const answerType = await rectOf(answer.locator(".fw-if"));
    const answerSay = await rectOf(answer.locator(":scope > div"));
    if (narrow) {
      await expect(answer.locator(".fw-ar"), label).toBeHidden();
      expect(answerSay.top, `答えの型の下に次の一言（${label}）`).toBeGreaterThanOrEqual(
        answerType.bottom - 0.5,
      );
    } else {
      await expect(answer.locator(".fw-ar"), label).toBeVisible();
      expect(answerSay.left, `答えの型の右に次の一言（${label}）`).toBeGreaterThan(
        answerType.right,
      );
    }

    // そのほかの接し方の行（札と、接し方・理由・引用）。札の幅は 76px
    const lever = lg.report.locator(".lev").first();
    const leverLabel = await rectOf(lever.locator(".lb"));
    const leverBody = await rectOf(lever.locator(":scope > div"));
    expect(
      Math.abs(leverLabel.right - leverLabel.left - 76),
      `札の幅（${label}）`,
    ).toBeLessThanOrEqual(0.5);
    if (narrow) {
      expect(leverBody.top, `札の下に接し方（${label}）`).toBeGreaterThanOrEqual(
        leverLabel.bottom - 0.5,
      );
    } else {
      expect(leverBody.left, `札の右に接し方（${label}）`).toBeGreaterThan(leverLabel.right);
    }

    // 切り替えのボタンの高さ（640px 以下は 44px 以上）
    if (narrow) {
      const toggle = await rectOf(lg.toggle);
      expect(
        toggle.bottom - toggle.top,
        `切り替えのボタンの高さ（${label}）`,
      ).toBeGreaterThanOrEqual(44 - 0.5);
    }

    // スコア比較の行（項目名・線・数値）と目盛り（両脇の列）
    const rows = await lg.compare.locator(".row").evaluateAll((els) =>
      els.map((el) => {
        const box = (selector: string) => {
          const r = el.querySelector(selector)!.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        };
        return { nm: box(".nm"), trk: box(".trk"), dl: box(".dl") };
      }),
    );
    expect(rows.length, label).toBeGreaterThan(0);
    for (const [i, row] of rows.entries()) {
      const at = `スコア比較の ${i + 1} 行目（${label}）`;
      if (narrow) {
        expect(row.trk.top, at).toBeGreaterThanOrEqual(
          Math.max(row.nm.bottom, row.dl.bottom) - 0.5,
        );
        expect(row.dl.left, at).toBeGreaterThan(row.nm.left);
        expect(row.dl.top, at).toBeLessThan(row.nm.bottom);
      } else {
        expect(row.trk.left, at).toBeGreaterThanOrEqual(row.nm.right - 0.5);
        expect(row.dl.left, at).toBeGreaterThanOrEqual(row.trk.right - 0.5);
        expect(row.trk.top, at).toBeLessThan(row.nm.bottom);
      }
    }
    const sides = lg.compare.locator(".axis > span");
    expect(await sides.count(), label).toBeGreaterThan(0);
    for (const i of [0, 1]) {
      if (narrow) await expect(sides.nth(i), label).toBeHidden();
      else await expect(sides.nth(i), label).toBeVisible();
    }
  }
});

/**
 * M7-ai-50 の焦点の確かめ: キーボードで焦点を移すと計算された outline が管理画面に共通の焦点の枠で、焦点の枠の外側 4px が .rd-scroll の
 * 縁の内側（11-4 §2.2）
 */
async function expectCommonRing(page: Page, target: Locator, label: string): Promise<void> {
  await focusByKeyboard(target);
  await expect.poll(() => activeOutline(page), { message: label }).toEqual(COMMON_FOCUS_RING);
  await expectRingInsideScroll(page, target, label);
}

/**
 * M7-ai-50（11-6 §5.3。採用向けの分とタブの行）: 採用向けの生成前・生成中・失敗・生成済みで、axe の重大・深刻な違反が無く（タブの行は
 * 3 つ）、タブと生成ボタンの焦点の枠が管理画面に共通の焦点の枠。選んでいるタブの焦点の枠は隣のタブに重ならない（間 12px。§2.17）。
 * 経年比較のタブも選ぶと共通の焦点の枠で、隣の育成・定着のタブに重ならない（経年比較のタブの中身の axe は M7-keinen-47。育成・定着の
 * タブは expectAccessibleTrainingStates）
 */
async function expectAccessibleAiStates(page: Page, org: AdminOrg, size: string): Promise<void> {
  const ai = aiArea(page);
  const { resultId } = submitType(org.organizationId, "conductor");
  const failed = submitNamed(org.organizationId, INVALID_JSON_NAME);
  await loginViaUi(page, org.ownerEmail);
  await openResultDetail(page, resultId);

  // 採用向けの生成前
  await expectAccessibleWholeDetail(page, `採用向けの生成前（${size}）`);
  await expectCommonRing(page, ai.tab("recruitment"), `採用向けのタブ（${size}）`);
  expect(
    overlaps(ringOf(await rectOf(ai.tab("recruitment"))), await rectOf(ai.tab("training"))),
    `採用向けのタブの焦点の枠と隣のタブ（${size}）`,
  ).toBe(false);
  // 経年比較のタブ（3 つ目）: 選んでから焦点を移す（選んでいるタブだけが tabindex 0。§2.2）。選び直して採用向けに戻る
  await ai.tab("longitudinal").click();
  await expectCommonRing(page, ai.tab("longitudinal"), `経年比較のタブ（${size}）`);
  expect(
    overlaps(ringOf(await rectOf(ai.tab("longitudinal"))), await rectOf(ai.tab("training"))),
    `経年比較のタブの焦点の枠と隣のタブ（${size}）`,
  ).toBe(false);
  await ai.tab("recruitment").click();
  await expect(ai.panel("recruitment")).toBeVisible();
  await expectCommonRing(page, ai.genButton("recruitment"), `採用向けの生成ボタン（${size}）`);

  // 採用向けの生成中（要求を止める）
  const release = await holdAiPost(page, resultId);
  await ai.genButton("recruitment").click();
  await expect(ai.loading).toBeVisible();
  await expectAccessibleWholeDetail(page, `採用向けの生成中（${size}）`);
  await expectCommonRing(page, ai.tab("recruitment"), `生成中の採用向けのタブ（${size}）`);
  release();

  // 採用向けの生成済み（タブの行の下の端にカードの影のすそがかかる。§2.17）
  await expect(ai.view).toBeVisible({ timeout: 30_000 });
  await expectAccessibleWholeDetail(page, `採用向けの生成済み（${size}）`);
  await expectCommonRing(page, ai.tab("recruitment"), `生成済みの採用向けのタブ（${size}）`);

  // 採用向けの失敗
  await openResultDetail(page, failed.resultId);
  await ai.genButton("recruitment").click();
  await expect(ai.fail).toBeVisible();
  await expectAccessibleWholeDetail(page, `採用向けの失敗（${size}）`);
  await expectCommonRing(page, ai.genButton("recruitment"), `失敗のあとの生成ボタン（${size}）`);
  await expectCommonRing(page, ai.tab("recruitment"), `失敗のあとの採用向けのタブ（${size}）`);
}

test("M7-ai-50 1440×900: 採用向けの生成前・生成中・失敗・生成済みで axe の重大・深刻な違反が無く（画面の高さを伸ばして下の端の文字まで調べる）、キーボードでタブと生成ボタンに焦点を移すと管理画面に共通の焦点の枠（2px・#3F8DA5・2px 外側）が .rd-scroll の縁の内側に出る", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(180_000);
  await expectAccessibleAiStates(page, adminOrg, "1440×900");
});

test("M7-ai-50 390×844: 採用向けの生成前・生成中・失敗・生成済みで axe の重大・深刻な違反が無く（画面の高さを伸ばして下の端の文字まで調べる）、キーボードでタブと生成ボタンに焦点を移すと管理画面に共通の焦点の枠が .rd-scroll の縁の内側に出る", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessibleAiStates(page, adminOrg, "390×844");
});

test("M7-ai-50 焦点と留まった目次（1440×900）: 目次が固定の状態で、目次の下に入った生成ボタンと採用向けのタブへキーボードで焦点を戻すと、焦点の枠の外側 4px が固定の目次の下端より下で .rd-scroll の縁の内側に出る。タブが目次の下に入った状態で生成ボタンを Enter で押すと、焦点は選んでいるタブに移って目次の下に出て（body に落ちない）、生成が終わった後もタブにある", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId);
  const ai = aiArea(page);
  const tab = ai.tab("recruitment");
  const gen = ai.genButton("recruitment");
  const activeTag = () => page.evaluate(() => document.activeElement?.tagName ?? "");

  // 生成ボタン: 次の部品（新しいレイアウトの最初の部品）に焦点を置き、生成ボタンを目次の下に入れてから Shift+Tab で戻る
  await focusByKeyboard(gen);
  await page.keyboard.press("Tab");
  await expect(gen).not.toBeFocused();
  await stickToc(page);
  await hideUnderToc(page, gen, "目次の下に入れた生成ボタン");
  await page.keyboard.press("Shift+Tab");
  await expect(gen).toBeFocused();
  await expect.poll(() => activeOutline(page)).toEqual(COMMON_FOCUS_RING);
  await expectRingVisibleBelowToc(page, gen, "目次の下から戻した生成ボタン");

  // 選んでいるタブ: タブを目次の下に入れてから、生成ボタンから Shift+Tab で戻る
  await hideUnderToc(page, tab, "目次の下に入れた採用向けのタブ");
  await page.keyboard.press("Shift+Tab");
  await expect(tab).toBeFocused();
  await expect.poll(() => activeOutline(page)).toEqual(COMMON_FOCUS_RING);
  await expectRingVisibleBelowToc(page, tab, "目次の下から戻した採用向けのタブ");

  // タブが目次の下に入った状態で、キーボードで生成ボタンを押す。押した生成ボタンは消え、焦点は選んでいるタブに移って目次の下に出る
  await page.keyboard.press("Tab");
  await expect(gen).toBeFocused();
  await hideUnderToc(page, tab, "生成の前に目次の下に入れた採用向けのタブ");
  const release = await holdAiPost(page, resultId);
  await page.keyboard.press("Enter");
  await expect(ai.loading).toBeVisible();
  await expect(tab).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
  await expect.poll(() => activeOutline(page)).toEqual(COMMON_FOCUS_RING);
  await expectRingVisibleBelowToc(page, tab, "生成を始めたあとの採用向けのタブ");
  release();
  await expect(ai.view).toBeVisible({ timeout: 30_000 });
  await expect(tab).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
});

test("M7-ai-50 焦点（マウス。1440×900）: 目次が固定の状態で採用向けのタブが目次の下に入っていても、生成ボタンをマウスで押すと、焦点は選んでいるタブに移るが焦点の枠は出ず（:focus-visible でない）、スクロールする領域は動かない（11-6 §2.3.2）。生成が終わった後も焦点はタブにある", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId);
  const ai = aiArea(page);
  const rd = resultDetail(page);
  const tab = ai.tab("recruitment");
  const gen = ai.genButton("recruitment");
  const activeInfo = () =>
    page.evaluate(() => ({
      id: document.activeElement?.id ?? "",
      focusVisible: document.activeElement?.matches(":focus-visible") ?? false,
    }));

  await stickToc(page, 400);
  await hideUnderToc(page, tab, "目次の下に入れた採用向けのタブ");
  // 生成ボタンは目次の下端より下で、スクロールする領域の中に見えている（座標で押す。Playwright の自動のスクロールを通さない）
  const box = await rectOf(gen);
  expect(box.top).toBeGreaterThanOrEqual((await rectOf(rd.toc)).bottom);
  expect(box.bottom).toBeLessThanOrEqual((await rectOf(rd.scroll)).bottom);
  const release = await holdAiPost(page, resultId);
  const before = await scrollTopOf(page);
  await page.mouse.click((box.left + box.right) / 2, (box.top + box.bottom) / 2);
  await expect(ai.loading).toBeVisible();
  await expect(tab).toBeFocused();
  // 目次の下へ動かす処理（描いた後の次のフレーム）の後まで待ってから位置を比べる
  await nextFrames(page);
  expect(await activeInfo()).toEqual({ id: "ai-tab-recruitment", focusVisible: false });
  expect(Math.abs((await scrollTopOf(page)) - before)).toBeLessThanOrEqual(1);
  release();
  await expect(ai.view).toBeVisible({ timeout: 30_000 });
  expect(await activeInfo()).toEqual({ id: "ai-tab-recruitment", focusVisible: false });
});

/** 不正の表示の選択欄の焦点の枠（K-50。11-6 §2.17 の K-50 の表の 2。#1A3943 の 2px を 2px 外側） */
const INVALID_FOCUS_RING = { ...COMMON_FOCUS_RING, color: "rgb(26, 57, 67)" } as const;

/**
 * 8 項目の選択欄の焦点の枠（11-6 §2.5.3・§2.17）: キーボードで欄（keys。既定はすべて）に焦点を移すと、計算された outline が ring
 * （管理画面に共通の焦点の枠か、不正の表示の #1A3943）で、焦点の枠の外側 4px が .rd-scroll の縁と 8 項目の箱の内側にあり、ほかの
 * 選択欄に重ならない（左右の間と下の行までは 12px。§2.17 の焦点の枠の形）
 */
async function expectSelectRings(
  page: Page,
  ring: typeof COMMON_FOCUS_RING | typeof INVALID_FOCUS_RING,
  label: string,
  keys: readonly string[] = TRAINING_CONTEXT_KEYS,
): Promise<void> {
  const ai = aiArea(page);
  for (const [i, key] of TRAINING_CONTEXT_KEYS.entries()) {
    if (!keys.includes(key)) continue;
    const select = ai.select(key);
    const at = `${label} ${key}`;
    await focusByKeyboard(select);
    await expect.poll(() => activeOutline(page), { message: at }).toEqual(ring);
    await expectRingInsideScroll(page, select, at);
    const own = ringOf(await rectOf(select));
    expectInside(own, await rectOf(ai.ctx), `${at} の焦点の枠と 8 項目の箱`);
    const others = await ai.selects.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }),
    );
    for (const [j, other] of others.entries()) {
      if (j !== i)
        expect(overlaps(own, other), `${at} の焦点の枠と ${j + 1} つ目の選択欄`).toBe(false);
    }
  }
}

/**
 * 育成・定着のパネルの見出しの段（11-6 §2.5.3・§2.5.5 の 1.2 版）: パネルの中の見出しが、ページの見出しの並びで前の見出しから 2 段
 * 以上下がらない（axe の heading-order。best-practice の規則で、expectAccessibleAdmin の wcag2a・wcag2aa の対象外なので、パネルに
 * 絞って別に調べる。前の見出しはページ全体の並びで決まる）。生成済みは案内（h2）が隠れるので、8 項目の見出しが結果の見出し h1 の
 * 次に来る
 */
async function expectTrainingHeadingOrder(page: Page, label: string): Promise<void> {
  const result = await new AxeBuilder({ page })
    .include("#ai-panel-training")
    .withRules(["heading-order"])
    .analyze();
  expect(
    result.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`)),
    label,
  ).toEqual([]);
}

/**
 * M7-ai-50（11-6 §5.3。育成・定着の分）: 生成前・不正の表示（何も選ばずにキーボードで押す）・生成中・生成済み・失敗で、axe の重大・
 * 深刻な違反が無い（color-contrast を含む）。生成前と生成済みで、パネルの見出しの段が前の見出しから飛ばない（axe の heading-order）。
 * タブ・生成ボタン・8 項目の選択欄の焦点の枠は管理画面に共通の焦点の枠で、不正の表示の選択欄は #1A3943。キーボードで押した生成ボタンが
 * 消えるときも焦点は body に落ちない（未選択があれば最初の未選択の欄、生成を始めれば育成・定着のタブ）。perLine は 8 項目が 1 行に
 * 並ぶ数（1440 は 4、390 は 2）
 */
async function expectAccessibleTrainingStates(
  page: Page,
  org: AdminOrg,
  size: string,
  perLine: 2 | 4,
): Promise<void> {
  const ai = aiArea(page);
  const gen = ai.genButton("training");
  const activeTag = () => page.evaluate(() => document.activeElement?.tagName ?? "");
  const { resultId } = submitType(org.organizationId, "conductor");
  const failed = submitNamed(org.organizationId, INVALID_JSON_NAME);
  await loginViaUi(page, org.ownerEmail);
  await openResultDetail(page, resultId, "?ai=training", "none");

  // 生成前（8 項目は未選択。未選択の表示の文字は #657486）
  await expectCtxGrid(page, perLine, `8 項目の並び（${size}）`);
  await expectAccessibleWholeDetail(page, `育成・定着の生成前（${size}）`);
  await expectTrainingHeadingOrder(page, `育成・定着の生成前の見出しの段（${size}）`);
  await expectCommonRing(page, ai.tab("training"), `育成・定着のタブ（${size}）`);
  for (const neighbor of ["recruitment", "longitudinal"] as const) {
    expect(
      overlaps(ringOf(await rectOf(ai.tab("training"))), await rectOf(ai.tab(neighbor))),
      `育成・定着のタブの焦点の枠と隣のタブ（${neighbor}。${size}）`,
    ).toBe(false);
  }
  await expectSelectRings(page, COMMON_FOCUS_RING, `生成前の選択欄（${size}）`);
  await expectCommonRing(page, gen, `育成・定着の生成ボタン（${size}）`);

  // 不正の表示: 何も選ばずにキーボードで押すと、8 つとも不正の表示で、焦点は勤続年数の欄（:focus-visible。線は #1A3943）
  await page.keyboard.press("Enter");
  await expect(ai.select("tenure")).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
  await expect.poll(() => activeOutline(page)).toEqual(INVALID_FOCUS_RING);
  await expectRingInsideScroll(page, ai.select("tenure"), `焦点を移した勤続年数の欄（${size}）`);
  for (const key of TRAINING_CONTEXT_KEYS) {
    await expect(ai.select(key), `${size} ${key}`).toHaveAttribute("aria-invalid", "true");
  }
  await expectAccessibleWholeDetail(page, `育成・定着の不正の表示（${size}）`);
  await expectSelectRings(page, INVALID_FOCUS_RING, `不正の表示の選択欄（${size}）`);

  // 生成中（8 つ選んで、キーボードで押す。要求を止める）: 押した生成ボタンは消え、焦点は育成・定着のタブ。8 項目は選べない
  await selectTrainingContext(page, TRAINING_CONTEXT_SAMPLE);
  for (const key of TRAINING_CONTEXT_KEYS) {
    await expect(ai.select(key), `${size} ${key}`).not.toHaveAttribute("aria-invalid");
  }
  const release = await holdAiPost(page, resultId, "training");
  await focusByKeyboard(gen);
  await page.keyboard.press("Enter");
  await expect(ai.loadingIn("training")).toBeVisible();
  await expect(ai.tab("training")).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
  await expect.poll(() => activeOutline(page)).toEqual(COMMON_FOCUS_RING);
  for (const key of TRAINING_CONTEXT_KEYS) {
    await expect(ai.select(key), `${size} ${key}`).toBeDisabled();
  }
  await expectAccessibleWholeDetail(page, `育成・定着の生成中（${size}）`);
  release();

  // 生成済み（8 項目は保存した値で選べない。焦点はタブのまま）
  await expect(ai.trainingView).toBeVisible({ timeout: 30_000 });
  await expect(ai.tab("training")).toBeFocused();
  await expectAccessibleWholeDetail(page, `育成・定着の生成済み（${size}）`);
  await expectTrainingHeadingOrder(page, `育成・定着の生成済みの見出しの段（${size}）`);
  await expectCommonRing(page, ai.tab("training"), `生成済みの育成・定着のタブ（${size}）`);

  // 失敗（8 項目は選んだ値のまま選べる）
  await openResultDetail(page, failed.resultId, "?ai=training", "none");
  await selectTrainingContext(page, TRAINING_CONTEXT_SAMPLE);
  await gen.click();
  await expect(ai.failIn("training")).toBeVisible();
  await expectAccessibleWholeDetail(page, `育成・定着の失敗（${size}）`);
  await expectCommonRing(page, gen, `失敗のあとの育成・定着の生成ボタン（${size}）`);
  await expectSelectRings(page, COMMON_FOCUS_RING, `失敗のあとの選択欄（${size}）`, [
    "tenure",
    "concern",
  ]);
}

test("M7-ai-50 育成・定着 1440×900: 8 項目は 1 行に 4 つ。生成前・不正の表示・生成中・生成済み・失敗で axe の重大・深刻な違反が無く（画面の高さを伸ばして下の端の文字まで調べる）、生成前と生成済みでパネルの見出しの段が前の見出しから飛ばず（axe の heading-order）、キーボードでタブ・生成ボタン・8 項目の選択欄に焦点を移すと管理画面に共通の焦点の枠（不正の表示の選択欄は #1A3943）が .rd-scroll の縁と 8 項目の箱の内側に出て、ほかの選択欄に重ならない。押した生成ボタンが消えても焦点は body に落ちない", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(180_000);
  await expectAccessibleTrainingStates(page, adminOrg, "1440×900", 4);
});

test("M7-ai-50 育成・定着 390×844: 8 項目は 1 行に 2 つ。生成前・不正の表示・生成中・生成済み・失敗で axe の重大・深刻な違反が無く（画面の高さを伸ばして下の端の文字まで調べる）、生成前と生成済みでパネルの見出しの段が前の見出しから飛ばず（axe の heading-order）、キーボードでタブ・生成ボタン・8 項目の選択欄に焦点を移すと管理画面に共通の焦点の枠（不正の表示の選択欄は #1A3943）が .rd-scroll の縁と 8 項目の箱の内側に出て、ほかの選択欄に重ならない。押した生成ボタンが消えても焦点は body に落ちない", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessibleTrainingStates(page, adminOrg, "390×844", 2);
});

test("M7-ai-50 育成・定着の焦点と留まった目次（1440×900）: 何も選ばずに、勤続年数の欄が固定の目次の下に入った状態でキーボードで生成ボタンを押すと、焦点は勤続年数の欄に移って :focus-visible になり（body に落ちない）、不正の表示の焦点の枠（#1A3943）の外側 4px が目次の下端より下で .rd-scroll の縁の内側に出る。8 つ選んで、育成・定着のタブが目次の下に入った状態でキーボードで押すと、焦点はタブに移って目次の下に出て、生成が終わった後もタブにある", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId, "?ai=training", "none");
  const ai = aiArea(page);
  const rd = resultDetail(page);
  const tab = ai.tab("training");
  const gen = ai.genButton("training");
  const tenure = ai.select("tenure");
  const activeTag = () => page.evaluate(() => document.activeElement?.tagName ?? "");

  // 勤続年数の欄を目次の下に入れる（生成ボタンは目次の下端より下で、スクロールする領域の中に見えている）
  await focusByKeyboard(gen);
  await stickToc(page);
  await hideUnderToc(page, tenure, "目次の下に入れた勤続年数の欄");
  const box = await rectOf(gen);
  expect(box.top).toBeGreaterThanOrEqual((await rectOf(rd.toc)).bottom);
  expect(box.bottom).toBeLessThanOrEqual((await rectOf(rd.scroll)).bottom);
  await expect(gen).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(tenure).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
  await expect(tenure).toHaveAttribute("aria-invalid", "true");
  await expect.poll(() => activeOutline(page)).toEqual(INVALID_FOCUS_RING);
  await expectRingVisibleBelowToc(page, tenure, "不正の表示で焦点を移した勤続年数の欄");

  // 8 つ選び、育成・定着のタブを目次の下に入れてから、キーボードで生成ボタンを押す
  await selectTrainingContext(page, TRAINING_CONTEXT_SAMPLE);
  await focusByKeyboard(gen);
  await hideUnderToc(page, tab, "生成の前に目次の下に入れた育成・定着のタブ");
  const release = await holdAiPost(page, resultId, "training");
  await page.keyboard.press("Enter");
  await expect(ai.loadingIn("training")).toBeVisible();
  await expect(tab).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
  await expect.poll(() => activeOutline(page)).toEqual(COMMON_FOCUS_RING);
  await expectRingVisibleBelowToc(page, tab, "生成を始めたあとの育成・定着のタブ");
  release();
  await expect(ai.trainingView).toBeVisible({ timeout: 30_000 });
  await expect(tab).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
});

test("M7-ai-50 育成・定着の焦点（マウス。1440×900）: 何も選ばずにマウスで押すと、焦点は最初の未選択の欄（勤続年数）に移る（body に落ちない）。8 つ選んで、目次が固定の状態で育成・定着のタブが目次の下に入っていても、生成ボタンをマウスで押すと、焦点はタブに移るが焦点の枠は出ず（:focus-visible でない）、スクロールする領域は動かない。生成が終わった後も焦点はタブにある", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId, "?ai=training", "none");
  const ai = aiArea(page);
  const rd = resultDetail(page);
  const tab = ai.tab("training");
  const gen = ai.genButton("training");
  const activeInfo = () =>
    page.evaluate(() => ({
      id: document.activeElement?.id ?? "",
      focusVisible: document.activeElement?.matches(":focus-visible") ?? false,
    }));

  await gen.click();
  await expect(ai.select("tenure")).toBeFocused();
  await expect(ai.select("tenure")).toHaveAttribute("aria-invalid", "true");

  await selectTrainingContext(page, TRAINING_CONTEXT_SAMPLE);
  await stickToc(page, 400);
  await hideUnderToc(page, tab, "目次の下に入れた育成・定着のタブ");
  // 生成ボタンは目次の下端より下で、スクロールする領域の中に見えている（座標で押す。Playwright の自動のスクロールを通さない）
  const box = await rectOf(gen);
  expect(box.top).toBeGreaterThanOrEqual((await rectOf(rd.toc)).bottom);
  expect(box.bottom).toBeLessThanOrEqual((await rectOf(rd.scroll)).bottom);
  const release = await holdAiPost(page, resultId, "training");
  const before = await scrollTopOf(page);
  await page.mouse.click((box.left + box.right) / 2, (box.top + box.bottom) / 2);
  await expect(ai.loadingIn("training")).toBeVisible();
  await expect(tab).toBeFocused();
  // 目次の下へ動かす処理（描いた後の次のフレーム）の後まで待ってから位置を比べる
  await nextFrames(page);
  expect(await activeInfo()).toEqual({ id: "ai-tab-training", focusVisible: false });
  expect(Math.abs((await scrollTopOf(page)) - before)).toBeLessThanOrEqual(1);
  release();
  await expect(ai.trainingView).toBeVisible({ timeout: 30_000 });
  expect(await activeInfo()).toEqual({ id: "ai-tab-training", focusVisible: false });
});

/** 参照元の kh-app の焦点の枠（経年比較のスコア比較の切り替えのボタン。11-6 §2.17・別表C の C.6。#2C3540 の 2px を 2px 外側） */
const KH_FOCUS_RING = {
  focusVisible: true,
  style: "solid",
  color: "rgb(44, 53, 64)",
  width: "2px",
  offset: "2px",
} as const;

/** キーボードで焦点を移すと、計算された outline が参照元の kh-app の焦点の枠で、焦点の枠の外側 4px が .rd-scroll の縁の内側（11-4 §2.2） */
async function expectKhRing(page: Page, target: Locator, label: string): Promise<void> {
  await focusByKeyboard(target);
  await expect.poll(() => activeOutline(page), { message: label }).toEqual(KH_FOCUS_RING);
  await expectRingInsideScroll(page, target, label);
}

/**
 * M7-ai-50（11-6 §5.3。経年比較の分。D49）: 作成中・表示制限・レポート（初めと、変化の小さい項目も表示した後）で axe の重大・深刻な違反が
 * 無い（color-contrast を含む。対象から外すのは expectAccessibleAdmin の押せない状態の表示・「！」の丸・ロゴだけ）。キーボードで作成の
 * ボタンを押すと焦点は作成中の見出し（body に落ちない）。スコア比較の切り替えのボタンの焦点の枠は #2C3540。表示制限（前回が既存スタッフの
 * 求職者の受験。11-7 §2.3 の状態 1）は、オーナーでない管理者の別のブラウザのコンテキストで確かめる
 */
async function expectAccessibleLongitudinalStates(
  page: Page,
  browser: Browser,
  org: AdminOrg,
  size: { readonly width: number; readonly height: number },
): Promise<void> {
  const at = `${size.width}×${size.height}`;
  const lg = longitudinal(page);
  const hidden = submitNamed(org.organizationId, LONGITUDINAL_NAME);
  linkPrevious(org, hidden.resultId, seedExam(org, 9).resultId);
  await page.setViewportSize(size);
  const resultId = await openLongitudinalReady(page, org);

  // 作成中（要求を止める）: キーボードで作成のボタンを押すと、押したボタンは消え、焦点は作成中の見出し
  const release = await holdAiPost(page, resultId, "longitudinal");
  await focusByKeyboard(lg.generate);
  await page.keyboard.press("Enter");
  await expectLongitudinalScreen(page, "generating");
  await expect(lg.generating.locator("h2")).toBeFocused();
  await expectAccessibleWholeDetail(page, `経年比較の作成中（${at}）`);
  release();

  // レポート（初め。変化の小さい項目は隠れている）: 切り替えのボタンの焦点の枠（§2.17）
  await expect(lg.report).toBeVisible({ timeout: 30_000 });
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "false");
  await expectAccessibleWholeDetail(page, `経年比較のレポート（${at}）`);
  await expectKhRing(page, lg.toggle, `スコア比較の切り替えのボタン（${at}）`);

  // レポート（変化の小さい項目も表示した後。焦点のある切り替えのボタンをキーボードで押す）
  await page.keyboard.press("Enter");
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "true");
  await expect(lg.compare).toHaveClass("show-flat");
  await expectAccessibleWholeDetail(page, `経年比較のレポート（変化の小さい項目も表示。${at}）`);
  await expectKhRing(page, lg.toggle, `変化の小さい項目も表示した後の切り替えのボタン（${at}）`);

  // 表示制限（オーナーでない管理者。11-6 §2.6.5・§2.6.6）
  const adminContext = await browser.newContext({ viewport: size });
  const admin = await adminContext.newPage();
  await loginViaUi(admin, org.adminEmail);
  await openResultDetail(admin, hidden.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(admin, "hidden");
  await expectAccessibleWholeDetail(admin, `経年比較の表示制限（${at}）`);
  await adminContext.close();
}

test("M7-ai-50 経年比較 1440×900: 作成中・表示制限・レポート（初めと、変化の小さい項目も表示した後）で axe の重大・深刻な違反が無い（color-contrast を含む。画面の高さを伸ばして下の端の文字まで調べる）。キーボードで作成のボタンを押すと焦点は作成中の見出し（body に落ちない）。スコア比較の切り替えのボタンの焦点の枠は #2C3540（2px・2px 外側）で、.rd-scroll の縁の内側に出る", async ({
  page,
  browser,
  adminOrg,
}) => {
  test.setTimeout(180_000);
  await expectAccessibleLongitudinalStates(page, browser, adminOrg, { width: 1440, height: 900 });
});

test("M7-ai-50 経年比較 390×844: 作成中・表示制限・レポート（初めと、変化の小さい項目も表示した後）で axe の重大・深刻な違反が無い（color-contrast を含む。画面の高さを伸ばして下の端の文字まで調べる）。キーボードで作成のボタンを押すと焦点は作成中の見出し（body に落ちない）。スコア比較の切り替えのボタンの焦点の枠は #2C3540 で、.rd-scroll の縁の内側に出る", async ({
  page,
  browser,
  adminOrg,
}) => {
  test.setTimeout(180_000);
  await expectAccessibleLongitudinalStates(page, browser, adminOrg, { width: 390, height: 844 });
});

test.describe("ページ全体の狭い幅（375×812）", () => {
  test("M7-ai-44 375×812: 文書が横に動かない（採用向けの生成前と生成済み）", async ({
    page,
    adminOrg,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const { resultId } = submitType(adminOrg.organizationId, "conductor");
    await loginViaUi(page, adminOrg.ownerEmail);
    await openResultDetail(page, resultId);
    await expectNoHorizontalScroll(page, "採用向けの生成前（375×812）");
    await aiArea(page).genButton("recruitment").click();
    await expect(aiArea(page).view).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page, "採用向けの生成済み（375×812）");
  });

  test("M7-ai-44 375×812: 文書が横に動かない（経年比較のレポート）", async ({ page, adminOrg }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openLongitudinalReady(page, adminOrg);
    const lg = longitudinal(page);
    await lg.generate.click();
    await expect(lg.report).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page, "経年比較のレポート（375×812）");
  });
});
