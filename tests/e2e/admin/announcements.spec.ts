// 新機能のお知らせ（11-8 §2.8）: M7-misc-33 の 5 件（出る順と既読、幅と低い画面、2 つの並びと続けて押したとき、キーボードと閉じたあと、最後の
// 「閉じる」を続けて押したとき）と、ID なしの 1 件（既読を保存できなかったときと、お知らせを出さない画面）。axe・寸法・焦点の枠は M7-misc-40
// （account-auth-layout-a11y.spec.ts）、登録したばかりの管理者の分は M7-misc-39（auth.spec.ts）が見る。
// 出すお知らせの決め方（育成・定着の AI 解説が無効のときを含む）は単体（M7-misc-04）と結合（M7-misc-26）、既読の API は結合、部品の動きの細かい
// 場合分けと守りの時間の境目は単体（M7-misc-15）が見て、ここでは、実際のブラウザで、開いた・押した・移った結果と、送った要求を見る。
// - テスト用の管理者のお知らせは既読なので、未読に戻して（resetAnnouncements）から開く。見出しと要になる文は、アプリの定数から読まずに書く
// - 「閉じる」を 1 回ずつ押すときは、間をあけて押す（pressAnnouncementClose・closeAnnouncement）。続けて押したときの結果は、押した時刻の差で
//   決まるので、機械の速さで変わらないように、時刻を決めて押す（timedPresses）
// - 保存を待たないことは、既読の要求を止めて（holdPath）確かめる。未読に戻すのは、前の既読が保存された（204 を見た）あとにする
// - お知らせを出さない画面では、読み込みの途中に一瞬だけ出て消えることも無いように、文書に入った要素を読み込みの初めから見張る
//   （watchAnnouncementElements）
// 終わりに、開いたページで捕まらなかった例外（watchPageErrors）が無いことも確かめる
import type { Locator, Page, Request } from "@playwright/test";

import {
  announcement,
  ANNOUNCEMENT_ORDER,
  closeAnnouncement,
  dismissPath,
  expect,
  expectAnnouncement,
  expectInside,
  expectNoAnnouncement,
  expectNoHorizontalScroll,
  holdPath,
  isDismissPath,
  listTools,
  loginViaUi,
  logoutViaAccount,
  nextFrames,
  openDialog,
  openResultDetail,
  pathOf,
  pressAnnouncementClose,
  printPagePathForE2e,
  rectOf,
  resetAnnouncements,
  seedExam,
  setAdminSuspendedForE2e,
  sidebar,
  submitLogin,
  test,
  waitAnnouncementGuard,
  watchPageErrors,
  watchRequests,
} from "../support/admin-ui";
import { ANNOUNCEMENT_OPEN_GUARD_MS, type AnnouncementKey } from "@/lib/presentation/announcements";
import type { MeDto } from "@/lib/services/dto/admin";

/** お知らせの見出しの 2 行（11-8 §2.8.3〜§2.8.5） */
const TITLE_LINES: Readonly<Record<AnnouncementKey, readonly [string, string]>> = {
  employment_analysis: ["在籍・退職の分析が", "使えるようになりました"],
  ai_training: ["AI 育成・定着アドバイザー", "が使えるようになりました"],
  ai_recruitment: ["AI 採用・育成アドバイザー", "が使えるようになりました"],
};

/**
 * 育成・定着の AI 解説が無効のときに出る 2 つ（§2.8.1）。E2E のサーバでは有効なので、AI 育成・定着アドバイザーだけを既読にして、同じ並びに
 * する
 */
const WITHOUT_TRAINING = ["employment_analysis", "ai_recruitment"] as const;

/** 幅を確かめる画面の大きさ: 中くらいの幅・狭い幅（11-8 §5）と、スマートフォンを横にしたくらいの低い画面 */
const SIZES = [
  { width: 1000, height: 800 },
  { width: 390, height: 844 },
  { width: 568, height: 320 },
] as const;

/** 標準の枠の画面（§2.8.1）のうち、ログインのあとに着く回答一覧のほか */
const OTHER_SCREENS = [
  { path: "/admin/classification", name: "組織内分類" },
  { path: "/admin/employment", name: "在籍・退職" },
  { path: "/admin/account", name: "アカウント" },
] as const;

/** 既読の要求 */
const isDismiss = (request: Request): boolean => isDismissPath(pathOf(request));

