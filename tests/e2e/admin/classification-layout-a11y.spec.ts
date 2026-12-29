// M7-zaiseki-48 アクセシビリティと焦点の見た目（K-49・K-50）、M7-zaiseki-43 狭い幅（K-22）の組織内分類の分（11-3 §5.3。§2.10・
// §2.12・§2.19・§2.22）。11 総論 8.5 の組織内分類の 2 件（キャラクターのパネルの本文 div.bd の焦点の枠と、axe の
// scrollable-region-focusable）もここで確かめる。axe は color-contrast も検査し、対象から外すのは押せない状態の表示と文字のロゴ
// 「適性検査」だけ（expectAccessibleAdmin。組織内分類に押せない状態の表示は無い）。
// ページ全体の狭い幅（390×844・1000×800）は、管理画面の最小幅 1280px を外した PR-7.13a から確かめる（11 総論 5.1。本文の幅は
// 390×844 で 358px、1000×800 で折りたたみのサイドメニューの横の約 863px）。本文の幅のコンテナクエリの形は、1440×900 のまま .ob-root の
// 幅を直接狭くしても確かめる。最上層に出る詳細パネルと「組織内分類とは」は画面の幅で大きさが決まる。本文の幅 520px 以下の凡例は 1 列
// （PR-7.13a。参照元の値の 2 列のままでは、狭い本文で右の列が本文を超える。11-3 §2.19、11 総論 8.5）。象限の印は、参照元の値（折り
// 返さない）で枠の線に重なるか枠を超える本文の幅（520px より広く 686px 以下と、900px より広く 1119px 以下）だけ折り返せ、終わりの
// 「寄り」は離さない（PR-7.13a。11-3 §2.19、11 総論 8.2）。900px より広い本文の集計カードは、1 段に入りきらない幅だけ、チームと
// 全員／在籍／退職を次の段に送り、段数は、対象を切り替えても変わらない（11-3 §2.19）。区分とチームは、画面と同じ API
// （PATCH /api/v1/admin/respondents/{id}）で変える
import type { Locator, Page } from "@playwright/test";

import {
  activeOutline,
  COMMON_FOCUS_RING,
  expect,
  expectAccessibleAdmin,
  expectInside,
  expectNear,
  expectNoHorizontalScroll,
  focusByKeyboard,
  loginViaUi,
  OB_ROOT_OUTLINE,
  obAbout,
  obCell,
  obFold,
  obHeading,
  obHelp,
  obLegend,
  obPanel,
  obQuadrant,
  obRoot,
  obSeg,
  obTeam,
  obTotal,
  rectOf,
  seedEmptyOrg,
  seedExam,
  seedManyRows,
  submitType,
  test,
  type AdminOrg,
  type Rect,
} from "../support/admin-ui";
import type { SocialStyleKey } from "@/lib/scoring/types";

const QUADRANT_ORDER: readonly SocialStyleKey[] = [
  "analytical",
  "driving",
  "amiable",
  "expressive",
];

async function openClassification(page: Page): Promise<void> {
  await page.goto("/admin/classification");
  await expect(obRoot(page)).toBeVisible();
}

/**
 * 画面の幅 700px 以下で開いたあと、畳まれている象限を開く（§2.10）。畳むのは JS が動き出してからで、サーバの描画では開いているので、
 * 畳まれたのを見てから押す（先に押すと、押したことにならないか、畳むほうに切り替わる）
 */
async function unfoldNarrow(page: Page, key: SocialStyleKey, label: string): Promise<void> {
  const fold = obFold(page, key);
  await expect(fold, `${label} ${key}`).toHaveAttribute("aria-expanded", "false");
  await fold.click();
  await expect(fold, `${label} ${key}`).toHaveAttribute("aria-expanded", "true");
}

/** 01 を退職（入社日・退職日あり）にする。09（既存スタッフ）は在籍のまま。エミアブルは 0 人で 0 人の枠がある */
async function prepareModes(page: Page, org: AdminOrg): Promise<void> {
  const res = await page.request.patch(
    `/api/v1/admin/respondents/${seedExam(org, 1).respondentId}`,
    { data: { employment: { status: "left", hiredOn: "2025-04-01", leftOn: "2026-03-31" } } },
  );
  expect(res.status()).toBe(200);
}

/** .ob-root の幅を直接変える（本文の幅のコンテナクエリを確かめる。§2.19） */
async function setBodyWidth(page: Page, width: number | null): Promise<void> {
  await obRoot(page).evaluate((el, w) => {
    (el as HTMLElement).style.width = w === null ? "" : `${w}px`;
  }, width);
}

/**
 * 印の終わりの「寄り」（.ob-lean-tail。典型の印には無い）が離れない（計算された white-space が nowrap で、行ごとの四角が 1 つ。
 * 11-3 §2.19 の 1.3 版）
 */
async function expectTailKept(cell: Locator, name: string): Promise<void> {
  const tail = cell.locator(".ob-lean-tail");
  if ((await tail.count()) === 0) {
    await expect(cell.locator(".lean"), name).toHaveText(/典型$/);
    return;
  }
  await expect(tail, name).toHaveText("寄り");
  expect(await css(tail, "white-space"), `${name} 寄り`).toBe("nowrap");
  expect(await tail.evaluate((el) => el.getClientRects().length), `${name} 寄りの行`).toBe(1);
}

/** .ob-root の中身が横にはみ出さない（中のどの要素の右端も .ob-root の右端を超えない） */
async function expectInsideBody(page: Page, label: string): Promise<void> {
  const over = await obRoot(page).evaluate((root) => {
    const right = root.getBoundingClientRect().right;
    let max = 0;
    for (const el of root.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width > 0) max = Math.max(max, r.right - right);
    }
    return { max, scroll: root.scrollWidth - root.clientWidth };
  });
  expect(over.max, label).toBeLessThanOrEqual(0.5);
  expect(over.scroll, label).toBeLessThanOrEqual(0);
}

/** 集計カードの凡例（段数を決める見えない見本の行 .ob-widest にも凡例があるので、割合の欄の中のものを引く） */
const legendGrid = (page: Page): Locator => page.locator(".ob-bal .ob-leg");

