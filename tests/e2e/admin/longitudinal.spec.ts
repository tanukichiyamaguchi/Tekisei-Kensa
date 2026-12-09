// 経年比較のタブ（11-7 §5.3）: M7-keinen-40 再受験の依頼 → 受験 → 確認画面 → 作成 → 作成中 → レポートと回答一覧の「経年比較あり」、
// M7-keinen-41 受験回の切り替え、M7-keinen-42 組み合わせ、M7-keinen-43 表示制限（オーナーでない管理者。状態 7 と状態 1。状態 1 で別の
// 画面が作成中のときの読み上げと読み直しも）、M7-keinen-44 1 年経過の帯。狭い幅と axe・焦点の枠（M7-keinen-46・47）は
// longitudinal-layout-a11y.spec.ts。
// 経年比較の生成は、E2E のサーバの環境変数 AI_LONGITUDINAL_PROMPT_VERSION=longitudinal-v1 で有効（e2e.yml。11-6 §3.8・11-7 §5。本番は
// 依頼主の確認まで無効）。作成は 11-6 の経年比較のスタブで、レポートの中身・確認画面の失敗の文・作成中の読み直しの打ち切りは 11-6 の
// M7-ai-41・42（ai-and-pdf.spec.ts）。作成中の表示は、生成の要求を page.route で止めて確かめてから放す。
// つながりは再受験リンク（prev）で登録して作る（画面の専用リンクを別のブラウザのコンテキストで開くか、Emulator のタスク add-reexam）。
// 受験日を 1 年より前にするのは backdate-result（E2E に限った直接書き込み）。前回が既存スタッフの求職者の受験（状態 1）は、アプリと同じ
// リポジトリの関数で組み合わせるタスク link-previous で作る（直接は書かない。11-7 §5 の前提）。見本の氏名は「E2E-経年 見本」と、名字も
// 違う「E2E-別人 一郎」（名字の「E2E-経年」で絞ると、違う氏名の候補が一覧から消える）。
// 受験日の期待は、サーバの送信日時（経年比較の GET の応答）を Asia/Tokyo の日付で書いて求める（並びの中に同じ日が 2 つ以上あれば
// 「 HH:MM」。アプリの関数は使わない）。読み上げの文は、見えない通知の領域（タブの中で 1 つ）に入るまで待つ。コピーの結果を 1.6 秒で
// 戻すことと、作成中の状態の 3 秒ごとの読み直しは、ブラウザの時計（page.clock）を進めて確かめる（時間では待たない）。決定の要求を
// 止めておくのは page.route（放すとそのままサーバへ送る）。別の画面から始めた経年比較の作成中は、アプリと同じリポジトリの関数で作る
// （Emulator のタスク ai-generation）
import type { Locator, Page } from "@playwright/test";

import { emulatorTask } from "../support/admin";
import {
  addReexam,
  aiArea,
  aiGenerationElsewhere,
  answerLink,
  backdateResult,
  expect,
  expectComparison,
  expectLongitudinalScreen,
  grantClipboard,
  holdAiPost,
  linkPrevious,
  loginViaUi,
  longitudinal,
  nextAiPost,
  nextFrames,
  openResultDetail,
  readClipboard,
  rectOf,
  resultDetail,
  rowOf,
  seedEmptyOrg,
  seedExam,
  submitNamed,
  test,
  todayInTokyo,
  watchAiGets,
} from "../support/admin-ui";
import {
  fillRegistration,
  questionsUrl,
  saveStepsViaApi,
  sessionIdFromUrl,
} from "../support/respondent";

/** 見本の氏名（11-7 §5 の前提）。違う氏名は名字も違う見本 */
const SAMPLE_NAME = "E2E-経年 見本";
const OTHER_NAME = "E2E-別人 一郎";
/** 見本の氏名の画面での呼び方（{名字}さん。11-7 §0.4） */
const WHO = "E2E-経年さん";

/** 11-7 §2.18 の文言（KH_TEXTS）のうち、ここで確かめるもの */
const KH = {
  lockTitle: [`前回の受験から、${WHO}は`, "どう変わったでしょうか？"],
  lockYoung: (ym: string) =>
    `再受験の目安は${ym}です。役割が変わった時などは、今すぐ依頼できます。`,
  lockMerits: [
    "伸びた力と、下がった力がひと目でわかる",
    "離職につながる変化を、早めに見つけられる",
    "その人に合った、次の一手が出る",
  ],
  requestButton: "再受験を依頼する",
  requestNote: "ご本人に送るリンクを発行します。この結果はそのまま残ります。",
  pickLink: `${WHO}の過去の受験結果があれば、前回として選ぶ`,
  reqTitle: `${WHO}に再受験を依頼する`,
  reqPill: "受験待ち",
  reqLead: "このリンクから受験すると、この結果が自動で「前回」になります",
  reqLinkHeading: `${WHO}専用のリンク`,
  reqLinkAria: "再受験用リンク",
  copy: "リンクをコピー",
  copied: "コピーしました",
  reqSend: "このリンクをご本人に送ってください。",
  reqFacts: ["受験が終わると、新しい受験結果のページで経年比較レポートを作成できます"],
  back: "← 戻る",
  reqAltNote: "専用リンクを使わずに受けた場合に使います。",
  pickTitle: `${WHO}の別の受験と組み合わせる`,
  pickLead: "同じ人の受験を選ぶと、日付の古いほうを前回として比較します",
  pickHere: "いま開いている結果：",
  pickFind: "氏名で探す",
  pickAria: "組み合わせる受験",
  later: "この結果より後",
  earlier: "この結果より前",
  nameDiffers: "氏名が違います",
  confirmHead: "この組み合わせで比較します",
  prev: "前回",
  now: "今回",
  here: "いま開いている結果",
  confirmNewer: (ymd: string) => `レポートは、新しいほうの受験（${ymd}）のページで作成します。`,
  nameMismatch: ["氏名が一致していません。", "同じ人の受験か", "ご確認ください。"],
  decide: "この組み合わせで決定する",
  deciding: "決定しています…",
  decideNote: "レポートを作成するまでは、選び直せます。",
  linkConflict: "この受験は、すでに別の受験と組み合わされています。選び直してください。",
  readyTitle: "AI 経年比較アドバイザー",
  readyLead: "前回と今回の受験結果を比べて、成長と変化を読み解きます",
  examSince: (span: string) => `受験（前回から${span}）`,
  warnFinal: [
    "レポートは一度作成すると、",
    "作り直しや前回・今回の変更はできません",
    "。前回・今回の日付と氏名を確認してから作成してください。",
  ],
  generate: "経年比較レポートを作成する",
  repick: "比較する受験が違う場合は、選び直す",
  newerTitle: "新しい受験結果があります",
  newerBody: (ymd: string) =>
    `経年比較レポートは、新しい受験（${ymd}）のページで作成・確認できます。`,
  openNth: (nth: string) => `${nth}結果を開く`,
  noteBar: (ymd: string) => `この後に、新しい受験（${ymd}）があります。`,
  switcherLabel: "受験回",
  switcherAria: "受験回の切り替え",
  latest: "最新",
  bandTitle: "前回の回答から1年が経過",
  bandLead: "再受験で、1年間の変化をAIが比較します",
  live: {
    pick: "別の受験を選ぶ画面です",
    req: "再受験のリンクを発行する画面です",
    ready: "レポートを作成できる状態です",
    linked: "組み合わせを決定しました",
  },
} as const;

