// M7-misc-28 サイドメニュー、M7-misc-29 折りたたみとツールチップ、M7-misc-30 中くらいの幅（1000×800）、M7-misc-31 狭い幅（390×844）
// （11-8 §5.3。§2.2.5・§2.2.6・§2.3・§2.4・§2.5）と、ID なしの確かめ 6 つ: タブの名前と見つからない画面の HTTP の状態（§2.1.1・
// §2.1.2）、書体の読み込み先（§2.2.2。§5.4 の M7-misc-43 のうち、ブラウザの要求で確かめられる分）、重ねて出すメニューを開いたまま
// 画面を広げたとき（§2.3.5）、低い画面で項目の欄がスクロールするときの焦点の枠（§2.2.6。11 総論 8.5）、狭い表示の上の帯の下に隠れない
// 焦点（§2.3.5・§2.2.6）、画面を移る間の読み込み中の表示（§2.6・§2.3.7・§2.3.5。§5.4 の M7-misc-44 のうち、移る間に出ることの分。
// 移る間は折りたたみの吹き出しを出さないこと（§2.3.6）も）。焦点の 2 つは、別表A の 1.2 版で足した規則（項目の欄の
// scroll-padding-block と、上の帯の scroll-padding-top）の動きを確かめる。ID なしのもう 5 つは、失敗の画面（4 件。サーバの失敗は、Emulator の
// 文書を壊して起こす。support/broken-document.ts）と、無いアドレスの画面（終わりの 1 件。管理画面と受験者の側の両方に出る）。
// 枠の要素はクラス名（11-8 別表A）と読み上げの名前で引く。位置と大きさは CSS の固定の値（書体に左右されない）で決まるので、測った位置を
// 仕様の値と 1px の幅で比べる。折りたたみのボタンが下部の欄の左右の中央にあることは、幅 77px では欄の中身の幅（44px）がボタンの幅と
// 同じで、左寄せと位置で見分けられない（§2.3.2）ので、計算された justify-content で確かめる（展開の左寄せは位置でも確かめる）。
// ページの読み込みの直後は、本文が読み込み中の表示の裏にある（§2.6）ので、見出し 1 が見えてから測る。時計は止めない
import type { Locator, Page, Route } from "@playwright/test";

import {
  activeOutline,
  addReexam,
  COMMON_FOCUS_RING,
  expect,
  expectAccessibleAdmin,
  expectInside,
  expectNear,
  expectNoHorizontalScroll,
  focusByKeyboard,
  loginViaUi,
  longitudinal,
  mobileBar,
  mobileMenu,
  nextFrames,
  openResultDetail,
  pathOf,
  rectOf,
  resultDetail,
  resultRows,
  ringOf,
  routeOnce,
  seedExam,
  sidebar,
  submitLogin,
  test,
  watchPageErrors,
  watchRequests,
  type Rect,
} from "../support/admin-ui";
import { breakDocument } from "../support/broken-document";

/** サイドメニューの 4 項目（§2.3.1 の順） */
const NAV_NAMES = ["回答一覧", "組織内分類", "在籍・退職", "アカウント"] as const;

/** 枠の根（data-frame と、折りたたみのボタンで切り替えた形の data-menu。切り替えていなければ auto。§2.3.4） */
const shell = (page: Page): Locator => page.locator(".adm-shell");

/** scope の中の「メインメニュー」の項目（リンク）を名前で引く */
const navItem = (scope: Locator, name: string): Locator =>
  scope
    .getByRole("navigation", { name: "メインメニュー" })
    .getByRole("link", { name, exact: true });

/** 見出し 1 が見えるまで待つ（本文が流し込まれてから測る） */
const expectHeading = (page: Page, name: string): Promise<void> =>
  expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();

const widthOf = (rect: Rect): number => rect.right - rect.left;

/** 本文の入れ物などの計算された内側の余白（上・右・下・左） */
async function expectPadding(
  locator: Locator,
  [top, right, bottom, left]: readonly [number, number, number, number],
  label: string,
): Promise<void> {
  const padding = await locator.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft];
  });
  expect(padding, label).toEqual([top, right, bottom, left].map((v) => `${v}px`));
}

/** 計算された justify-content */
const justifyOf = (locator: Locator): Promise<string> =>
  locator.evaluate((el) => getComputedStyle(el).justifyContent);

/** 展開の左寄せ（CSS は flex-start。Chromium によっては計算された値を flow-start と返すので、両方を受ける） */
const LEFT_JUSTIFY = ["flex-start", "flow-start"];

/** html の計算された overflow（重ねて出すメニューを開いている間は hidden。§2.3.5） */
const htmlOverflow = (page: Page): Promise<string> =>
  page.evaluate(() => getComputedStyle(document.documentElement).overflow);

test("M7-misc-28 サイドメニュー（1440×900）: 4 項目の順と名前でアカウントが下、今の画面の項目の地・内側の枠・文字の色（マウスでも文字は同じ色）、選ばれていない項目の文字 #000000、文字のロゴ、幅 220px と本文の左 220px・余白 32px（組織内分類と在籍・退職は 30px）。回答一覧に共通ヘッダー（組織名・管理者名・ログアウト）が無い。端の項目の焦点の枠が欄の縁で切れず、項目の位置は余白をとる前と同じ", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const side = sidebar(page);
  const nav = side.getByRole("navigation", { name: "メインメニュー" });
  const item = (name: string) => navItem(side, name);
  const main = page.getByRole("main");

  // 4 項目の順と名前（§2.3.1）。アカウントは 2 つ目の並び（項目の欄の下端）にあり、上の 3 つより下
  await expect(nav.getByRole("link")).toHaveText([...NAV_NAMES]);
  await expect(nav.locator("ul")).toHaveCount(2);
  await expect(nav.locator("ul").nth(1).getByRole("link")).toHaveText(["アカウント"]);
  expect((await rectOf(item("アカウント"))).top).toBeGreaterThan(
    (await rectOf(item("在籍・退職"))).bottom,
  );

  // 今の画面の項目（§2.3.2。K-49 の表の 4、K-50 の表の 6）: 地 #E8F3F6・内側の枠 #4395AB・文字 #347589・太さ 500
  const current = item("回答一覧");
  await expect(current).toHaveAttribute("aria-current", "page");
  await expect(current).toHaveCSS("background-color", "rgb(232, 243, 246)");
  await expect(current).toHaveCSS("box-shadow", "rgb(67, 149, 171) 0px 0px 0px 1px inset");
  await expect(current).toHaveCSS("color", "rgb(52, 117, 137)");
  await expect(current).toHaveCSS("font-weight", "500");
  // マウスを載せても文字は同じ色（地はマウスのときの色になり、内側の枠は残る）
  await current.hover();
  await expect(current).toHaveCSS("background-color", "rgba(242, 244, 248, 0.7)");
  await expect(current).toHaveCSS("color", "rgb(52, 117, 137)");
  await expect(current).toHaveCSS("box-shadow", "rgb(67, 149, 171) 0px 0px 0px 1px inset");
  await page.mouse.move(1, 1);

  // 選ばれていない項目の項目名は #000000（.admin-root a の #0B5CAD でない。§2.2.5 のリンクの色。訪れたあとの色はブラウザが描いた要素の
  // 値として返さないので、M7-misc-45 が CSS の値で確かめる）
  for (const name of NAV_NAMES.slice(1)) {
    await expect(item(name), name).not.toHaveAttribute("aria-current");
    await expect(item(name), name).toHaveCSS("color", "rgb(0, 0, 0)");
  }

  // 文字のロゴ（§2.3.3。展開の形の 1 行）
  await expect(side.locator(".adm-logo--full")).toBeVisible();
  await expect(side.locator(".adm-logo--full")).toHaveText("適性検査");

  // 幅と本文の入れ物（§2.3.2・§2.4）
  expectNear(widthOf(await rectOf(side)), 220, "サイドメニューの幅");
  expectNear((await rectOf(main)).left, 220, "本文の左");
  await expectPadding(main, [32, 32, 32, 32], "回答一覧の本文の余白");

  // 共通ヘッダーが無い（§2.5）: banner が無く、「ログアウト」のボタンと、組織名（seed の組織「ローカル歯科医院」）・管理者名が見えない
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "ログアウト" })).toHaveCount(0);
  const visibleText = await page.locator("body").innerText();
  expect(visibleText).not.toContain("ローカル歯科医院");
  expect(visibleText).not.toContain("テストテスト 院長");

  // 上の端の「回答一覧」と下の端の「アカウント」の焦点の枠（§2.2.6）: 共通の焦点の枠で、外側の縁（項目の外へ 4px）が項目の欄の中にある
  const menu = side.locator(".adm-sidebar__menu");
  for (const name of ["回答一覧", "アカウント"]) {
    await focusByKeyboard(item(name));
    expect(await activeOutline(page), name).toEqual(COMMON_FOCUS_RING);
    expectInside(ringOf(await rectOf(item(name))), await rectOf(menu), `${name}の焦点の枠`);
  }
  // 項目の位置は余白をとる前と同じ（参照元: ロゴの欄との間 8px と、項目の欄の外側の余白の上 8px。下は下部の欄との間 8px）
  const logoBox = await rectOf(side.locator(".adm-sidebar__logo"));
  const bottomBox = await rectOf(side.locator(".adm-sidebar__bottom"));
  expectNear(
    (await rectOf(item("回答一覧"))).top - logoBox.bottom,
    16,
    "ロゴの欄の下端から回答一覧の上端",
  );
  expectNear(
    bottomBox.top - (await rectOf(item("アカウント"))).bottom,
    8,
    "アカウントの下端から下部の欄の上端",
  );

  // 組織内分類と在籍・退職の本文の余白は 30px（§2.4）。サイドメニューで移る
  for (const [name, path] of [
    ["組織内分類", "/admin/classification"],
    ["在籍・退職", "/admin/employment"],
  ] as const) {
    await item(name).click();
    await page.waitForURL((url) => url.pathname === path);
    await expectHeading(page, name);
    await expect(item(name), name).toHaveAttribute("aria-current", "page");
    expectNear((await rectOf(main)).left, 220, `${name}の本文の左`);
    await expectPadding(main, [30, 30, 30, 30], `${name}の本文の余白`);
  }

  // アカウント画面には管理者名と本文の「ログアウト」が出る（上の「無い」の確かめの文字と名前が、画面に出うるものであること）
  await item("アカウント").click();
  await page.waitForURL((url) => url.pathname === "/admin/account");
  await expectHeading(page, "アカウント");
  await expectPadding(main, [32, 32, 32, 32], "アカウントの本文の余白");
  await expect(page.getByRole("button", { name: "ログアウト" })).toHaveCount(1);
  await expect(main.getByRole("button", { name: "ログアウト" })).toBeVisible();
  await expect(main).toContainText("テストテスト 院長");
});

