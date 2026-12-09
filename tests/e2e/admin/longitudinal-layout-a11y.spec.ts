// 経年比較のタブ（11-7 §5.3）の M7-keinen-46 狭い幅（K-22。§2.15）と、M7-keinen-47 アクセシビリティと焦点の見た目（K-48〜K-50。§2.5・
// §2.14）。axe は color-contrast も検査し、対象から外すのは押せない状態の表示（axe は disabled の属性の部品を調べない。選ぶ前の押せない
// 決定のボタン .cta[disabled]。確認画面の作成のボタンは、E2E のサーバで経年比較が有効（e2e.yml の AI_LONGITUDINAL_PROMPT_VERSION）
// なので押せる形で検査する）と、ロック画面のぼかした見本 .lock-prev の文字（付随の文字）と文字のロゴ「適性検査」だけ
// （expectAccessibleAdmin）。axe をかける画面: ロック画面と 1 年経過の帯・専用リンク画面・組み合わせ画面（候補と選んだ状態）・確認画面・
// 新しい受験の案内（状態 6）・表示制限（オーナーでない管理者の状態 7 と状態 1）。11-6 の作成中・レポートの axe は 11-6 の M7-ai-50
// （ai-layout-a11y.spec.ts）。
// 焦点の枠: 候補の行は行の内側（#2C3540 の 2px。outline-offset -4px）、検索欄と 1 年経過の帯のボタンは管理画面に共通の焦点の枠
// （#3F8DA5）、主ボタン（確認画面の押せる作成のボタンを含む）・文字のリンク・受験回のボタン・読み取り専用の欄・コピーのボタンは参照元の
// kh-app の #2C3540（2px 外側）。
// パネルの中の操作（キーボードで押す）で画面が切り替わると、押したボタンが消えても焦点は新しい画面の見出し（h2）に移り（body に落ちない）、
// 通知の領域に §2.14 の文が入る。
// 結果詳細の枠 #rd は画面に固定され、別表A の切り替え（640px）は画面の幅の @media なので、管理画面の最小幅 1280px（.admin-root。文書の
// 幅だけに効く）を外す PR-7.13a の前でも、枠の中は今確かめ、文書が横に動かないことだけを fixme にする（11-4 の M7-result-34・11-6 の
// M7-ai-44 と同じ）。位置と大きさは実行のときに測る（決め打ちしない。比べるときは ±0.5px）。焦点を移した後に目次の下へ動かす処理
// （ResultToc。描いた後の次のフレーム）を待つときは、時間ではなく描画のフレームを待つ
import type { Browser, Locator, Page } from "@playwright/test";

import {
  activeOutline,
  addReexam,
  backdateResult,
  COMMON_FOCUS_RING,
  expect,
  expectAccessibleAdmin,
  expectInside,
  expectLongitudinalScreen,
  expectNoHorizontalScroll,
  expectRingInsideScroll,
  expectRingVisibleBelowToc,
  focusByKeyboard,
  linkPrevious,
  loginViaUi,
  longitudinal,
  openResultDetail,
  rectOf,
  resultDetail,
  seedExam,
  submitNamed,
  test,
  type AdminOrg,
} from "../support/admin-ui";

/** PR-7.13a が入ってから外す fixme の理由（11 総論 5.1、11-4 §4.4） */
const NARROW_FIXME =
  "390px では、管理画面の最小幅 1280px を外す PR-7.13a まで文書が横に動く（11 総論 5.1、11-4 §4.4）";

/** 見本の氏名（11-7 §5 の前提） */
const SAMPLE_NAME = "E2E-経年 見本";

/** 1 年経過の帯を出すために受験日を戻す日数（うるう年をまたいでも、1 年を足した日時が今より前になる） */
const OVER_A_YEAR_DAYS = 367;

/** 通知の領域の文（11-7 §2.14） */
const LIVE = {
  pick: "別の受験を選ぶ画面です",
  req: "再受験のリンクを発行する画面です",
  ready: "レポートを作成できる状態です",
} as const;

/** 参照元の kh-app の焦点の枠（11-7 §2.5・別表A。#2C3540 の 2px を 2px 外側） */
const KH_FOCUS_RING = {
  focusVisible: true,
  style: "solid",
  color: "rgb(44, 53, 64)",
  width: "2px",
  offset: "2px",
} as const;

/** 候補の行の焦点の枠（K-50 の焦点の枠の形。同じ線を行の内側に描く） */
const ROW_FOCUS_RING = { ...KH_FOCUS_RING, offset: "-4px" } as const;