/**
 * 集計カードと、その欄（人数とその数字・割合・割合バー・チーム・全員／在籍／退職とその 3 つのボタン）の箱、凡例の右の列の、上の項目
 * （ドライビング）と下の項目（エクスプレッシブ）の右の端。チームは、欄の無い組織では null
 */
const summaryLayout = (page: Page) =>
  page.locator(".ob-sum").evaluate((sum) => {
    const boxOf = (el: Element | null | undefined) => {
      if (!el) throw new Error("集計カードの欄がありません");
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const [, upper, , lower] = sum.querySelectorAll(".ob-leg button");
    const team = sum.querySelector(".ob-team");
    return {
      card: boxOf(sum),
      total: boxOf(sum.querySelector(".ob-now > .ob-total")),
      count: boxOf(sum.querySelector(".ob-now > .ob-total b")),
      balance: boxOf(sum.querySelector(".ob-bal")),
      bar: boxOf(sum.querySelector(".ob-bar")),
      team: team && {
        ...boxOf(team),
        /** 「チーム」の字と、選ぶ欄の枠 */
        word: boxOf(team.querySelector("span")),
        select: boxOf(team.querySelector("select")),
      },
      modes: boxOf(sum.querySelector(".ob-seg")),
      buttons: [...sum.querySelectorAll(".ob-seg button")].map(boxOf),
      upperRight: boxOf(upper).right,
      lowerRight: boxOf(lower).right,
    };
  });
type SummaryLayout = Awaited<ReturnType<typeof summaryLayout>>;

const middleOf = (box: Rect): number => (box.top + box.bottom) / 2;

const css = (locator: Locator, property: string) =>
  locator.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);

const size = async (locator: Locator) => {
  const r = await rectOf(locator);
  return [Math.round(r.right - r.left), Math.round(r.bottom - r.top)];
};

test("M7-zaiseki-48 1440×900 の組織内分類（全員・在籍・退職・Aチーム・0 人の枠）、4 分類それぞれの分類とキャラクターのパネル、「組織内分類とは」で axe の重大・深刻な違反が無い", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  await prepareModes(page, adminOrg);
  await openClassification(page);
  await expect(obCell(page, "follower")).toHaveClass(/\bz\b/);
  await expectAccessibleAdmin(page, "組織内分類（全員）");
  await obSeg(page, "stay").click();
  await expectAccessibleAdmin(page, "組織内分類（在籍）");
  await obSeg(page, "left").click();
  await expectAccessibleAdmin(page, "組織内分類（退職）");
  await obSeg(page, "all").click();
  await obTeam(page).selectOption("A");
  await expectAccessibleAdmin(page, "組織内分類（Aチーム）");
  await obTeam(page).selectOption("");

  const panel = obPanel(page);
  for (const key of QUADRANT_ORDER) {
    await obLegend(page, key).click();
    await expect(panel).toBeVisible();
    await expectAccessibleAdmin(page, `分類のパネル（${key}）`);
    // その分類の最初のキャラクターのパネル（4 タイプのボタンで切り替える）
    await panel.locator(".types button").first().click();
    await expect(panel.locator(".pos")).toBeVisible();
    await expectAccessibleAdmin(page, `キャラクターのパネル（${key} の左上）`);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  }

  await obHelp(page).click();
  await expect(obAbout(page)).toBeVisible();
  await expectAccessibleAdmin(page, "組織内分類とは");
  await page.keyboard.press("Escape");
});