test("M7-misc-29 折りたたみ（1440×900）: ボタンで幅 77px・項目名が消え、ボタンの名前が「メニューを広げる」、ボタンは下部の欄の左右の中央（展開では左）。アイコンにマウスか焦点が来ると吹き出しに項目名。端の項目の焦点の枠が欄の縁で切れない。別の画面へ移っても折りたたみのまま、読み込み直すと展開", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const side = sidebar(page);
  const item = (name: string) => navItem(side, name);
  const bottom = side.locator(".adm-sidebar__bottom");
  const toggle = side.locator(".adm-sidebar__toggle");
  const main = page.getByRole("main");

  // 展開（初めの形。§2.3.4）: 名前「メニューをたたむ」・aria-expanded true・aria-controls はサイドメニュー。ボタンは左寄せで、左端は
  // 下部の欄の左 + 内側の余白 8px（§2.3.2）
  await expect(shell(page)).toHaveAttribute("data-menu", "auto");
  await expect(toggle).toHaveAccessibleName("メニューをたたむ");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const sideId = await side.getAttribute("id");
  expect(sideId).toBeTruthy();
  await expect(toggle).toHaveAttribute("aria-controls", sideId ?? "");
  expect(LEFT_JUSTIFY).toContain(await justifyOf(bottom));
  expectNear(
    (await rectOf(toggle)).left,
    (await rectOf(bottom)).left + 8,
    "展開の折りたたみのボタンの左",
  );

  // 折りたたむ: 幅 77px・本文の左 77px、項目名は見えない文字（幅 1px 以下。読み上げの名前には残る）、名前「メニューを広げる」、中央
  await toggle.click();
  await expect(shell(page)).toHaveAttribute("data-menu", "collapsed");
  await expect(toggle).toHaveAccessibleName("メニューを広げる");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  expectNear(widthOf(await rectOf(side)), 77, "折りたたみのサイドメニューの幅");
  expectNear((await rectOf(main)).left, 77, "折りたたみの本文の左");
  for (const name of NAV_NAMES) {
    expect(widthOf(await rectOf(item(name).locator(".adm-nav__label"))), name).toBeLessThanOrEqual(
      1,
    );
  }
  expect(await justifyOf(bottom)).toBe("center");

  // 吹き出し（§2.3.6）: 項目名を、アイコンの左上から左 + 36px・上 − 23px に出す（.admin-root の直下。読み上げない）
  const tooltip = page.locator(".admin-root > .adm-tooltip");
  const expectTooltip = async (name: string, how: string) => {
    await expect(tooltip, how).toHaveText(name);
    await expect(tooltip, how).toHaveAttribute("aria-hidden", "true");
    const icon = await rectOf(item(name).locator(".adm-nav__icon"));
    const box = await rectOf(tooltip);
    expectNear(box.left - icon.left, 36, `${how}の吹き出しの左`);
    expectNear(box.top - icon.top, -23, `${how}の吹き出しの上`);
  };
  // アイコンにマウス → 吹き出し。外れたら消える
  await item("組織内分類").locator(".adm-nav__icon").hover();
  await expectTooltip("組織内分類", "マウス");
  await page.mouse.move(700, 450);
  await expect(tooltip).toHaveCount(0);

  // キーボードの焦点でも出る。上下の端の項目の焦点の枠は、折りたたみでも項目の欄の中（§2.2.6）
  const menu = side.locator(".adm-sidebar__menu");
  for (const name of ["回答一覧", "アカウント"]) {
    await focusByKeyboard(item(name));
    expect(await activeOutline(page), name).toEqual(COMMON_FOCUS_RING);
    expectInside(
      ringOf(await rectOf(item(name))),
      await rectOf(menu),
      `折りたたみの${name}の焦点の枠`,
    );
    await expectTooltip(name, `${name}の焦点`);
  }
  // 焦点が項目から外れると消える（アカウントの次は折りたたみのボタン）
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  await expect(tooltip).toHaveCount(0);

  // 別の画面へ移っても折りたたみのまま（同じタブの中で保つ。§2.3.4）
  await item("組織内分類").click();
  await page.waitForURL((url) => url.pathname === "/admin/classification");
  await expectHeading(page, "組織内分類");
  await expect(shell(page)).toHaveAttribute("data-menu", "collapsed");
  expectNear(widthOf(await rectOf(side)), 77, "移った先のサイドメニューの幅");
  await expect(toggle).toHaveAccessibleName("メニューを広げる");

  // 読み込み直すと展開（初めの形に戻る）
  await page.reload();
  await expectHeading(page, "組織内分類");
  await expect(shell(page)).toHaveAttribute("data-menu", "auto");
  expectNear(widthOf(await rectOf(side)), 220, "読み込み直したサイドメニューの幅");
  await expect(toggle).toHaveAccessibleName("メニューをたたむ");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
});

test("M7-misc-30 1000×800: 初めは折りたたみ（幅 77px・本文の左 77px。ボタンの名前は「メニューを広げる」で、下部の欄の左右の中央）、本文の余白 32px。回答一覧のページが横に動かず、axe の重大・深刻な違反が無い", async ({
  page,
  adminOrg,
}) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await loginViaUi(page, adminOrg.ownerEmail);
  const side = sidebar(page);
  const main = page.getByRole("main");
  const toggle = side.locator(".adm-sidebar__toggle");

  // 画面の幅 700px 以上 1100px 未満の初めの形（§2.3.4。切り替えていないので data-menu は auto）
  await expect(shell(page)).toHaveAttribute("data-menu", "auto");
  expectNear(widthOf(await rectOf(side)), 77, "サイドメニューの幅");
  expectNear((await rectOf(main)).left, 77, "本文の左");
  await expect(toggle).toHaveAccessibleName("メニューを広げる");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(await justifyOf(side.locator(".adm-sidebar__bottom"))).toBe("center");
  // 画面の幅 992px 以上なので本文の余白は 32px（§2.4）
  await expectPadding(main, [32, 32, 32, 32], "本文の余白");
  await expectNoHorizontalScroll(page, "回答一覧（1000×800）");
  await expectAccessibleAdmin(page, "回答一覧（1000×800。折りたたみ）");
});

