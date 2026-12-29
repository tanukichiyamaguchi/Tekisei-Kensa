// M7-list-39 チーム・除外、M7-list-40 区分・入社日・退職日、M7-list-41 ⋮メニュー、M7-list-42 役職、M7-list-43 削除、
// M7-list-44 利用履歴（11-2 §5.3。E-16・E-17 の改め。§2.10〜§2.18・§2.20）。ID なし: 日付の欄にキーで続けて打ったときと、ポップアップと
// メニューを続けて押したとき（2 回目が下の一覧の行に当たらない）・開くボタンでキーを押し続けたとき・中から背景まで引きずって離したとき（06 §2.4。
// 共通の部品なので、結果詳細の類似分析・アカウント画面のパスワードの変更・在籍・退職の「変更」・組織内分類の詳細パネルもここで見る）。
// 再受験のつながりは、seed:local と同じリポジトリの関数で前回の候補を付けて登録・送信して作る（直接は書かない）
import type { Locator, Page } from "@playwright/test";

import {
  accountPage,
  addReexam,
  alertToast,
  datesDialog,
  emEdit,
  emEditButton,
  emRow,
  emTab,
  expect,
  expectToastGoneAfter,
  isAuthApi,
  isSimilarityPath,
  loginViaUi,
  menuItem,
  moreButton,
  nextFrames,
  obLegend,
  obPanel,
  openAccountPage,
  openDialog,
  openResultDetail,
  openSimilarity,
  pathOf,
  pauseClock,
  popupMenu,
  rectOf,
  resetDialog,
  resultDetail,
  resultRows,
  rowOf,
  seedExam,
  seedName,
  similarityDialog,
  statusChip,
  statusToast,
  test,
  todayInTokyo,
  watchPageErrors,
  watchRequests,
} from "../support/admin-ui";
import {
  centerOf,
  holdKey,
  PRESS_TWICE,
  pressLater,
  watchClicks,
  type Point,
} from "../support/presses";

const isPatch = (url: string, method: string) =>
  method === "PATCH" && url.includes("/api/v1/admin/respondents/");

test("M7-list-39 チームの変更と未設定への戻し、除外のスイッチは通知を出して保存され、失敗すると元に戻る", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const name = seedName(6);
  const team = rowOf(page, name).getByRole("combobox", { name: `${name}のチーム` });
  await expect(team).toHaveValue("");

  // 通知は 2.2 秒で消える（§2.20。時計を止めて出し、進めて見る）
  await page.clock.install();
  await pauseClock(page);
  const [patch] = await Promise.all([
    page.waitForResponse((r) => isPatch(r.url(), r.request().method())),
    team.selectOption("A"),
  ]);
  expect(patch.request().postDataJSON()).toEqual({ teamCode: "A" });
  expect(patch.status()).toBe(200);
  await expect(statusToast(page)).toHaveText(`${name}さんをAチームにしました`);
  await expect(team).toHaveValue("A");
  await expectToastGoneAfter(page, 2_200);
  await page.reload();
  await expect(rowOf(page, name).getByRole("combobox")).toHaveValue("A");

  // チーム未設定に戻せる（K-32 ⑦。通知は 7 章の案）
  const [unset] = await Promise.all([
    page.waitForResponse((r) => isPatch(r.url(), r.request().method())),
    rowOf(page, name).getByRole("combobox").selectOption(""),
  ]);
  expect(unset.request().postDataJSON()).toEqual({ teamCode: null });
  expect(unset.status()).toBe(200);
  await expect(statusToast(page)).toHaveText(`${name}さんをチーム未設定にしました`);
  await page.reload();
  await expect(rowOf(page, name).getByRole("combobox")).toHaveValue("");

  // 除外のスイッチ（§2.11）。新しい通知は前の通知を置き換える（1 件ずつ）
  const exclude = rowOf(page, name).getByRole("switch", {
    name: `${name}を組織内分類の集計から除外`,
  });
  // 送信中の行は操作の要素を aria-disabled にして重ねて送らせない（§2.23）。応答のあとに押す
  await Promise.all([
    page.waitForResponse((r) => isPatch(r.url(), r.request().method())),
    exclude.click(),
  ]);
  await expect(exclude).toHaveAttribute("aria-checked", "true");
  await expect(exclude).toHaveText("除外中");
  await expect(statusToast(page)).toHaveText(`${name}さんを集計から除外しました`);
  await expect(exclude).not.toHaveAttribute("aria-disabled");
  await Promise.all([
    page.waitForResponse((r) => isPatch(r.url(), r.request().method())),
    exclude.click(),
  ]);
  await expect(exclude).toHaveAttribute("aria-checked", "false");
  await expect(exclude).toHaveText("集計に含む");
  await expect(page.locator(".toast")).toHaveCount(1);
  await expect(statusToast(page)).toHaveText(`${name}さんを集計に戻しました`);
  await expect(exclude).not.toHaveAttribute("aria-disabled");

  // 失敗（500）: 応答を止めて押した直後を確かめる。表示をすぐ変えて通知を出し（保存の完了を待たない。§2.20）、送信中は行の操作の
  // 要素を aria-disabled にして重ねて送らない（§2.23）。そのあと 500 を返すと、表示を元に戻してエラーの通知（role="alert"）に置き換える
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let patches = 0;
  await page.route("**/api/v1/admin/respondents/**", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    patches += 1;
    await held;
    return route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({
        error: { code: "INTERNAL_ERROR", message: "サーバでエラーが発生しました", details: {} },
      }),
    });
  });
  const row = rowOf(page, name);
  const controls = [exclude, row.getByRole("combobox"), statusChip(row), moreButton(row)];
  await exclude.click();
  await expect(exclude).toHaveAttribute("aria-checked", "true");
  await expect(exclude).toHaveText("除外中");
  await expect(statusToast(page)).toHaveText(`${name}さんを集計から除外しました`);
  for (const control of controls) await expect(control).toHaveAttribute("aria-disabled", "true");
  await expect.poll(() => patches).toBe(1);
  // 送信中の行は変更を受け付けない（押しても表示は変わらず、2 回目の PATCH は送らない）
  await exclude.click({ force: true });
  await expect(exclude).toHaveAttribute("aria-checked", "true");
  await page.waitForTimeout(300);
  expect(patches).toBe(1);
  release();
  await expect(alertToast(page)).toHaveText("サーバでエラーが発生しました");
  await expect(page.locator(".toast")).toHaveCount(1);
  await expect(exclude).toHaveAttribute("aria-checked", "false");
  await expect(exclude).toHaveText("集計に含む");
  for (const control of controls) await expect(control).not.toHaveAttribute("aria-disabled");
  await page.unroute("**/api/v1/admin/respondents/**");
});

