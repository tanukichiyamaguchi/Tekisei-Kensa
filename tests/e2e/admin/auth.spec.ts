// 認証の画面（11-8 §5.3。§2.11〜§2.13）: M7-misc-38 ログイン画面と、そこから開くパスワード再設定のポップアップ、M7-misc-39 管理者追加の登録
// （K-39 Q-22。08 §3.4.3 の E-18 を改めたもの）と招待のリンクが使えないときの通知、ID なしの確かめ 3 つ（画面のキーボードを出したままの
// ログインの失敗、JS が動き出す前の操作、使えない再設定のリンクの T-23）。
// 招待のリンクは、seed の組織の招待トークンのもの（アカウント画面の「管理者を追加するリンク」と同じ）。
// 部品の HTML と動きの関数は単体テストが見るので、ここでは、実際のブラウザの動き（並び・焦点・開閉・通知・画面の移動・送った要求の数）と、
// Auth Emulator とのやり取りを確かめる。どのテストでも、ページで捕まらなかった例外（watchPageErrors）が無いことも見る。新しいパスワードを
// 決めてログインし直すまでは M7-misc-37（account.spec.ts）、狭い幅・axe・焦点の枠は M7-misc-40（account-auth-layout-a11y.spec.ts）、登録した
// ばかりの管理者に出る新機能のお知らせ（M7-misc-39 では閉じるだけ）の中身は M7-misc-33（announcements.spec.ts）。
// 送信中の形は、要求を止めて（holdPath）確かめてから放す。招待のリンクの通知の時間は、実際の時計で測る。Esc と背景のクリックは、時間で
// 閉じたのと見分けるため、ページを読み込んだあとに Date の時刻だけを止めて（page.clock.setFixedTime。通知は閉じる時刻が来ず、出たままに
// なる）確かめ、止めたあとはページを読み込まない
import type { Locator, Page } from "@playwright/test";

import { emulatorTask } from "../support/admin";
import {
  alertToast,
  ANNOUNCEMENT_ORDER,
  closeAnnouncement,
  closeResetSent,
  E2E_ADMIN_PASSWORD,
  expect,
  expectInviteAlert,
  expectNear,
  expectNoAnnouncement,
  holdPath,
  inviteAlert,
  isAuthApi,
  linkPath,
  loginForm,
  loginViaUi,
  logoutViaAccount,
  newPasswordForm,
  newPasswordPath,
  nextFrames,
  passwordResetCode,
  passwordResetLink,
  pathOf,
  pressAgainWhileBusy,
  rectOf,
  requestResetFromLogin,
  resetDialog,
  resultRows,
  sampleSignup,
  signupForm,
  submitLogin,
  submitNewPassword,
  submitReset,
  submitSignup,
  test,
  watchPageErrors,
  watchRequests,
} from "../support/admin-ui";
import { centerOf, pressAt } from "../support/presses";

/** ログインの失敗（T-24）、再設定のリンクの無効・期限切れ（T-23）、通信の失敗（T-33）の文（06 §10.5） */
const LOGIN_FAILED = "メールアドレスまたはパスワードが正しくありません";
const RESET_LINK_INVALID = "認証リンクが無効か期限切れです。もう一度お試しください";
const NETWORK_FAILED = "通信に失敗しました。ネットワーク接続を確認して再度お試しください";

/** seed の管理者のパスワードでない値 */
const WRONG_PASSWORD = "wrong-password-9";

/** 登録の無いメールアドレス */
const unknownEmail = (): string => `e2e-unknown-${Date.now()}@example.com`;

/** ブラウザが送った POST のパスを、送った順に集める（アプリの API と、Firebase Auth の両方） */
function recordPosts(page: Page): string[] {
  const posts: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") posts.push(new URL(req.url()).pathname);
  });
  return posts;
}

/** 新しく出たエラーの通知の文と、画面の中に全部見えることを確かめ、印を付ける（同じ文の通知が続けて出たときに、前の通知と見分ける） */
async function expectNewAlertToast(page: Page, text: string, label: string): Promise<void> {
  const toast = alertToast(page).and(page.locator(":not([data-seen])"));
  await expect(toast, label).toHaveText(text);
  await expect(toast, label).toBeInViewport({ ratio: 1 });
  await toast.evaluate((el) => el.setAttribute("data-seen", ""));
}