test("M7-zaiseki-48・43 390×844: 詳細パネルは画面の幅いっぱいで電話番号の列が無く、「組織内分類とは」は画面の幅 − 32px。axe の違反が無く、押していない象限は畳まれている", async ({
  page,
  adminOrg,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginViaUi(page, adminOrg.ownerEmail);
  await openClassification(page);

  // 画面の幅 700px 以下では押していない象限を畳む（§2.10）。押すと開く
  for (const key of QUADRANT_ORDER) {
    await expect(obFold(page, key), key).toHaveAttribute("aria-expanded", "false");
    await expect(obQuadrant(page, key).locator(".ob-g"), key).toBeHidden();
  }
  await obFold(page, "driving").click();
  await expect(obFold(page, "driving")).toHaveAttribute("aria-expanded", "true");
  await expect(obCell(page, "pioneer")).toBeVisible();

  // 分類のパネル（画面の幅いっぱい。上部の余白 18px 16px 14px）
  const panel = obPanel(page);
  await obLegend(page, "driving").click();
  await expect(panel).toBeVisible();
  const panelBox = await rectOf(panel);
  expect(panelBox.left).toBe(0);
  expect(panelBox.right).toBe(390);
  expect(await css(panel.locator(".hd"), "padding")).toBe("18px 16px 14px");
  await expect(panel.locator("thead th")).toHaveText([
    "お名前",
    "職業",
    "チーム",
    "受験日",
    "電話番号",
  ]);
  await expect(panel.locator("thead th.tl")).toBeHidden();
  await expect(panel.locator("tbody td.tl").first()).toBeHidden();
  await expect(panel.locator(".types")).toHaveCSS("grid-template-columns", /^\S+$/);
  await expectAccessibleAdmin(page, "分類のパネル（390）");
  // キャラクターのパネル（上部のイラスト 64×112）
  await panel.locator(".types button").nth(1).click();
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("ひなた");
  expect(await size(panel.locator(".hd img"))).toEqual([64, 112]);
  await expectAccessibleAdmin(page, "キャラクターのパネル（390）");
  // 本文がはみ出して動くときだけ本文が焦点を受ける（総論 8.5）
  const body = panel.locator(".bd");
  const overflowing = await body.evaluate((el) => el.scrollHeight > el.clientHeight);
  if (overflowing) await expect(body).toHaveAttribute("tabindex", "0");
  else await expect(body).not.toHaveAttribute("tabindex");
  await page.keyboard.press("Escape");

  // 「組織内分類とは」（画面の幅 − 32px）
  await obHelp(page).click();
  const about = obAbout(page);
  await expect(about).toBeVisible();
  const aboutBox = await rectOf(about);
  expect(Math.round(aboutBox.right - aboutBox.left)).toBe(390 - 32);
  expect(Math.round(aboutBox.left)).toBe(16);
  await expectAccessibleAdmin(page, "組織内分類とは（390）");
  await page.keyboard.press("Escape");
});

test("M7-zaiseki-48 焦点の見た目: 「組織内分類とは？」・4 タイプのボタン・閉じるボタンは共通の焦点の枠、パネルの × は #1F2933、象限の見出しは内側 −2px で折りたたみと枠に重ならない、全員／在籍／退職は内側", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  await openClassification(page);

  // 「組織内分類とは？」（参照元に定めが無い）: 共通の焦点の枠。Enter で開くと閉じるボタンにも共通の枠
  await focusByKeyboard(obHelp(page));
  expect(await activeOutline(page)).toEqual(COMMON_FOCUS_RING);
  await page.keyboard.press("Enter");
  const about = obAbout(page);
  await expect(about.getByRole("button", { name: "閉じる" })).toBeFocused();
  expect(await activeOutline(page)).toEqual(COMMON_FOCUS_RING);
  await page.keyboard.press("Escape");
  await expect(obHelp(page)).toBeFocused();

  // 凡例（.ob-root の中のボタン）: .ob-root の輪郭。Enter で開くと × は #1F2933、Tab で 4 タイプのボタンは共通の焦点の枠
  await focusByKeyboard(obLegend(page, "analytical"));
  expect(await activeOutline(page)).toEqual(OB_ROOT_OUTLINE);
  await page.keyboard.press("Enter");
  const panel = obPanel(page);
  await expect(panel.getByRole("button", { name: "閉じる" })).toBeFocused();
  expect(await activeOutline(page)).toEqual(OB_ROOT_OUTLINE);
  await page.keyboard.press("Tab");
  await expect(panel.locator(".types button").first()).toBeFocused();
  expect(await activeOutline(page)).toEqual(COMMON_FOCUS_RING);
  await page.keyboard.press("Escape");

  // 全員／在籍／退職: 輪郭を縁から 1px あけて内側（-3px）。選択中は白の線（inset 5px）
  await focusByKeyboard(obSeg(page, "all"));
  expect(await activeOutline(page)).toEqual({ ...OB_ROOT_OUTLINE, offset: "-3px" });
  expect(await css(obSeg(page, "all"), "box-shadow")).toBe(
    "rgb(255, 255, 255) 0px 0px 0px 5px inset",
  );
  await focusByKeyboard(obSeg(page, "stay"));
  expect(await activeOutline(page)).toEqual({ ...OB_ROOT_OUTLINE, offset: "-3px" });
  expect(await css(obSeg(page, "stay"), "box-shadow")).toBe("none");
  // チームの選択欄: .ob-root の輪郭
  await focusByKeyboard(obTeam(page));
  expect(await activeOutline(page)).toEqual(OB_ROOT_OUTLINE);

  // 象限の見出しのボタン: 輪郭はボタンの内側（-2px）。輪郭の外の縁（＝ボタンの矩形）は折りたたみのボタンとキャラクターの枠に重ならない
  for (const key of QUADRANT_ORDER) {
    await focusByKeyboard(obHeading(page, key));
    expect(await activeOutline(page), key).toEqual({ ...OB_ROOT_OUTLINE, offset: "-2px" });
    const heading = await rectOf(obHeading(page, key));
    const fold = await rectOf(obFold(page, key));
    const grid = await rectOf(obQuadrant(page, key).locator(".ob-g"));
    const overlaps = (a: typeof heading, b: typeof heading) =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    expect(overlaps(heading, fold), `${key} 折りたたみ`).toBe(false);
    expect(overlaps(heading, grid), `${key} キャラクターの一覧`).toBe(false);
    // 隣の折りたたみのボタンとの間は 2px（参照元の外側の輪郭では 2px 重なっていた）
    const gap =
      key === "driving" || key === "expressive"
        ? heading.left - fold.right
        : fold.left - heading.right;
    expect(Math.round(gap), key).toBe(2);
  }
});

test("総論 8.5（組織内分類）キャラクターのパネルの本文がはみ出すと（1440×500）本文が焦点を受け、axe の scrollable-region-focusable に当たらず、焦点の枠は本文の縁から 1px 内側でパネルの縁で切れず、左の影と上の帯の線に接しない", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  await openClassification(page);
  const panel = obPanel(page);
  const body = panel.locator(".bd");

  // 1440×900 ではキャラクターのパネルの本文がはみ出さず、焦点を受けない
  await obCell(page, "attendant").click();
  await expect(panel).toBeVisible();
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(false);
  await expect(body).not.toHaveAttribute("tabindex");
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 1440, height: 500 });
  await focusByKeyboard(obCell(page, "attendant"));
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("button", { name: "閉じる" })).toBeFocused();
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(body).toHaveAttribute("tabindex", "0");
  await expect(body).toHaveAttribute("role", "region");
  await expect(body).toHaveAccessibleName("はるか");
  await expectAccessibleAdmin(page, "キャラクターのパネル（1440×500）");

  // Tab で本文に焦点。共通の焦点の枠を本文の内側に、縁から 1px あけて描く（-3px）。本文の矩形はパネルの中で上の帯の下にあり、
  // 枠の外の縁は本文の縁から 1px 以上内側（枠はパネルの左の影と上の帯の線に接せず、外と内は本文の地の白）
  await page.keyboard.press("Tab");
  await expect(body).toBeFocused();
  const ring = await activeOutline(page);
  expect(ring).toEqual({ ...COMMON_FOCUS_RING, offset: "-3px" });
  expect(-Number.parseFloat(ring.offset) - Number.parseFloat(ring.width)).toBeGreaterThanOrEqual(1);
  const panelBox = await rectOf(panel);
  const head = await rectOf(panel.locator(".hd"));
  const box = await rectOf(body);
  expect(box.left).toBeGreaterThanOrEqual(panelBox.left);
  expect(box.right).toBeLessThanOrEqual(panelBox.right);
  expect(box.bottom).toBeLessThanOrEqual(panelBox.bottom);
  expect(box.top).toBeGreaterThanOrEqual(head.bottom);
  await page.keyboard.press("Escape");
  await expect(obCell(page, "attendant")).toBeFocused();
});