test("M7-list-40 区分メニューで退職にすると今日の退職のチップ、入社日・退職日のダイアログは前後の誤り・1900〜2100 年の外の日・途中までの入力で閉じず（送らない）、Esc では閉じない", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const today = todayInTokyo();

  // 区分チップ → 区分メニュー → 退職（§2.13）。退職日は今日（Asia/Tokyo）
  const name05 = seedName(5);
  const row05 = rowOf(page, name05);
  await statusChip(row05).click();
  await expect(popupMenu(page).locator(".rl-menu__label")).toHaveText([
    "求職者",
    "在籍",
    "退職",
    "入社日・退職日を入れる",
  ]);
  await expect(menuItem(page, "求職者").locator(".rl-menu__note")).toHaveText("現在の区分");
  const [patch] = await Promise.all([
    page.waitForRequest((r) => isPatch(r.url(), r.method())),
    menuItem(page, "退職").click(),
  ]);
  expect(patch.postDataJSON()).toEqual({
    employment: { status: "left", hiredOn: null, leftOn: today.iso },
  });
  await expect(statusToast(page)).toHaveText(`${name05}さんを「退職」にしました`);
  await expect(statusChip(row05)).toHaveText("退職 ▾");
  await expect(row05.locator(".rl-chip--date")).toHaveText(`退職 ${today.ymd}`);

  // ⋮ → 入社日・退職日を入れる（§2.14）。開くと入社日の欄に焦点
  const name04 = seedName(4);
  const row04 = rowOf(page, name04);
  await moreButton(row04).click();
  await menuItem(page, "入社日・退職日を入れる").click();
  const dialog = datesDialog(page);
  await expect(dialog.getByRole("heading")).toHaveText(`${name04}さんの入社日・退職日`);
  await expect(dialog.locator(".rl-dates__desc")).toHaveText(
    "勤続年数の計算に使います。わかる分だけでも大丈夫です。",
  );
  const hired = dialog.getByLabel("入社日", { exact: true });
  const left = dialog.getByLabel("退職日（退職した人だけ）");
  await expect(hired).toBeFocused();
  await expect(dialog.getByRole("button", { name: "閉じる" })).toHaveCount(0);

  // 退職日 < 入社日: 通知がダイアログの中に出て、ダイアログは閉じない
  await hired.fill("2025-04-01");
  await left.fill("2025-03-31");
  await dialog.getByRole("button", { name: "保存する" }).click();
  const inDialog = dialog.locator(".toast[role=status]");
  await expect(inDialog).toHaveText("退職日が入社日より前になっています");
  await expect(inDialog).toBeVisible();
  await expect(dialog).toBeVisible();

  // Esc を 2 回押しても閉じない
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();

  // 1900〜2100 年の外の日（サーバが断る日）: 送る前に通知「日付が正しくありません」を出し、閉じず、送らない。前後の逆と重なっても、この通知
  // （在籍・退職の「変更」と同じ。11-3 §2.15 の 3・4）。間に前後の誤りの通知をはさんで、押すたびに出し直すことも見る
  const patches = watchRequests(page, (request) => isPatch(request.url(), request.method()));
  for (const [hiredOn, leftOn] of [
    ["1899-12-31", ""],
    ["2101-01-01", "2025-03-31"],
    ["2025-04-01", "1899-12-31"],
    ["", "2101-01-01"],
  ] as const) {
    const label = `入社日「${hiredOn}」・退職日「${leftOn}」`;
    await hired.fill("2025-04-01");
    await left.fill("2025-03-31");
    await dialog.getByRole("button", { name: "保存する" }).click();
    await expect(inDialog, label).toHaveText("退職日が入社日より前になっています");
    await hired.fill(hiredOn);
    await left.fill(leftOn);
    await dialog.getByRole("button", { name: "保存する" }).click();
    await expect(inDialog, label).toHaveText("日付が正しくありません");
    await expect(dialog, label).toBeVisible();
  }

  // 途中までの入力（区切りの一部を消した値）: ブラウザは値を空にして validity.badInput を立てる。空の欄（null で保存して日付が
  // 消える）と区別して通知「日付が正しくありません」を出し、閉じず、送らない（§2.14 の 1.3 版）。fill では作れないのでキーボードで作る
  for (const [label, field] of [
    ["入社日", hired],
    ["退職日", left],
  ] as const) {
    await hired.fill("2025-04-01");
    await left.fill("2026-03-31");
    await field.focus();
    await page.keyboard.press("Backspace");
    await expect(field, label).toHaveValue("");
    const badInput = await field.evaluate((el) => (el as HTMLInputElement).validity.badInput);
    expect(badInput, label).toBe(true);
    await dialog.getByRole("button", { name: "保存する" }).click();
    await expect(inDialog, label).toHaveText("日付が正しくありません");
    await expect(dialog, label).toBeVisible();
  }
  await page.waitForTimeout(300);
  expect(patches).toHaveLength(0);
  // 欄を入れ直すと途中までの入力ではなくなる
  await hired.fill("2025-04-01");
  await left.fill("");
  for (const field of [hired, left]) {
    const badInput = await field.evaluate((el) => (el as HTMLInputElement).validity.badInput);
    expect(badInput).toBe(false);
  }

  // 直して保存: 求職者で入社日だけ → 在籍（§2.14）
  await left.fill("");
  const [save] = await Promise.all([
    page.waitForRequest((r) => isPatch(r.url(), r.method())),
    dialog.getByRole("button", { name: "保存する" }).click(),
  ]);
  expect(save.postDataJSON()).toEqual({
    employment: { status: "employed", hiredOn: "2025-04-01", leftOn: null },
  });
  await expect(datesDialog(page)).toHaveCount(0);
  await expect(statusToast(page)).toHaveText(`${name04}さんの日付を保存しました`);
  await expect(statusChip(row04)).toHaveText("在籍 ▾");
  await expect(row04.locator(".rl-chip--date")).toHaveText("入社 2025/4/1");
  // 閉じたら開いた操作の要素（⋮）に焦点を戻す
  await expect(moreButton(row04)).toBeFocused();

  // 暗幕を押すと閉じる（保存しない）
  await statusChip(row04).click();
  await menuItem(page, "入社日・退職日を入れる").click();
  await expect(datesDialog(page)).toBeVisible();
  await expect(datesDialog(page).getByLabel("入社日", { exact: true })).toHaveValue("2025-04-01");
  await page.mouse.click(8, 8);
  await expect(datesDialog(page)).toHaveCount(0);
  await expect(statusChip(row04)).toBeFocused();
});

