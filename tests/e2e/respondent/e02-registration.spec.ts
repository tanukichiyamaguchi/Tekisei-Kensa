// M7-exam-42 無効なリンクと R-07 の通知、M7-exam-43 「amp;」、M7-exam-44 登録の入力チェック（11-1 §5.3）と、ID なしの確かめ 2 つ（JS が
// 動き出す前の操作、入れたまま離れて「戻る」で戻ったとき）
import type { Page, Request } from "@playwright/test";

import { expect, test } from "../support/fixtures";

import { emulatorTask } from "../support/admin";
import { holdPath, nextFrames, pathOf, watchPageErrors, watchRequests } from "../support/admin-ui";
import {
  alertDialog,
  computed,
  e2eName,
  fillRegistration,
  linkUrl,
  pressAriaDisabled,
  recordApiCalls,
  registrationFields,
  SAMPLE_PHONE,
  sessionIdFromUrl,
} from "../support/respondent";

/** 登録の要求か */
const isRegistration = (request: Request): boolean =>
  request.method() === "POST" && pathOf(request) === "/api/v1/respondent/sessions";

/** R-07 の通知が出ていて、見出しと 2 行の本文が 11-1 §2.8 の文言 */
async function expectInvalidLinkAlert(page: Page): Promise<void> {
  const alert = alertDialog(page);
  await expect(alert).toBeVisible();
  await expect(alert.locator(".swal-title")).toHaveText("エラー");
  await expect(alert.locator(".swal-content")).toHaveText(
    "リンクが正しくありません。\n再度ご確認の上、リンクにアクセスしてください。",
  );
  // 改行で折り返す（11-1 §1.4 の 15）
  expect(await alert.locator(".swal-content").innerText()).toBe(
    "リンクが正しくありません。\n再度ご確認の上、リンクにアクセスしてください。",
  );
}

test.describe("M7-exam-42 無効なリンク", () => {
  test("q が無い・存在しない組織でもフォームを出し、「診断に進む」で「エラー」の通知を出して約 2 秒で消す（画面は移らない）", async ({
    page,
  }) => {
    for (const url of ["/exam?p=user", "/exam?q=NoSuchOrganization00&p=user", "/exam?q=bad-id!"]) {
      const res = await page.goto(url);
      expect(res?.status(), url).toBe(200);
      await expect(page.getByTestId("registration-form"), url).toBeVisible();
    }

    // 形の違う q は API を呼ばずに通知する（11-1 §2.2.6 手順 2）
    const calls = recordApiCalls(page);
    await fillRegistration(page);
    await page.getByTestId("register-submit").click();
    await expectInvalidLinkAlert(page);
    expect(calls).toEqual([]);
    await expect(alertDialog(page)).toBeHidden({ timeout: 3_000 });

    // 存在しない組織は登録の API が 404 で、同じ通知（画面はそのまま）
    await page.goto("/exam?q=NoSuchOrganization00&p=user");
    await fillRegistration(page);
    const shownAt = Date.now();
    await page.getByTestId("register-submit").click();
    await expectInvalidLinkAlert(page);
    await expect(alertDialog(page)).toBeHidden({ timeout: 3_000 });
    const elapsed = Date.now() - shownAt;
    expect(elapsed).toBeGreaterThanOrEqual(2_000);
    expect(elapsed).toBeLessThan(3_500);
    await expect(page).toHaveURL(/\/exam\?q=NoSuchOrganization00&p=user$/);
    await expect(registrationFields(page).phoneNumber).toHaveValue("00000000000");
  });

  // Esc と背景は、自動で閉じる 2 秒と見分けるため、ページを読み込んだあとに Date の時刻だけを止めて（通知は閉じる時刻が来ず、出たままに
  // なる）見る。止めたあとはページを読み込まない
  test("通知の色がトークンの値（描いた要素の計算された色）。キーボードで出すと箱に焦点が移り輪郭を描かない。背景では閉じず、Esc で閉じて焦点が「診断に進む」へ戻る。出ている間だけ、ページを縦に動かさない", async ({
    page,
  }) => {
    await page.goto("/exam?p=user");
    await fillRegistration(page);
    await page.clock.setFixedTime(await page.evaluate(() => Date.now()));
    const body = page.locator("body");
    const overflowBefore = await computed(body, "overflow-y");
    expect(overflowBefore).not.toBe("hidden");
    const submit = page.getByTestId("register-submit");
    await submit.focus();
    await page.keyboard.press("Enter");
    const alert = alertDialog(page);
    await expect(alert).toBeVisible();
    await expect(body).toHaveCSS("overflow-y", "hidden");

    // 色（11-1 §2.1.5）。通知の描く先にもトークンが効く
    expect(await computed(alert, "background-color", "::backdrop")).toBe("rgba(0, 0, 0, 0.4)");
    const box = alert.locator(".swal-modal");
    expect(await computed(box, "background-color")).toBe("rgb(255, 255, 255)");
    expect(await computed(alert.locator(".swal-title"), "color")).toBe("rgb(89, 89, 89)");
    expect(await computed(alert.locator(".swal-content"), "color")).toBe("rgb(84, 84, 84)");
    expect(await alert.evaluate((el) => el.closest(".exam-root") !== null)).toBe(true);

    // 箱に焦点が移り、輪郭を描かない
    await expect(box).toBeFocused();
    expect(await computed(box, "outline-style")).toBe("none");

    // 背景を押しても閉じない（消える動きの 0.15 秒の間は、まだ開いていて箱に data-closing が付くので、それも無いことを見る）
    await page.mouse.click(5, 5);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    expect(
      await alert.evaluate((el) => el.matches(":modal:has(.swal-modal:not([data-closing]))")),
      "背景を押したあと",
    ).toBe(true);
    // Esc で閉じ、焦点は「診断に進む」へ戻る
    await page.keyboard.press("Escape");
    await expect(alert).toBeHidden();
    await expect(submit).toBeFocused();
    await expect(body).toHaveCSS("overflow-y", overflowBefore);
  });
});