test("M7-zaiseki-43 本文の幅（.ob-root を直接狭くする。1440×900）: 880px・500px・1150px の形と、中身が本文から横にはみ出さないこと", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  await openClassification(page);
  const root = obRoot(page);

  // 1150px（1000px 以上）: 枠の最小の高さ 156px、イラスト 80×136
  await setBodyWidth(page, 1150);
  expect(await css(obCell(page, "scientist"), "min-height")).toBe("156px");
  expect(await size(obCell(page, "scientist").locator("img"))).toEqual([80, 136]);
  await expectInsideBody(page, "1150px");

  // 880px（900px 以下）: 集計カードの折り返しと割合の段（order 3・幅いっぱい）、凡例 2 列、象限の余白 10px、カタカナ名 19px、
  // ピルの % なし、枠は 1 列の縦並びでイラスト 52×88
  await setBodyWidth(page, 880);
  const sum = page.locator(".ob-sum");
  expect(await css(sum, "flex-wrap")).toBe("wrap");
  const bal = page.locator(".ob-bal");
  expect(await css(bal, "order")).toBe("3");
  const sumBox = await rectOf(sum);
  const balBox = await rectOf(bal);
  // 割合の段は集計カードの中身の幅いっぱい（左右の余白 20px と枠 1px）
  expect(Math.round(balBox.right - balBox.left)).toBe(Math.round(sumBox.right - sumBox.left - 42));
  // 上の段は、左から人数・チーム・全員／在籍／退職（横の間 20px）で、割合の段は 12px 下（参照元の並び）
  const { total, team, modes } = await summaryLayout(page);
  expectNear(total.left, sumBox.left + 21, "880px 人数の左の端");
  expectNear(team!.left - total.right, 20, "880px 人数とチームの間");
  expectNear(modes.left - team!.right, 20, "880px チームと全員／在籍／退職の間");
  for (const field of [team!, modes]) {
    expectNear(middleOf(field), middleOf(total), "880px 上の段の縦の中央");
  }
  expectNear(balBox.top - Math.max(team!.bottom, modes.bottom), 12, "880px 段の間");
  expect((await css(legendGrid(page), "grid-template-columns")).split(" ")).toHaveLength(2);
  expect(await css(obQuadrant(page, "analytical"), "padding")).toBe("10px");
  expect(await css(obQuadrant(page, "analytical").locator(".ob-qh .nm"), "font-size")).toBe("19px");
  await expect(obHeading(page, "analytical").locator(".ct small")).toBeHidden();
  expect((await css(obCell(page, "scientist"), "grid-template-columns")).split(" ")).toHaveLength(
    1,
  );
  expect(await size(obCell(page, "scientist").locator("img"))).toEqual([52, 88]);
  await expect(obCell(page, "scientist")).toHaveCSS("text-align", "center");
  await expectInsideBody(page, "880px");

  // 500px（520px 以下）: 軸の列 22px、日本語名なし、カタカナ名 16px、イラスト 44×74、印は折り返せる
  await setBodyWidth(page, 500);
  expect((await css(page.locator(".ob-wrap"), "grid-template-columns")).split(" ")[0]).toBe("22px");
  await expect(obHeading(page, "analytical").locator(".jp")).toBeHidden();
  expect(await css(obQuadrant(page, "analytical").locator(".ob-qh .nm"), "font-size")).toBe("16px");
  expect(await size(obCell(page, "scientist").locator("img"))).toEqual([44, 74]);
  expect(await css(obCell(page, "professional").locator(".lean"), "white-space")).toBe("normal");
  await expectInsideBody(page, "500px");
  await expect(root).toBeVisible();
  await setBodyWidth(page, null);
});