test("M7-list-41 ⋮メニュー: 最初の項目に焦点、↓↑で回る、Esc で⋮に焦点、外・スクロールで閉じ、別の⋮では閉じるだけ。以前の受験を開ける", async ({
  page,
  adminOrg,
}) => {
  const first = seedExam(adminOrg, 1);
  addReexam(adminOrg, first.resultId, 1);
  await loginViaUi(page, adminOrg.ownerEmail);
  const today = todayInTokyo();
  const name = seedName(1);
  const row = rowOf(page, name);
  await expect(row.locator(".rl-chip--nth")).toHaveText("2回目");
  await expect(row.locator(".rl-latest__prev")).toHaveText(`前回 ${today.ymd}`);

  const more = moreButton(row);
  await more.click();
  const menu = popupMenu(page);
  await expect(menu.locator(".rl-menu__label")).toHaveText([
    "1回目の結果を開く",
    "入社日・退職日を入れる",
    "求職者",
    "在籍",
    "退職",
    "責任者",
    "幹部",
    "スタッフ",
    "この受験を削除",
  ]);
  await expect(menu.locator(".rl-menu__heading")).toHaveText([
    "以前の受験",
    "区分を変える",
    "役職を変える",
  ]);
  await expect(menuItem(page, "1回目の結果を開く").locator(".rl-menu__note")).toHaveText(today.ymd);
  // 再受験は在籍（K-28）
  await expect(menuItem(page, "在籍").locator(".rl-menu__note")).toHaveText("現在の区分");
  await expect(menuItem(page, "この受験を削除").locator(".rl-menu__note")).toHaveText(
    `${today.ymd}の分`,
  );
  await expect(menu).toHaveAttribute("aria-labelledby", /.+/);

  // 焦点とキー操作（§2.12）
  const items = menu.getByRole("menuitem");
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(items.last()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(more).toBeFocused();

  // 外を押す（見出しの説明の上）と閉じる
  await more.click();
  await expect(menu).toBeVisible();
  await page.locator(".rl-desc").click();
  await expect(menu).toHaveCount(0);

  // スクロールで閉じる
  await more.click();
  await expect(menu).toBeVisible();
  await page.mouse.wheel(0, 120);
  await expect(menu).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));

  // 開いたまま、メニューに重ならない別の行の⋮を押すと、閉じるだけ（その行のメニューは開かない）。
  // 全部の行が画面に入る高さにする（押す⋮を画面に入れるためのスクロールでメニューが閉じないように）
  await page.setViewportSize({ width: 1440, height: 1400 });
  await more.click();
  const menuBox = await rectOf(menu);
  const others = resultRows(page);
  let target: { x: number; y: number } | null = null;
  for (let i = (await others.count()) - 1; i >= 0 && target === null; i -= 1) {
    const box = await rectOf(moreButton(others.nth(i)));
    const overlaps = box.top < menuBox.bottom && box.bottom > menuBox.top;
    if (!overlaps && box.top >= 0 && box.bottom <= 1400) {
      target = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    }
  }
  if (target === null) throw new Error("メニューに重ならない⋮がありません");
  await page.mouse.click(target.x, target.y);
  await expect(menu).toHaveCount(0);
  await page.waitForTimeout(300);
  await expect(menu).toHaveCount(0);

  // 以前の受験: 1回目の結果を開く → 前回の結果詳細
  await more.click();
  await menuItem(page, "1回目の結果を開く").click();
  await page.waitForURL(`**/admin/results/${first.resultId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${name}様の診断結果`);
});

