// 類似分析のポップアップ（11-5 §2.3）: M7-compare-35 表示・開閉・書体、M7-compare-36 操作と保つ入力、M7-compare-37 閲覧範囲、M7-compare-38
// 0 人（11-5 §5.3）と、ID なしの 2 件（読み込み中と失敗、開いたあとに勝手に閉じないこと）。画面は 1440×900。幅・留まる位置・axe・焦点の
// 枠は similarity-layout-a11y.spec.ts。
// 計算・図の座標・相手の選び方の細かい場合分けは単体テスト（M7-compare-03〜08・20）、API の応答の形と監査ログは結合テスト（M7-compare-25〜28）
// が見て、ここでは、実際の画面で、開いた・押した・打った・閉じた・移った結果を見る。
// - 見本は seed の組織（テストテスト 01〜10。09・10 は既存スタッフで、10 は「集計から除外」）。順位・類似度・スキル別の一致の件数は、見本の回答の
//   16 の値から、アプリの関数を使わずに §2.3.3 の式で計算した数を書く（アプリの関数だけで期待を作ると、式や並びの誤りが見えないため）
// - 数の入力は、キーで 1 字ずつ打つ（typeNumber）。打つたびに描き直されても、欄が作り直されず、焦点と打った文字が残ることを合わせて見る
// - 文字と属性の確かめは、CSS で隠れていても通るので、主な部分が見えていることを別に見る（expectSeen）
// - 時間に頼らない: 応答の前と後を分けるときは要求を止めて（holdPath）放し、書体は届くまで待つ（similarityFontsReady）
// 終わりに、開いたページで捕まらなかった例外（watchPageErrors）が無いことも確かめる
import type { Locator, Page, Request } from "@playwright/test";

import {
  closeSimilarity,
  expect,
  expectComparison,
  expectSimilarityClosed,
  fileNameOf,
  fontFamiliesOf,
  holdPath,
  isSimilarityFontFile,
  isSimilarityPath,
  loginViaUi,
  moveToAnotherPerson,
  nextFrames,
  openResultDetail,
  openResultFromList,
  openSimilarity,
  openSimilarityAlone,
  pathOf,
  resultDetail,
  seedExam,
  seedName,
  SIMILARITY_FONTS,
  similarityDialog,
  similarityFontsReady,
  test,
  watchPageErrors,
  watchRequests,
} from "../support/admin-ui";
import {
  matchThresholds,
  SIMILARITY_RADAR,
  similarityLimits,
  similarityMatches,
  similarityPolygon,
  similarityRingDash,
  similarityZone,
  traitValues,
  type SimilarityInputs,
} from "@/lib/presentation/similarity-view";
import { similarityPercent } from "@/lib/scoring/similarity";
import type { TraitScores } from "@/lib/scoring/types";
import type { SimilarityDto } from "@/lib/services/dto/result";

/** 一覧の 1 人分（seed の番号と、類似度（%）） */
type Ranked = readonly [index: number, percent: number];

/** テストテスト 04 の結果を責任者が開いたときの、似ている順の全員（10 番は「集計から除外」なので入らない） */
const NEAREST_TO_04: readonly Ranked[] = [
  [2, 89],
  [3, 88],
  [5, 88],
  [6, 88],
  [1, 87],
  [8, 84],
  [9, 83],
  [7, 80],
];

/** テストテスト 10（既存スタッフ。「集計から除外」）の結果を責任者が開いたときの、似ている順の全員 */
const NEAREST_TO_10: readonly Ranked[] = [
  [2, 91],
  [1, 90],
  [3, 90],
  [6, 89],
  [9, 89],
  [4, 83],
  [8, 82],
  [5, 82],
  [7, 81],
];

/** 類似分析の API の要求 */
const isSimilarityRequest = (request: Request): boolean => isSimilarityPath(pathOf(request));

/** 要求の URL */
const urlOf = (request: Request): URL => new URL(request.url());

/** ページの CSS のファイルの要求のパスか */
const isStylesheetPath = (path: string): boolean => path.startsWith("/_next/static/css/");

/** 類似分析のポップアップだけが使う書体の名前（11-5 §2.3.5） */
const SIMILARITY_FAMILIES: readonly string[] = SIMILARITY_FONTS.map(({ family }) => family);

/**
 * 類似分析のポップアップだけが使う書体の宣言（@font-face）が入っている CSS のファイルのパス（ほかのオリジンの CSS は、中を読めないので見ない。
 * 外から読んでいないことは、要求で確かめる）
 */