/** first の下に、rest の部品が上からの順に、前の部品の下端から gap（px）ずつあけて並ぶ（書体が届いて行の高さが決まってから測る） */
async function expectStacked(
  page: Page,
  first: readonly [name: string, part: Locator],
  rest: ReadonlyArray<readonly [gap: number, name: string, part: Locator]>,
): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  let above = { name: first[0], bottom: (await rectOf(first[1])).bottom };
  for (const [gap, name, part] of rest) {
    const { top, bottom } = await rectOf(part);
    expectNear(top - above.bottom, gap, `${above.name}の下端から${name}の上端`);
    above = { name, bottom };
  }
}

test("M7-misc-38 ログイン画面（1440×900）: 見出し・メールアドレス・パスワード・「パスワードを忘れた方はこちら」・「ログイン」・下の行の文言と、上からの並びと間。パスワードの表示の切り替え。「アカウント作成」で /admin/signup へ移り（クエリを引き継がない）、ブラウザの「戻る」で戻る。登録の無いメールアドレスと誤ったパスワードは同じ T-24 のエラーの通知で、続けてパスワードを直すと、next の画面へ入る（送信中は押せず、1 回だけ送る）", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  await page.goto("/admin/login?next=%2Fadmin%2Faccount");
  const form = loginForm(page);
  const heading = page.getByRole("heading", { level: 1 });

  // 文言（§2.10・§2.11.2。欄の見えるラベルは無く、プレースホルダーだけ）
  const logo = page.locator(".auth-layout__logo");
  await expect(logo).toHaveText("適性検査");
  await expect(heading).toHaveText("ログイン");
  await expect(form.email).toHaveAttribute("placeholder", "メールアドレス");
  await expect(form.password).toHaveAttribute("placeholder", "パスワード");
  const row = form.root.locator(".auth-switch");
  const noAccount = row.getByText("アカウントをお持ちでない方はこちら", { exact: true });
  // 上からの並び: まとまりの間 30px（「ログイン」は外側の余白の 8px が足される）、入力のまとまりの中の間 20px、ロゴの行との間 32px（§2.10）
  await expectStacked(
    page,
    ["ロゴの行", logo],
    [
      [32, "見出し", heading],
      [30, "メールアドレスの欄", form.email],
      [20, "パスワードの欄", form.password],
      [20, "「パスワードを忘れた方はこちら」", form.forgot],
      [38, "「ログイン」", form.submit],
      [38, "下の行", row],
    ],
  );
  // 「パスワードを忘れた方はこちら」は右寄せ。下の行は、文とリンクを 1 行に間 20px で並べ、左右の中央
  const field = await rectOf(form.password);
  expectNear(
    (await rectOf(form.forgot)).right,
    field.right,
    "「パスワードを忘れた方はこちら」の右端",
  );
  const text = await rectOf(noAccount);
  const link = await rectOf(form.toSignup);
  expectNear(
    (link.top + link.bottom) / 2,
    (text.top + text.bottom) / 2,
    "下の行のリンクの上下の中央",
  );
  expectNear(link.left - text.right, 20, "下の行の文とリンクの間");
  expectNear((text.left + link.right) / 2, (field.left + field.right) / 2, "下の行の左右の中央");

  // パスワードの表示の切り替え（§2.11.4）。入れた値は変わらない
  await form.password.fill(WRONG_PASSWORD);
  const expectRevealed = async (revealed: boolean) => {
    await expect(form.reveal).toHaveAccessibleName(
      revealed ? "パスワードを隠す" : "パスワードを表示",
    );
    await expect(form.reveal).toHaveAttribute("aria-pressed", String(revealed));
    await expect(form.password).toHaveAttribute("type", revealed ? "text" : "password");
    await expect(form.password).toHaveValue(WRONG_PASSWORD);
  };
  await expectRevealed(false);
  await form.reveal.click();
  await expectRevealed(true);
  await form.reveal.click();
  await expectRevealed(false);

  // 「アカウント作成」（§2.11.2）。URL のクエリ（ここではログインのあとの行き先 next）は引き継がない（§2.12.2）
  await form.toSignup.click();
  await page.waitForURL((url) => url.pathname === "/admin/signup");
  await expect(heading).toHaveText("アカウント登録");
  expect(new URL(page.url()).search).toBe("");
  await page.goBack();
  await expect(heading).toHaveText("ログイン");

  // 失敗の通知（§2.11.3 の 3）: 登録の無いメールアドレスと、登録のあるメールアドレスの誤ったパスワードを区別しない（通知の文も、欄に
  // 誤りの印が付かないことも同じ）。画面は移らず、「ログイン」はまた押せる
  const expectLoginFailed = async (label: string) => {
    await expectNewAlertToast(page, LOGIN_FAILED, label);
    await expect(form.email, label).not.toHaveAttribute("aria-invalid");
    await expect(form.password, label).not.toHaveAttribute("aria-invalid");
    await expect(form.submit, label).not.toHaveAttribute("aria-disabled");
    expect(new URL(page.url()).pathname, label).toBe("/admin/login");
  };
  await submitLogin(page, unknownEmail(), WRONG_PASSWORD);
  await expectLoginFailed("登録の無いメールアドレス");
  await form.email.fill(adminOrg.adminEmail);
  await form.password.press("Enter");
  await expectLoginFailed("誤ったパスワード");

  // 続けてパスワードを直すとログインでき、next の画面へ移る（§2.11.3 の 2）。送信中は「ログイン」を押せず、二重に送らない
  const posts = recordPosts(page);
  const release = await holdPath(page, (path) => path === "/auth/session");
  await form.password.fill(E2E_ADMIN_PASSWORD);
  await form.submit.click();
  await pressAgainWhileBusy(form.submit, form.password);
  await release();
  await page.waitForURL((url) => url.pathname === "/admin/account");
  await expect(heading).toHaveText("アカウント");
  expect(posts.filter((path) => isAuthApi(path, "signInWithPassword"))).toHaveLength(1);
  expect(posts.filter((path) => path === "/auth/session")).toHaveLength(1);

  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("ID なし 画面のキーボードを出したままログインに失敗したとき（11-2 §2.20。390×844 の下の 336px が隠れた形）: エラーの通知が、見えている範囲の下端の 28px 上に出る。キーボードを閉じると、画面の下端の 28px 上に戻る", async ({
  page,
}) => {
  const pageErrors = watchPageErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  // 画面のキーボードは E2E では出せないので、ブラウザが見えている範囲を知らせる visualViewport を差し替える
  await page.addInitScript(() => {
    const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 844 });
    Object.defineProperty(window, "visualViewport", { value: viewport });
  });
  const seeHeight = (visible: number) =>
    page.evaluate((height) => {
      const viewport = Object.assign(window.visualViewport!, { height });
      viewport.dispatchEvent(new Event("resize"));
    }, visible);
  await page.goto("/admin/login");
  const form = loginForm(page);
  await form.email.fill(unknownEmail());
  await form.password.fill(WRONG_PASSWORD);
  await seeHeight(508);
  await form.password.press("Enter");
  const toast = alertToast(page);
  await expect(toast).toHaveText(LOGIN_FAILED);
  expectNear((await rectOf(toast)).bottom, 508 - 28, "キーボードが出ているとき");
  await seeHeight(844);
  expectNear((await rectOf(toast)).bottom, 844 - 28, "キーボードを閉じたとき");
  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("M7-misc-38 ログイン画面のパスワード再設定のポップアップ: 「パスワードを忘れた方はこちら」で入力中のメールアドレスを入れて開き、焦点は欄（空なら「送信する」は押せない）。形の違うメールアドレスは送らずに、欄を誤りの色にしてエラーの通知。暗幕のクリックでは閉じず、Esc と「閉じる」で閉じて焦点が戻る（ログインの欄に入れた値は残る）。「送信する」は 1 回だけ送り（送信中は押せない）、登録の無いメールアドレスでも、登録のあるメールアドレスと同じ、迷惑メールのフォルダの案内のある送信のあとの形になる（再設定のリンクは登録のあるほうだけにでき、戻り先は、クエリの無いログイン画面）。「送信する」を続けて押した 2 回目が、送信のあとの形の「閉じる」のある所に当たっても、閉じない", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  const posts = recordPosts(page);
  const sends = () => posts.filter((path) => isAuthApi(path, "sendOobCode")).length;
  await page.goto("/admin/login");
  const form = loginForm(page);
  const dialog = resetDialog(page);
  const expectOpen = async (name: string, label: string) =>
    expect(page.getByRole("dialog", { name, exact: true }), label).toBeVisible();

  // ログインの欄が空なら、ポップアップの欄も空で、「送信する」は押せない（Enter でも何も起きない）。焦点は欄。ここだけ、マウスで押しても
  // ボタンに焦点を移さないブラウザ（Safari）に見立てて、焦点を移さない click() で押す（閉じたときの焦点の戻り先は、下で見る）
  await form.forgot.evaluate((el: HTMLButtonElement) => el.click());
  await expectOpen("パスワード再設定", "空のまま開いた形");
  await expect(dialog.title).toHaveText("パスワード再設定");
  await expect(
    dialog.root.getByText(
      "ご登録したメールアドレスを入力してください。パスワード再設定用のリンクをお送りします。",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(dialog.email).toHaveAttribute("placeholder", "メールアドレスを入力");
  await expect(dialog.email).toHaveValue("");
  await expect(dialog.email).toBeFocused();
  await expect(dialog.send).toHaveAttribute("aria-disabled", "true");
  await dialog.email.press("Enter");
  await nextFrames(page);
  await expect(dialog.root.getByRole("alert")).toHaveCount(0);

  // 形の違うメールアドレスは送らず、欄を誤りの色にして、ポップアップの中にエラーの通知を出す。書き換えると色が消える
  await submitReset(page, "e2e-admin");
  await expect(dialog.root.getByRole("alert")).toHaveText("メールアドレスの形式が正しくありません");
  await expect(dialog.email).toHaveAttribute("aria-invalid", "true");
  await expect(dialog.email).toHaveCSS("border-top-color", "rgb(255, 0, 0)");
  await dialog.email.fill("e2e-discarded@example.com");
  await expect(dialog.email).not.toHaveAttribute("aria-invalid");
  expect(sends()).toBe(0);

  // 暗幕のクリックでは閉じない。Esc で閉じ、焦点が「パスワードを忘れた方はこちら」へ戻る
  await page.mouse.click(5, 5);
  await nextFrames(page);
  await expectOpen("パスワード再設定", "暗幕のクリックのあと");
  await page.keyboard.press("Escape");
  await expect(dialog.root).toBeHidden();
  await expect(form.forgot).toBeFocused();

  // 入力の形の「閉じる」でも閉じて、焦点が戻る。ログインの欄に入れておいた値は残る
  const typedEmail = "e2e-typed@example.com";
  await form.email.fill(typedEmail);
  await form.password.fill(WRONG_PASSWORD);
  await form.forgot.click();
  await expect(dialog.email).toHaveValue(typedEmail);
  await dialog.close.click();
  await expect(dialog.root).toBeHidden();
  await expect(form.forgot).toBeFocused();
  await expect(form.email).toHaveValue(typedEmail);
  await expect(form.password).toHaveValue(WRONG_PASSWORD);

  // 入力中のメールアドレスを入れて開き（前に開いたときの値や送信のあとの形は残らない）、送信のあとの形にする（送信中は「送信する」を
  // 押せず、二重に送らない）。ポップアップの中の HTML を返す
  const sendFor = async (email: string, label: string): Promise<string> => {
    await form.email.fill(email);
    await form.forgot.click();
    await expectOpen("パスワード再設定", label);
    await expect(dialog.email, label).toHaveValue(email);
    const release = await holdPath(page, (path) => isAuthApi(path, "sendOobCode"));
    await submitReset(page);
    await pressAgainWhileBusy(dialog.send, dialog.email);
    await release();
    await expectOpen("メールをご確認ください", label);
    await expect(dialog.sent.getByRole("heading"), label).toHaveText("メールをご確認ください");
    for (const text of [
      "パスワード再設定用リンクを送信しました。",
      "届かないときは、迷惑メールのフォルダもご確認ください。",
    ]) {
      await expect(dialog.sent.getByText(text, { exact: true }), label).toBeVisible();
    }
    await expect(dialog.email, label).toHaveCount(0);
    await expect(dialog.close, label).toBeFocused();
    return dialog.root.innerHTML();
  };
  const registered = await sendFor(adminOrg.adminEmail, "登録のあるメールアドレス");
  await closeResetSent(page);
  await expect(form.forgot).toBeFocused();
  const unknown = unknownEmail();
  // 登録の有無を画面から見分けられない（K-31 ③）
  expect(await sendFor(unknown, "登録の無いメールアドレス")).toBe(registered);
  expect(sends()).toBe(2);
  // 登録のあるほうだけにできたリンクには、戻り先として、今のサイトのログイン画面が付く（「リセット完了」を出す reset は付けない。§2.13.2）
  const link = new URL(await passwordResetLink(adminOrg.adminEmail));
  expect(link.searchParams.get("continueUrl")).toBe(new URL("/admin/login", page.url()).href);
  await expect(passwordResetCode(unknown)).rejects.toThrow("リンクがありません");

  // 「送信する」を 0.3 秒おいて続けて押した 2 回目は、替わったあとの形の「閉じる」のある所に当たるが、届かない（06 §2.4。「メールをご確認
  // ください」を見ないうちに閉じない）。間をあけて押すと閉じる
  await closeResetSent(page);
  await form.forgot.click();
  const place = await centerOf(dialog.send);
  const pressedAt = Date.now();
  await pressAt(page, place, pressedAt);
  await expect(dialog.sent).toBeVisible();
  const under = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.textContent,
    place,
  );
  expect(under, "「送信する」を押した所にあるもの").toBe("閉じる");
  await pressAt(page, place, pressedAt + 300);
  await nextFrames(page);
  await expect(dialog.sent, "続けて押したあと").toBeVisible();
  await closeResetSent(page);
  expect(sends()).toBe(3);

  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("M7-misc-38 再設定のメールを送れなかったとき（通信の失敗）: ポップアップの中にエラーの通知 T-33 を出し、入力の形と入れた値のまま（欄に誤りの色を付けず、また押せる）。続けて送り直して送れると、前の失敗の通知を残さずに、送信のあとの形になる。送信中に Esc で閉じると、あとから届いた失敗は出さず、開き直すと入力の形", async ({
  page,
}) => {
  const pageErrors = watchPageErrors(page);
  const isSend = (path: string) => isAuthApi(path, "sendOobCode");
  await page.goto("/admin/login");
  const form = loginForm(page);
  const dialog = resetDialog(page);
  const email = unknownEmail();
  await form.email.fill(email);

  // 1 回だけ通信の失敗にする（§2.13.1）
  await form.forgot.click();
  const fail = await holdPath(page, isSend, "abort");
  await submitReset(page);
  await fail();
  await expect(dialog.root.getByRole("alert")).toHaveText(NETWORK_FAILED);
  await expect(dialog.title).toHaveText("パスワード再設定");
  await expect(dialog.email).toHaveValue(email);
  await expect(dialog.email).not.toHaveAttribute("aria-invalid");
  await expect(dialog.send).not.toHaveAttribute("aria-disabled");
  // 続けて送り直す。エラーの通知は 6 秒出るので、消えるのを待たずに、送信のあとの形になった時の数を見る
  await submitReset(page);
  await expect(dialog.sent).toBeVisible();
  expect(await page.locator(".toast").count(), "送信のあとの形に残る通知").toBe(0);
  await closeResetSent(page);

  // 送信中に閉じる。失敗がページに届いたあとに開き直し、通知が出ていないことと、入力の形であることを見る
  await form.forgot.click();
  const failLater = await holdPath(page, isSend, "abort");
  await submitReset(page);
  await expect(dialog.send).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(dialog.root).toBeHidden();
  await Promise.all([
    page.waitForEvent("requestfailed", (req) => isSend(pathOf(req))),
    failLater(),
  ]);
  await nextFrames(page);
  await form.forgot.click();
  await expect(dialog.title).toHaveText("パスワード再設定");
  await expect(dialog.email).toHaveValue(email);
  await expect(dialog.send).not.toHaveAttribute("aria-disabled");
  expect(await page.locator(".toast").count(), "閉じたあとに届いた失敗の通知").toBe(0);

  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("M7-misc-39（E-18）招待のリンクから管理者を登録: パスワードの欄はメールアドレスを入れると出る。規則に合わない欄は、どれも誤りの色になり、エラーの通知はいちばん上の欄の文で、何も送らない（書き換えた欄から色が消える）。「登録する」でログイン画面を通らずに /admin に入り（送信中は、登録のあとのログインを待つ間も押せず、1 回だけ送る。求職者の 8 件だけ）、ログインを 1 回記録し、Auth の利用者に組織と役割 admin のクレームが付く。新機能のお知らせが 3 つ順に出て、閉じると画面を操作できる。ログアウトして、登録したメールアドレスとパスワードでログインし直せる（お知らせはもう出ない）。ログイン済みで招待のリンクを開くと /admin へ移る", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  const posts = recordPosts(page);
  const invited = sampleSignup();
  await page.goto(linkPath(adminOrg.inviteLink));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("アカウント登録");
  const form = signupForm(page);
  await expect(form.password).toHaveCount(0);

  // 規則に合わない欄（§2.12.3 の 2）: お名前は空、メールアドレスは形が違う、パスワードは 7 文字
  await form.email.fill("e2e-invited");
  await form.password.fill("pass-12");
  await form.submit.click();
  await expect(alertToast(page)).toHaveText("お名前を入力してください");
  for (const field of [form.name, form.email, form.password]) {
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveCSS("border-top-color", "rgba(221, 13, 13, 0.7)");
  }
  await form.name.fill(invited.name);
  await expect(form.name).not.toHaveAttribute("aria-invalid");
  await expect(form.email).toHaveAttribute("aria-invalid", "true");
  await form.email.fill(invited.email);
  await expect(form.email).not.toHaveAttribute("aria-invalid");
  await form.password.fill(invited.password);
  await expect(form.password).not.toHaveAttribute("aria-invalid");
  expect(posts).toEqual([]);

  // 送信中は「登録する」を押せず、二重に送らない（§2.12.3）。登録の応答のあと、ログインを待つ間も同じ（もう一度送ると、登録できているのに
  // 「すでに登録されています」になる）
  const moves = watchRequests(page, (request) => request.isNavigationRequest());
  const releaseInvite = await holdPath(page, (path) => path === "/auth/invite");
  const releaseSession = await holdPath(page, (path) => path === "/auth/session");
  await form.submit.click();
  await pressAgainWhileBusy(form.submit, form.password);
  await releaseInvite();
  await expect.poll(() => posts).toContain("/auth/session");
  await pressAgainWhileBusy(form.submit, form.password);
  await releaseSession();

  // 登録のあと、ログイン画面を通らずに管理画面へ入り、ログインを記録する（§2.12.3 の 4）。招待で登録した管理者は admin なので、既存スタッフの
  // 行は出ない
  await page.waitForURL((url) => url.pathname === "/admin");
  await expect(resultRows(page)).toHaveCount(8);
  expect(moves.map(pathOf), "登録のあとに開いた画面").toEqual(["/admin"]);
  for (const path of ["/auth/invite", "/auth/session", "/api/v1/admin/me/login-events"]) {
    expect(
      posts.filter((posted) => posted === path),
      path,
    ).toHaveLength(1);
  }
  const { claims } = emulatorTask<{ claims: Record<string, unknown> | null }>(
    "user-claims",
    invited.email,
  );
  expect(claims).toEqual({ organizationId: adminOrg.organizationId, role: "admin" });

  // 登録したばかりの管理者は、新機能のお知らせが 3 つとも未読（11-8 §2.8.1）。閉じてから操作する
  for (const key of ANNOUNCEMENT_ORDER) await closeAnnouncement(page, key);
  await expectNoAnnouncement(page, "3 つとも閉じたあと");

  await logoutViaAccount(page);
  await loginViaUi(page, invited.email, invited.password);
  await expect(resultRows(page)).toHaveCount(8);
  await expectNoAnnouncement(page, "ログインし直し");

  // ログイン済みなら、登録の画面は出さない（§2.12.1）
  await page.goto(linkPath(adminOrg.inviteLink));
  await expect(page).toHaveURL((url) => url.pathname === "/admin");
  await expect(form.root).toHaveCount(0);

  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("M7-misc-39 招待のリンクが使えないとき: q なしで「登録する」を押すと、何も送らずに「エラー」と 2 行の通知が出て（焦点は箱）、約 2 秒で閉じて焦点が「登録する」に戻る（入れた値は残り、もう一度押すとまた出る）。登録の無い招待トークンは、POST /auth/invite の 404 で同じ通知（下の行の「ログイン」は招待トークンを引き継がない）。形の違う q は、欄が空でも、何も送らずに同じ通知で、背景のクリックでは閉じず、Esc で閉じる（お名前の欄の Enter で出しても、焦点は「登録する」へ。もう一度押すとまた出る）。通知が出ている間だけ、ページを縦に動かさない", async ({
  page,
}) => {
  const pageErrors = watchPageErrors(page);
  const posts = recordPosts(page);
  const form = signupForm(page);
  const alert = inviteAlert(page);

  // q なし（ログインの「アカウント作成」で開く URL）。押してから通知が閉じるまでを測る（通知は 2,000 ミリ秒と、消える動きの 150 ミリ秒）。
  // 閉じたことはページの中で描画のフレームごとに見る（間をおいて見に行くと、見つけるまでの遅れが測りに入る）
  const values = sampleSignup();
  await page.goto("/admin/signup");
  await form.name.fill(values.name);
  await form.email.fill(values.email);
  await form.password.fill(values.password);
  const pressedAt = Date.now();
  await form.submit.click();
  await expectInviteAlert(page, "q なし");
  await page.waitForFunction(
    () => document.querySelector("dialog.swal-layer[open]") === null,
    undefined,
    { timeout: 10_000 },
  );
  const elapsed = Date.now() - pressedAt;
  expect(elapsed).toBeGreaterThanOrEqual(2_000);
  expect(elapsed).toBeLessThan(3_500);
  await expect(form.submit).toBeFocused();
  await expect(page.locator("body")).toHaveCSS("overflow-y", "visible");
  await expect(page).toHaveURL(/\/admin\/signup$/);
  await expect(form.name).toHaveValue(values.name);
  await expect(form.email).toHaveValue(values.email);
  await expect(form.password).toHaveValue(values.password);
  await form.submit.click();
  await expectInviteAlert(page, "q なしでもう一度");
  expect(posts).toEqual([]);

  // 登録の無い招待トークン（形は正しい）は、API が断って同じ通知（§2.12.3 の 5）。招待トークンをほかの URL に広げない（§2.12.2、K-30）
  await page.goto(`/admin/signup?q=${"a".repeat(43)}`);
  const refused = page.waitForResponse((res) => new URL(res.url()).pathname === "/auth/invite");
  await submitSignup(page, sampleSignup());
  expect((await refused).status()).toBe(404);
  await expectInviteAlert(page, "登録の無い招待トークン");
  expect(posts).toEqual(["/auth/invite"]);
  await page.keyboard.press("Escape");
  await expect(alert.root).toBeHidden();
  await form.toLogin.click();
  await page.waitForURL((url) => url.pathname === "/admin/login");
  expect(new URL(page.url()).search).toBe("");

  // 形の違う q（1 文字足りない）。欄より先に q を確かめるので、欄が空でも同じ通知で、欄に誤りの色は付かない（§2.12.3 の 1）
  await page.goto(`/admin/signup?q=${"a".repeat(42)}`);
  await expect(form.root).toBeVisible();
  await page.clock.setFixedTime(await page.evaluate(() => Date.now()));
  await form.name.press("Enter");
  await expectInviteAlert(page, "形の違う q");
  // 背景のクリックでは閉じない（消える動きの 0.15 秒の間は、まだ開いていて箱に data-closing が付くので、それも無いことを見る）
  await page.mouse.click(5, 5);
  await nextFrames(page);
  expect(
    await alert.root.evaluate((el) => el.matches(":modal:has(.swal-modal:not([data-closing]))")),
    "背景のクリックのあと",
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(alert.root).toBeHidden();
  await expect(form.submit).toBeFocused();
  await form.submit.click();
  await expectInviteAlert(page, "Esc で閉じたあとにもう一度");
  await expect(form.name).not.toHaveAttribute("aria-invalid");
  await expect(form.email).not.toHaveAttribute("aria-invalid");
  expect(posts).toEqual(["/auth/invite"]);

  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("ID なし JS が動き出す前の操作（11-8 §2.12.2）: 登録の画面で、JS が届く前にお名前とメールアドレスを入れて「登録する」を押しても、ページを読み込み直さず、入れた値と URL の招待トークンが残る。JS が届くと、入れておいたメールアドレスでパスワードの欄が出て、そのまま登録できる", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  const posts = recordPosts(page);
  const pageLoads = watchRequests(page, (request) => request.isNavigationRequest());
  const release = await holdPath(page, (path) => /^\/_next\/static\/.*\.js$/.test(path));
  const invited = sampleSignup();
  const form = signupForm(page);
  await page.goto(linkPath(adminOrg.inviteLink), { waitUntil: "commit" });

  // サーバの描画だけの画面で、入れて押す（メールアドレスを入れても、パスワードの欄はまだ出ない）
  await form.name.fill(invited.name);
  await form.email.fill(invited.email);
  await form.email.press("Enter");
  await form.submit.click();
  await nextFrames(page);
  await expect(form.password).toHaveCount(0);

  // JS が届くと、先に入れたメールアドレスを画面が受け取り、パスワードの欄を出す
  await release();
  await expect(form.password).toBeVisible();
  await expect(form.name).toHaveValue(invited.name);
  await expect(form.email).toHaveValue(invited.email);
  await expect(page).toHaveURL(
    (url) => url.pathname + url.search === linkPath(adminOrg.inviteLink),
  );
  expect(pageLoads).toHaveLength(1);
  expect(posts).toEqual([]);
  await form.password.fill(invited.password);
  await form.submit.click();
  await page.waitForURL((url) => url.pathname === "/admin");
  await expect(resultRows(page)).toHaveCount(8);

  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("ID なし 使えない再設定のリンク（11-8 §2.13.3）: コードの無い URL・でたらめなコード・使い終わったコードで開くと、カードの代わりに T-23 の文と「ログイン画面へ」（/admin/login へ）が出る。使えるコードの画面は、読み込み直してもカードが出る。カードを出したままの画面の「変更する」は、2 つの欄が違えば 2 つ目の欄を誤りの色にしてエラーの通知、先に別のタブで使われたコードならエラーの通知 T-23 で、どちらも画面は移らない", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  const form = newPasswordForm(page);
  const heading = page.getByRole("heading", { level: 1 });
  /** カードの代わりの T-23 と「ログイン画面へ」 */
  const expectInvalidLink = async (label: string) => {
    await expect(form.invalid, label).toHaveText(RESET_LINK_INVALID);
    await expect(heading, label).toHaveText("パスワード再設定");
    await expect(form.toLogin, label).toBeVisible();
    await expect(form.card, label).toHaveCount(0);
  };

  await page.goto("/admin/password-reset");
  await expectInvalidLink("コードの無い URL");
  await page.goto(newPasswordPath("e2e-not-a-code"));
  await expectInvalidLink("でたらめなコード");
  await form.toLogin.click();
  await page.waitForURL((url) => url.pathname === "/admin/login");
  await expect(heading).toHaveText("ログイン");
  expect(new URL(page.url()).search).toBe("");

  // 使えるコードは 2 つのタブでカードが出る。先に 1 つのタブで新しいパスワードを決める
  const oobCode = await requestResetFromLogin(page, adminOrg.adminEmail);
  const other = await page.context().newPage();
  const otherErrors = watchPageErrors(other);
  const otherForm = newPasswordForm(other);
  await other.goto(newPasswordPath(oobCode));
  await expect(otherForm.card).toBeVisible();
  await other.reload();
  await expect(otherForm.card).toBeVisible();
  await page.goto(newPasswordPath(oobCode));
  await expect(form.card).toBeVisible();
  await expect(form.invalid).toHaveCount(0);
  await submitNewPassword(page, "e2e-renewed-pass-2468");
  await page.waitForURL((url) => url.pathname === "/admin/login");

  // もう 1 つのタブの「変更する」（§2.13.3）: 2 つの欄が違えば 2 つ目の欄を誤りの色にし（書き換えると消える）、そろえて送ると、使い終わった
  // コードなのでエラーの通知 T-23。カードは出たまま
  await submitNewPassword(other, "e2e-too-late-pass-1357", "e2e-too-late-pass-1358");
  await expectNewAlertToast(other, "確認用のパスワードが一致しません", "2 つの欄が違う");
  await expect(otherForm.confirm).toHaveAttribute("aria-invalid", "true");
  await expect(otherForm.confirm).toHaveCSS("border-top-color", "rgb(255, 0, 0)");
  await expect(otherForm.password).not.toHaveAttribute("aria-invalid");
  await otherForm.confirm.fill("e2e-too-late-pass-1357");
  await expect(otherForm.confirm).not.toHaveAttribute("aria-invalid");
  await otherForm.submit.click();
  await expectNewAlertToast(other, RESET_LINK_INVALID, "使い終わったコードの「変更する」");
  await expect(otherForm.card).toBeVisible();
  expect(new URL(other.url()).pathname).toBe("/admin/password-reset");
  await other.close();

  // 使い終わったリンクを開き直す
  await page.goto(newPasswordPath(oobCode));
  await expectInvalidLink("使い終わったコード");

  expect([...pageErrors, ...otherErrors], "ページの誤り").toEqual([]);
});