type Ring = typeof COMMON_FOCUS_RING | typeof KH_FOCUS_RING | typeof ROW_FOCUS_RING;

/**
 * キーボードで焦点を移すと、計算された outline が ring になる。inScroll が真なら、焦点の枠の外側 4px が結果詳細のスクロールする領域の
 * 縁の内側（11-4 §2.2。枠の上の行の 1 年経過の帯のボタンは領域の外なので偽）
 */
async function expectRing(
  page: Page,
  target: Locator,
  ring: Ring,
  label: string,
  inScroll = true,
): Promise<void> {
  await focusByKeyboard(target);
  await expect.poll(() => activeOutline(page), { message: label }).toEqual(ring);
  if (inScroll) await expectRingInsideScroll(page, target, label);
}

/** キーボードで target を押し（Enter）、パネルが screen の状態になって、見出し（h2）に焦点が移る（body に落ちない） */
async function pressToSwitch(
  page: Page,
  target: Locator,
  screen: "lock" | "req" | "pick" | "ready",
  label: string,
): Promise<void> {
  const lg = longitudinal(page);
  await focusByKeyboard(target);
  await page.keyboard.press("Enter");
  await expectLongitudinalScreen(page, screen, label);
  await expect(lg.heading, label).toBeFocused();
  expect(await page.evaluate(() => document.activeElement?.tagName ?? ""), label).toBe("H2");
}

/** スクロールする領域を動かして、目次を固定の状態にする */
async function stickToc(page: Page, top = 600): Promise<void> {
  await resultDetail(page).scroll.evaluate((el, y) => el.scrollTo(0, y), top);
  await expect(page.locator("#rsn")).toHaveClass("stuck");
}

/**
 * 部品の上端を .rd-scroll の上端の 6px 下に置く（部品は固定の目次の下に入り、スクロールする領域の外には出ないので、焦点を移しても
 * ブラウザは領域を動かさない）
 */
async function hideUnderToc(page: Page, target: Locator, label: string): Promise<void> {
  const rd = resultDetail(page);
  const dy = (await rectOf(target)).top - ((await rectOf(rd.scroll)).top + 6);
  await rd.scroll.evaluate((el, y) => {
    el.scrollTop += y;
  }, dy);
  await expect(page.locator("#rsn")).toHaveClass("stuck");
  const box = await rectOf(target);
  expect(box.top, label).toBeLessThan((await rectOf(rd.toc)).bottom);
  expect(box.top, label).toBeGreaterThanOrEqual((await rectOf(rd.scroll)).top);
}

/** M7-keinen-47 の受験（オーナーの組織に作る） */
interface Exams {
  /** 受験日を 1 年より前にした受験（前回も次の受験も無い: ロック画面と 1 年経過の帯） */
  readonly lock: string;
  /** 求職者の 1 回目（次の受験は既存スタッフ: オーナーには新しい受験の案内、管理者には状態 7） */
  readonly first: string;
  /** その再受験（前回あり: 確認画面） */
  readonly second: string;
  /** 前回が既存スタッフの求職者の受験（管理者には状態 1） */
  readonly linked: string;
}

function seedExams(org: AdminOrg): Exams {
  const lock = submitNamed(org.organizationId, SAMPLE_NAME);
  backdateResult(lock.resultId, OVER_A_YEAR_DAYS);
  const first = submitNamed(org.organizationId, SAMPLE_NAME);
  const second = addReexam(org, first.resultId, 51);
  const linked = submitNamed(org.organizationId, SAMPLE_NAME);
  linkPrevious(org, linked.resultId, seedExam(org, 9).resultId);
  return {
    lock: lock.resultId,
    first: first.resultId,
    second: second.resultId,
    linked: linked.resultId,
  };
}

/**
 * M7-keinen-47（11-7 §5.3）: 画面ごとに axe の重大・深刻な違反が無く（color-contrast を含む）、焦点の枠が §2.5 の値で、パネルの中の
 * 操作で画面が切り替わると見出しに焦点が移り、通知の領域に §2.14 の文が入る。オーナーでない管理者の表示制限（状態 7・状態 1）は別の
 * ブラウザのコンテキストで確かめる
 */
