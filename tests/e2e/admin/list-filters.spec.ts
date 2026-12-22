// M7-list-36 検索・絞り込み・並び順、M7-list-37 受験から1年以上、M7-list-38 さらに表示、M7-list-46 状態の保存（ログイン画面を開いたときと
// ログインの成功で消すことを含む）、M7-list-47 0 件の表示（11-2 §5.3。§2.5〜§2.8・§2.19・§2.21）。
// 受験日を過去にするのは E2E に限った直接書き込み（M7-list-36 の並び順を分けるための受験日と、M7-list-37 の「受験から1年以上」。
// API では受験日を変えられない）。101 行以上の組織と再受験のつながりは、seed:local と同じリポジトリの関数で作る（直接は書かない）
import type { Page } from "@playwright/test";

import {
  addReexam,
  answerLink,
  backdateResult,
  expect,
  grantClipboard,
  linkPath,
  listTools,
  loginViaUi,
  logoutViaAccount,
  newPasswordForm,
  newPasswordPath,
  readClipboard,
  requestResetFromLogin,
  resultRows,
  rowNames,
  rowOf,
  sampleSignup,
  seedEmptyOrg,
  seedExam,
  seedManyRows,
  seedName,
  signupForm,
  statCard,
  statusToast,
  test,
} from "../support/admin-ui";

/** 検索欄に入れてから表示が変わるまでの時間（ミリ秒）。入力のイベントから件数の文字が変わるまでを測る */
async function searchAndMeasure(page: Page, text: string): Promise<number> {
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>(".rl-search__input");
    const count = document.querySelector(".rl-count");
    if (!input || !count) throw new Error("検索欄か件数がありません");
    const before = count.textContent;
    let typedAt = 0;
    input.addEventListener("input", () => (typedAt = performance.now()), { once: true });
    (window as unknown as { __searchDelay: Promise<number> }).__searchDelay = new Promise(
      (resolve) => {
        const observer = new MutationObserver(() => {
          if (count.textContent === before) return;
          observer.disconnect();
          resolve(performance.now() - typedAt);
        });
        observer.observe(count, { subtree: true, childList: true, characterData: true });
      },
    );
  });
  await listTools(page).search.fill(text);
  return page.evaluate(
    () => (window as unknown as { __searchDelay: Promise<number> }).__searchDelay,
  );
}

