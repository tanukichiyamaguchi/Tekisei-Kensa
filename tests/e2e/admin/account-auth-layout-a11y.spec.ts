// M7-misc-40 アカウント画面・認証の画面・新機能のお知らせの、狭い幅・アクセシビリティ・焦点の見た目（11-8 §5.3。§2.2.5・§2.2.6・§2.8〜§2.13、
// K-22・K-49・K-50）。1 件が長くならないように 6 件に分ける: ログインと登録、再設定のポップアップと新しいパスワードの画面、招待のリンクが使えない
// ときの通知、アカウント画面、サイドメニューの形を変えたアカウント画面と利用停止、新機能のお知らせ。文言と動きは M7-misc-33〜39
// （announcements.spec.ts・account.spec.ts・auth.spec.ts）が見る。
// - axe: 1440×900 と 390×844 で、重大・深刻な違反が無いこと（expectAccessibleAdmin。color-contrast も検査し、外すのは押せない状態の表示と文字の
//   ロゴ「適性検査」だけ）。招待のリンクの通知の警告の印「!」は、記号だけの文字なので、axe が color-contrast の対象にしない（外す指定は
//   足していない）。axe が判定できなかった節点（ポップアップの中の 2 行以上の文や、お知らせの見出し帯と「閉じる」のグラデーションの上の文字など）は
//   見ない。その色の組と、axe が見ないマウス・押下・訪れたあとの色、部品の 3:1 は、単体テスト（M7-misc-45・46）が CSS の値から確かめる。利用停止の
//   axe は M7-misc-32 が回す
// - 焦点の見た目（§2.2.6 の表）: キーボードで焦点を当てて、描いた要素の輪郭を見る。輪郭が部品の外に出るものは、はみ出しを切る枠（スクロール
//   する枠・ポップアップの箱）で切れず、ほかの操作の部品に重ならないことも見る。お知らせが画面より高いときは、縦に動く背景の層にも焦点が移るので、
//   その枠も見る（別表B の 1.5 版の塊）
// - 寸法: 幅と左右の位置は CSS だけで決まるが、高さと上下の位置は書体で変わるので、位置はその場で測った値どうしの関係で比べる（1px の幅）
// - 時計: 招待のリンクの通知は 2 秒で閉じるので、ページを読み込んだあとに Date の時刻だけを止め（page.clock.setFixedTime。閉じる時刻が来ない
//   ので、開いたままになる）、axe が終わったら、時刻を 2 秒進めて閉じる。タイマーまで止める（pauseAt）と、axe が終わらない。止めたあとは
//   ページを読み込まない
import type { Locator, Page } from "@playwright/test";

import {
  accountPage,
  activeOutline,
  announcement,
  ANNOUNCEMENT_ORDER,
  closeAnnouncement,
  COMMON_FOCUS_RING,
  expect,
  expectAccessibleAdmin,
  expectAnnouncement,
  expectInside,
  expectNear,
  expectNoHorizontalScroll,
  focusByKeyboard,
  inviteAlert,
  LIST_OUTLINE,
  loginForm,
  loginViaUi,
  mobileBar,
  mobileMenu,
  newPasswordForm,
  newPasswordPath,
  openAccountPage,
  outlineConflicts,
  passwordResetCode,
  rectOf,
  resetAnnouncements,
  resetDialog,
  setAdminSuspendedForE2e,
  sidebar,
  signupForm,
  submitReset,
  test,
  watchPageErrors,
  type Rect,
} from "../support/admin-ui";

/** 確かめる画面の大きさ（11-8 §5.3 の M7-misc-40） */
const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

/** 認証の画面と再設定のポップアップの見出しを小さくする画面の幅（この幅未満。§2.11.2・§2.13.1・§2.13.3） */
const SMALL_TITLE_BELOW = 768;

/** 新機能のお知らせのうち、見出し帯のある 2 つの見出しを小さくする画面の幅（この幅以下。別表B） */
const SMALL_ANNOUNCEMENT_TITLE = 520;

/** お知らせの背景の層そのものに焦点が移ったときの枠（画面全体を覆う層の縁の内側に描く。別表B の 1.5 版の塊。色は #9CB4F2） */
const ANNOUNCEMENT_LAYER_RING = {
  focusVisible: true,
  style: "solid",
  color: "rgb(156, 180, 242)",
  width: "3px",
  offset: "-3px",
} as const;