const similarityFontSheets = (page: Page): Promise<string[]> =>
  page.evaluate(
    (families) =>
      Array.from(document.styleSheets)
        .filter((sheet) => new URL(sheet.href ?? "", location.href).origin === location.origin)
        .filter((sheet) =>
          Array.from(sheet.cssRules).some(
            (rule) =>
              rule instanceof CSSFontFaceRule &&
              families.includes(
                rule.style.getPropertyValue("font-family").replace(/["']/g, "").trim(),
              ),
          ),
        )
        .map((sheet) => new URL(sheet.href ?? "", location.href).pathname),
    [...SIMILARITY_FAMILIES],
  );

/** 大きいレーダーの、その人の 16 の値の多角形の points */
const radarPoints = (traits: TraitScores): string =>
  similarityPolygon(
    traitValues(traits),
    SIMILARITY_RADAR.cx,
    SIMILARITY_RADAR.cy,
    SIMILARITY_RADAR.radius,
  );

/** 応答の rank 位の人 */
function candidateOf(data: SimilarityDto, rank: number): SimilarityDto["candidates"][number] {
  const candidate = data.candidates[rank - 1];
  if (!candidate) throw new Error(`応答に ${rank} 位の人がいません`);
  return candidate;
}

/** 一覧が people のとおりの順で、氏名・類似度・人数が合う */
async function expectList(page: Page, people: readonly Ranked[], label: string): Promise<void> {
  const sim = similarityDialog(page);
  await expect(sim.names, label).toHaveText(people.map(([index]) => seedName(index)));
  await expect(sim.percents, label).toHaveText(people.map(([, percent]) => `${percent}%類似度`));
  await expect(sim.people, label).toHaveText(`${people.length}人`);
}

/**
 * 比べる相手が一覧の rank 位の人（その人のボタンだけが aria-pressed）で、2 人の行・類似度のカードの説明・大きいレーダーの相手の線と値・
 * チップの相手の値が、その人のもの（本人の線は本人のもの）
 */
async function expectPartner(
  page: Page,
  data: SimilarityDto,
  rank: number,
  label: string,
): Promise<void> {
  const sim = similarityDialog(page);
  const partner = candidateOf(data, rank);
  const values = traitValues(partner.traits).map(String); // 0.5 刻み。整数には小数を付けない
  await expect(sim.rows.nth(rank - 1), label).toHaveAttribute("aria-pressed", "true");
  await expect(sim.side.locator('button[aria-pressed="true"]'), label).toHaveCount(1);
  await expect(sim.pairNames, label).toHaveText([data.subject.name, partner.name]);
  await expect(sim.description, label).toHaveText(
    `${data.subject.name} さんと ${partner.name} さんの、16の特性のかたちの近さです。`,
  );
  await expect(sim.subjectShape, label).toHaveAttribute("points", radarPoints(data.subject.traits));
  await expect(sim.partnerShape, label).toHaveAttribute("points", radarPoints(partner.traits));
  await expect(sim.partnerValues, label).toHaveText(values);
  await expect(sim.chips.locator(".sc b.b"), label).toHaveText(values);
}

/**
 * 数の入力の文字をすべて選び、text をキーで 1 字ずつ打つ。打つたびに画面が描き直されても、欄の焦点が残り、打った文字がそのまま入っている
 * （欄が作り直されると、2 字目から届かない）
 */
async function typeNumber(input: Locator, text: string): Promise<void> {
  const page = input.page();
  await input.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(text);
  await expect(input, `「${text}」を打った欄の焦点`).toBeFocused();
  await expect(input, `「${text}」を打った欄の文字`).toHaveValue(text);
}

/** 入力の初めの値（11-5 §2.3.10） */
const DEFAULT_INPUTS: SimilarityInputs = {
  topN: "7",
  showAll: false,
  highMin: "80",
  midMin: "65",
  matchHigh: "3",
  matchMid: "6",
};

/** 6 つの入力の値（操作の帯の 2 つのほかは、比べる相手がいるときだけある） */
async function expectInputs(page: Page, expected: SimilarityInputs, label: string): Promise<void> {
  const sim = similarityDialog(page);
  for (const key of ["topN", "highMin", "midMin", "matchHigh", "matchMid"] as const) {
    await expect(sim[key], `${label}: ${key}`).toHaveValue(expected[key]);
  }
  await expect(sim.showAll, `${label}: showAll`).toBeChecked({ checked: expected.showAll });
}

/** 部品が見えている（大きさがあり、自分と祖先の display・visibility・opacity で隠れていない） */
async function expectSeen(parts: Readonly<Record<string, Locator>>, label: string): Promise<void> {
  for (const [name, part] of Object.entries(parts)) {
    const at = `${label}で見えている: ${name}`;
    await expect(part, at).toBeVisible();
    expect(await part.evaluate((el) => el.checkVisibility({ opacityProperty: true })), at).toBe(
      true,
    );
  }
}

/** 本体のほかの部分（ヘッダー・説明の枠・初めの値の操作の帯・注記）は、どの状態でも出る（11-5 §2.3.11） */
async function expectFrame(page: Page, label: string): Promise<void> {
  const sim = similarityDialog(page);
  await expect(sim.eyebrow, label).toHaveText("適性検査");
  await expect(sim.title, label).toHaveText("類似分析");
  await expect(sim.lead, label).toHaveText(
    "この人と「検査結果の波形（16の特性のかたち）」が似ている人を、同じ組織で結果が出ている人の中から、似ている順に表示します。",
  );
  await expect(sim.howtoHeading, label).toHaveText("類似分析とは");
  await expect(sim.howtoItems, label).toHaveText([
    "波形が近いほど、タイプが似ていて、相性も良い傾向があります。類似度（％）が高いほど、2人の16の特性のかたちが重なります。",
    "類似 高（80％以上）はとても近いタイプ、中（65\u301C79％）はやや近いタイプ、低はタイプが異なります。",
    "「スキル別の一致」では、どの特性が近く（一致）、どの特性が離れているかが分かります。",
    "採用や配置では、似ている人は気が合いやすく、似ていない人は補い合える関係になりやすい、という見方に使えます。",
  ]);
  await expect(sim.topN, label).toHaveValue(DEFAULT_INPUTS.topN);
  await expect(sim.showAll, label).not.toBeChecked();
  await expect(sim.note, label).toHaveText(
    "類似度は、16の特性すべての得点の差から計算しています。",
  );
  const parts = {
    小見出し: sim.eyebrow,
    題: sim.title,
    説明: sim.lead,
    類似分析とは: sim.howtoItems.first(),
    表示する人数: sim.topN,
    注記: sim.note,
  };
  await expectSeen(parts, label);
}

/** 比べる相手がいるときの、本体の主な部分が見えていて、レーダーの 2 人の線は本人 #1F4FD8・相手 #E0508F（11-5 §2.3.5） */
async function expectBodySeen(page: Page, label: string): Promise<void> {
  const sim = similarityDialog(page);
  const parts = {
    "2 人の行": sim.pairNames.first(),
    "輪の中の %": sim.percent,
    段階の帯: sim.badge,
    大きい文: sim.headline,
    レーダーの本人の線: sim.subjectShape,
    レーダーの相手の線: sim.partnerShape,
    ゲージの目盛: sim.ticks.first(),
    スキル別の一致の件数: sim.counts.first(),
    スキル別の一致のチップ: sim.chips.first(),
    一覧の人: sim.rows.first(),
  };
  await expectSeen(parts, label);
  await expect(sim.subjectShape, label).toHaveCSS("stroke", "rgb(31, 79, 216)");
  await expect(sim.partnerShape, label).toHaveCSS("stroke", "rgb(224, 80, 143)");
}

/** 本体が、白い枠 1 つで、中は見出し（h2）と文だけ（11-5 §2.3.11 の失敗と 0 人） */
async function expectMessage(page: Page, heading: string, text: string): Promise<void> {
  const { body } = similarityDialog(page);
  await expect(body).toHaveText([heading + text]);
  await expect(body.getByRole("heading", { level: 2 })).toHaveText(heading);
}

test('M7-compare-35 類似分析の表示と開閉（責任者・テストテスト 04 の結果）: 開く前は、類似分析の書体の CSS もファイルも読んでいない。「類似分析」で開くと「×」に焦点があり、背景は黒の 70%、小見出し「適性検査」・題・説明・「類似分析とは」の 4 行・人数 7・重ねるのチェックなし。一覧は似ている順の 7 人（89〜83%）で、1 位が相手。類似度・段階・件数が、応答の値から §2.3.3 の式で計算した値と同じ。ヘッダー・説明の枠・類似度のカード・レーダー・ゲージ・チップ・一覧・注記が、CSS で隠れていない。「×」・Esc・背景のどれでも閉じてボタンに焦点が戻り（焦点を移さない click() で開いたときも）、開くたびに API を 1 回呼ぶ。書体は、Sim Noto Sans JP の 400・500・700・900 と Outfit が同じオリジンのファイルで読み込み済みになり、Google Fonts への要求と "Noto Sans JP" の名前の書体が無い', async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const requests = watchRequests(page, () => true);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, seedExam(adminOrg, 4).resultId);
  const sim = similarityDialog(page);

  // 開く前（§2.3.5）: 2 つの書体の宣言（CSS）も、書体のファイルの要求も無い
  const familiesBefore = await fontFamiliesOf(page);
  expect(familiesBefore).toContain("Inter");
  for (const family of [...SIMILARITY_FAMILIES, "Noto Sans JP"]) {
    expect(familiesBefore).not.toContain(family);
  }
  expect(requests.map(urlOf).filter(isSimilarityFontFile).map(fileNameOf)).toEqual([]);
  const beforeOpen = requests.map(pathOf);

  // 開く（1 回目だけ、マウスで押してもボタンに焦点を移さないブラウザ（Safari）に見立てて、焦点を移さない click() で開く）
  const data = await openSimilarity(page, (button) =>
    button.evaluate((el: HTMLButtonElement) => el.click()),
  );
  await expect(sim.layer).toHaveAccessibleName("類似分析");
  await expect(sim.close).toBeFocused();
  expect(
    await sim.layer.evaluate((el) => getComputedStyle(el, "::backdrop").backgroundColor),
    "背景の暗さ",
  ).toBe("rgba(0, 0, 0, 0.7)");
  await expectFrame(page, "開いた形");
  await expectBodySeen(page, "開いた形");
  await expectInputs(page, DEFAULT_INPUTS, "開いた形");

  // 一覧は 7 人で、1 位が相手。応答は、距離の小さい順に 8 人（「集計から除外」した 10 番を除く全員）
  await expectList(page, NEAREST_TO_04.slice(0, 7), "開いた形");
  await expectPartner(page, data, 1, "開いた形");
  const percents = data.candidates.map(({ distance }) => similarityPercent(distance));
  expect(data.candidates.map(({ name }, i) => [name, percents[i]])).toEqual(
    NEAREST_TO_04.map(([index, percent]) => [seedName(index), percent]),
  );

  // 類似度のカード（輪・段階の帯・大きい文）・一覧の札・件数が、応答の値から計算した値と同じ
  const limits = similarityLimits(DEFAULT_INPUTS.highMin, DEFAULT_INPUTS.midMin);
  const nearest = similarityPercent(candidateOf(data, 1).distance);
  await expect(sim.percent).toHaveText(`${nearest}%`);
  await expect(sim.layer.locator(".simcard .rval")).toHaveAttribute(
    "stroke-dasharray",
    similarityRingDash(nearest),
  );
  await expect(sim.badge).toHaveText(similarityZone(nearest, limits).label);
  await expect(sim.headline).toHaveText(similarityZone(nearest, limits).heading);
  await expect(sim.rowBadges).toHaveText(
    percents.slice(0, 7).map((percent) => similarityZone(percent, limits).label),
  );
  const { counts } = similarityMatches(
    data.subject.traits,
    candidateOf(data, 1).traits,
    matchThresholds(DEFAULT_INPUTS.matchHigh, DEFAULT_INPUTS.matchMid),
  );
  expect(counts).toEqual({ ok: 15, yel: 1, red: 0 });
  await expect(sim.counts).toHaveText([`高 ${counts.ok}`, `中 ${counts.yel}`, `低 ${counts.red}`]);

  // 書体（§2.3.5）: 開いてから読んだ CSS で、4 つの太さずつが読み込み済みになる。書体のファイルは、どれも同じオリジンの
  // /_next/static/media/ から読む
  expect(await similarityFontsReady(page)).toEqual(
    SIMILARITY_FONTS.flatMap(({ family, weights }) => weights.map((w) => `${family} ${w}`)),
  );
  const sheets = await similarityFontSheets(page);
  expect(sheets.length).toBeGreaterThan(0);
  for (const sheet of sheets) expect(beforeOpen).not.toContain(sheet);
  const fontRequests = requests.filter((request) => request.resourceType() === "font");
  const { origin } = new URL(page.url());
  for (const url of fontRequests.map(urlOf)) {
    expect(url.origin, url.pathname).toBe(origin);
    expect(url.pathname.startsWith("/_next/static/media/"), url.pathname).toBe(true);
  }
  const fontFiles = fontRequests.map(urlOf).map(fileNameOf);
  for (const { weights, file } of SIMILARITY_FONTS) {
    for (const weight of weights) {
      expect(
        fontFiles.some(
          (name) => name.startsWith(`${file}-`) && name.includes(`-${weight}-normal.`),
        ),
        `${file} ${weight}`,
      ).toBe(true);
    }
  }
  expect(
    requests
      .map(urlOf)
      .filter(({ hostname }) => /^fonts\.(googleapis|gstatic)\.com$/.test(hostname))
      .map(({ href }) => href),
  ).toEqual([]);
  // 増えた書体の名前は、類似分析だけの 2 つ。"Noto Sans JP" の名前では読み込まない（管理画面のほかの部分の字形が変わらない）
  expect((await fontFamiliesOf(page)).sort()).toEqual(
    [...familiesBefore, ...SIMILARITY_FAMILIES].sort(),
  );

  // 閉じる（§2.3.1）。どれも「類似分析」に焦点が戻り、開くたびに API を 1 回呼ぶ
  const calls = () => requests.filter(isSimilarityRequest).length;
  await sim.close.click();
  await expectSimilarityClosed(page, "「×」");
  expect(calls()).toBe(1);

  await openSimilarity(page);
  await expect(sim.close).toBeFocused();
  await closeSimilarity(page);
  expect(calls()).toBe(2);

  await openSimilarity(page);
  await expect(sim.close).toBeFocused();
  await page.mouse.click(5, 450); // 画面の左の端（背景の層）
  await expectSimilarityClosed(page, "背景");
  expect(calls()).toBe(3);

  // 開き直しても、書体の CSS の要求は増えない
  expect(requests.map(pathOf).filter((path) => sheets.includes(path)).length).toBe(sheets.length);
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-compare-35 書体の CSS が届くまで待たされない（11-5 §2.3.5）: 書体の CSS の応答を止めたまま、一覧の表示・人数の変更・Esc で閉じる・比較組織を選んで比較を出す・開いたままブラウザの「戻る」で回答一覧に移る、のどれもできる。CSS が届いたあとに開き直すと、書体が読み込み済みになる", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const { resultId } = seedExam(adminOrg, 4);
  await loginViaUi(page, adminOrg.ownerEmail);
  // 「戻る」が、ページの読み込みでなくアプリの中の移動になるように、回答一覧から開く
  await openResultFromList(page, seedName(4), resultId);
  const rd = resultDetail(page);
  const sim = similarityDialog(page);

  // 結果詳細の CSS は読み終わっているので、ここから先に止まるのは、開いたときに読む書体の CSS だけ
  const release = await holdPath(page, isStylesheetPath);
  await openSimilarity(page);
  await expectList(page, NEAREST_TO_04.slice(0, 7), "書体の CSS を待つ間");
  await typeNumber(sim.topN, "3");
  await expectList(page, NEAREST_TO_04.slice(0, 3), "書体の CSS を待つ間の人数の変更");
  await closeSimilarity(page, "書体の CSS を待つ間の Esc");
  await rd.scope.selectOption("organization");
  await expectComparison(page, "ready");

  await openSimilarity(page);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "回答一覧" })).toBeVisible();
  await expect(sim.layer).toHaveCount(0);
  const arrived = (await fontFamiliesOf(page)).filter((f) => SIMILARITY_FAMILIES.includes(f));
  expect(arrived, "ここまで、書体の CSS は届いていない").toEqual([]);

  await release();
  await openResultFromList(page, seedName(4), resultId);
  await openSimilarity(page);
  await similarityFontsReady(page);
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-compare-35 書体の CSS が読めなかったとき（11-5 §2.3.5）: 一覧は出たままで、ページの誤りも出ない。閉じて開き直すと CSS を読み直し、書体が読み込み済みになる", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, seedExam(adminOrg, 4).resultId);

  // 結果詳細の CSS は読み終わっているので、通信の失敗にするのは、開いたときに読む書体の CSS だけ
  const sheets = watchRequests(page, (request) => isStylesheetPath(pathOf(request)));
  const isStylesheet = (url: URL) => isStylesheetPath(url.pathname);
  await page.route(isStylesheet, (route) => route.abort());
  await openSimilarity(page);
  await expect
    .poll(() => sheets.length > 0 && sheets.every((sheet) => sheet.failure() !== null))
    .toBe(true);
  await expectList(page, NEAREST_TO_04.slice(0, 7), "書体の CSS の失敗のあと");
  await closeSimilarity(page, "書体の CSS の失敗のあとの Esc");
  await page.unroute(isStylesheet);

  const failed = sheets.map(pathOf);
  await openSimilarity(page);
  await similarityFontsReady(page);
  expect(sheets.slice(failed.length).map(pathOf).sort()).toEqual(failed.sort());
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-compare-36 類似分析の操作（責任者・テストテスト 04 の結果）: 一覧の 2 位を押すと、2 人の行・レーダーの相手の線と値・チップの値がその人に替わる。境目を変えると、段階・ゲージの目盛・件数が変わり、相手は変わらない（類似 高の境目を 90 にすると、89% の 1 位が「類似 中」「やや近いタイプです」）。人数を 3・10 にすると 3 人・8 人になり、相手が 1 位に戻る。重ねるをオンにすると、相手は変わらず、一覧の人のうち相手以外の全員の細い線が見える（3 人なら 2 本）。数の入力は、1 字ずつ打っても欄の焦点と文字が残る。どの操作でも API を呼び直さない。閉じて開き直すと入力と相手が、別の人の結果に移っても入力が残り、ページを読み込み直すと初めの値に戻る。ブラウザの保存（localStorage・sessionStorage）に、一覧の人の氏名と結果 ID が無い", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const requests = watchRequests(page, isSimilarityRequest);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, seedExam(adminOrg, 4).resultId);
  const sim = similarityDialog(page);
  const data = await openSimilarity(page);
  await expectPartner(page, data, 1, "開いた形");

  // 一覧の 2 位を押す（一覧は変わらない）
  await sim.rows.nth(1).click();
  await expectPartner(page, data, 2, "2 位を押す");
  await expect(sim.percent).toHaveText("88%");
  await expectList(page, NEAREST_TO_04.slice(0, 7), "2 位を押す");

  // 類似の境目（§2.3.3・§2.3.7）。ゲージの目盛・一覧の札・類似度のカードの段階が変わり、相手は 2 位の人のまま
  await expect(sim.ticks).toHaveText(["0", "65", "80", "100"]);
  await typeNumber(sim.highMin, "86.5");
  await expect(sim.ticks).toHaveText(["0", "65", "86.5", "100"]);
  await expect(sim.rowBadges).toHaveText([
    ...Array<string>(5).fill("類似 高"), // 89・88・88・88・87%
    ...Array<string>(2).fill("類似 中"), // 84・83%
  ]);
  await expect(sim.badge).toHaveText("類似 高");
  await expect(sim.headline).toHaveText("とても近いタイプです");
  await typeNumber(sim.highMin, "90");
  await expect(sim.ticks).toHaveText(["0", "65", "90", "100"]);
  await typeNumber(sim.midMin, "88.5");
  await expect(sim.ticks).toHaveText(["0", "88.5", "90", "100"]);
  await expect(sim.rowBadges).toHaveText(["類似 中", ...Array<string>(6).fill("類似 低")]);
  await expect(sim.badge).toHaveText("類似 低"); // 2 位は 88%
  await expect(sim.headline).toHaveText("タイプが異なります");
  await expectPartner(page, data, 2, "類似の境目を変える");
  await sim.rows.nth(0).click();
  await expectPartner(page, data, 1, "1 位を押す");
  await expect(sim.badge).toHaveText("類似 中"); // 1 位は 89%
  await expect(sim.headline).toHaveText("やや近いタイプです");

  // 一致の境目（§2.3.3・§2.3.8）。件数とチップの札が変わり、相手は変わらない
  await sim.rows.nth(1).click();
  await expect(sim.counts).toHaveText(["高 13", "中 3", "低 0"]);
  await typeNumber(sim.matchHigh, "2.5");
  await typeNumber(sim.matchMid, "4.5");
  await expect(sim.counts).toHaveText(["高 11", "中 4", "低 1"]);
  await expect(sim.chips.locator(".lvp").filter({ hasText: "低" })).toHaveCount(1);
  await expectPartner(page, data, 2, "一致の境目を変える");

  // 表示する人数と、一覧の人を全員うすく重ねる（§2.3.10）。人数を変えると、相手は 1 位に戻る。重ねるのは、一覧の人のうち相手以外の全員の
  // 線で、相手は変わらない
  const linesOf = (...ranks: readonly number[]) =>
    ranks.map((rank) => radarPoints(candidateOf(data, rank).traits));
  const expectLines = (expected: readonly string[], label: string) =>
    expect
      .poll(
        () =>
          sim.backgroundLines.evaluateAll((lines) =>
            lines.map((line) => line.getAttribute("points")),
          ),
        { message: label },
      )
      .toEqual(expected);
  await typeNumber(sim.topN, "3");
  await expectList(page, NEAREST_TO_04.slice(0, 3), "人数 3");
  await expectPartner(page, data, 1, "人数 3");
  await expectLines([], "重ねない");
  await sim.rows.nth(1).click();
  await sim.showAll.check();
  await expectLines(linesOf(1, 3), "重ねる");
  await expectSeen(
    { "1 位の線": sim.backgroundLines.nth(0), "3 位の線": sim.backgroundLines.nth(1) },
    "重ねる",
  );
  await expectPartner(page, data, 2, "重ねる");
  await sim.rows.nth(2).click();
  await expectLines(linesOf(1, 2), "重ねたまま 3 位を押す");
  // 10 と打つ。1 字目の「1」では、欄の文字はそのままで、3 人に収める。応答は 8 人なので、「10」で 8 人
  await typeNumber(sim.topN, "1");
  await expect(sim.people).toHaveText("3人");
  await page.keyboard.type("0");
  await expect(sim.topN).toHaveValue("10");
  await expectList(page, NEAREST_TO_04, "人数 10");
  await expectPartner(page, data, 1, "人数 10");
  await expectLines(linesOf(2, 3, 4, 5, 6, 7, 8), "人数 10");

  // 閉じて開き直すと、入力と、選んだ相手（まだ一覧にいる）が残る
  await sim.rows.nth(1).click();
  const changed: SimilarityInputs = {
    topN: "10",
    showAll: true,
    highMin: "90",
    midMin: "88.5",
    matchHigh: "2.5",
    matchMid: "4.5",
  };
  expect(requests.length, "ここまでの操作で API を呼んだ回数").toBe(1);
  await closeSimilarity(page);
  const again = await openSimilarity(page);
  await expectInputs(page, changed, "開き直し");
  await expectList(page, NEAREST_TO_04, "開き直し");
  await expectPartner(page, again, 2, "開き直し");
  await expectLines(linesOf(1, 3, 4, 5, 6, 7, 8), "開き直し");

  // 別の人の結果に移っても（回答一覧から。同じページのまま）、入力は残る。相手は、前の結果で選んだ人（この一覧にもいる）でなく、1 位
  await closeSimilarity(page);
  await moveToAnotherPerson(page, seedName(7), seedExam(adminOrg, 7).resultId);
  const other = await openSimilarity(page);
  expect(other.subject.name).toBe(seedName(7));
  expect(other.candidates.map(({ name }) => name)).toContain(candidateOf(data, 2).name);
  await expectInputs(page, changed, "別の人の結果");
  await expect(sim.rows).toHaveCount(8);
  await expectPartner(page, other, 1, "別の人の結果");

  // ブラウザに保存しない（§2.3.10）。ページを読み込み直すと、初めの値に戻る
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  for (const { name, resultId } of [...data.candidates, ...other.candidates]) {
    expect(stored).not.toContain(name);
    expect(stored).not.toContain(resultId);
  }
  await openResultDetail(page, seedExam(adminOrg, 4).resultId);
  const reloaded = await openSimilarity(page);
  await expectInputs(page, DEFAULT_INPUTS, "読み込み直し");
  await expectPartner(page, reloaded, 1, "読み込み直し");
  expect(errors, "ページの誤り").toEqual([]);
});