/** 11-6 §2.15 の経年比較の文言のうち、11-7 の画面と、ここで確かめる作成中に出るもの */
const AI_LONGITUDINAL = {
  hiddenTitle: "このスタッフの経年比較は、責任者のアカウントでのみ表示されます",
  hiddenBody: "必要な場合は、責任者にご確認ください。",
  readyNote:
    "先に「育成・定着AI解説」を作成しておくと、その内容も反映されます（任意）。責任者・幹部向けの参考情報で、本人への共有や人事評価の根拠にはお使いになれません。",
  /** 読み上げ（11-6 §2.6.4 の longitudinal.live）: 押したとき・レポートが出たとき・別の画面で始めた作成中 */
  liveStarted: "経年比較レポートを作成しています。1〜2分ほどかかります",
  liveDone: "経年比較レポートができました",
  liveElsewhere: "別の画面でレポートを作成中です",
  /** 作成中のカードの見出しと本文（11-6 §2.6.6 の longitudinal.generating。この画面で始めた・別の画面で始まった） */
  generatingTitle: "経年比較レポートを作成しています",
  generatingHere: "1〜2分ほどかかります。画面を閉じずに、このままお待ちください。",
  generatingElsewhere: "別の画面から作成が始まっています。終わると、ここに表示されます。",
};

/** 回答一覧の行の「経年比較あり」（11-2 §2.9） */
const LIST_LONGITUDINAL = "経年比較あり";

/** 警告の箱（.warn）の文（左の丸の「！」は読み上げない印なので除く。太字は strong。11-7 §2.5・§2.13） */
const warnText = (warn: Locator): Locator => warn.locator(":scope > span:not(.warn-i)");

/** 1 年経過の帯を出すために受験日を戻す日数（うるう年をまたいでも、1 年を足した日時が今より前になる） */
const OVER_A_YEAR_DAYS = 367;

/** 経年比較の応答（GET …/ai-analysis/longitudinal。11-6 §3.4）のうち、受験日の期待を求めるのに使う項目 */
interface LongitudinalState {
  readonly current: { readonly resultId: string; readonly submittedAt: string };
  readonly previous: { readonly resultId: string; readonly submittedAt: string } | null;
  readonly links: {
    readonly exams: ReadonlyArray<{ readonly resultId: string; readonly submittedAt: string }>;
  };
}

/** 経年比較の応答を読む（画面と同じオーナーの Cookie で。経年比較の GET は監査ログを書かない） */
async function longitudinalState(page: Page, resultId: string): Promise<LongitudinalState> {
  const res = await page.request.get(`/api/v1/admin/results/${resultId}/ai-analysis/longitudinal`);
  expect(res.status()).toBe(200);
  return (await res.json()) as LongitudinalState;
}

/** 送信日時（ISO 8601）の Asia/Tokyo の「YYYY年M月D日」（ゼロ埋めしない）と「HH:MM」（24 時間・ゼロ埋め） */
function tokyoDate(iso: string): { readonly ymd: string; readonly hm: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  return {
    ymd: `${parts.year}年${parts.month}月${parts.day}日`,
    hm: `${parts.hour}:${parts.minute}`,
  };
}

/** 画面の受験日（11-7 §2.6.1）: 並び all の中に同じ日（Asia/Tokyo）が 2 つ以上あれば、後ろに「 HH:MM」を付ける */
function examDate(iso: string, all: readonly string[]): string {
  const { ymd, hm } = tokyoDate(iso);
  return all.filter((other) => tokyoDate(other).ymd === ymd).length >= 2 ? `${ymd} ${hm}` : ymd;
}

/** 組み合わせの要求（POST …/longitudinal/link。11-7 §3.5.3）のパス */
const linkPath = (resultId: string): string =>
  `/api/v1/admin/results/${resultId}/longitudinal/link`;