test("M7-list-36 ハイフン・空白を入れた検索が 150 ミリ秒後に当たり、チームは使われているものだけ、並び順 4 種、解除で すべて に戻る", async ({
  page,
  adminOrg,
}) => {
  // 03 を再受験して新しい代表にし（11-2 §2.2）、07 を 1 年以上前にする（E2E に限った直接書き込み）。
  // 送信の順（01→10、03 の再受験が最後）と氏名の順と受験日の順を分ける
  addReexam(adminOrg, seedExam(adminOrg, 3).resultId, 3);
  backdateResult(seedExam(adminOrg, 7).resultId, 400);
  await loginViaUi(page, adminOrg.ownerEmail);
  const tools = listTools(page);
  await expect(resultRows(page)).toHaveCount(10);

  // 電話番号: 半角・全角の空白と「-」「‐」を除いて部分一致（§2.7）。入力から 150 ミリ秒たってから絞る
  const delay = await searchAndMeasure(page, "090　0000‐00 03");
  expect(delay).toBeGreaterThanOrEqual(149);
  expect(delay).toBeLessThan(1500);
  await expect.poll(() => rowNames(page)).toEqual([seedName(3)]);
  await expect(tools.count).toHaveText("1人を表示 ・ 絞り込みを解除");
  // 氏名: 空白なしの語でも一致する
  await tools.search.fill("テストテスト05");
  await expect.poll(() => rowNames(page)).toEqual([seedName(5)]);
  await tools.search.fill("");
  await expect(resultRows(page)).toHaveCount(10);
  await expect(tools.count).toHaveText("10人を表示");

  // チームで絞り込む: 使われているチーム（A・B）だけ（§2.7）
  await expect(tools.team.locator("option")).toHaveText([
    "チーム：すべて",
    "チーム未設定",
    "Aチーム",
    "Bチーム",
  ]);
  await tools.team.selectOption("A");
  await expect.poll(() => rowNames(page)).toEqual([9, 5, 2, 1].map(seedName));
  await expect(tools.count).toHaveText("4人を表示 ・ 絞り込みを解除");
  await tools.team.selectOption("none");
  // 03 の代表は再受験（チーム未設定で始まる。§2.24）
  await expect.poll(() => rowNames(page)).toEqual([3, 10, 8, 6].map(seedName));
  await tools.team.selectOption("");

  // 並び順 4 種（§2.7）。最後まで同じなら resultId の昇順
  await expect(tools.sort.locator("option")).toHaveText([
    "並び順：受験日が新しい順",
    "並び順：受験日が古い順",
    "並び順：氏名順",
    "並び順：1年以上たった人を先に",
  ]);
  await expect.poll(() => rowNames(page)).toEqual([3, 10, 9, 8, 6, 5, 4, 2, 1, 7].map(seedName));
  await tools.sort.selectOption("old");
  await expect.poll(() => rowNames(page)).toEqual([7, 1, 2, 4, 5, 6, 8, 9, 10, 3].map(seedName));
  await tools.sort.selectOption("name");
  await expect.poll(() => rowNames(page)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(seedName));
  await tools.sort.selectOption("due");
  // 受験から1年以上の行（07）を先に、各群は古い順
  await expect.poll(() => rowNames(page)).toEqual([7, 1, 2, 4, 5, 6, 8, 9, 10, 3].map(seedName));

  // 受験から1年以上 → チーム B → 検索のあと「絞り込みを解除」: 検索語とチームが空になり、すべて に戻る（K-32 ④）。並び順は保つ
  await statCard(page, 3).click();
  await tools.team.selectOption("B");
  await tools.search.fill("テスト");
  await expect(tools.count).toHaveText("1人を表示 ・ 絞り込みを解除");
  await tools.clear.click();
  await expect(tools.search).toHaveValue("");
  await expect(tools.team).toHaveValue("");
  await expect(tools.sort).toHaveValue("due");
  await expect(tools.tabs).toHaveText(["すべて10", "求職者7", "在籍3", "退職0"]);
  await expect(tools.tab("すべて")).toHaveAttribute("aria-selected", "true");
  await expect(resultRows(page)).toHaveCount(10);
  await expect(tools.count).toHaveText("10人を表示");
});

test("M7-list-37 受験から1年以上: 0 人のカードは押せず、1 人以上は押すと 5 番目のタブで絞り込み、ほかのタブで消える", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  await expect(statCard(page, 3)).toHaveText("受験から1年以上たった人0人再受験の時期はまだです");
  await expect(page.locator(".rl-stats button")).toHaveCount(0);

  // 02 の受験日を 400 日前にする（E2E に限った直接書き込み）
  backdateResult(seedExam(adminOrg, 2).resultId, 400);
  await page.reload();
  const card = page.locator(".rl-stats").getByRole("button");
  await expect(card).toHaveText("受験から1年以上たった人1人押すと一覧に絞り込みます");
  await card.click();
  const tools = listTools(page);
  await expect(tools.tabs).toHaveText([
    "すべて10",
    "求職者8",
    "在籍2",
    "退職0",
    "受験から1年以上1",
  ]);
  await expect(tools.tab("受験から1年以上")).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => rowNames(page)).toEqual([seedName(2)]);
  await expect(rowOf(page, seedName(2)).locator(".rl-chip--one-year")).toHaveText(
    "受験から1年以上",
  );
  await expect(tools.count).toHaveText("1人を表示 ・ 絞り込みを解除");

  await tools.tab("求職者").click();
  await expect(tools.tabs).toHaveText(["すべて10", "求職者8", "在籍2", "退職0"]);
  await expect(resultRows(page)).toHaveCount(8);
});

