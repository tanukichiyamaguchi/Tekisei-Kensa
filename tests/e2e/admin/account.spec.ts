// M7-misc-34 アカウント画面（役割 admin）、M7-misc-35 アカウント画面（責任者。リンクの作り直しと管理者一覧）、M7-misc-36 お名前とメール
// アドレスの変更（2 件に分ける）、M7-misc-37 パスワードの変更（11-8 §5.3。§2.9・§2.13、K-30・K-39 Q-21。08 §3.4.3 の E-17 のアカウントの
// 分と、E-18 のパスワードの設定を改めたもの）。幅・axe・焦点の枠は M7-misc-40、招待のリンクからの登録は M7-misc-39。ID なしで、応答だけが
// 届かなかったときの作り直しとメールアドレスの変更と、「ログアウト」の失敗（アカウント画面と利用停止の表示。§2.9.9・§2.7.2。3 件）。
// 部品の動きの細かい分け方（重ねて送らない・失敗ごとの文と欄など）は単体テスト（M7-misc-10・17）が見て、ここでは、実際の画面で、押した・
// 外した・移った結果と、焦点・選択・クリップボード・保存された値を見る。
// 時間に頼らない: 応答の前と後を分けるときは要求を止めて（holdPath）放し、消える通知とボタンの「コピーしました」は、出すとすぐに見る（出ている
// 間に押す「ログアウト」の失敗の通知は、ブラウザの時計を止めて、消えないようにする）。時間を測るのは、メールアドレスを変えたあとの 1.5 秒だけ。ほかに
// 実際の時計を見るのは、Firebase のログインの失効が秒の単位なので、ログインした秒が過ぎるのを待つ所（M7-misc-37）だけ。
// どのテストも、組織はテストごとに作り（共有の組織を書き換えない）、終わりに、開いたページで捕まらなかった例外（watchPageErrors）が無いことも
// 確かめる
import type { Locator, Page, Request, Response, Route } from "@playwright/test";

import {
  accountPage,
  alertToast,
  answerLink,
  E2E_ADMIN_PASSWORD,
  expect,
  expectInviteAlert,
  expectNear,
  grantClipboard,
  holdPath,
  INVITE_LINK_PATTERN,
  isAuthApi,
  linkPath,
  loginForm,
  loginViaUi,
  newPasswordForm,
  newPasswordPath,
  nextFrames,
  openAccountPage,
  overlaps,
  passwordResetCode,
  passwordResetLink,
  pathOf,
  pauseClock,
  pressAgainWhileBusy,
  readClipboard,
  rectOf,
  resetDialog,
  resultRows,
  routeOnce,
  sampleSignup,
  setAdminSuspendedForE2e,
  sidebar,
  statusToast,
  submitLogin,
  submitNewPassword,
  submitReset,
  submitSignup,
  test,
  watchPageErrors,
  watchRequests,
} from "../support/admin-ui";
import { centerOf } from "../support/presses";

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

/** お名前とメールアドレスの更新（§3.8）・リンクの作り直し（§3.9）・管理者追加の登録（§3.11）の API のパス */
const ME_PATH = "/api/v1/admin/me";
const ROTATE_PATH = "/api/v1/admin/organization/invite-token";
const ACCEPT_INVITE_PATH = "/auth/invite";
/** ログアウトの API のパス（04 §6.2）と、通信の失敗の文（T-33） */
const SESSION_PATH = "/auth/session";
const NETWORK_ERROR = "通信に失敗しました。ネットワーク接続を確認して再度お試しください";

const isApi =
  (method: string, path: string) =>
  (request: Request): boolean =>
    request.method() === method && pathOf(request) === path;
const isUpdateMe = isApi("PATCH", ME_PATH);
const isRotate = isApi("POST", ROTATE_PATH);
const isAcceptInvite = isApi("POST", ACCEPT_INVITE_PATH);

/**
 * お名前とメールアドレスの更新の要求を止める（holdPath）。返す関数は、要求を放し、応答が画面に届いて、画面の続きの処理が済む（描画の
 * フレームを 2 つ待つ）まで待つ
 */
async function holdUpdateMe(page: Page): Promise<() => Promise<Response>> {
  const release = await holdPath(page, (path) => path === ME_PATH);
  return async () => {
    const answered = page.waitForResponse((r) => isUpdateMe(r.request()), { timeout: 15_000 });
    await release();
    const response = await answered;
    await response.finished();
    await nextFrames(page);
    return response;
  };
}