test("M7-list-42 オーナーが幹部にすると札と「現在の役職」。オーナー以外が責任者にすると通知のあと行が消え、オーナーの一覧には出る", async ({
  page,
  browser,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  // 職業 10（責任者）で役職が未設定の 08 は「責任者」に「現在の役職」（K-32 ⑤）
  await moreButton(rowOf(page, seedName(8))).click();
  await expect(menuItem(page, "責任者").locator(".rl-menu__note")).toHaveText("現在の役職");
  await page.keyboard.press("Escape");

  const name03 = seedName(3);
  const row03 = rowOf(page, name03);
  await moreButton(row03).click();
  await expect(popupMenu(page).locator(".rl-menu__note")).toHaveText(["現在の区分"]);
  const [patch] = await Promise.all([
    page.waitForResponse((r) => isPatch(r.url(), r.request().method())),
    menuItem(page, "幹部").click(),
  ]);
  expect(patch.request().postDataJSON()).toEqual({ staffRole: "leader" });
  await expect(statusToast(page)).toHaveText(`${name03}さんの役職を「幹部」にしました`);
  await expect(row03.locator(".rl-chip--leader")).toHaveText("幹部");
  await page.reload();
  await expect(rowOf(page, name03).locator(".rl-chip--leader")).toHaveText("幹部");
  await moreButton(rowOf(page, name03)).click();
  await expect(menuItem(page, "幹部").locator(".rl-menu__note")).toHaveText("現在の役職");
  await page.keyboard.press("Escape");

  // オーナー以外（別のブラウザのコンテキスト）: 責任者にすると閲覧範囲の外になり、読み直しで行が消える（Q-02、§2.15）
  const adminPage = await (await browser.newContext()).newPage();
  await loginViaUi(adminPage, adminOrg.adminEmail);
  const name04 = seedName(4);
  // 03 は幹部（既存スタッフ）になったので、オーナー以外の一覧には無い
  await expect(resultRows(adminPage)).toHaveCount(7);
  await moreButton(rowOf(adminPage, name04)).click();
  await menuItem(adminPage, "責任者").click();
  await expect(statusToast(adminPage)).toHaveText(`${name04}さんの役職を「責任者」にしました`);
  await expect(rowOf(adminPage, name04)).toHaveCount(0);
  await expect(resultRows(adminPage)).toHaveCount(6);
  await adminPage.context().close();

  await page.reload();
  await expect(rowOf(page, name04).locator(".rl-chip--manager")).toHaveText("責任者");
  await expect(resultRows(page)).toHaveCount(10);
});

test("M7-list-43 削除の確認は Esc・背景で閉じず、削除すると「完了」の通知（2 秒）と行が消え、つながりの行は前回が代表になる", async ({
  page,
  adminOrg,
}) => {
  const first = seedExam(adminOrg, 1);
  addReexam(adminOrg, first.resultId, 1);
  await loginViaUi(page, adminOrg.ownerEmail);
  const today = todayInTokyo();

  const name02 = seedName(2);
  await moreButton(rowOf(page, name02)).click();
  await menuItem(page, "この受験を削除").click();
  const dialog = openDialog(page);
  await expect(dialog.locator(".dialog__title")).toHaveText("この受験を削除しますか？");
  await expect(dialog.locator(".rl-popup-text")).toHaveText(
    `${name02}さん（${today.ymd} 受験）の診断結果を削除します。削除すると元に戻せません。`,
  );
  await expect(dialog.getByRole("button", { name: "閉じる" })).toBeFocused();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await page.mouse.click(8, 8);
  await expect(dialog).toBeVisible();

  // 削除の通知は、既定の 2.2 秒でなく 2 秒で消える（§2.20。時計を止めて出し、進めて見る）
  await page.clock.install();
  await pauseClock(page);
  const [del] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "DELETE"),
    dialog.getByRole("button", { name: "削除する" }).click(),
  ]);
  expect(del.status()).toBe(204);
  await expect(openDialog(page)).toHaveCount(0);
  await expect(statusToast(page)).toHaveText("完了回答データを削除しました。");
  await expect(statusToast(page).locator(".toast__title")).toHaveText("完了");
  await expect(rowOf(page, name02)).toHaveCount(0);
  await expectToastGoneAfter(page, 2_000);

  // つながりの行（01 の再受験が代表）: 代表を削除すると前回が代表になり、「2回目」が消える
  const row01 = rowOf(page, seedName(1));
  await expect(row01.locator(".rl-chip--nth")).toHaveText("2回目");
  await moreButton(row01).click();
  await expect(menuItem(page, "この受験を削除").locator(".rl-menu__note")).toHaveText(
    `${today.ymd}の分`,
  );
  await menuItem(page, "この受験を削除").click();
  await openDialog(page).getByRole("button", { name: "削除する" }).click();
  await expect(openDialog(page)).toHaveCount(0);
  await expect(rowOf(page, seedName(1)).locator(".rl-chip--nth")).toHaveCount(0);
  await expect(rowOf(page, seedName(1)).getByRole("link", { name: "結果を見る" })).toHaveAttribute(
    "href",
    `/admin/results/${first.resultId}`,
  );
  await expect(resultRows(page)).toHaveCount(9);
});