test("M7-list-38 105 人の組織で 100 行と「さらに表示（残り5人）」。タブ・チーム・検索の入力で 100 行に戻り、並び順では戻らない", async ({
  page,
}) => {
  const org = seedManyRows(105);
  await loginViaUi(page, org.ownerEmail);
  const tools = listTools(page);
  const more = page.getByRole("button", { name: "さらに表示（残り5人）" });
  const showAll = async () => {
    await more.click();
    await expect(resultRows(page)).toHaveCount(105);
    await expect(more).toHaveCount(0);
  };

  await expect(resultRows(page)).toHaveCount(100);
  await expect(tools.count).toHaveText("105人を表示");
  await showAll();

  await tools.tab("求職者").click();
  await expect(resultRows(page)).toHaveCount(100);
  await showAll();

  await tools.team.selectOption("none");
  await expect(resultRows(page)).toHaveCount(100);
  await showAll();

  await tools.search.fill("テスト");
  await expect(resultRows(page)).toHaveCount(100);
  await showAll();

  // 並び順では戻らない
  await tools.sort.selectOption("old");
  expect((await rowNames(page))[0]).toBe("テストテスト 101");
  await expect(resultRows(page)).toHaveCount(105);
});

test("M7-list-46 区分・検索・チーム・並び順は結果詳細から「回答一覧に戻る」と再読み込みで戻り（検索語は入れた直後でも）、表示の上限は 100 に戻る", async ({
  page,
  browser,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const tools = listTools(page);
  await tools.tab("求職者").click();
  await tools.team.selectOption("A");
  await tools.sort.selectOption("old");
  await expect(tools.count).toHaveText("3人を表示 ・ 絞り込みを解除");
  await expect.poll(() => rowNames(page)).toEqual([1, 2, 5].map(seedName));

  /** index 番目の人の結果詳細を開いてから「回答一覧に戻る」 */
  const openAndBack = async (index: number) => {
    await rowOf(page, seedName(index)).locator(".rl-td--type").click();
    await page.waitForURL(`**/admin/results/${seedExam(adminOrg, index).resultId}`);
    await page.getByRole("link", { name: /回答一覧に戻る/ }).click();
    await page.waitForURL((url) => url.pathname === "/admin");
  };
  /** 区分・検索語・チーム・並び順が戻り、戻した検索語で絞り込まれている */
  const expectRestored = async (q: string, rows: readonly number[]) => {
    await expect(tools.tab("求職者")).toHaveAttribute("aria-selected", "true");
    await expect(tools.search).toHaveValue(q);
    await expect(tools.team).toHaveValue("A");
    await expect(tools.sort).toHaveValue("old");
    await expect.poll(() => rowNames(page)).toEqual(rows.map(seedName));
  };

  // 検索語が当たってから（入力から 150 ミリ秒たって保存したあと）行を押す。戻した検索語で絞り込まれる
  await tools.search.fill("テストテスト 05");
  await expect.poll(() => rowNames(page)).toEqual([seedName(5)]);
  await openAndBack(5);
  await expectRestored("テストテスト 05", [5]);

  // 検索語を入れた直後の pagehide（ページを読み込む移動）で、待っていた検索語を保存する（11-2 §2.21 の 1.4 版）。入力と pagehide を
  // 同じタスクの中で続けて起こし、保存までの 150 ミリ秒の待ちが先に走る隙を作らない。pagehide に応じる Next.js と Firebase の
  // 受け手（読み込みの途中の印・保存の接続を閉じる）を元に戻すため、すぐに pageshow も送る
  const qSavedOnPagehide = await page.evaluate((text) => {
    const input = document.querySelector<HTMLInputElement>(".rl-search__input");
    if (!input) throw new Error("検索欄がありません");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false }));
    const saved = window.sessionStorage.getItem("ad-filter");
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
    return saved === null ? null : (JSON.parse(saved) as { q?: unknown }).q;
  }, "テストテスト 01");
  expect(qSavedOnPagehide).toBe("テストテスト 01");
  await expect.poll(() => rowNames(page)).toEqual([seedName(1)]);

  // 検索語を入れた直後に再読み込みする。ページを読み込む移動では部品の片付けが走らないので、pagehide で保存したものが戻る
  await tools.search.fill("テストテスト 02");
  await page.reload();
  await expectRestored("テストテスト 02", [2]);

  // 検索語を入れた直後に行を押す。時計を止めて保存までの 150 ミリ秒の待ちを走らせず、一覧の部品が外れるときの片付けで保存することを
  // 確かめる（1.4 版）。止めている間は絞り込みも当たらないので、押す前に行は動かない
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  await tools.search.fill("テストテスト");
  await openAndBack(2);
  await page.clock.resume();
  await expectRestored("テストテスト", [1, 2, 5]);

  // 105 人の組織（別のブラウザのコンテキスト）: 「さらに表示」のあと結果詳細から戻ると 100 行（上限は保存しない）
  const many = seedManyRows(105);
  const other = await (await browser.newContext()).newPage();
  await loginViaUi(other, many.ownerEmail);
  await other.getByRole("button", { name: "さらに表示（残り5人）" }).click();
  await expect(resultRows(other)).toHaveCount(105);
  await resultRows(other).last().locator(".rl-td--type").click();
  await other.waitForURL(/\/admin\/results\//);
  await other.getByRole("link", { name: /回答一覧に戻る/ }).click();
  await other.waitForURL((url) => url.pathname === "/admin");
  await expect(resultRows(other)).toHaveCount(100);
  await other.context().close();
});