async function expectAccessibleLongitudinal(
  page: Page,
  browser: Browser,
  org: AdminOrg,
  size: { readonly width: number; readonly height: number },
): Promise<void> {
  const at = `${size.width}×${size.height}`;
  const exams = seedExams(org);
  const lg = longitudinal(page);
  await page.setViewportSize(size);
  await loginViaUi(page, org.ownerEmail);

  // ロック画面と 1 年経過の帯（受験日を 1 年より前にした受験）
  await openResultDetail(page, exams.lock, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "lock");
  await expect(lg.band).toBeVisible();
  await expectAccessibleAdmin(page, `ロック画面と 1 年経過の帯（${at}）`);
  await expectRing(page, lg.bandButton, COMMON_FOCUS_RING, `帯のボタン（${at}）`, false);
  const requestButton = lg.lockBox.locator(".cta.amber");
  await expectRing(page, requestButton, KH_FOCUS_RING, `「再受験を依頼する」（${at}）`);
  await expectRing(page, lg.lockBox.locator(".lk"), KH_FOCUS_RING, `「…前回として選ぶ」（${at}）`);

  // 専用リンク画面（「再受験を依頼する」をキーボードで押す）
  await pressToSwitch(page, requestButton, "req", `専用リンク画面へ（${at}）`);
  await expect(lg.live).toHaveText(LIVE.req);
  await expectAccessibleAdmin(page, `専用リンク画面（${at}）`);
  await expectRing(page, lg.url, KH_FOCUS_RING, `再受験リンクの欄（${at}）`);
  await expectRing(page, lg.copy, KH_FOCUS_RING, `「リンクをコピー」（${at}）`);
  await expectRing(page, lg.root.locator(".card > .lk"), KH_FOCUS_RING, `「← 戻る」（${at}）`);
  const altPick = lg.root.locator(".alt .lk");
  await expectRing(page, altPick, KH_FOCUS_RING, `点線の枠の「…前回として選ぶ」（${at}）`);

  // 組み合わせ画面（候補）: 検索欄は共通の焦点の枠、先頭の候補の行は行の内側の枠（一覧の縁で切れない）
  await pressToSwitch(page, altPick, "pick", `組み合わせ画面へ（${at}）`);
  await expect(lg.live).toHaveText(LIVE.pick);
  const firstRow = lg.rows.first();
  await expect(firstRow).toBeVisible();
  await expectAccessibleAdmin(page, `組み合わせ画面の候補（${at}）`);
  await expectRing(page, lg.find, COMMON_FOCUS_RING, `検索欄（${at}）`);
  await expectRing(page, firstRow, ROW_FOCUS_RING, `先頭の候補の行（${at}）`);
  expectInside(await rectOf(firstRow), await rectOf(lg.list), `先頭の候補の行と一覧（${at}）`);

  // 組み合わせ画面（選んだ状態。キーボードの Space で選ぶ）: 選んだ行も内側の枠。決定のボタンは押せる主ボタンの枠
  await page.keyboard.press("Space");
  await expect(firstRow).toHaveAttribute("aria-checked", "true");
  await expect(lg.confirm).toBeVisible();
  await expect(firstRow).toBeFocused();
  await expect.poll(() => activeOutline(page)).toEqual(ROW_FOCUS_RING);
  await expectAccessibleAdmin(page, `組み合わせ画面の選んだ状態（${at}）`);
  await expectRing(page, lg.decide, KH_FOCUS_RING, `「この組み合わせで決定する」（${at}）`);

  // 「← 戻る」→ ロック画面（見出しに焦点）
  await pressToSwitch(page, lg.root.locator(".card > .lk"), "lock", `ロック画面へ戻る（${at}）`);

  // 新しい受験の案内（状態 6）
  await openResultDetail(page, exams.first, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "newer");
  await expectAccessibleAdmin(page, `新しい受験の案内（${at}）`);
  await expectRing(page, lg.root.locator(".card.moved .cta"), KH_FOCUS_RING, `主ボタン（${at}）`);
  await expectRing(page, lg.exams.first(), KH_FOCUS_RING, `今開いている回（${at}）`);

  // 確認画面（タブを開いたときの読み上げ）。「…選び直す」→ 組み合わせ画面 →「← 戻る」→ 確認画面（読み上げ）
  await openResultDetail(page, exams.second, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.live).toHaveText(LIVE.ready);
  await expectAccessibleAdmin(page, `確認画面（${at}）`);
  await expect(lg.generate).toBeEnabled();
  await expectRing(page, lg.generate, KH_FOCUS_RING, `「✦ 経年比較レポートを作成する」（${at}）`);
  await expectRing(page, lg.exams.first(), KH_FOCUS_RING, `受験回のボタン（${at}）`);
  const repick = lg.root.locator(".card > .lk");
  await expectRing(page, repick, KH_FOCUS_RING, `「…選び直す」（${at}）`);
  await pressToSwitch(page, repick, "pick", `確認画面から組み合わせ画面へ（${at}）`);
  await expect(lg.live).toHaveText(LIVE.pick);
  await pressToSwitch(page, lg.root.locator(".card > .lk"), "ready", `確認画面へ戻る（${at}）`);
  await expect(lg.live).toHaveText(LIVE.ready);

  // 表示制限（オーナーでない管理者。別のブラウザのコンテキスト）: 状態 7 と状態 1
  const adminContext = await browser.newContext({ viewport: size });
  const admin = await adminContext.newPage();
  await loginViaUi(admin, org.adminEmail);
  for (const [label, resultId, screen] of [
    ["状態 7", exams.first, "hiddenNext"],
    ["状態 1", exams.linked, "hidden"],
  ] as const) {
    await openResultDetail(admin, resultId, "?ai=longitudinal", "none");
    await expectLongitudinalScreen(admin, screen, label);
    await expectAccessibleAdmin(admin, `表示制限の${label}（${at}）`);
  }
  await adminContext.close();
}