test("M7-list-44 利用履歴: 見出し・4 列・日時の形・全件（オーナー 10 行、オーナー以外 8 行）、Esc・背景で閉じず「閉じる」で閉じる。ヘッダーにボタンが無い（ボタンは見出しの横の 1 つだけ）", async ({
  page,
  browser,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  // 「利用履歴」のボタンはページに 1 つだけで、見出しの行（.rl-head）にある（共通ヘッダーは無い。11-8 §2.5）
  await expect(page.getByRole("button", { name: "利用履歴" })).toHaveCount(1);
  await expect(page.locator(".rl-head").getByRole("button", { name: "利用履歴" })).toHaveCount(1);
  await page.locator(".rl-head").getByRole("button", { name: "利用履歴" }).click();
  const dialog = openDialog(page);
  await expect(dialog.locator(".dialog__title")).toHaveText("利用履歴（ローカル歯科医院）");
  const table = dialog.getByTestId("usage-log-table");
  await expect(table.locator("thead th")).toHaveText([
    "回答日時",
    "名前",
    "電話番号",
    "過去の受講経験",
  ]);
  // 送信済みの全件（送信前の下書きは無い）。ページ送りは無い
  await expect(table.locator("tbody tr")).toHaveCount(10);
  await expect(table.locator("tbody tr").first().locator("td").first()).toHaveText(
    /^\d{4}\/[1-9]\d?\/\d{2} \d{2}:\d{2}$/,
  );
  await expect(table.locator("tbody tr").first().locator("td").nth(1)).toHaveText(seedName(10));
  await expect(dialog.getByText(/全 \d+ 件|未回答/)).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /次|前/ })).toHaveCount(0);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await page.mouse.click(8, 8);
  await expect(dialog).toBeVisible();
  await dialog.locator(".rl-usage-close").click();
  await expect(openDialog(page)).toHaveCount(0);

  // 組織内分類の画面にも利用履歴ボタンは無い（共通ヘッダーは無い。11-8 §2.5）。本文は読み込み中の表示の裏で流し込まれるので、
  // 見出しが見えてから数える
  await page.goto("/admin/classification");
  await expect(page.getByRole("heading", { level: 1, name: "組織内分類" })).toBeVisible();
  await expect(page.getByRole("button", { name: "利用履歴" })).toHaveCount(0);

  // オーナー以外: 既存スタッフ（09・10）の履歴が無い（K-29）
  const adminPage = await (await browser.newContext()).newPage();
  await loginViaUi(adminPage, adminOrg.adminEmail);
  await adminPage.locator(".rl-head").getByRole("button", { name: "利用履歴" }).click();
  const rows = openDialog(adminPage).getByTestId("usage-log-table").locator("tbody tr");
  await expect(rows).toHaveCount(8);
  await expect(rows.filter({ hasText: seedName(9) })).toHaveCount(0);
  await expect(rows.filter({ hasText: seedName(10) })).toHaveCount(0);
  await adminPage.context().close();
});