/** 見出し 1（画面の名前） */
const heading = (page: Page, name: string): Locator =>
  page.getByRole("heading", { level: 1, name, exact: true });

/** ログインしている本人の、サーバの側でまだ閉じていないお知らせ（GET /me。画面を通さずに読む） */
async function pendingOnServer(page: Page): Promise<readonly string[]> {
  const response = await page.request.get("/api/v1/admin/me");
  expect(response.status(), "GET /me の応答").toBe(200);
  return ((await response.json()) as MeDto).pendingAnnouncements;
}

/** 送った既読の要求（saves の from 番目から）が、keys の順に 1 回ずつの POST で、どれも 204 */
async function expectSaved(
  saves: readonly Request[],
  keys: readonly AnnouncementKey[],
  from = 0,
): Promise<void> {
  await expect
    .poll(() => saves.slice(from).map((save) => `${save.method()} ${pathOf(save)}`), "既読の要求")
    .toEqual(keys.map((key) => `POST ${dismissPath(key)}`));
  for (const save of saves.slice(from)) {
    expect((await save.response())?.status(), `${pathOf(save)} の応答`).toBe(204);
  }
}

/** 開いているお知らせの層の、縦に動かした位置（px）と、下に隠れている高さ（px） */
const layerScroll = (page: Page) =>
  announcement(page).layer.evaluate((el) => ({
    top: el.scrollTop,
    below: el.scrollHeight - el.clientHeight - el.scrollTop,
  }));

/** 見張りを入れたページの window（お知らせの要素が文書に入ったことがあれば真。見張りの前に読み込んだページには値が無い） */
type WatchedWindow = Window & { announcementEverInDocument?: boolean };

/**
 * これから読み込むページで、読み込みの初めから、お知らせの要素（閉じた形も）が文書に入ったことがあるかを見張る。返す関数は、いまのページでの
 * 答え。入ってすぐ外れた要素も数える（あとから数える expectNoAnnouncement では、一瞬だけ出て消えたお知らせは分からない）
 */