test("M7-misc-31 390×844: サイドメニューが無く上の帯（高さ 56px）、本文の余白（上 76px・左右 16px・下 10px。アカウント画面は上 72px・左右と下 16px）。「メニューを開く」で重ねたメニュー（板 220px と外側の部分。焦点は板の閉じるボタン）、板の端の項目の焦点の枠が欄の縁で切れない。Esc・外側の部分・2 つの閉じるボタンで閉じて焦点がメニューのボタンへ戻る。今の画面の項目で閉じ、ほかの項目は移った先で閉じている。回答一覧のページが横に動かず、メニューを開いた回答一覧で axe の重大・深刻な違反が無い", async ({
  page,
  adminOrg,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginViaUi(page, adminOrg.ownerEmail);
  const main = page.getByRole("main");
  const openButton = mobileBar(page).getByRole("button", { name: "メニューを開く" });
  const dialog = page.getByRole("dialog", { name: "メニュー" });
  const panel = mobileMenu(page).locator(".adm-mobile-menu__panel");
  const exit = mobileMenu(page).locator(".adm-mobile-menu__exit");
  // 「メニューを閉じる」は板の中と外側の部分の 2 つ
  const panelClose = panel.getByRole("button", { name: "メニューを閉じる" });
  const exitClose = exit.getByRole("button", { name: "メニューを閉じる" });
  const item = (name: string) => navItem(panel, name);

  // 狭い表示の枠（§2.3.5・§2.4）: サイドメニューは無く、上の帯は画面の上に幅いっぱい・高さ 56px
  await expect(sidebar(page)).toBeHidden();
  await expect(mobileBar(page)).toBeVisible();
  const bar = await rectOf(mobileBar(page));
  expectNear(bar.top, 0, "上の帯の上端");
  expectNear(bar.bottom - bar.top, 56, "上の帯の高さ");
  expectNear(bar.left, 0, "上の帯の左端");
  expectNear(bar.right, 390, "上の帯の右端");
  await expectPadding(main, [76, 16, 10, 16], "回答一覧の本文の余白");
  await expectNoHorizontalScroll(page, "回答一覧（390×844）");

  // 開く: aria-expanded が true になり、焦点は板の閉じるボタン。開いている間は html の overflow が hidden
  const overflowBefore = await htmlOverflow(page);
  expect(overflowBefore).not.toBe("hidden");
  await expect(openButton).toHaveAttribute("aria-expanded", "false");
  const open = async (step: string) => {
    await openButton.click();
    await expect(dialog, step).toBeVisible();
    await expect(openButton, step).toHaveAttribute("aria-expanded", "true");
    await expect(panelClose, step).toBeFocused();
    expect(await htmlOverflow(page), step).toBe("hidden");
  };
  // 移らずに閉じたとき: 閉じて、焦点はメニューのボタンへ戻り、html の overflow は元の値
  const expectClosedToButton = async (how: string) => {
    await expect(dialog, how).toBeHidden();
    await expect(openButton, how).toHaveAttribute("aria-expanded", "false");
    await expect(openButton, how).toBeFocused();
    expect(await htmlOverflow(page), how).toBe(overflowBefore);
  };
  await open("開く");
  // 板（幅 220px）と、残りの幅いっぱいの外側の部分
  const panelBox = await rectOf(panel);
  const exitBox = await rectOf(exit);
  expectNear(panelBox.left, 0, "板の左端");
  expectNear(widthOf(panelBox), 220, "板の幅");
  await expect(exit).toBeVisible();
  expectNear(exitBox.left, panelBox.right, "外側の部分の左端");
  expectNear(exitBox.right, 390, "外側の部分の右端");

  // 板の中の上下の端の項目の焦点の枠（§2.2.6）: 共通の焦点の枠で、外側の縁が板の項目の欄の中にある
  const panelMenu = panel.locator(".adm-sidebar__menu");
  for (const name of ["回答一覧", "アカウント"]) {
    await focusByKeyboard(item(name));
    expect(await activeOutline(page), name).toEqual(COMMON_FOCUS_RING);
    expectInside(
      ringOf(await rectOf(item(name))),
      await rectOf(panelMenu),
      `板の${name}の焦点の枠`,
    );
  }
  await expectAccessibleAdmin(page, "重ねて出すメニュー（390×844）");

  // 閉じ方（§2.3.5）: Esc、外側の部分（閉じるボタン以外）のクリック、外側の閉じるボタン、板の閉じるボタン
  await page.keyboard.press("Escape");
  await expectClosedToButton("Esc");
  await open("外側の部分を押す前");
  const exitNow = await rectOf(exit);
  await exit.click({
    position: { x: widthOf(exitNow) / 2, y: (exitNow.bottom - exitNow.top) / 2 },
  });
  await expectClosedToButton("外側の部分のクリック");
  await open("外側の閉じるボタンの前");
  await exitClose.click();
  await expectClosedToButton("外側の閉じるボタン");
  await open("板の閉じるボタンの前");
  await panelClose.click();
  await expectClosedToButton("板の閉じるボタン");

  // 今の画面の項目（同じ URL）: 押すと閉じ、URL は /admin のまま、焦点はメニューのボタン
  await open("今の画面の項目の前");
  await expect(item("回答一覧")).toHaveAttribute("aria-current", "page");
  await item("回答一覧").click();
  await expectClosedToButton("今の画面の項目");
  expect(new URL(page.url()).pathname).toBe("/admin");

  // ほかの項目: 行き先へ移り、移った先の画面ではメニューが閉じていて、html の overflow は元の値
  await open("ほかの項目の前");
  await item("組織内分類").click();
  await page.waitForURL((url) => url.pathname === "/admin/classification");
  await expectHeading(page, "組織内分類");
  await expect(dialog).toBeHidden();
  await expect(openButton).toHaveAttribute("aria-expanded", "false");
  expect(await htmlOverflow(page)).toBe(overflowBefore);

  // アカウント画面の本文の余白（§2.4。画面の幅 700px 未満のアカウントの余白）
  await page.goto("/admin/account");
  await expectHeading(page, "アカウント");
  await expectPadding(main, [72, 16, 16, 16], "アカウントの本文の余白");
});

test("ID なし 重ねて出すメニューを開いたまま画面の幅を 700px にすると閉じ、html の overflow が元の値に戻る。幅を戻しても開かない（11-8 §2.3.5）", async ({
  page,
  adminOrg,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginViaUi(page, adminOrg.ownerEmail);
  // 画面の幅 700px 以上では上の帯ごと隠れる（読み上げの木から外れる）ので、隠れていても引く
  const openButton = mobileBar(page).getByRole("button", {
    name: "メニューを開く",
    includeHidden: true,
  });
  const dialog = page.getByRole("dialog", { name: "メニュー" });
  const overflowBefore = await htmlOverflow(page);

  await openButton.click();
  await expect(dialog).toBeVisible();
  await expect(openButton).toHaveAttribute("aria-expanded", "true");
  expect(await htmlOverflow(page)).toBe("hidden");

  // 狭い表示でなくなる幅（700px。サイドメニューは折りたたみの形で出る）
  await page.setViewportSize({ width: 700, height: 844 });
  await expect(openButton).toBeHidden();
  await expect(dialog).toBeHidden();
  await expect(openButton).toHaveAttribute("aria-expanded", "false");
  expect(await htmlOverflow(page)).toBe(overflowBefore);
  await expect(sidebar(page)).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(openButton).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(openButton).toHaveAttribute("aria-expanded", "false");
});

test("ID なし タブの名前は回答一覧・組織内分類・在籍・退職・アカウント・結果詳細で「適性検査」（11-8 §2.1.1）。存在しない結果の結果詳細は見つからない画面で、HTTP の状態は 200（§2.1.2）", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  await expect(page).toHaveTitle("適性検査");
  for (const [path, heading] of [
    ["/admin/classification", "組織内分類"],
    ["/admin/employment", "在籍・退職"],
    ["/admin/account", "アカウント"],
  ] as const) {
    await page.goto(path);
    await expectHeading(page, heading);
    await expect(page, path).toHaveTitle("適性検査");
  }
  await page.goto(`/admin/results/${seedExam(adminOrg, 1).resultId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/様の診断結果$/);
  await expect(page).toHaveTitle("適性検査");

  // 本文の notFound() は読み込み中の表示（Suspense）の中で投げるので、HTTP の状態は 200 で、画面は見つからない画面（E-02）
  const response = await page.goto("/admin/results/e2e-no-such-result");
  expect(response?.status()).toBe(200);
  await expect(page.locator("main [role=alert]")).toHaveText("回答データが見つかりません");
  await expect(page).toHaveTitle("適性検査");
});

test("ID なし 書体（11-8 §2.2.2）: ログインから回答一覧までの書体の要求はどれも同じオリジンの /_next/static/media/ で、Inter を含む。Montserrat（400・500・700）も読めて、同じオリジンから読まれる。Google Fonts への要求と CSP の違反が無い", async ({
  page,
  adminOrg,
  baseURL,
}) => {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  const requests: Array<{ readonly url: URL; readonly type: string }> = [];
  page.on("request", (request) =>
    requests.push({ url: new URL(request.url()), type: request.resourceType() }),
  );
  const cspConsole: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) cspConsole.push(message.text());
  });

  await loginViaUi(page, adminOrg.ownerEmail);
  // 回答一覧を読み込み直し、その文書で CSP の違反の知らせ（securitypolicyviolation）を数える
  await page.addInitScript(() => {
    const violations: string[] = [];
    (window as unknown as { __cspViolations: string[] }).__cspViolations = violations;
    document.addEventListener("securitypolicyviolation", (event) => {
      violations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  await page.reload();
  await expectHeading(page, "回答一覧");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));

  // Montserrat は日本語の項目名には字形が無い（サイドメニューが見える幅の回答一覧では 400・500 のファイルを取りに行くが、1 年経過の
  // 帯の 700 は取りに行かない）ので、3 つの太さを英字で読ませる（返る書体が読み込み済みになる）
  const montserrat = await page.evaluate(async () => {
    const out: Array<{ readonly weight: string; readonly statuses: string[] }> = [];
    for (const weight of ["400", "500", "700"]) {
      const faces = await document.fonts.load(`${weight} 14px Montserrat`, "A");
      out.push({ weight, statuses: faces.map((face) => face.status) });
    }
    return out;
  });
  for (const { weight, statuses } of montserrat) {
    expect(statuses.length, `Montserrat ${weight}`).toBeGreaterThan(0);
    expect(statuses, `Montserrat ${weight}`).toEqual(statuses.map(() => "loaded"));
  }

  // 書体のファイルの要求（テストごとのブラウザのコンテキストなので、どの書体も初めて取りに行く）は、どれも同じオリジンの
  // /_next/static/media/。ファイル名は同梱の書体の名前（{書体}-{字の範囲}-{太さ}-normal）で、Inter と、Montserrat の 3 つの太さがある
  const fonts = requests.filter((r) => r.type === "font");
  expect(fonts.length).toBeGreaterThan(0);
  for (const { url } of fonts) {
    expect(url.origin, url.pathname).toBe(origin);
    expect(url.pathname.startsWith("/_next/static/media/"), url.pathname).toBe(true);
  }
  const fontFiles = fonts.map(({ url }) => url.pathname.split("/").at(-1) ?? "");
  expect(
    fontFiles.some((name) => name.startsWith("inter-")),
    fontFiles.join(" "),
  ).toBe(true);
  for (const { weight } of montserrat) {
    expect(
      fontFiles.some((name) => new RegExp(`^montserrat-[a-z-]+-${weight}-normal\\.`).test(name)),
      `Montserrat ${weight}: ${fontFiles.join(" ")}`,
    ).toBe(true);
  }
  expect(
    requests
      .filter(({ url }) => /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname))
      .map(({ url }) => url.href),
  ).toEqual([]);
  expect(cspConsole).toEqual([]);
  expect(
    await page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations),
  ).toEqual([]);
});

/**
 * 項目の欄（.adm-sidebar__menu）が縦にスクロールする高さで、scope（サイドメニューか重ねて出すメニューの板）の 4 項目を上から Tab で、
 * 下から Shift+Tab で順に移り、どの項目でも焦点の枠（項目の外へ 4px）が欄の縁の中にあることを確かめる（§2.2.6）。ブラウザは、焦点を
 * 移した項目の一部が欄の見える範囲（欄の scroll-padding を除いた範囲）からはみ出すと、欄を動かしてその縁に合わせる。焦点を移して欄が
 * 動いたことも確かめる（動かなければ、この確かめは縁に合わせる動きを通らない）
 */
async function expectMenuRingsInsideWhileScrolling(
  page: Page,
  scope: Locator,
  label: string,
): Promise<void> {
  const menu = scope.locator(".adm-sidebar__menu");
  const { clientHeight, scrollHeight } = await menu.evaluate((el) => ({
    clientHeight: el.clientHeight,
    scrollHeight: el.scrollHeight,
  }));
  expect(
    scrollHeight,
    `${label}: 項目の欄が縦にスクロールする（欄の高さ ${clientHeight}px）`,
  ).toBeGreaterThan(clientHeight);
  const scrollTops: number[] = [];
  const expectRingInside = async (name: string, how: string) => {
    const item = navItem(scope, name);
    await expect(item, `${label}: ${name}（${how}）`).toBeFocused();
    expect(await activeOutline(page), `${label}: ${name}（${how}）`).toEqual(COMMON_FOCUS_RING);
    expectInside(
      ringOf(await rectOf(item)),
      await rectOf(menu),
      `${label}: ${name}（${how}）の焦点の枠`,
    );
    scrollTops.push(await menu.evaluate((el) => el.scrollTop));
  };
  const [first, ...rest] = NAV_NAMES;
  await focusByKeyboard(navItem(scope, first));
  await expectRingInside(first, "最初");
  for (const name of rest) {
    await page.keyboard.press("Tab");
    await expectRingInside(name, "Tab");
  }
  for (const name of [...NAV_NAMES].reverse().slice(1)) {
    await page.keyboard.press("Shift+Tab");
    await expectRingInside(name, "Shift+Tab");
  }
  expect(Math.max(...scrollTops), `${label}: 焦点を移すと項目の欄が動く`).toBeGreaterThan(0);
}

test("ID なし 低い画面（展開 1440×300・折りたたみ 1000×300・重ねて出すメニュー 390×250）で項目の欄が縦にスクロールするとき、Tab と Shift+Tab で順に移った各項目の焦点の枠が欄の縁で切れない（11-8 §2.2.6、別表A の 1.2 版。11 総論 8.5）", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  await page.setViewportSize({ width: 1440, height: 300 });
  expectNear(widthOf(await rectOf(sidebar(page))), 220, "展開のサイドメニューの幅");
  await expectMenuRingsInsideWhileScrolling(page, sidebar(page), "展開（1440×300）");

  // 画面の幅 700px 以上 1100px 未満の初めの形（折りたたみ。§2.3.4）
  await page.setViewportSize({ width: 1000, height: 300 });
  expectNear(widthOf(await rectOf(sidebar(page))), 77, "折りたたみのサイドメニューの幅");
  await expectMenuRingsInsideWhileScrolling(page, sidebar(page), "折りたたみ（1000×300）");

  // 重ねて出すメニューの板（下部の欄が無く、項目の欄は板の下の余白 10px まで。§2.3.5）
  await page.setViewportSize({ width: 390, height: 250 });
  await mobileBar(page).getByRole("button", { name: "メニューを開く" }).click();
  const panel = mobileMenu(page).locator(".adm-mobile-menu__panel");
  await expect(panel).toBeVisible();
  await expectMenuRingsInsideWhileScrolling(page, panel, "重ねて出すメニュー（390×250）");
});

/** キーボードで焦点を移せる部品（本文の中で、見えているものを引く） */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * 狭い表示で文書を下まで動かしてから、本文の最後の部品から Shift+Tab で本文の部品を上へ順に戻り（本文の外の上の帯の「メニューを開く」に
 * 出るまで）、焦点のある部品の上端が上の帯の下端から 4px（焦点の枠のはみ出す幅）以上下にある（部品と焦点の枠が、画面の上に固定した帯の
 * 下に隠れない）ことを確かめる（§2.3.5・§2.2.6）。ブラウザは、焦点を移した部品の一部が画面の見える範囲（文書の scroll-padding-top を
 * 除いた範囲）からはみ出すと、文書を動かしてその縁に合わせる（動かす量は整数の px に丸めるので、0.5px までの差は許す）。焦点を移して
 * 文書が動いたことも確かめる
 */
async function expectFocusBelowMobileBar(page: Page, label: string): Promise<void> {
  const openButton = mobileBar(page).getByRole("button", { name: "メニューを開く" });
  const barBottom = (await rectOf(mobileBar(page))).bottom;
  expectNear(barBottom, 56, `${label}: 上の帯の下端`);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const scrollYs = new Set([await page.evaluate(() => window.scrollY)]);
  expect(Math.max(...scrollYs), `${label}: 文書が下へ動く`).toBeGreaterThan(0);
  await focusByKeyboard(page.getByRole("main").locator(FOCUSABLE).filter({ visible: true }).last());
  let visited = 0;
  for (; visited < 300; visited += 1) {
    const now = await page.evaluate(() => {
      const el = document.activeElement;
      return {
        inMain: el !== null && el.closest("main") !== null,
        name: `${el?.tagName.toLowerCase() ?? ""}「${(el?.getAttribute("aria-label") ?? el?.textContent ?? "").trim().slice(0, 20)}」`,
        top: el?.getBoundingClientRect().top ?? Number.NaN,
        scrollY: window.scrollY,
      };
    });
    if (!now.inMain) break;
    scrollYs.add(now.scrollY);
    expect(
      now.top,
      `${label}: ${visited + 1} 個目の ${now.name}の上端（帯の下端 ${barBottom}px と焦点の枠の 4px より下）`,
    ).toBeGreaterThanOrEqual(barBottom + 4 - 0.5);
    await page.keyboard.press("Shift+Tab");
  }
  expect(visited, `${label}: 本文の部品を戻った数`).toBeGreaterThan(0);
  await expect(openButton, `${label}: 本文の先頭の部品の次は上の帯のボタン`).toBeFocused();
  expect(scrollYs.size, `${label}: 焦点を移すと文書が動く`).toBeGreaterThan(1);
}

test("ID なし 狭い表示（390×844）で文書を下まで動かしてから Shift+Tab で本文の部品を上へ戻ると、焦点のある部品の上端が上の帯の下端から 4px 以上下にあり、部品と焦点の枠が帯の下に隠れない（回答一覧・在籍・退職・アカウント。11-8 §2.3.5・§2.2.6、別表A の 1.2 版）", async ({
  page,
  adminOrg,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginViaUi(page, adminOrg.ownerEmail);
  await expect(resultRows(page).first()).toBeVisible();
  await expectFocusBelowMobileBar(page, "回答一覧");
  for (const [path, heading] of [
    ["/admin/employment", "在籍・退職"],
    ["/admin/account", "アカウント"],
  ] as const) {
    await page.goto(path);
    await expectHeading(page, heading);
    await expectFocusBelowMobileBar(page, heading);
  }
});

/**
 * 画面を移るときの RSC の要求（RSC: 1。先読みを除く）のうち、道筋が path の最初の 1 つを、release を呼ぶまで送り出さずに止める（要求
 * がサーバに届くまでの遅れの代わり）。held は止めた時に解ける。release は止めた要求を送り出す。done は、それまでに出た、道筋が path の
 * RSC の要求（先読みを除く。止めた 1 つを含む）の数を返し、数えるのをやめる（移る操作がリンクの遷移と自前の遷移の 2 つを走らせると 2 に
 * なる）。移った先の本文が出てから呼ぶ（そのあとに出た要求は数えない）。route は外さずに置いたままにする（理由は支援の routeOnce の説明）
 */
async function holdNavigation(
  page: Page,
  path: string,
): Promise<{
  readonly held: Promise<void>;
  readonly release: () => Promise<void>;
  readonly done: () => Promise<number>;
}> {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  let caught!: () => void;
  const held = new Promise<void>((resolve) => {
    caught = resolve;
  });
  let sent!: () => void;
  const continued = new Promise<void>((resolve) => {
    sent = resolve;
  });
  let waiting = true;
  let counting = true;
  let navigations = 0;
  const handler = async (route: Route): Promise<void> => {
    if (!counting) return route.fallback();
    const headers = route.request().headers();
    const prefetch =
      headers["next-router-prefetch"] === "1" ||
      headers["next-router-segment-prefetch"] !== undefined;
    if (headers["rsc"] === "1" && !prefetch) navigations += 1;
    if (waiting && headers["rsc"] === "1" && !prefetch) {
      waiting = false;
      caught();
      await gate;
      await route.continue();
      sent();
      return;
    }
    await route.continue();
  };
  await page.route((url) => url.pathname === path, handler);
  return {
    held,
    release: async () => {
      open();
      await continued;
    },
    done: async () => {
      counting = false;
      return navigations;
    },
  };
}

/** 読み込み中の表示（§2.6。scope の中） */
const loaderIn = (scope: Page | Locator): Locator => scope.locator(".adm-loader");

type LoaderWatch = typeof window & { __loaderGone?: boolean; __loaderWatch?: MutationObserver };

/**
 * 呼んだ時から、読み込み中の表示（.adm-loader）が文書から 1 つも無くなったことがあるかを記録する（MutationObserver。描画の途中の一瞬も
 * 取りこぼさない）。loaderWentAway で読む
 */
async function watchLoaderGone(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as LoaderWatch;
    w.__loaderWatch?.disconnect();
    w.__loaderGone = document.querySelector(".adm-loader") === null;
    w.__loaderWatch = new MutationObserver(() => {
      if (document.querySelector(".adm-loader") === null) w.__loaderGone = true;
    });
    w.__loaderWatch.observe(document.documentElement, { childList: true, subtree: true });
  });
}

/** watchLoaderGone を呼んでから、読み込み中の表示が 1 つも無くなったことがあったか（記録をやめる） */
const loaderWentAway = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const w = window as LoaderWatch;
    w.__loaderWatch?.disconnect();
    return w.__loaderGone === true;
  });

// 移る間の読み込み中の表示（11-8 §2.6・§2.3.7 の 1.2 版）。本文の Suspense の代わりの表示だけでは、押してから応答の始めが届くまでと、
// 今の画面の項目で同じ URL を開き直す間は前の画面のままだった（手元の build で確かめた）ので、枠の中から移る操作（next/link と
// router.push）の遷移の間も出すようにした。移るときの要求を止めて、応答が届く前（URL も前の画面のまま）に出ていること、応答が届いて
// 本文ができると消えること、移る要求が 1 つだけ（重ねて出すメニューがリンクの遷移を止めて自分で移ること）を、標準の枠のサイドメニュー・
// 同じ URL・行のクリック（router.push）、結果詳細の枠の「回答一覧に戻る」（リンク）と経年比較の受験回の切り替え（router.push）、
// 開いたままの重ねて出すメニュー・重ねて出すメニューの今の画面の項目・移る間に Esc で閉じた重ねて出すメニューで確かめる。折りたたみの
// サイドメニューで、キーボードで押した項目に焦点が残っても、移る間は吹き出しを出さないこと（読み込み中の表示より上に重なるため。§2.3.6
// の 1.2 版）も確かめる
test("ID なし 画面を移る間は、押してから本文ができるまで読み込み中の表示を出し、移る要求は 1 つ: サイドメニューで別の画面へ・今の画面の項目で同じ URL を開き直す・回答一覧の行から結果詳細へ・結果詳細の「回答一覧に戻る」・経年比較の受験回の切り替え（1440×900）、折りたたみ（1000×800）のサイドメニューでキーボードで移る間は吹き出しを出さない、重ねて出すメニューを開いたまま別の画面へ（390×844。メニューの中に出て、移ってから閉じる）・重ねて出すメニューの今の画面の項目で開き直す（メニューが閉じて枠の上に出る）・移る間に Esc でメニューを閉じても枠の上に出たまま（11-8 §2.6・§2.3.7・§2.3.6・§2.3.5）", async ({
  page,
  adminOrg,
}) => {
  // 経年比較の受験回の切り替えのための 2 回の受験（1 回目と、それを前回にした同じ人の再受験）
  const first = seedExam(adminOrg, 1);
  const second = addReexam(adminOrg, first.resultId, 1);
  await loginViaUi(page, adminOrg.ownerEmail);
  await expectHeading(page, "回答一覧");
  const side = sidebar(page);

  // サイドメニューで別の画面へ
  let hold = await holdNavigation(page, "/admin/classification");
  await navItem(side, "組織内分類").click();
  await hold.held;
  await expect(loaderIn(page)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "読み込んでいます" })).toHaveCount(1);
  await expect(page).toHaveURL(/\/admin$/);
  await hold.release();
  await expectHeading(page, "組織内分類");
  await expect(loaderIn(page)).toHaveCount(0);
  expect(await hold.done(), "サイドメニューで別の画面へ移る要求").toBe(1);

  // 今の画面の項目で同じ URL を開き直す
  hold = await holdNavigation(page, "/admin/classification");
  await navItem(side, "組織内分類").click();
  await hold.held;
  await expect(loaderIn(page)).toBeVisible();
  await hold.release();
  await expect(loaderIn(page)).toHaveCount(0);
  await expectHeading(page, "組織内分類");
  expect(await hold.done(), "今の画面の項目で開き直す要求").toBe(1);

  // 回答一覧の行のクリック（リンクの外。router.push）で結果詳細へ
  await navItem(side, "回答一覧").click();
  await expectHeading(page, "回答一覧");
  await expect(loaderIn(page)).toHaveCount(0);
  const row = resultRows(page).first();
  const href = await row.locator("a.rl-name").getAttribute("href");
  expect(href).toMatch(/^\/admin\/results\//);
  hold = await holdNavigation(page, href!);
  await row.locator(".rl-td--type").click();
  await hold.held;
  await expect(loaderIn(page)).toBeVisible();
  await expect(page).toHaveURL(/\/admin$/);
  await hold.release();
  await expect(page.locator("#rd")).toBeVisible();
  await expect(loaderIn(page)).toHaveCount(0);
  expect(await hold.done(), "行のクリックで結果詳細へ移る要求").toBe(1);

  // 結果詳細の枠（frame "detail"）の「回答一覧に戻る」（リンク）で回答一覧へ
  hold = await holdNavigation(page, "/admin");
  await resultDetail(page).back.click();
  await hold.held;
  await expect(loaderIn(page)).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/results\//);
  await hold.release();
  await expectHeading(page, "回答一覧");
  await expect(loaderIn(page)).toHaveCount(0);
  expect(await hold.done(), "「回答一覧に戻る」で移る要求").toBe(1);

  // 経年比較の受験回の切り替え（router.push）で、2 回目の結果詳細から 1 回目の結果詳細へ
  await openResultDetail(page, second.resultId, "?ai=longitudinal", "none");
  const exams = longitudinal(page).exams;
  await expect(exams).toHaveCount(2);
  await expect(exams.nth(1)).toHaveAttribute("aria-current", "true");
  hold = await holdNavigation(page, `/admin/results/${first.resultId}`);
  await exams.nth(0).click();
  await hold.held;
  await expect(loaderIn(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/admin/results/${second.resultId}\\?`));
  await hold.release();
  await page.waitForURL((url) => url.pathname === `/admin/results/${first.resultId}`);
  await expect(exams.nth(0)).toHaveAttribute("aria-current", "true");
  await expect(loaderIn(page)).toHaveCount(0);
  expect(await hold.done(), "受験回の切り替えで移る要求").toBe(1);

  // 1000×800（折りたたみ）: キーボードで項目を押すと焦点が項目に残るが、移る間は吹き出しを出さない（読み込み中の表示より上に重なる
  // ため。§2.3.6 の 1.2 版）。同じ URL を開き直したあとは、焦点が残った項目の吹き出しがまた出る
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto("/admin");
  await expectHeading(page, "回答一覧");
  const tooltip = page.locator(".admin-root > .adm-tooltip");
  await focusByKeyboard(navItem(side, "組織内分類"));
  await expect(tooltip).toHaveText("組織内分類");
  hold = await holdNavigation(page, "/admin/classification");
  await page.keyboard.press("Enter");
  await hold.held;
  await expect(loaderIn(page)).toBeVisible();
  await expect(navItem(side, "組織内分類")).toBeFocused();
  await expect(tooltip).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin$/);
  await hold.release();
  await expectHeading(page, "組織内分類");
  await expect(loaderIn(page)).toHaveCount(0);
  expect(await hold.done(), "キーボードで別の画面へ移る要求").toBe(1);
  await focusByKeyboard(navItem(side, "組織内分類"));
  await expect(tooltip).toHaveText("組織内分類");
  hold = await holdNavigation(page, "/admin/classification");
  await page.keyboard.press("Enter");
  await hold.held;
  await expect(loaderIn(page)).toBeVisible();
  await expect(navItem(side, "組織内分類")).toBeFocused();
  await expect(tooltip).toHaveCount(0);
  await hold.release();
  await expect(loaderIn(page)).toHaveCount(0);
  await expect(tooltip).toHaveText("組織内分類");
  expect(await hold.done(), "キーボードで同じ URL を開き直す要求").toBe(1);

  // 390×844: 重ねて出すメニューを開いたまま別の画面へ。メニュー（最上層）の中に出て、移った先ではメニューが閉じている
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin");
  await expectHeading(page, "回答一覧");
  const openMenu = mobileBar(page).getByRole("button", { name: "メニューを開く" });
  await openMenu.click();
  await expect(mobileMenu(page)).toHaveAttribute("open", "");
  hold = await holdNavigation(page, "/admin/employment");
  await navItem(mobileMenu(page), "在籍・退職").click();
  await hold.held;
  await expect(loaderIn(mobileMenu(page))).toBeVisible();
  await expect(mobileMenu(page)).toHaveAttribute("open", "");
  await hold.release();
  await expectHeading(page, "在籍・退職");
  await expect(loaderIn(page)).toHaveCount(0);
  await expect(mobileMenu(page)).not.toHaveAttribute("open", "");
  expect(await hold.done(), "重ねて出すメニューで別の画面へ移る要求").toBe(1);

  // 390×844: 重ねて出すメニューの今の画面の項目（同じ URL）。押すとメニューが閉じ、開き直す間は枠の上に出る
  await openMenu.click();
  await expect(mobileMenu(page)).toHaveAttribute("open", "");
  hold = await holdNavigation(page, "/admin/employment");
  await navItem(mobileMenu(page), "在籍・退職").click();
  await hold.held;
  await expect(mobileMenu(page)).not.toHaveAttribute("open", "");
  await expect(loaderIn(page)).toBeVisible();
  await hold.release();
  await expect(loaderIn(page)).toHaveCount(0);
  await expectHeading(page, "在籍・退職");
  expect(await hold.done(), "重ねて出すメニューの今の画面の項目で開き直す要求").toBe(1);

  // 390×844: 重ねて出すメニューを開いたまま別の画面へ移る間に Esc でメニューを閉じても、移った先の本文ができるまで、枠の上の読み込み中の
  // 表示が出たまま（メニューの中の表示はメニューと一緒に消える）。閉じてから要求を放すまでに、読み込み中の表示が 1 度でも無くなったかを
  // 記録して見る（閉じたあとの描画は 2 回に分かれうるので、途中の 1 回だけを見て通らないように）
  await openMenu.click();
  await expect(mobileMenu(page)).toHaveAttribute("open", "");
  hold = await holdNavigation(page, "/admin/classification");
  await navItem(mobileMenu(page), "組織内分類").click();
  await hold.held;
  await expect(loaderIn(mobileMenu(page))).toBeVisible();
  await watchLoaderGone(page);
  await page.keyboard.press("Escape");
  await expect(mobileMenu(page)).not.toHaveAttribute("open", "");
  await nextFrames(page);
  await expect(loaderIn(page)).toHaveCount(1);
  await expect(loaderIn(page)).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/employment$/);
  expect(
    await loaderWentAway(page),
    "Esc でメニューを閉じてから要求を放すまでに、読み込み中の表示が無くなった",
  ).toBe(false);
  await hold.release();
  await expectHeading(page, "組織内分類");
  await expect(loaderIn(page)).toHaveCount(0);
  expect(await hold.done(), "移る間に Esc で閉じた重ねて出すメニューで移る要求").toBe(1);
});