test("ID なし 入社日・退職日の欄に、キーで続けて打ったとき（11-2 §2.14。年・月・日の順に並ぶ、日本語の Chrome）: 「2026/6/30」「2026630」「20260630」「2026/06/30」のどれも 2026-06-30 になる（年は 4 けたで月へ進む）。値のある欄は、年だけを打ち直せる。1900〜2100 年の外の年も 4 けたまでは打てて、「日付が正しくありません」と出て閉じず、送らない", async ({
  playwright,
  adminOrg,
}) => {
  // 日付の欄の並びは、ページの言語（locale）でなく、ブラウザの画面の言語で決まる。Linux の Chrome は、それを環境変数で決める
  const browser = await playwright.chromium.launch({ env: { ...process.env, LANGUAGE: "ja" } });
  const page = await browser.newPage();
  const errors = watchPageErrors(page);
  const patches = watchRequests(page, (request) => isPatch(request.url(), request.method()));
  await loginViaUi(page, adminOrg.ownerEmail);
  const name = seedName(4);
  await moreButton(rowOf(page, name)).click();
  await menuItem(page, "入社日・退職日を入れる").click();
  const dialog = datesDialog(page);
  const hired = dialog.getByLabel("入社日", { exact: true });
  const left = dialog.getByLabel("退職日（退職した人だけ）");
  const save = dialog.getByRole("button", { name: "保存する" });
  const inDialog = dialog.locator(".toast[role=status]");
  /** 欄の先頭（年）から、キーで続けて打つ（焦点のある欄は、打っていた所の続きになるので、いったん外す） */
  const typeInto = async (field: Locator, keys: string) => {
    await field.blur();
    await field.focus();
    await page.keyboard.type(keys);
  };

  for (const [label, field] of [
    ["入社日", hired],
    ["退職日", left],
  ] as const) {
    for (const keys of ["2026/6/30", "2026630", "20260630", "2026/06/30"]) {
      await field.fill("");
      await typeInto(field, keys);
      await expect(field, `${label}に「${keys}」`).toHaveValue("2026-06-30");
    }
  }

  // 範囲の外の年: 4 けたなら打てる（5 けた目からは月に入る）。送る前に止める
  for (const [keys, value] of [
    ["1899/12/31", "1899-12-31"],
    ["2101/01/01", "2101-01-01"],
    ["12025/04/01", "1202-05-01"],
  ] as const) {
    await hired.fill("2026-07-01"); // 退職日より後。止める文が「退職日が入社日より前…」から替わる
    await save.click();
    await expect(inDialog, keys).toHaveText("退職日が入社日より前になっています");
    await typeInto(hired, keys);
    await expect(hired, keys).toHaveValue(value);
    await save.click();
    await expect(inDialog, keys).toHaveText("日付が正しくありません");
    await expect(dialog, keys).toBeVisible();
  }
  expect(patches, "保存の要求").toHaveLength(0);

  // 年だけを打ち直して、保存する
  await hired.fill("2020-04-01");
  await typeInto(hired, "2025");
  await expect(hired).toHaveValue("2025-04-01");
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(statusToast(page)).toHaveText(`${name}さんの日付を保存しました`);
  await expect(rowOf(page, name).locator(".rl-chip--date")).toHaveText([
    "入社 2025/4/1",
    "退職 2026/6/30",
  ]);
  expect(patches.map((request) => request.postDataJSON() as unknown)).toEqual([
    { employment: { status: "left", hiredOn: "2025-04-01", leftOn: "2026-06-30" } },
  ]);
  expect(errors, "ページの誤り").toEqual([]);
  await browser.close();
});

/** 画面の at にある一覧の行の、結果詳細のパス（行が無ければ null） */
const rowUnder = (page: Page, at: Point): Promise<string | null> =>
  page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest("tbody tr")?.querySelector("a")?.pathname ?? null,
    at,
  );

/** 一覧の行の、部品の無い所（タイプの列）のうち、いま on の要素が前にある所（on は、開いているポップアップの背景か、行そのもの） */
async function openSpotOverRow(page: Page, on: "dialog[open]" | "tbody tr"): Promise<Point> {
  const spot = await page.evaluate((selector) => {
    for (const cell of document.querySelectorAll("tbody .rl-td--type")) {
      const { left, top, height } = cell.getBoundingClientRect();
      const [x, y] = [left + 4, top + height / 2];
      const front = document.elementFromPoint(x, y);
      if (selector === "tbody tr" ? front === cell : front?.matches(selector)) return { x, y };
    }
    return null;
  }, on);
  if (spot === null) throw new Error(`一覧の行の上に ${on} の所がありません`);
  return spot;
}

