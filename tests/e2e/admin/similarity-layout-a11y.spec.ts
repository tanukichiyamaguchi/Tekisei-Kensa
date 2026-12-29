// 類似分析のポップアップ（11-5 §2.3・別表A）の大きさと位置・アクセシビリティ・焦点。11-5 §5.3 M7-compare-44・45 の類似分析の分（ダウンロードの
// 分は pdf-download-layout-a11y.spec.ts）と、ID なしの 2 件（一覧の留まる位置と開き直したときの位置、一覧をキーボードで動いたときの焦点の
// 枠）。文言・操作・閲覧範囲・0 人の文は M7-compare-35〜38（similarity.spec.ts）が見る。見本は seed の 4 番の人（比べる相手は 8 人で、初めは
// 上から 7 人を並べる）。
// - 大きさと位置（§2.3.5・§2.3.9・§2.3.12）: ポップアップは showModal の dialog（最上層）で、画面の幅に対して描く。書体は開いてから届き、届くと
//   行の折り返しが変わることがあるので、測る前に待つ（similarityFontsReady）。1px の幅を持たせて比べる。ヘッダーやチップの縁で切れた文字は、
//   中身の幅に出ないので、文字の矩形で見る（cutTexts）。
// - axe: dialog に絞った検査（expectAccessibleWithin）と、ページ全体の検査（expectAccessibleAdmin）。どちらも color-contrast を含み、このために
//   外した節点は無い。axe の color-contrast は、スクロールで画面の外に出ている文字を調べない（1440×900 では、ポップアップの文字の 3 割ほどしか
//   見ない）ので、画面の高さをポップアップの全体が入るまで伸ばした形でも流す（showWholePopup）。1 文字の札「高」「中」「低」も判定する。axe が
//   判定できなかった節点（ヘッダーとスキル別の一致のチップの、グラデーションの地の上の文字と、レーダー・輪の図に重なる文字など）は見ない。
//   その色の組と、マウスを載せたとき・選んだときの色、部品の 3:1 は、単体テスト M7-compare-50 が CSS の値から確かめる。
// - 焦点の見た目（§2.3.5 の「焦点の枠の形」・§2.3.13）: 参照元の形（線 3px を 2px 離す）で、色は #4F7AE8、ヘッダーの「×」だけ #9CB4F2。枠の外側は
//   部品の縁から 5px で、部品を囲む枠のうち、はみ出しを切るどの枠（ヘッダー・ポップアップの本体・背景の層など）でも切れず、ほかの操作の部品に
//   重ならない。
import type { Locator, Page } from "@playwright/test";

import {
  activeOutline,
  closeSimilarity,
  expect,
  expectAccessibleAdmin,
  expectAccessibleWithin,
  expectNear,
  expectNoHorizontalScroll,
  focusByKeyboard,
  isSimilarityPath,
  loginViaUi,
  openResultDetail,
  openSimilarity,
  openSimilarityAlone,
  outlineConflicts,
  rectOf,
  seedExam,
  SIMILARITY_CLOSE_RING,
  SIMILARITY_FOCUS_RING,
  similarityDialog,
  similarityFontsReady,
  test,
  watchPageErrors,
  type AdminOrg,
} from "../support/admin-ui";
import type { SimilarityDto } from "@/lib/services/dto/result";

/** M7-compare-44・45 の画面の大きさ（11-5 §5.3）と、その大きさでのポップアップの幅・本体の列（題に書く。§2.3.5・§2.3.12） */
const SIZES = [
  { width: 1440, height: 900, look: "幅 1000px・本体 2 列" },
  {
    width: 390,
    height: 844,
    look: "幅 358px（画面の幅 − 32px）・本体 1 列（一覧は下で、留めない）",
  },
] as const;

/** 開いているポップアップ（axe の範囲） */
const OPEN_LAYER = "dialog.sim-layer[open]";

/** 焦点の枠の外側が、部品の縁から外へ出る幅（px。線 3px と離す 2px） */
const RING_SPACE = 5;

/** 責任者でログインして seed の 4 番の人の結果詳細を開き、類似分析のポップアップを開いて、書体が届くまで待つ */
async function openPopup(page: Page, org: AdminOrg): Promise<void> {
  await loginViaUi(page, org.ownerEmail);
  await openResultDetail(page, seedExam(org, 4).resultId);
  await openSimilarity(page);
  await similarityFontsReady(page);
}