/** 失敗の画面の見出しと文（受験者の画面の予期しない失敗と同じ 2 つ） */
const ERROR_TITLE = "エラーが発生しました";
const ERROR_BODY = "時間をおいて、もう一度お試しください。";

/** 見えている文字（行ごと。空の行は除く） */
const visibleLines = async (target: Locator): Promise<string[]> =>
  (await target.innerText())
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

/**
 * 管理画面の失敗の画面: 本文は見出し 1 と 1 文だけ（読み上げは role="alert"。ボタンもリンクも無い）で、サイドメニュー（current の項目が
 * 選ばれている）と合わせて、画面に見える文字はこれで全部（例外の中身や番号が無い）
 */
async function expectErrorScreen(page: Page, current: string, label: string): Promise<void> {
  const main = page.getByRole("main");
  await expect(page.getByRole("heading", { level: 1 }), label).toHaveText(ERROR_TITLE);
  await expect(main.getByRole("alert"), label).toHaveText(ERROR_TITLE + ERROR_BODY);
  await expect(main.locator("a, button"), label).toHaveCount(0);
  await expect(loaderIn(page), label).toHaveCount(0);
  await expect(navItem(sidebar(page), current), label).toHaveAttribute("aria-current", "page");
  expect(await visibleLines(page.locator("body")), label).toEqual([
    "適性検査",
    ...NAV_NAMES,
    ERROR_TITLE,
    ERROR_BODY,
  ]);
  await expect(page, label).toHaveTitle("適性検査");
  await expect(page.locator("html"), label).toHaveAttribute("lang", "ja");
}

