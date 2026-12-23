// ダウンロードのポップアップ「PDFでダウンロード」と作成中・失敗の表示（11-5 §2.4.3〜§2.4.6・別表C）の、11-5 §5.3 M7-compare-44・45 の
// ダウンロードの分（類似分析の分は similarity-layout-a11y.spec.ts）。1440×900 と 390×844 で、ポップアップを開いた状態・作成中（PDF の API の
// 要求を止める）・失敗（止めた要求に 500 を返す）を見る。PDF は作らない。
// - 狭い幅: ポップアップと作成中・失敗の表示は showModal の dialog（最上層）で、画面の幅に対して描く（別表C の .dl-layer は画面いっぱいで
//   左右の余白 16px、.dl-dialog は最小の幅 min(450px, 100%)・最大の幅 100%）。管理画面の最小幅 1280px（PR-7.13a で外した）に左右されないので、
//   PR-7.12 から 390×844 でも確かめている。ポップアップの本体は画面の左右 16px の内側（§2.4.3 の「画面の幅から 32px を引いた幅を
//   超えない」）。作成中・失敗の箱（最小の幅 300px・左右の余白 34px。§2.4.5）には左右の余白の定めが無いので、画面の中にあることだけを見る
//   （390 の失敗の箱は説明の文の幅で約 384px になる）。
// - axe: dialog に絞った検査（expectAccessibleWithin。color-contrast も検査し、外すのは押せない状態の表示と文字のロゴ「適性検査」だけ。
//   11 総論 5.4 の PR-7.12）と、ページ全体の検査（expectAccessibleAdmin。dialog の外に新しい違反が無いこと）を、状態ごとに 1 回ずつ流す。
//   axe が判定できなかった節点（incomplete）は見ない。390×844 のポップアップでは、2 行に折り返す非表示のカードの題（インラインの .ot）を、
//   axe が「一部がほかの要素に隠れている」として color-contrast を判定しない。同じ色の組は 1440×900 で判定する。
//   部品の 3:1（K-50）と、マウス・押下・選んだときの色は axe が調べないので、単体テスト M7-compare-51 で確かめる。
// - 焦点の見た目（§2.4.3）: 「×」「ダウンロードする」と失敗の表示の「閉じる」は、キーボードで焦点を当てると管理画面に共通の焦点の枠
//   （11-8 §2.2.6）。選択肢のカードは、ラジオにキーボードで焦点を当てると、カード（label.opt）に 3px #449FBC の枠を 2px 離して出す（K-50）。
//   キーボードで焦点を当てるときは、dialog の中で前に戻る形（Shift+Tab → Tab）にする（「ダウンロードする」と失敗の「閉じる」は dialog の
//   中の最後の部品で、Tab ではその外に出る）
// 位置は実行のときに測る（決め打ちしない。比べるときは ±0.5px）
import type { Page } from "@playwright/test";

import {
  activeOutline,
  COMMON_FOCUS_RING,
  expect,
  expectAccessibleAdmin,
  expectAccessibleWithin,
  expectInside,
  focusByKeyboard,
  holdPdf,
  loginViaUi,
  openResultDetail,
  pdfDownload,
  rectOf,
  submitType,
  test,
  type Rect,
} from "../support/admin-ui";

/** M7-compare-44・45 の画面の大きさ（11-5 §5.3） */
const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

/** 選択肢のカードの焦点の枠（K-50。11-5 §2.4.3 の K-50 の表の 4。3px #449FBC を 2px 離す） */
const CARD_FOCUS_RING = {
  style: "solid",
  color: "rgb(68, 159, 188)",
  width: "3px",
  offset: "2px",
} as const;

/** 焦点のあるラジオのカード（label.opt）の輪郭 */
const focusedCardOutline = (page: Page) =>
  page.evaluate(() => {
    const card = document.activeElement?.closest(".opt");
    if (!card) throw new Error("焦点のある選択肢のカードがありません");
    const s = getComputedStyle(card);
    return {
      style: s.outlineStyle,
      color: s.outlineColor,
      width: s.outlineWidth,
      offset: s.outlineOffset,
    };
  });