test("M7-keinen-47 1440×900: ロック画面と 1 年経過の帯・専用リンク画面・組み合わせ画面（候補と選んだ状態）・確認画面（押せる作成のボタン）・新しい受験の案内・表示制限（状態 7・1）で axe の重大・深刻な違反が無い。焦点の枠は、候補の行が行の内側（outline-offset -4px）、検索欄と帯のボタンが共通の焦点の枠、主ボタン（押せる作成のボタンを含む）・文字のリンク・受験回のボタン・リンクの欄・コピーのボタンが #2C3540。キーボードで押して画面が切り替わると見出しに焦点が移り、通知の領域に文が入る", async ({
  page,
  browser,
  adminOrg,
}) => {
  test.setTimeout(180_000);
  await expectAccessibleLongitudinal(page, browser, adminOrg, { width: 1440, height: 900 });
});

test("M7-keinen-47 390×844: ロック画面と 1 年経過の帯・専用リンク画面・組み合わせ画面（候補と選んだ状態）・確認画面（押せる作成のボタン）・新しい受験の案内・表示制限（状態 7・1）で axe の重大・深刻な違反が無い。焦点の枠は 1440 と同じ（候補の行は行の内側、押せる作成のボタンは #2C3540）。キーボードで押して画面が切り替わると見出しに焦点が移り、通知の領域に文が入る", async ({
  page,
  browser,
  adminOrg,
}) => {
  test.setTimeout(180_000);
  await expectAccessibleLongitudinal(page, browser, adminOrg, { width: 390, height: 844 });
});

test("M7-keinen-47 焦点と留まった目次（1440×900）: 目次が固定の状態で、目次の下に入ったロック画面の「…前回として選ぶ」へキーボードで焦点を戻すと、焦点の枠の外側 4px が固定の目次の下端より下で .rd-scroll の縁の内側に出る", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "lock");
  const pick = longitudinal(page).lockBox.locator(".lk");
  await focusByKeyboard(pick);
  await page.keyboard.press("Tab");
  await expect(pick).not.toBeFocused();
  await stickToc(page);
  await hideUnderToc(page, pick, "目次の下に入れた「…前回として選ぶ」");
  await page.keyboard.press("Shift+Tab");
  await expect(pick).toBeFocused();
  await expect.poll(() => activeOutline(page)).toEqual(KH_FOCUS_RING);
  await expectRingVisibleBelowToc(page, pick, "目次の下から戻した「…前回として選ぶ」");
});

/** 要素の高さ（狭い幅の押す部品は 44px 以上。§2.15） */
async function expectTall(targets: Locator, label: string): Promise<void> {
  const heights = await targets.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().height),
  );
  expect(heights.length, label).toBeGreaterThan(0);
  for (const [i, height] of heights.entries()) {
    expect(height, `${label} ${i + 1} つ目`).toBeGreaterThanOrEqual(44 - 0.5);
  }
}

/** .rd-scroll が横に動かない（枠の中に横のスクロールが無い） */
async function expectScrollFits(page: Page, label: string): Promise<void> {
  const box = await resultDetail(page).scroll.evaluate((el) => ({
    scroll: el.scrollWidth,
    client: el.clientWidth,
  }));
  expect(box.scroll, `.rd-scroll（${label}）`).toBeLessThanOrEqual(box.client);
}