test("M7-compare-37 類似分析の閲覧範囲（テストテスト 07 の結果）: 責任者の 1 位は既存スタッフの 09（87%）で、人数を 10 にすると 8 人。役割 admin の 1 位は 08（84%）で、人数を 10 にしても 7 人。役割 admin のページの HTML（ポップアップを含む全体）と応答に、既存スタッフ（09・10）の氏名と結果 ID が無い。「集計から除外」した 10 は、責任者の一覧にも応答にも無いが、責任者が 10 の結果を開くと、似ている順の 7 人が出る", async ({
  page,
  browser,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const { resultId } = seedExam(adminOrg, 7);
  const executives = [9, 10].map((index) => ({
    name: seedName(index),
    resultId: seedExam(adminOrg, index).resultId,
  }));

  // 責任者: 既存スタッフも相手に入る
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId);
  const owner = await openSimilarity(page);
  const ownerSim = similarityDialog(page);
  await expect(ownerSim.rows).toHaveCount(7);
  await expect(ownerSim.names.first()).toHaveText(seedName(9));
  await expect(ownerSim.percents.first()).toHaveText("87%類似度");
  await expect(ownerSim.pairNames).toHaveText([seedName(7), seedName(9)]);
  await typeNumber(ownerSim.topN, "10");
  await expect(ownerSim.people).toHaveText("8人");
  expect((await ownerSim.names.allTextContents()).sort()).toEqual(
    [1, 2, 3, 4, 5, 6, 8, 9].map(seedName),
  );
  expect(JSON.stringify(owner)).not.toContain(seedName(10));
  expect(JSON.stringify(owner)).not.toContain(seedExam(adminOrg, 10).resultId);
  // 本人が既存スタッフでも、「集計から除外」されていても、開けて、同じ手順で相手を選ぶ（§2.3.2）
  await openResultDetail(page, seedExam(adminOrg, 10).resultId);
  await openSimilarity(page);
  await expectList(page, NEAREST_TO_10.slice(0, 7), "既存スタッフ 10 の結果");

  // 責任者以外: 求職者だけ（K-29）
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminContext.newPage();
  const adminErrors = watchPageErrors(adminPage);
  await loginViaUi(adminPage, adminOrg.adminEmail);
  await openResultDetail(adminPage, resultId);
  const admin = await openSimilarity(adminPage);
  const adminSim = similarityDialog(adminPage);
  await expect(adminSim.names.first()).toHaveText(seedName(8));
  await expect(adminSim.percents.first()).toHaveText("84%類似度");
  await expect(adminSim.pairNames).toHaveText([seedName(7), seedName(8)]);
  await typeNumber(adminSim.topN, "10");
  await expect(adminSim.people).toHaveText("7人");
  expect((await adminSim.names.allTextContents()).sort()).toEqual(
    [1, 2, 3, 4, 5, 6, 8].map(seedName),
  );
  // ページの全体（開いているポップアップの中身を含む）と応答の、どちらにも既存スタッフのものが無い
  const html = await adminPage.content();
  expect(html.includes(seedName(8)), "HTML に一覧の人の氏名がある").toBe(true);
  const hidden = executives.flatMap((executive) => [executive.name, executive.resultId]);
  for (const text of [html, JSON.stringify(admin)]) {
    expect(hidden.filter((value) => text.includes(value))).toEqual([]);
  }
  expect([...errors, ...adminErrors], "ページの誤り").toEqual([]);
  await adminContext.close();
});

