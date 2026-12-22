// M7-misc-34 アカウント画面（役割 admin）、M7-misc-35 アカウント画面（責任者。リンクの作り直しと管理者一覧）、M7-misc-36 お名前とメール
// アドレスの変更（2 件に分ける）、M7-misc-37 パスワードの変更（11-8 §5.3。§2.9・§2.13、K-30・K-39 Q-21。08 §3.4.3 の E-17 のアカウントの
// 分と、E-18 のパスワードの設定を改めたもの）。幅・axe・焦点の枠は M7-misc-40、招待のリンクからの登録は M7-misc-39。
// 部品の動きの細かい分け方（重ねて送らない・失敗ごとの文と欄など）は単体テスト（M7-misc-10・17）が見て、ここでは、実際の画面で、押した・
// 外した・移った結果と、焦点・選択・クリップボード・保存された値を見る。
// 時間に頼らない: 応答の前と後を分けるときは要求を止めて放し、消える通知とボタンの「コピーしました」は、出すとすぐに見る。時間を測るのは、
// メールアドレスを変えたあとの 1.5 秒だけ。どのテストも、組織はテストごとに作り（共有の組織を書き換えない）、終わりに、開いたページで
// 捕まらなかった例外（水和の食い違いは React が reportError で知らせる）が無いことも確かめる
import type { Page, Request, Response } from "@playwright/test";

import {
  accountPage,
  alertToast,
  answerLink,
  E2E_ADMIN_PASSWORD,
  expect,
  grantClipboard,
  INVITE_LINK_PATTERN,
  inviteAlert,
  linkPath,
  loginViaUi,
  newPasswordPath,
  nextFrames,
  openAccountPage,
  passwordResetCode,
  readClipboard,
  resetDialog,
  resultRows,
  sampleSignup,
  setAdminSuspendedForE2e,
  sidebar,
  statusToast,
  submitNewPassword,
  submitReset,
  submitSignup,
  test,
} from "../support/admin-ui";

/** 回答リンクのカード 3 枚の文言（11-8 §2.9.3・§2.9.4）。tag は見出しの右の札、viewers は「結果を見られる人：」のチップ */
const LINK_CARDS = {
  applicant: {
    title: "求職者用の回答リンク",
    tag: "",
    lead: "採用候補者に送ります。回答すると「回答一覧」の求職者に入ります。",
    copy: "コピー",
    viewers: ["責任者", "すべての管理者"],
  },
  executive: {
    title: "既存スタッフ用の回答リンク",
    tag: "",
    lead: "今いるスタッフに送ります。結果は責任者のアカウントでのみ表示されます。",
    copy: "コピー",
    viewers: ["責任者のみ"],
  },
  adminInvite: {
    title: "管理者を追加するリンク",
    tag: "回答者には送らない",
    lead: "受験する人には送らないでください。このリンクで登録した人は、求職者の診断結果をすべて見られるようになります。",
    copy: "管理者追加リンクをコピー",
    viewers: [],
  },
} as const;
const CARD_KEYS = ["applicant", "executive", "adminInvite"] as const;

/** 誤りの欄の下線の色 #DD0D0D（§2.9.6） */
const INVALID_LINE = "rgb(221, 13, 13)";

/** seed の責任者と管理者（役割 admin）のお名前 */
const OWNER_NAME = "テストテスト 院長";
const ADMIN_NAME = "テストテスト 管理者";

const isApi =
  (method: string, path: string) =>
  (request: Request): boolean =>
    request.method() === method && new URL(request.url()).pathname === path;
/** お名前とメールアドレスの更新（§3.8）・リンクの作り直し（§3.9）・管理者追加の登録（§3.11） */
const isUpdateMe = isApi("PATCH", "/api/v1/admin/me");
const isRotate = isApi("POST", "/api/v1/admin/organization/invite-token");
const isAcceptInvite = isApi("POST", "/auth/invite");