/** 組み合わせの要求を止める。返す関数で放すと、要求はそのままサーバへ送られる */
async function holdLinkPost(page: Page, resultId: string): Promise<() => void> {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**${linkPath(resultId)}`, async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  return release;
}

/** スクロールする領域 .rd-scroll の内側の余白の下の上端（11-4 §2.1。先頭まで戻す判定の基準。11-7 §2.14） */
const scrollInnerTop = (page: Page): Promise<number> =>
  resultDetail(page).scroll.evaluate(
    (el) => el.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(el).paddingTop),
  );

test("M7-keinen-40 再受験の依頼 → 受験 → 確認画面 → 作成 → レポート: 1 回目のタブはロック画面（見出し 2 行・再受験の目安）。「再受験を依頼する」で専用リンク画面（見出しと札「受験待ち」に焦点・読み上げ・再受験リンク・箇条 1 行で費用なし）。「リンクをコピー」で「コピーしました」になり 1.6 秒で戻る。リンクを別のコンテキストで開いて受験すると、回答一覧は 1 行で「2回目」（「経年比較あり」は無い）。2 回目のタブは確認画面（前回・今回の受験日（同じ日なら時刻つき）・前回から1か月未満・最後の警告・押せる作成のボタンで準備中の注記は無い）。「✦ 経年比較レポートを作成する」で作成中（要求の本文は前回の結果。見出しと本文、読み上げ）→ レポート（読み上げ）。1 回目は新しい受験の案内（「2回目の結果を開く」で経年比較のタブが開き、レポート）。回答一覧は 1 行で「2回目」「経年比較あり」", async ({
  page,
  context,
  browser,
  adminOrg,
}) => {
  test.setTimeout(180_000);
  await grantClipboard(context);
  const first = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
  const reexamLink = `${answerLink(adminOrg.organizationId, "executive")}&prev=${first.resultId}`;
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, first.resultId);
  const ai = aiArea(page);
  const lg = longitudinal(page);

  // 1 回目: タブを押すとロック画面（§2.7）。前回も次の受験も無いので受験回の切り替えは無い
  await ai.tab("longitudinal").click();
  await expect(ai.tab("longitudinal")).toHaveAttribute("aria-selected", "true");
  await expect(ai.panel("longitudinal")).toBeVisible();
  await expectLongitudinalScreen(page, "lock");
  const lockTitle = lg.lockBox.locator("h2");
  await expect(lockTitle).toHaveText(KH.lockTitle.join(""));
  expect(await lockTitle.innerText()).toBe(KH.lockTitle.join("\n"));
  // 受験から 11 か月未満なので、再受験の目安（受験の翌年の同じ月）
  const today = todayInTokyo().iso;
  const nextYearMonth = `${Number(today.slice(0, 4)) + 1}年${Number(today.slice(5, 7))}月`;
  await expect(lg.lockBox.locator("p")).toHaveText(KH.lockYoung(nextYearMonth));
  await expect(lg.lockBox.locator(".lock-list li")).toHaveText([...KH.lockMerits]);
  await expect(lg.lockBox.locator(".cta.amber")).toHaveText(KH.requestButton);
  await expect(lg.lockBox.locator(".sub-note")).toHaveText(KH.requestNote);
  await expect(lg.lockBox.locator(".lk")).toHaveText(KH.pickLink);
  await expect(lg.lockPreview).toHaveAttribute("aria-hidden", "true");
  await expect(lg.switcher).toHaveCount(0);

  // 「再受験を依頼する」→ 専用リンク画面（§2.8）。見出し（札「受験待ち」を含む）に焦点が移り、通知の領域に §2.14 の文
  await lg.lockBox.getByRole("button", { name: KH.requestButton, exact: true }).click();
  await expectLongitudinalScreen(page, "req");
  await expect(lg.heading).toHaveText(`${KH.reqTitle}${KH.reqPill}`);
  await expect(lg.heading.locator(".st-pill")).toHaveText(KH.reqPill);
  await expect(lg.heading).toBeFocused();
  await expect(lg.live).toHaveText(KH.live.req);
  await expect(lg.root.locator(".ih-s")).toHaveText(KH.reqLead);
  await expect(lg.root.locator(".req-h")).toHaveText(KH.reqLinkHeading);
  await expect(lg.url).toHaveValue(reexamLink);
  await expect(lg.url).toHaveJSProperty("readOnly", true);
  await expect(lg.url).toHaveAccessibleName(KH.reqLinkAria);
  await expect(lg.copy).toHaveText(KH.copy);
  await expect(lg.root.locator(".card .sub-note")).toHaveText(KH.reqSend);
  await expect(lg.root.locator(".facts li")).toHaveText([...KH.reqFacts]);
  await expect(lg.root).not.toContainText("費用");
  await expect(lg.root.locator(".card > .lk")).toHaveText(KH.back);
  await expect(lg.root.locator(".alt .lk")).toHaveText(KH.pickLink);
  await expect(lg.root.locator(".alt p")).toHaveText(KH.reqAltNote);

  // 「リンクをコピー」（§2.8）: ブラウザの時計を止めて押す。ボタンは「コピーしました」（.copy.done）で、クリップボードは再受験リンク。
  // 通知の領域にも同じ文。1.6 秒の手前（1.55 秒）では残り、1.6 秒で「リンクをコピー」と元の見た目に戻る
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  await lg.copy.click();
  await expect(lg.copy).toHaveText(KH.copied);
  await expect(lg.copy).toHaveClass("copy done");
  expect(await readClipboard(page)).toBe(reexamLink);
  await page.clock.runFor(1_550);
  await expect(lg.live).toHaveText(KH.copied);
  await expect(lg.copy).toHaveText(KH.copied);
  await page.clock.runFor(50);
  await expect(lg.copy).toHaveText(KH.copy);
  await expect(lg.copy).toHaveClass("copy");
  await page.clock.resume();

  // 専用リンクを別のブラウザのコンテキストで開き、同じ氏名で受験する（11-1 の受験の補助。送信のときに 1 回目とつながる。再受験は
  // 既存スタッフ。11-1 §2.2.8・§2.7.3）
  const examContext = await browser.newContext();
  const exam = await examContext.newPage();
  await exam.goto(reexamLink);
  await expect(exam.getByRole("heading", { level: 1 })).toHaveText("受験者登録(幹部用)");
  await fillRegistration(exam, { name: SAMPLE_NAME });
  await exam.getByTestId("register-submit").click();
  await exam.waitForURL(/\/exam\/[A-Za-z0-9]+$/);
  const sessionId = sessionIdFromUrl(exam.url());
  await exam.getByTestId("start-button").click();
  await exam.waitForURL(questionsUrl(sessionId));
  await saveStepsViaApi(exam, sessionId, 4);
  expect(
    (await exam.request.post(`/api/v1/respondent/sessions/${sessionId}/submit`)).status(),
  ).toBe(200);
  await examContext.close();
  const second = emulatorTask<{
    resultId: string;
    previousResultId: string | null;
    respondentKind: string;
  }>("result-of-session", sessionId);
  expect(second).toMatchObject({ previousResultId: first.resultId, respondentKind: "executive" });

  // 回答一覧（11-2）: 同じ人の受験は 1 行にまとまり、「2回目」。レポートを作成する前なので「経年比較あり」は無い
  await page.goto("/admin");
  const row = rowOf(page, SAMPLE_NAME);
  await expect(row).toHaveCount(1);
  await expect(row.locator(".rl-chip--nth")).toHaveText("2回目");
  await expect(row.locator(".rl-chip--longitudinal")).toHaveCount(0);

  // 2 回目: 経年比較のタブで開くと確認画面（§2.11）。タブを開いたときの読み上げ。前回・今回の受験日は、同じ日なら時刻を付ける
  await openResultDetail(page, second.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.live).toHaveText(KH.live.ready);
  const state = await longitudinalState(page, second.resultId);
  expect(state.previous?.resultId).toBe(first.resultId);
  const pair = [state.previous!.submittedAt, state.current.submittedAt];
  await expect(lg.heading).toHaveText(KH.readyTitle);
  await expect(lg.root.locator(".ih-s")).toHaveText(KH.readyLead);
  await expect(lg.root.locator(".exam:not(.now)")).toHaveText(
    `${KH.prev}${examDate(pair[0]!, pair)}受験`,
  );
  await expect(lg.root.locator(".exam.now")).toHaveText(
    `${KH.now}${examDate(pair[1]!, pair)}${KH.examSince("1か月未満")}`,
  );
  // 警告: 氏名は同じなので氏名の警告は無く、最後はいつも出す警告（太字は strong）
  const warns = lg.root.locator(".warn");
  await expect(warnText(warns.last())).toHaveText(KH.warnFinal.join(""));
  await expect(warns.last().locator("strong")).toHaveText(KH.warnFinal[1]);
  await expect(warns.last().locator(".warn-i")).toHaveText("！");
  await expect(warns.last().locator(".warn-i")).toHaveAttribute("aria-hidden", "true");
  await expect(warns.filter({ hasText: "氏名が一致していません" })).toHaveCount(0);
  // 経年比較は E2E のサーバで有効なので、作成のボタン（「✦ 」は読み上げない）は押せ、準備中の注記は無い（§2.11.1）
  const create = lg.root.getByRole("button", { name: KH.generate, exact: true });
  await expect(create).toBeEnabled();
  await expect(lg.root.locator(".kh-not-ready")).toHaveCount(0);
  await expect(lg.root.locator(".card .sub-note")).toHaveText(AI_LONGITUDINAL.readyNote);
  await expect(lg.error).toHaveCount(0);
  await expect(lg.root.locator(".card > .lk")).toHaveText(KH.repick);

  // 「✦ 経年比較レポートを作成する」→ 作成中（11-6 §2.6.6。生成の要求を止めて確かめる。受験回の切り替えは出さない）。要求の本文は、
  // 確認画面に出している前回（1 回目）の結果（§2.11.1）。押した時点の読み上げ（11-6 §2.6.4）
  const release = await holdAiPost(page, second.resultId, "longitudinal");
  const post = nextAiPost(page, second.resultId, "longitudinal");
  await create.click();
  expect((await post).postDataJSON()).toEqual({ previousResultId: first.resultId });
  await expectLongitudinalScreen(page, "generating");
  await expect(lg.generating.locator("h2")).toHaveText(AI_LONGITUDINAL.generatingTitle);
  await expect(lg.generating.locator("p")).toHaveText(AI_LONGITUDINAL.generatingHere);
  await expect(lg.switcher).toHaveCount(0);
  await expect(lg.live).toHaveText(AI_LONGITUDINAL.liveStarted);

  // 放すと、11-6 のスタブで作成してレポート（状態 4。中身は 11-6 の M7-ai-41）。レポートが出たときの読み上げ。上に受験回の切り替え
  release();
  await expect(lg.report).toBeVisible({ timeout: 30_000 });
  await expectLongitudinalScreen(page, "report");
  await expect(lg.live).toHaveText(AI_LONGITUDINAL.liveDone);
  await expect(lg.switcher).toBeVisible();
  await expect(create).toHaveCount(0);

  // 1 回目: 新しい受験の案内（§2.6.2）。「2回目の結果を開く」で 2 回目の結果詳細が経年比較のタブで開く（URL に ai=longitudinal）
  await openResultDetail(page, first.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "newer");
  await expect(lg.root.locator(".card.moved h2")).toHaveText(KH.newerTitle);
  await expect(lg.root.locator(".card.moved p")).toHaveText(
    KH.newerBody(tokyoDate(state.current.submittedAt).ymd),
  );
  await lg.root.getByRole("button", { name: KH.openNth("2回目の"), exact: true }).click();
  await page.waitForURL(
    (url) =>
      url.pathname === `/admin/results/${second.resultId}` &&
      url.searchParams.get("ai") === "longitudinal",
  );
  await expectLongitudinalScreen(page, "report");
  await expect(ai.tab("longitudinal")).toHaveAttribute("aria-selected", "true");

  // 回答一覧（11-2）: 1 行の「2回目」に、作成したレポートの「経年比較あり」が付く
  await page.goto("/admin");
  await expect(row).toHaveCount(1);
  await expect(row.locator(".rl-chip--nth")).toHaveText("2回目");
  await expect(row.locator(".rl-chip--longitudinal")).toHaveText(LIST_LONGITUDINAL);
});

test("M7-keinen-41 受験回の切り替え（3 回のつながりの 2 回目を比較組織つきで開く）: 「受験回」と 3 つのボタン（受験日は同じ日なら時刻つき）、2 回目に aria-current（押しても何もしない）、3 回目に「最新」。確認画面の上に「この後に、新しい受験（…）があります。」と「3回目の結果を開く」。押すと 3 回目、そこで「1回目」を押すと 1 回目が経年比較のタブで開き、比較組織（scope）が保たれる", async ({
  page,
  adminOrg,
}) => {
  const first = seedExam(adminOrg, 1);
  const second = addReexam(adminOrg, first.resultId, 1);
  const third = addReexam(adminOrg, second.resultId, 1);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, second.resultId, "?scope=organization&ai=longitudinal");
  const lg = longitudinal(page);
  await expectLongitudinalScreen(page, "ready");

  const { exams } = (await longitudinalState(page, second.resultId)).links;
  expect(exams.map((exam) => exam.resultId)).toEqual([
    first.resultId,
    second.resultId,
    third.resultId,
  ]);
  const at = exams.map((exam) => exam.submittedAt);

  // 受験回の切り替え（§2.6.1）: 「受験回」と古い順のボタン。最後の回に札「最新」
  await expect(lg.switcher).toHaveAttribute("role", "group");
  await expect(lg.switcher).toHaveAccessibleName(KH.switcherAria);
  await expect(lg.switcher.locator(".x-l")).toHaveText(KH.switcherLabel);
  await expect(lg.exams).toHaveText([
    `1回目｜${examDate(at[0]!, at)}`,
    `2回目｜${examDate(at[1]!, at)}`,
    `3回目｜${examDate(at[2]!, at)}${KH.latest}`,
  ]);
  await expect(lg.exams.locator(".lt")).toHaveCount(1);
  await expect(lg.exams.nth(2).locator(".lt")).toHaveText(KH.latest);
  await expect(lg.exams.nth(1)).toHaveAttribute("aria-current", "true");
  await expect(lg.exams.nth(1)).toHaveClass("ex on");
  await expect(lg.exams.nth(0)).not.toHaveAttribute("aria-current");
  await expect(lg.exams.nth(2)).not.toHaveAttribute("aria-current");

  // この後に新しい受験があるときの帯（§2.6.3）
  await expect(lg.noteBar.locator("span")).toHaveText(KH.noteBar(tokyoDate(at[2]!).ymd));
  await expect(lg.noteBar.getByRole("button")).toHaveText(KH.openNth("3回目の"));

  // 今開いている回は押しても何もしない（別の結果を開く要求が出ない）
  const opened: string[] = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname.startsWith("/admin/results/")) opened.push(req.url());
  });
  const url = page.url();
  await lg.exams.nth(1).click();
  await nextFrames(page);
  expect(opened).toEqual([]);
  expect(page.url()).toBe(url);

  // 「3回目の結果を開く」→ 3 回目（比較組織と ai=longitudinal を残す）。3 回目に aria-current、次の受験が無いので帯は無い
  const opensWithScope = (resultId: string) => (target: URL) =>
    target.pathname === `/admin/results/${resultId}` &&
    target.searchParams.get("scope") === "organization" &&
    target.searchParams.get("ai") === "longitudinal";
  await lg.noteBar.getByRole("button").click();
  await page.waitForURL(opensWithScope(third.resultId));
  await expectComparison(page, "ready");
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.exams.nth(2)).toHaveAttribute("aria-current", "true");
  await expect(lg.noteBar).toHaveCount(0);
  await expect(resultDetail(page).scope).toHaveValue("organization");

  // 「1回目」→ 1 回目は前回が無く、見える次の受験があるので新しい受験の案内
  await lg.exams.nth(0).click();
  await page.waitForURL(opensWithScope(first.resultId));
  await expectComparison(page, "ready");
  await expectLongitudinalScreen(page, "newer");
  await expect(lg.exams.nth(0)).toHaveAttribute("aria-current", "true");
  await expect(
    lg.root.getByRole("button", { name: KH.openNth("2回目の"), exact: true }),
  ).toBeVisible();
  await expect(resultDetail(page).scope).toHaveValue("organization");
});

test("M7-keinen-42 組み合わせ（専用リンクを使わずに受けた受験）: ロック画面の「…前回として選ぶ」で組み合わせ画面（いま開いている結果・検索欄・候補の札。見出しに焦点・読み上げ）。違う氏名の候補を選ぶと確認の枠と警告、名字で検索すると違う氏名の候補は一覧から消えて選択は残る。新しい候補は注記。古い候補で決定すると確認画面（読み上げ「組み合わせを決定しました」と見出しに焦点。先頭まで戻さない）。「…選び直す」で組み合わせ画面に戻り、選んだ候補がほかの受験の前回になってから決定すると、拒まれた文が出て候補を読み直す", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // 受験の無い組織に、古い順に A（同じ氏名）・B（名字も違う氏名）・今回 X（同じ氏名）・C（同じ氏名・新しい）を送信する
  const org = seedEmptyOrg();
  const a = submitNamed(org.organizationId, SAMPLE_NAME);
  const b = submitNamed(org.organizationId, OTHER_NAME);
  const x = submitNamed(org.organizationId, SAMPLE_NAME);
  const c = submitNamed(org.organizationId, SAMPLE_NAME);
  await loginViaUi(page, org.ownerEmail);
  await openResultDetail(page, x.resultId, "?ai=longitudinal", "none");
  const lg = longitudinal(page);
  await expectLongitudinalScreen(page, "lock");
  const submittedAtOf = async (resultId: string) =>
    (await longitudinalState(page, resultId)).current.submittedAt;
  const at = {
    a: await submittedAtOf(a.resultId),
    b: await submittedAtOf(b.resultId),
    x: await submittedAtOf(x.resultId),
    c: await submittedAtOf(c.resultId),
  };
  const all = [at.x, at.a, at.b, at.c];

  // ロック画面の「…前回として選ぶ」→ 組み合わせ画面（§2.10.1）
  await lg.lockBox.getByRole("button", { name: KH.pickLink, exact: true }).click();
  await expectLongitudinalScreen(page, "pick");
  await expect(lg.heading).toHaveText(KH.pickTitle);
  await expect(lg.heading).toBeFocused();
  await expect(lg.live).toHaveText(KH.live.pick);
  await expect(lg.root.locator(".ih-s")).toHaveText(KH.pickLead);
  await expect(lg.find).toHaveAttribute("placeholder", KH.pickFind);
  await expect(lg.find).toHaveAccessibleName(KH.pickFind);
  await expect(lg.list).toHaveAttribute("role", "radiogroup");
  await expect(lg.list).toHaveAccessibleName(KH.pickAria);
  await expect(lg.rows).toHaveCount(3);
  // いま開いている結果（候補を読み込んだ後は、候補と今回の中に同じ日があれば時刻を付ける）
  await expect(lg.root.locator(".pk-here")).toHaveText(
    `${KH.pickHere}${SAMPLE_NAME}｜${examDate(at.x, all)} 受験`,
  );
  // 候補の行: 札「この結果より後／前」、違う氏名は「氏名が違います」、右端に受験日。選ぶまでは決定のボタンを押せない
  const rowA = lg.rows.filter({ hasText: SAMPLE_NAME }).filter({ hasText: KH.earlier });
  const rowB = lg.rows.filter({ hasText: OTHER_NAME });
  const rowC = lg.rows.filter({ hasText: SAMPLE_NAME }).filter({ hasText: KH.later });
  for (const [row, label, at1, pills] of [
    [rowA, SAMPLE_NAME, at.a, [KH.earlier]],
    [rowB, OTHER_NAME, at.b, [KH.earlier, KH.nameDiffers]],
    [rowC, SAMPLE_NAME, at.c, [KH.later]],
  ] as const) {
    await expect(row).toHaveCount(1);
    await expect(row).toHaveAttribute("role", "radio");
    await expect(row).toHaveAttribute("aria-checked", "false");
    await expect(row.locator(".pn")).toHaveText(label);
    await expect(row.locator(".pr")).toHaveText([...pills]);
    await expect(row.locator(".pd")).toHaveText(`${examDate(at1, all)} 受験`);
  }
  await expect(lg.decide).toHaveText(KH.decide);
  await expect(lg.decide).toBeDisabled();
  await expect(lg.root.locator(".card > .sub-note")).toHaveText(KH.decideNote);
  await expect(lg.confirm).toHaveCount(0);

  // 違う氏名の候補 B（古い）: 確認の枠は 前回 = B・今回 = いま開いている結果。枠の下に氏名の警告（太字「同じ人の受験か」）
  const pairDate = (iso: string, other: string) => examDate(iso, [iso, other]);
  const prevRow = lg.confirm.locator(".cf-r:not(.is-n)");
  const nowRow = lg.confirm.locator(".cf-r.is-n");
  const nameWarn = lg.root.locator(".pk-cf + .warn");
  await rowB.click();
  await expect(rowB).toHaveAttribute("aria-checked", "true");
  await expect(rowB).toHaveClass("pk-row on");
  await expect(lg.confirm.locator(".cf-k")).toHaveText(KH.confirmHead);
  await expect(prevRow).toHaveText(`${KH.prev}${OTHER_NAME}${pairDate(at.b, at.x)} 受験`);
  await expect(nowRow).toHaveText(`${KH.now}${SAMPLE_NAME}${pairDate(at.x, at.b)} 受験${KH.here}`);
  await expect(warnText(nameWarn)).toHaveText(KH.nameMismatch.join(""));
  await expect(nameWarn.locator("strong")).toHaveText(KH.nameMismatch[1]);
  await expect(nameWarn.locator(".warn-i")).toHaveText("！");
  await expect(nameWarn.locator(".warn-i")).toHaveAttribute("aria-hidden", "true");
  await expect(lg.decide).toBeEnabled();

  // 名字で検索すると違う氏名の候補 B は一覧から消えるが、選択は残る（確認の枠と警告はそのまま）
  await lg.find.fill("E2E-経年");
  await expect(lg.rows).toHaveCount(2);
  await expect(rowB).toHaveCount(0);
  await expect(prevRow).toHaveText(`${KH.prev}${OTHER_NAME}${pairDate(at.b, at.x)} 受験`);
  await expect(warnText(nameWarn)).toHaveText(KH.nameMismatch.join(""));
  await expect(lg.find).toBeFocused();

  // 新しい候補 C: 前回 = いま開いている結果・今回 = C。注記「レポートは、新しいほうの受験（…）のページで作成します。」。警告は無い
  await rowC.click();
  await expect(rowC).toHaveAttribute("aria-checked", "true");
  await expect(prevRow).toHaveText(
    `${KH.prev}${SAMPLE_NAME}${pairDate(at.x, at.c)} 受験${KH.here}`,
  );
  await expect(nowRow).toHaveText(`${KH.now}${SAMPLE_NAME}${pairDate(at.c, at.x)} 受験`);
  await expect(lg.confirm.locator(".cf-note")).toHaveText(KH.confirmNewer(tokyoDate(at.c).ymd));
  await expect(nameWarn).toHaveCount(0);

  // 古い候補 A で決定する → 確認画面（前回 = A）。読み上げは「組み合わせを決定しました」、焦点は確認画面の見出し（body に落ちない）。
  // 決定のときは先頭まで戻さない（§2.14 の 1.1 版）: パネルの先頭をスクロールする領域の上端より上へ出してから決定し、領域の位置が
  // 変わらないことを見る（決定のボタンは見えている）
  await rowA.click();
  await expect(lg.confirm.locator(".cf-note")).toHaveCount(0);
  await expect(prevRow).toHaveText(`${KH.prev}${SAMPLE_NAME}${pairDate(at.a, at.x)} 受験`);
  const scroll = resultDetail(page).scroll;
  const innerTop = await scrollInnerTop(page);
  const by = (await rectOf(lg.root)).top - innerTop + 40;
  await scroll.evaluate((el, dy) => el.scrollBy(0, dy), by);
  const scrolledTop = await scroll.evaluate((el) => el.scrollTop);
  expect((await rectOf(lg.root)).top).toBeLessThan(innerTop);
  await expect(lg.decide).toBeInViewport({ ratio: 1 });
  await lg.decide.click();
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.live).toHaveText(KH.live.linked);
  await expect(lg.heading).toHaveText(KH.readyTitle);
  await expect(lg.heading).toBeFocused();
  await nextFrames(page);
  // 先頭まで戻すと、パネルの先頭は目次の下に出て、領域の位置は 40px 以上動く。戻さないときも、画面の置き換えの後に位置が 1px ほど
  // 動くことがある（端数の丸めなど。CI で見た）ので、パネルの先頭が上端より上のままであることと、2px までの違いで確かめる
  expect((await rectOf(lg.root)).top).toBeLessThan(innerTop);
  expect(Math.abs((await scroll.evaluate((el) => el.scrollTop)) - scrolledTop)).toBeLessThanOrEqual(
    2,
  );
  await expect(lg.exams).toHaveCount(2);
  await expect(lg.root.locator(".exam:not(.now)")).toHaveText(
    `${KH.prev}${pairDate(at.a, at.x)}受験`,
  );

  // 「…選び直す」→ 組み合わせ画面（候補を読み直す。今の前回 A は候補に出ない）
  await lg.root.getByRole("button", { name: KH.repick, exact: true }).click();
  await expectLongitudinalScreen(page, "pick");
  await expect(lg.heading).toBeFocused();
  await expect(lg.live).toHaveText(KH.live.pick);
  await expect(lg.rows).toHaveCount(2);
  await expect(rowA).toHaveCount(0);

  // B を選んでから、B をほかの受験の前回にしておく（再受験。Emulator のタスク）と、決定は拒まれる（409）。文を出し、選択を空にして
  // 候補を読み直す（B は消える）。焦点は組み合わせ画面の見出しのまま
  await rowB.click();
  await expect(rowB).toHaveAttribute("aria-checked", "true");
  addReexam(org, b.resultId, 51);
  await lg.decide.click();
  const error = lg.root.locator(".err");
  await expect(error).toHaveText(KH.linkConflict);
  await expect(error).toHaveAttribute("role", "alert");
  await expect(lg.rows).toHaveCount(1);
  await expect(rowB).toHaveCount(0);
  await expect(rowC).toHaveCount(1);
  await expect(lg.root.locator('.pk-row[aria-checked="true"]')).toHaveCount(0);
  await expect(lg.confirm).toHaveCount(0);
  await expect(lg.decide).toBeDisabled();
  await expect(lg.heading).toBeFocused();
  await expectLongitudinalScreen(page, "pick");
});

test("M7-keinen-42 決定の処理中に「← 戻る」で組み合わせ画面を閉じても、後から届いた成功の応答で基本の状態を置き換える（ロック画面 → 確認画面。読み上げ「組み合わせを決定しました」と確認画面の見出しに焦点。11-7 §2.10.4 の 1.1 版）", async ({
  page,
}) => {
  // 受験の無い組織に、古い順に A（同じ氏名）と今回 X を送信する
  const org = seedEmptyOrg();
  const a = submitNamed(org.organizationId, SAMPLE_NAME);
  const x = submitNamed(org.organizationId, SAMPLE_NAME);
  await loginViaUi(page, org.ownerEmail);
  await openResultDetail(page, x.resultId, "?ai=longitudinal", "none");
  const lg = longitudinal(page);
  await expectLongitudinalScreen(page, "lock");
  const release = await holdLinkPost(page, x.resultId);

  // 組み合わせ画面で A を選んで決定する。要求は止めてあるので「決定しています…」のまま
  await lg.lockBox.getByRole("button", { name: KH.pickLink, exact: true }).click();
  await expectLongitudinalScreen(page, "pick");
  await lg.rows.filter({ hasText: KH.earlier }).click();
  const posted = page.waitForRequest(
    (req) => req.method() === "POST" && new URL(req.url()).pathname === linkPath(x.resultId),
  );
  await lg.decide.click();
  await posted;
  await expect(lg.decide).toHaveText(KH.deciding);
  await expect(lg.decide).toBeDisabled();

  // 処理中に「← 戻る」: 組み合わせ画面を閉じてロック画面に戻る（見出しに焦点）
  await lg.root.getByRole("button", { name: KH.back, exact: true }).click();
  await expectLongitudinalScreen(page, "lock");
  await expect(lg.heading).toBeFocused();

  // 止めていた要求を放す: サーバは組み合わせを書いて 200。パネルはその応答で確認画面（前回 = A）になり、読み上げと見出しへの焦点
  const responded = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" && new URL(res.url()).pathname === linkPath(x.resultId),
  );
  release();
  expect((await responded).status()).toBe(200);
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.live).toHaveText(KH.live.linked);
  await expect(lg.heading).toHaveText(KH.readyTitle);
  await expect(lg.heading).toBeFocused();
  expect((await longitudinalState(page, x.resultId)).previous?.resultId).toBe(a.resultId);
});

test("M7-keinen-42 決定の処理中にほかのタブへ切り替え、パネルが隠れている間に成功の応答が届いても、矢印のキーで経年比較のタブへ戻したときに焦点はタブに残り、読み上げは「組み合わせを決定しました」だけ（「レポートを作成できる状態です」は入れない。11-7 §2.10.4・§2.14 の 1.1 版）", async ({
  page,
}) => {
  // 受験の無い組織に、古い順に A（同じ氏名）と今回 X を送信する
  const org = seedEmptyOrg();
  const a = submitNamed(org.organizationId, SAMPLE_NAME);
  const x = submitNamed(org.organizationId, SAMPLE_NAME);
  await loginViaUi(page, org.ownerEmail);
  await openResultDetail(page, x.resultId, "?ai=longitudinal", "none");
  const lg = longitudinal(page);
  const ai = aiArea(page);
  await expectLongitudinalScreen(page, "lock");
  const release = await holdLinkPost(page, x.resultId);

  // 組み合わせ画面で A を選んで決定する。要求は止めてあるので「決定しています…」のまま
  await lg.lockBox.getByRole("button", { name: KH.pickLink, exact: true }).click();
  await expectLongitudinalScreen(page, "pick");
  await lg.rows.filter({ hasText: KH.earlier }).click();
  const posted = page.waitForRequest(
    (req) => req.method() === "POST" && new URL(req.url()).pathname === linkPath(x.resultId),
  );
  await lg.decide.click();
  await posted;
  await expect(lg.decide).toHaveText(KH.deciding);

  // 処理中に、キーボードでタブの行へ移り、左の矢印で育成・定着のタブを選ぶ（経年比較のパネルは隠れる）
  await ai.tab("longitudinal").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(ai.tab("training")).toBeFocused();
  await expect(ai.tab("training")).toHaveAttribute("aria-selected", "true");
  await expect(ai.panel("longitudinal")).toBeHidden();

  // 止めていた要求を放す: サーバは組み合わせを書いて 200。パネルは隠れたまま、状態だけが確認画面になる（焦点はタブのまま）
  const responded = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" && new URL(res.url()).pathname === linkPath(x.resultId),
  );
  release();
  expect((await responded).status()).toBe(200);
  await expectLongitudinalScreen(page, "ready");
  await expect(ai.tab("training")).toBeFocused();

  // 右の矢印で経年比較のタブへ戻す: 焦点はタブに残り（確認画面の見出しへ移さない）、読み上げは「組み合わせを決定しました」
  await page.keyboard.press("ArrowRight");
  await expect(ai.tab("longitudinal")).toHaveAttribute("aria-selected", "true");
  await expect(ai.panel("longitudinal")).toBeVisible();
  await expect(lg.live).toHaveText(KH.live.linked);
  await expect(ai.tab("longitudinal")).toBeFocused();
  await expect(lg.heading).toHaveText(KH.readyTitle);
  await expect(lg.heading).not.toBeFocused();
  expect((await longitudinalState(page, x.resultId)).previous?.resultId).toBe(a.resultId);
});

test("M7-keinen-43 表示制限（オーナーでない管理者）: 既存スタッフの 2 回目がある求職者の 1 回目（状態 7）と、前回が既存スタッフの求職者の受験（オーナーが組み合わせたもの。状態 1）は、見出しと本文だけ（受験回の切り替え・ボタン・ほかの受験の氏名が無い）。オーナーで開くと新しい受験の案内・確認画面", async ({
  page,
  browser,
  adminOrg,
}) => {
  // 状態 7: 求職者の 1 回目 A と、その再受験（既存スタッフ）
  const a = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
  addReexam(adminOrg, a.resultId, 51);
  // 状態 1: seed の既存スタッフの受験 E（テストテスト 09）を、後の求職者の受験 Y の前回にする
  const e = seedExam(adminOrg, 9);
  const y = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
  linkPrevious(adminOrg, y.resultId, e.resultId);

  await loginViaUi(page, adminOrg.adminEmail);
  const lg = longitudinal(page);
  for (const [label, resultId, screen] of [
    ["状態 7（次の受験が見えない）", a.resultId, "hiddenNext"],
    ["状態 1（前回が既存スタッフ）", y.resultId, "hidden"],
  ] as const) {
    await openResultDetail(page, resultId, "?ai=longitudinal", "none");
    await expectLongitudinalScreen(page, screen, label);
    await expect(lg.root.locator(".card.moved h2"), label).toHaveText(AI_LONGITUDINAL.hiddenTitle);
    await expect(lg.root.locator(".card.moved p"), label).toHaveText(AI_LONGITUDINAL.hiddenBody);
    // 見出しと本文だけ（通知の領域は空）
    await expect(lg.root, label).toHaveText(
      `${AI_LONGITUDINAL.hiddenTitle}${AI_LONGITUDINAL.hiddenBody}`,
    );
    await expect(lg.switcher, label).toHaveCount(0);
    await expect(lg.root.getByRole("button"), label).toHaveCount(0);
  }

  // オーナー（別のブラウザのコンテキスト）: A は新しい受験の案内、Y は確認画面
  const ownerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const owner = await ownerContext.newPage();
  await loginViaUi(owner, adminOrg.ownerEmail);
  await openResultDetail(owner, a.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(owner, "newer", "オーナーの A");
  await openResultDetail(owner, y.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(owner, "ready", "オーナーの Y");
  await ownerContext.close();
});

test("M7-keinen-43 表示制限（状態 1）で、経年比較を別の画面で作成中: オーナーには、経年比較のタブを選ぶ前から 11-6 のフックの読み上げの文「別の画面でレポートを作成中です」がパネルの通知の領域に入り、状態を 3 秒ごとに読み直す（GET …/ai-analysis/longitudinal）。オーナーでない管理者には、タブを開いても表示制限の見出しと本文だけで、通知の領域は空のまま、状態を読み直さない（K-29。11-6 §2.6.4・§2.6.5 の 1.3 版）", async ({
  page,
  browser,
  adminOrg,
}) => {
  // 状態 1: seed の既存スタッフの受験 E（テストテスト 09）を、後の求職者の受験 Y の前回にし、Y の経年比較を別の画面で作成中にする
  const e = seedExam(adminOrg, 9);
  const y = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
  linkPrevious(adminOrg, y.resultId, e.resultId);
  aiGenerationElsewhere(adminOrg, y.resultId, "start", "", "longitudinal");

  // オーナー（別のブラウザのコンテキスト）: 前回が見えるので作成中（状態 2。11-6 の作成中のカードで、本文は別の画面で始まった旨）。
  // 経年比較のタブを選ばずに開く（タブを開いたときの読み上げではなく、フックの文が入ることを見る）
  const ownerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const owner = await ownerContext.newPage();
  await loginViaUi(owner, adminOrg.ownerEmail);
  const ownerGets = watchAiGets(owner, y.resultId, "longitudinal");
  await owner.clock.install();
  await openResultDetail(owner, y.resultId);
  await expect(aiArea(owner).tab("recruitment")).toHaveAttribute("aria-selected", "true");
  await expectLongitudinalScreen(owner, "generating", "オーナーの Y");
  const ownerLive = longitudinal(owner).live;
  await expect(ownerLive).toHaveText(AI_LONGITUDINAL.liveElsewhere);
  await expect(longitudinal(owner).generating.locator("p")).toHaveText(
    AI_LONGITUDINAL.generatingElsewhere,
  );
  await expect(longitudinal(owner).root.locator(".sr")).toHaveCount(1);
  const polled = owner.waitForRequest(
    (req) =>
      req.method() === "GET" &&
      new URL(req.url()).pathname ===
        `/api/v1/admin/results/${y.resultId}/ai-analysis/longitudinal`,
  );
  await owner.clock.fastForward(3_000);
  await polled;
  expect(ownerGets.length).toBeGreaterThanOrEqual(1);
  await ownerContext.close();

  // オーナーでない管理者: 表示制限（状態 1）。時計を読み直しの間隔より先へ 2 回進めても、読み直さず、通知の領域は空のまま
  await loginViaUi(page, adminOrg.adminEmail);
  const gets = watchAiGets(page, y.resultId, "longitudinal");
  await page.clock.install();
  await openResultDetail(page, y.resultId, "?ai=longitudinal", "none");
  const lg = longitudinal(page);
  await expectLongitudinalScreen(page, "hidden");
  for (let i = 0; i < 2; i += 1) {
    await page.clock.fastForward(3_000);
    await nextFrames(page);
  }
  await expect(lg.live).toHaveText("");
  await expect(lg.root).toHaveText(`${AI_LONGITUDINAL.hiddenTitle}${AI_LONGITUDINAL.hiddenBody}`);
  expect(gets).toEqual([]);
});

test("M7-keinen-44 1 年経過の帯: 受験日を 1 年より前にした結果では、枠の上の行の右に帯（読み上げないアイコン・2 行・「再受験を依頼する」）。押すと AI 解説の領域が経年比較のタブになり、専用リンク画面が開いて見出しに焦点（読み上げ）、パネルの先頭がスクロールする領域の中で目次の下に見える。次の受験がある受験と 1 年未満の受験には帯が無い", async ({
  page,
  adminOrg,
}) => {
  const overAYear = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
  backdateResult(overAYear.resultId, OVER_A_YEAR_DAYS);
  const withNext = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
  addReexam(adminOrg, withNext.resultId, 51);
  backdateResult(withNext.resultId, OVER_A_YEAR_DAYS);
  const young = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
  await loginViaUi(page, adminOrg.ownerEmail);
  const rd = resultDetail(page);
  const ai = aiArea(page);
  const lg = longitudinal(page);

  // 帯（§2.9）: 「回答一覧に戻る」と同じ行の右
  await openResultDetail(page, overAYear.resultId);
  await expect(lg.band).toBeVisible();
  await expect(lg.band.locator("svg.rd-band-i")).toHaveAttribute("aria-hidden", "true");
  await expect(lg.band.locator(".rd-band-t1")).toHaveText(KH.bandTitle);
  await expect(lg.band.locator(".rd-band-t2")).toHaveText(KH.bandLead);
  await expect(lg.bandButton).toHaveText(KH.requestButton);
  const back = await rectOf(rd.back);
  const band = await rectOf(lg.band);
  expect(band.left).toBeGreaterThan(back.right);
  expect(band.top).toBeLessThan(back.bottom);
  expect(band.bottom).toBeGreaterThan(back.top);
  await expect(ai.tab("recruitment")).toHaveAttribute("aria-selected", "true");

  // AI 解説の領域をスクロールで画面の外（上）へ出してから押す: 経年比較のタブを選び、専用リンク画面を開き、見出しに焦点を移して
  // 読み上げ、パネルの先頭を目次の下に合わせる（§2.9・§2.14）
  await rd.scroll.evaluate((el) => el.scrollTo(0, 1_500));
  expect((await rectOf(ai.root)).bottom).toBeLessThan((await rectOf(rd.scroll)).top);
  await lg.bandButton.click();
  await expect(ai.tab("longitudinal")).toHaveAttribute("aria-selected", "true");
  await expectLongitudinalScreen(page, "req");
  await expect(lg.heading).toHaveText(`${KH.reqTitle}${KH.reqPill}`);
  await expect(lg.heading).toBeFocused();
  await expect(lg.live).toHaveText(KH.live.req);
  await expect
    .poll(async () => {
      const root = await rectOf(lg.root);
      const toc = await rectOf(rd.toc);
      const scroll = await rectOf(rd.scroll);
      return root.top >= toc.bottom - 0.5 && root.top < scroll.bottom;
    })
    .toBe(true);

  // 次の受験がある受験（1 年より前でも）と、1 年未満の受験には帯が無い
  for (const [label, resultId] of [
    ["次の受験がある受験", withNext.resultId],
    ["1 年未満の受験", young.resultId],
  ] as const) {
    await openResultDetail(page, resultId);
    await expect(rd.back, label).toBeVisible();
    await expect(lg.band, label).toHaveCount(0);
  }
});