test("M7-compare-38 類似分析の 0 人: 本人だけの組織では、本体が見出し「比べられる人がまだいません」と 0 人の文だけになり、ヘッダー・説明の枠・操作の帯・注記はそのまま出る", async ({
  page,
}) => {
  const errors = watchPageErrors(page);
  const data = await openSimilarityAlone(page);
  expect(data.candidates).toEqual([]);
  await expectMessage(
    page,
    "比べられる人がまだいません",
    "同じ組織で、結果が出ている人が増えると、ここに表示されます。",
  );
  await expectFrame(page, "0 人");
  expect(errors, "ページの誤り").toEqual([]);
});

test("ID なし 類似分析の読み込み中と失敗（11-5 §2.3.11）: 応答を待つ間は「データを読み込んでいます」、通信の失敗では「データを読み込めませんでした」と文だけを本体に出し、ヘッダー・説明の枠・操作の帯・注記はそのまま出る。閉じて開き直すと、読み直して一覧が出る", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  const requests = watchRequests(page, isSimilarityRequest);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, seedExam(adminOrg, 4).resultId);
  const sim = similarityDialog(page);

  // 読み込み中（要求を止める）
  const release = await holdPath(page, isSimilarityPath, "abort");
  await resultDetail(page).similarity.click();
  await expect(sim.close).toBeFocused();
  await expect(sim.body).toHaveText(["データを読み込んでいます"]);
  await expectFrame(page, "読み込み中");

  // 失敗（止めた要求を、通信の失敗にする）
  await release();
  await expectMessage(
    page,
    "データを読み込めませんでした",
    "通信状況をご確認のうえ、もう一度お試しください。",
  );
  await expectFrame(page, "失敗");
  expect(requests.length).toBe(1);

  // 閉じて開き直すと読み直す
  await closeSimilarity(page, "失敗のあとの Esc");
  await openSimilarity(page);
  expect(requests.length).toBe(2);
  await expectList(page, NEAREST_TO_04.slice(0, 7), "開き直し");
  expect(errors, "ページの誤り").toEqual([]);
});