async function watchAnnouncementElements(page: Page): Promise<() => Promise<boolean | undefined>> {
  await page.addInitScript(() => {
    const watched: WatchedWindow = window;
    watched.announcementEverInDocument = false;
    new MutationObserver((records) => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches(".ann-layer") || node.querySelector(".ann-layer")) {
            watched.announcementEverInDocument = true;
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
  return () => page.evaluate(() => (window as WatchedWindow).announcementEverInDocument);
}

/**
 * お知らせ key だけが、後ろの画面を操作できない形（モーダル）で開いている。2 行の見出しが読み上げの名前で、焦点は「閉じる」、層は先頭（見出し
 * から見える位置）
 */
async function expectOpened(page: Page, key: AnnouncementKey, label: string): Promise<void> {
  const { layer, title } = announcement(page);
  const lines = TITLE_LINES[key];
  await expectAnnouncement(page, key, label);
  expect(await layer.evaluate((el) => el.matches(":modal")), `${label}: モーダル`).toBe(true);
  expect(await title.innerText(), label).toBe(lines.join("\n"));
  await expect(
    page.getByRole("dialog", { name: lines.join(" "), exact: true }),
    label,
  ).toBeVisible();
  // 層を先頭に戻す処理は、開いたすぐあとと、次の描画のフレームに動く（§2.8.2）ので、そのあとに見る
  await nextFrames(page);
  expect((await layerScroll(page)).top, `${label}: 層の位置`).toBe(0);
}

interface Point {
  readonly x: number;
  readonly y: number;
}

/** 部品を画面の中に入れて、その真ん中の位置を返す */
async function centerOf(part: Locator): Promise<Point> {
  await part.scrollIntoViewIfNeeded();
  const { left, top, right, bottom } = await rectOf(part);
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}

/**
 * マウスの左ボタンを、押した時刻を決めて押す関数を作る。at はその時刻（Date.now() と同じ数え方のミリ秒）で、ページに届く event の timeStamp になる
 * （ブラウザの DevTools のプロトコルで送る）。clickCount は、続けて押した何回目か（event の detail）
 */
async function timedPresses(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return async (point: Point, at: number, clickCount: number): Promise<void> => {
    for (const type of ["mousePressed", "mouseReleased"] as const) {
      await cdp.send("Input.dispatchMouseEvent", {
        type,
        ...point,
        button: "left",
        clickCount,
        timestamp: at / 1_000,
      });
    }
  };
}

test("M7-misc-33 新機能のお知らせ（1440×900）: 3 つとも未読の管理者（役割 admin）がログインすると、在籍・退職の分析（項目 3 つと注記）→ AI 育成・定着アドバイザー → AI 採用・育成アドバイザー の順に 1 つずつ開く。Esc でも暗幕のクリックでも閉じず、「閉じる」で、既読の保存を待たずに次へ進む。保存の途中で別の画面へ移っても出し直さない。既読は 1 つに 1 回ずつ送られて保存され、通知は出ない。そのあとは、読み込み直し・結果詳細・回答一覧・ログインし直しのどれでも出ない。別の管理者（責任者）がログインすると、回答一覧・組織内分類・在籍・退職・アカウント・結果詳細のどれを開いても、最初のお知らせから出る", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const saves = watchRequests(page, isDismiss);
  resetAnnouncements(adminOrg.adminEmail);
  resetAnnouncements(adminOrg.ownerEmail);
  await loginViaUi(page, adminOrg.adminEmail);

  // 1 つ目（§2.8.5）
  const { title, items, note, footnote } = announcement(page);
  await expectOpened(page, "employment_analysis", "ログインのあと");
  await expect(items).toHaveText([
    "1「在籍・退職」画面で、入社日・退職日を登録できます（各行の右端の「変更」から）。",
    /^2「組織内分類」で/,
    /^3キャラクターのタイプごとに/,
  ]);
  await expect(note).toHaveText(/^※ 区分は、求職者用の回答リンクから受験された方を「求職者」/);
  await expect(footnote).toHaveText("※ このお知らせは一度閉じると表示されません");

  // 「閉じる」のほかでは閉じない（§2.8.2）。Chrome は、cancel を止めても、間に利用者の操作が無い 2 回目の Esc では閉じるので、続けて 2 回押す。
  // 2 回の間には何も挟まない（間にページを読むと、2 回目も止められることが多く、守りが外れても気づかない）。暗幕を押すと、焦点が「閉じる」から
  // 外れるので、そのあとの Esc も見る
  const pressEscTwice = async (): Promise<void> => {
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  };
  const others: ReadonlyArray<readonly [how: string, act: () => Promise<void>]> = [
    ["続けて 2 回押した Esc", pressEscTwice],
    ["暗幕のクリック", () => page.mouse.click(5, 5)],
    ["暗幕のクリックのあとに続けて 2 回押した Esc", pressEscTwice],
  ];
  for (const [how, act] of others) {
    await act();
    await nextFrames(page);
    await expect(title, how).toHaveText(TITLE_LINES.employment_analysis.join(""));
  }
  expect(saves.length, "ここまでに送った既読の要求").toBe(0);

  // 「閉じる」で次が開く。既読の要求を止めたままなので、保存を待っていない（§2.8.2）
  const release = await holdPath(page, isDismissPath);
  await pressAnnouncementClose(page);
  await expectOpened(page, "ai_training", "1 つ目を閉じたあと");
  await expect(items).toHaveCount(4);
  await pressAnnouncementClose(page);
  await expectOpened(page, "ai_recruitment", "2 つ目を閉じたあと");
  await expect(items).toHaveCount(3);
  await pressAnnouncementClose(page);
  await expectNoAnnouncement(page, "3 つ目を閉じたあと");
  await expect(openDialog(page)).toHaveCount(0);

  // 保存の途中（サーバの側では、まだ 3 つとも未読）で別の画面へ移っても、出し直さない（§2.8.1）
  await sidebar(page).getByRole("link", { name: "組織内分類", exact: true }).click();
  await expect(heading(page, "組織内分類")).toBeVisible();
  expect(await pendingOnServer(page), "保存の途中の未読").toEqual(ANNOUNCEMENT_ORDER);
  await expectNoAnnouncement(page, "保存の途中で移った組織内分類");

  // 要求を放すと、3 つとも保存される。通知は出ない
  await release();
  await expectSaved(saves, ANNOUNCEMENT_ORDER);
  await nextFrames(page);
  expect(await page.locator(".toast").count(), "通知の数").toBe(0);
  expect(await pendingOnServer(page), "保存のあとの未読").toEqual([]);

  // 一度閉じると、もう出ない
  const { resultId } = seedExam(adminOrg, 1);
  await page.reload();
  await expect(heading(page, "組織内分類")).toBeVisible();
  await expectNoAnnouncement(page, "読み込み直し");
  await openResultDetail(page, resultId);
  await expectNoAnnouncement(page, "結果詳細");
  await page.goto("/admin");
  await expect(heading(page, "回答一覧")).toBeVisible();
  await expectNoAnnouncement(page, "回答一覧");
  await logoutViaAccount(page);
  await loginViaUi(page, adminOrg.adminEmail);
  await expectNoAnnouncement(page, "ログインし直し");
  expect(saves.length, "既読の要求の数").toBe(3);

  // 別の管理者には出る（管理者ごと）。標準の枠のどの画面でも、結果詳細の枠でも出る（§2.8.1）
  await logoutViaAccount(page);
  await loginViaUi(page, adminOrg.ownerEmail);
  await expectOpened(page, "employment_analysis", "責任者の回答一覧");
  for (const { path, name } of OTHER_SCREENS) {
    await page.goto(path);
    await expect(heading(page, name)).toBeVisible();
    await expectOpened(page, "employment_analysis", `責任者の${name}`);
  }
  await openResultDetail(page, resultId);
  await expectOpened(page, "employment_analysis", "責任者の結果詳細");
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-misc-33 新機能のお知らせの幅と低い画面（1000×800・390×844・568×320）: どの大きさでも、3 つのお知らせのどれも、箱が画面の左右の縁から 16px 以上内側にあり、ページもお知らせの層も横に動かない。開いたときは層の先頭で、見出しが画面の中にある。ホイールで下の端まで動かすと、「閉じる」と下の注記が画面の中に入る", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  await loginViaUi(page, adminOrg.adminEmail);
  const { layer, box, title, close, footnote } = announcement(page);
  for (const size of SIZES) {
    resetAnnouncements(adminOrg.adminEmail);
    await page.setViewportSize(size);
    await page.goto("/admin");
    for (const key of ANNOUNCEMENT_ORDER) {
      const label = `${size.width}×${size.height} の ${key}`;
      await expectOpened(page, key, label);

      // 横: 箱の左右の余白と、横にはみ出す幅（画面の幅は、層の中の幅で見る。スクロールバーが場所を取るときは、その分を除く）
      const view = await layer.evaluate((el) => ({
        width: el.clientWidth,
        height: el.clientHeight,
        overflow: el.scrollWidth - el.clientWidth,
      }));
      const { left, right } = await rectOf(box);
      const sides = Math.min(left, view.width - right);
      expect(sides, `${label}: 箱の左右の余白`).toBeGreaterThanOrEqual(15.5);
      expect(view.overflow, `${label}: 層が横にはみ出す幅`).toBe(0);
      await expectNoHorizontalScroll(page, `${label}: ページ`);

      // 縦: 見出しから見えて、下の端まで動かせる。568×320 では、どれも画面に収まらない（箱の高さは 296px 以上で、上下の余白が 150px ある）
      const screen = { left: 0, top: 0, right: view.width, bottom: view.height };
      expectInside(await rectOf(title), screen, `${label}: 開いたときの見出し`);
      if (size.height === 320) {
        expect((await layerScroll(page)).below, `${label}: 下に隠れている高さ`).toBeGreaterThan(0);
      }
      await page.mouse.move(view.width / 2, view.height / 2);
      await page.mouse.wheel(0, 5_000);
      await expect
        .poll(async () => (await layerScroll(page)).below, `${label}: 動かしたあとに隠れている高さ`)
        .toBeLessThanOrEqual(1);
      expectInside(await rectOf(close), screen, `${label}: 下の端の「閉じる」`);
      expectInside(await rectOf(footnote), screen, `${label}: 下の端の注記`);
      await closeAnnouncement(page, key);
    }
    await expectNoAnnouncement(page, `${size.width}×${size.height} で 3 つとも閉じたあと`);
  }
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-misc-33 新機能のお知らせの 2 つの並び（育成・定着の AI 解説が無効のときと同じ、在籍・退職の分析 → AI 採用・育成アドバイザー。1440×900・390×844）と、続けて押したとき: 1 つ目の「閉じる」を押して 0.2 秒あとに同じ所を押しても、2 つ目の文字は選ばれず、焦点は「閉じる」のまま。そのあと 0.2 秒おきに 2 つ目の「閉じる」を何回も押しても（開いてから 0.5 秒を過ぎたあとも）閉じず、既読の要求も増えない。間をあけて押すと閉じて、もう何も出ず、読み込み直しても出ない", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const saves = watchRequests(page, isDismiss);
  await loginViaUi(page, adminOrg.adminEmail);
  const press = await timedPresses(page);
  const { close } = announcement(page);
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    const at = `${width}×${height}`;
    const before = saves.length;
    resetAnnouncements(adminOrg.adminEmail, "ai_training");
    await page.setViewportSize({ width, height });
    await page.goto("/admin");
    await expectOpened(page, "employment_analysis", `${at} の 1 つ目`);

    // 1 つ目を閉じて、続けてもう 1 回、同じ所を押す（§2.8.2）。そこは、2 つ目では、書体と画面の大きさで、文の上にも「閉じる」の上にもなる
    await waitAnnouncementGuard(page);
    const place = await centerOf(close);
    const first = Date.now();
    await press(place, first, 1);
    await expectOpened(page, "ai_recruitment", `${at} の 2 つ目`);
    const opened = Date.now();
    await press(place, first + 200, 2);
    await nextFrames(page);
    await expect(close, `${at} の 2 回目のあとの焦点`).toBeFocused();
    expect(
      await page.evaluate(() => document.getSelection()?.toString()),
      `${at} の 2 回目のあとに選ばれている文字`,
    ).toBe("");

    // さらに続けて、2 つ目の「閉じる」の上で、0.2 秒おきに押す。閉じなかった分も「前に押した」に数えるので、開いてから 0.5 秒を過ぎても
    // 閉じない。2 つ目が開くのが遅い機械でも 0.5 秒を過ぎるように、開いたのを見た時刻（opened）から数えて、いつまで押すかを決める。
    // 続けて押した回数（clickCount）は、ブラウザと同じに、3 の次は 1 に戻す
    const nextPlace = await centerOf(close);
    const until = Math.max(first + 1_000, opened + ANNOUNCEMENT_OPEN_GUARD_MS + 200);
    let last = first + 200;
    for (let count = 3; last < until; count = (count % 3) + 1) {
      last += 200;
      await press(nextPlace, last, count);
      await nextFrames(page);
      await expectAnnouncement(page, "ai_recruitment", `${at} の ${last - first} ミリ秒あと`);
    }
    await expectSaved(saves, ["employment_analysis"], before);

    // 間をあけた 1 回で閉じる。間は、2 つ目が開いた時（いまより前）からも、続けて押した最後からも、0.5 秒より長くする
    const later = Math.max(Date.now(), last) + ANNOUNCEMENT_OPEN_GUARD_MS + 50;
    await press(nextPlace, later, 1);
    await expectNoAnnouncement(page, `${at} で 2 つとも閉じたあと`);
    await expectSaved(saves, WITHOUT_TRAINING, before);
    await page.reload();
    await expect(heading(page, "回答一覧")).toBeVisible();
    await expectNoAnnouncement(page, `${at} の読み込み直し`);
  }
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-misc-33 新機能のお知らせをキーボードで閉じるときと、閉じたあと（在籍・退職の分析 → AI 採用・育成アドバイザー。1440×900）: Enter を押し続けても（0.5 秒より長く）、閉じるのは 1 つ目だけ。離してからもう一度押すと 2 つ目も閉じ、そのあとの Tab で、サイドメニューの先頭の「回答一覧」に焦点が来る。続けて同じタブで責任者がログインすると、前の人が閉じた分は残らず、1 つ目から出る。画面の JS が届く前に検索の欄を押しておくと、2 つとも閉じたあとに、その欄へ焦点が戻る", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const saves = watchRequests(page, isDismiss);
  resetAnnouncements(adminOrg.adminEmail, "ai_training");
  await loginViaUi(page, adminOrg.adminEmail);
  await expectOpened(page, "employment_analysis", "1 つ目");

  // Enter を押し続ける（離さずに down を重ねると、2 回目からは、キーの自動の繰り返しになる）。0.5 秒を過ぎたあとの繰り返しでも閉じない
  await waitAnnouncementGuard(page);
  await page.keyboard.down("Enter");
  await expectOpened(page, "ai_recruitment", "2 つ目");
  await page.keyboard.down("Enter");
  await waitAnnouncementGuard(page);
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await nextFrames(page);
  await expectAnnouncement(page, "ai_recruitment", "Enter を押し続けたあと");
  await expectSaved(saves, ["employment_analysis"]);

  // 離してから 1 回押すと閉じる。最後のお知らせのあとは、次の Tab が、お知らせの無い画面と同じに、先頭の部品から始まる
  await waitAnnouncementGuard(page);
  await page.keyboard.press("Enter");
  await expectNoAnnouncement(page, "Enter で 2 つとも閉じたあと");
  await page.keyboard.press("Tab");
  await expect(
    sidebar(page).getByRole("link", { name: "回答一覧", exact: true }),
    "閉じたあとの Tab",
  ).toBeFocused();
  await expectSaved(saves, WITHOUT_TRAINING);

  // このタブで閉じたお知らせの記憶（§2.8.1）は、ログアウトとログインがページを読み込み直すので、別の人には残らない。ログイン画面は、着いたまま
  // 使う（loginViaUi のように開き直すと、アプリがページを読み込み直さない作りに変わっても、ここで記憶が消えて気づかない）
  resetAnnouncements(adminOrg.ownerEmail, "ai_training");
  await logoutViaAccount(page);
  await submitLogin(page, adminOrg.ownerEmail);
  await page.waitForURL((url) => url.pathname === "/admin");
  await expectOpened(page, "employment_analysis", "同じタブでログインした責任者");

  // お知らせが開く前に焦点のあった部品があれば、そこへ戻る。画面の JS が届く前（お知らせが開く前）に、検索の欄を押した形
  const release = await holdPath(page, (path) => /^\/_next\/static\/.*\.js$/.test(path));
  await page.goto("/admin", { waitUntil: "commit" });
  const { search } = listTools(page);
  await search.click();
  await release();
  for (const key of WITHOUT_TRAINING) await closeAnnouncement(page, key);
  await expectNoAnnouncement(page, "検索の欄を押しておいて、2 つとも閉じたあと");
  await expect(search, "2 つとも閉じたあとの焦点").toBeFocused();
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-misc-33 最後のお知らせの「閉じる」を続けて押したとき（1440×900。0.3 秒おきに 3 回）: 閉じたあとの 2 回は、その下にある一覧の行に届かず、回答一覧のまま。間をあけて同じ所を押すと、その行の結果詳細が開く", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  resetAnnouncements(adminOrg.adminEmail, "employment_analysis", "ai_training");
  await loginViaUi(page, adminOrg.adminEmail);
  await expectOpened(page, "ai_recruitment", "最後のお知らせだけ");
  const place = await centerOf(announcement(page).close);
  /** ページの部品に届いたクリック（当たった要素が一覧の行の中なら「行」、ほかは要素の名前） */
  const clicks = await page.evaluateHandle(() => {
    const seen: string[] = [];
    document.addEventListener(
      "click",
      ({ target }) => {
        if (target instanceof Element) {
          seen.push(target.closest("tbody tr") ? "行" : target.tagName);
        }
      },
      true,
    );
    return seen;
  });
  const press = await timedPresses(page);

  // 2 回目はダブルクリックになる。3 回目は、1 回目からは 0.5 秒を過ぎているが、止めた 2 回目も「前に押した」に数えるので届かない（§2.8.2）
  await waitAnnouncementGuard(page);
  const first = Date.now();
  for (const [after, clickCount] of [
    [0, 1],
    [300, 2],
    [600, 3],
  ] as const) {
    await press(place, first + after, clickCount);
  }
  await expectNoAnnouncement(page, "3 回押したあと");
  expect(await clicks.jsonValue(), "3 回のうち、届いたクリック").toEqual(["BUTTON"]);
  // 押した所の下には、一覧の行がある（その行の結果詳細のパス）
  const rowHref = await page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest("tbody tr")?.querySelector("a")?.pathname,
    place,
  );
  expect(rowHref, "「閉じる」の下の行").toMatch(/^\/admin\/results\/[^/]+$/);
  await expect(page).toHaveURL((url) => url.pathname === "/admin");
  await expect(heading(page, "回答一覧")).toBeVisible();

  // 間をあけて（続けて押した最後から 0.5 秒より長く）同じ所を押すと、いつもの一覧の操作になる
  await press(place, Math.max(Date.now(), first + 600) + ANNOUNCEMENT_OPEN_GUARD_MS + 50, 1);
  await page.waitForURL((url) => url.pathname === rowHref);
  expect(errors, "ページの誤り").toEqual([]);
});