test("M7-keinen-46 390×844: ロック画面・専用リンク画面・組み合わせ画面・確認画面で .rd-scroll が横に動かない。確認画面の前回と今回の箱は縦に並び、「→」は 90 度回って下向き。受験回のボタン・コピーのボタン・文字のリンクの高さが 44px 以上で、専用リンクのコピーのボタンは欄の下。1 年経過の帯は「回答一覧に戻る」の下に回る", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const lockExam = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
  backdateResult(lockExam.resultId, OVER_A_YEAR_DAYS);
  const first = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
  const second = addReexam(adminOrg, first.resultId, 51);
  await loginViaUi(page, adminOrg.ownerEmail);
  const lg = longitudinal(page);

  // ロック画面（1 年経過の帯あり）: 帯は「回答一覧に戻る」の下の行
  await openResultDetail(page, lockExam.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "lock");
  const back = await rectOf(resultDetail(page).back);
  expect((await rectOf(lg.band)).top).toBeGreaterThanOrEqual(back.bottom - 0.5);
  await expectScrollFits(page, "ロック画面");
  await expectTall(lg.root.locator(".lk"), "ロック画面の文字のリンク");

  // 専用リンク画面: リンクの行は縦に並ぶ（欄の下にコピーのボタン）
  await lg.lockBox.locator(".cta.amber").click();
  await expectLongitudinalScreen(page, "req");
  await expectScrollFits(page, "専用リンク画面");
  await expectTall(lg.copy, "コピーのボタン");
  await expectTall(lg.root.locator(".lk"), "専用リンク画面の文字のリンク");
  expect((await rectOf(lg.copy)).top).toBeGreaterThanOrEqual((await rectOf(lg.url)).bottom - 0.5);

  // 組み合わせ画面（候補を読み込んだ後）
  await lg.root.locator(".alt .lk").click();
  await expectLongitudinalScreen(page, "pick");
  await expect(lg.rows.first()).toBeVisible();
  await expectScrollFits(page, "組み合わせ画面");
  await expectTall(lg.root.locator(".lk"), "組み合わせ画面の文字のリンク");

  // 確認画面: 前回と今回の箱は 1 列（今回の箱は前回の箱の下）、「→」は 90 度回る（下向き）。受験回のボタンも 44px 以上
  await openResultDetail(page, second.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "ready");
  await expectScrollFits(page, "確認画面");
  const prevBox = await rectOf(lg.root.locator(".exam:not(.now)"));
  const nowBox = await rectOf(lg.root.locator(".exam.now"));
  expect(nowBox.top).toBeGreaterThanOrEqual(prevBox.bottom - 0.5);
  expect(Math.abs(nowBox.left - prevBox.left)).toBeLessThanOrEqual(0.5);
  const arrow = lg.root.locator(".pair .arrow");
  expect(
    await arrow.evaluate((el) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      return Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI);
    }),
  ).toBe(90);
  await expectTall(lg.exams, "受験回のボタン");
  await expectTall(lg.root.locator(".lk"), "確認画面の文字のリンク");
});

test.describe("ページ全体の狭い幅（390×844）", () => {
  test.fixme(true, NARROW_FIXME);

  test("M7-keinen-46 390×844: 文書が横に動かない（ロック画面・専用リンク画面・組み合わせ画面・確認画面）", async ({
    page,
    adminOrg,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const lockExam = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
    const first = submitNamed(adminOrg.organizationId, SAMPLE_NAME);
    const second = addReexam(adminOrg, first.resultId, 51);
    await loginViaUi(page, adminOrg.ownerEmail);
    const lg = longitudinal(page);
    await openResultDetail(page, lockExam.resultId, "?ai=longitudinal", "none");
    await expectLongitudinalScreen(page, "lock");
    await expectNoHorizontalScroll(page, "ロック画面（390×844）");
    await lg.lockBox.locator(".cta.amber").click();
    await expectLongitudinalScreen(page, "req");
    await expectNoHorizontalScroll(page, "専用リンク画面（390×844）");
    await lg.root.locator(".alt .lk").click();
    await expectLongitudinalScreen(page, "pick");
    await expectNoHorizontalScroll(page, "組み合わせ画面（390×844）");
    await openResultDetail(page, second.resultId, "?ai=longitudinal", "none");
    await expectLongitudinalScreen(page, "ready");
    await expectNoHorizontalScroll(page, "確認画面（390×844）");
  });
});