/** 画面の矩形と、画面から左右 16px を除いた矩形（11-5 §2.4.3 の「画面の幅から 32px を引いた幅を超えない」。K-22） */
const screenRect = (size: { readonly width: number; readonly height: number }): Rect => ({
  left: 0,
  top: 0,
  right: size.width,
  bottom: size.height,
});
const insideGutter = (size: { readonly width: number; readonly height: number }): Rect => ({
  ...screenRect(size),
  left: 16,
  right: size.width - 16,
});

for (const size of SIZES) {
  const label = `${size.width}×${size.height}`;

  test(`M7-compare-44・45 ${label}: ダウンロードのポップアップの本体は画面の左右 16px の内側に収まり（幅は画面の幅 − 32px 以下）、作成中・失敗の箱は画面の中にある。dialog に絞った axe（color-contrast を含み、外すのは押せない状態の表示と文字のロゴだけ。axe が判定できなかった節点は見ない）とページ全体の axe で重大・深刻な違反が無い。キーボードで焦点を当てると「×」「ダウンロードする」・失敗の「閉じる」は管理画面に共通の焦点の枠、選択肢のカードは 3px #449FBC の枠を 2px 離して出す`, async ({
    page,
    adminOrg,
  }) => {
    await page.setViewportSize(size);
    const { resultId } = submitType(adminOrg.organizationId, "conductor");
    await loginViaUi(page, adminOrg.ownerEmail);
    await openResultDetail(page, resultId);
    const dl = pdfDownload(page);
    const gutter = insideGutter(size);
    const viewport = screenRect(size);

    // ポップアップ
    await dl.button.click();
    await expect(dl.layer).toBeVisible();
    await expect(dl.close).toBeFocused();
    const dialog = await rectOf(dl.dialog);
    expectInside(dialog, gutter, `ポップアップの本体（${label}）`);
    expect(dialog.right - dialog.left, `ポップアップの本体の幅（${label}）`).toBeLessThanOrEqual(
      size.width - 32 + 0.5,
    );
    await expectAccessibleWithin(page, "dialog.dl-layer[open]", `ポップアップ（${label}）`);
    await expectAccessibleAdmin(page, `ポップアップを開いたページ（${label}）`);
    await focusByKeyboard(dl.close, true);
    await expect
      .poll(() => activeOutline(page), { message: `「×」（${label}）` })
      .toEqual(COMMON_FOCUS_RING);
    await focusByKeyboard(dl.submit, true);
    await expect
      .poll(() => activeOutline(page), { message: `「ダウンロードする」（${label}）` })
      .toEqual(COMMON_FOCUS_RING);
    await expect(dl.radio("full")).toBeChecked();
    await focusByKeyboard(dl.radio("full"));
    await expect
      .poll(() => focusedCardOutline(page), { message: `選択肢のカード（${label}）` })
      .toEqual(CARD_FOCUS_RING);

    // 作成中（要求を止める）。放すと 500 を返して失敗の表示にする（PDF は作らない）
    const release = await holdPdf(page, "fail");
    try {
      await dl.submit.click();
      await expect(dl.progress).toBeVisible();
      await expect(dl.spinner).toBeVisible();
      expectInside(await rectOf(dl.box), viewport, `作成中の箱（${label}）`);
      await expectAccessibleWithin(page, "dialog.dl-progress[open]", `作成中（${label}）`);
      await expectAccessibleAdmin(page, `作成中のページ（${label}）`);
    } finally {
      await release();
    }

    // 失敗
    await expect(dl.ok).toBeFocused();
    await expect(dl.spinner).toHaveCount(0);
    expectInside(await rectOf(dl.box), viewport, `失敗の箱（${label}）`);
    await expectAccessibleWithin(page, "dialog.dl-progress[open]", `失敗（${label}）`);
    await expectAccessibleAdmin(page, `失敗のページ（${label}）`);
    await focusByKeyboard(dl.ok, true);
    await expect
      .poll(() => activeOutline(page), { message: `失敗の「閉じる」（${label}）` })
      .toEqual(COMMON_FOCUS_RING);
    await dl.ok.click();
    await expect(dl.progress).toHaveCount(0);
    await expect(dl.button).toBeFocused();
  });
}