test("ID なし お知らせの既読を保存できなかったときと、お知らせを出さない画面（11-8 §2.8.1・§2.8.2）: 既読の保存が失敗しても（サーバの誤りと通信の失敗）、通知を出さずに次へ進み、別の画面へ移っても出し直さない。ページを読み込み直すと、最初のお知らせからまた出る。未読のままの管理者が開いても、見つからない画面・印刷用ページ・利用停止の表示・そこからログアウトしたログイン画面には、お知らせの要素が（閉じた形も）無く、読み込みの途中にも文書に入らない", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const saves = watchRequests(page, isDismiss);
  // 印刷用ページは、印刷トークンの責任者のものとして描く（11-5 §3.5）ので、責任者も未読にしておく
  resetAnnouncements(adminOrg.adminEmail);
  resetAnnouncements(adminOrg.ownerEmail);
  await loginViaUi(page, adminOrg.adminEmail);

  // 保存の失敗: 2 つ目は通信の失敗、ほかは 500
  const isDismissUrl = (url: URL): boolean => isDismissPath(url.pathname);
  await page.route(isDismissUrl, (route) =>
    pathOf(route.request()) === dismissPath("ai_training")
      ? route.abort("failed")
      : route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: { code: "INTERNAL_ERROR", message: "サーバでエラーが発生しました", details: {} },
          }),
        }),
  );
  for (const key of ANNOUNCEMENT_ORDER) {
    await expectOpened(page, key, `保存の失敗: ${key}`);
    await pressAnnouncementClose(page);
  }
  await expectNoAnnouncement(page, "3 つとも閉じたあと");
  await expect.poll(() => saves.map(pathOf)).toEqual(ANNOUNCEMENT_ORDER.map(dismissPath));
  const statuses = await Promise.all(saves.map(async (save) => (await save.response())?.status()));
  expect(statuses, "既読の要求の応答（通信の失敗では無い）").toEqual([500, undefined, 500]);
  await nextFrames(page);
  expect(await page.locator(".toast").count(), "通知の数").toBe(0);
  await sidebar(page).getByRole("link", { name: "在籍・退職", exact: true }).click();
  await expect(heading(page, "在籍・退職")).toBeVisible();
  await expectNoAnnouncement(page, "保存の失敗のあとに移った在籍・退職");
  await page.unroute(isDismissUrl);
  // ここからは、読み込むページごとに、お知らせの要素が文書に入ったことがあるかも見張る。お知らせの出る画面では、入る
  const everInDocument = await watchAnnouncementElements(page);
  await page.reload();
  await expectOpened(page, "employment_analysis", "保存の失敗のあとの読み込み直し");
  expect(await everInDocument(), "お知らせの出る画面で、要素が文書に入ったか").toBe(true);
  expect(await pendingOnServer(page), "保存の失敗のあとの未読").toEqual(ANNOUNCEMENT_ORDER);

  // 出さない画面（§2.8.1・§2.1.2）。読み込みの途中にも、文書に入らない（本文ができる前に描くと、見つからない画面で、一瞬出て消える）
  const expectNever = async (label: string): Promise<void> => {
    await expectNoAnnouncement(page, label);
    expect(await everInDocument(), `${label}の読み込みの途中に、要素が文書に入ったか`).toBe(false);
  };
  await page.goto("/admin/results/e2e-no-such-result");
  await expect(page.locator("main [role=alert]")).toHaveText("回答データが見つかりません");
  await expectNever("見つからない画面");

  await page.goto(printPagePathForE2e(adminOrg, seedExam(adminOrg, 1).resultId, "full"));
  await expect(page.locator('html[data-print-ready="true"]')).toBeAttached({ timeout: 20_000 });
  await expectNever("印刷用ページ");

  setAdminSuspendedForE2e(adminOrg.ownerUid, true);
  await page.goto("/admin");
  const suspended = page.getByRole("alertdialog", { name: "利用停止中" });
  await expect(suspended).toBeVisible();
  await expect(page.locator("dialog")).toHaveCount(1);
  await expectNever("利用停止の表示");

  await suspended.getByRole("button", { name: "ログアウト", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/admin/login");
  await expect(page.getByRole("button", { name: "ログイン", exact: true })).toBeVisible();
  await expectNever("ログイン画面");
  expect(errors, "ページの誤り").toEqual([]);
});