/** sessionStorage の ad-filter（11-2 §2.21）。無ければ null */
async function storedFilter(page: Page): Promise<unknown> {
  const saved = await page.evaluate(() => window.sessionStorage.getItem("ad-filter"));
  return JSON.parse(saved ?? "null");
}

/** 区分を求職者・チームを A・並び順を古い順に変え、保存されるまで待つ */
async function changeTabTeamSort(page: Page): Promise<void> {
  const tools = listTools(page);
  await tools.tab("求職者").click();
  await tools.team.selectOption("A");
  await tools.sort.selectOption("old");
  await expect
    .poll(() => storedFilter(page))
    .toEqual({ seg: "cand", q: "", team: "A", sort: "old" });
}

/** 検索語（テストテスト 05 の 1 人に絞る）まで入れ、4 つとも保存されるまで待つ。保存された値を返す */
async function saveFilterWithSearch(page: Page): Promise<unknown> {
  await changeTabTeamSort(page);
  await listTools(page).search.fill("テストテスト 05");
  await expect.poll(() => rowNames(page)).toEqual([seedName(5)]);
  const saved = { seg: "cand", q: "テストテスト 05", team: "A", sort: "old" };
  await expect.poll(() => storedFilter(page)).toEqual(saved);
  return saved;
}

/** 既定の状態（すべて・検索語なし・チームなし・新しい順）で全員が出る（rows は一覧の行の数。seed の組織の責任者は 10 人、管理者は 8 人） */
async function expectDefaultFilter(page: Page, rows = 10): Promise<void> {
  const tools = listTools(page);
  await expect(tools.tab("すべて")).toHaveAttribute("aria-selected", "true");
  await expect(tools.search).toHaveValue("");
  await expect(tools.team).toHaveValue("");
  await expect(tools.sort).toHaveValue("new");
  await expect(resultRows(page)).toHaveCount(rows);
}

/**
 * 時計を止め、入力から保存までの 150 ミリ秒の待ちを走らせない（先に page.clock.install() を呼んでおく）。止めている間は、管理画面を
 * ページの読み込み（goto・reload・ログアウトのあとの移動）で開かない（流し込んだ本文を表に出す処理がタイマーを使うので、読み込み中の
 * 表示のまま止まる。アプリの中の移動は止まらない）
 */
async function pauseClock(page: Page): Promise<void> {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
}