/** これから始まる、ページの読み込み（画面の中の遷移を除く）を集める */
const watchPageLoads = (page: Page) => watchRequests(page, (r) => r.isNavigationRequest());

/**
 * これから画面が変わるたびに、出ているもの（見出し 1 の文字。読み込み中の表示があれば「読み込み中」）を、今のページが替わるまで覚える。返す
 * 関数で読む。sessionStorage に置くので、ページを読み込み直したあとに読める（読み込みを待つ間は、Playwright からページの中を見られない）。
 * name は記録の名前（同じページで 2 度目からも、前の記録と混ざらないように、1 つのテストの中で変える）
 */
async function recordScreens(page: Page, name: string): Promise<() => Promise<string[]>> {
  const key = `e2e-screens-${name}`;
  await page.evaluate((storageKey) => {
    const seen: string[] = [];
    const look = () => {
      const now =
        document.querySelector(".adm-loader") === null
          ? (document.querySelector("h1")?.textContent ?? "")
          : "読み込み中";
      if (seen.at(-1) === now) return;
      seen.push(now);
      sessionStorage.setItem(storageKey, JSON.stringify(seen));
    };
    look();
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
  }, key);
  return () => page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) ?? "[]") as string[], key);
}

test("ID なし 失敗の画面（サーバの一時的な失敗。認可の文書が読めない）: 画面を移ったときも、ページを開いたとき（HTTP 500）も、日本語の見出しと 1 文を出し、サイドメニューを残す。サーバが直ったあとは、今の画面の項目で開き直しても（要求は 1 つ。まだ直っていなければ、もう一度失敗の画面）、別の画面へ移ってブラウザの「戻る」で戻っても（ページを 1 回だけ読み込み直す）、ふつうに開ける。どちらも、待つ間は読み込み中の表示で、前の失敗の文をもう一度見せない", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const side = sidebar(page);
  const loads = watchPageLoads(page);
  // ログインしている責任者の文書を壊すと、どの画面も、枠を描く前の認可で失敗する
  const breakAuth = () => breakDocument("adminUsers", adminOrg.ownerUid, "displayName");

  // 画面を移ったとき → 今の画面の項目で開き直す（まだ直っていないときと、直ったあと）
  let repair = await breakAuth();
  await navItem(side, "組織内分類").click();
  await expectErrorScreen(page, "組織内分類", "移ったときの失敗");
  await expect(page).toHaveURL(/\/admin\/classification$/);
  /** 今の画面の項目で開き直す。next は、開き直したあとの見出し 1 */
  const reopen = async (label: string, next: string) => {
    const hold = await holdNavigation(page, "/admin/classification");
    const screens = await recordScreens(page, label);
    await navItem(side, "組織内分類").click();
    await hold.held;
    await expect(loaderIn(page), label).toBeVisible();
    await hold.release();
    await expect(loaderIn(page), label).toHaveCount(0);
    await expectHeading(page, next);
    await nextFrames(page);
    expect(await screens(), label).toEqual([ERROR_TITLE, "読み込み中", next]);
    expect(await hold.done(), `${label}の要求`).toBe(1);
  };
  await reopen("まだ直っていないときの開き直し", ERROR_TITLE);
  await expectErrorScreen(page, "組織内分類", "開き直しても失敗");
  await repair();
  await reopen("直ったあとの開き直し", "組織内分類");

  // 別の画面へ移り、ブラウザの「戻る」で失敗した画面に戻る（前の失敗の文を見せずに、ページごと読み込み直す）
  repair = await breakAuth();
  await navItem(side, "アカウント").click();
  await expectErrorScreen(page, "アカウント", "もう一度、移ったときの失敗");
  await repair();
  await navItem(side, "回答一覧").click();
  await expectHeading(page, "回答一覧");
  await expect(loaderIn(page)).toHaveCount(0);
  expect(loads.map(pathOf), "ここまでは、画面の中の遷移だけ").toEqual([]);
  const screens = await recordScreens(page, "「戻る」");
  await page.goBack();
  await expectHeading(page, "アカウント");
  await expect(loaderIn(page)).toHaveCount(0);
  expect(await screens(), "「戻る」から読み込み直すまで").toEqual(["回答一覧", "読み込み中"]);
  expect(loads.splice(0).map(pathOf), "「戻る」のあとの読み込み").toEqual(["/admin/account"]);

  // 「戻る」で来たときに、まだ直っていなければ、読み込み直したあとに失敗の画面（読み込み直しは続かない）
  repair = await breakAuth();
  await navItem(side, "在籍・退職").click();
  await expectErrorScreen(page, "在籍・退職", "三度目の失敗");
  await repair();
  await navItem(side, "回答一覧").click();
  await expectHeading(page, "回答一覧");
  repair = await breakAuth();
  await page.goBack();
  await expectErrorScreen(page, "在籍・退職", "「戻る」でもまだ失敗");
  expect(loads.splice(0).map(pathOf), "まだ失敗したとき").toEqual(["/admin/employment"]);

  // ページを開いたとき。応答は 500 のままで、例外の文（サーバのログにだけ残る）を含まない
  const response = await page.goto("/admin");
  expect(response?.status()).toBe(500);
  expect(await response?.text()).not.toContain("displayName がありません");
  await expectErrorScreen(page, "回答一覧", "ページを開いたときの失敗");
  expect(loads.map(pathOf), "開いたとき").toEqual(["/admin"]);
  await repair();
  await page.reload();
  await expectHeading(page, "回答一覧");
});