// ページ全体の狭い幅（11-3 §5.3 の M7-zaiseki-43・48 のページ全体の分）
test.describe("ページ全体の狭い幅（390×844・1000×800）", () => {
  test("M7-zaiseki-43 390×844: 集計カードの折り返し、枠の縦並び、ページ全体が横に動かない", async ({
    page,
    adminOrg,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginViaUi(page, adminOrg.ownerEmail);
    await openClassification(page);
    expect(await css(page.locator(".ob-sum"), "flex-wrap")).toBe("wrap");
    await unfoldNarrow(page, "analytical", "390×844");
    expect((await css(obCell(page, "scientist"), "grid-template-columns")).split(" ")).toHaveLength(
      1,
    );
    await expectInsideBody(page, "390×844");
    await expectNoHorizontalScroll(page, "390×844");
  });

  test("M7-zaiseki-43 1000×800: 本文の幅に応じた形で、ページ全体が横に動かない", async ({
    page,
    adminOrg,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await loginViaUi(page, adminOrg.ownerEmail);
    await openClassification(page);
    // 本文の幅は折りたたみのサイドメニューの横の約 863px（900px 以下の形）
    const width = await obRoot(page).evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBeLessThanOrEqual(900);
    expect(await css(page.locator(".ob-sum"), "flex-wrap")).toBe("wrap");
    await expectInsideBody(page, "1000×800");
    await expectNoHorizontalScroll(page, "1000×800");
  });

  test("M7-zaiseki-48 390×844 のページ（全員）で axe の重大・深刻な違反が無い", async ({
    page,
    adminOrg,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginViaUi(page, adminOrg.ownerEmail);
    await openClassification(page);
    await expectAccessibleAdmin(page, "組織内分類（390×844）");
  });
});

// 本文の幅 520px 以下の凡例（11-3 §2.19、11 総論 8.5）。参照元の値の 2 列（各列は中身の幅・折り返さない）のままでは、Inter で
// 本文の幅が約 477px より狭いと右の列が本文を超えた（この組織の人数で測った値。本文 358px で 119px）ので、PR-7.13a で 520px 以下を
// 1 列にした。521px では参照元の値の 2 列のままで、凡例と象限の印（下の ID なしのテスト）を含む中身が本文の中にある
test("M7-zaiseki-43 本文の幅 520px 以下の凡例は 1 列（上から分類の順）で、本文 358px でも本文から横にはみ出さない。521px では 2 列で本文の中", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  await openClassification(page);
  const columns = async () =>
    (await css(legendGrid(page), "grid-template-columns")).split(" ").length;

  await setBodyWidth(page, 521);
  expect(await columns()).toBe(2);
  await expectInsideBody(page, "521px");
  await setBodyWidth(page, 520);
  expect(await columns()).toBe(1);

  await setBodyWidth(page, 358);
  expect(await columns()).toBe(1);
  // 上から分類の順に 1 つずつ並び、左はそろう
  const first = await rectOf(obLegend(page, "analytical"));
  let above = first;
  for (const key of QUADRANT_ORDER.slice(1)) {
    const box = await rectOf(obLegend(page, key));
    expect(box.top, key).toBeGreaterThanOrEqual(above.bottom);
    expect(Math.abs(box.left - first.left), key).toBeLessThanOrEqual(0.5);
    above = box;
  }
  await expectInsideBody(page, "358px");
  await setBodyWidth(page, null);
});

// 象限の印（11-3 §2.19、11 総論 8.2）。参照元の値（本文の幅が 520px より広いと印を折り返さない）のままでは、いちばん長い印
// （「エクスプレッシブ寄り」）が、本文の幅 521〜686px と 901〜1119px で枠の線に重なるか枠を超えた（手元の build で、.ob-root の幅を
// 1px ずつ変えて測った値）。画面の幅 560px（本文 528px）ではページ全体が横に 12px 動き、620px（本文 588px）では印が枠の外へ出た。
// 1280×800（本文 1000px）では印と同じ列の人数も枠の外へ押し出された（左の列の枠では、隣の枠の下に隠れた）。PR-7.13a で、この
// 2 つの範囲だけ印を折り返せるようにし、終わりの「寄り」（.ob-lean-tail）は離さない（「寄」と「り」の間で折り返して「り」1 字の行に
// ならないように）。枠に収まる幅（820×1180 の本文 711px・1440×900 の本文 1160px）は参照元の値のまま折り返さない。520px 以下は参照元の
// 規則（折り返す。「寄り」も離しうる）のまま。CI の日本語の書体は手元と違うので、折り返すか・何行になるかは確かめない（範囲の中では、
// 計算された white-space の値と、印と人数が枠の中にあることと、「寄り」が 1 つの行の中にある（行ごとの四角が 1 つ）ことを見る）
test("ID なし 象限の印は、参照元の値で枠を超える幅（画面の幅 560px・620px・1280×800）では折り返して、16 の印と人数がどれも自分の枠の中にあり、終わりの「寄り」は 1 つの行の中にあり、ページ全体が横に動かない。枠に収まる幅（820×1180・1440×900）は参照元の値のまま折り返さない。本文の幅 520px 以下は参照元の規則のまま（11-3 §2.19）", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const bodyWidth = async () => {
    const r = await rectOf(obRoot(page));
    return r.right - r.left;
  };
  for (const [width, height, from, to] of [
    [560, 900, 521, 686],
    [620, 900, 521, 686],
    [1280, 800, 901, 1119],
  ] as const) {
    const label = `${width}×${height}`;
    await page.setViewportSize({ width, height });
    await openClassification(page);
    for (const key of QUADRANT_ORDER) {
      if (width <= 700) await unfoldNarrow(page, key, label);
      await expect(obFold(page, key), `${label} ${key}`).toHaveAttribute("aria-expanded", "true");
      await expect(obQuadrant(page, key).locator(".ob-g"), `${label} ${key}`).toBeVisible();
    }
    const body = await bodyWidth();
    expect(body, label).toBeGreaterThan(from - 0.5);
    expect(body, label).toBeLessThan(to + 0.5);
    await expectNoHorizontalScroll(page, label);
    const cells = page.locator("[data-testid^=ob-cell-]");
    await expect(cells).toHaveCount(16);
    for (const cell of await cells.all()) {
      const name = `${label} ${await cell.getAttribute("data-testid")}`;
      expect(await css(cell.locator(".lean"), "white-space"), name).toBe("normal");
      const box = await rectOf(cell);
      expectInside(await rectOf(cell.locator(".lean")), box, `${name} 印`);
      expectInside(await rectOf(cell.locator(".n")), box, `${name} 人数`);
      await expectTailKept(cell, name);
    }
    await expectInsideBody(page, label);
  }
  // 本文の幅 520px 以下は参照元の規則（印を折り返し、「寄り」も離しうる）で、アプリの規則は当たらない。521px からはアプリの規則
  for (const [width, kept] of [
    [520, false],
    [521, true],
  ] as const) {
    await setBodyWidth(page, width);
    const tails = page.locator(".ob-lean-tail");
    await expect(tails).toHaveCount(12);
    for (const tail of await tails.all()) {
      expect(await css(tail, "white-space"), `本文 ${width}px`).toBe(kept ? "nowrap" : "normal");
    }
    expect(await css(page.locator(".ob-c .lean").first(), "white-space")).toBe("normal");
  }
  await setBodyWidth(page, null);
  // 枠に収まる幅は参照元の値（折り返さない）
  for (const [width, height, from, to] of [
    [820, 1180, 687, 900],
    [1440, 900, 1120, Infinity],
  ] as const) {
    const label = `${width}×${height}`;
    await page.setViewportSize({ width, height });
    await openClassification(page);
    const body = await bodyWidth();
    expect(body, label).toBeGreaterThan(from - 0.5);
    expect(body, label).toBeLessThan(to + 0.5);
    const cells = page.locator("[data-testid^=ob-cell-]");
    await expect(cells).toHaveCount(16);
    for (const cell of await cells.all()) {
      const name = `${label} ${await cell.getAttribute("data-testid")}`;
      expect(await css(cell.locator(".lean"), "white-space"), name).toBe("nowrap");
    }
  }
});

// 集計カード（11-3 §2.6・§2.19）。参照元の値のままでは、割合の欄が残りの幅だけになっても、凡例が中身の幅のまま折り返さないので、本文の幅が
// 900px より広くても、横に入りきらないと、凡例の右の列（人数と割合）が「チーム」の字か、選ぶ欄・全員／在籍／退職の枠に重なり、その下に隠れた
// （手元の build で 1px ごとに測ると、「チーム」の欄があるとき、9 人の組織で本文の幅 901〜995px、60 人で 901〜1072px、480 人で
// 901〜1141px。欄が無くても、480 人で 901〜994px）。字が重なる幅と、その手前の少しの余裕の分では、チームと全員／在籍／退職を次の段の右の端へ
// 送り、ほかの幅では参照元の並びのままにした。1 段に入るかは、3 つの対象の人数と凡例を並べた、見えない見本の行（.ob-widest）のうち、いちばん
// 広いもので決める（今の数字だけで決めると、対象を切り替えたときに段が入れ替わり、押したボタンが動く）。「チーム」の欄があるときは、凡例の
// 右の列の上の項目は、同じ高さにある「チーム」の字の 8px 手前まで、下の項目は、その字の下（31px）まで入ってよい（選ぶ欄の枠は、下の項目の
// 字にかかるので、その下には入れない）。欄が無いときは、どちらの項目も、全員／在籍／退職の枠の 4px 手前まで。CI の日本語の書体は手元と違い、
// 入りきる幅も少し違うので、境目の幅は、その場で測った位置から求める

/** 集計の対象（全員・在籍・退職） */
const MODES = ["all", "stay", "left"] as const;

/** 対象のボタンを押し、切り替わるのを待つ */
async function switchMode(page: Page, mode: (typeof MODES)[number]): Promise<void> {
  await obSeg(page, mode).click();
  await expect(obSeg(page, mode)).toHaveAttribute("aria-pressed", "true");
}

/**
 * 凡例の読めない所の説明（無ければ空）: 項目の箱が、「チーム」の字・選ぶ欄の枠・全員／在籍／退職の枠のどれかの箱に重なるか、名前・人数・割合の
 * 文字の両端か真ん中で、いちばん上にある要素が、その項目の外にあるとき
 */
const legendProblems = (page: Page): Promise<string[]> =>
  page.locator(".ob-sum").evaluate((sum) => {
    const problems: string[] = [];
    for (const item of sum.querySelectorAll(".ob-leg button")) {
      const box = item.getBoundingClientRect();
      for (const field of sum.querySelectorAll(".ob-team span, .ob-team select, .ob-seg")) {
        const other = field.getBoundingClientRect();
        if (
          box.left < other.right &&
          other.left < box.right &&
          box.top < other.bottom &&
          other.top < box.bottom
        ) {
          const over = (box.right - other.left).toFixed(1);
          const name = field.className || field.tagName;
          problems.push(`「${item.textContent}」が ${name} に ${over}px 重なる`);
        }
      }
      const texts = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        const line = range.getBoundingClientRect();
        const middle = (line.top + line.bottom) / 2;
        const hidden = [line.left + 1, (line.left + line.right) / 2, line.right - 1].some(
          (x) => !item.contains(document.elementFromPoint(x, middle)),
        );
        if (hidden) {
          problems.push(`「${item.textContent}」の「${texts.currentNode.textContent}」が隠れる`);
        }
      }
    }
    return problems;
  });