test("ID なし 続けて押したとき（06 §2.4。ダブルクリックと、0.3 秒おいた 2 回のクリック）: 利用履歴・入社日・退職日・削除の確認は、開くボタンを 2 回押しても開いたまま。閉じるボタン・「保存する」・背景を 2 回押しても、2 回目は下の一覧の行に届かず、回答一覧のまま（保存の要求も 1 回）。⋮と区分のメニューも、開くボタンを 2 回押しても開いたままで、項目か外を 2 回押すと閉じ、下の行の結果は開かない。間をあけて同じ所を押すと、その行の結果詳細が開く", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const patches = watchRequests(page, (request) => isPatch(request.url(), request.method()));
  await loginViaUi(page, adminOrg.ownerEmail);
  const row = rowOf(page, seedName(4));
  const dialog = openDialog(page);
  const inDialog = (name: string) => () => centerOf(dialog.getByRole("button", { name }).last());

  // ポップアップ: 開くもの（⋮メニューの項目は、メニューを開いておく）と、閉じるのに押す所
  const usageLogs = async () => page.locator(".rl-head").getByRole("button", { name: "利用履歴" });
  const fromMenu = (label: string) => async (): Promise<Locator> => {
    await moreButton(row).click();
    return menuItem(page, label);
  };
  const dates = fromMenu("入社日・退職日を入れる");
  const remove = fromMenu("この受験を削除");
  const closeOfUsageLogs = async () => {
    await expect(dialog.getByTestId("usage-log-table")).toBeVisible(); // 表が届くと、「閉じる」が下がる
    return inDialog("閉じる")();
  };
  const popups = [
    ["利用履歴の「閉じる」", usageLogs, closeOfUsageLogs],
    ["日付の「やめる」", dates, inDialog("やめる")],
    ["日付の「保存する」", dates, inDialog("保存する")],
    ["日付の背景", dates, () => openSpotOverRow(page, "dialog[open]")],
    ["削除の「×」", remove, inDialog("閉じる")],
    ["削除の「キャンセル」", remove, inDialog("キャンセル")],
  ] as const;

  let place: Point = { x: 0, y: 0 };
  let rowHref: string | null = null;
  for (const [how, pressTwice] of Object.entries(PRESS_TWICE)) {
    /** place を続けて 2 回押す。1 回目が reached に届いて閉じ、2 回目は、place にある一覧の行に届かない */
    const closeTwice = async (label: string, popup: Locator, reached: readonly string[]) => {
      const clicks = await watchClicks(page);
      await pressTwice(page, place);
      await expect(popup, `${label}: 閉じる`).toHaveCount(0);
      await nextFrames(page);
      expect(await clicks(), `${label}: 届いたクリック`).toEqual(reached);
      rowHref = await rowUnder(page, place);
      expect(rowHref, `${label}: 押した所の行`).toMatch(/^\/admin\/results\/[^/]+$/);
    };
    for (const [name, open, closing] of popups) {
      const label = `${how}・${name}`;
      await pressTwice(page, await centerOf(await open()));
      await nextFrames(page);
      await expect(dialog, `${label}: 開くボタンを 2 回押したあと`).toBeVisible();
      place = await closing();
      await closeTwice(label, dialog, [name === "日付の背景" ? "DIALOG" : "BUTTON"]);
    }

    // メニュー: 項目は、いまの区分と同じもの（保存の要求は出ない）を選ぶ。外を押した 1 回目は、閉じるだけで、下の行には届かない（11-2 §2.12）
    const menu = popupMenu(page);
    for (const [name, opener] of [
      ["区分のメニュー", statusChip(row)],
      ["⋮メニュー", moreButton(row)],
    ] as const) {
      const label = `${how}・${name}`;
      await pressTwice(page, await centerOf(opener));
      await nextFrames(page);
      await expect(menu, `${label}: 開くボタンを 2 回押したあと`).toBeVisible();
      place = await centerOf(menuItem(page, "求職者"));
      await closeTwice(`${label}の項目`, menu, ["BUTTON"]);
      await opener.click();
      place = await openSpotOverRow(page, "tbody tr");
      await closeTwice(`${label}の外`, menu, []);
    }
  }
  await expect(page.getByRole("heading", { level: 1, name: "回答一覧" })).toBeVisible();
  expect(patches, "保存の要求（「保存する」を押した分だけ）").toHaveLength(2);

  // 間をあけて同じ所を押すと、いつもの一覧の操作になる
  await pressLater(page, place);
  await page.waitForURL((url) => url.pathname === rowHref);
  expect(errors, "ページの誤り").toEqual([]);
});