test("ID なし 失敗の画面（移った先の画面の JS のファイルが読めなかったとき）: 失敗の画面を出す。読めるようになったあとに今の画面の項目で開き直すと、ページを 1 回だけ読み込み直して、ふつうに開ける（Next.js は、読めなかったファイルを取り直さない）", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const loads = watchPageLoads(page);
  await routeOnce(page, "/classification/page-*.js", (route) => route.abort());
  await navItem(sidebar(page), "組織内分類").click();
  await expectErrorScreen(page, "組織内分類", "JS のファイルが読めなかったとき");
  expect(loads.map(pathOf), "失敗の画面を出しただけ").toEqual([]);
  await navItem(sidebar(page), "組織内分類").click();
  await expectHeading(page, "組織内分類");
  expect(loads.map(pathOf), "開き直したとき").toEqual(["/admin/classification"]);
});

test("ID なし 失敗の画面（本文の失敗。枠を送ったあとなので HTTP 200）: アカウント画面（管理者一覧が読めない）と結果詳細（結果が読めない。ふだんサイドメニューの無い枠でも、サイドメニューを出して回答一覧へ戻れる）。1440×900 と 390×844 で、ページが横に動かず、axe の重大・深刻な違反が無い。390×844 では上の帯のメニューから開き直せる", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const side = sidebar(page);

  // アカウント画面: 管理者一覧に載る、もう 1 人の管理者の文書を壊す（ログインしている責任者の認可は通る）
  const repairList = await breakDocument("adminUsers", adminOrg.adminUid, "displayName");
  await navItem(side, "アカウント").click();
  await expectErrorScreen(page, "アカウント", "アカウント画面へ移ったとき");
  await expectAccessibleAdmin(page, "失敗の画面（1440×900）");
  await navItem(side, "組織内分類").click();
  await expectHeading(page, "組織内分類");
  const account = await page.goto("/admin/account");
  expect(account?.status()).toBe(200);
  expect(await account?.text()).not.toContain("displayName がありません");
  await expectErrorScreen(page, "アカウント", "アカウント画面を開いたとき");

  // 狭い表示: 上の帯の下に同じ見出しと文。直ったあと、重ねて出すメニューの今の画面の項目で開き直す
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(mobileBar(page)).toBeVisible();
  await expect(side).toBeHidden();
  expect(await visibleLines(page.locator("body"))).toEqual(["適性検査", ERROR_TITLE, ERROR_BODY]);
  await expectNoHorizontalScroll(page, "失敗の画面（390×844）");
  await expectAccessibleAdmin(page, "失敗の画面（390×844）");
  await repairList();
  await mobileBar(page).getByRole("button", { name: "メニューを開く" }).click();
  await navItem(mobileMenu(page), "アカウント").click();
  await expectHeading(page, "アカウント");
  await expect(loaderIn(page)).toHaveCount(0);

  // 結果詳細
  await page.setViewportSize({ width: 1440, height: 900 });
  const { resultId } = seedExam(adminOrg, 1);
  const repairResult = await breakDocument("results", resultId, "risks");
  const detail = await page.goto(`/admin/results/${resultId}`);
  expect(detail?.status()).toBe(200);
  await expectErrorScreen(page, "回答一覧", "結果詳細を開いたとき");
  await repairResult();
  await navItem(side, "回答一覧").click();
  await expectHeading(page, "回答一覧");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/様の診断結果$/);
});