/** 条件に合う要求を、送った順に集める（返す配列に、送った時に入る） */
function watchRequests(page: Page, matches: (request: Request) => boolean): Request[] {
  const requests: Request[] = [];
  page.on("request", (request) => {
    if (matches(request)) requests.push(request);
  });
  return requests;
}

/** ページで捕まらなかった例外を集める（返す配列に入る） */
function watchPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/**
 * お名前とメールアドレスの更新の要求を、サーバへ送り出さずに止める。返す関数で放すと、要求はそのままサーバへ送られる。返す関数は、応答が
 * 画面に届いて、画面の続きの処理が済む（描画のフレームを 2 つ待つ）まで待つ
 */
async function holdUpdateMe(page: Page): Promise<() => Promise<Response>> {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  await page.route("**/api/v1/admin/me", async (route) => {
    await gate;
    await route.continue();
  });
  return async () => {
    const answered = page.waitForResponse((r) => isUpdateMe(r.request()), { timeout: 15_000 });
    open();
    const response = await answered;
    await response.finished();
    await nextFrames(page);
    return response;
  };
}

test("M7-misc-34 アカウント画面（役割 admin）: 見出しと説明、回答リンクのカード 3 枚の文言・チップ・リンク（管理者を追加するリンクも見える）。「リンクを作り直す」と管理者一覧が無い。3 枚とも、コピーするとそのカードのリンクがクリップボードに入り、通知と、ボタンの「コピーしました」（地 #15805E）が出て、ボタンは元の文字に戻る。クリップボードに書けないときは、欄に焦点を移して全体を選ぶ", async ({
  page,
  context,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  await grantClipboard(context);
  await loginViaUi(page, adminOrg.adminEmail);
  await openAccountPage(page);
  const account = accountPage(page);
  const links = {
    applicant: answerLink(adminOrg.organizationId, "applicant"),
    executive: answerLink(adminOrg.organizationId, "executive"),
    adminInvite: adminOrg.inviteLink,
  };

  // 見出しと説明（§2.9.2）。見出し 2 は、3 枚のカード（3 枚目は札が続く）と「ログイン情報」だけ
  await expect(page.locator(".acc-ph p")).toHaveText(
    "受験してもらうための回答リンクと、ログイン情報を管理します。",
  );
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
    ...CARD_KEYS.map((key) => LINK_CARDS[key].title + LINK_CARDS[key].tag),
    "ログイン情報",
  ]);
  await expect(page.locator(".acc-sd")).toHaveText(
    "お名前とメールアドレスの確認、メールアドレス・パスワードの変更ができます。",
  );

  // カード 3 枚（§2.9.3・§2.9.4）。欄は読み取り専用で、読み上げの名前は見出し（札の文字は入らない）
  await expect(account.cards).toHaveCount(CARD_KEYS.length);
  for (const key of CARD_KEYS) {
    const { root, field, copy } = account[key];
    const text = LINK_CARDS[key];
    await expect(root.locator(".acc-d"), key).toHaveText(text.lead);
    await expect(field, key).toHaveAccessibleName(text.title);
    await expect(field, key).toHaveAttribute("readonly");
    await expect(field, key).toHaveValue(links[key]);
    await expect(copy, key).toHaveText(text.copy);
    await expect(root.locator(".acc-chip"), key).toHaveText([...text.viewers]);
  }
  await expect(page.locator(".acc-who")).toHaveText([
    "結果を見られる人：責任者すべての管理者",
    "結果を見られる人：責任者のみ",
  ]);

  // ログイン情報（§2.9.6）は、ログインした人のもの
  await expect(account.name).toHaveValue(ADMIN_NAME);
  await expect(account.email).toHaveValue(adminOrg.adminEmail);

  // 責任者の権限だけのもの（§2.9.4・§2.9.5）は無い
  await expect(account.rotate).toHaveCount(0);
  await expect(account.confirm.root).toHaveCount(0);
  await expect(account.adminTable).toHaveCount(0);

  // コピー（§2.9.3）。地の色は、マウスを外してから見る（3 枚目は、マウスを載せている間だけ、警告の色のボタンのマウスのときの地のまま。
  // 参照元の CSS のとおり）
  for (const key of CARD_KEYS) {
    const { copy } = account[key];
    await copy.click();
    await expect(copy, key).toHaveText("コピーしました");
    await expect(copy, key).toBeFocused();
    await page.mouse.move(1, 1);
    await expect(copy, key).toHaveCSS("background-color", "rgb(21, 128, 94)");
    await expect(statusToast(page), key).toHaveText(`${LINK_CARDS[key].title}をコピーしました`);
    expect(await readClipboard(page), key).toBe(links[key]);
  }
  // 1.8 秒たつと元の文字に戻る（時間は M7-misc-10 の単体テスト）
  for (const key of CARD_KEYS) {
    await expect(account[key].copy, key).toHaveText(LINK_CARDS[key].copy);
  }

  // クリップボードに書けないとき（権限が無いなど）: 欄に焦点を移して全体を選び、手でコピーしてもらう
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException("", "NotAllowedError"));
  });
  const { field, copy } = account.applicant;
  await copy.click();
  await expect(statusToast(page)).toHaveText("選択しました。コピーしてください");
  await expect(field).toBeFocused();
  expect(
    await field.evaluate((el: HTMLInputElement) =>
      el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0),
    ),
  ).toBe(links.applicant);
  await expect(copy).toHaveText(LINK_CARDS.applicant.copy);

  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-misc-35 アカウント画面（責任者）: 管理者一覧に全員のお名前・メールアドレス・役割（責任者・管理者）・状態（有効・停止中）・登録日。「リンクを作り直す」の確認は、「キャンセル」と Esc では何も変えずに閉じ、作り直しに失敗すると開いたまま。「作り直す」で欄が新しいリンクになって通知が出る（読み込み直しても新しいリンク）。古いリンクでの登録は招待のリンクの通知で断り、新しいリンクでは登録して管理画面へ入れる", async ({
  page,
  browser,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const rotations = watchRequests(page, isRotate);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openAccountPage(page);
  const account = accountPage(page);
  const oldLink = adminOrg.inviteLink;

  // 管理者一覧（§2.9.5）。登録日は YYYY/MM/DD HH:mm
  await expect(page.locator(".acc-admins .acc-d")).toHaveText(
    "この組織で管理画面を使える人の一覧です。責任者にだけ表示されます。",
  );
  await expect(account.adminTable.getByRole("columnheader")).toHaveText([
    "お名前",
    "メールアドレス",
    "役割",
    "状態",
    "登録日",
  ]);
  const rows = account.adminTable.locator("tbody tr");
  const expectRow = (email: string, name: string, role: string, state: string) =>
    expect(rows.filter({ hasText: email }).getByRole("cell")).toHaveText([
      name,
      email,
      role,
      state,
      /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/,
    ]);
  await expect(rows).toHaveCount(2);
  await expectRow(adminOrg.ownerEmail, OWNER_NAME, "責任者", "有効");
  await expectRow(adminOrg.adminEmail, ADMIN_NAME, "管理者", "有効");

  // 作り直しの確認（§2.9.4）。開いたら「キャンセル」に焦点。「キャンセル」と Esc では、閉じて「リンクを作り直す」へ焦点が戻るだけで、
  // 作り直しを頼まない
  await expect(account.adminInvite.field).toHaveValue(oldLink);
  const openConfirm = async () => {
    await account.rotate.click();
    await expect(account.confirm.root).toBeVisible();
    await expect(account.confirm.cancel).toBeFocused();
  };
  const expectClosedUnchanged = async (how: string) => {
    await expect(account.confirm.root, how).toBeHidden();
    await expect(account.rotate, how).toBeFocused();
    await expect(account.adminInvite.field, how).toHaveValue(oldLink);
    expect(rotations.length, how).toBe(0);
  };
  await openConfirm();
  await expect(account.confirm.root).toHaveAccessibleName(
    "管理者を追加するリンクを作り直しますか？",
  );
  await expect(account.confirm.root).toHaveAccessibleDescription(
    "作り直すと、今のリンクは使えなくなります。まだ登録していない人には、新しいリンクを送り直してください。",
  );
  await account.confirm.cancel.click();
  await expectClosedUnchanged("キャンセル");
  await openConfirm();
  await page.keyboard.press("Escape");
  await expectClosedUnchanged("Esc");

  // 失敗（1 回だけ 500 を返す）: 開いたまま、エラーの通知に応答の文。欄は変わらない
  await page.route(
    "**/api/v1/admin/organization/invite-token",
    (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "INTERNAL_ERROR", message: "サーバでエラーが発生しました", details: {} },
        }),
      }),
    { times: 1 },
  );
  await openConfirm();
  await account.confirm.ok.click();
  await expect(alertToast(page)).toHaveText("サーバでエラーが発生しました");
  await expect(account.confirm.root).toBeVisible();
  await expect(account.adminInvite.field).toHaveValue(oldLink);

  // もう一度「作り直す」: 閉じて通知を出し、欄は新しいリンク。焦点は「リンクを作り直す」へ戻る
  await account.confirm.ok.click();
  await expect(statusToast(page)).toHaveText("管理者を追加するリンクを作り直しました");
  await expect(account.confirm.root).toBeHidden();
  await expect(account.rotate).toBeFocused();
  await expect(account.adminInvite.field).not.toHaveValue(oldLink);
  await expect(account.adminInvite.field).toHaveValue(INVITE_LINK_PATTERN);
  const newLink = await account.adminInvite.field.inputValue();
  expect(rotations.length).toBe(2);

  // 読み込み直しても新しいリンク。管理者（admin）を止めておくと、一覧のその人の状態だけが「停止中」になる
  setAdminSuspendedForE2e(adminOrg.adminUid, true);
  await openAccountPage(page);
  await expect(account.adminInvite.field).toHaveValue(newLink);
  await expectRow(adminOrg.ownerEmail, OWNER_NAME, "責任者", "有効");
  await expectRow(adminOrg.adminEmail, ADMIN_NAME, "管理者", "停止中");

  // 古いリンクを受け取った人（ログインしていない別のブラウザのコンテキスト）が登録すると、サーバが断り、招待のリンクの通知が出る（§2.12.3・
  // §2.12.4）。同じ値で、新しいリンクからは登録できて、そのまま回答一覧（求職者の 8 件）に入る
  const visitor = await (await browser.newContext()).newPage();
  const visitorErrors = watchPageErrors(visitor);
  const invited = sampleSignup();
  await visitor.goto(linkPath(oldLink));
  const [refused] = await Promise.all([
    visitor.waitForResponse((r) => isAcceptInvite(r.request())),
    submitSignup(visitor, invited),
  ]);
  expect(refused.status()).toBe(404);
  const alert = inviteAlert(visitor);
  await expect(alert.root).toBeVisible();
  await expect(alert.title).toHaveText("エラー");
  expect((await alert.text.innerText()).split("\n")).toEqual([
    "招待リンクが間違っております。",
    "再度リンクをお確かめください。",
  ]);
  await visitor.goto(linkPath(newLink));
  await submitSignup(visitor, invited);
  await visitor.waitForURL((url) => url.pathname === "/admin");
  await expect(resultRows(visitor)).toHaveCount(8);
  await visitor.context().close();

  expect([...errors, ...visitorErrors], "ページの誤り").toEqual([]);
});

