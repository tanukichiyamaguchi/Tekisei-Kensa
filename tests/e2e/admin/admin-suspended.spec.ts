// M7-misc-32 利用停止（11-8 §5.3。§2.7.1〜§2.7.3、§2.2.4）。責任者を運用のスクリプトの --suspend と同じ関数で止め（Emulator のタスク。
// §5.5）、同じ組織の管理者（役割 admin）が画面からログインすると、枠（サイドメニュー・上の帯・重ねて出すメニュー・本文の入れ物）を描かず、
// ページの地と利用停止のポップアップだけになる。止めた責任者本人は Firebase Auth が無効になり、ログインはログインの失敗の通知（T-24）になる。
// 枠と本文が無いことは、読み上げの木から外れたものも数えて 0 個で確かめ、同じ目印が止める前の回答一覧では当たることを先に確かめる。
// ポップアップはサーバの描画では閉じた形で、マウントのあとに showModal() で開くので、開いた（alertdialog が見える）のを待ってから確かめる。
// Esc で閉じないことは、間に操作の無い 2 回目の Esc まで押して確かめる（Chrome は cancel を止めても、2 回目の Esc では閉じるため）。
// axe は 1440×900 と 390×844 で回す（color-contrast を含む）。ページの誤り（水和の食い違いを含む）と、今の作りどおりのもの以外の console の
// 誤りが無いことも見る。組織はテストごとに作る（共有の組織を止めない）ので、停止を解く後片付けは要らない。時計は止めない
import type { ConsoleMessage, Locator, Page } from "@playwright/test";

import {
  E2E_ADMIN_PASSWORD,
  expect,
  expectAccessibleAdmin,
  expectInside,
  expectNoHorizontalScroll,
  loginViaUi,
  logoutViaAccount,
  mobileBar,
  mobileMenu,
  nextFrames,
  rectOf,
  setAdminSuspendedForE2e,
  sidebar,
  test,
} from "../support/admin-ui";

/** 利用停止の見出しと本文の 2 行（11-8 §2.7.2・§2.15） */
const SUSPENDED_TITLE = "利用停止中";
const SUSPENDED_LINES = [
  "現在アカウントが利用停止中です。",
  "詳細は、事務局にお問い合わせください。",
] as const;

/** ログインの失敗の通知（T-24。06 §3.1、11-8 §2.11.3。停止中も同じ文言） */
const LOGIN_FAILED = "メールアドレスまたはパスワードが正しくありません";

/**
 * console の誤りのうち、今の作りどおりなので除くもの（資源の読み込みの失敗。状態と path で決める）:
 * - 止まっている組織の管理者のログインで、ログインの記録（login-events）が 403（画面は失敗を無視して /admin へ移る。11-8 §2.7.1）
 * - 止めた責任者のログインで、Firebase Auth の 400（無効な利用者。画面は T-24 を出す。§2.7.3）
 * - favicon.ico の 404（アプリに favicon が無い）
 */
const EXPECTED_LOAD_ERRORS: ReadonlyArray<{ readonly status: number; readonly path: RegExp }> = [
  { status: 403, path: /^\/api\/v1\/admin\/me\/login-events$/ },
  { status: 400, path: /\/accounts:signInWithPassword$/ },
  { status: 404, path: /^\/favicon\.ico$/ },
];

function isExpectedLoadError(message: ConsoleMessage): boolean {
  const status = /status of (\d{3})/.exec(message.text())?.[1];
  const url = message.location().url;
  if (!status || !url) return false;
  const { pathname } = new URL(url);
  return EXPECTED_LOAD_ERRORS.some(
    (expected) => expected.status === Number(status) && expected.path.test(pathname),
  );
}

/** ページの誤り（捕まらなかった例外。水和の食い違いも React が reportError で知らせる）と、除くもの以外の console の誤りを集める */
function watchErrors(page: Page): { readonly page: string[]; readonly console: string[] } {
  const errors = { page: [] as string[], console: [] as string[] };
  page.on("pageerror", (error) => errors.page.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !isExpectedLoadError(message)) {
      errors.console.push(`${message.text()} ${message.location().url}`);
    }
  });
  return errors;
}

/** M-01 のフォームに入れて「ログイン」を押す（loginViaUi と違い、回答一覧を待たない） */
async function submitLogin(page: Page, email: string): Promise<void> {
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード", { exact: true }).fill(E2E_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "ログイン", exact: true }).click();
}

/** 枠と本文の目印（読み上げの木から外れたもの・見えないものも数える）。利用停止の表示では、どれも 0 個 */
const frameParts = (page: Page): ReadonlyArray<readonly [string, Locator]> => [
  ["枠の根", page.locator(".adm-shell")],
  ["サイドメニュー", sidebar(page)],
  ["狭い表示の上の帯", mobileBar(page)],
  ["重ねて出すメニュー", mobileMenu(page)],
  ["ナビゲーション", page.getByRole("navigation", { includeHidden: true })],
  ["本文の入れ物（main）", page.getByRole("main", { includeHidden: true })],
  ["見出し 1", page.getByRole("heading", { level: 1, includeHidden: true })],
  ["回答一覧の表", page.locator("[data-testid=result-table]")],
];