test("ID なし 開くボタンでキーを押し続けたとき（06 §2.4）: 利用履歴・類似分析は、Enter を押し続けても、Space を押し続けても、開くのは 1 回だけで開いたまま（サーバへの要求も 1 回）。利用履歴の「閉じる」で Enter を押し続けると、閉じたまま。アカウント画面のパスワードの「変更する」は、開くだけで、再設定のメールを送らない。開いた欄で Enter を押し続けると、メールを送るのは 1 回だけで、「メールをご確認ください」に替わっても閉じない。区分のチップは、メニューを開くだけで、最初の項目を選ばない（区分は変わらない）", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const requests = watchRequests(page, (request) => {
    const path = pathOf(request);
    return (
      path === "/api/v1/admin/usage-logs" ||
      isSimilarityPath(path) ||
      isAuthApi(path, "sendOobCode") ||
      isPatch(request.url(), request.method())
    );
  });
  /** 開くボタンに焦点を移してキーを押し続け、開いたポップアップ（かメニュー）が開いたまま */
  const holdOn = async (opener: Locator, popup: Locator, key: "Enter" | "Space") => {
    await opener.focus();
    await holdKey(page, key);
    await nextFrames(page);
    await expect(popup, `${key} を押し続けたあと`).toBeVisible();
  };
  await loginViaUi(page, adminOrg.ownerEmail);
  const usageLogs = page.locator(".rl-head").getByRole("button", { name: "利用履歴" });
  const chip = statusChip(rowOf(page, seedName(9)));
  const dialog = openDialog(page);

  for (const key of ["Enter", "Space"] as const) {
    await holdOn(usageLogs, dialog, key);
    await expect(dialog.locator(".icon-btn"), `${key} のあとの焦点`).toBeFocused();
    await expect(dialog.getByTestId("usage-log-table")).toBeVisible();
    await dialog.locator(".rl-usage-close").focus();
    await holdKey(page, key);
    await nextFrames(page);
    await expect(dialog, `「閉じる」で ${key} を押し続けたあと`).toHaveCount(0);

    // 区分のメニュー（テストテスト 09 は在籍。最初の項目の「求職者」を選ぶと、区分が変わる）
    await holdOn(chip, popupMenu(page), key);
    await expect(menuItem(page, "求職者"), `${key} のあとの焦点`).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(chip).toHaveText("在籍 ▾");
  }

  await openAccountPage(page);
  const reset = resetDialog(page);
  await holdOn(accountPage(page).changePassword, reset.root, "Enter");
  await expect(reset.email, "再設定のメールを送る前の形").toBeFocused();
  // 欄で押した 1 回目で送り、送信のあとの形に替わって「閉じる」に焦点が移ってからも、押し続ける。離してから押すと閉じる
  await page.keyboard.down("Enter");
  await expect(reset.sent).toBeVisible();
  await holdKey(page, "Enter");
  await nextFrames(page);
  await expect(reset.sent, "送信のあとも押し続けたあと").toBeVisible();
  await expect(reset.close).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(reset.root).toBeHidden();

  await openResultDetail(page, seedExam(adminOrg, 4).resultId);
  const { layer, rows } = similarityDialog(page);
  for (const key of ["Enter", "Space"] as const) {
    await holdOn(resultDetail(page).similarity, layer, key);
    await expect(rows.first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(layer).toHaveCount(0);
  }
  // 要求は、開いた回数（利用履歴 2 回・類似分析 2 回）と、欄で押した 1 回の再設定のメールだけ。区分の保存は無い
  expect(requests.map((request) => pathOf(request).split("/").at(-1))).toEqual([
    "usage-logs",
    "usage-logs",
    "accounts:sendOobCode",
    "similarity",
    "similarity",
  ]);
  expect(errors, "ページの誤り").toEqual([]);
});

test("ID なし 中から背景まで引きずって離したとき（06 §2.4）: 入社日・退職日の欄、在籍・退職の「変更」の退職日の欄、組織内分類の詳細パネルの文、類似分析の「表示する人数」の欄から、カードの外の暗い所までマウスで引きずって離しても、閉じずに、入れかけの値が残る。そのあとに背景を 1 回押すと閉じる（保存の要求は無い）", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const patches = watchRequests(page, (request) => isPatch(request.url(), request.method()));
  /** どのポップアップでも、背景（カードの外）の所 */
  const backdrop: Point = { x: 5, y: 450 };
  /** from から背景まで引きずって離しても、開いたまま（入れかけの値も kept のまま）。そのあとに背景を 1 回押すと閉じる */
  const dragOut = async (popup: Locator, from: Locator, kept: () => Promise<void>) => {
    const name = await popup.evaluate((el) => el.className);
    const start = await centerOf(from);
    const clicks = await watchClicks(page);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(backdrop.x, backdrop.y, { steps: 5 });
    await page.mouse.up();
    await nextFrames(page);
    expect(await clicks(), `${name}: 離したときのクリックの相手`).toEqual(["DIALOG"]);
    await expect(popup, `${name}: 引きずって離したあと`).toBeVisible();
    await kept();
    await page.mouse.click(backdrop.x, backdrop.y);
    await expect(popup, `${name}: 背景を 1 回押したあと`).toBeHidden();
  };
  await loginViaUi(page, adminOrg.ownerEmail);

  await moreButton(rowOf(page, seedName(4))).click();
  await menuItem(page, "入社日・退職日を入れる").click();
  const hired = datesDialog(page).getByLabel("入社日", { exact: true });
  await hired.fill("2025-04-01");
  await dragOut(datesDialog(page), hired, () => expect(hired).toHaveValue("2025-04-01"));

  await page.goto("/admin/employment");
  await emTab(page, "seek").click();
  await emEditButton(emRow(page, seedExam(adminOrg, 1).resultId)).click();
  await emEdit(page).getByRole("button", { name: "退職", exact: true }).click();
  const left = emEdit(page).getByLabel("退職日");
  await left.fill("2026-03-31");
  await dragOut(emEdit(page), left, () => expect(left).toHaveValue("2026-03-31"));

  await page.goto("/admin/classification");
  await obLegend(page, "analytical").click();
  const heading = obPanel(page).getByRole("heading", { level: 2 });
  await dragOut(obPanel(page), obPanel(page).locator(".tx2"), () =>
    expect(heading).toHaveText("アナリティカル"),
  );

  await openResultDetail(page, seedExam(adminOrg, 4).resultId);
  await openSimilarity(page);
  const { layer, topN } = similarityDialog(page);
  await topN.fill("5");
  await dragOut(layer, topN, () => expect(topN).toHaveValue("5"));

  expect(patches, "保存の要求").toHaveLength(0);
  expect(errors, "ページの誤り").toEqual([]);
});
