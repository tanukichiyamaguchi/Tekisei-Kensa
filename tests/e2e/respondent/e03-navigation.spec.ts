// M7-exam-46 未回答、M7-exam-47 自動保存と再開・旧ページの URL・旧キーの下書きの取り込み（11-1 §5.3、総論 5.4 の完了条件）と、ID なしの確かめ
// 2 つ（JS が動き出す前の操作、前に開いた受験画面へ「戻る」で戻ったとき）
import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../support/fixtures";

import { holdPath, watchPageErrors } from "../support/admin-ui";
import { questionNosOfStep } from "../support/questions";
import {
  answerCurrentStep,
  computed,
  expectStep,
  linkUrl,
  openQuestions,
  questionsUrl,
  recordAnswerBodies,
  recordApiCalls,
  registerViaApi,
  startViaApi,
} from "../support/respondent";

/** 設問の選択肢（丸） */
const choiceOf = (page: Page, questionNo: number, code: number): Locator =>
  page.getByTestId(`choice-${questionNo}-${code}`);
/** 未送信の選択が無くなるのを待つ（保存が済むと、退避が消える） */
const expectAllSaved = (page: Page): Promise<void> =>
  expect.poll(() => page.evaluate(() => Object.keys(sessionStorage))).toEqual([]);

test.describe("M7-exam-46 未回答", () => {
  test("Step 1 で Q10 だけ未回答のまま「次へ」を押すと進まず、Q10 に印を付けて最初の選択肢へ。回答すると消え、「次へ」で Step 2", async ({
    page,
    organizationId,
  }) => {
    await openQuestions(page, organizationId);
    await expectStep(page, 1);
    await answerCurrentStep(page, 1, { skip: [10] });
    const calls = recordApiCalls(page);
    await page.getByTestId("next-button").click();

    await expectStep(page, 1);
    const q10 = page.getByTestId("question-10");
    await expect(q10).toHaveAttribute("data-unanswered", "true");
    await expect(q10.locator("legend")).toHaveText(/^10\. /);
    expect(await computed(q10.locator("legend"), "color")).toBe("rgb(221, 13, 13)");
    await expect(q10.getByText("回答してください")).toBeVisible();
    expect(await computed(q10.getByText("回答してください"), "color")).toBe("rgb(221, 13, 13)");
    await expect(page.getByTestId("choice-10-1")).toBeFocused();
    await expect(page.getByTestId("choice-10-1")).toHaveAttribute("aria-describedby", "q10-error");
    await expect(q10).toBeInViewport();
    await expect(page.locator("[data-unanswered=true]")).toHaveCount(1);
    expect(calls.filter((c) => !c.endsWith("/answers"))).toEqual([]);

    // 回答した時点で印が消える。「次へ」で Step 2
    await page.getByTestId("choice-10-2").check();
    await expect(q10).not.toHaveAttribute("data-unanswered", "true");
    await expect(q10.getByText("回答してください")).toHaveCount(0);
    await page.getByTestId("next-button").click();
    await expectStep(page, 2);
    // 次のステップの見出しにフォーカスを移す
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  });

  test("Step 4 の「送信する」でも、未回答があれば送信せずに印を付ける", async ({
    page,
    organizationId,
  }) => {
    await openQuestions(page, organizationId, 3);
    await expectStep(page, 4);
    const last = questionNosOfStep(4).at(-1) ?? 144;
    await answerCurrentStep(page, 4, { skip: [last] });
    const calls = recordApiCalls(page);
    await page.getByTestId("submit-button").click();
    await expectStep(page, 4);
    await expect(page.getByTestId(`question-${last}`)).toHaveAttribute("data-unanswered", "true");
    await expect(page.getByTestId(`choice-${last}-1`)).toBeFocused();
    await expect(page.getByTestId("loading-overlay")).toHaveCount(0);
    expect(calls.filter((c) => c.endsWith("/submit"))).toEqual([]);
  });
});