/** アカウント画面の見出しの部のコピーのボタンとリンクの欄の焦点（参照元の acc-app の規則。一覧の輪郭と同じ #1F2933 の 2px を 2px 外側） */
const ACCOUNT_OUTLINE = LIST_OUTLINE;

const widthOf = (rect: Rect): number => rect.right - rect.left;

/** 2 つの部品の左右の端がそろう（幅も同じ） */
function expectSameSides(actual: Rect, expected: Rect, label: string): void {
  expectNear(actual.left, expected.left, `${label}の左端`);
  expectNear(actual.right, expected.right, `${label}の右端`);
}

/** 箱の幅が width で、画面の左右の中央にある */
async function expectCentered(box: Locator, width: number, label: string): Promise<void> {
  const rect = await rectOf(box);
  const viewWidth = await box.page().evaluate(() => document.documentElement.clientWidth);
  expectNear(widthOf(rect), width, `${label}の幅`);
  expectNear(rect.left, viewWidth - rect.right, `${label}の左右の余白`);
}

/** 見出しの文字の大きさと下の余白（管理画面の見出しの要素 h1・h2 の大きさと余白が残らない。11-8 別表C・別表D の 1.3 版） */
async function expectTitle(
  title: Locator,
  fontSize: string,
  marginBottom: string,
  label: string,
): Promise<void> {
  await expect(title, label).toHaveCSS("font-size", fontSize);
  await expect(title, label).toHaveCSS("margin-bottom", marginBottom);
}

/** 文の行ごとの字（上から）。中身が 1 つの文だけの要素に使う */
const lineTexts = (text: Locator): Promise<string[]> =>
  text.evaluate((el) => {
    const node = el.firstChild as Text;
    const range = document.createRange();
    const lines: { top: number; text: string }[] = [];
    Array.from(node.data).forEach((char, at) => {
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      const { top } = range.getBoundingClientRect();
      const line = lines.at(-1);
      if (line && Math.abs(line.top - top) < 1) line.text += char;
      else lines.push({ top, text: char });
    });
    return lines.map((line) => line.text);
  });

/** 今の形のページが横に動かず、axe の重大・深刻な違反が無い */
async function expectFitsAndAccessible(page: Page, label: string): Promise<void> {
  await expectNoHorizontalScroll(page, label);
  await expectAccessibleAdmin(page, label);
}

/**
 * キーボードで焦点を当てると、輪郭 outline（既定は、管理画面に共通の焦点の枠 = #3F8DA5 の 2px を 2px 外側。§2.2.6）が出て、切れも重なりもしない。
 * backward はポップアップの最後の部品など、Tab の先が無いとき（focusByKeyboard と同じ）。slack は、切れてもよい幅（px。ブラウザが部品を
 * スクロールする枠の縁に合わせて動かすときの、位置の丸めの分）
 */
async function expectRing(
  target: Locator,
  label: string,
  {
    backward = false,
    outline = COMMON_FOCUS_RING,
    slack = 0,
  }: {
    readonly backward?: boolean;
    readonly outline?: typeof LIST_OUTLINE | typeof COMMON_FOCUS_RING;
    readonly slack?: number;
  } = {},
): Promise<void> {
  const page = target.page();
  await focusByKeyboard(target, backward);
  expect(await activeOutline(page), `${label}の焦点の輪郭`).toEqual(outline);
  expect(await outlineConflicts(target, slack), `${label}の焦点の輪郭の切れと重なり`).toEqual([]);
}

/** 入力欄にキーボードで焦点を当てると、輪郭は出ず、欄の枠（アカウント画面は下線）が #3F8DA5 になる（参照元の入力欄のスタイル。§2.2.6） */
async function expectFieldFocus(field: Locator, label: string): Promise<void> {
  await focusByKeyboard(field);
  expect((await activeOutline(field.page())).style, `${label}の焦点の輪郭`).toBe("none");
  await expect(field, `${label}の焦点のときの枠`).toHaveCSS(
    "border-bottom-color",
    "rgb(63, 141, 165)",
  );
}

/**
 * パスワードの表示の切り替えにキーボードで焦点を当てると、共通の焦点の枠と同じ線がボタンの内側（outline-offset −2px）に出て、ボタンの縁が
 * 欄の枠（border）の内側にある（線が欄の枠に重ならない。仕様は上下に 1.5px。§2.11.4）
 */