/** 中身が横にはみ出す幅（px。はみ出していなければ 0） */
const overflowX = (box: Locator): Promise<number> =>
  box.evaluate((el) => el.scrollWidth - el.clientWidth);

/**
 * はみ出しを切る枠（ヘッダー・スキル別の一致のチップ・ポップアップの本体など）の縁の外に 1px より多く出て、読めない文字（枠のクラスと文字。
 * 無ければ空）。「…」で省く一覧の氏名は除く
 */
const cutTexts = (page: Page): Promise<string[]> =>
  similarityDialog(page).dialog.evaluate((dialog) => {
    const cut: string[] = [];
    const walker = document.createTreeWalker(dialog, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? "";
      if (text === "") continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const t = range.getBoundingClientRect();
      let frame = node.parentElement;
      while (frame && dialog.contains(frame)) {
        const { overflowX, overflowY, textOverflow } = getComputedStyle(frame);
        if (textOverflow === "ellipsis") break;
        if (overflowX !== "visible" || overflowY !== "visible") {
          const f = frame.getBoundingClientRect();
          if (
            t.left < f.left - 1 ||
            t.top < f.top - 1 ||
            t.right > f.right + 1 ||
            t.bottom > f.bottom + 1
          ) {
            cut.push(`${frame.getAttribute("class") ?? ""}: ${text}`);
            break;
          }
        }
        frame = frame.parentElement;
      }
    }
    return cut;
  });

/** 背景の層を縦に動かす（top は動かした先の位置。bottom は下の端まで） */
const scrollLayer = (page: Page, top: number | "bottom"): Promise<void> =>
  similarityDialog(page).layer.evaluate(
    (el, to) => el.scrollTo(0, to === "bottom" ? el.scrollHeight : to),
    top,
  );

/**
 * 画面の高さだけを、ポップアップの全体（上下の 50px を含む）が入るまで伸ばす。axe の color-contrast は、スクロールで画面の外に出ている文字を
 * 調べず、判定できなかった節点にも数えないので、ポップアップの文字をすべて調べるために使う（並びは画面の幅で決まるので、変わらない）
 */
async function showWholePopup(page: Page): Promise<void> {
  const { layer } = similarityDialog(page);
  const whole = await layer.evaluate((el) => ({
    width: window.innerWidth,
    height: el.scrollHeight,
  }));
  await page.setViewportSize(whole);
  await expect
    .poll(() => layer.evaluate((el) => el.scrollHeight - el.clientHeight), "画面の外に残る高さ")
    .toBe(0);
}

/** 操作の部品（name は、落ちたときの文に出す） */
interface Control {
  readonly name: string;
  readonly target: Locator;
}

/** 比べる相手がいるときの、ポップアップの操作の部品（Tab で移る順）。before は一覧より前の「×」と入力、people は一覧の人のボタン */
async function controlsOf(
  page: Page,
): Promise<{ readonly before: readonly Control[]; readonly people: readonly Control[] }> {
  const sim = similarityDialog(page);
  return {
    before: [
      { name: "「×」", target: sim.close },
      { name: "「表示する人数」", target: sim.topN },
      { name: "「一覧の人を全員うすく重ねる」", target: sim.showAll },
      { name: "「類似 高」の境目", target: sim.highMin },
      { name: "「類似 中」の境目", target: sim.midMin },
      { name: "「一致 高」の境目", target: sim.matchHigh },
      { name: "「一致 中」の境目", target: sim.matchMid },
    ],
    people: (await sim.rows.all()).map((target, i) => ({ name: `一覧の ${i + 1} 位`, target })),
  };
}

/**
 * 焦点のある部品の焦点の枠が、どの枠でも切れず、ほかの操作の部品に重ならない（1px は、スクロールの位置の丸めの分）。一覧のボタンは、ブラウザが
 * 見える所まで動かした次のフレームで、背景の層をさらに動かすことがある（§2.3.9）ので、そうなるまで待つ
 */
async function expectRingFits(target: Locator, label: string): Promise<void> {
  await expect(target, label).toBeFocused();
  await expect
    .poll(() => outlineConflicts(target, 1), { message: `${label}の焦点の枠の切れと重なり` })
    .toEqual([]);
}