test.describe("M7-exam-47 自動保存と再開", () => {
  test("選ぶたびに保存し、再読み込みしても選んだまま。Step 2 で開き直すと Step 2。ブラウザの戻るで Step 1 が出ない。「次へ」で採点の API を呼ばない", async ({
    page,
    organizationId,
  }) => {
    const sessionId = await registerViaApi(page, organizationId);
    await startViaApi(page, sessionId);
    // 履歴に受験者登録の画面を積んでから受験画面を開く（戻るの確かめのため）
    await page.goto(linkUrl(organizationId, "user"));
    await page.goto(`/exam/${sessionId}/questions`);
    await expectStep(page, 1);

    const bodies = recordAnswerBodies(page);
    const chosen = questionNosOfStep(1).slice(0, 10);
    for (const q of chosen) {
      // 選ぶたびに PUT …/answers（その設問を含む 1 本）
      const saved = page.waitForResponse(
        (res) => res.request().method() === "PUT" && res.url().endsWith("/answers"),
      );
      await page.getByTestId(`choice-${q}-4`).check();
      expect((await saved).status()).toBe(200);
    }
    expect(bodies).toHaveLength(10);
    for (const [i, body] of bodies.entries()) {
      expect(body).toEqual({ stepNo: 1, answers: [{ questionNo: chosen[i], choiceCode: 4 }] });
    }

    await page.reload();
    await expectStep(page, 1);
    for (const q of chosen) await expect(page.getByTestId(`choice-${q}-4`)).toBeChecked();

    await answerCurrentStep(page, 1, { count: 41, skip: chosen });
    const calls = recordApiCalls(page);
    await page.getByTestId("next-button").click();
    await expectStep(page, 2);
    expect(calls.filter((c) => !c.endsWith("/answers"))).toEqual([]);

    // Step 2 で開き直すと Step 2（Step 1 に戻らない）
    await page.reload();
    await expectStep(page, 2);
    // ブラウザの戻るは受験画面の前の画面（受験者登録）。Step 1 は出ない
    await page.goBack();
    await expect(page.getByTestId("registration-form")).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(questionsUrl(sessionId));
    await expectStep(page, 2);
  });

  test("旧ページの URL は受験画面へリダイレクトし、旧キーの下書き（保存前の選択）を取り込んで保存してから旧キーを消す", async ({
    page,
    organizationId,
  }) => {
    const sessionId = await registerViaApi(page, organizationId);
    await startViaApi(page, sessionId);
    for (const legacy of ["1", "3", "20", "3/4"]) {
      await page.goto(`/exam/${sessionId}/questions/${legacy}`);
      await expect(page).toHaveURL(questionsUrl(sessionId));
      await expectStep(page, 1);
    }

    // M7 より前の画面の退避（tk_exam_draft:{sessionId}:{pageNo}）と「戻る」用のキー、ほかのセッションの旧キー
    await page.goto(linkUrl(organizationId, "user"));
    await page.evaluate((id) => {
      sessionStorage.setItem(`tk_exam_draft:${id}:1`, JSON.stringify({ 5: 2, 6: 4, 145: 1 }));
      sessionStorage.setItem(`tk_exam_draft:${id}:7`, JSON.stringify({ 50: 5, 51: 6 }));
      sessionStorage.setItem(`tk_exam_flash:${id}`, "1");
      sessionStorage.setItem("tk_exam_draft:OtherSession0000001:1", JSON.stringify({ 1: 1 }));
    }, sessionId);

    const bodies = recordAnswerBodies(page);
    await page.goto(`/exam/${sessionId}/questions/3`);
    await expect(page).toHaveURL(questionsUrl(sessionId));
    await expectStep(page, 1);
    await expect(page.getByTestId("choice-5-2")).toBeChecked();
    await expect(page.getByTestId("choice-6-4")).toBeChecked();
    // 取り込んだ選択はステップごとに保存する（設問番号 145 や値 6 は捨てる）
    await expect
      .poll(() => bodies.map((b) => JSON.stringify(b)).sort())
      .toEqual(
        [
          {
            stepNo: 1,
            answers: [
              { questionNo: 5, choiceCode: 2 },
              { questionNo: 6, choiceCode: 4 },
            ],
          },
          { stepNo: 2, answers: [{ questionNo: 50, choiceCode: 5 }] },
        ]
          .map((b) => JSON.stringify(b))
          .sort(),
      );
    // 旧キーと「戻る」用のキーは消え、ほかのセッションの旧キーは残る。保存が済んだ退避も消える
    await expect
      .poll(() => page.evaluate(() => Object.keys(sessionStorage).sort()))
      .toEqual(["tk_exam_draft:OtherSession0000001:1"]);
    await page.reload();
    await expect(page.getByTestId("choice-50-5")).toHaveCount(0); // Step 2 の設問は出ない（Step 1 のまま）
    await expect(page.getByTestId("choice-5-2")).toBeChecked();
  });
});