test("ID なし いちばん外の失敗の画面: 受験者登録（サイトのトップ /。error.tsx の無い所）の画面の部品で例外が出ると、枠の無い日本語の見出しと 1 文だけになる（題・言語・画面の幅の指定がある）。例外の文は出さず、axe の重大・深刻な違反が無い", async ({
  page,
}) => {
  // 受験者登録は、開いたときにサーバのデータを読まないので、ブラウザの側で例外を起こす（画面を出したときに見出しへ焦点を移す処理を止める）
  await page.addInitScript(() => {
    HTMLHeadingElement.prototype.focus = () => {
      throw new Error("E2E の例外の文");
    };
  });
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ERROR_TITLE);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(ERROR_TITLE + ERROR_BODY);
  expect(await visibleLines(page.locator("body"))).toEqual([ERROR_TITLE, ERROR_BODY]);
  await expect(page.locator("a, button, input")).toHaveCount(0);
  await expect(page).toHaveTitle("適性検査");
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await expect(page.locator("meta[name=viewport]")).toHaveAttribute(
    "content",
    "width=device-width, initial-scale=1",
  );
  await expectAccessibleAdmin(page, "いちばん外の失敗の画面");
});

/** 無いアドレスの画面の見出しと文 */
const NOT_FOUND_TITLE = "ページが見つかりません";
const NOT_FOUND_BODY = "アドレス（URL）が正しいか、もう一度ご確認ください。";