async function expectRevealRing(field: Locator, reveal: Locator, label: string): Promise<void> {
  await focusByKeyboard(reveal);
  expect(await activeOutline(reveal.page()), `${label}の焦点の輪郭`).toEqual({
    ...COMMON_FOCUS_RING,
    offset: "-2px",
  });
  const button = await rectOf(reveal);
  const inner = await field.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return {
      top: r.top + parseFloat(s.borderTopWidth),
      right: r.right - parseFloat(s.borderRightWidth),
      bottom: r.bottom - parseFloat(s.borderBottomWidth),
    };
  });
  for (const [side, gap] of [
    ["上", button.top - inner.top],
    ["右", inner.right - button.right],
    ["下", inner.bottom - button.bottom],
  ] as const) {
    expect(gap, `${label}の${side}の縁と、欄の枠の間`).toBeGreaterThanOrEqual(1);
  }
}

test("M7-misc-40 ログインと管理者追加の登録（1440×900・390×844）: axe の重大・深刻な違反が無く、ページが横に動かない（登録はパスワードの欄が出る前と出た後）。入力のまとまりは幅 420px（390×844 では画面の幅 − 40px）で左右の中央、見出しは 23px（390×844 では 19px）。キーボードで焦点を当てると、「パスワードを忘れた方はこちら」「ログイン」「登録する」と下の行のリンクは管理画面に共通の焦点の枠、パスワードの表示の切り替えは枠がボタンの内側で欄の枠に重ならず、入力欄は輪郭を出さずに枠が #3F8DA5。下の行のリンクの文字は #377A8F", async ({
  page,
}) => {
  const pageErrors = watchPageErrors(page);
  const title = page.getByRole("heading", { level: 1 });
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const at = `${size.width}×${size.height}`;

    /** ログインと登録で同じ部分（パスワードの欄が出ている形で呼ぶ） */
    const expectFormLook = async (
      form: ReturnType<typeof loginForm> | ReturnType<typeof signupForm>,
      link: Locator,
      name: string,
    ) => {
      const label = `${name}（${at}）`;
      await expectCentered(form.root, Math.min(420, size.width - 40), `${label}の入力のまとまり`);
      const fontSize = size.width < SMALL_TITLE_BELOW ? "19px" : "23px";
      await expectTitle(title, fontSize, "0px", `${label}の見出し`);
      await expectFieldFocus(form.email, `${label}のメールアドレスの欄`);
      await expectFieldFocus(form.password, `${label}のパスワードの欄`);
      await expectRevealRing(form.password, form.reveal, `${label}のパスワードの表示の切り替え`);
      await expectRing(form.submit, `${label}のボタン`);
      await expectRing(link, `${label}の下の行のリンク`, { backward: true });
      await expect(link, `${label}の下の行のリンク`).toHaveCSS("color", "rgb(55, 122, 143)");
    };

    await page.goto("/admin/login");
    const login = loginForm(page);
    await expect(login.submit).toBeVisible();
    await expectFitsAndAccessible(page, `ログイン（${at}）`);
    await expectFormLook(login, login.toSignup, "ログイン");
    await expectRing(login.forgot, `「パスワードを忘れた方はこちら」（${at}）`);

    await page.goto("/admin/signup");
    const signup = signupForm(page);
    await expect(signup.submit).toBeVisible();
    await expect(signup.password).toHaveCount(0);
    await expectFitsAndAccessible(page, `登録（パスワードの欄が出る前。${at}）`);
    await signup.email.fill("e2e-layout@example.com");
    await expect(signup.password).toBeVisible();
    await expectFitsAndAccessible(page, `登録（パスワードの欄が出た後。${at}）`);
    await expectFormLook(signup, signup.toLogin, "登録");
    await expectFieldFocus(signup.name, `登録のお名前の欄（${at}）`);
  }
  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("M7-misc-40 再設定のポップアップと新しいパスワードの画面（1440×900・390×844）: axe の重大・深刻な違反が無く、ページが横に動かない（ログイン画面で開いたポップアップの入力の形と送信のあとの形、新しいパスワードのカード、コードが無いときの T-23 と「ログイン画面へ」）。ポップアップは幅 420px（390×844 と 320×700 では画面の幅 − 32px）、新しいパスワードのカードは幅 400px（390×844 では画面の幅 − 40px）で、どちらも左右の中央。見出しは 23px と 36px（390×844 では 19px と 28px）。送信のあとの迷惑メールの案内は、「迷惑メールの」と「フォルダも」の間で折り返す。キーボードで焦点を当てると、「閉じる」「送信する」「変更する」「ログイン画面へ」は管理画面に共通の焦点の枠、入力欄は輪郭を出さずに枠が #3F8DA5。「ログイン画面へ」の文字は #0000EE で下線", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  const login = loginForm(page);
  const dialog = resetDialog(page);
  const form = newPasswordForm(page);
  const openDialog = async () => {
    await page.goto("/admin/login");
    await login.email.fill(adminOrg.ownerEmail);
    await login.forgot.click();
    await expect(dialog.email).toBeFocused();
  };
  /** ポップアップの箱（§2.2.4。画面の幅 − 32px を超えない） */
  const expectDialogBox = (width: number, label: string) =>
    expectCentered(dialog.root, Math.min(420, width - 32), label);

  for (const size of SIZES) {
    await page.setViewportSize(size);
    const at = `${size.width}×${size.height}`;
    const small = size.width < SMALL_TITLE_BELOW;

    // 再設定のポップアップの入力の形（§2.13.1。メールアドレスが入っているので「送信する」は押せる色）
    await openDialog();
    await expectFitsAndAccessible(page, `再設定のポップアップの入力の形（${at}）`);
    await expectDialogBox(size.width, `再設定のポップアップ（${at}）`);
    await expectTitle(dialog.title, small ? "19px" : "23px", "0px", `入力の形の見出し（${at}）`);
    await expectFieldFocus(dialog.email, `再設定のメールアドレスの欄（${at}）`);
    await expectRing(dialog.close, `入力の形の「閉じる」（${at}）`);
    await expectRing(dialog.send, `「送信する」（${at}）`, { backward: true });

    // 送信のあとの形
    await submitReset(page);
    await expect(dialog.sent).toBeVisible();
    await expectFitsAndAccessible(page, `再設定のポップアップの送信のあとの形（${at}）`);
    await expectDialogBox(size.width, `送信のあとのポップアップ（${at}）`);
    await expectTitle(dialog.title, small ? "19px" : "23px", "0px", `送信のあとの見出し（${at}）`);
    // 迷惑メールの案内は、文節の切れ目で 2 行になる（別表D の 1.3 版の塊の .pwr-hint。2 行目は「の」から始まらない）
    expect(
      await lineTexts(dialog.sent.locator(".pwr-hint")),
      `迷惑メールの案内の行（${at}）`,
    ).toEqual(["届かないときは、迷惑メールの", "フォルダもご確認ください。"]);
    await expectRing(dialog.close, `送信のあとの「閉じる」（${at}）`);

    // 新しいパスワードのカード（§2.13.3）
    const title = page.getByRole("heading", { level: 1 });
    await page.goto(newPasswordPath(await passwordResetCode(adminOrg.ownerEmail)));
    await expect(form.submit).toBeVisible();
    await expectFitsAndAccessible(page, `新しいパスワードのカード（${at}）`);
    await expectCentered(form.card, Math.min(400, size.width - 40), `カード（${at}）`);
    await expectTitle(title, small ? "28px" : "36px", "0px", `新しいパスワードの見出し（${at}）`);
    await expectFieldFocus(form.password, `新しいパスワードの欄（${at}）`);
    await expectFieldFocus(form.confirm, `再入力の欄（${at}）`);
    await expectRing(form.submit, `新しいパスワードの「変更する」（${at}）`, { backward: true });

    // コードが無いとき: T-23 と「ログイン画面へ」。リンクはブラウザの既定のリンクの見た目（.admin-root a の #0B5CAD でない）
    await page.goto("/admin/password-reset");
    await expect(form.invalid).toBeVisible();
    await expect(form.card).toHaveCount(0);
    await expectFitsAndAccessible(page, `コードが無いときの表示（${at}）`);
    const linkLabel = `「ログイン画面へ」（${at}）`;
    await expect(form.toLogin, linkLabel).toHaveCSS("color", "rgb(0, 0, 238)");
    await expect(form.toLogin, linkLabel).toHaveCSS("text-decoration-line", "underline");
    await expectRing(form.toLogin, linkLabel);
  }

  // さらに狭い画面でも、ポップアップの左右に 16px ずつ残る（§2.2.4）
  await page.setViewportSize({ width: 320, height: 700 });
  await openDialog();
  await expectDialogBox(320, "再設定のポップアップ（320×700）");
  await expectNoHorizontalScroll(page, "再設定のポップアップ（320×700）");

  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("M7-misc-40 招待のリンクが使えないときの通知（1440×900・390×844）: 通知を開いた形で axe の重大・深刻な違反が無く、ページが横に動かない。箱は幅 500px（390×844 では画面の幅 − 20px）で左右の中央、見出しは 30px。キーボードで出しても、焦点のある箱に輪郭が出ない", async ({
  page,
}) => {
  const pageErrors = watchPageErrors(page);
  await page.goto("/admin/signup");
  const { submit } = signupForm(page);
  const alert = inviteAlert(page);
  await expect(submit).toBeVisible();
  let now = await page.evaluate(() => Date.now());
  await page.clock.setFixedTime(now);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const label = `招待のリンクの通知（${size.width}×${size.height}）`;
    await submit.press("Enter");
    await expect(alert.box, label).toBeFocused();
    await expectFitsAndAccessible(page, label);
    // axe が終わるまで、通知が開いたままだったこと
    await expect(alert.root, label).toBeVisible();
    expect(await activeOutline(page), `${label}の箱の輪郭`).toMatchObject({
      focusVisible: true,
      style: "none",
    });
    await expectCentered(alert.box, Math.min(500, size.width - 20), `${label}の箱`);
    await expectTitle(alert.title, "30px", "12px", `${label}の見出し`);

    now += 2_000;
    await page.clock.setFixedTime(now);
    await expect(alert.root, label).toBeHidden();
  }
  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("M7-misc-40 アカウント画面（責任者。1440×900・390×844）: axe の重大・深刻な違反が無く、ページが横に動かない（メールアドレスの変更の欄をすべて出した形、再設定のポップアップと作り直しの確認を開いた形も）。1440×900 ではカードが 2 列でリンクの欄の右にコピーのボタン、390×844 ではカードが 1 列で高さ 40px の欄の下に幅いっぱいのボタン、ログイン情報のカードは本文の幅いっぱいで、管理者一覧の表の入れ物が（横に動くこの幅でだけ）焦点を受け、右の矢印のキーで横に動く（開いたまま幅を変えても、動く幅でだけ焦点を受ける）。見出しと説明の間は 4px。キーボードで焦点を当てると、コピーのボタンとリンクの欄は参照元の輪郭（#1F2933）、「リンクを作り直す」・確認の 2 つのボタン・「メールアドレスを変更」「変更する」「ログアウト」は管理画面に共通の焦点の枠、入力欄は輪郭を出さずに下線が #3F8DA5", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  await loginViaUi(page, adminOrg.ownerEmail);
  const account = accountPage(page);
  const reset = resetDialog(page);
  const linkCards = [account.applicant, account.executive, account.adminInvite];
  const emailGroup = account.credential.locator(".acc-cred-email");
  const passwordGroup = account.credential.locator(".acc-cred-pass");
  /** 管理者一覧の表の入れ物が焦点を受ける（読み上げの領域になる）か、受けない */
  const expectScrollFocusable = async (focusable: boolean, label: string) => {
    if (focusable) {
      await expect(account.adminScroll, label).toHaveAttribute("tabindex", "0");
      await expect(account.adminScroll, label).toHaveAttribute("role", "region");
    } else {
      await expect(account.adminScroll, label).not.toHaveAttribute("tabindex");
      await expect(account.adminScroll, label).not.toHaveAttribute("role");
    }
  };

  for (const size of SIZES) {
    await page.setViewportSize(size);
    const at = `${size.width}×${size.height}`;
    const narrow = size.width === 390;
    await openAccountPage(page);
    await expect(account.adminTable).toBeVisible();
    await expectFitsAndAccessible(page, `アカウント画面（${at}）`);

    // カードの列（§2.9.10）: 3 枚目はどちらの幅でも横幅いっぱい（content は本文の入れ物の余白の内側）
    const content = await rectOf(page.locator(".acc-page"));
    const [applicant, executive, adminInvite] = await Promise.all(
      linkCards.map(({ root }) => rectOf(root)),
    );
    if (!applicant || !executive || !adminInvite) throw new Error("カードが 3 枚ありません");
    expectSameSides(adminInvite, content, `管理者を追加するリンクのカード（${at}）`);
    if (narrow) {
      expectSameSides(applicant, content, `求職者用のカード（${at}）`);
      expectSameSides(executive, content, `既存スタッフ用のカード（${at}）`);
      expect(executive.top, "既存スタッフ用のカードは下").toBeGreaterThan(applicant.bottom);
    } else {
      expectNear(executive.top, applicant.top, "2 枚のカードの上端");
      expect(executive.left, "既存スタッフ用のカードは右").toBeGreaterThan(applicant.right);
      expectNear(widthOf(executive), widthOf(applicant), "2 枚のカードの幅");
    }
    expect(adminInvite.top, "3 枚目のカードは下").toBeGreaterThan(executive.bottom);

    // リンクの行: 欄の高さは 40px のまま、ボタンは右か、下に幅いっぱい
    for (const [i, { field, copy }] of linkCards.entries()) {
      const label = `${i + 1} 枚目のカード（${at}）`;
      const input = await rectOf(field);
      const button = await rectOf(copy);
      expectNear(input.bottom - input.top, 40, `${label}のリンクの欄の高さ`);
      if (narrow) {
        expect(button.top, `${label}のボタンは欄の下`).toBeGreaterThan(input.bottom);
        expectSameSides(button, input, `${label}のボタン`);
      } else {
        expect(button.left, `${label}のボタンは欄の右`).toBeGreaterThan(input.right);
        expectNear(button.top, input.top, `${label}のボタンの上端`);
      }
    }

    // 見出しの部の 6 つの見出し（見出し 1・カード 3 枚・管理者一覧・ログイン情報）と、すぐ下の説明の間（§2.9.2・§2.9.3・§2.9.5）
    const gaps = await page.locator(".acc-root").evaluate((root) =>
      [...root.querySelectorAll("h1, h2")].map((heading) => ({
        name: heading.textContent ?? "",
        gap:
          (heading.nextElementSibling?.getBoundingClientRect().top ?? Number.NaN) -
          heading.getBoundingClientRect().bottom,
      })),
    );
    expect(gaps, `見出しの部の見出し（${at}）`).toHaveLength(6);
    for (const { name, gap } of gaps) expectNear(gap, 4, `「${name}」と説明の間（${at}）`);

    // ログイン情報の 2 枚のカード（§2.9.6・§2.9.7）: 本文の幅いっぱい。2 枚目の中は横に並び、390×844 では縦に並ぶ。「ログアウト」は 2 枚の下の中央
    expectSameSides(await rectOf(account.profile), content, `お名前のカード（${at}）`);
    const credential = await rectOf(account.credential);
    expectSameSides(credential, content, `メールアドレスとパスワードのカード（${at}）`);
    const emailBox = await rectOf(emailGroup);
    const passwordBox = await rectOf(passwordGroup);
    if (narrow) {
      expect(passwordBox.top, "パスワードの組は下").toBeGreaterThan(emailBox.bottom);
      expectSameSides(passwordBox, emailBox, `パスワードの組（${at}）`);
    } else {
      expect(passwordBox.left, "パスワードの組は右").toBeGreaterThan(emailBox.right);
      expectNear(passwordBox.top, emailBox.top, "2 つの組の上端");
    }
    const logout = await rectOf(account.logout);
    expect(logout.top, `「ログアウト」はカードの下（${at}）`).toBeGreaterThan(credential.bottom);
    expectNear(
      (logout.left + logout.right) / 2,
      (content.left + content.right) / 2,
      `「ログアウト」の左右の中央（${at}）`,
    );

    // 管理者一覧の表の入れ物（§2.9.5）は、表がはみ出して横に動くときだけ焦点を受ける（11 総論 8.5）。焦点があると、右の矢印のキーで動く
    expect(
      await account.adminScroll.evaluate((el) => el.scrollWidth > el.clientWidth),
      `管理者一覧の表が入れ物からはみ出す（${at}）`,
    ).toBe(narrow);
    await expectScrollFocusable(narrow, at);
    if (narrow) {
      await expect(account.adminScroll).toHaveAccessibleName("管理者一覧");
      await expectRing(account.adminScroll, "管理者一覧の表の入れ物");
      await page.keyboard.press("ArrowRight");
      await expect
        .poll(() => account.adminScroll.evaluate((el) => el.scrollLeft), "右の矢印のキーで動く")
        .toBeGreaterThan(0);
    }

    // 焦点の見た目（§2.2.6 の表）
    for (const [i, { field, copy }] of linkCards.entries()) {
      const label = `${i + 1} 枚目のカード（${at}）`;
      await expectRing(field, `${label}のリンクの欄`, { outline: ACCOUNT_OUTLINE });
      await expectRing(copy, `${label}のコピー`, { outline: ACCOUNT_OUTLINE });
    }
    await expectRing(account.rotate, `「リンクを作り直す」（${at}）`);
    await expectFieldFocus(account.name, `お名前の欄（${at}）`);
    await expectFieldFocus(account.email, `読み取り専用のメールアドレスの欄（${at}）`);
    await account.newEmail.fill("e2e-layout@example.com");
    await account.password.fill("e2e-layout-pass-1");
    await expect(account.changeEmail).toBeVisible();
    await expectFitsAndAccessible(page, `メールアドレスの変更の欄をすべて出した形（${at}）`);
    await expectFieldFocus(account.newEmail, `新しいメールアドレスの欄（${at}）`);
    await expectFieldFocus(account.password, `パスワードの欄（${at}）`);
    await expectRing(account.changeEmail, `「メールアドレスを変更」（${at}）`);
    await expectRing(account.changePassword, `「変更する」（${at}）`);
    await expectRing(account.logout, `「ログアウト」（${at}）`, { backward: true });

    // 再設定のポップアップを開いた形（§2.9.8）
    await account.changePassword.click();
    await expect(reset.email).toBeFocused();
    await expectFitsAndAccessible(page, `アカウント画面の再設定のポップアップ（${at}）`);
    await expectCentered(
      reset.root,
      Math.min(420, size.width - 32),
      `再設定のポップアップ（${at}）`,
    );
    await page.keyboard.press("Escape");
    await expect(reset.root).toBeHidden();

    // 作り直しの確認を開いた形（§2.9.4）
    await account.rotate.click();
    await expect(account.confirm.cancel).toBeFocused();
    await expectFitsAndAccessible(page, `作り直しの確認（${at}）`);
    await expectCentered(
      account.confirm.root,
      Math.min(420, size.width - 32),
      `作り直しの確認（${at}）`,
    );
    await expectRing(account.confirm.cancel, `確認の「キャンセル」（${at}）`);
    await expectRing(account.confirm.ok, `確認の「作り直す」（${at}）`, { backward: true });
    await page.keyboard.press("Escape");
    await expect(account.confirm.root).toBeHidden();
  }

  // 開いたまま幅を変えたとき（画面を回したときなど）も、入れ物が動く幅でだけ焦点を受ける（390×844 で開いた形から）
  await page.setViewportSize(SIZES[0]);
  await expectScrollFocusable(false, "390×844 で開いて 1440×900 に広げた形");
  await page.setViewportSize(SIZES[1]);
  await expectScrollFocusable(true, "1440×900 から 390×844 に戻した形");
  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("M7-misc-40 サイドメニューの形とアカウント画面（役割 admin）: 折りたたんだ形（1440×900）と、重ねて出すメニューを開いた形（390×844）で、axe の重大・深刻な違反が無く、ページが横に動かない。利用停止の「ログアウト」にキーボードで焦点を当てると、管理画面に共通の焦点の枠が出る", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  await loginViaUi(page, adminOrg.adminEmail);

  // 折りたたみ（§2.3.4）
  await openAccountPage(page);
  await sidebar(page).getByRole("button", { name: "メニューをたたむ" }).click();
  await expect(sidebar(page).getByRole("button", { name: "メニューを広げる" })).toBeVisible();
  await expectFitsAndAccessible(page, "折りたたみのアカウント画面（1440×900）");

  // 重ねて出すメニュー（§2.3.5）
  await page.setViewportSize({ width: 390, height: 844 });
  await openAccountPage(page);
  await mobileBar(page).getByRole("button", { name: "メニューを開く" }).click();
  await expect(page.getByRole("dialog", { name: "メニュー" })).toBeVisible();
  await expect(
    mobileMenu(page).getByRole("link", { name: "アカウント", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expectFitsAndAccessible(page, "重ねて出すメニューを開いたアカウント画面（390×844）");

  // 組織の責任者を止めると、同じ画面を開き直した管理者は利用停止の表示になる（§2.7.1。動きと axe は M7-misc-32）
  setAdminSuspendedForE2e(adminOrg.ownerUid, true);
  await page.reload();
  const suspended = page.getByRole("alertdialog", { name: "利用停止中" });
  await expect(suspended).toBeVisible();
  await expectRing(
    suspended.getByRole("button", { name: "ログアウト", exact: true }),
    "利用停止の「ログアウト」（390×844）",
  );
  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("M7-misc-40 新機能のお知らせ（1440×900・390×844）: 3 つとも、axe の重大・深刻な違反が無く、ページが横に動かない。箱は幅 560px（390×844 では画面の幅 − 32px）で左右の中央。見出しは、在籍・退職の分析が 22px でリードとの間は 10px、AI 育成・定着アドバイザーと AI 採用・育成アドバイザーは 21px（390×844 では 18px）で間は 11px、リードは見出し帯の右上の丸より下。お知らせが画面より高く、「閉じる」が画面の下の縁にかかるとき、キーボードで焦点を当てると、管理画面に共通の焦点の枠が、箱の縁でも画面の縁でも切れずに出る。そこから Shift+Tab で焦点が背景の層に移ると、層の焦点の枠が画面の縁の内側に出る", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  await loginViaUi(page, adminOrg.adminEmail);
  const { layer, box, title, lead, close } = announcement(page);
  for (const size of SIZES) {
    resetAnnouncements(adminOrg.adminEmail);
    await page.setViewportSize(size);
    await page.goto("/admin");
    for (const key of ANNOUNCEMENT_ORDER) {
      const label = `お知らせ ${key}（${size.width}×${size.height}）`;
      await expectAnnouncement(page, key, label);
      await expectFitsAndAccessible(page, label);

      // 箱（§2.8.2・§2.2.4）と、見出し・リードの間（§2.8.3〜§2.8.5）
      await expectCentered(box, Math.min(560, size.width - 32), `${label}の箱`);
      const gap = (await rectOf(lead)).top - (await rectOf(title)).bottom;
      if (key === "employment_analysis") {
        await expectTitle(title, "22px", "10px", `${label}の見出し`);
        expectNear(gap, 10, `${label}の見出しとリードの間`);
      } else {
        const fontSize = size.width <= SMALL_ANNOUNCEMENT_TITLE ? "18px" : "21px";
        await expectTitle(title, fontSize, "0px", `${label}の見出し`);
        expectNear(gap, 11, `${label}の見出しとリードの間`);
        // リードの文字は、見出し帯の右上の丸に重なると 4.5:1 に届かない（§2.2.5）。丸の下端は、描いた値から求める
        const circle = await layer.locator(".ann-head").evaluate((el) => {
          const { top, height } = getComputedStyle(el, "::after");
          return el.getBoundingClientRect().top + parseFloat(top) + parseFloat(height);
        });
        expect((await rectOf(lead)).top, `${label}のリードの上端`).toBeGreaterThan(circle);
      }

      // 焦点の枠（§2.2.6）。画面の高さを縮めて、「閉じる」の下の半分を画面の外に出す（書体で変わるので、測った位置から決める）。ブラウザは、
      // 焦点を移した「閉じる」を、層の縁に合わせて動かす。枠は、「閉じる」のある箱の縁と、層の縁（画面の縁）のどちらでも切れない
      const { top, bottom } = await rectOf(close);
      await page.setViewportSize({ width: size.width, height: Math.round((top + bottom) / 2) });
      await expectRing(close, `${label}の「閉じる」`, { slack: 1 });
      await page.keyboard.press("Shift+Tab");
      await expect(layer, `${label}の背景の層`).toBeFocused();
      expect(await activeOutline(page), `${label}の背景の層の焦点の輪郭`).toEqual(
        ANNOUNCEMENT_LAYER_RING,
      );
      // 枠は層の縁の内側に描く。層は画面からはみ出さないので、枠は画面の中に出る
      const screen = await page.evaluate(() => ({
        left: 0,
        top: 0,
        right: window.innerWidth,
        bottom: window.innerHeight,
      }));
      expectInside(await rectOf(layer), screen, `${label}の背景の層`);
      await page.setViewportSize(size);
      await close.focus(); // closeAnnouncement は、焦点が「閉じる」にあることも見る
      await closeAnnouncement(page, key);
    }
  }
  expect(pageErrors, "ページの誤り").toEqual([]);
});