test("M7-misc-32 利用停止: 責任者を止めると、同じ組織の管理者はログインして利用停止のポップアップだけを見る（枠・サイドメニュー・一覧が無く、焦点は「ログアウト」）。Esc（2 回）でも暗幕のクリックでも閉じず、1440×900 と 390×844 で axe の重大・深刻な違反が無い（390×844 では箱が左右 16px の内側）。「ログアウト」でログイン画面へ。止めた責任者のログインは T-24", async ({
  page,
  adminOrg,
}) => {
  const errors = watchErrors(page);

  // 止める前: 責任者でログインすると標準の枠と回答一覧で、下で 0 個を確かめる目印がどれも当たる。責任者のパスワードが正しいことの
  // 確かめも兼ねる（止めたあとの T-24 が、パスワードの誤りでなく停止によること）
  await loginViaUi(page, adminOrg.ownerEmail);
  for (const [label, part] of frameParts(page)) {
    expect(await part.count(), `止める前の${label}`).toBeGreaterThan(0);
  }
  await logoutViaAccount(page);

  // 責任者を止める（組織の有効な責任者が全員停止になる。§2.7.1 の 2）。同じ組織の管理者は、Firebase Auth は無効にならずログインでき、
  // /admin で利用停止の表示を見る（§2.7.3）
  setAdminSuspendedForE2e(adminOrg.ownerUid, true);
  await submitLogin(page, adminOrg.adminEmail);
  await page.waitForURL((url) => url.pathname === "/admin");
  const dialog = page.getByRole("alertdialog", { name: SUSPENDED_TITLE });
  const popup = page.locator("dialog.adm-suspended");
  const logout = dialog.getByRole("button", { name: "ログアウト" });
  await expect(dialog).toBeVisible();

  // 見出しは aria-labelledby、本文は aria-describedby で結ぶ。本文は改行 1 つの 2 行で、どちらの文も 1 行に収まる（本文の高さを行の
  // 高さで割って数える。書体による高さの端数では変わらない）
  await expect(dialog).toHaveAccessibleDescription(SUSPENDED_LINES.join(" "));
  const body = popup.locator(".adm-suspended__body");
  expect((await body.innerText()).split("\n")).toEqual([...SUSPENDED_LINES]);
  const renderedLines = await body.evaluate(
    (el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight),
  );
  expect(renderedLines, "本文の行の数").toBeCloseTo(2, 0);

  // 開いたら「ログアウト」へ焦点を移す（§2.7.2）
  await expect(logout).toBeFocused();

  // ポップアップだけ（§2.7.2）: 枠と本文が無く、dialog は利用停止の 1 つだけで、ページの地は #F7F9FC
  for (const [label, part] of frameParts(page)) {
    await expect(part, label).toHaveCount(0);
  }
  await expect(page.locator("dialog")).toHaveCount(1);
  await expect(page.locator(".adm-suspended-page")).toHaveCSS(
    "background-color",
    "rgb(247, 249, 252)",
  );

  // 閉じない（§2.7.2。閉じるボタンは無く、Esc でも暗幕のクリックでも閉じない）。閉じる処理が次の描画のあとに動く作りでも見分けられる
  // ように、描画のフレームを 2 つ待ってから、モーダルのまま開いていることを見る
  const expectStillOpen = async (how: string) => {
    await nextFrames(page);
    await expect(dialog, how).toBeVisible();
    expect(await popup.evaluate((el) => el.matches("dialog[open]:modal")), how).toBe(true);
  };
  for (const n of [1, 2]) {
    await page.keyboard.press("Escape");
    await expectStillOpen(`Esc の ${n} 回目`);
    await expect(logout, `Esc の ${n} 回目`).toBeFocused();
  }
  // 暗幕（ポップアップの箱の外。クリックは dialog 要素自身が受ける）。画面の左上の角と箱の左上の角の中点を押す（箱は左右の中央に
  // あるので、箱の左より左）
  const box = await rectOf(popup);
  expect(box.left, "箱の左").toBeGreaterThan(0);
  await page.mouse.click(box.left / 2, box.top / 2);
  await expectStillOpen("暗幕のクリック");

  await expectAccessibleAdmin(page, "利用停止（1440×900）");

  // 390×844: 箱の幅は画面の幅 − 32px を超えない（最小の幅 420px より優先。§2.2.4）ので、箱は左右 16px の内側に収まる
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeVisible();
  expectInside(
    await rectOf(popup),
    { left: 16, top: 0, right: 374, bottom: 844 },
    "390×844 の利用停止の箱",
  );
  await expectNoHorizontalScroll(page, "利用停止（390×844）");
  await expectAccessibleAdmin(page, "利用停止（390×844）");

  // 「ログアウト」でログイン画面へ（今の LogoutButton）。セッションが消えるので、ログイン画面は /admin へ移らずにフォームを出す
  await logout.click();
  await page.waitForURL((url) => url.pathname === "/admin/login");
  await expect(page.getByRole("button", { name: "ログイン", exact: true })).toBeVisible();

  // 止めた責任者本人のログインは、ログインの失敗の通知（T-24）で、ログイン画面のまま（§2.7.3）
  await submitLogin(page, adminOrg.ownerEmail);
  const notice = page.locator(".notice--error");
  await expect(notice).toHaveText(LOGIN_FAILED);
  await expect(notice).toHaveAttribute("role", "alert");
  expect(new URL(page.url()).pathname).toBe("/admin/login");

  expect(errors.page, "ページの誤り").toEqual([]);
  expect(errors.console, "console の誤り").toEqual([]);
});