for (const size of SIZES) {
  const label = `${size.width}×${size.height}`;
  const narrow = size.width === 390;

  test(`M7-compare-44・45 ${label}: 類似分析のポップアップは${size.look}で、左右の中央にあり、上と下は画面の縁から 50px。ページもポップアップの中も横に動かず、枠の縁で切れて読めない文字が無い。dialog に絞った axe（color-contrast を含む。axe が判定できなかった節点は見ない）とページ全体の axe で重大・深刻な違反が無い（dialog に絞った axe は、画面の高さを伸ばしてポップアップの全体を出した形${narrow ? "" : "と、境目を変えて「中」「低」の色にした形"}でも流す）。キーボードで焦点を当てると、「×」は #9CB4F2、数の入力・チェックボックス・一覧の人のボタンは #4F7AE8 の 3px の枠を 2px 離して出し、枠は、はみ出しを切るどの枠でも切れず、ほかの部品に重ならない`, async ({
    page,
    adminOrg,
  }) => {
    const pageErrors = watchPageErrors(page);
    await page.setViewportSize(size);
    await openPopup(page, adminOrg);
    const sim = similarityDialog(page);

    // M7-compare-44 幅と、左右・上の余白（§2.3.5）。画面の幅は背景の層の中の幅（スクロールバーが場所を取るときは、その分を除く）
    const view = await sim.layer.evaluate((el) => ({
      width: el.clientWidth,
      height: el.clientHeight,
    }));
    const dialog = await rectOf(sim.dialog);
    expectNear(dialog.right - dialog.left, Math.min(1000, view.width - 32), "ポップアップの幅");
    expectNear(dialog.left, view.width - dialog.right, "ポップアップの左右の余白");
    expectNear(dialog.top, 50, "ポップアップの上の余白");

    // 本体の列（§2.3.12）: 一覧の枠は、広い画面では左の枠の右に、860px 以下では左の枠の下に、16px あけて置く
    const pair = await rectOf(sim.body.first());
    const side = await rectOf(sim.side);
    if (narrow) {
      expectNear(side.top, pair.bottom + 16, "一覧の枠の上の端（左の枠の下）");
      expectNear(side.left, pair.left, "一覧の枠の左の端");
      expectNear(side.right, pair.right, "一覧の枠の右の端");
      await expect(sim.side, "一覧を留めない").toHaveCSS("position", "static");
    } else {
      expectNear(side.left, pair.right + 16, "一覧の枠の左の端（左の枠の右）");
      expectNear(side.top, pair.top, "一覧の枠の上の端");
      expectNear(side.right - side.left, 320, "一覧の枠の幅");
    }

    // 横に動かない: ページと背景の層。ポップアップの中身も、本体の幅を超えない（超えた分は、本体の縁で切れて見えなくなる）。中の枠の縁で
    // 切れた文字も無い
    await expectNoHorizontalScroll(page, "ページ");
    expect(await overflowX(sim.layer), "背景の層が横にはみ出す幅（px）").toBe(0);
    const content = sim.layer.locator(".sim-root");
    expect(await overflowX(content), "中身が横にはみ出す幅（px）").toBeLessThanOrEqual(1);
    expect(await cutTexts(page), "枠の縁で切れて読めない文字").toEqual([]);

    // 下の端まで動かすと、下も画面の縁から 50px
    await scrollLayer(page, "bottom");
    expectNear(view.height - (await rectOf(sim.dialog)).bottom, 50, "ポップアップの下の余白");
    await scrollLayer(page, 0);

    // M7-compare-45 読み込み後の本体の axe
    await expectAccessibleWithin(page, OPEN_LAYER, `読み込み後（${label}）`);
    await expectAccessibleAdmin(page, `読み込み後のページ（${label}）`);

    // 焦点の見た目（§2.3.13）。最後の部品は、Tab の先がポップアップの外なので、Shift+Tab と Tab で当てる
    const { before, people } = await controlsOf(page);
    expect(people, "一覧の人").toHaveLength(7);
    const controls = [...before, ...people];
    for (const [i, { name, target }] of controls.entries()) {
      await focusByKeyboard(target, i === controls.length - 1);
      await expect
        .poll(() => activeOutline(page), { message: `${name}の焦点の枠` })
        .toEqual(i === 0 ? SIMILARITY_CLOSE_RING : SIMILARITY_FOCUS_RING);
      await expectRingFits(target, name);
    }

    // ポップアップの全体の axe（画面の外にあった文字も調べる）
    await showWholePopup(page);
    await expectAccessibleWithin(page, OPEN_LAYER, `ポップアップの全体（${label}）`);
    // 段階の色「中」「低」。初めは全員が「高」なので、境目を変えて、全員と、差のある特性をその段階にする
    if (!narrow) {
      for (const { badge, zone, midMin, matchMid } of [
        { badge: "類似 中", zone: ".z-yel", midMin: "1", matchMid: "30" },
        { badge: "類似 低", zone: ".z-red", midMin: "99", matchMid: "0" },
      ]) {
        await sim.highMin.fill("100");
        await sim.midMin.fill(midMin);
        await sim.matchHigh.fill("0");
        await sim.matchMid.fill(matchMid);
        await expect(sim.badge).toHaveText(badge);
        await expect(sim.rowBadges).toHaveText(people.map(() => badge));
        await expect(sim.chips.and(page.locator(zone)).first()).toBeVisible();
        await expectAccessibleWithin(page, OPEN_LAYER, `「${badge}」の色（${label}）`);
      }
    }
    expect(pageErrors, "ページの誤り").toEqual([]);
  });
}