test("ID なし 類似分析のポップアップは、開いたあとに勝手に閉じない（11-5 §2.3.1。1440×900）: 「類似分析」の左の端から 45px の所をダブルクリックして、2 回目のクリックが、開いたポップアップの背景に当たっても、比較組織の比較を待つ間に開いて、開いている間に比較が届いても、開いたままで一覧が出る", async ({
  page,
  adminOrg,
}) => {
  const errors = watchPageErrors(page);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, seedExam(adminOrg, 4).resultId);
  const { similarity } = resultDetail(page);
  const sim = similarityDialog(page);
  // クリックの当たった要素（ボタンの中の文字は、ボタン）と、続けて押した回数。DIALOG は、背景の層そのもの（中の部品なら、その要素になる）。
  // 続けて押した分は、window で止まって、ページの部品には届かない（06 §2.4）ので、止まる前に、window で集める
  const clicks = await page.evaluateHandle(() => {
    const seen: string[] = [];
    window.addEventListener(
      "click",
      (event) => {
        const target = event.target instanceof Element ? event.target : null;
        seen.push(`${(target?.closest("button") ?? target)?.tagName ?? ""} ${event.detail}`);
      },
      true,
    );
    return seen;
  });

  // 2 回目は、開いたのを見てから、同じ場所で押す（ダブルクリックの 2 回目は、クリックの数が 2）
  const box = await similarity.boundingBox();
  if (!box) throw new Error("「類似分析」が見えません");
  await page.mouse.move(box.x + 45, box.y + box.height / 2);
  await page.mouse.down({ clickCount: 1 });
  await page.mouse.up({ clickCount: 1 });
  await expect(sim.layer).toBeVisible();
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await nextFrames(page);
  expect(await clicks.jsonValue()).toEqual(["BUTTON 1", "DIALOG 2"]);
  await expectList(page, NEAREST_TO_04.slice(0, 7), "ダブルクリックのあと");

  // 比較を待つ間に開く（比較の要求を止める）。比較が届くと、後ろの結果詳細が描き直される
  await closeSimilarity(page);
  const release = await holdPath(page, (path) => path.endsWith("/comparison"));
  await resultDetail(page).scope.selectOption("organization");
  await expectComparison(page, "loading");
  await openSimilarity(page);
  await release();
  await expectComparison(page, "ready");
  await nextFrames(page);
  await expectList(page, NEAREST_TO_04.slice(0, 7), "比較が届いたあと");
  expect(errors, "ページの誤り").toEqual([]);
});