test("M7-exam-43 「amp;」を含む URL は取り除いた URL へリダイレクトする", async ({
  page,
  organizationId,
}) => {
  await page.goto(`/exam?q=${organizationId}&amp;p=executives`);
  await expect(page).toHaveURL(new RegExp(`/exam\\?q=${organizationId}&p=executives$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("受験者登録(幹部用)");
});

test.describe("M7-exam-44 登録の入力チェック", () => {
  test("未入力で押すと API を呼ばず、未入力の項目を赤枠にして最初の項目へ。入力すると赤枠が消える", async ({
    page,
    organizationId,
  }) => {
    const calls = recordApiCalls(page);
    await page.goto(linkUrl(organizationId, "user"));
    const fields = registrationFields(page);
    await pressAriaDisabled(page.getByTestId("register-submit"));

    await expect(fields.name).toBeFocused();
    for (const field of Object.values(fields)) {
      await expect(field).toHaveAttribute("aria-invalid", "true");
    }
    // 入力欄の不正の枠 rgba(221, 13, 13, 0.7)（フォーカスの無い欄）、プルダウンは #FF0000（11-1 §2.2.3）
    expect(await computed(fields.phoneNumber, "border-top-color")).toBe("rgba(221, 13, 13, 0.7)");
    expect(await computed(fields.occupation, "border-top-color")).toBe("rgb(255, 0, 0)");
    expect(await computed(fields.experience, "border-top-color")).toBe("rgb(255, 0, 0)");
    // 見えないエラー文言を aria-describedby で結び、V-00 を読み上げる
    await expect(fields.name).toHaveAttribute("aria-describedby", "reg-name-error");
    await expect(page.getByTestId("error-name")).toHaveText("お名前を入力してください");
    await expect(page.getByTestId("error-phoneNumber")).toHaveText("電話番号を入力してください");
    await expect(page.getByTestId("error-occupationCode")).toHaveText("職業を選択してください");
    await expect(page.getByTestId("error-diagnosisExperience")).toHaveText(
      "過去の診断経験を選択してください",
    );
    await expect(page.getByTestId("registration-announcement")).toHaveText(
      "未入力の項目があります",
    );
    expect(calls).toEqual([]);

    // 入力すると赤枠が消える
    await fields.phoneNumber.fill("00000000000");
    await expect(fields.phoneNumber).not.toHaveAttribute("aria-invalid", "true");
    await fields.occupation.selectOption({ label: "責任者" });
    await expect(fields.occupation).not.toHaveAttribute("aria-invalid", "true");
    expect(await computed(fields.occupation, "border-top-color")).not.toBe("rgb(255, 0, 0)");
  });

  test("上限を超えたお名前は送らずに R-07（V-02）。全角の電話番号でも、前後の空白を除いてそのまま登録できる", async ({
    page,
    organizationId,
  }) => {
    const calls = recordApiCalls(page);
    await page.goto(linkUrl(organizationId, "executives"));
    await fillRegistration(page, { name: "あ".repeat(101) });
    await page.getByTestId("register-submit").click();
    await expect(alertDialog(page).locator(".swal-content")).toHaveText(
      "お名前は 100 文字以内で入力してください",
    );
    await expect(registrationFields(page).name).toHaveAttribute("aria-invalid", "true");
    expect(calls).toEqual([]);
    await expect(alertDialog(page)).toBeHidden({ timeout: 3_000 });

    const name = e2eName();
    const fields = registrationFields(page);
    await fields.name.fill(`\u3000${name}\u3000`); // 前後に全角の空白
    await fields.phoneNumber.fill(" ０００－００００－００００ ");
    await fields.occupation.selectOption({ label: "受付" });
    await fields.experience.selectOption({ label: "過去に診断したことがある" });
    await expect(page.getByTestId("register-submit")).not.toHaveAttribute("aria-disabled", "true");
    await page.getByTestId("register-submit").click();
    await page.waitForURL(/\/exam\/[A-Za-z0-9]+$/);
    const respondent = emulatorTask<{
      name: string;
      phoneNumber: string;
      occupationCode: number;
      kind: string;
    }>("respondent-of-session", sessionIdFromUrl(page.url()));
    expect(respondent).toEqual({
      name,
      phoneNumber: "０００－００００－００００",
      occupationCode: 6,
      kind: "executive",
    });
  });
});

test("ID なし JS が動き出す前の操作（11-1 §2.2.3・§2.2.6）: 再受験リンクの登録の画面で、JS が届く前に 4 項目を入れて Enter と「診断に進む」を押しても、ページを読み込み直さず、入れた値と URL の q・p・prev が残る。JS が届くと、入れておいた 4 項目で「診断に進む」が押せる形になり、打っている欄の焦点はそのままで、赤枠も出ない。続けて打った字は後ろに付き、Enter で、入れたとおりに登録できる（次の画面では、見出しに焦点が移る）", async ({
  page,
  organizationId,
}) => {
  const pageErrors = watchPageErrors(page);
  const pageLoads = watchRequests(page, (request) => request.isNavigationRequest());
  const registrations = watchRequests(page, isRegistration);
  const release = await holdPath(page, (path) => /^\/_next\/static\/.*\.js$/.test(path));
  const url = linkUrl(organizationId, "executives", "NoSuchResult00000000");
  const name = e2eName();
  const fields = registrationFields(page);
  const submit = page.getByTestId("register-submit");
  await page.goto(url, { waitUntil: "commit" });

  // サーバの描画だけの画面で、入れて押す。そのあと、電話番号の続きを打っている途中で JS が届く
  await fillRegistration(page, {
    name,
    phoneNumber: "0000",
    occupation: "受付",
    experience: "過去に診断したことがある",
  });
  await fields.phoneNumber.press("Enter");
  await pressAriaDisabled(submit);
  await nextFrames(page);
  await fields.phoneNumber.press("End");
  await page.keyboard.type("-11");
  await release();
  await expect(page).toHaveURL(({ pathname, search }) => pathname + search === url);
  expect(pageLoads).toHaveLength(1);

  // JS が届くと、4 項目を受け取る。打っている欄はそのままで、続けて打てる
  await expect(submit).not.toHaveAttribute("aria-disabled");
  await expect(fields.phoneNumber).toBeFocused();
  await expect(fields.phoneNumber).toHaveValue("0000-11");
  await expect(fields.name).toHaveValue(name);
  await expect(fields.occupation.locator("option:checked")).toHaveText("受付");
  await expect(fields.experience.locator("option:checked")).toHaveText("過去に診断したことがある");
  for (const field of Object.values(fields)) {
    await expect(field).not.toHaveAttribute("aria-invalid");
  }
  await page.keyboard.type("11");
  await expect(fields.phoneNumber).toHaveValue("0000-1111");

  // 先に押したことは、JS が届いても実行しない。もう一度押すと、登録する
  expect(registrations).toEqual([]);
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/exam\/[A-Za-z0-9]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("診断を開始する");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  expect(registrations.map((request) => request.postDataJSON() as unknown)).toEqual([
    {
      organizationId,
      kind: "executive",
      name,
      phoneNumber: "0000-1111",
      occupationCode: 6,
      diagnosisExperience: "experienced",
      previousResultId: "NoSuchResult00000000",
    },
  ]);
  expect(emulatorTask("respondent-of-session", sessionIdFromUrl(page.url()))).toEqual({
    name,
    phoneNumber: "0000-1111",
    occupationCode: 6,
    kind: "executive",
  });

  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("ID なし 入れたまま離れた登録の画面へ、ブラウザの「戻る」で戻ったとき（11-1 §2.2.3）: 4 項目とも空で始まる（前の人が選んだ職業・過去の診断経験を、ブラウザが戻さない）。次の人がお名前と電話番号だけを入れて「診断に進む」を押しても、登録せずに、選んでいない 2 つを赤枠にする", async ({
  page,
  organizationId,
}) => {
  const registrations = watchRequests(page, isRegistration);
  const fields = registrationFields(page);
  const submit = page.getByTestId("register-submit");
  await page.goto(linkUrl(organizationId, "user"));
  await fillRegistration(page);
  await expect(submit).not.toHaveAttribute("aria-disabled"); // JS が、4 つの値を受け取っている

  await page.goto("/admin/login");
  await page.goBack();
  await expect(page.getByTestId("registration-form")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused(); // JS が動き出した
  for (const field of Object.values(fields)) await expect(field).toHaveValue("");

  await fields.name.fill(e2eName());
  await fields.phoneNumber.fill(SAMPLE_PHONE);
  await pressAriaDisabled(submit);
  await expect(fields.occupation).toBeFocused();
  await expect(fields.occupation).toHaveAttribute("aria-invalid", "true");
  await expect(fields.experience).toHaveAttribute("aria-invalid", "true");
  await expect(fields.name).not.toHaveAttribute("aria-invalid");
  await expect(fields.phoneNumber).not.toHaveAttribute("aria-invalid");
  expect(registrations).toEqual([]);
});