/** head のタブの絵の link */
const iconLinks = (page: Page): Promise<string[]> =>
  page.locator('head link[rel*="icon"]').evaluateAll((els) => els.map((el) => el.outerHTML));

test("ID なし 無いアドレス: どのページにも当たらない URL（/ の下・/exam の下・/admin の下）を開くと、HTTP 404 で、日本語の見出しと 1 文だけの画面になる（ボタンもリンクも無い。題とタブの絵は、ほかの画面と同じ）。ログインしていない人にも出る（/admin の下は、先にログイン画面へ移り、ログインすると出る）。1440×900 と 390×844 で、axe の重大・深刻な違反が無く、ページが横に動かない。サイドメニューで移った先が無くなっていたときも、ページを読み込み直してこの画面になり、ブラウザの「戻る」で前の画面に戻れる", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  /** 開いたあとの画面（label は、開いた URL など） */
  const expectNotFound = async (label: string) => {
    await expect(page.getByRole("heading", { level: 1 }), label).toHaveText(NOT_FOUND_TITLE);
    expect(await visibleLines(page.locator("body")), label).toEqual([
      NOT_FOUND_TITLE,
      NOT_FOUND_BODY,
    ]);
    await expect(page.locator("a, button, input"), label).toHaveCount(0);
    await expect(page.locator("body"), label).toHaveCSS("margin", "0px"); // 地の色が、画面の端まである
    await expect(page, label).toHaveTitle("適性検査");
    await expect(page.locator("html"), label).toHaveAttribute("lang", "ja");
  };
  const open = async (path: string) => {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expectNotFound(path);
  };

  // ログインしていない人
  await page.goto("/");
  const icons = await iconLinks(page);
  expect(icons.length).toBeGreaterThan(0);
  await open("/no-such-page");
  expect(await iconLinks(page)).toEqual(icons);
  await expectNoHorizontalScroll(page, "1440×900");
  await expectAccessibleAdmin(page, "無いアドレスの画面（1440×900）");
  await open("/exam/no-such-session/no-such-page");
  await page.goto("/admin/no-such-page");
  await expect(page).toHaveURL((url) => url.pathname === "/admin/login");
  await submitLogin(page, adminOrg.ownerEmail);
  await page.waitForURL((url) => url.pathname === "/admin/no-such-page");
  await expectNotFound("ログインして着いたとき");

  // ログインした人。狭い幅でも見る
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/admin/no-such-page", "/exam/no-such-session/no-such-page", "/no-such"]) {
    await open(path);
    await expectNoHorizontalScroll(page, `${path}（390×844）`);
  }
  await expectAccessibleAdmin(page, "無いアドレスの画面（390×844）");

  // 画面の中の移動: 「組織内分類」の画面がサーバから無くなった形にする（応答を、無いアドレスのものに替える）。画面の中の移動の要求（RSC）が
  // 404 なので、Next.js は、同じ URL のページを読み込み直す
  await page.setViewportSize({ width: 1440, height: 900 });
  let gone = true;
  await page.route(
    (url) => url.pathname === "/admin/classification",
    async (route) => {
      if (!gone) return route.fallback();
      const url = new URL("/admin/no-such-page", route.request().url()).href;
      await route.fulfill({ response: await route.fetch({ url }) });
    },
  );
  await page.goto("/admin");
  await expectHeading(page, "回答一覧");
  const loads = watchPageLoads(page);
  await navItem(sidebar(page), "組織内分類").click();
  await expectNotFound("画面の中で移ったとき");
  await expect(page).toHaveURL(/\/admin\/classification$/);
  expect(loads.map(pathOf), "読み込み直したページ").toEqual(["/admin/classification"]);
  // 戻った先のサイドメニューの先読みは、替えずに通す（替える応答を取りに行っている間にテストが終わると、Playwright が失敗にする）
  gone = false;
  await page.goBack();
  await expectHeading(page, "回答一覧");

  expect(errors, "ページの誤り").toEqual([]);
});