test("M7-compare-45 0 人の本体（1440×900・390×844）: 本人だけの組織で開いた類似分析のポップアップで、ページが横に動かず、枠の縁で切れて読めない文字が無く、dialog に絞った axe（color-contrast を含む。axe が判定できなかった節点は見ない。画面の高さを伸ばしてポップアップの全体を出した形でも流す）とページ全体の axe で重大・深刻な違反が無い", async ({
  page,
}) => {
  const pageErrors = watchPageErrors(page);
  await openSimilarityAlone(page);
  await similarityFontsReady(page);
  await expect(similarityDialog(page).body).toHaveText(/^比べられる人がまだいません/);
  for (const { width, height } of SIZES) {
    const label = `0 人の本体（${width}×${height}）`;
    await page.setViewportSize({ width, height });
    await expectNoHorizontalScroll(page, label);
    expect(await cutTexts(page), `${label}の、枠の縁で切れて読めない文字`).toEqual([]);
    await expectAccessibleWithin(page, OPEN_LAYER, label);
    await expectAccessibleAdmin(page, `${label}のページ`);
    await showWholePopup(page);
    await expectAccessibleWithin(page, OPEN_LAYER, `${label}の全体`);
  }
  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("ID なし 類似分析の一覧の留まる位置と、開き直したときの位置（11-5 §2.3.5・§2.3.9）: 1440×900 で、背景の層はマウスのホイールで下の端まで動き、下へ動かしても、一覧の枠の上の端は画面の上から 16px に留まる。390×844 で下の端まで動かして閉じ、開き直すと、先頭（ポップアップの上の端が画面の上から 50px）から見せる", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  await openPopup(page, adminOrg);
  const sim = similarityDialog(page);

  // 使う人の操作（マウスのホイール）で、下の端まで動く（scrollLayer は、使う人が動かせない枠も動かすので、それだけでは分からない）
  const below = () => sim.layer.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
  expect(await below(), "動かす前に、下に隠れている高さ（px）").toBeGreaterThan(900);
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 5_000);
  await expect
    .poll(below, { message: "ホイールで動かしたあとに、下に隠れている高さ（px）" })
    .toBeLessThanOrEqual(1);

  // 留まる位置。動かす前は、ヘッダー・説明の枠・操作の帯の下にある
  await scrollLayer(page, 0);
  expect((await rectOf(sim.side)).top, "動かす前の一覧の枠の上の端").toBeGreaterThan(200);
  for (const top of [700, 900]) {
    await scrollLayer(page, top);
    expectNear((await rectOf(sim.dialog)).top, 50 - top, `${top}px 動かしたポップアップの上の端`);
    expectNear((await rectOf(sim.side)).top, 16, `${top}px 動かしたときの一覧の枠の上の端`);
  }

  // 開き直したときの位置。この幅では読み込み中の形も画面より高いので、閉じたときの位置が残ると、下がった位置で開く
  await page.setViewportSize({ width: 390, height: 844 });
  await scrollLayer(page, "bottom");
  expect((await rectOf(sim.dialog)).top, "下の端まで動かした").toBeLessThan(-844);
  await closeSimilarity(page);
  await openSimilarity(page);
  await expect(sim.side).toBeAttached();
  expectNear((await rectOf(sim.dialog)).top, 50, "開き直したポップアップの上の端");
  expect(pageErrors, "ページの誤り").toEqual([]);
});

