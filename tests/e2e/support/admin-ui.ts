// 管理画面の E2E の共通操作（08 §3.4.3 E-10〜E-18、11-2 §5.3 M7-list-34〜52、11-3 §5.3 M7-zaiseki-31〜43・48、
// 11-4 §5.3 M7-result-21〜36、11-5 §5.3 M7-compare-35〜45、11-6 §5.3 M7-ai-38〜50、11-7 §5.3 M7-keinen-40〜47、
// 11-8 §5.3 M7-misc-28〜40）。ログインは画面から行い、Cookie の注入はしない（08 §3.4.1）
import { readFile } from "node:fs/promises";

import AxeBuilder from "@axe-core/playwright";
import {
  test as base,
  expect,
  type BrowserContext,
  type Locator,
  type Page,
  type Request,
  type Route,
} from "@playwright/test";

import { emulatorTask } from "./admin";
import { centerOf, pressLater } from "./presses";
import {
  TRAINING_CONTEXT_ITEMS,
  TRAINING_CONTEXT_KEYS,
  trainingContextLabel,
  type TrainingContext,
  type TrainingContextKey,
} from "@/lib/masters/training-context";
import type { PdfMode } from "@/lib/pdf/visibility";
import {
  ANNOUNCEMENT_OPEN_GUARD_MS,
  ANNOUNCEMENTS,
  type AnnouncementKey,
} from "@/lib/presentation/announcements";
import type { LongitudinalScreen } from "@/lib/presentation/longitudinal-view";
import { SIMILARITY_TEXTS } from "@/lib/presentation/similarity-texts";
import type { AptitudeTypeKey, SocialStyleKey } from "@/lib/scoring/types";
import type { SimilarityDto } from "@/lib/services/dto/result";

export const E2E_ADMIN_PASSWORD = "e2e-admin-pass-1234";

export interface AdminOrg {
  readonly organizationId: string;
  readonly inviteLink: string;
  readonly ownerEmail: string;
  readonly adminEmail: string;
  readonly ownerUid: string;
  readonly adminUid: string;
  readonly submitted: ReadonlyArray<{
    readonly respondentId: string;
    readonly resultId: string;
    readonly kind: "applicant" | "executive";
  }>;
}

/** seed:local と同じ構成の組織（求職者 8 人・幹部 2 人・下書き 1 人）をテストごとに作る */
export const test = base.extend<{ adminOrg: AdminOrg }>({
  // eslint-disable-next-line no-empty-pattern
  adminOrg: async ({}, use) => {
    await use(emulatorTask<AdminOrg>("seed-admin-org", E2E_ADMIN_PASSWORD));
  },
});
export { expect };

/** seed の受験者の氏名（テストテスト 01〜10。01〜08 は求職者、09・10 は既存スタッフ。02 §13.2） */
export const seedName = (index: number): string => `テストテスト ${String(index).padStart(2, "0")}`;

/** seed の n 番目（1 から）の送信済みの受験 */
export function seedExam(org: AdminOrg, index: number): AdminOrg["submitted"][number] {
  const exam = org.submitted[index - 1];
  if (!exam) throw new Error(`シードに ${index} 番目の受験がありません`);
  return exam;
}

/**
 * 再受験（11-2 §5 の前置き。前回の候補を付けて登録・送信し、前回とつながる）。index を前回と同じにすると氏名・電話番号も同じになる。
 * 再受験は既存スタッフ扱い（Q-33）なので、オーナー以外の一覧には出ない
 */
export function addReexam(
  org: { readonly organizationId: string },
  previousResultId: string,
  index: number,
): { readonly resultId: string; readonly respondentId: string } {
  return emulatorTask("add-reexam", org.organizationId, previousResultId, String(index));
}

/**
 * 再受験（addReexam と同じく、前回の候補を付けて登録・送信し、前回とつながる。既存スタッフ扱い）で、性格特性の先頭 3 項目（コミュニケーション
 * 力・協力性・適応力）がどれも前回から 3 以上変わる回答（固定シードの乱数回答から探す）と、氏名 name の受験を送信する（11-6 の
 * M7-ai-41。経年比較のスタブの根拠が入力文のスコアの最初の 3 行なので、レポートの良い変化・注意したい変化に行が出る。M7-ai-42・44・50
 * も、同じ氏名の 2 回の受験に使う）。番号は 51（職業コード 7。責任者でない）。直接は書かない
 */
export function addReexamChanged(
  org: { readonly organizationId: string },
  previousResultId: string,
  name: string,
): { readonly resultId: string; readonly respondentId: string } {
  return emulatorTask("add-reexam-changed", org.organizationId, previousResultId, name);
}

/** 受験日を days 日前にする（M7-list-37、M7-keinen-44・46・47、M7-ai-41 の 1 年経過の帯から作り直すレポート。E2E に限った直接書き込み） */
export function backdateResult(resultId: string, days = 400): void {
  emulatorTask("backdate-result", resultId, String(days));
}

/**
 * 経年比較の手動の組み合わせ（11-7 §3.5.3）: 2 つの受験のうち送信日時の新しい側の前回を古い側にする（viewedResultId は結果詳細で開いて
 * いる側）。アプリと同じリポジトリの関数（組み合わせのトランザクション）でオーナーとして書く（直接は書かない）。前回が既存スタッフの
 * 求職者の受験（11-7 §2.3 の状態 1。M7-keinen-43・47）を作る
 */
export function linkPrevious(org: AdminOrg, viewedResultId: string, otherResultId: string): void {
  emulatorTask("link-previous", org.organizationId, org.ownerUid, viewedResultId, otherResultId);
}

export interface ManyRowsOrg {
  readonly organizationId: string;
  readonly ownerEmail: string;
  /** 送信の順（テストテスト 101 から） */
  readonly resultIds: readonly string[];
}

/** 101 行以上の組織（オーナーと求職者 count 人。氏名はテストテスト 101〜。M7-list-38・46・50） */
export function seedManyRows(count = 105): ManyRowsOrg {
  return emulatorTask<ManyRowsOrg>("seed-many-rows", E2E_ADMIN_PASSWORD, String(count));
}

/** 指定の適性タイプになる受験を 1 件送信する（求職者・チームなし・テストテスト 50。M7-zaiseki-31 のチームが 1 種類の組織） */
export function submitType(
  organizationId: string,
  aptitudeType: AptitudeTypeKey,
): { readonly resultId: string; readonly respondentId: string } {
  return emulatorTask("submit-type", organizationId, aptitudeType);
}

/**
 * 指定の氏名の受験を 1 件送信する（求職者・チームなし・職業コード 7「事務スタッフ」で責任者でない・固定シードの乱数回答）。
 * M7-ai-42 は氏名を __INVALID_JSON__ にして、スタブの不正な JSON（07 §5.4、D07-24）で採用向けの生成を失敗させる
 */
export function submitNamed(
  organizationId: string,
  name: string,
): { readonly resultId: string; readonly respondentId: string } {
  return emulatorTask("submit-named", organizationId, name);
}

/**
 * AI 解説（kind。既定は採用向け）を、別の画面で生成を始めた状態（start）か、その生成が失敗した状態（fail。reason は失敗の理由）に
 * する（11-6 §2.3.5 の「開いたときに generating」。アプリと同じリポジトリの関数でオーナーとして書く。直接は書かない）。経年比較では、
 * 11-7 の M7-keinen-43 の表示制限と作成中の読み上げ・読み直しと、11-6 の M7-ai-42 の読み直しの打ち切り・開いたときの失敗に使う
 * （生成の開始は前回の一致を確かめない形で呼ぶ。11-6 §3.7.9）
 */
export function aiGenerationElsewhere(
  org: AdminOrg,
  resultId: string,
  step: "start" | "fail",
  reason = "",
  kind: AiKind = "recruitment",
): void {
  emulatorTask("ai-generation", step, org.organizationId, org.ownerUid, resultId, reason, kind);
}

/** 受験が 0 件の組織（組織・オーナー・管理者だけ。M7-list-47） */
export function seedEmptyOrg(): {
  readonly organizationId: string;
  readonly ownerEmail: string;
  readonly adminEmail: string;
} {
  return emulatorTask("seed-empty-org", E2E_ADMIN_PASSWORD);
}

/**
 * 管理者 uid を利用停止にする（isSuspended が真）か、停止を解く（偽）。運用のスクリプトの --suspend と同じ setAdminSuspended（Auth の
 * 無効化・ログインの失効・adminUsers の文書・監査ログ）を呼ぶ（直接は書かない）。責任者（AdminOrg.ownerUid）を止めると、組織の有効な
 * 責任者が全員停止になり、同じ組織の管理者は利用停止の表示になる。止めた責任者はログインできない（11-8 §2.7.1・§2.7.3・§5.5。M7-misc-32）
 */
export function setAdminSuspendedForE2e(uid: string, isSuspended: boolean): void {
  emulatorTask("set-admin-suspended", uid, String(isSuspended));
}

/**
 * 結果 resultId の印刷用ページの path（クエリを含む。ログインせずにトークンで開く。07 §9.4、11-5 §3.5）。トークンは責任者
 * （org.ownerUid）・比較組織なし・画面の状態は既定で、アプリと同じ鍵で作る。有効は 120 秒なので、開く直前に作る。トークンを含むので、
 * ログに出さない
 */
export function printPagePathForE2e(org: AdminOrg, resultId: string, mode: PdfMode): string {
  return emulatorTask<{ path: string }>(
    "issue-pdf-token",
    org.organizationId,
    resultId,
    org.ownerUid,
    mode,
  ).path;
}