test("M7-list-46 ログイン画面を開くと絞り込みの保存が消え、同じタブでログインし直すと既定の状態（アカウント画面のログアウト・セッション切れ）", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const tools = listTools(page);
  const tabTeamSortOnly = { seg: "cand", q: "", team: "A", sort: "old" };

  // ログイン済みでログイン画面を開く: サーバが一覧（next が無いので /admin）へ移し、ログイン画面のフォームは描かれないので、
  // 保存は消えずに一覧に戻る（11-2 §2.21 の 1.5 版）
  await changeTabTeamSort(page);
  await page.goto("/admin/login");
  await page.waitForURL((url) => url.pathname === "/admin");
  await expect(tools.tab("求職者")).toHaveAttribute("aria-selected", "true");
  await expect(tools.team).toHaveValue("A");
  await expect(tools.sort).toHaveValue("old");
  expect(await storedFilter(page)).toEqual(tabTeamSortOnly);

  // ログアウト（検索語を入れた直後）: ログアウトはアカウント画面だけ（共通ヘッダーは無い。11-8 §2.5）。時計を止めて検索語を保存の待ちの
  // ままにし（移る直前にまだ保存されていないことを確かめる）、サイドメニューでアカウント画面へ移る（アプリの中の移動）と、一覧の部品が
  // 外れるときの片付けが検索語まで保存する（11-2 §2.21 の 1.4 版。止めた時計のままで確かめるので、待ちのタイマーの保存ではない）。
  // ログアウトでログイン画面を開くとその保存が消え（1.5 版）、検索語も残らない。ログアウトはページを読み込むので、その前に時計を戻す
  await page.clock.install();
  await pauseClock(page);
  await tools.search.fill("テストテスト 05");
  expect(await storedFilter(page)).toEqual(tabTeamSortOnly);
  await page
    .getByRole("navigation", { name: "メインメニュー" })
    .getByRole("link", { name: "アカウント" })
    .click();
  await page.waitForURL((url) => url.pathname === "/admin/account");
  await expect
    .poll(() => storedFilter(page))
    .toEqual({ seg: "cand", q: "テストテスト 05", team: "A", sort: "old" });
  await page.clock.resume();
  await logoutViaAccount(page);
  await expect.poll(() => storedFilter(page)).toBeNull();
  await loginViaUi(page, adminOrg.ownerEmail);
  await expectDefaultFilter(page);

  // セッション切れ（Cookie の期限が切れ、ブラウザが捨てた）のあとに一覧を開き直す: ページを読み込む移動でログイン画面に移り、
  // そこで消える
  await changeTabTeamSort(page);
  await tools.search.fill("テストテスト 02");
  await expect.poll(() => rowNames(page)).toEqual([seedName(2)]);
  await expect
    .poll(() => storedFilter(page))
    .toEqual({ seg: "cand", q: "テストテスト 02", team: "A", sort: "old" });
  await page.context().clearCookies();
  await page.reload();
  await page.waitForURL((url) => url.pathname === "/admin/login");
  await expect.poll(() => storedFilter(page)).toBeNull();
  await loginViaUi(page, adminOrg.ownerEmail);
  await expectDefaultFilter(page);

  // セッション切れのあと、検索語を入れた直後に行を押す: アプリの中の移動でログイン画面に移る（同じ文書のまま）。時計を止めて検索語を
  // 保存の待ちのままにすると、一覧の部品が外れるときの片付けが保存し（1.4 版）、ログイン画面はそのあとに消す。同じ文書なので、
  // ad-filter への書き込みと削除を順に記録して、片付けの保存（検索語まで）の 1 回のあとに消した 1 回だけであることと、
  // 止めた時計を進めて残った待ち（タイマー）を走らせても書き戻されないことを確かめる
  await changeTabTeamSort(page);
  await page.context().clearCookies();
  await pauseClock(page);
  await tools.search.fill("テストテスト 01");
  expect(await storedFilter(page)).toEqual(tabTeamSortOnly);
  await page.evaluate(() => {
    const w = window as unknown as {
      __sameDocument: boolean;
      __adFilterOps: Array<{ op: "set" | "remove"; value?: string }>;
    };
    const ops: typeof w.__adFilterOps = [];
    w.__sameDocument = true;
    w.__adFilterOps = ops;
    const { setItem, removeItem } = Storage.prototype;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      if (key === "ad-filter") ops.push({ op: "set", value });
      setItem.call(this, key, value);
    };
    Storage.prototype.removeItem = function (this: Storage, key: string) {
      if (key === "ad-filter") ops.push({ op: "remove" });
      removeItem.call(this, key);
    };
  });
  await rowOf(page, seedName(1)).locator(".rl-td--type").click();
  await page.waitForURL((url) => url.pathname === "/admin/login");
  expect(
    await page.evaluate(
      () => (window as unknown as { __sameDocument?: boolean }).__sameDocument ?? false,
    ),
  ).toBe(true);
  await expect.poll(() => storedFilter(page)).toBeNull();
  await page.clock.runFor(1_000);
  expect(await storedFilter(page)).toBeNull();
  const ops = await page.evaluate(
    () =>
      (window as unknown as { __adFilterOps: Array<{ op: "set" | "remove"; value?: string }> })
        .__adFilterOps,
  );
  expect(
    ops.map((o) => (o.op === "set" ? { op: o.op, filter: JSON.parse(o.value ?? "null") } : o)),
  ).toEqual([
    { op: "set", filter: { seg: "cand", q: "テストテスト 01", team: "A", sort: "old" } },
    { op: "remove" },
  ]);
  await page.clock.resume();
  await loginViaUi(page, adminOrg.ownerEmail);
  await expectDefaultFilter(page);
});