test("M7-misc-36 お名前: 欄からフォーカスを外すと、前後の空白を除いて保存し、「保存しました」の通知が出て、管理者一覧の自分の行も変わる。Enter でも保存する。読み込み直しても新しいお名前。空では保存せず、エラーの通知と誤りの色。書き換えてすぐ別の画面へ移っても保存され、「戻る」で戻ると新しいお名前が出る。送るのは、変えるたびに 1 回だけ", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const updates = watchRequests(page, isUpdateMe);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openAccountPage(page);
  const account = accountPage(page);
  const listed = account.adminTable
    .locator("tbody tr")
    .filter({ hasText: adminOrg.ownerEmail })
    .getByRole("cell")
    .first();
  await expect(account.name).toHaveValue(OWNER_NAME);

  // フォーカスを外す（§2.9.6）。欄は保存した値（前後の空白を除いたもの）になり、画面を読み直して一覧の行も変わる
  await account.name.fill("\u3000テストテスト 改名 ");
  await page.keyboard.press("Tab");
  await expect(statusToast(page)).toHaveText("保存しました");
  await expect(account.name).toHaveValue("テストテスト 改名");
  await expect(listed).toHaveText("テストテスト 改名");

  // Enter（焦点は欄のまま）。そのあとでフォーカスを外しても、もう一度は送らない（送った数は最後に見る）
  await account.name.fill("テストテスト 再改名");
  await page.keyboard.press("Enter");
  await expect(listed).toHaveText("テストテスト 再改名");
  await expect(account.name).toBeFocused();
  await page.keyboard.press("Tab");
  await openAccountPage(page);
  await expect(account.name).toHaveValue("テストテスト 再改名");

  // 空: 送らずに、エラーの通知と下線の誤りの色。書き換えると誤りでなくなる
  await account.name.fill("");
  await page.keyboard.press("Tab");
  await expect(alertToast(page)).toHaveText("お名前を入力してください");
  await expect(account.name).toHaveAttribute("aria-invalid", "true");
  await expect(account.name).toHaveCSS("border-bottom-color", INVALID_LINE);
  await account.name.fill("テストテスト 移動");
  await expect(account.name).not.toHaveAttribute("aria-invalid");

  // 書き換えてすぐ、サイドメニューで回答一覧へ移る（フォーカスが外れて送る）。応答は、移ったあとに届くようにする
  const release = await holdUpdateMe(page);
  await sidebar(page).getByRole("link", { name: "回答一覧", exact: true }).click();
  await expect
    .poll(() => updates.at(-1)?.postDataJSON(), "移るときに送る")
    .toEqual({ name: "テストテスト 移動" });
  await page.waitForURL((url) => url.pathname === "/admin");
  await expect(page.getByRole("heading", { level: 1, name: "回答一覧" })).toBeVisible();
  expect((await release()).status()).toBe(200);
  // 「戻る」で戻ると、前の描画が使い回されても、欄と一覧は新しいお名前。読み込み直しても同じ
  await page.goBack();
  await page.waitForURL((url) => url.pathname === "/admin/account");
  await expect(account.name).toHaveValue("テストテスト 移動");
  await expect(listed).toHaveText("テストテスト 移動");
  await openAccountPage(page);
  await expect(account.name).toHaveValue("テストテスト 移動");

  expect(updates.map((request) => request.postDataJSON())).toEqual([
    { name: "テストテスト 改名" },
    { name: "テストテスト 再改名" },
    { name: "テストテスト 移動" },
  ]);
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-misc-36 メールアドレス: 誤ったパスワードでは、変えずに T-38 の通知とパスワードの欄の誤りの色。正しいパスワードで T-37 の通知が出て、1.5 秒後にログイン画面（クエリなし）へ移り、新しいメールアドレスでログインできる", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const updates = watchRequests(page, isUpdateMe);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openAccountPage(page);
  const account = accountPage(page);
  const newEmail = `e2e-renamed-${Date.now()}@example.com`;

  // 新しいメールアドレス → パスワード → ボタンの順に出る（§2.9.7）
  await expect(account.password).toHaveCount(0);
  await account.newEmail.fill(newEmail);
  await expect(account.password).toBeVisible();
  await expect(account.changeEmail).toHaveCount(0);

  // 誤ったパスワード: 再認証で断られ、更新の要求は送らない
  await account.password.fill("wrong-password-9");
  await account.changeEmail.click();
  await expect(alertToast(page)).toHaveText("現在のパスワードが正しくありません");
  await expect(account.password).toHaveCSS("border-bottom-color", INVALID_LINE);
  await expect(account.newEmail).not.toHaveAttribute("aria-invalid");
  expect(updates.length).toBe(0);

  // 正しいパスワード: 通知（T-37）を読めるように、1.5 秒たってからログイン画面へ移る。下限は、押してから移るまで（再認証と更新の時間が
  // 入るので、必ず 1.5 秒より長い）、上限は、通知が見えてから移るまでで見る
  await account.password.fill(E2E_ADMIN_PASSWORD);
  const moving = page
    .waitForURL((url) => url.pathname === "/admin/login", { waitUntil: "commit" })
    .then(() => ({ search: new URL(page.url()).search, at: Date.now() }));
  // 移るのを待っている間にテストが失敗したときの拒否を、処理されない拒否にしない（結果は下の await で受け取る）
  moving.catch(() => undefined);
  const pressedAt = Date.now();
  await account.changeEmail.click();
  await expect(statusToast(page)).toHaveText(
    "メールアドレスを変更しました。もう一度ログインしてください",
  );
  const shownAt = Date.now();
  const moved = await moving;
  expect(moved.search).toBe(""); // 「リセット完了」を出す reset=1 も、前の画面へ戻す next も付かない
  expect(moved.at - pressedAt).toBeGreaterThanOrEqual(1_500);
  expect(moved.at - shownAt).toBeLessThan(3_000);
  expect(updates.map((request) => request.postDataJSON())).toEqual([
    { email: newEmail, reauthIdToken: expect.any(String) },
  ]);

  // 前のセッションは使えないので、ログイン画面のまま。新しいメールアドレスでログインでき、アカウント画面の欄にも出る
  await page.waitForLoadState();
  await expect(
    page.getByRole("heading", { level: 1, name: "ログイン", exact: true }),
  ).toBeVisible();
  await loginViaUi(page, newEmail);
  await openAccountPage(page);
  await expect(account.email).toHaveValue(newEmail);

  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-misc-37 パスワードの変更: アカウント画面の「変更する」で今のメールアドレスが入った再設定のポップアップが開き、「送信する」で送信のあとの形になる。メールのリンクで新しいパスワードを決めると、ログイン画面で「リセット完了」の通知が出て（URL に reset は残らない）、新しいパスワードでログインできる", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  await loginViaUi(page, adminOrg.adminEmail);
  await openAccountPage(page);
  const account = accountPage(page);
  const dialog = resetDialog(page);

  // 再設定のポップアップ（§2.9.8・§2.13.1）。欄は今のメールアドレスで、焦点が来る
  await account.changePassword.click();
  await expect(dialog.root).toBeVisible();
  await expect(dialog.title).toHaveText("パスワード再設定");
  await expect(dialog.email).toHaveValue(adminOrg.adminEmail);
  await expect(dialog.email).toBeFocused();
  await submitReset(page);
  await expect(dialog.title).toHaveText("メールをご確認ください");
  await expect(dialog.sent).toContainText("パスワード再設定用リンクを送信しました。");
  await dialog.close.click();
  await expect(dialog.root).toBeHidden();
  await expect(account.changePassword).toBeFocused();

  // 届いたリンクを、ログインしたままのブラウザで開いて、新しいパスワードを決める（§2.13.3）。ログアウトしてログイン画面へ移り、そこで通知が
  // 出る（§2.11.3）。通知は 2.2 秒で消えるので、「変更する」を押す前から待つ
  const newPassword = "e2e-renewed-pass-2468";
  await page.goto(newPasswordPath(await passwordResetCode(adminOrg.adminEmail)));
  await Promise.all([
    expect(statusToast(page)).toHaveText("リセット完了パスワードのリセットが完了しました。", {
      timeout: 15_000,
    }),
    submitNewPassword(page, newPassword),
  ]);
  await expect(page).toHaveURL((url) => url.pathname === "/admin/login" && url.search === "");

  // 新しいパスワードでログインできる
  await loginViaUi(page, adminOrg.adminEmail, newPassword);
  await expect(resultRows(page)).toHaveCount(8);

  expect(errors, "ページの誤り").toEqual([]);
});