/**
 * 集計カードの数字を 3 桁にする（見本の組織は 9 人なので、人数の多い組織の見え方を、画面の文字を書き替えて作る。凡例は 120人・25%、ほかの
 * 人数は 480。段数を決める見えない見本の行の数字も替わる）。対象を切り替えると、部品が書き直した数は元に戻るので、切り替えるたびに呼ぶ
 */
const putThreeDigits = (page: Page): Promise<void> =>
  page.locator(".ob-sum").evaluate((sum) => {
    const texts = document.createTreeWalker(sum, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      text.data = text.data
        .replace(/^\d+(?=%$)/, "25")
        .replace(/^\d+(?=人$)/, "120")
        .replace(/^\d+$/, "480");
    }
  });

/** 組織内分類を開き、書体が届くまで待つ（字の幅が変わらなくなってから測る） */
async function openWithFonts(page: Page): Promise<void> {
  await openClassification(page);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

async function expectReadableSummary(page: Page, label: string): Promise<void> {
  expect(await legendProblems(page), label).toEqual([]);
  await expectInsideBody(page, label);
  await expectNoHorizontalScroll(page, label);
}

/** 集計カードの、対象 3 つの、今の人数と 3 桁の人数の 6 通りで、凡例がどれも読める */
async function expectReadableInEveryMode(page: Page, label: string): Promise<void> {
  for (const digits of ["今の人数", "3 桁"]) {
    for (const mode of MODES) {
      await switchMode(page, mode);
      if (digits === "3 桁") await putThreeDigits(page);
      await expectReadableSummary(page, `${label} ${mode} ${digits}`);
    }
  }
}

/**
 * 参照元の並び（1 段）: 左から人数・割合・チーム（欄の無い組織では無い）・全員／在籍／退職が、間 24px・縦は中央で、カードの内側（余白 20px と
 * 枠 1px の内）を使いきる。凡例は、割合と隣の欄の間に入ってよい。「チーム」の欄があるときは、右の列の上の項目と「チーム」の字の間も、下の項目と
 * 選ぶ欄の枠の間も、8px 以上（下の項目は、「チーム」の字の下に入ってよい）。欄が無いときは、全員／在籍／退職との間が 4px 以上
 */
async function expectOneRow(page: Page, label: string): Promise<SummaryLayout> {
  const at = await summaryLayout(page);
  const { team, modes } = at;
  const next = team ?? modes;
  expectNear(at.total.left, at.card.left + 21, `${label} 人数の左の端`);
  expectNear(at.balance.left - at.total.right, 24, `${label} 人数と割合の間`);
  expectNear(next.left - at.balance.right, 24, `${label} 割合と隣の欄の間`);
  if (team) expectNear(modes.left - team.right, 24, `${label} チームと全員／在籍／退職の間`);
  expectNear(modes.right, at.card.right - 21, `${label} 全員／在籍／退職の右の端`);
  for (const field of [at.count, at.balance, next, modes]) {
    expectNear(middleOf(field), middleOf(at.card), `${label} 縦の中央`);
  }
  expectNear(at.bar.right, at.balance.right, `${label} 割合バーの右の端`);
  expectNear(at.card.bottom - at.balance.bottom, 17, `${label} カードの下の余白`);
  const [upper, lower, least] = team
    ? [team.word.left - at.upperRight, team.select.left - at.lowerRight, 8]
    : [modes.left - at.upperRight, modes.left - at.lowerRight, 4];
  expect(upper, `${label} 凡例の上の行と、隣の字か枠の間`).toBeGreaterThan(least - 0.1);
  expect(lower, `${label} 凡例の下の行と、隣の枠の間`).toBeGreaterThan(least - 0.1);
  return at;
}

/**
 * 1 段に入りきらない幅の並び（2 段）: 上の段は人数と割合（右の端まで）、12px 下の段は、チーム（欄の無い組織では無い）と全員／在籍／退職（間 24px）が
 * 右の端に寄る
 */
async function expectTwoRows(page: Page, label: string): Promise<void> {
  const at = await summaryLayout(page);
  const { team, modes } = at;
  const next = team ?? modes;
  expectNear(at.total.left, at.card.left + 21, `${label} 人数の左の端`);
  expectNear(at.balance.left - at.total.right, 24, `${label} 人数と割合の間`);
  expectNear(at.bar.right, at.card.right - 21, `${label} 割合バーの右の端`);
  expectNear(middleOf(at.count), middleOf(at.balance), `${label} 上の段の縦の中央`);
  const [top, bottom] = [Math.min(next.top, modes.top), Math.max(next.bottom, modes.bottom)];
  expectNear(top - at.balance.bottom, 12, `${label} 段の間`);
  if (team) expectNear(modes.left - team.right, 24, `${label} チームと全員／在籍／退職の間`);
  expectNear(modes.right, at.card.right - 21, `${label} 全員／在籍／退職の右の端`);
  expectNear(middleOf(next), middleOf(modes), `${label} 下の段の縦の中央`);
  expectNear(at.card.bottom - bottom, 17, `${label} カードの下の余白`);
}

/**
 * 今の数字の集計カードが 1 段に入る、いちばん狭い本文の幅: カードの左右の余白と枠（21px ずつ）、人数の左の端から隣の欄の左の端まで、隣の欄の
 * 左の端から全員／在籍／退職の右の端まで。隣の欄の左の端は、チームなら、凡例の上の行の 8px 右と、下の行の 31px 左（「チーム」の字の下に入って
 * よい分）の、右のほう。全員／在籍／退職（「チーム」の欄が無い組織）なら、どちらの行からも 4px 右
 */
const oneRowWidth = ({ total, upperRight, lowerRight, team, modes }: SummaryLayout): number => {
  const next = team
    ? Math.max(upperRight + 8, lowerRight - 31)
    : Math.max(upperRight, lowerRight) + 4;
  return 2 * 21 + (next - total.left) + (modes.right - (team ?? modes).left);
};

/** 集計カードの段数 */
const rowsOf = ({ balance, modes }: SummaryLayout): number => (modes.top > balance.bottom ? 2 : 1);

test("ID なし 集計カードの凡例は、iPad の横向き（1080×810・1194×834・1210×834）と、幅 1280px・1366px・1440px のパソコンで、どの対象でも、人数が 3 桁でも、名前・人数・割合が隣の欄の下に隠れない。最小の幅 320px まで、中身は本文の中で、ページ全体が横に動かない（11-3 §2.6・§2.19）", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  await prepareModes(page, adminOrg);
  for (const [width, height] of [
    [1080, 810],
    [1194, 834],
    [1210, 834],
    [1280, 800],
    [1366, 768],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openWithFonts(page);
    await expectReadableInEveryMode(page, `${width}×${height}`);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await openWithFonts(page);
  await expectReadableSummary(page, "320×640");
});

test("ID なし 「チーム」の欄が無い組織でも、人数が 3 桁のとき、集計カードの凡例が全員／在籍／退職の下に隠れない（1080×810・1194×834）。1 段と 2 段の境目は、凡例と全員／在籍／退職の枠の間が 4px になる幅（11-3 §2.6・§2.7・§2.19）", async ({
  page,
}) => {
  const org = seedEmptyOrg();
  submitType(org.organizationId, "pioneer");
  await loginViaUi(page, org.ownerEmail);
  for (const [width, height] of [
    [1080, 810],
    [1194, 834],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openWithFonts(page);
    await expect(page.locator(".ob-team")).toHaveCount(0);
    await expectReadableInEveryMode(page, `${width}×${height}`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await openWithFonts(page);
  /** 3 桁の人数で、3 つの対象を順に開いて見る */
  const inEveryMode = async (see: (mode: string) => Promise<void>): Promise<void> => {
    for (const mode of MODES) {
      await switchMode(page, mode);
      await putThreeDigits(page);
      await see(mode);
    }
  };
  const needed: number[] = [];
  await inEveryMode(async (mode) => {
    needed.push(oneRowWidth(await expectOneRow(page, `1440×900 ${mode} 3 桁`)));
  });
  const border = Math.max(...needed);
  expect(border, "3 つの対象が 1 段に入る、いちばん狭い本文の幅").toBeGreaterThan(910);
  for (const width of [Math.ceil(border) + 1, Math.floor(border) - 1]) {
    await setBodyWidth(page, width);
    await inEveryMode(async (mode) => {
      const label = `本文 ${width}px ${mode} 3 桁`;
      if (width > border) await expectOneRow(page, label);
      else await expectTwoRows(page, label);
      await expectReadableSummary(page, label);
    });
  }
  await setBodyWidth(page, null);
});

test("ID なし 集計カードは、1 段に入る幅（1440×900 など）では参照元の並びのままで、入りきらない幅から、チームと全員／在籍／退職が次の段の右の端へ移る。境目は、3 つの対象のうちいちばん広いものが入る幅（凡例の右の列の上の項目は「チーム」の字の 8px 手前まで、下の項目はその字の下 31px まで）で、どの対象を開いていても同じ。それを決める見本の行は、見えず、ページの文字にも出ない。Tab の順は変わらない（11-3 §2.6・§2.19）", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  await prepareModes(page, adminOrg);
  await openWithFonts(page);

  // 見本の行は 3 つの対象の分。ページの文字（ページの中の検索とコピーに出るもの）には、今の対象のラベルだけが出る
  const samples = page.locator(".ob-widest");
  await expect(samples).toHaveCount(3);
  for (const sample of await samples.all()) await expect(sample).toBeHidden();
  expect(await page.locator(".ob-sum").innerText()).not.toMatch(/在籍中の人|退職した人/);

  const needed: number[] = [];
  for (const mode of MODES) {
    await switchMode(page, mode);
    needed.push(oneRowWidth(await expectOneRow(page, `1440×900 ${mode}`)));
  }
  const border = Math.max(...needed);
  expect(border, "3 つの対象が 1 段に入る、いちばん狭い本文の幅").toBeGreaterThan(910);
  for (const width of [
    Math.ceil(border) + 20,
    Math.ceil(border) + 1,
    Math.floor(border) - 1,
    901,
  ]) {
    await setBodyWidth(page, width);
    for (const mode of MODES) {
      const label = `本文 ${width}px ${mode}`;
      await switchMode(page, mode);
      if (width > border) await expectOneRow(page, label);
      else await expectTwoRows(page, label);
      await expectReadableSummary(page, label);
    }
  }
  await expectAccessibleAdmin(page, "組織内分類（集計カードが 2 段の形）");
  await obLegend(page, "expressive").focus();
  await page.keyboard.press("Tab");
  await expect(obTeam(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(obSeg(page, "all")).toBeFocused();
  await setBodyWidth(page, null);
});

/** 下のテストの組織の人数。桁が対象とチームで変わり、今の数字だけで決めると、対象の切り替えで段が入れ替わる幅がある */
const MIXED = {
  "": { all: 36, stay: 30, left: 4 },
  A: { all: 9, stay: 8, left: 1 },
} as const;

/** 受験の順に、先頭の 30 人を在籍、次の 4 人を退職、4 人に 1 人を Aチームにして（ほかは、求職者・チームなしのまま）、組織内分類を開く */
async function openMixedOrg(page: Page): Promise<void> {
  const { all, stay, left } = MIXED[""];
  const org = seedManyRows(all);
  await loginViaUi(page, org.ownerEmail);
  const res = await page.request.get("/api/v1/admin/employment");
  expect(res.status()).toBe(200);
  const { people } = (await res.json()) as {
    people: ReadonlyArray<{ readonly resultId: string; readonly respondentId: string }>;
  };
  for (const { resultId, respondentId } of people) {
    const index = org.resultIds.indexOf(resultId);
    const data = {
      teamCode: index % 4 === 0 ? "A" : undefined,
      employment:
        index < stay
          ? { status: "employed", hiredOn: "2025-04-01", leftOn: null }
          : index < stay + left
            ? { status: "left", hiredOn: "2025-04-01", leftOn: "2026-03-31" }
            : undefined,
    };
    if (!data.teamCode && !data.employment) continue;
    const patched = await page.request.patch(`/api/v1/admin/respondents/${respondentId}`, { data });
    expect(patched.status()).toBe(200);
  }
  await openWithFonts(page);
}

test("ID なし 全員／在籍／退職を押しても、チームを選び替えても、集計カードの段数と高さが変わらず、対象を切り替えても、3 つのボタンが動かない（人数の桁が対象とチームで変わる 36 人の組織。1366×768 では参照元と同じ 1 段のままで、1 段に入る幅が対象やチームごとに違うあたりでも同じ。11-3 §2.7・§2.8・§2.19）", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openMixedOrg(page);

  /**
   * 今の幅で、チーム 2 つ × 対象 3 つを順に開く。カードの下の端と、全員／在籍／退職の上と右の端は、いつも 1 つ目と同じ。対象を切り替えても、
   * 3 つのボタンは動かない（チームを選び替えると、数の桁が変わるので、ボタンの幅は変わる）。それぞれの形を返す
   */
  const openEach = async (label: string): Promise<SummaryLayout[]> => {
    const seen: SummaryLayout[] = [];
    for (const team of ["", "A"] as const) {
      await obTeam(page).selectOption(team);
      // 見本の行は、チームを選んでいるときは「すべて」の 3 つもある
      await expect(page.locator(".ob-widest")).toHaveCount(team === "" ? 3 : 6);
      const firstOfTeam = seen.length;
      for (const mode of MODES) {
        const name = `${label} ${team === "" ? "すべて" : "Aチーム"} ${mode}`;
        await switchMode(page, mode);
        await expect(obTotal(page).count, name).toHaveText(String(MIXED[team][mode]));
        const at = await summaryLayout(page);
        seen.push(at);
        expectNear(at.card.bottom, seen[0]!.card.bottom, `${name} カードの下の端`);
        expectNear(at.modes.top, seen[0]!.modes.top, `${name} 全員／在籍／退職の上の端`);
        expectNear(at.modes.right, seen[0]!.modes.right, `${name} 全員／在籍／退職の右の端`);
        for (const [i, button] of at.buttons.entries()) {
          for (const side of ["left", "top", "right", "bottom"] as const) {
            const before = seen[firstOfTeam]!.buttons[i]!;
            expectNear(button[side], before[side], `${name} ボタン ${MODES[i]} の ${side}`);
          }
        }
      }
    }
    return seen;
  };

  // 1366×768 では、凡例の字が隣の字にも枠にも重ならないので、2 段にしない
  const laptop = await openEach("1366×768");
  expect(rowsOf(laptop[0]!), "1366×768 の段数").toBe(1);
  const needed = laptop.map(oneRowWidth);
  const [everyone, teamA] = [needed.slice(0, MODES.length), needed.slice(MODES.length)];
  // 境目は、「すべて」のいちばん広い対象が 1 段に入る幅。Aチームだけなら、もっと狭い幅でも入る
  const border = Math.max(...everyone);
  expect(border - Math.min(...everyone), "1 段に入る幅の、対象による違い").toBeGreaterThan(4);
  expect(border - Math.max(...teamA), "1 段に入る幅の、チームによる違い").toBeGreaterThan(4);
  // 今の数字だけで決めると、対象で段が入れ替わる幅と、境目の前後（ページが横に動かないように、窓を広げておく）
  await page.setViewportSize({ width: 1600, height: 900 });
  for (const [width, rows] of [
    [Math.round((border + Math.min(...everyone)) / 2) - 4, 2],
    [Math.floor(border) - 1, 2],
    [Math.ceil(border) + 1, 1],
  ] as const) {
    await setBodyWidth(page, width);
    const [at] = await openEach(`本文 ${width}px`);
    expect(rowsOf(at!), `本文 ${width}px の段数`).toBe(rows);
  }
  await setBodyWidth(page, null);
});