test("M7-list-46 パスワードの再設定: 新しいパスワードを決める直前まで残っていた絞り込みの保存が、決めたあとに移るログイン画面で消え、新しいパスワードでログインすると既定の状態", async ({
  page,
  browser,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const before = await saveFilterWithSearch(page);

  // 再設定のメールは、別のブラウザのコンテキストのログイン画面から送る（元のタブはログイン済みなので、ログイン画面が開かない）
  const other = await (await browser.newContext()).newPage();
  const oobCode = await requestResetFromLogin(other, adminOrg.ownerEmail);
  await other.context().close();

  // 届いたリンクを、絞り込みを保存した元のタブで開いて新しいパスワードを決める。決める直前まで、前の絞り込みの保存は残っている（新しい
  // パスワードの画面では消さない）
  const newPassword = "e2e-renewed-pass-2468";
  await page.goto(newPasswordPath(oobCode));
  const form = newPasswordForm(page);
  await form.password.fill(newPassword);
  await form.confirm.fill(newPassword);
  expect(await storedFilter(page)).toEqual(before);
  await form.submit.click();
  // 自動ではログインせず（11-8 §2.13.3 の 3）、移った先のログイン画面が開いたときに消える（§2.11.1）
  await page.waitForURL((url) => url.pathname === "/admin/login");
  await expect.poll(() => storedFilter(page)).toBeNull();

  // 一覧は既定の状態で、開いただけでは保存しない
  await loginViaUi(page, adminOrg.ownerEmail, newPassword);
  await expectDefaultFilter(page);
  expect(await storedFilter(page)).toBeNull();
});

test("M7-list-46 招待のリンクからの登録: ログイン画面を通らずに管理画面へ入っても、登録する直前まで残っていた前の人の絞り込みの保存がログインの成功で消え、登録した管理者の一覧は既定の状態", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  const before = await saveFilterWithSearch(page);

  // セッションが切れたあと、同じタブで招待のリンクを開いて別の人が登録する。登録する直前まで、前の絞り込みの保存は残っている（登録の画面では
  // 消さない。ログイン済みのままでは、登録の画面が開かない）
  await page.context().clearCookies();
  await page.goto(linkPath(adminOrg.inviteLink));
  const invited = sampleSignup();
  const form = signupForm(page);
  await form.name.fill(invited.name);
  await form.email.fill(invited.email);
  await form.password.fill(invited.password);
  expect(await storedFilter(page)).toEqual(before);
  await form.submit.click();

  // 登録のあとのログインの成功（establishSession）で消える（11-2 §2.21）。管理者（admin）の一覧は求職者の 8 人で、開いただけでは保存しない
  await page.waitForURL((url) => url.pathname === "/admin");
  await expectDefaultFilter(page, 8);
  expect(await storedFilter(page)).toBeNull();
});