/** M-01 から画面でログインし、/admin（または next）に着くまで待つ。login-events の呼び出し回数を返す */
export async function loginViaUi(
  page: Page,
  email: string,
  password = E2E_ADMIN_PASSWORD,
): Promise<{ loginEvents: number }> {
  let loginEvents = 0;
  const listener = (req: { url(): string; method(): string }) => {
    if (
      req.method() === "POST" &&
      new URL(req.url()).pathname === "/api/v1/admin/me/login-events"
    ) {
      loginEvents += 1;
    }
  };
  page.on("request", listener);
  await page.goto("/admin/login");
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード", { exact: true }).fill(password);
  await page.getByRole("button", { name: "ログイン", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/admin");
  await expect(page.getByRole("heading", { level: 1, name: "回答一覧" })).toBeVisible();
  page.off("request", listener);
  return { loginEvents };
}

/**
 * アカウント画面の「ログアウト」で M-01 に戻る。アカウント画面でないときは、先にサイドメニューの「アカウント」で移る（アプリの中の
 * 移動。サイドメニューが見える幅で使う）。共通ヘッダーは PR-7.13a で無くなった。ログアウトはアカウント画面の下と利用停止の表示だけ
 * （11-8 §2.5）
 */
export async function logoutViaAccount(page: Page): Promise<void> {
  if (new URL(page.url()).pathname !== "/admin/account") {
    await page
      .getByRole("navigation", { name: "メインメニュー" })
      .getByRole("link", { name: "アカウント" })
      .click();
    await page.waitForURL((url) => url.pathname === "/admin/account");
  }
  await page.getByRole("main").getByRole("button", { name: "ログアウト" }).click();
  await page.waitForURL((url) => url.pathname === "/admin/login");
}

/**
 * email に最後に送った再設定のメールの、リンク（oobLink）とそのコード（oobCode）。メールは送られず Auth Emulator に溜まるので、Emulator の
 * REST から取り出す（11-8 §5.3 M7-misc-37・38、11-2 §5.3 M7-list-46）
 */
async function lastResetMail(
  email: string,
): Promise<{ readonly oobCode: string; readonly oobLink: string }> {
  const host = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
  const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-tekisei";
  const res = await fetch(`http://${host}/emulator/v1/projects/${project}/oobCodes`);
  const { oobCodes } = (await res.json()) as {
    oobCodes: Array<{ email: string; requestType: string; oobCode: string; oobLink: string }>;
  };
  const mail = oobCodes
    .filter((c) => c.email === email && c.requestType === "PASSWORD_RESET")
    .at(-1);
  if (!mail) throw new Error(`${email} に送ったパスワード設定用のリンクがありません`);
  return mail;
}

/** email に最後に送った再設定のメールのリンクのコード（アプリの新しいパスワードの画面を開く。newPasswordPath） */
export async function passwordResetCode(email: string): Promise<string> {
  return (await lastResetMail(email)).oobCode;
}

/**
 * email に最後に送った再設定のメールのリンクそのもの。開くのは Auth Emulator の画面で、&newPassword=… を付けて開くと、そのパスワードに変えて、
 * 戻り先（リンクの continueUrl）へ移る（今の本番の、Firebase の画面で決める形の代わり。11-8 §2.13.2）
 */
export async function passwordResetLink(email: string): Promise<string> {
  return (await lastResetMail(email)).oobLink;
}

// ---- ページの誤りと、ブラウザが送る要求の見張り・止め

/**
 * ページで捕まらなかった例外を集める（返す配列に入る）。サーバの描画とブラウザの最初の描画の食い違い（水和の食い違い）のうち、文字の違い
 * などは React が知らせるのでここに入る。属性の違いは、build した画面では知らされないので入らない（単体の HTML のテストが見る）
 */
export function watchPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/** 条件に合う要求を、送った順に集める（返す配列に、ブラウザが送り出す時に入る。holdPath などで止めている要求も入る） */
export function watchRequests(page: Page, matches: (request: Request) => boolean): Request[] {
  const requests: Request[] = [];
  page.on("request", (request) => {
    if (matches(request)) requests.push(request);
  });
  return requests;
}

/** 要求のパス（クエリを除く） */
export const pathOf = (request: Request): string => new URL(request.url()).pathname;

/** URL のファイルの名前（パスの最後） */
export const fileNameOf = (url: URL): string => url.pathname.split("/").at(-1) ?? "";

/** ページの CSS にある書体の名前（読み込み済みでないものも入る。重なりを除く） */
export const fontFamiliesOf = (page: Page): Promise<string[]> =>
  page.evaluate(() => [
    ...new Set(Array.from(document.fonts, (face) => face.family.replace(/["']/g, ""))),
  ]);

/** Firebase Auth の API（signInWithPassword・sendOobCode・resetPassword など）の name への要求のパスか */
export const isAuthApi = (path: string, name: string): boolean =>
  path.endsWith(`/accounts:${name}`);

/**
 * match のパスへの要求を、送り出さずに止める（応答を待つ間の形を確かめるため）。返す関数は、要求が 1 つ以上止まるのを待ってから放し、止めて
 * いた要求をそのまま送る（then が abort なら、通信の失敗にする）。放したあとの要求は止めない
 */
export async function holdPath(
  page: Page,
  match: (path: string) => boolean,
  then: "continue" | "abort" = "continue",
): Promise<() => Promise<void>> {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  let held = 0;
  let released = false;
  await page.route(
    (url) => match(url.pathname),
    async (route) => {
      if (released) return route.fallback();
      held += 1;
      await gate;
      return then === "abort" ? route.abort() : route.continue();
    },
  );
  return async () => {
    await expect.poll(() => held, "止める要求が来る").toBeGreaterThan(0);
    released = true;
    open();
  };
}

/**
 * path への次の 1 回の要求だけを handle で扱い（決めた応答を返す、サーバへ届けて応答を捨てる、など）、そのあとの要求はそのまま通す
 * （同じ要求に合うほかの route があれば、それに渡す）。
 * route は外さずに、テストの終わりまで置いたままにする。1 回だけの route（times: 1）や unroute で route が 1 つも無くなると、Playwright は
 * 要求の横取りを切る。その切り替えと、画面が続けて出す要求（失敗のあとの読み直しなど）が重なると、その要求が応答も失敗も返らないまま
 * 止まること（Playwright 1.63 が入れる Chromium 153 の誤り）と、Playwright が request・response を知らせないことがある。どちらも横取りを
 * 使うテストだけのことで、使う人のブラウザでは起きない
 */
export async function routeOnce(
  page: Page,
  path: string,
  handle: (route: Route) => Promise<void>,
): Promise<void> {
  let handled = false;
  await page.route(`**${path}`, (route) => {
    if (handled) return route.fallback();
    handled = true;
    return handle(route);
  });
}

/**
 * 送信中のボタン submit が押せない形（aria-disabled）になっていることを見てから、欄 field の Enter とボタンで、もう一度ずつ押す（二重に
 * 送っていないことは、呼ぶ側が要求の数で見る）
 */
export async function pressAgainWhileBusy(submit: Locator, field: Locator): Promise<void> {
  await expect(submit).toHaveAttribute("aria-disabled", "true");
  await field.press("Enter");
  await submit.click({ force: true });
  await nextFrames(submit.page());
}

// ---- 認証の画面（11-8 §2.10〜§2.13。クラスは別表D）の部品と、フォームに入れて押す操作。押す操作（submitLogin・submitSignup・
// submitReset・submitNewPassword）は、画面を開いてから使い、押したあとの結果（移った先・通知・欄の色）は待たない（呼ぶ側が確かめる）

/** ログイン画面のフォーム（§2.11.2）。reveal はパスワードの表示の切り替え（§2.11.4。押すたびに名前が変わるのでクラスで引く） */
export const loginForm = (page: Page) => {
  const root = page.locator("form.auth-form");
  return {
    root,
    email: root.getByLabel("メールアドレス", { exact: true }),
    password: root.getByLabel("パスワード", { exact: true }),
    reveal: root.locator(".auth-reveal"),
    forgot: root.getByRole("button", { name: "パスワードを忘れた方はこちら", exact: true }),
    submit: root.getByRole("button", { name: "ログイン", exact: true }),
    /** 下の行のリンク */
    toSignup: root.getByRole("link", { name: "アカウント作成", exact: true }),
  };
};

/** ログイン画面のフォームに入れて「ログイン」を押す（回答一覧に着くまで待つのは loginViaUi） */
export async function submitLogin(
  page: Page,
  email: string,
  password = E2E_ADMIN_PASSWORD,
): Promise<void> {
  const form = loginForm(page);
  await form.email.fill(email);
  await form.password.fill(password);
  await form.submit.click();
}

/** 管理者追加の登録のフォーム（§2.12.2）。password と reveal は、メールアドレスの欄に文字があるときだけある */
export const signupForm = (page: Page) => {
  const root = page.locator("form.auth-form--signup");
  return {
    root,
    name: root.getByLabel("お名前", { exact: true }),
    email: root.getByLabel("メールアドレス", { exact: true }),
    password: root.getByLabel("パスワード", { exact: true }),
    reveal: root.locator(".auth-reveal"),
    submit: root.getByRole("button", { name: "登録する", exact: true }),
    /** 下の行のリンク */
    toLogin: root.getByRole("link", { name: "ログイン", exact: true }),
  };
};

export interface SignupValues {
  readonly name: string;
  readonly email: string;
  readonly password: string;
}

let signupSeq = 0;
/** 登録に入れる見本の値。メールアドレスは呼ぶたびに違い、パスワードは seed の管理者（E2E_ADMIN_PASSWORD）と違う */
export const sampleSignup = (): SignupValues => ({
  name: "テストテスト 招待",
  email: `e2e-invited-${Date.now()}-${++signupSeq}@example.com`,
  password: "e2e-invited-pass-5678",
});

/** 管理者追加の登録のフォームに、上の欄から順に入れて「登録する」を押す */
export async function submitSignup(page: Page, values: SignupValues): Promise<void> {
  const form = signupForm(page);
  await form.name.fill(values.name);
  await form.email.fill(values.email);
  await form.password.fill(values.password);
  await form.submit.click();
}

/** 招待のリンクが使えないときの通知（§2.12.4 の SweetAlert）。dialog 要素は閉じている間もある（閉じたことは root の toBeHidden で見る） */
export const inviteAlert = (page: Page) => {
  const root = page.locator("dialog.swal-layer");
  return {
    root,
    /** 開いている間に焦点を受ける箱 */
    box: root.locator(".swal-modal"),
    icon: root.locator(".swal-icon-warning"),
    title: root.locator(".swal-title"),
    text: root.locator(".swal-content"),
  };
};

/**
 * 招待のリンクが使えないときの通知が開いている（§2.12.4）: 見出しと、改行 1 つの 2 行の本文が名前と説明に結ばれ、警告の印があり、焦点は
 * 箱で、ページは縦に動かない。時計を止めていなければ約 2 秒で閉じるので、出したらすぐに呼ぶ
 */
export async function expectInviteAlert(page: Page, label: string): Promise<void> {
  const { box, icon, text } = inviteAlert(page);
  const dialog = page.getByRole("alertdialog", { name: "エラー", exact: true });
  await expect(dialog, label).toBeVisible();
  await expect(dialog, label).toHaveAccessibleDescription(
    "招待リンクが間違っております。 再度リンクをお確かめください。",
  );
  expect(await text.innerText(), label).toBe(
    "招待リンクが間違っております。\n再度リンクをお確かめください。",
  );
  await expect(icon, label).toBeVisible();
  await expect(box, label).toBeFocused();
  await expect(page.locator("body"), label).toHaveCSS("overflow-y", "hidden");
}

/**
 * パスワード再設定のポップアップ（§2.13.1。ログイン画面の「パスワードを忘れた方はこちら」と、アカウント画面の「変更する」が開く）。dialog
 * 要素は閉じている間もあり、中身は開いている間だけある。email と send は入力の形だけ、sent は送信のあとの形だけにある
 */
export const resetDialog = (page: Page) => {
  const root = page.locator("dialog.pwr-dialog");
  return {
    root,
    title: root.getByRole("heading", { level: 2 }),
    email: root.getByLabel("メールアドレス", { exact: true }),
    send: root.getByRole("button", { name: "送信する", exact: true }),
    sent: root.locator(".pwr-sent"),
    close: root.getByRole("button", { name: "閉じる", exact: true }),
  };
};

/** 開いている再設定のポップアップの「送信する」を押す。email を渡すと欄に入れてから押す（省くと、開いたときに入っていた値のまま） */
export async function submitReset(page: Page, email?: string): Promise<void> {
  const dialog = resetDialog(page);
  if (email !== undefined) await dialog.email.fill(email);
  await dialog.send.click();
}

/**
 * 送信のあとの形の「閉じる」を押して閉じる。「閉じる」は、いま押した「送信する」とほとんど同じ所に出るので、0.5 秒たたないうちに押すと、続けて
 * 押した分として届かない（06 §2.4）。機械の速さで変わらないように、間をあけて押す
 */
export async function closeResetSent(page: Page): Promise<void> {
  const dialog = resetDialog(page);
  await expect(dialog.sent).toBeVisible();
  await pressLater(page, await centerOf(dialog.close));
  await expect(dialog.root).toBeHidden();
}

/**
 * ログイン画面の「パスワードを忘れた方はこちら」から email に再設定のメールを送り、リンクの oobCode を返す。ログインしていないページで使う
 * （ログイン済みでログイン画面を開くと、サーバが /admin へ移すため）
 */
export async function requestResetFromLogin(page: Page, email: string): Promise<string> {
  await page.goto("/admin/login");
  const form = loginForm(page);
  await form.email.fill(email);
  await form.forgot.click();
  const dialog = resetDialog(page);
  await expect(dialog.email).toHaveValue(email);
  await submitReset(page);
  await expect(dialog.sent).toBeVisible();
  return passwordResetCode(email);
}

/** 新しいパスワードの画面（§2.13.3）のパス。アクション URL をこの画面にすると、再設定のメールのリンクがこの形になる */
export const newPasswordPath = (oobCode: string): string =>
  `/admin/password-reset?mode=resetPassword&oobCode=${encodeURIComponent(oobCode)}`;

/**
 * 新しいパスワードの画面（§2.13.3）。コードが使えるときはカード（card と、その中の password・confirm・submit）、無い・使えないときは T-23 の文
 * （invalid）と「ログイン画面へ」（toLogin）
 */
export const newPasswordForm = (page: Page) => {
  const root = page.locator(".auth-reset");
  const card = root.locator("form.auth-reset__card");
  return {
    root,
    card,
    password: card.getByLabel("新しいパスワード", { exact: true }),
    confirm: card.getByLabel("新しいパスワードを再入力", { exact: true }),
    submit: card.getByRole("button", { name: "変更する", exact: true }),
    invalid: root.getByRole("alert"),
    toLogin: root.getByRole("link", { name: "ログイン画面へ", exact: true }),
  };
};

/** 新しいパスワードの画面の 2 つの欄に入れて「変更する」を押す（confirm を省くと、2 つとも同じ値） */
export async function submitNewPassword(
  page: Page,
  password: string,
  confirm = password,
): Promise<void> {
  const form = newPasswordForm(page);
  await form.password.fill(password);
  await form.confirm.fill(confirm);
  await form.submit.click();
}

// ---- アカウント画面（11-8 §2.9。クラスは別表C）の部品

/** ログインしたページでアカウント画面を URL で開き、本文が表に出る（見出し 1 が見える）まで待つ */
export async function openAccountPage(page: Page): Promise<void> {
  await page.goto("/admin/account");
  await expect(
    page.getByRole("heading", { level: 1, name: "アカウント", exact: true }),
  ).toBeVisible();
}

/** アカウント画面の部品。パスワードの「変更する」（changePassword）が開くポップアップは resetDialog */
export const accountPage = (page: Page) => {
  const cards = page.locator(".acc-grid > .acc-card");
  /** 回答リンクのカード。field は読み取り専用のリンクの欄、copy はコピーのボタン（成功のあと 1.8 秒は名前が変わるのでクラスで引く） */
  const linkCard = (index: number) => {
    const root = cards.nth(index);
    return { root, field: root.getByRole("textbox"), copy: root.locator(".acc-btn") };
  };
  const profile = page.locator(".acc-pcard--profile");
  const credential = page.locator(".acc-pcard--cred");
  const confirm = page.locator("dialog.acc-confirm");
  return {
    /** 回答リンクのカード 3 枚と、その 1 枚ずつ（求職者用・既存スタッフ用・管理者を追加するリンク。§2.9.3・§2.9.4） */
    cards,
    applicant: linkCard(0),
    executive: linkCard(1),
    adminInvite: linkCard(2),
    /** 「リンクを作り直す」（責任者の権限だけ）と、確認のポップアップ（dialog 要素は閉じている間もある） */
    rotate: page.getByRole("button", { name: "リンクを作り直す", exact: true }),
    confirm: {
      root: confirm,
      cancel: confirm.getByRole("button", { name: "キャンセル", exact: true }),
      ok: confirm.getByRole("button", { name: "作り直す", exact: true }),
    },
    /** 管理者一覧（責任者の権限だけ。§2.9.5）の表と、横にスクロールする入れ物 */
    adminTable: page.getByTestId("admin-user-table"),
    adminScroll: page.locator(".acc-admins__scroll"),
    /** ログイン情報の 1 枚目のカードと、お名前・読み取り専用のメールアドレスの欄（§2.9.6） */
    profile,
    name: profile.getByLabel("お名前", { exact: true }),
    email: profile.getByLabel("メールアドレス", { exact: true }),
    /**
     * ログイン情報の 2 枚目のカードと、メールアドレスの変更（§2.9.7。password は newEmail に文字があるとき、changeEmail は 2 つの欄に
     * 文字があるときだけある）、パスワードの「変更する」（§2.9.8）
     */
    credential,
    newEmail: credential.getByLabel("新しいメールアドレス", { exact: true }),
    password: credential.getByLabel("パスワード", { exact: true }),
    changeEmail: credential.getByRole("button", { name: "メールアドレスを変更", exact: true }),
    changePassword: credential.getByRole("button", { name: "変更する", exact: true }),
    logout: page.getByRole("main").getByRole("button", { name: "ログアウト", exact: true }),
  };
};

// ---- 管理画面の枠（11-8 §2.1.2・§2.3。クラス名は別表A）の要素

/** サイドメニュー（標準の枠だけ。結果詳細の枠には無い。画面の幅 700px 未満では見えない） */
export const sidebar = (page: Page): Locator => page.locator(".adm-sidebar");

/** 狭い表示の上の帯（標準の枠だけ。画面の幅 700px 未満だけ見える。§2.3.5） */
export const mobileBar = (page: Page): Locator => page.locator(".adm-mobile-bar");

/** 重ねて出すメニュー（標準の枠だけ。dialog はいつも置き、中身は開いている間だけ描く。§2.3.5） */
export const mobileMenu = (page: Page): Locator => page.locator("dialog.adm-mobile-menu");

// ---- 新機能のお知らせ（11-8 §2.8。ポップアップのクラスは別表B）。テスト用の管理者は 3 つとも既読にして作る（support/emulator-task.ts）
// ので、お知らせを見るテストだけが、resetAnnouncements で未読に戻してから開く

/**
 * お知らせの出る順（§2.8.1: 在籍・退職の分析 → AI 育成・定着アドバイザー → AI 採用・育成アドバイザー）。期待の順なので、アプリの定数から
 * 作らずに書く。E2E のサーバは育成・定着の AI 解説が有効なので、未読なら 3 つとも出る
 */
export const ANNOUNCEMENT_ORDER = [
  "employment_analysis",
  "ai_training",
  "ai_recruitment",
] as const satisfies readonly AnnouncementKey[];

/**
 * 管理者 email のお知らせを 3 つとも未読に戻す（E2E に限った直接書き込み。§5.5）。dismissed は、既読のまま残すお知らせ。閉じたお知らせの既読が
 * 保存されたあと（closeAnnouncement のあとなど）に呼ぶ（送りかけの既読が、未読に戻したあとに書かれないように）
 */
export function resetAnnouncements(email: string, ...dismissed: readonly AnnouncementKey[]): void {
  emulatorTask("reset-announcements", email, ...dismissed);
}

/** お知らせ key の既読の API（POST。§3.10）のパスと、どれかのお知らせの既読の API のパスか */
export const dismissPath = (key: AnnouncementKey): string =>
  `/api/v1/admin/me/announcements/${key}/dismiss`;
export const isDismissPath = (path: string): boolean =>
  /^\/api\/v1\/admin\/me\/announcements\/[^/]+\/dismiss$/.test(path);

/** 開いているお知らせ（1 つずつ開き、閉じると要素ごと無くなる）の部品 */
export const announcement = (page: Page) => {
  const layer = page.locator("dialog.ann-layer[open]");
  return {
    /** 暗幕の層（dialog 要素。画面に収まらないときは、この層が縦に動く）と、その中の箱 */
    layer,
    box: layer.locator(".ann-box"),
    title: layer.getByRole("heading", { level: 2 }),
    /** 見出しの下のリード（§2.8.3〜§2.8.5） */
    lead: layer.locator(".ann-lead, .ann-ld"),
    /** 項目（在籍・退職の分析は番号の付いた文、ほかの 2 つはアイコンの付いた見出しと説明）と、在籍・退職の分析だけの注記 */
    items: layer.locator(".ann-e li, .ann-feat"),
    note: layer.locator(".ann-nt"),
    close: layer.getByRole("button", { name: "閉じる", exact: true }),
    /** 「閉じる」の下の注記 */
    footnote: layer.locator(".ann-footnote"),
  };
};

/** お知らせ key だけが開き（ほかに開いているポップアップは無い）、焦点が「閉じる」に来るまで待つ */
export async function expectAnnouncement(
  page: Page,
  key: AnnouncementKey,
  label: string = key,
): Promise<void> {
  const { title, close } = announcement(page);
  await expect(title, label).toHaveText(ANNOUNCEMENTS[key].titleLines.join(""));
  await expect(openDialog(page), label).toHaveCount(1);
  await expect(close, label).toBeFocused();
}

/**
 * お知らせが無い（閉じた形の dialog 要素も無い）。お知らせは、本文と一緒に、閉じた形で描かれてから開く（§2.1.2）ので、本文が見えてから呼べば、
 * まだ開いていないお知らせも見つかる
 */
export async function expectNoAnnouncement(page: Page, label: string): Promise<void> {
  await nextFrames(page);
  await expect(page.locator(".ann-layer"), label).toHaveCount(0);
}

/**
 * 「閉じる」を 1 回ずつ押すための間。「閉じる」は、お知らせが開いてから・前に押してから 0.5 秒（ANNOUNCEMENT_OPEN_GUARD_MS）たっていない操作
 * では閉じず、閉じてから同じ間は、「閉じる」のあった所を押した分が下の画面に届かない（§2.8.2。続けて押したときの守り）ので、それより少し
 * 長く待つ
 */
export const waitAnnouncementGuard = (page: Page): Promise<void> =>
  page.waitForTimeout(ANNOUNCEMENT_OPEN_GUARD_MS + 50);

/**
 * 開いているお知らせの「閉じる」を 1 回押す（既読の保存は待たない）。間をあけずに押すと、機械の速さで、閉じたり閉じなかったりするので、続けて
 * 押したときの確かめのほかは、必ずこれか closeAnnouncement で押す
 */
export async function pressAnnouncementClose(page: Page): Promise<void> {
  const { close } = announcement(page);
  await expect(close).toBeVisible();
  await waitAnnouncementGuard(page);
  await close.click();
}

/**
 * お知らせ key が開いているのを見て、「閉じる」で閉じ、既読が保存される（204）まで待つ（保存を待たずにページを読み込み直すと、送りかけの要求が
 * 取り消されて、同じお知らせがまた出る）
 */
export async function closeAnnouncement(page: Page, key: AnnouncementKey): Promise<void> {
  await expectAnnouncement(page, key);
  const [response] = await Promise.all([
    page.waitForResponse((res) => pathOf(res.request()) === dismissPath(key), { timeout: 15_000 }),
    pressAnnouncementClose(page),
  ]);
  expect(response.status(), `${key} の既読の API の応答`).toBe(204);
}

// ---- 回答一覧（11-2 §2）の要素

/** 表の行（data-testid="result-table" は旧一覧から引き継いだ目印。1 行 = 同じ人の受験をまとめた行） */
export const resultRows = (page: Page) => page.locator("[data-testid=result-table] tbody tr");

/** 氏名で行を引く（氏名のリンクの名前が一致する行） */
export const rowOf = (page: Page, name: string): Locator =>
  resultRows(page).filter({ has: page.getByRole("link", { name, exact: true }) });

/** 表示中の行の氏名（上から） */
export const rowNames = (page: Page): Promise<string[]> =>
  resultRows(page).locator(".rl-name").allTextContents();

/** 行の⋮（読み上げ名「{氏名}のその他の操作」） */
export const moreButton = (row: Locator): Locator =>
  row.getByRole("button", { name: /のその他の操作$/ });

/** 行の区分チップ（「{区分} ▾」のボタン） */
export const statusChip = (row: Locator): Locator => row.locator(".rl-chip--status");

/** 開いているメニュー（⋮メニュー・区分メニュー・リンクのメニュー。画面に 1 つだけ） */
export const popupMenu = (page: Page): Locator => page.getByRole("menu");

/** メニューの項目（右端の小さい文字を除いた名前で引く） */
export const menuItem = (page: Page, label: string): Locator =>
  popupMenu(page)
    .getByRole("menuitem")
    .filter({ has: page.locator(".rl-menu__label").getByText(label, { exact: true }) });

/** 集計カード（左から 1〜4） */
export const statCard = (page: Page, n: 1 | 2 | 3 | 4): Locator =>
  page.locator(".rl-stats > *").nth(n - 1);

/** 道具の行の部品 */
export const listTools = (page: Page) => ({
  tabs: page.getByRole("tablist", { name: "表示する受験者" }).getByRole("tab"),
  tab: (name: string) =>
    page
      .getByRole("tablist", { name: "表示する受験者" })
      .getByRole("tab")
      .filter({ hasText: new RegExp(`^${name}\\d+$`) }),
  search: page.getByRole("searchbox", { name: "氏名・電話番号で探す" }),
  team: page.getByRole("combobox", { name: "チームで絞り込む" }),
  sort: page.getByRole("combobox", { name: "並び順" }),
  count: page.locator(".rl-count"),
  clear: page.locator(".rl-count").getByRole("button", { name: "絞り込みを解除" }),
});

/**
 * 見えている通知（11-2 §2.20）。情報は role="status"、エラーは role="alert"。モーダルの dialog が開いている間はその中に出る。文だけを見る
 * toHaveText は見えない要素でも通るので、見えるものに限って引く（閉じたポップアップの中に残った通知や、CSS で隠れた通知には当たらない）
 */
export const statusToast = (page: Page): Locator =>
  page.locator(".toast[role=status]").filter({ visible: true });
export const alertToast = (page: Page): Locator =>
  page.locator(".toast[role=alert]").filter({ visible: true });

/**
 * ブラウザの時計を止める（先に page.clock.install() を呼んでおく。動かすのは page.clock.resume()）。止めている間は、管理画面をページの
 * 読み込み（goto・reload・ログアウトのあとの移動）で開かない（流し込んだ本文を表に出す処理がタイマーを使うので、読み込み中の表示のまま
 * 止まる。アプリの中の移動は止まらない）
 */
export async function pauseClock(page: Page): Promise<void> {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
}

/**
 * 出ている通知が、出した時から ms ミリ秒で消える（11-2 §2.20・11-3 §2.20）。時計を止めて（pauseClock）から通知を出し、文が出たのを見た
 * あとに呼ぶ。終わると時計を動かす。実際の時計では測らない: 通知の時間は出した時から数えるが、画面に出るのは描いたあとで、機械が混むと
 * 描くのが 100 ミリ秒より遅れることがあり（削除では一覧も描き直す）、その分だけ短く測れて、2 秒と既定の 2.2 秒を見分けられない
 */
export async function expectToastGoneAfter(page: Page, ms: number): Promise<void> {
  const toast = page.locator(".toast");
  await page.clock.runFor(ms - 50);
  await expect(toast, `${ms - 50} ミリ秒`).toHaveCount(1);
  await page.clock.runFor(50);
  await expect(toast, `${ms} ミリ秒`).toHaveCount(0);
  await page.clock.resume();
}

/** 表示中のダイアログ（閉じたダイアログの中身も DOM に残るため open のものに限る） */
export const openDialog = (page: Page) => page.locator("dialog[open]");

/** 入社日・退職日のダイアログ（11-2 §2.14。閉じるアイコンの無い dialog 要素） */
export const datesDialog = (page: Page): Locator => page.locator("dialog.rl-dates[open]");

/** 東京の今日の日付を「Y/M/D」（ゼロ埋めなし。11-2 §2.9・§2.13）と「YYYY-MM-DD」で */
export function todayInTokyo(): { readonly ymd: string; readonly iso: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const [y, m, d] = [parts.year ?? "", parts.month ?? "", parts.day ?? ""];
  return { ymd: `${y}/${m}/${d}`, iso: `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}` };
}

// ---- 組織内分類（11-3 §2.5〜§2.12。data-testid は 11-3 §3.8）の要素

/** 組織内分類の根（.ob-root。見出し行・集計カード・説明文・マップ） */
export const obRoot = (page: Page): Locator => page.locator(".ob-root");

/** 詳細パネル（dialog。分類のパネルとキャラクターのパネル） */
export const obPanel = (page: Page): Locator => page.getByTestId("ob-panel");

/** 「組織内分類とは」のポップアップ（dialog） */
export const obAbout = (page: Page): Locator => page.getByTestId("ob-about");

/** 見出し行の「組織内分類とは？」 */
export const obHelp = (page: Page): Locator =>
  page.getByRole("button", { name: "組織内分類とは？", exact: true });

/** 凡例の項目 */
export const obLegend = (page: Page, quadrant: SocialStyleKey): Locator =>
  page.getByTestId(`ob-legend-${quadrant}`);

/** 象限の箱 */
export const obQuadrant = (page: Page, quadrant: SocialStyleKey): Locator =>
  page.getByTestId(`ob-quadrant-${quadrant}`);

/** 象限の見出しのボタン */
export const obHeading = (page: Page, quadrant: SocialStyleKey): Locator =>
  obQuadrant(page, quadrant).locator(".ob-qh");

/** 象限の折りたたみのボタン */
export const obFold = (page: Page, quadrant: SocialStyleKey): Locator =>
  obQuadrant(page, quadrant).locator(".ob-fold");

/** キャラクターの枠 */
export const obCell = (page: Page, type: AptitudeTypeKey): Locator =>
  page.getByTestId(`ob-cell-${type}`);

/** 人数の要素（集計カードの数・象限のピルの数・枠の数）。親の要素から引く */
export const obCount = (scope: Locator): Locator => scope.getByTestId("ob-count");

/** 集計カードの人数とそのラベル（段数を決める見えない見本の行 .ob-widest（11-3 §2.19）にも同じ要素があるので、見えているものだけを引く） */
export const obTotal = (page: Page) => {
  const total = page.locator(".ob-now > .ob-total");
  return { count: obCount(total), label: total.locator(".l") };
};

/** 全員／在籍／退職のボタン */
export const obSeg = (page: Page, mode: "all" | "stay" | "left"): Locator =>
  page.getByTestId(`ob-seg-${mode}`);

/** チームの選択欄（チームが 2 種類以上のときだけある） */
export const obTeam = (page: Page): Locator => page.locator(".ob-team select");

// ---- 在籍・退職（11-3 §2.13〜§2.16。data-testid は 11-3 §3.8）の要素

/** 在籍・退職のタブ（an = 分析、stay = 在籍者、left = 退職者、seek = 求職者） */
export const emTab = (page: Page, tab: "an" | "stay" | "left" | "seek"): Locator =>
  page.getByTestId(`em-tab-${tab}`);

/** 在籍・退職の一覧の人の行（代表の resultId） */
export const emRow = (page: Page, resultId: string): Locator =>
  page.getByTestId(`em-row-${resultId}`);

/** 一覧の行の「変更」 */
export const emEditButton = (row: Locator): Locator =>
  row.getByRole("button", { name: "変更", exact: true });

/** 開いている変更ダイアログ（dialog.ob-edit。閉じたダイアログの要素も DOM に残るため open のものに限る） */
export const emEdit = (page: Page): Locator => page.locator("dialog.ob-edit[open]");

/** 分析の数字のカードの並び */
export const retKpi = (page: Page): Locator => page.getByTestId("ret-kpi");

/** 分析のタイプ別の表の行 */
export const retRow = (page: Page, type: AptitudeTypeKey): Locator =>
  page.getByTestId(`ret-row-${type}`);

/** 「回答一覧を開く →」 */
export const pgGo = (page: Page): Locator => page.locator(".ob-pg a.pg-go");

// ---- 結果詳細（11-4 §2。要素の id は §2.1、クラスは別表D）の要素

/** 比較の状態（#rs2 の data-comparison。11-4 §3.6） */
export type ComparisonKind = "none" | "loading" | "ready" | "empty" | "error";

/** 結果詳細の枠と見出しの塊・受験情報の 1 行・目次・新しいレイアウト */
export const resultDetail = (page: Page) => ({
  /** 画面に固定した枠 */
  frame: page.locator("#rd"),
  /** スクロールする領域 */
  scroll: page.locator("#rd .rd-scroll"),
  /** 枠の上の行の「回答一覧に戻る」 */
  back: page.locator("#rd .rd-back"),
  head: page.locator("#rd-head"),
  title: page.locator("#rd-head h1"),
  /** 比較組織のプルダウン（見えるラベルは無く、読み上げの名前「比較組織」） */
  scope: page.getByRole("combobox", { name: "比較組織" }),
  /** 1 段目の「類似分析」（後ろに小さい文字「似た結果の人を探す」が続く。押すとポップアップ similarityDialog を開く。11-4 §2.3.2） */
  similarity: page.locator("#rd-head").getByRole("button", { name: /^類似分析/ }),
  download: page.locator("#rd-head").getByRole("button", { name: "ダウンロード", exact: true }),
  /** 受験情報の 1 行 */
  meta: page.locator("#rsm"),
  tocWrap: page.locator("#rsn-wrap"),
  toc: page.getByRole("navigation", { name: "このページの目次" }),
  tocLinks: page.locator("#rsn .links a"),
  tocLink: (label: string) =>
    page.locator("#rsn .links").getByRole("link", { name: label, exact: true }),
  /** 固定の状態の「↑ 先頭へ」 */
  toTop: page.getByRole("button", { name: "ページの先頭へ戻る" }),
  /** 新しいレイアウトの根 */
  layout: page.locator("#rs2"),
});

/**
 * 比較の状態が kind になるまで待つ。開いたときと読み込み直したときの本文は、読み込み中の表示の裏で流し込まれ、表に出るまでは隠れた要素
 * として DOM にある（11-8 §2.1.2・§2.6。属性だけを見る確かめは隠れた要素にも当たる）ので、先に結果詳細の枠が見えるまで待つ
 */
export async function expectComparison(page: Page, kind: ComparisonKind): Promise<void> {
  await expect(resultDetail(page).frame).toBeVisible();
  await expect(page.locator("#rs2")).toHaveAttribute("data-comparison", kind);
}

/**
 * 結果詳細の新しいレイアウトが比較の状態 kind で描かれ、目次の処理が動き出すまで待つ。目次は、動き出すときに領域を先頭に戻す（11-4 §2.1）ので、
 * 見えた直後にスクロールすると、位置が戻されることがある。行き先の scroll-margin-top は、先頭に戻したあとに付く
 */
async function expectResultDetailReady(page: Page, kind: ComparisonKind): Promise<void> {
  await expectComparison(page, kind);
  await expect(page.locator("#rs2 #rs-ov")).toHaveAttribute("style", /scroll-margin-top/);
}

/** 結果詳細を URL で開き、操作できるまで（expectResultDetailReady）待つ（query は「?scope=organization」など） */
export async function openResultDetail(
  page: Page,
  resultId: string,
  query = "",
  kind: ComparisonKind = query === "" ? "none" : "ready",
): Promise<void> {
  await page.goto(`/admin/results/${resultId}${query}`);
  await expectResultDetailReady(page, kind);
}

/** 回答一覧の氏名 name の行の「結果を見る」で結果詳細を開き（同じページのまま移る。11-4 §2.1）、操作できるまで待つ */
export async function openResultFromList(
  page: Page,
  name: string,
  resultId: string,
): Promise<void> {
  await rowOf(page, name).getByRole("link", { name: "結果を見る" }).click();
  await page.waitForURL((url) => url.pathname === `/admin/results/${resultId}`);
  await expectResultDetailReady(page, "none");
}

/** 結果詳細の「回答一覧に戻る」で一覧に移り、別の人 name の結果詳細を開く（同じページのまま移る。操作できるまで待つ） */
export async function moveToAnotherPerson(
  page: Page,
  name: string,
  resultId: string,
): Promise<void> {
  await resultDetail(page).back.click();
  await page.waitForURL((url) => url.pathname === "/admin");
  await openResultFromList(page, name, resultId);
}

/** 新しいレイアウトのセクション（11-4 §2.1 の id） */
export const rdSection = (page: Page, id: string): Locator => page.locator(`#rs2 section#${id}`);

/** セクションの見出しの行の「たたむ」「ひらく」のボタン */
export const rdFold = (page: Page, id: string): Locator =>
  rdSection(page, id).getByRole("button", { name: "この項目を開閉" });

/** 比較なしの文言を出す 3 か所（概要の組織内のポジション・概要の組織との合致度・組織との相性の凡例。11-4 §2.6） */
export const noComparisonPlaces = (page: Page): Locator[] => [
  page.locator("#rs-hero .pos .empty"),
  page.locator("#rs-gat .empty"),
  page.locator("#rs-fitc .fitlg .empty"),
];

/** 16の特性の並び替えのボタン（点数の高い順・平均との差・項目順） */
export const traitSortButtons = (page: Page): Locator => page.locator("#rs-trc .seg button");

/** 16の特性の項目の説明のボタン（項目順の 16 個） */
export const traitHelpButton = (page: Page, label: string): Locator =>
  page.locator("#rs-trc .sk-b").getByRole("button", { name: label, exact: true });

/** 16の特性の一覧の行の特性名（上から。札「最も高い」「最も低い」を除く） */
export const traitRowNames = (page: Page): Promise<string[]> =>
  page.locator("#rs-trc .tr .n").evaluateAll((cells) =>
    cells.map((cell) =>
      Array.from(cell.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent ?? "")
        .join("")
        .trim(),
    ),
  );

/** 概要の「ほかの特性が高い場合を見る」「ほかの特性が低い場合を見る」のボタン（全角空白と全角の「＞」まで文言。11-4 §2.7.5） */
export const moreTraitsButton = (page: Page, side: "high" | "low"): Locator =>
  page.getByRole("button", {
    name: `ほかの特性が${side === "high" ? "高" : "低"}い場合を見る\u3000＞`,
    exact: true,
  });

/** 開いている「ほかの特性が高い／低い場合」のポップアップ（dialog.rd-pop。閉じたポップアップの要素も DOM に残る） */
export const rdPopup = (page: Page): Locator => page.locator("dialog.rd-pop[open]");

/** 育て方の 2 列 #rs-learn と第二候補 #rs-ln2（11-4 §2.13。要素の id は §2.1、クラスは別表D の 12） */
export const rdLearn = (page: Page) => ({
  root: page.locator("#rs-learn"),
  /** 左のカード（育成タイプ・優位感覚・絵・小さいレーダー・資質の割合。1440px ではスクロールする領域の上端から 72px に留まる） */
  left: page.locator("#rs-learn > .card").first(),
  /** 右のカード（関わり方の囲みと 12 項目。第二候補はこの最後に足す） */
  right: page.locator("#rs-learn > .card").nth(1),
  /** 第二候補のボタン（出していないときは「第二候補を見る」、出しているときは「第二候補を閉じる」） */
  secondButton: page.locator("#rs-learn .more"),
  /** 第二候補（出しているときだけある） */
  second: page.locator("#rs-ln2"),
  /** 資質の割合の行（値の大きい順） */
  shareRows: page.locator("#rs-learn .lt > div"),
});

/** 接し方の 2 列 #rs-ss1・関わり方のコツ #rs-how・タイプ別の接し方 #rs-mine（11-4 §2.14。別表D の 13） */
export const rdStyle = (page: Page) => ({
  root: page.locator("#rs-ss1"),
  left: page.locator("#rs-ss1 > .card").first(),
  right: page.locator("#rs-ss1 > .card").nth(1),
  /** 4 区分の表のマス（左上・右上・左下・右下） */
  quadCells: page.locator("#rs-ss1 .quad > div"),
  how: page.locator("#rs-how"),
  /** 関わり方のコツのカード（見分け方・褒め方・効果的な対応・声かけ例） */
  howCards: page.locator("#rs-how .how > .card"),
  mine: page.locator("#rs-mine"),
  /** タイプ別の接し方のタブ（見ている人のスタイル。ドライビング・エクスプレッシブ・エミアブル・アナリティカル） */
  tabs: page.locator("#rs-mine .tabs button"),
  tab: (label: string) =>
    page.locator("#rs-mine .tabs").getByRole("button", { name: label, exact: true }),
});

/** .ob-root の輪郭（参照元の ob-map の焦点の指定。#1F2933 の 2px を 2px 外側） */
export const OB_ROOT_OUTLINE = {
  focusVisible: true,
  style: "solid",
  color: "rgb(31, 41, 51)",
  width: "2px",
  offset: "2px",
} as const;

// ---- AI 解説の領域（11-6 §2.1〜§2.5。結果詳細の #ai。クラスは別表C）の要素

/**
 * AI 解説の種類（タブとパネル。採用向け・育成・定着・経年比較の 3 つ。表示上の役職が責任者の受験は経年比較だけ。11-6 §2.2。経年比較の
 * パネルの中身は 11-7 の画面で、部品は longitudinal）
 */
export type AiKind = "recruitment" | "training" | "longitudinal";

/** 生成ボタンのある種類（採用向けと育成・定着） */
export type AiStartKind = "recruitment" | "training";

/**
 * AI 解説の領域の部品（タブ・パネル・生成ボタン・生成中・失敗の枠・採用向けと育成・定着の表示・育成・定着の 8 項目）。出せるタブの
 * パネルをすべて描く（選んでいないパネルは hidden。11-6 §2.1）ので、生成中と失敗の枠を種類で限るときは loadingIn・failIn を使う
 */
export const aiArea = (page: Page) => ({
  /** 領域（section#ai。読み上げの名前「AI解説」） */
  root: page.locator("#ai"),
  /** タブの行（role="tablist"。読み上げの名前「AI解説の種類」） */
  tablist: page.getByRole("tablist", { name: "AI解説の種類" }),
  tabs: page.getByRole("tablist", { name: "AI解説の種類" }).getByRole("tab"),
  tab: (kind: AiKind) => page.locator(`#ai-tab-${kind}`),
  /** パネル（role="tabpanel"。data-status は種類の状態） */
  panel: (kind: AiKind) => page.locator(`#ai-panel-${kind}`),
  /** 生成ボタン（「採用向けAI解説を生成」「育成・定着AI解説を生成」） */
  genButton: (kind: AiStartKind) =>
    page.locator(`#ai-panel-${kind}`).getByRole("button", {
      name: kind === "recruitment" ? "採用向けAI解説を生成" : "育成・定着AI解説を生成",
      exact: true,
    }),
  /** 生成中（.ai-loading。読み上げは中の role="status"） */
  loading: page.locator("#ai .ai-loading"),
  /** 失敗の枠（.ai-fail。role="alert"） */
  fail: page.locator("#ai .ai-fail"),
  /** 種類のパネルの中の生成中と失敗の枠 */
  loadingIn: (kind: AiStartKind) => page.locator(`#ai-panel-${kind} .ai-loading`),
  failIn: (kind: AiStartKind) => page.locator(`#ai-panel-${kind} .ai-fail`),
  /** 採用向けの表示（.ai-rec） */
  view: page.locator("#ai .ai-rec"),
  /** 育成・定着の表示（.ai-ik） */
  trainingView: page.locator("#ai .ai-ik"),
  /** 育成・定着の「現場の状況を入力（8項目）」の箱（.ai-ctx） */
  ctx: page.locator("#ai-panel-training .ai-ctx"),
  /** 8 項目の選択欄（select#ai-ctx-{キー}） */
  select: (key: TrainingContextKey) => page.locator(`#ai-ctx-${key}`),
  /** 8 項目の選択欄（画面の並び。TRAINING_CONTEXT_KEYS の順） */
  selects: page.locator("#ai-panel-training .ai-ctx select"),
});

/**
 * 育成・定着の 8 項目の見本（コード。11-6 §3.4 の要求の例と同じ値）。M7-ai-39・42・50 と E-21 が選んで送る
 */
export const TRAINING_CONTEXT_SAMPLE: TrainingContext = Object.freeze({
  tenure: "year_2",
  evaluation: "meets",
  expectedRole: "trainer",
  recentState: "low_energy",
  relationship: "specific_mismatch",
  wish: "skill_up",
  changeSinceJoining: "unchanged",
  concern: "few_reports",
});

/**
 * 育成・定着の 8 項目を、ラベルで引いた選択欄（label の for で結び付いたもの）で、マスタの表示名の選択肢を選ぶ（context に無い
 * キーは触らない）。値はコードで受け、選ぶのは表示名（11-6 §2.5.3）
 */
export async function selectTrainingContext(
  page: Page,
  context: Partial<TrainingContext>,
): Promise<void> {
  const panel = page.locator("#ai-panel-training");
  for (const key of TRAINING_CONTEXT_KEYS) {
    const code = context[key];
    if (code === undefined) continue;
    await panel
      .getByLabel(TRAINING_CONTEXT_ITEMS[key].label, { exact: true })
      .selectOption({ label: trainingContextLabel(key, code) });
  }
}

/** AI 解説の API のパス（11-6 §3.4） */
const aiPath = (resultId: string, kind: AiKind): string =>
  `/api/v1/admin/results/${resultId}/ai-analysis/${kind}`;

/** 生成の要求（POST …/ai-analysis/{kind}。既定は採用向け）を数える（返す配列に出た要求の URL が入る） */
export function watchAiPosts(page: Page, resultId: string, kind: AiKind = "recruitment"): string[] {
  const posts: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && new URL(req.url()).pathname === aiPath(resultId, kind)) {
      posts.push(req.url());
    }
  });
  return posts;
}

/** 次の生成の要求（POST …/ai-analysis/{kind}）。本文は postDataJSON() で読む */
export const nextAiPost = (page: Page, resultId: string, kind: AiKind): Promise<Request> =>
  page.waitForRequest(
    (req) => req.method() === "POST" && new URL(req.url()).pathname === aiPath(resultId, kind),
  );

/** 状態の読み直し（GET …/ai-analysis/{kind}。既定は採用向け）を数える（返す配列に、出た要求の時刻（ミリ秒）が入る） */
export function watchAiGets(page: Page, resultId: string, kind: AiKind = "recruitment"): number[] {
  const gets: number[] = [];
  page.on("request", (req) => {
    if (req.method() === "GET" && new URL(req.url()).pathname === aiPath(resultId, kind)) {
      gets.push(Date.now());
    }
  });
  return gets;
}

/**
 * 生成の要求（既定は採用向け）を止める（生成中の表示を確かめるため）。返す関数で放すと、要求はそのままサーバへ送られる
 */
export async function holdAiPost(
  page: Page,
  resultId: string,
  kind: AiKind = "recruitment",
): Promise<() => void> {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**${aiPath(resultId, kind)}`, async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  return release;
}

// ---- 経年比較のタブ（11-7 §2。クラスは別表A と 11-6 別表C の C.6）と 1 年経過の帯（§2.9）の要素

/**
 * 経年比較のタブのパネルの部品（11-7 §2.5〜§2.11）と 1 年経過の帯（§2.9）、11-6 の作成中とレポート（11-6 §2.6.6・§2.6.7。クラスは
 * 別表C の C.6）。パネルの根 .kh の data-screen は描いた状態（11-7 §2.4 の decideLongitudinalScreen の値。待ち合わせは
 * expectLongitudinalScreen）。見えない通知の領域（role="status"）はタブの中で 1 つだけ（§2.14。作成中のカードの role="status" と、
 * レポートの数値の読み上げ用の見えない文字 span.sr は通知の領域ではない）。画面が切り替わったときに焦点を移す見出しは tabIndex -1 の
 * h2（ロック画面のぼかした見本の見出しには付かない。作成中のカードの見出し、レポートの見出し帯の headline、表示制限の見出しにも付く）
 */
export const longitudinal = (page: Page) => {
  const root = page.locator("#ai-panel-longitudinal .kh");
  return {
    root,
    /** 見えない通知の領域（.sr。role="status"） */
    live: root.locator(".sr[role=status]"),
    /** 画面が切り替わったときに焦点を移す見出し（h2。tabIndex -1） */
    heading: root.locator('h2[tabindex="-1"]'),
    /** ロック画面の中央の箱とぼかした見本（§2.7） */
    lockBox: root.locator(".lock-box"),
    lockPreview: root.locator(".lock-prev"),
    /** 専用リンク画面の再受験リンクの欄（読み取り専用の #kh-url）とコピーのボタン（§2.8） */
    url: root.locator("#kh-url"),
    copy: root.locator(".copy-row .copy"),
    /** 組み合わせ画面の検索欄（#kh-find）・候補の一覧（radiogroup）・候補の行・確認の枠・決定のボタン（§2.10） */
    find: root.locator("#kh-find"),
    list: root.locator(".pk-list"),
    rows: root.locator(".pk-row"),
    confirm: root.locator(".pk-cf"),
    decide: root.locator(".pk-list ~ .cta"),
    /** 受験回の切り替え（role="group"）とその回のボタン（§2.6.1） */
    switcher: root.locator(".exsw"),
    exams: root.locator(".exsw .ex"),
    /** この後に新しい受験があるときの帯（§2.6.3） */
    noteBar: root.locator(".note-bar"),
    /** 確認画面の「✦ 経年比較レポートを作成する」（「✦ 」は読み上げない。§2.11.1） */
    generate: root.getByRole("button", { name: "経年比較レポートを作成する", exact: true }),
    /** 確認画面のエラーの枠（11-6 §2.6.4 の失敗の文）と、組み合わせ画面の決定の失敗の文（.err。role="alert"） */
    error: root.locator(".err"),
    /** 11-6 の作成中のカード（.card.gen。11-6 §2.6.6） */
    generating: root.locator(".card.gen"),
    /** 11-6 のレポートの根（.rp。11-6 §2.6.7）と、スコア比較の切り替えのボタン（.tgl）と入れ物（#kh-cmp） */
    report: root.locator(".rp"),
    toggle: root.locator(".rp .tgl"),
    compare: root.locator("#kh-cmp"),
    /** 1 年経過の帯（結果詳細の枠の上の行の右）とそのボタン（§2.9） */
    band: page.locator("#rd .rd-band"),
    bandButton: page.locator("#rd .rd-band-b"),
  };
};

/** 経年比較のタブのパネルが screen の状態で描かれるまで待つ */
export async function expectLongitudinalScreen(
  page: Page,
  screen: LongitudinalScreen,
  label?: string,
): Promise<void> {
  await expect(longitudinal(page).root, label).toHaveAttribute("data-screen", screen);
}

// ---- 類似分析（11-5 §2.3。ポップアップのクラスは別表A）

/** 類似分析の API（GET /api/v1/admin/results/{resultId}/similarity。11-5 §3.3）のパスか */
export const isSimilarityPath = (path: string): boolean =>
  /^\/api\/v1\/admin\/results\/[^/]+\/similarity$/.test(path);

/**
 * 類似分析のポップアップ（dialog.sim-layer）の部品。dialog 要素は閉じている間も DOM に残る（中身は開いている間だけ描く。11-5 §3.9）ので、
 * 開いているもの（[open]）に限る。ヘッダー・説明の枠・操作の帯・注記は、読み込み中・失敗・0 人でもある。2 人の比較（左の枠）と一覧（右の枠）は、
 * 比べる相手がいるときだけある（§2.3.11）
 */
export const similarityDialog = (page: Page) => {
  const layer = page.locator("dialog.sim-layer[open]");
  return {
    /** 開いているポップアップ（背景の層の dialog 要素）と、その本体 */
    layer,
    dialog: layer.locator(".sim-dialog"),
    /** ヘッダーの「×」（読み上げの名前「閉じる」）・小見出し・題・説明 */
    close: layer.getByRole("button", { name: "閉じる", exact: true }),
    eyebrow: layer.locator(".hero .eyebrow"),
    title: layer.locator(".hero h2.title"),
    lead: layer.locator(".hero p:not(.eyebrow)"),
    /** 説明の枠「類似分析とは」の見出しと箇条書き */
    howtoHeading: layer.locator(".howto h3"),
    howtoItems: layer.locator(".howto li"),
    /** 操作の帯の、数の入力「表示する人数」と、チェックボックス「一覧の人を全員うすく重ねる」 */
    topN: layer.getByLabel("表示する人数", { exact: true }),
    showAll: layer.getByLabel("一覧の人を全員うすく重ねる", { exact: true }),
    /** 本体の白い枠（読み込み中・失敗・0 人は 1 つ、2 人の比較と一覧があるときは左右の 2 つ）と、本体の下の注記 */
    body: layer.locator(".panel"),
    note: layer.locator(".wrap > .note"),
    /** 左の枠の、2 人の行の氏名（本人・相手）と、類似度のカードの輪の中の「{類似度}%」・段階の帯・大きい文・説明 */
    pairNames: layer.locator(".pairline .who"),
    percent: layer.locator(".simcard .rnum .v"),
    badge: layer.locator(".simcard .slv"),
    headline: layer.locator(".simcard .shead"),
    description: layer.locator(".simcard .sdesc"),
    /** 大きいレーダーの、本人・相手の多角形と、うすく重ねた人の線、軸の名前の下の相手の値（項目順の 16 個） */
    subjectShape: layer.locator("svg.radar .shape-a"),
    partnerShape: layer.locator("svg.radar .shape-b"),
    backgroundLines: layer.locator("svg.radar .shape-bg"),
    partnerValues: layer.locator("svg.radar .aval.b"),
    /** 類似度ゲージの目盛の数字と、類似の境目の数の入力（高・中） */
    ticks: layer.locator(".glab .tk"),
    highMin: layer.getByLabel(/^類似 高/),
    midMin: layer.getByLabel(/^類似 中/),
    /** スキル別の一致の、段階ごとの件数（高・中・低）・一致の境目の数の入力（高・中）・チップ（項目順の 16 個） */
    counts: layer.locator(".sk-sum span"),
    matchHigh: layer.getByLabel(/^一致 高/),
    matchMid: layer.getByLabel(/^一致 中/),
    chips: layer.locator(".sk-grid .chip"),
    /**
     * 右の枠「類似が高い順」と、一覧の人数・ボタン（1 位から。選んでいる人は aria-pressed="true"）・ボタンの中の氏名・類似度（「{類似度}%」の
     * 下に「類似度」の文字が続く）・段階の札
     */
    side: layer.locator(".side"),
    people: layer.locator(".side .listhead span"),
    rows: layer.locator("ol.rank button"),
    names: layer.locator("ol.rank .nm2 .n"),
    percents: layer.locator("ol.rank .pc"),
    rowBadges: layer.locator("ol.rank .zbadge"),
  };
};

/**
 * 見出しの「類似分析」を押してポップアップを開き、応答が本体に出る（読み込み中の文が消える）まで待って、応答（本人と、比べる相手の並び）を返す。
 * press は押し方（省くとマウスで押す）。この API の要求を止めている間（holdPath）は使えない
 */
export async function openSimilarity(
  page: Page,
  press: (button: Locator) => Promise<void> = (button) => button.click(),
): Promise<SimilarityDto> {
  const { layer } = similarityDialog(page);
  const { similarity } = resultDetail(page);
  await expect(similarity, "見出しの「類似分析」").toBeVisible();
  const [response] = await Promise.all([
    page.waitForResponse((res) => isSimilarityPath(pathOf(res.request())), { timeout: 15_000 }),
    press(similarity),
  ]);
  await expect(layer).toBeVisible();
  expect(response.status(), "類似分析の API の応答").toBe(200);
  const data = (await response.json()) as SimilarityDto;
  // 文言は定数で引く（文字で書くと、文言を変えたときに、待たずに通る。画面に出る文字そのものは similarity.spec.ts が見る）
  await expect(layer.getByText(SIMILARITY_TEXTS.loading, { exact: true })).toHaveCount(0);
  return data;
}

/** 本人だけの組織（責任者と、求職者の受験 1 件）を作り、責任者でログインして、その結果の類似分析を開く（比べる相手は 0 人。11-5 §2.3.11） */
export async function openSimilarityAlone(page: Page): Promise<SimilarityDto> {
  const org = seedEmptyOrg();
  const { resultId } = submitType(org.organizationId, "conductor");
  await loginViaUi(page, org.ownerEmail);
  await openResultDetail(page, resultId);
  return openSimilarity(page);
}

/** 類似分析のポップアップが閉じ、見出しの「類似分析」に焦点がある（11-5 §2.3.1）。how は閉じ方（落ちたときの文に出す） */
export async function expectSimilarityClosed(page: Page, how: string): Promise<void> {
  await expect(similarityDialog(page).layer, how).toHaveCount(0);
  await expect(resultDetail(page).similarity, how).toBeFocused();
}

/** 開いている類似分析のポップアップを Esc で閉じる */
export async function closeSimilarity(page: Page, how = "Esc"): Promise<void> {
  await page.keyboard.press("Escape");
  await expectSimilarityClosed(page, how);
}

/**
 * 類似分析のポップアップだけが使う書体（11-5 §2.3.5）の名前・太さと、同梱のファイルの名前の初め（ファイルの名前は
 * {初め}-{字の範囲}-{太さ}-normal.{ハッシュ}.woff2）
 */
export const SIMILARITY_FONTS = [
  { family: "Outfit", weights: ["500", "600", "700", "800"], file: "outfit" },
  { family: "Sim Noto Sans JP", weights: ["400", "500", "700", "900"], file: "noto-sans-jp" },
] as const;

/** 類似分析のポップアップだけが使う書体のファイルか */
export const isSimilarityFontFile = (url: URL): boolean =>
  SIMILARITY_FONTS.some(({ file }) => fileNameOf(url).startsWith(`${file}-`));

/** 類似分析のポップアップの、どの表示（読み込み中・失敗・0 人を含む）でも使う書体と太さ（Outfit は数の入力の数字） */
const SIMILARITY_FONTS_ALWAYS = [
  "Outfit 500",
  "Sim Noto Sans JP 400",
  "Sim Noto Sans JP 500",
  "Sim Noto Sans JP 700",
  "Sim Noto Sans JP 900",
] as const;

/**
 * 開いている類似分析のポップアップの書体が届くまで待つ。書体の CSS は開いてから読み（11-5 §2.3.5）、文字は、届くまではほかの書体で描かれ、
 * 届くと替わる（文字の幅と行の折り返しが変わる）ので、位置や大きさを測る前に呼ぶ。CSS が届く前の document.fonts は、類似分析の書体を
 * 知らないので、document.fonts.ready だけでは待てない。2 つの書体の宣言（@font-face）が入り、今の文字に要る書体のファイルがどれも届くまで待つ
 * （Chromium は、document.fonts.ready を読むと、配置を計算し直して、要るファイルを取りに行く）。返す値は、読み込み済みの書体と太さ
 * （「Outfit 500」の形。文字の順）
 */
export async function similarityFontsReady(page: Page): Promise<readonly string[]> {
  const read = () =>
    page.evaluate(
      async (families) => {
        await document.fonts.ready;
        const loaded = new Set<string>();
        const unsettled: string[] = [];
        for (const face of document.fonts) {
          const family = face.family.replace(/["']/g, "");
          if (!families.includes(family)) continue;
          const name = `${family} ${face.weight}`;
          if (face.status === "loaded") loaded.add(name);
          else if (face.status !== "unloaded") unsettled.push(`${name} ${face.status}`);
        }
        return { loaded: [...loaded].sort(), unsettled };
      },
      SIMILARITY_FONTS.map(({ family }): string => family),
    );
  await expect
    .poll(
      async () => {
        const { loaded, unsettled } = await read();
        return { missing: SIMILARITY_FONTS_ALWAYS.filter((f) => !loaded.includes(f)), unsettled };
      },
      { message: "類似分析の書体", timeout: 30_000 },
    )
    .toEqual({ missing: [], unsettled: [] });
  return (await read()).loaded;
}

// ---- PDF のダウンロード（11-5 §2.4〜§2.6。ポップアップと作成中・失敗の表示のクラスは別表C）

/** PDF の API（GET /api/v1/admin/results/{resultId}/pdf。11-5 §3.4）の要求か */
const isPdfApi = (url: URL): boolean =>
  /^\/api\/v1\/admin\/results\/[^/]+\/pdf$/.test(url.pathname);

/** PDF の API の失敗の応答（500 PDF_GENERATION_FAILED。11-5 §3.4 の形。理由は見本の値） */
const PDF_FAILED_RESPONSE = {
  status: 500,
  contentType: "application/json",
  body: JSON.stringify({
    error: {
      code: "PDF_GENERATION_FAILED",
      message: "PDF の生成に失敗しました。再度お試しください",
      details: { reason: "pdf_timeout" },
    },
  }),
} as const;

/**
 * ダウンロードの部品: 見出しの「ダウンロード」、ポップアップ「PDFでダウンロード」（dialog.dl-layer）、作成中・失敗の表示（dialog.dl-progress）。
 * どちらの dialog 要素も閉じている間も DOM に残る（11-5 §3.9）ので、開いているもの（[open]）に限る。選択肢のカードのラジオは見えず
 * pointer-events: none なので、選ぶときはカードの題の文字（cardTitle）を押す
 */
export const pdfDownload = (page: Page) => {
  const layer = page.locator("dialog.dl-layer[open]");
  const progress = page.locator("dialog.dl-progress[open]");
  const card = (mode: PdfMode): Locator =>
    layer.locator(".opt").filter({ has: page.locator(`input[value="${mode}"]`) });
  return {
    button: resultDetail(page).download,
    /** 開いているポップアップ（背景の層の dialog 要素）と、その本体・見出し・説明・選択肢のまとまり（radiogroup）・注記 */
    layer,
    dialog: layer.locator(".dl-dialog"),
    heading: layer.locator(".dl-root h2"),
    lead: layer.locator(".dl-root .lead"),
    options: layer.getByRole("radiogroup"),
    note: layer.locator(".dl-root .ft"),
    /** 選択肢のカード（label.opt）と、その題・説明・ラジオ */
    card,
    cardTitle: (mode: PdfMode): Locator => card(mode).locator(".ot"),
    cardDescription: (mode: PdfMode): Locator => card(mode).locator(".od"),
    radio: (mode: PdfMode): Locator => card(mode).locator("input[type=radio]"),
    submit: layer.getByRole("button", { name: "ダウンロードする", exact: true }),
    /** 右上の「×」（読み上げの名前「閉じる」） */
    close: layer.getByRole("button", { name: "閉じる", exact: true }),
    /** 開いている作成中・失敗の表示と、その部品（回る輪・見出し・2 行目の文・棒と塗り・失敗の「閉じる」） */
    progress,
    box: progress.locator(".bx"),
    spinner: progress.locator(".sp"),
    title: progress.locator(".t1"),
    detail: progress.locator(".t2"),
    bar: progress.locator(".bar"),
    barFill: progress.locator(".bar i"),
    ok: progress.getByRole("button", { name: "閉じる", exact: true }),
  };
};

/** 保存した PDF */
export interface PdfSaved {
  /** ブラウザが保存に使ったファイル名（download の suggestedFilename） */
  readonly filename: string;
  /** 応答の Content-Disposition の filename*（RFC 5987）を戻した名前（11-5 §2.6） */
  readonly headerFilename: string;
  readonly bytes: Buffer;
}

/** Content-Disposition の filename*=UTF-8''… を戻す（無ければ空） */
function filenameStarOf(header: string): string {
  const encoded = /filename\*=UTF-8''([^;]+)/.exec(header)?.[1];
  return encoded === undefined ? "" : decodeURIComponent(encoded.trim());
}

/**
 * 次の PDF の保存（PDF の API の応答と download の出来事）を待つ。「ダウンロードする」を押す前（要求を止めているときは放す前）に呼ぶ。
 * 1 本の待ちは 120 秒（API の打ち切りは 90 秒。11-5 §3.4）
 */
export function nextPdfSave(page: Page): Promise<PdfSaved> {
  const saved = Promise.all([
    page.waitForEvent("download", { timeout: 120_000 }),
    page.waitForResponse((res) => isPdfApi(new URL(res.url())), { timeout: 120_000 }),
  ]).then(async ([download, response]) => ({
    filename: download.suggestedFilename(),
    headerFilename: filenameStarOf(response.headers()["content-disposition"] ?? ""),
    bytes: await readFile(await download.path()),
  }));
  // 待っている間にテストが失敗して終わったときの拒否を、処理されない拒否にしない（結果は呼ぶ側が await で受け取る）
  saved.catch(() => undefined);
  return saved;
}

/**
 * ポップアップを開き、mode のカードの題の文字を押して選び、「ダウンロードする」で PDF を作って保存する（11-5 §2.4.4）。保存した後は
 * 作成中の表示が消え、焦点が「ダウンロード」のボタンに戻る
 */
export async function downloadVia(page: Page, mode: PdfMode): Promise<PdfSaved> {
  const dl = pdfDownload(page);
  await dl.button.click();
  await expect(dl.layer).toBeVisible();
  await dl.cardTitle(mode).click();
  await expect(dl.radio(mode)).toBeChecked();
  const saving = nextPdfSave(page);
  await dl.submit.click();
  const saved = await saving;
  await expect(dl.progress).toHaveCount(0);
  await expect(dl.button).toBeFocused();
  return saved;
}

/**
 * PDF の API の要求を止める（作成中の表示を確かめるため）。返す関数で放すと、then が continue なら要求はそのままサーバへ送られ、fail なら
 * 500 PDF_GENERATION_FAILED を返す（PDF を作らずに失敗の表示にする）。返す関数は、止めていた要求を放し終えるまで待つ。そのあとの要求は
 * 止めない（route は外さずに置いたままにする。理由は routeOnce の説明）。止めた要求はテストの終わりまでに必ず放す（try … finally。2 回
 * 呼んでもよい）
 */
export async function holdPdf(
  page: Page,
  then: "continue" | "fail" = "continue",
): Promise<() => Promise<void>> {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const handling: Array<Promise<void>> = [];
  let released = false;
  await page.route(isPdfApi, (route) => {
    if (released) return route.fallback();
    const handled = held.then(() =>
      then === "continue" ? route.continue() : route.fulfill(PDF_FAILED_RESPONSE),
    );
    handling.push(handled);
    return handled;
  });
  return async () => {
    released = true;
    release();
    await Promise.allSettled(handling);
  };
}

/**
 * PDF の API を失敗させる（server は 500 PDF_GENERATION_FAILED、network は通信の失敗）。返す関数で元に戻す（テストの終わりまでに必ず戻す）
 */
export async function failPdf(page: Page, how: "server" | "network"): Promise<() => Promise<void>> {
  const handler = (route: Route) =>
    how === "network" ? route.abort("failed") : route.fulfill(PDF_FAILED_RESPONSE);
  await page.route(isPdfApi, handler);
  return () => page.unroute(isPdfApi, handler);
}

/**
 * 作成中・失敗の表示（dialog.dl-progress）の、描いたフレームごとの状態を記録する（11-5 §2.4.4 の 4。「保存しています」と棒 100% を
 * 描いたフレームがあるか）。状態は「open|保存しています|100%」の形（開いているか・2 行目の文・棒の塗りの幅）。フレームごとに見えない
 * 小さな要素の幅を変え、その ResizeObserver（そのフレームの配置の計算の後、描画の前に呼ばれる）で読む（requestAnimationFrame の中で
 * 読むと、同じフレームの後の処理で描く前に替わる状態を読んでしまう）。返す関数で記録を止め、続けて同じ状態を 1 つにまとめた並びを返す
 */
export async function watchProgressFrames(page: Page): Promise<() => Promise<string[]>> {
  const stop = await page.evaluateHandle(() => {
    const frames: string[] = [];
    const probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText =
      "position: fixed; left: 0; top: 0; width: 1px; height: 1px; visibility: hidden; pointer-events: none";
    document.body.append(probe);
    const read = (): string => {
      const dialog = document.querySelector<HTMLDialogElement>("dialog.dl-progress");
      const fill = dialog?.querySelector<HTMLElement>(".bar i");
      return [
        dialog?.open ? "open" : "closed",
        dialog?.querySelector(".t2")?.textContent ?? "",
        fill?.style.width ?? "",
      ].join("|");
    };
    const observer = new ResizeObserver(() => frames.push(read()));
    observer.observe(probe);
    let watching = true;
    let wide = false;
    const tick = () => {
      if (!watching) return;
      wide = !wide;
      probe.style.width = wide ? "2px" : "1px";
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return () => {
      watching = false;
      observer.disconnect();
      probe.remove();
      return frames.filter((frame, i) => i === 0 || frame !== frames[i - 1]);
    };
  });
  return async () => {
    const frames = await stop.evaluate((finish) => finish());
    await stop.dispose();
    return frames;
  };
}

/**
 * ページを裏のタブに見立てる（requestAnimationFrame を呼ばず、document.visibilityState を hidden にして visibilitychange を送る）。
 * ブラウザの裏のタブでは requestAnimationFrame が呼ばれない（11-5 §2.4.4 の 1.1 版）。headless の Chromium では、別のタブを前に
 * 出しても visibilityState が visible のままで requestAnimationFrame も呼ばれるので、ページの中で見立てる。戻さない（テストの終わりまで
 * 裏のタブのまま）
 */
export async function hideTab(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

/**
 * PDF を保存する spec のブラウザの起動の指定: playwright.config.ts の launchOptions（executablePath）に、ブラウザの環境変数 LANG=C.UTF-8
 * を足したもの。Linux の Chromium は、ロケールが UTF-8 でない環境（LANG が空など）では日本語のファイル名（a 要素の download）を捨て、
 * 「download」で保存するため（実行する機械のロケールによらず、同じ名前で保存させる）
 */
export const UTF8_LAUNCH_OPTIONS = {
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
    : {}),
  env: { ...process.env, LANG: "C.UTF-8" },
};

/**
 * ページの描画のフレームを 2 つ待つ（焦点が移った後に ResultToc が次のフレームで動かす処理の後まで。時間で待たない。11-4 §2.5）
 */
export const nextFrames = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

// ---- クリップボード（回答リンクのコピー。11-2 §2.17）

export async function grantClipboard(context: BrowserContext): Promise<void> {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
}

export const readClipboard = (page: Page): Promise<string> =>
  page.evaluate(() => navigator.clipboard.readText());

// ---- 回答リンクと招待のリンク（MeDto.links）

/** リンクの元の URL。アプリ（lib/utils/env.ts の appBaseUrl）と同じ環境変数から取る（末尾の / は除く） */
const APP_BASE_URL = (process.env.NEXT_PUBLIC_APP_BASE_URL || "http://localhost:3000").replace(
  /\/+$/,
  "",
);

/** 回答リンク（アカウント画面と同じ受検リンク） */
export const answerLink = (organizationId: string, kind: "applicant" | "executive"): string =>
  `${APP_BASE_URL}/exam?q=${organizationId}&p=${kind === "applicant" ? "user" : "executives"}`;

/** 招待のリンク（管理者を追加するリンク。11-8 §2.9.4）の形。招待トークンは 43 文字（§2.12.3） */
export const INVITE_LINK_PATTERN = new RegExp(
  `^${APP_BASE_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/admin/signup\\?q=[A-Za-z0-9_-]{43}$`,
);

/** リンクのパスとクエリ（page.goto で開くとき。開く先のオリジンは playwright.config.ts の baseURL で、リンクの元の URL とは別の指定） */
export function linkPath(link: string): string {
  const { pathname, search } = new URL(link);
  return `${pathname}${search}`;
}

// ---- 焦点の見た目（11-2 §2.4。M7-list-52）

/** 管理画面に共通の焦点の枠（11-8 §2.2.6。#3F8DA5 の 2px を 2px 外側） */
export const COMMON_FOCUS_RING = {
  focusVisible: true,
  style: "solid",
  color: "rgb(63, 141, 165)",
  width: "2px",
  offset: "2px",
} as const;

/**
 * 類似分析のポップアップの、数の入力・チェックボックス・一覧の人のボタンの焦点の枠（参照元の HTML J の指定の形。3px を 2px 外側。色は K-50 で
 * 直した #4F7AE8。11-5 §2.3.5・§2.3.13）と、ヘッダーの「×」の枠（形は同じ。色は参照元のままの #9CB4F2）
 */
export const SIMILARITY_FOCUS_RING = {
  focusVisible: true,
  style: "solid",
  color: "rgb(79, 122, 232)",
  width: "3px",
  offset: "2px",
} as const;
export const SIMILARITY_CLOSE_RING = {
  ...SIMILARITY_FOCUS_RING,
  color: "rgb(156, 180, 242)",
} as const;

/** 一覧の輪郭（参照元の ad-app の焦点の指定。#1F2933 の 2px を 2px 外側） */
export const LIST_OUTLINE = {
  focusVisible: true,
  style: "solid",
  color: "rgb(31, 41, 51)",
  width: "2px",
  offset: "2px",
} as const;

/**
 * キーボードで焦点を当てる（:focus-visible にする）。要素に焦点を移したあと、Tab と Shift+Tab で同じ要素に戻る
 * （backward が真なら Shift+Tab と Tab。ダイアログの最初の部品など、Tab の先に戻れないとき）。操作の部品が 1 つだけのポップアップ（お知らせなど）
 * では、Tab で焦点がブラウザの欄へ抜ける。間にマウスを押さずに何回も続けて呼ぶと、ページに焦点が戻らなくなるブラウザがあるので、続けて呼ばない
 */
export async function focusByKeyboard(target: Locator, backward = false): Promise<void> {
  const page = target.page();
  await target.focus();
  await page.keyboard.press(backward ? "Shift+Tab" : "Tab");
  await page.keyboard.press(backward ? "Tab" : "Shift+Tab");
  await expect(target).toBeFocused();
}

/** 焦点のある要素（document.activeElement）の輪郭 */
export function activeOutline(page: Page): Promise<{
  readonly focusVisible: boolean;
  readonly style: string;
  readonly color: string;
  readonly width: string;
  readonly offset: string;
}> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el) throw new Error("焦点のある要素がありません");
    const s = getComputedStyle(el);
    return {
      focusVisible: el.matches(":focus-visible"),
      style: s.outlineStyle,
      color: s.outlineColor,
      width: s.outlineWidth,
      offset: s.outlineOffset,
    };
  });
}

// ---- アクセシビリティ（M7-list-52）

/**
 * axe の color-contrast の対象から外す節点か（節点の html と target だけで決まる分）: 押せない状態の表示（aria-disabled の操作の要素と、
 * 押せない「削除する」）と、枠の文字のロゴ「適性検査」（11-8 の .adm-logo。K-49 の対象外。PR-7.13a で入った。折りたたみの 2 行の
 * 子の要素は、isContrastExemptInPage が祖先で外す）。押せない生成ボタン（11-6 §2.3.2）と、経年比較の押せない作成のボタンと決定の
 * ボタン（11-7 §2.5 の .cta[disabled]）は disabled の属性のボタンで、axe の color-contrast が調べない
 */
const isContrastExempt = (node: { readonly html: string; readonly target: unknown[] }) =>
  /aria-disabled="true"/.test(node.html) ||
  node.target.some((t) => String(t).includes(".adm-logo"));

/**
 * axe の color-contrast の対象から外す節点か（節点の要素の祖先で決める分。target のセレクタに祖先のクラスが入るとは限らないため。
 * target が 1 つのときだけ。iframe と shadow DOM の中の節点は管理画面に無い）:
 * - 経年比較のロック画面のぼかした見本 .lock-prev の中（見本の文字は読ませるための文字ではない飾りで、付随の文字として K-48・K-49 の
 *   対象外。11-7 §2.5・§2.7、M7-keinen-47）
 * - AI 解説の育成・定着の案内の警告の「！」の丸 .warn-i（記号だけの印で K-49 の対象外。11-6 §2.17・M7-ai-50）。経年比較のパネル
 *   （.kh）の中の「！」の丸は外さない（M7-keinen-47 が外すのは、押せない状態の表示・ロック画面の見本の文字・ロゴだけ。11-6 のレポートの
 *   警告の「！」の丸は M7-ai-50 では外してよいが、地 #B45309 と白い文字は 5.02:1 で基準に届くので、外さずに検査する）
 * - 枠の文字のロゴ「適性検査」.adm-logo の中（K-49 の対象外。どの画面の幅でも外す。11 総論 5.1・8.3 の 21、11-8 §2.3.3）。折りたたみの
 *   2 行（.adm-logo__line）の target に .adm-logo が入るとは限らないため、祖先で決める
 * これと isContrastExempt のほかは外さない（11 総論 5.1）
 */
async function isContrastExemptInPage(
  page: Page,
  node: { readonly target: unknown[] },
): Promise<boolean> {
  if (node.target.length !== 1) return false;
  const where = await page.evaluate((selector) => {
    const el = document.querySelector(selector);
    return {
      lockPreview: (el?.closest(".lock-prev") ?? null) !== null,
      longitudinal: (el?.closest(".kh") ?? null) !== null,
      logo: (el?.closest(".adm-logo") ?? null) !== null,
    };
  }, String(node.target[0]));
  if (where.lockPreview || where.logo) return true;
  return String(node.target[0]).includes(".warn-i") && !where.longitudinal;
}

/**
 * 動いている有限の CSS の移り変わり（transition と、回数の決まった animation）が終わるまで待つ。タブを切り替えた直後などは、文字や地の
 * 色が途中の値（AI 解説のタブなら白から #6B7885 へ 0.2 秒）になっていて、axe の color-contrast がその途中の色で測ってしまうため。
 * 無限に繰り返すアニメーション（AI 解説の生成中の輪・点など）と、止めてあるものは待たない
 */
async function waitForFiniteAnimations(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const running = document
      .getAnimations()
      .filter(
        (animation) =>
          animation.playState === "running" &&
          animation.effect?.getComputedTiming().endTime !== Infinity,
      );
    await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
  });
}

/**
 * axe の重大・深刻な違反が無いこと（wcag2a・wcag2aa。文字のコントラスト color-contrast も検査する）。
 * マウスの位置で地の色が変わる部品があるので、先にマウスを部品の無い場所（サイドメニューの上の余白）へ動かし、色の移り変わりが終わって
 * から測る
 */
export async function expectAccessibleAdmin(page: Page, label: string): Promise<void> {
  await page.mouse.move(1, 1);
  await waitForFiniteAnimations(page);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious: Array<(typeof result.violations)[number]> = [];
  for (const v of result.violations) {
    if (v.impact !== "serious" && v.impact !== "critical") continue;
    const nodes: typeof v.nodes = [];
    for (const n of v.nodes) {
      if (
        v.id === "color-contrast" &&
        (isContrastExempt(n) || (await isContrastExemptInPage(page, n)))
      ) {
        continue;
      }
      nodes.push(n);
    }
    if (nodes.length > 0) serious.push({ ...v, nodes });
  }
  expect(
    serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
    label,
  ).toEqual([]);
}

type AxeOptions = Parameters<AxeBuilder["options"]>[0];

/**
 * selector の要素（開いているポップアップなど）の中だけで、axe の重大・深刻な違反が無いこと（wcag2a・wcag2aa。color-contrast も検査する）。
 * color-contrast の対象から外すのは isContrastExempt（押せない状態の表示と文字のロゴ「適性検査」）だけで、ページの祖先で決める除外
 * （isContrastExemptInPage）は使わない（11 総論 5.4 の PR-7.12。ダウンロードのポップアップと作成中・失敗の表示。11-5 §5.3 M7-compare-45）。
 * 押せない「ダウンロードする」は disabled の属性のボタンで、axe の color-contrast が調べない。axe が判定できなかった節点（incomplete）は
 * 見ない（390×844 のポップアップで 2 行に折り返すカードの題は、axe が color-contrast を判定できない。同じ色の組は 1440×900 で判定する）。
 * 1 文字の文字（類似分析のチップの札「高」「中」「低」など）は、axe の既定では、比が足りなくても違反でなく「判定できない」になるので、ほかの
 * 文字と同じに判定させる（ignoreLength。checks の指定は、axe の型の定義に無いので、型を当てる）
 */
export async function expectAccessibleWithin(
  page: Page,
  selector: string,
  label: string,
): Promise<void> {
  await page.mouse.move(1, 1);
  await waitForFiniteAnimations(page);
  const result = await new AxeBuilder({ page })
    .options({ checks: { "color-contrast": { options: { ignoreLength: true } } } } as AxeOptions)
    .include(selector)
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  const serious = result.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({
      id: v.id,
      nodes: v.id === "color-contrast" ? v.nodes.filter((n) => !isContrastExempt(n)) : v.nodes,
    }))
    .filter((v) => v.nodes.length > 0);
  expect(
    serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
    label,
  ).toEqual([]);
  // 中身を調べたこと（selector が当たらないときは、axe が例外を投げる。当たった要素の中で、当てはまって合格した規則もある）
  expect(result.passes.length, label).toBeGreaterThan(0);
}

/**
 * 結果詳細を下の端まで出した形の axe（判定は expectAccessibleAdmin と同じ）。axe の color-contrast は、スクロールする領域 .rd-scroll の下に
 * 隠れている文字を調べず、判定できなかった節点にも数えないので、画面の高さだけを、領域の中身がすべて入るまで伸ばしてから流し、元の大きさに
 * 戻す（並びは画面の幅で決まるので、変わらない。類似分析のポップアップの全体を出す形と同じ。11-5 §5.3）。開いているポップアップも、
 * 高さの上限が画面の高さで決まるので、いっしょに下の行まで出る。伸ばしている間は領域が動かないので、目次の固定の状態は、伸ばさずに
 * expectAccessibleAdmin で見る。元に戻したあとの領域は、先頭から見せる
 */
export async function expectAccessibleWholeDetail(page: Page, label: string): Promise<void> {
  const size = page.viewportSize();
  if (!size) throw new Error("画面の大きさが決まっていません");
  const { scroll } = resultDetail(page);
  let height = size.height;
  await expect
    .poll(
      async () => {
        const below = await scroll.evaluate((el) => el.scrollHeight - el.clientHeight);
        height += below;
        if (below > 0) await page.setViewportSize({ width: size.width, height });
        return below;
      },
      { message: `${label}で、画面の外に残る高さ（px）` },
    )
    .toBe(0);
  await expectAccessibleAdmin(page, label);
  await page.setViewportSize(size);
}

/** ページ全体が横に動かない（文書の幅が表示の幅を超えない） */
export async function expectNoHorizontalScroll(page: Page, label: string): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, label).toBeLessThanOrEqual(clientWidth);
}

/** 要素の画面上の矩形 */
export const rectOf = (locator: Locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });

export type Rect = Awaited<ReturnType<typeof rectOf>>;

/** 測った値 actual が expected（仕様の値か、別に測った値）から tolerance（px。既定は 1）以内 */
export function expectNear(actual: number, expected: number, label: string, tolerance = 1): void {
  expect(
    Math.abs(actual - expected),
    `${label}（測った値 ${actual}・比べる値 ${expected}）`,
  ).toBeLessThanOrEqual(tolerance);
}

/** inner が outer の中にある（±0.5px） */
export function expectInside(inner: Rect, outer: Rect, label: string): void {
  expect(inner.left, label).toBeGreaterThanOrEqual(outer.left - 0.5);
  expect(inner.top, label).toBeGreaterThanOrEqual(outer.top - 0.5);
  expect(inner.right, label).toBeLessThanOrEqual(outer.right + 0.5);
  expect(inner.bottom, label).toBeLessThanOrEqual(outer.bottom + 0.5);
}

/** 焦点の枠（部品の外側 4px。2px の線と、離す 2px）の矩形 */
export const ringOf = (box: Rect): Rect => ({
  left: box.left - 4,
  top: box.top - 4,
  right: box.right + 4,
  bottom: box.bottom + 4,
});

/** 2 つの矩形が重なる（接するだけは重ならない） */
export const overlaps = (a: Rect, b: Rect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * 焦点のある部品 target の輪郭（焦点の枠の外の縁まで）が、はみ出しを切る祖先の枠（スクロールする枠・ポップアップの箱など。ページ全体の
 * スクロールは除く）の外に出るか、同じ層（開いているモーダルの中か、ページ）にあるほかの操作の部品に重なるときの説明（無ければ空。「焦点の枠の
 * 形」11-4 §2.2・11-5 §2.3.5・11-8 §2.2.6）。slack は、枠の外に出てもよい幅（px。位置の丸めの分）
 */
export const outlineConflicts = (target: Locator, slack = 0): Promise<string[]> =>
  target.evaluate((el, allowed) => {
    const nameOf = (part: Element): string =>
      `${part.tagName.toLowerCase()}#${part.id}.${part.getAttribute("class") ?? ""}`;
    const style = getComputedStyle(el);
    const reach = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const box = el.getBoundingClientRect();
    const ring = {
      left: box.left - reach,
      top: box.top - reach,
      right: box.right + reach,
      bottom: box.bottom + reach,
    };
    const conflicts: string[] = [];
    const layer = el.closest("dialog:modal") ?? document.body;
    let frame = el.parentElement;
    while (frame && frame !== document.body) {
      const { overflowX, overflowY } = getComputedStyle(frame);
      if (overflowX !== "visible" || overflowY !== "visible") {
        const r = frame.getBoundingClientRect();
        const cut = Math.max(
          r.left - ring.left,
          r.top - ring.top,
          ring.right - r.right,
          ring.bottom - r.bottom,
        );
        if (cut > allowed) conflicts.push(`${nameOf(frame)} の縁で ${cut.toFixed(1)}px 切れる`);
      }
      // モーダルの dialog は最上層に描くので、その外の枠では切れない
      if (frame === layer) break;
      frame = frame.parentElement;
    }
    for (const other of layer.querySelectorAll("a[href], button, input, select, textarea")) {
      if (other === el || !other.checkVisibility()) continue;
      const r = other.getBoundingClientRect();
      if (
        ring.left < r.right &&
        r.left < ring.right &&
        ring.top < r.bottom &&
        r.top < ring.bottom
      ) {
        conflicts.push(`${nameOf(other)} に重なる`);
      }
    }
    return conflicts;
  }, slack);

/** 焦点のある部品の外側 4px（焦点の枠の 2px と、離す 2px）までが、結果詳細のスクロールする領域の縁の内側に入る（11-4 §2.2） */
export async function expectRingInsideScroll(
  page: Page,
  target: Locator,
  label: string,
): Promise<void> {
  await expect(target).toBeFocused();
  expectInside(ringOf(await rectOf(target)), await rectOf(resultDetail(page).scroll), label);
}

/**
 * 焦点のある部品の焦点の枠（外側 4px）が、固定の状態の目次の下端より下で、.rd-scroll の縁の内側にある（領域を動かす処理は描いた後の
 * 次のフレームなので、そうなるまで待つ。11-4 §2.2・§2.5・§2.13）
 */
export async function expectRingVisibleBelowToc(
  page: Page,
  target: Locator,
  label: string,
): Promise<void> {
  const rd = resultDetail(page);
  await expect(target).toBeFocused();
  await expect
    .poll(
      async () => {
        const ring = ringOf(await rectOf(target));
        const scroll = await rectOf(rd.scroll);
        const toc = await rectOf(rd.toc);
        return ring.top >= toc.bottom - 0.5 && ring.bottom <= scroll.bottom + 0.5;
      },
      { message: label },
    )
    .toBe(true);
  await expect(page.locator("#rsn")).toHaveClass("stuck");
  await expectRingInsideScroll(page, target, label);
}