/**
 * 今の秒が過ぎるのを待つ（結合テストの支援と同じ名前・同じ理由）。Firebase がログインを切るのは秒の単位で、パスワードを変えた秒より前の
 * 秒のログインだけが切れる。速く進むと、ログインと変更が同じ秒になり、切れずに残る
 */
async function waitForNextSecond(): Promise<void> {
  const second = Math.floor(Date.now() / 1_000);
  await expect.poll(() => Math.floor(Date.now() / 1_000), "次の秒").toBeGreaterThan(second);
}

test("M7-misc-34 アカウント画面（役割 admin）: 見出しと説明、回答リンクのカード 3 枚の文言・チップ・リンク（管理者を追加するリンクも見える）。「リンクを作り直す」と管理者一覧が無い（応答にも、責任者のメールアドレスと ID が入らない）。3 枚とも、コピーするとそのカードのリンクがクリップボードに入り、通知と、そのカードだけのボタンの「コピーしました」（地 #15805E）が出て、ボタンは元の文字に戻る。クリップボードに書けないときは、欄に焦点を移して全体を選ぶ", async ({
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

  // 責任者の権限だけのもの（§2.9.4・§2.9.5）は無い。画面に出さないだけでなく、サーバの応答（HTML に入る画面のデータ）にも、管理者一覧の
  // 責任者のメールアドレスと ID が入らない
  await expect(account.rotate).toHaveCount(0);
  await expect(account.confirm.root).toHaveCount(0);
  await expect(account.adminTable).toHaveCount(0);
  const html = await (await page.request.get("/admin/account")).text();
  expect(html).toContain(adminOrg.adminEmail);
  expect(html).not.toContain(adminOrg.ownerEmail);
  expect(html).not.toContain(adminOrg.ownerUid);

  // コピー（§2.9.3）。地の色は、マウスを外してから見る（3 枚目は、マウスを載せている間だけ、警告の色のボタンのマウスのときの地のまま。
  // 参照元の CSS のとおり）
  for (const key of CARD_KEYS) {
    const { copy } = account[key];
    await copy.click();
    await expect(copy, key).toHaveText("コピーしました");
    if (key === "applicant") {
      // ほかの 2 枚のボタンは変わらない（1.8 秒で元に戻るので、待たずに、その時の 3 枚を読む）
      expect(await account.cards.locator(".acc-btn").allTextContents()).toEqual([
        "コピーしました",
        LINK_CARDS.executive.copy,
        LINK_CARDS.adminInvite.copy,
      ]);
    }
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

test("M7-misc-35 アカウント画面（責任者）: 管理者一覧に全員のお名前・メールアドレス・役割（責任者・管理者）・状態（有効・停止中）・登録日。「リンクを作り直す」の確認は、「キャンセル」と Esc では何も変えずに閉じ（焦点は「リンクを作り直す」へ戻る）、作り直しに失敗すると開いたまま。応答を待つ間は、2 つのボタンも Esc も効かず、1 回だけ送る。「作り直す」で欄もコピーするのも新しいリンクになって通知が出る（別の画面から「戻る」でも、読み込み直しても新しいリンク）。古いリンクでの登録は招待のリンクの通知で断り、新しいリンクでは登録して管理画面へ入れる", async ({
  page,
  context,
  browser,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const rotations = watchRequests(page, isRotate);
  await grantClipboard(context);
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
  // 作り直しを頼まない。1 回目だけ、マウスで押してもボタンに焦点を移さないブラウザ（Safari）に見立てて、焦点を移さない click() で開く
  await expect(account.adminInvite.field).toHaveValue(oldLink);
  const openConfirm = async (press = () => account.rotate.click()) => {
    await press();
    await expect(account.confirm.root).toBeVisible();
    await expect(account.confirm.cancel).toBeFocused();
  };
  const expectClosedUnchanged = async (how: string) => {
    await expect(account.confirm.root, how).toBeHidden();
    await expect(account.rotate, how).toBeFocused();
    await expect(account.adminInvite.field, how).toHaveValue(oldLink);
    expect(rotations.length, how).toBe(0);
  };
  await openConfirm(() => account.rotate.evaluate((el: HTMLButtonElement) => el.click()));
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
  await routeOnce(page, ROTATE_PATH, (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({
        error: { code: "INTERNAL_ERROR", message: "サーバでエラーが発生しました", details: {} },
      }),
    }),
  );
  await openConfirm();
  await account.confirm.ok.click();
  await expect(alertToast(page)).toHaveText("サーバでエラーが発生しました");
  await expect(account.confirm.root).toBeVisible();
  await expect(account.adminInvite.field).toHaveValue(oldLink);

  // もう一度「作り直す」。応答を待つ間は、2 つのボタンを押せず（重ねて送らない）、Esc でも閉じない（Chrome は、間に操作の無い 2 回目の
  // Esc では、止めても閉じることがあるので、2 回押す）
  const releaseRotate = await holdPath(page, (path) => path === ROTATE_PATH);
  const releaseReread = await holdPath(page, (path) => path === "/admin/account");
  await account.confirm.ok.click();
  for (const button of [account.confirm.cancel, account.confirm.ok]) {
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await button.click({ force: true });
  }
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await nextFrames(page);
  await expect(account.confirm.root).toBeVisible();
  await releaseRotate();

  // 成功: 閉じて通知を出し、焦点は「リンクを作り直す」へ戻る。欄は、画面の読み直しを待たずに新しいリンクになり、コピーするのも新しいリンク
  await expect(statusToast(page)).toHaveText("管理者を追加するリンクを作り直しました");
  await expect(account.confirm.root).toBeHidden();
  await expect(account.rotate).toBeFocused();
  await expect(account.adminInvite.field).not.toHaveValue(oldLink);
  await expect(account.adminInvite.field).toHaveValue(INVITE_LINK_PATTERN);
  const newLink = await account.adminInvite.field.inputValue();
  await account.adminInvite.copy.click();
  await expect(statusToast(page)).toHaveText(`${LINK_CARDS.adminInvite.title}をコピーしました`);
  expect(await readClipboard(page)).toBe(newLink);
  await releaseReread();
  expect(rotations.length).toBe(2);

  // 別の画面へ移って「戻る」（前の描画が使い回される）でも、新しいリンク
  await sidebar(page).getByRole("link", { name: "回答一覧", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "回答一覧" })).toBeVisible();
  await page.goBack();
  await expect(account.adminInvite.field).toHaveValue(newLink);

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
  await expectInviteAlert(visitor, "古いリンクからの登録");
  await visitor.goto(linkPath(newLink));
  await submitSignup(visitor, invited);
  await visitor.waitForURL((url) => url.pathname === "/admin");
  await expect(resultRows(visitor)).toHaveCount(8);
  await visitor.context().close();

  expect([...errors, ...visitorErrors], "ページの誤り").toEqual([]);
});

test("M7-misc-36 お名前: 欄からフォーカスを外すと、前後の空白を除いて保存し、「保存しました」の通知が出て、画面を読み直す（管理者一覧の自分の行と、ほかの責任者が作り直していたリンクが新しくなり、打ちかけの新しいメールアドレスは残る）。Enter でも保存し、応答を待つ間に続けて打った文字は残る。空では保存せず、エラーの通知と誤りの色。書き換えてすぐ別の画面へ移っても保存され、「戻る」で戻ると、応答が戻る前に届いても、戻ったあとに届いても、新しいお名前が出る（戻ってすぐ打った文字は消えない）。読み込み直しても新しいお名前。送るのは、変えるたびに 1 回だけ", async ({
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

  // フォーカスを外す（§2.9.6）。欄は保存した値（前後の空白を除いたもの）になり、画面を読み直して一覧の行も変わる。読み直しでは、開いたあとに
  // ほかの責任者が作り直したリンク（画面を通さずに API で作り直す）も新しくなり、打ちかけの新しいメールアドレスは消えない
  const rotated = await page.request.post(ROTATE_PATH);
  expect(rotated.status()).toBe(200);
  const { adminInvite } = (await rotated.json()) as { readonly adminInvite: string };
  await account.newEmail.fill("e2e-typing@example.com");
  await account.name.fill("\u3000テストテスト 改名 ");
  await page.keyboard.press("Tab");
  await expect(statusToast(page)).toHaveText("保存しました");
  await expect(account.name).toHaveValue("テストテスト 改名");
  await expect(listed).toHaveText("テストテスト 改名");
  await expect(account.adminInvite.field).toHaveValue(adminInvite);
  await expect(account.newEmail).toHaveValue("e2e-typing@example.com");

  // Enter（焦点は欄のまま）。応答を待つ間に続けて打った文字は、保存した値で消えない
  const release = await holdUpdateMe(page);
  await account.name.fill("テストテスト 再改名");
  await page.keyboard.press("Enter");
  await page.keyboard.type("さん");
  expect((await release()).status()).toBe(200);
  await expect(listed).toHaveText("テストテスト 再改名");
  await expect(account.name).toHaveValue("テストテスト 再改名さん");
  await expect(account.name).toBeFocused();
  // 続きも Enter で保存する。そのあとでフォーカスを外しても、もう一度は送らない（送った数は最後に見る）
  await page.keyboard.press("Enter");
  await expect(listed).toHaveText("テストテスト 再改名さん");
  await page.keyboard.press("Tab");

  // 空: 送らずに、エラーの通知と下線の誤りの色。書き換えると誤りでなくなる
  await account.name.fill("");
  await page.keyboard.press("Tab");
  await expect(alertToast(page)).toHaveText("お名前を入力してください");
  await expect(account.name).toHaveAttribute("aria-invalid", "true");
  await expect(account.name).toHaveCSS("border-bottom-color", INVALID_LINE);
  await account.name.fill("テストテスト");
  await expect(account.name).not.toHaveAttribute("aria-invalid");

  /** 書き換えてすぐ、サイドメニューで回答一覧へ移る（フォーカスが外れて送る）。応答は、返す関数を呼ぶまで届かない */
  const renameAndLeave = async (name: string) => {
    const releaseAfterLeaving = await holdUpdateMe(page);
    await account.name.fill(name);
    await sidebar(page).getByRole("link", { name: "回答一覧", exact: true }).click();
    await expect.poll(() => updates.at(-1)?.postDataJSON(), "移るときに送る").toEqual({ name });
    await page.waitForURL((url) => url.pathname === "/admin");
    await expect(page.getByRole("heading", { level: 1, name: "回答一覧" })).toBeVisible();
    return releaseAfterLeaving;
  };
  /** 「戻る」でアカウント画面に戻る（前の描画が使い回され、保存の前のお名前で出ることがある） */
  const goBackToAccount = async () => {
    await page.goBack();
    await page.waitForURL((url) => url.pathname === "/admin/account");
    await expect(account.name).toBeVisible();
  };

  // 応答が、戻る前に届く
  let answer = await renameAndLeave("テストテスト 移動");
  expect((await answer()).status()).toBe(200);
  await goBackToAccount();
  await expect(account.name).toHaveValue("テストテスト 移動");
  await expect(listed).toHaveText("テストテスト 移動");
  // 応答が、戻ったあとに届く
  answer = await renameAndLeave("テストテスト 先に戻る");
  await goBackToAccount();
  await expect(account.name).toHaveValue("テストテスト 移動");
  expect((await answer()).status()).toBe(200);
  await expect(account.name).toHaveValue("テストテスト 先に戻る");
  await expect(listed).toHaveText("テストテスト 先に戻る");
  // 戻ってすぐ打つと、そのあとの読み直しで一覧の行は変わっても、打った文字と焦点は残り、外すと保存する
  answer = await renameAndLeave("テストテスト 打つ前");
  await goBackToAccount();
  await account.name.fill("テストテスト 打ちかけ");
  expect((await answer()).status()).toBe(200);
  await expect(listed).toHaveText("テストテスト 打つ前");
  await expect(account.name).toHaveValue("テストテスト 打ちかけ");
  await expect(account.name).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(listed).toHaveText("テストテスト 打ちかけ");
  await openAccountPage(page);
  await expect(account.name).toHaveValue("テストテスト 打ちかけ");

  expect(
    updates.map((request) => (request.postDataJSON() as { readonly name: string }).name),
  ).toEqual([
    "テストテスト 改名",
    "テストテスト 再改名",
    "テストテスト 再改名さん",
    "テストテスト 移動",
    "テストテスト 先に戻る",
    "テストテスト 打つ前",
    "テストテスト 打ちかけ",
  ]);
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-misc-36 メールアドレス: 誤ったパスワードでは、変えずに T-38 の通知とパスワードの欄の誤りの色（書き換えると消える）。正しいパスワードで T-37 の通知が出て、1.5 秒後にログイン画面（クエリなし）へ移る。「戻る」でも前の画面は出ずにログイン画面で、新しいメールアドレスでログインできる", async ({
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

  // 正しいパスワード（書き換えると、誤りの色は消える）: 通知（T-37）を読めるように、1.5 秒たってからログイン画面へ移る。下限は、押してから
  // 移るまで（再認証と更新の時間が入るので、必ず 1.5 秒より長い）、上限は、通知が見えてから移るまでで見る
  await account.password.fill(E2E_ADMIN_PASSWORD);
  await expect(account.password).not.toHaveAttribute("aria-invalid");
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

  // 前のセッションは使えないので、ログイン画面のまま（Auth Emulator は、メールアドレスが変わるだけで前のログインを無効にする。サーバが行う
  // 失効と Cookie の削除は、結合テストの M7-misc-22 が見る）。「戻る」でも、前のアカウント画面は出ず、サーバがログイン画面へ移す
  await page.waitForLoadState();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("ログイン");
  await page.goBack();
  await expect(page).toHaveURL(
    (url) => url.pathname === "/admin/login" && url.searchParams.get("next") === "/admin/account",
  );
  await expect(heading).toHaveText("ログイン");
  // 新しいメールアドレスでログインでき、アカウント画面の欄にも出る
  await loginViaUi(page, newEmail);
  await openAccountPage(page);
  await expect(account.email).toHaveValue(newEmail);

  expect(errors, "ページの誤り").toEqual([]);
});

/** 次の 1 回だけ、path への要求をサーバへ届けて、応答は画面に渡さない（応答だけが届かない通信の失敗） */
async function loseNextResponse(page: Page, path: string): Promise<void> {
  await routeOnce(page, path, async (route) => {
    await route.fetch();
    await route.abort();
  });
}

test("ID なし サーバでは済んで、応答だけが届かなかったとき（11-8 §2.9.4・§2.9.7）: リンクの作り直しでは、失敗の通知を出して開いたまま、欄を今の（新しい）リンクにするので、使えなくなった前のリンクをコピーしない。メールアドレスの変更では、変わったことを確かめて T-37 の通知を出し、ログイン画面へ移る", async ({
  page,
  context,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  await grantClipboard(context);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openAccountPage(page);
  const account = accountPage(page);

  const oldLink = await account.adminInvite.field.inputValue();
  await account.rotate.click();
  await loseNextResponse(page, ROTATE_PATH);
  await account.confirm.ok.click();
  await expect(alertToast(page)).toHaveText(NETWORK_ERROR);
  await expect(account.adminInvite.field).not.toHaveValue(oldLink);
  await expect(account.confirm.root).toBeVisible();
  await account.confirm.cancel.click();
  await account.adminInvite.copy.click();
  await expect(statusToast(page)).toHaveText(`${LINK_CARDS.adminInvite.title}をコピーしました`);
  const me = (await (await page.request.get(ME_PATH)).json()) as {
    readonly links: { readonly adminInvite: string };
  };
  expect(me.links.adminInvite).not.toBe(oldLink);
  expect(await readClipboard(page)).toBe(me.links.adminInvite);

  const newEmail = `e2e-lost-${Date.now()}@example.com`;
  await account.newEmail.fill(newEmail);
  await account.password.fill(E2E_ADMIN_PASSWORD);
  await loseNextResponse(page, ME_PATH);
  await account.changeEmail.click();
  await expect(statusToast(page)).toHaveText(
    "メールアドレスを変更しました。もう一度ログインしてください",
  );
  await page.waitForURL((url) => url.pathname === "/admin/login");
  await loginViaUi(page, newEmail);

  expect(errors, "ページの誤り").toEqual([]);
});

/** 「ログアウト」が済まない形と、通知の文 */
interface LogoutFailure {
  readonly how: string;
  readonly answer: (route: Route) => Promise<void>;
  readonly notice: string;
}
const CUT_OFF: LogoutFailure = {
  how: "通信の失敗",
  answer: (route) => route.abort(),
  notice: NETWORK_ERROR, // T-33
};
/** サーバの処理が動かなかったときの、アプリのものでない応答（要求はサーバに届けない。Cookie を消す見出しが無いので、Cookie が残る） */
const BAD_GATEWAY: LogoutFailure = {
  how: "ゲートウェイの 502",
  answer: (route) => route.fulfill({ status: 502, contentType: "text/html", body: "<html>" }),
  notice: "サーバ内部でエラーが発生しました",
};
const TOO_MANY_REQUESTS: LogoutFailure = {
  how: "Firewall の 429",
  answer: (route) =>
    route.fulfill({ status: 429, contentType: "text/plain", body: "Too Many Requests" }),
  notice: "アクセスが集中しています。しばらくしてから再度お試しください",
};

/** 「ログアウト」（button）と、失敗のあとも残っている画面（stay）、通知（notice） */
type LogoutScreen = Readonly<Record<"button" | "stay" | "notice", Locator>>;
const accountLogout = (page: Page): LogoutScreen => ({
  button: accountPage(page).logout,
  stay: page.getByRole("heading", { level: 1, name: "アカウント", exact: true }),
  notice: alertToast(page),
});

/**
 * ページを、下の端から up だけ上の所まで動かす（省くと下の端）。アカウント画面の下の端では、「ログアウト」が、画面の下の中央に出る通知と重なる
 * 所に来る
 */
const scrollNearEnd = (page: Page, up = 0): Promise<void> =>
  page.evaluate(
    (y) => window.scrollTo(0, document.documentElement.scrollHeight - window.innerHeight - y),
    up,
  );

/** 通知が「ログアウト」のすぐ上（12px 空ける）にある（1px に満たない分は、上へ丸める） */
async function expectNoticeAbove({ button, notice }: LogoutScreen, label: string): Promise<void> {
  const [target, toast] = [await rectOf(button), await rectOf(notice)];
  expect(overlaps(toast, target), `${label}: 通知が「ログアウト」に重なる`).toBe(false);
  expectNear(target.top - toast.bottom, 12, `${label}: 通知と「ログアウト」の間`);
}

/**
 * 「ログアウト」をマウスで押して、failures の順に失敗させ、そのたびに、画面が移らずに通知が出て、ログインしたままで、また押せることを確かめる。
 * 終わりにもう 1 回押すと（要求がサーバに届くと）、ログイン画面へ移る。2 回目からは、前の通知が出ている間に、ボタンの真ん中を押す（通知が
 * 重なっていれば、通知に当たって、要求が出ない）。通知が 6 秒で消えないように、ブラウザの時計を止めて行う（先に page.clock.install() を呼んで
 * おく）
 */
async function logoutAfterFailures(
  page: Page,
  label: string,
  { button, stay, notice }: LogoutScreen,
  failures: readonly LogoutFailure[],
  expectPlace: (label: string) => Promise<void>,
): Promise<void> {
  const logouts = watchRequests(page, isApi("DELETE", SESSION_PATH));
  const url = page.url();
  const press = async () => {
    const { x, y } = await centerOf(button);
    await page.mouse.click(x, y);
  };
  await pauseClock(page);
  for (const [index, failure] of failures.entries()) {
    const at = `${label}（${failure.how}）`;
    await routeOnce(page, SESSION_PATH, failure.answer);
    await press();
    await expect.poll(() => logouts.length, `${at}: 送った数`).toBe(index + 1);
    await expect(notice, at).toHaveText(failure.notice);
    await expect(notice, at).toBeVisible();
    await expectPlace(at);
    await expect(stay, at).toBeVisible();
    expect(page.url(), at).toBe(url);
    await expect(button, at).not.toHaveAttribute("aria-disabled");
    await expect(button, at).toBeFocused(); // キーボードでも、そのまま、もう一度押せる
    // ログインしたまま（利用停止の表示では、止まっている組織の管理者なので 403。ログインしていなければ 401）
    expect((await page.request.get(ME_PATH)).status(), at).not.toBe(401);
  }

  // もう一度押す。要求を止めて、送っている間は押せず、前の通知が無いことを見てから、サーバへ届ける
  const release = await holdPath(page, (path) => path === SESSION_PATH);
  await press();
  await expect(button, label).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator(".toast"), label).toHaveCount(0);
  await page.clock.resume();
  await release();
  await page.waitForURL((next) => next.pathname === "/admin/login" && next.search === "");
  await expect(loginForm(page).submit, label).toBeVisible();
  expect(logouts, label).toHaveLength(failures.length + 1);
  expect((await page.request.get(ME_PATH)).status(), label).toBe(401);
}

test("ID なし 「ログアウト」の要求が届かなかったとき（11-8 §2.9.9・§2.7.2）: アカウント画面（1440×900 と 390×844）でも、利用停止の表示でも、画面を移さずにエラーの通知（T-33）を出し、ログインしたまま。通知が出ている間に、マウスでもう一度押せて（ページの下の端の「ログアウト」に重ならず、すぐ上に出る）、要求が届くと、ログイン画面へ移ってフォームが出る。押したときに、前の通知は消える", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  await page.clock.install();
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    const label = `アカウント画面（${width}×${height}）`;
    await page.setViewportSize({ width, height });
    await loginViaUi(page, adminOrg.ownerEmail);
    await openAccountPage(page);
    await scrollNearEnd(page);
    const screen = accountLogout(page);
    await logoutAfterFailures(page, label, screen, [CUT_OFF], (at) =>
      expectNoticeAbove(screen, at),
    );
  }

  // 責任者を止めると、同じ組織の管理者は利用停止の表示になる（§2.7.1）。通知は、開いているポップアップの中に出る（外に出すと、暗幕の下になる）。
  // 「ログアウト」は画面の上のほうにあって重ならないので、通知はふだんの位置（画面の下端から 28px）
  setAdminSuspendedForE2e(adminOrg.ownerUid, true);
  await page.setViewportSize({ width: 390, height: 844 });
  await submitLogin(page, adminOrg.adminEmail);
  const suspended = page.getByRole("alertdialog", { name: "利用停止中" });
  await expect(suspended).toBeVisible();
  const notice = suspended.locator(".toast[role=alert]");
  await logoutAfterFailures(
    page,
    "利用停止の表示（390×844）",
    {
      button: suspended.getByRole("button", { name: "ログアウト", exact: true }),
      stay: suspended,
      notice,
    },
    [CUT_OFF],
    async (at) => expectNear((await rectOf(notice)).bottom, 844 - 28, `${at}: 通知の下の端`),
  );

  expect(errors, "ページの誤り").toEqual([]);
});

test("ID なし 「ログアウト」に失敗の応答が返ったとき（11-8 §2.9.9。サーバの処理が動かず、Cookie が残ったまま）: 画面を移さずに、応答に合う文の通知を出し、ログインしたまま。もう一度押して、要求が届くと、ログイン画面へ移る", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  await page.clock.install();
  await loginViaUi(page, adminOrg.ownerEmail);
  await openAccountPage(page);
  await scrollNearEnd(page);
  const screen = accountLogout(page);
  await logoutAfterFailures(
    page,
    "アカウント画面",
    screen,
    [BAD_GATEWAY, TOO_MANY_REQUESTS],
    (at) => expectNoticeAbove(screen, at),
  );
  expect(errors, "ページの誤り").toEqual([]);
});

test("ID なし 「ログアウト」の失敗の通知の位置（11-2 §2.20）: 出ている間に、画面の大きさが変わっても、ページを動かしても、「ログアウト」に重ならない。「ログアウト」が離れれば、ふだんの位置（画面の下端から 28px）に戻る", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  await page.clock.install();
  await loginViaUi(page, adminOrg.ownerEmail);
  await openAccountPage(page);
  await scrollNearEnd(page);
  const screen = accountLogout(page);
  await pauseClock(page); // 通知を消えないようにする
  await routeOnce(page, SESSION_PATH, CUT_OFF.answer);
  await screen.button.click();
  await expect(screen.notice).toHaveText(CUT_OFF.notice);
  await expectNoticeAbove(screen, "1440×900");

  // 動かしたあとの位置は、次の描画で決まるので、合うまで待つ
  const settlesAbove = (label: string) =>
    expect(() => expectNoticeAbove(screen, label)).toPass({ timeout: 5_000 });
  await page.setViewportSize({ width: 1440, height: 880 }); // 少し低くしただけでは、ページは動かない
  await settlesAbove("1440×880");
  for (const [width, height] of [
    [390, 844],
    [568, 320],
    [1440, 900],
  ] as const) {
    const at = `${width}×${height}`;
    await page.setViewportSize({ width, height });
    await scrollNearEnd(page);
    await settlesAbove(`${at}の下の端`);
    await scrollNearEnd(page, 20);
    await settlesAbove(`${at}の途中`);
    await scrollNearEnd(page, 200);
    await expect(async () =>
      expectNear((await rectOf(screen.notice)).bottom, height - 28, `${at}で離れたとき`),
    ).toPass({ timeout: 5_000 });
  }
  await page.clock.resume();
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-misc-37 パスワードの変更: アカウント画面の「変更する」で今のメールアドレスが入った再設定のポップアップが開き、「送信する」で送信のあとの形になる（閉じると焦点が「変更する」へ戻る）。メールのリンクで新しいパスワードを決めると（送信中は押せず、1 回だけ送る）、ログイン画面で「リセット完了」の通知が出て（URL に reset は残らず、「アカウント作成」から「戻る」でログイン画面に戻る）、新しいパスワードでログインできる。前からログインしていた別の端末は、使えなくなってログイン画面になる。今の本番のように、メールのリンクを Firebase の画面（ここでは Auth Emulator。決めると、すぐに戻り先へ移る）で開いて決めると、戻り先のログイン画面が開き（ログインは切れているので、回答一覧へは移らない）、「リセット完了」の通知は出ずに、新しいパスワードでログインできる", async ({
  page,
  browser,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  await loginViaUi(page, adminOrg.adminEmail);
  // 同じ管理者が、別の端末（別のブラウザのコンテキスト）でもログインしている
  const elsewhere = await (await browser.newContext()).newPage();
  await loginViaUi(elsewhere, adminOrg.adminEmail);
  expect((await elsewhere.request.get(ME_PATH)).status()).toBe(200);
  await openAccountPage(page);
  const account = accountPage(page);
  const dialog = resetDialog(page);

  // 再設定のポップアップ（§2.9.8・§2.13.1）。欄は今のメールアドレスで、焦点が来る。閉じたあとの焦点の戻り先も見るので、マウスで押しても
  // ボタンに焦点を移さないブラウザ（Safari）に見立てて、焦点を移さない click() で開く
  await account.changePassword.evaluate((el: HTMLButtonElement) => el.click());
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

  // 届いたリンクのコードで、アプリの新しいパスワードの画面（§2.13.3。アクション URL をこの画面にすると、リンクが開く）を、ログインしたままの
  // ブラウザで開いて決める。送信中は「変更する」を押せず、二重に送らない（2 回目は使い終わったコードになり、変えられたのに T-23 が出るため）。
  // 要求を止めるのは、カードが出てから（コードの確かめも同じ API）
  const newPassword = "e2e-renewed-pass-2468";
  await page.goto(newPasswordPath(await passwordResetCode(adminOrg.adminEmail)));
  const form = newPasswordForm(page);
  await expect(form.card).toBeVisible();
  const isChange = (path: string) => isAuthApi(path, "resetPassword");
  const changes = watchRequests(page, (r) => r.method() === "POST" && isChange(pathOf(r)));
  const release = await holdPath(page, isChange);
  await waitForNextSecond();
  await submitNewPassword(page, newPassword);
  await pressAgainWhileBusy(form.submit, form.confirm);
  // ログアウトしてログイン画面へ移り、そこで通知が出る（§2.11.3）。通知は 2.2 秒で消えるので、要求を放す前から待つ
  await Promise.all([
    expect(statusToast(page)).toHaveText("リセット完了パスワードのリセットが完了しました。", {
      timeout: 15_000,
    }),
    release(),
  ]);
  expect(changes).toHaveLength(1);
  await expect(page).toHaveURL((url) => url.pathname === "/admin/login" && url.search === "");
  // reset を外した URL の画面にも「戻る」で戻れる（外すときに、今の履歴の状態を残している）。通知は出直さない
  await loginForm(page).toSignup.click();
  await page.waitForURL((url) => url.pathname === "/admin/signup");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ログイン");
  await expect(statusToast(page)).toHaveCount(0);

  // 別の端末のセッションは使えなくなる（パスワードの再設定では、サーバでなく Firebase が失効させる）: API は 401 で、画面を開くと
  // ログイン画面になる
  expect((await elsewhere.request.get(ME_PATH)).status()).toBe(401);
  await elsewhere.goto("/admin");
  await expect(loginForm(elsewhere).submit).toBeVisible();
  await elsewhere.context().close();

  // 新しいパスワードでログインできる
  await loginViaUi(page, adminOrg.adminEmail, newPassword);
  await expect(resultRows(page)).toHaveCount(8);

  // 今の本番の形（§2.13.2）: アカウント画面からもう一度送り、リンクを、ログインしたままのブラウザで開く。開くのは Firebase の画面（ここでは
  // Auth Emulator）で、アプリの新しいパスワードの画面は通らない。Emulator は、newPassword を付けて開くと、すぐに変えて、戻り先へ移る（本番では、
  // 画面のボタンで戻る見込み。§2.13.2）
  await openAccountPage(page);
  await account.changePassword.click();
  await expect(dialog.email).toHaveValue(adminOrg.adminEmail);
  await submitReset(page);
  await expect(dialog.sent).toBeVisible();
  const lastPassword = "e2e-renewed-pass-3579";
  const link = new URL(await passwordResetLink(adminOrg.adminEmail));
  link.searchParams.set("newPassword", lastPassword);
  const loginUrl = new URL("/admin/login", page.url()).href;
  await waitForNextSecond();
  const opened = await page.goto(link.href);
  // 戻り先のログイン画面が開く（クエリなし）。ログインは切れているので、回答一覧へは移らない。変え終わったことは Firebase の画面が知らせるので、
  // 「リセット完了」の通知は出ない（通知は画面の JS が動き出したときに出るので、ボタンが効くのを見てから数える）
  expect(opened?.url()).toBe(loginUrl);
  expect((await page.request.get(ME_PATH)).status()).toBe(401);
  await loginForm(page).reveal.click();
  await expect(loginForm(page).reveal).toHaveAttribute("aria-pressed", "true");
  await nextFrames(page);
  expect(await page.locator(".toast").count(), "ログイン画面の通知").toBe(0);
  await submitLogin(page, adminOrg.adminEmail, lastPassword);
  await page.waitForURL((url) => url.pathname === "/admin");
  await expect(resultRows(page)).toHaveCount(8);

  expect(errors, "ページの誤り").toEqual([]);
});