test("M7-list-47 0 件の表示: すべて・在籍・求職者・退職のタブごとの文言とコピーのボタン、検索で 0 件は「絞り込みを解除」", async ({
  page,
  context,
  browser,
  adminOrg,
}) => {
  await grantClipboard(context);
  const empty = seedEmptyOrg();
  await loginViaUi(page, empty.ownerEmail);
  const tools = listTools(page);
  const box = page.locator(".rl-empty");
  await expect(tools.count).toHaveText("0人を表示");
  await expect(page.locator(".rl-note")).toHaveCount(0);
  await expect(page.locator("[data-testid=result-table]")).toHaveCount(0);

  await expect(box).toHaveText(
    "受験はまだありません求職者用の回答リンクを送ると、回答した人がここに表示されます。求職者用リンクをコピー",
  );
  await box.getByRole("button", { name: "求職者用リンクをコピー" }).click();
  await expect(statusToast(page)).toHaveText("求職者用の回答リンクをコピーしました");
  expect(await readClipboard(page)).toBe(answerLink(empty.organizationId, "applicant"));

  await tools.tab("在籍").click();
  await expect(box).toHaveText(
    "既存スタッフの受験はまだありません既存スタッフ用の回答リンクを送ると、ここに表示されます。既存スタッフ用リンクをコピー",
  );
  await box.getByRole("button", { name: "既存スタッフ用リンクをコピー" }).click();
  await expect(statusToast(page)).toHaveText("既存スタッフ用の回答リンクをコピーしました");
  expect(await readClipboard(page)).toBe(answerLink(empty.organizationId, "executive"));

  // 7 章の案（求職者タブ・退職タブ。11-2 7 章の 1・2）
  await tools.tab("求職者").click();
  await expect(box).toHaveText(
    "求職者の受験はまだありません求職者用の回答リンクを送ると、ここに表示されます。求職者用リンクをコピー",
  );
  await tools.tab("退職").click();
  await expect(box).toHaveText(
    "退職した人はいません区分を「退職」にした人が、ここに表示されます。",
  );
  await expect(box.getByRole("button")).toHaveCount(0);

  // オーナー以外も 0 件の在籍タブから既存スタッフ用の回答リンクをコピーできる（§2.17・§2.19。別のブラウザのコンテキスト）
  const adminContext = await browser.newContext();
  await grantClipboard(adminContext);
  const adminPage = await adminContext.newPage();
  await loginViaUi(adminPage, empty.adminEmail);
  await listTools(adminPage).tab("在籍").click();
  await adminPage
    .locator(".rl-empty")
    .getByRole("button", { name: "既存スタッフ用リンクをコピー" })
    .click();
  await expect(statusToast(adminPage)).toHaveText("既存スタッフ用の回答リンクをコピーしました");
  expect(await readClipboard(adminPage)).toBe(answerLink(empty.organizationId, "executive"));
  await adminContext.close();

  // seed の組織: 一致しない検索語は「条件に合う受験者がいません」と「絞り込みを解除」
  const seedPage = await (await browser.newContext()).newPage();
  await loginViaUi(seedPage, adminOrg.ownerEmail);
  const seedTools = listTools(seedPage);
  await seedTools.search.fill("一致しない語");
  await expect(seedPage.locator(".rl-empty")).toHaveText(
    "条件に合う受験者がいません検索や絞り込みを変えてみてください。絞り込みを解除",
  );
  await expect(seedTools.count).toHaveText("0人を表示 ・ 絞り込みを解除");
  await seedPage.locator(".rl-empty").getByRole("button", { name: "絞り込みを解除" }).click();
  await expect(seedTools.search).toHaveValue("");
  await expect(resultRows(seedPage)).toHaveCount(10);
  await seedPage.context().close();
});