test("ID なし JS が動き出す前の操作（11-1 §2.4.5）: 受験画面で、JS が届く前に選んだ丸（押した丸と、矢印キーで選んだ丸）が、JS が届いたあとも残り、1 回にまとめて保存される。矢印キーで選んだ丸の焦点もそのまま。ほかの設問を選んでも、読み込み直しても消えず、答えた設問として「次へ」で進める（丸に焦点があるまま次のステップになっても、見出しに焦点が移る）", async ({
  page,
  organizationId,
}) => {
  const pageErrors = watchPageErrors(page);
  const sessionId = await registerViaApi(page, organizationId);
  await startViaApi(page, sessionId);
  // Step 1 の Q1〜Q3 だけを、未回答のまま残しておく
  const saved = await page.request.put(`/api/v1/respondent/sessions/${sessionId}/answers`, {
    data: {
      stepNo: 1,
      answers: questionNosOfStep(1)
        .slice(3)
        .map((questionNo) => ({ questionNo, choiceCode: 3 })),
    },
  });
  expect(saved.status()).toBe(200);
  const bodies = recordAnswerBodies(page);
  const choice = (questionNo: number, code: number) => choiceOf(page, questionNo, code);

  // サーバの描画だけの画面で、Q1 は丸を押し、Q2 は矢印キーで選ぶ（焦点は、選んだ丸）
  const release = await holdPath(page, (path) => /^\/_next\/static\/.*\.js$/.test(path));
  await page.goto(`/exam/${sessionId}/questions`, { waitUntil: "commit" });
  await choice(1, 4).check();
  await choice(2, 1).focus();
  await page.keyboard.press("ArrowDown");
  await expect(choice(2, 2)).toBeChecked();
  expect(bodies).toEqual([]);

  // JS が届くと、2 問を受け取って保存する
  await release();
  await expect
    .poll(() => bodies)
    .toEqual([
      {
        stepNo: 1,
        answers: [
          { questionNo: 1, choiceCode: 4 },
          { questionNo: 2, choiceCode: 2 },
        ],
      },
    ]);
  await expect(choice(2, 2)).toBeFocused();
  await expectAllSaved(page);

  // ほかの設問を選び直しても、読み込み直しても消えない
  await choice(5, 5).check();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toEqual({ stepNo: 1, answers: [{ questionNo: 5, choiceCode: 5 }] });
  await expect(choice(1, 4)).toBeChecked();
  await expect(choice(2, 2)).toBeChecked();
  await expectAllSaved(page);
  await page.reload();
  await expectStep(page, 1);
  await expect(choice(1, 4)).toBeChecked();
  await expect(choice(2, 2)).toBeChecked();
  await expect(choice(5, 5)).toBeChecked();

  // 残りの Q3 も矢印キーで選び、焦点を丸に置いたまま「次へ」を押す（読み上げソフトの操作のように、焦点が動かない押し方）
  await choice(3, 1).focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => bodies.length).toBe(3);
  await expect(choice(3, 2)).toBeFocused();
  await page.getByTestId("next-button").dispatchEvent("click");
  await expectStep(page, 2);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();

  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("ID なし 前に開いた受験画面へ、ブラウザの「戻る」で戻ったとき（11-1 §2.4.5・§2.4.8）: 開き直したあとに選び直した回答と、新しく選んだ回答が出る（ブラウザが、前の画面の丸を戻さない）。戻っただけでは何も送らず、保存した回答も変わらない", async ({
  page,
  organizationId,
}) => {
  const sessionId = await registerViaApi(page, organizationId);
  await startViaApi(page, sessionId);
  const url = `/exam/${sessionId}/questions`;
  const bodies = recordAnswerBodies(page);
  /** 選んで、保存が済むのを待つ */
  const choose = async (questionNo: number, code: number) => {
    const before = bodies.length;
    await choiceOf(page, questionNo, code).check();
    await expect.poll(() => bodies.length).toBeGreaterThan(before);
    await expectAllSaved(page);
  };

  // Q1 を選んで離れ、同じ URL を開き直して、Q1 を選び直し、Q2 も選ぶ
  await page.goto(url);
  await choose(1, 3);
  await page.goto(linkUrl(organizationId, "user"));
  await page.goto(url);
  await expect(choiceOf(page, 1, 3)).toBeChecked();
  await choose(1, 5);
  await choose(2, 4);
  const sent = bodies.length;

  // 初めに開いた受験画面へ、2 回戻る
  await page.goBack();
  await expect(page.getByTestId("registration-form")).toBeVisible();
  await page.goBack();
  await expectStep(page, 1);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused(); // JS が動き出した
  await expect(choiceOf(page, 1, 5)).toBeChecked();
  await expect(choiceOf(page, 2, 4)).toBeChecked();

  // 送るのは、続けて選んだ Q3 だけ（送信は 1 本ずつなので、戻ったときに送っていれば、その前に並ぶ）
  await choose(3, 2);
  expect(bodies.slice(sent)).toEqual([{ stepNo: 1, answers: [{ questionNo: 3, choiceCode: 2 }] }]);
  await page.reload();
  for (const [questionNo, code] of [
    [1, 5],
    [2, 4],
    [3, 2],
  ] as const) {
    await expect(choiceOf(page, questionNo, code)).toBeChecked();
  }
});