test("ID なし 類似分析の一覧をキーボードで動いたときの焦点の枠（11-5 §2.3.5・§2.3.9）: 1366×650 で「×」から Tab で一覧の 7 位（留まった一覧の枠の下の端の人）まで移り、Shift+Tab で「×」まで戻る間、どの部品の焦点の枠も切れず、ほかの部品に重ならない。長い氏名と短い氏名の人を交互に並べ、スクロールの位置を自動で合わせないブラウザに見立てて（overflow-anchor: none）、一覧の 8 人を Enter で選びながら上下に移っても、左の枠の高さが変わったあとに切れない（1366×650・390×844）", async ({
  page,
  adminOrg,
}) => {
  const pageErrors = watchPageErrors(page);
  await page.setViewportSize({ width: 1366, height: 650 });
  await openPopup(page, adminOrg);
  const sim = similarityDialog(page);

  // 上から下まで（Tab）と、下から上まで（Shift+Tab）。一覧の枠は画面より高く、留まったままでは 7 位が下の縁で切れる
  const { before, people } = await controlsOf(page);
  const controls = [...before, ...people];
  await expect(sim.close).toBeFocused();
  for (const [i, { name, target }] of controls.entries()) {
    if (i === 0) continue;
    if (i === controls.length - 1) {
      const cut = (await rectOf(target)).bottom + RING_SPACE - 650;
      expect(cut, `移る前の${name}の、画面の下の縁での切れ（px）`).toBeGreaterThan(5);
    }
    await page.keyboard.press("Tab");
    await expectRingFits(target, `Tab で移った${name}`);
  }
  for (const { name, target } of controls.slice(0, -1).reverse()) {
    await page.keyboard.press("Shift+Tab");
    await expectRingFits(target, `Shift+Tab で戻った${name}`);
  }

  // 相手を変える: 応答の氏名だけを、折り返す長さ（42 文字）と短いものの交互に差し替える。相手が変わるたびに左の枠の高さが変わる
  await closeSimilarity(page);
  await page.route(
    (url) => isSimilarityPath(url.pathname),
    async (route) => {
      const response = await route.fetch();
      const dto = (await response.json()) as SimilarityDto;
      const candidates = dto.candidates.map((person, i) => ({
        ...person,
        name: i % 2 === 0 ? "テスト".repeat(14) : `テスト ${i + 1}`,
      }));
      await route.fulfill({ response, json: { ...dto, candidates } });
    },
  );
  await page.addStyleTag({ content: ".sim-layer { overflow-anchor: none; }" });
  for (const [width, height] of [
    [1366, 650],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openSimilarity(page);
    await expect(sim.layer).toHaveCSS("overflow-anchor", "none");
    await sim.topN.fill("10");
    await expect(sim.rows).toHaveCount(8);
    const pairHeights = new Set<number>();
    const choose = async (key: "Tab" | "Shift+Tab", { name, target }: Control) => {
      const at = `${name}（${width}×${height}・${key}）`;
      await page.keyboard.press(key);
      await expectRingFits(target, `移った${at}`);
      await page.keyboard.press("Enter");
      await expect(target).toHaveAttribute("aria-pressed", "true");
      await expectRingFits(target, `選んだ${at}`);
      const pair = await rectOf(sim.body.first());
      pairHeights.add(Math.round(pair.bottom - pair.top));
    };
    const { people: listed } = await controlsOf(page);
    await sim.matchMid.focus();
    for (const person of listed) await choose("Tab", person);
    for (const person of listed.slice(0, -1).reverse()) await choose("Shift+Tab", person);
    const change = Math.max(...pairHeights) - Math.min(...pairHeights);
    expect(change, "相手による左の枠の高さの違い（px）").toBeGreaterThan(20);
    await closeSimilarity(page);
  }
  expect(pageErrors, "ページの誤り").toEqual([]);
});
