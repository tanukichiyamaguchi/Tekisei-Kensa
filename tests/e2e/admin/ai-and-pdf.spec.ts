// AI 解説（11-6 §5.3。スタブのプロバイダ）: M7-ai-38 タブ・採用向けの案内・生成中・表示（E-20 の置き換え）と読み直し（409・開いたときの
// 生成中・10 分の打ち切り。§2.3.5）と育成・定着のタブの中身、M7-ai-39 育成・定着の 8 項目の入力 → 生成 → 表示と、未選択のときの不正の
// 表示・開いたときの生成中、M7-ai-40 責任者の受験、M7-ai-41 経年比較の作成 → 作成中 → レポートと、スコア比較の切り替えを画面の状態に
// 書くこと、M7-ai-42 失敗と作り直し（採用向けと育成・定着）と、生成の要求のそのほかの失敗（§2.3.4）と、経年比較の確認画面の失敗の文
// （§2.6.4。502・503・404・本物の 409 LONGITUDINAL_*（読み直して表示制限になったときの焦点を含む）・読み直しの 10 分の打ち切り・
// 開いたときの失敗）。E-21 PDF ダウンロード（06 §3.5.11、07 §9、要件定義書 §6.2 A-10）。
// 別の画面で始まった生成（開いたときの生成中）は、アプリと同じリポジトリの関数で作る（直接は書かない）。読み直しの 10 分の打ち切りと、
// 育成・定着の開いたときの生成中の読み直し（3 秒）は、ブラウザの時計（page.clock）を進めて確かめる。選んだタブを画面の状態（aiTab）に
// 書くことは、読む部品（PDF のダウンロード）が入る PR-7.12 の M7-ai-43 で確かめる。経年比較のスコア比較で変化なしを出しているか
// （aiKeinenFlat）を画面の状態に書くことは、1 年経過の帯から専用リンク画面を開き、← 戻るでレポートを作り直したときの初めの値で確かめる
// （AiArea が画面の状態の値をレポートに渡す。11-6 §3.7.6 の 1.4 版。PDF に写すことは PR-7.12）。
// タブは採用向け・育成・定着・経年比較の 3 つ（11-6 §2.2。経年比較のタブの 11-7 の状態は longitudinal.spec.ts の M7-keinen-40〜44）。
// 育成・定着と経年比較は、E2E のサーバの環境変数 AI_TRAINING_PROMPT_VERSION=training-v1・AI_LONGITUDINAL_PROMPT_VERSION=longitudinal-v1
// で有効（e2e.yml。11-6 §3.8。本番は依頼主の確認まで無効）。表示上の役職が責任者の受験は経年比較のタブだけで、選ばれている（AI 解説の
// 領域と目次の「AI解説」も出る）。待ち合わせはパネルの data-status と、11-6 §2.1 の要素（#ai・.ai-loading・.ai-fail・.ai-rec・.ai-ik）、
// 経年比較はパネルの根 .kh の data-screen（11-7 §2.4）で行う。生成中の表示は、生成の要求を page.route で止めて確かめてから放す。
// 経年比較の 2 回の受験は 11-7 の再受験の流れ（前回の候補を付けた登録・送信）で用意する。経年比較の確認画面の失敗のうち、502・503・404 は
// page.route で応答を返し（経年比較のスタブは氏名で失敗させない。11-6 §3.7.3）、409 LONGITUDINAL_* は画面と同じ API で組み合わせを
// 変える・前回の受検者を削除して、本物の応答を起こす。位置は実行のときに測る（決め打ちしない）。
// PDF は結果詳細と同じ部品の印刷の形（11-4 §2.18）。PR-7.12 まで、全画面の PDF の AI 解説は採用向けの表示だけ（タブの行・生成前の案内・
// 育成・定着は描かない。育成・定着が生成済みでタブを表示していても載らない）。画面の状態は既定（第二候補は出さない・タブはドライビング）で
// 描く（ダウンロードのポップアップの文と PDF の作り、画面の状態を写すことは 11-5 の PR-7.12）
import { readFile } from "node:fs/promises";

import type { Locator, Page } from "@playwright/test";
import { extractText, getDocumentProxy } from "unpdf";

import {
  addReexam,
  addReexamChanged,
  aiArea,
  aiGenerationElsewhere,
  alertToast,
  answerLink,
  backdateResult,
  expect,
  expectComparison,
  expectLongitudinalScreen,
  focusByKeyboard,
  holdAiPost,
  linkPrevious,
  loginViaUi,
  longitudinal,
  nextAiPost,
  openResultDetail,
  rectOf,
  resultDetail,
  seedExam,
  selectTrainingContext,
  submitNamed,
  submitType,
  test,
  TRAINING_CONTEXT_SAMPLE,
  watchAiGets,
  watchAiPosts,
} from "../support/admin-ui";
import {
  TRAINING_CONTEXT_ITEMS,
  TRAINING_CONTEXT_KEYS,
  trainingContextLabel,
} from "@/lib/masters/training-context";

/** 採用向けの生成前の案内（11-6 §2.4.2） */
const RECRUITMENT_INTRO = {
  title: "AI 採用アドバイザー",
  subtitle: "診断結果を、面接と採用判断で使える形に変換します",
  featureTitles: [
    "即戦力性・離職リスク・総合判定",
    "この人物の要約と、強み・注意点",
    "面接で深掘りすべき質問",
  ],
  featureDescriptions: [
    "採用すべきかの判断材料を、3つの指標で提示します",
    "スコアから人物像を一言で。面接前に見極めたい点も具体的に",
    "その方に合わせた質問と、何を見極めるかまで提示します",
  ],
};

/** 育成・定着の生成前の案内（11-6 §2.5.2） */
const TRAINING_INTRO = {
  title: "AI 育成・定着アドバイザー",
  subtitle: "すでに働いているスタッフを、どう育て、どう定着させるか",
  featureTitles: [
    "すぐに手を打つべき理由と、その一手",
    "期待する役割に向けて、どう育てるか",
    "日常の接し方と、1on1で聞くこと",
  ],
  featureDescriptions: [
    "いま何が起きているか、今週まず何をするかを提示します",
    "何が足りず、どう埋めるかを順番に沿って提示します",
    "そのまま使える言い方つき。○と×の形で提示します",
  ],
  need: "下の8項目にご記入いただくことで、その方の今の状況に合わせた内容を生成します。すべて選択式で、20秒ほどで完了します。",
  needStrong: "その方の今の状況に合わせた内容",
  warn: "一度生成した内容は、あとから修正できません。生成前に入力内容をご確認ください。",
  warnStrong: "あとから修正できません",
};

/** 育成・定着の 8 項目の見出しと未選択の表示（11-6 §2.5.3） */
const TRAINING_CONTEXT_HEADING = "現場の状況を入力（8項目）";
const TRAINING_CONTEXT_PLACEHOLDER = "選択してください";

/** 育成・定着の表示（11-6 §2.5.5 の 1〜7） */
const TRAINING_VIEW = {
  band: "AI 育成・定着アドバイザー",
  tag: "在籍スタッフ向け",
  chips: ["期待役割へのマッチ度", "離職リスク", "サポートの必要度"],
  sections: [
    "1. すぐに手を打つべき理由と、その一手",
    "2. 期待役割に向けて",
    "3. 日常の接し方（○と×）",
    "4. 次回の1on1で聞くこと",
  ],
  footer:
    "※ 診断スコア（16特性・ソーシャルスタイル・資質タイプ）と、ご入力いただいた勤務状況をもとにAIが自動生成しています。",
};

/** 育成・定着の判定チップの色の段階（11-6 §2.5.5 の表。値の空白を除いて比べる。bad は使わない） */
function trainingTone(kind: "match" | "risk" | "support", value: string): "good" | "warn" | "mid" {
  const compact = value.replace(/\s/g, "");
  const high = ["非常に高い", "高い"].includes(compact);
  const low = ["低い", "非常に低い"].includes(compact);
  if (kind === "match") return high ? "good" : low ? "warn" : "mid";
  return low ? "good" : high ? "warn" : "mid";
}

/** 生成中（11-6 §2.3.3。「~」は半角） */
const GENERATING = {
  title: "AIが解説を作成しています",
  lines: [
    "スコアを読み込み、人物の要約・面接のアドバイスを生成中…",
    "完了まで30~90秒ほどお待ちください",
  ],
};

/** 採用向けの表示の注意書き（11-6 §2.4.3 の 4） */
const CAUTION =
  "ご注意：この解説は「個人」だけを見た結果です。採用の判断では、「概要」で比較組織を選んだときに出る「組織との合致度」が高い人ほど、採用しやすい目安になります。";
/** 末尾（T-09。11-6 §2.4.3 の 11） */
const DISCLAIMER =
  "※ 診断スコア（16特性・ソーシャルスタイル・リスク指標）をもとにAIが自動生成しています。生成結果は責任者が内容をご確認のうえご活用ください。";

/** 採用向けの表示の並び（11-6 §2.4.3 の 4〜11。節と箱は見出しの文） */
const RECRUITMENT_VIEW_ORDER = [
  "注意書き",
  "判定チップ",
  "この人物の要約",
  "◎ このサロンで活きる強み",
  "△ 採用前に見極めたい注意点",
  "面接で深掘りすべき質問",
  "長く働いてもらうための接し方・育て方",
  "⚠ 辞めそうなサイン ＆ 引き止めの一手",
  "末尾",
];

/** 失敗の枠（T-18 に続く invalid_json の理由の文。11-6 §2.3.4） */
const FAILED_INVALID_JSON =
  "AI解説の生成に失敗しました。AI の応答を解釈できませんでした。再試行してください";
/** 読み直しが 10 分たっても終わらないときの枠（T-29。11-6 §2.3.4） */
const POLLING_TIMEOUT = "時間内に完了しませんでした。ページを再読み込みしてください";
/** 生成中の読み直しの間隔（11-6 §2.3.5。3 秒）と、間隔の確かめに見込むずれ */
const POLL_INTERVAL_MS = 3_000;
const POLL_JITTER_MS = 500;

/** 離職リスクの判定チップの色の段階（11-6 §2.4.4 の表。値の空白を除いて比べる） */
function retentionRiskTone(value: string): "good" | "warn" | "mid" {
  const compact = value.replace(/\s/g, "");
  if (["低い", "非常に低い"].includes(compact)) return "good";
  if (["高い", "非常に高い", "やや高い"].includes(compact)) return "warn";
  return "mid";
}

/** 本文の子の並び（要素の id、無ければ要素名） */
const bodyOrder = (page: Page): Promise<string[]> =>
  page
    .locator("#rd .rd-body > *")
    .evaluateAll((els) => els.map((el) => el.id || el.tagName.toLowerCase()));

test("M7-ai-38 採用向け: 目次の下にタブ 3 つ（初めは採用向け）、案内 →「採用向けAI解説を生成」→ 生成中（見出しと 2 行の説明。輪に枠と回転が当たらない）→ 表示の並び（注意書き → チップ → 要約 → 強み・注意点 → 質問 → 接し方 → 辞めそうなサイン → 末尾）とチップの色のクラス、生成日時が無い。再読み込みしても表示のままで生成ボタンが無く、要求が出ない", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId);
  const ai = aiArea(page);
  const panel = ai.panel("recruitment");

  // タブの行は目次の下（領域は目次と新しいレイアウトの間。§2.1）。採用向け・育成・定着・経年比較の 3 つで、初めは採用向け（§2.2）
  expect(await bodyOrder(page)).toEqual(["rd-head", "rsn-wrap", "ai", "rs2", "dialog", "dialog"]);
  await expect(ai.root).toHaveAttribute("aria-label", "AI解説");
  await expect(ai.tabs).toHaveText(["採用向けAI解説", "育成・定着AI解説", "経年比較AI解説"]);
  expect((await rectOf(ai.tablist)).top).toBeGreaterThan(
    (await rectOf(resultDetail(page).toc)).bottom,
  );
  await expect(ai.tab("recruitment")).toHaveAttribute("aria-selected", "true");
  await expect(ai.tab("training")).toHaveAttribute("aria-selected", "false");
  await expect(ai.tab("longitudinal")).toHaveAttribute("aria-selected", "false");
  await expect(panel).toBeVisible();
  await expect(ai.panel("training")).toBeHidden();
  await expect(ai.panel("longitudinal")).toBeHidden();
  await expect(panel).toHaveAttribute("data-status", "not_generated");

  // 生成前の案内（§2.4.2）
  const intro = panel.locator(".ai-intro");
  await expect(intro.locator("h2.ih-t")).toHaveText(RECRUITMENT_INTRO.title);
  await expect(intro.locator(".ih-s")).toHaveText(RECRUITMENT_INTRO.subtitle);
  await expect(intro.locator(".fi-t")).toHaveText(RECRUITMENT_INTRO.featureTitles);
  await expect(intro.locator(".fi-d")).toHaveText(RECRUITMENT_INTRO.featureDescriptions);
  await expect(ai.genButton("recruitment")).toBeEnabled();

  // 生成中（§2.3.3）: 生成ボタンは押すとすぐ消え、案内は残る。見出しと説明は role="status"。輪（svg.spinner）には管理画面の
  // .spinner の枠と回転が当たらない（admin.css の .spinner は .ai-analysis__progress の下だけ）
  const posts = watchAiPosts(page, resultId);
  const release = await holdAiPost(page, resultId);
  await ai.genButton("recruitment").click();
  const status = panel.getByRole("status");
  await expect(status.locator(".ttl")).toHaveText(GENERATING.title);
  for (const line of GENERATING.lines) await expect(status.locator(".sub")).toContainText(line);
  await expect(ai.genButton("recruitment")).toHaveCount(0);
  await expect(intro).toBeVisible();
  const spinner = ai.loading.locator("svg.spinner");
  await expect(spinner).toHaveCSS("border-top-width", "0px");
  await expect(spinner).toHaveCSS("animation-name", "none");
  release();

  // 表示（§2.4.3）
  await expect(ai.view).toBeVisible({ timeout: 30_000 });
  await expect(panel).toHaveAttribute("data-status", "completed");
  await expect(ai.loading).toHaveCount(0);
  await expect(intro).toHaveCount(0);
  await expect(ai.genButton("recruitment")).toHaveCount(0);
  await expect(ai.view.locator(".ai-head h2")).toHaveText("AI 採用・育成アドバイザー");
  const order = await ai.view
    .locator(".ai-caution, .verdict, h3.ai-label, .mini h4, .ra-head, .ai-foot")
    .evaluateAll((els) =>
      els.map((el) =>
        el.classList.contains("ai-caution")
          ? "注意書き"
          : el.classList.contains("verdict")
            ? "判定チップ"
            : el.classList.contains("ai-foot")
              ? "末尾"
              : (el.textContent ?? "").trim(),
      ),
    );
  expect(order).toEqual(RECRUITMENT_VIEW_ORDER);
  await expect(ai.view.locator("p.ai-caution")).toHaveText(CAUTION);
  await expect(ai.view.locator(".ai-foot")).toHaveText(DISCLAIMER);

  // 判定チップ（§2.4.3 の 5・§2.4.4）: 即戦力性 → 離職リスク → 総合判定。スタブの即戦力性「中」は mid、総合判定「要検討」は warn、
  // 離職リスクは表示された値から §2.4.4 の規則で求めた色
  const chips = ai.view.locator(".vchip");
  await expect(chips.locator(".vk")).toHaveText(["即戦力性", "離職リスク", "総合判定"]);
  await expect(chips.nth(0).locator(".vv")).toHaveText("中");
  await expect(chips.nth(2).locator(".vv")).toHaveText("要検討");
  await expect(chips.nth(0)).toHaveAttribute("class", "vchip mid");
  await expect(chips.nth(2)).toHaveAttribute("class", "vchip warn");
  const risk = (await chips.nth(1).locator(".vv").textContent()) ?? "";
  await expect(chips.nth(1)).toHaveAttribute("class", `vchip ${retentionRiskTone(risk)}`);

  // 質問の番号と「見極め：」、接し方の札、辞めそうなサインの札（§2.4.3 の 8〜10）。生成日時は出さない（ai-08）
  await expect(ai.view.locator(".q .qn")).toHaveText(["1", "2", "3"]);
  await expect(ai.view.locator(".q .qintent .e")).toHaveText(["見極め：", "見極め：", "見極め："]);
  await expect(ai.view.locator(".a .ahead")).toHaveText([
    "関わり方",
    "任せ方",
    "認め方",
    "伸ばし方",
  ]);
  await expect(ai.view.locator(".ra-k")).toHaveText(["サイン", "一手"]);
  await expect(ai.root).not.toContainText("生成日時");
  expect(posts).toHaveLength(1);

  // 再読み込みしても保存済みを表示し、生成ボタンが無く、要求が出ない
  await page.reload();
  await expectComparison(page, "none");
  await expect(ai.view).toBeVisible();
  await expect(panel).toHaveAttribute("data-status", "completed");
  await expect(panel.getByRole("button")).toHaveCount(0);
  await expect(ai.root).not.toContainText("生成日時");
  expect(posts).toHaveLength(1);
});

test("M7-ai-38 育成・定着のタブ: 押すと育成・定着のパネル（案内・枠・警告・8 項目の入力欄・押せる「育成・定着AI解説を生成」。準備中の注記は無い）が出て採用向けのパネルが隠れ、URL は変わらない。キーボードは左右の矢印・Home・End（3 つのタブを移り、端では止まる。End は経年比較）。?ai=training で開くと育成・定着が選ばれている", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId);
  const ai = aiArea(page);
  const url = page.url();

  // 押すと選ぶ（§2.2）。選んでいるタブを押しても何もしない
  await ai.tab("training").click();
  await expect(ai.tab("training")).toHaveAttribute("aria-selected", "true");
  await expect(ai.tab("recruitment")).toHaveAttribute("aria-selected", "false");
  await expect(ai.panel("training")).toBeVisible();
  await expect(ai.panel("recruitment")).toBeHidden();
  await ai.tab("training").click();
  await expect(ai.tab("training")).toHaveAttribute("aria-selected", "true");
  expect(page.url()).toBe(url);

  // 育成・定着のパネル（§2.5.1・§2.5.2・§2.3.2）: 生成の入口（案内・枠・警告（「！」の丸は読み上げない）→ 8 項目の入力欄 → 生成ボタン）。
  // 育成・定着は E2E のサーバで有効なので、生成ボタンは押せ、準備中の注記は無い
  const panel = ai.panel("training");
  await expect(panel).toHaveAttribute("data-status", "not_generated");
  await expect(panel.locator("h2.ih-t")).toHaveText(TRAINING_INTRO.title);
  await expect(panel.locator(".ih-s")).toHaveText(TRAINING_INTRO.subtitle);
  await expect(panel.locator(".fi-t")).toHaveText(TRAINING_INTRO.featureTitles);
  await expect(panel.locator(".fi-d")).toHaveText(TRAINING_INTRO.featureDescriptions);
  await expect(panel.locator(".need")).toHaveText(TRAINING_INTRO.need);
  await expect(panel.locator(".need b")).toHaveText(TRAINING_INTRO.needStrong);
  await expect(panel.locator(".warn p")).toHaveText(TRAINING_INTRO.warn);
  await expect(panel.locator(".warn b")).toHaveText(TRAINING_INTRO.warnStrong);
  await expect(panel.locator(".warn-i")).toHaveText("！");
  await expect(panel.locator(".warn-i")).toHaveAttribute("aria-hidden", "true");
  await expect(ai.genButton("training")).toBeEnabled();
  await expect(panel.locator(".ai-note")).toHaveCount(0);
  const start = await panel
    .locator(".ai-start.ai-start--training > *")
    .evaluateAll((els) => els.map((el) => el.className));
  expect(start).toEqual(["ai-intro ai-intro--training", "ai-ctx", "ai-gen-btn"]);

  // キーボード（§2.2）: 選んでいるタブだけ tabindex 0。左右の矢印で隣へ移って選び（端では止まる）、Home・End で先頭・末尾（経年比較）
  await ai.tab("recruitment").click();
  await focusByKeyboard(ai.tab("recruitment"));
  await expect(ai.tab("recruitment")).toHaveAttribute("tabindex", "0");
  await expect(ai.tab("training")).toHaveAttribute("tabindex", "-1");
  await expect(ai.tab("longitudinal")).toHaveAttribute("tabindex", "-1");
  await page.keyboard.press("ArrowRight");
  await expect(ai.tab("training")).toBeFocused();
  await expect(ai.tab("training")).toHaveAttribute("aria-selected", "true");
  await expect(ai.tab("training")).toHaveAttribute("tabindex", "0");
  await expect(ai.tab("recruitment")).toHaveAttribute("tabindex", "-1");
  await expect(ai.panel("training")).toBeVisible();
  await expect(ai.panel("recruitment")).toBeHidden();
  await page.keyboard.press("ArrowRight");
  await expect(ai.tab("longitudinal")).toBeFocused();
  await expect(ai.tab("longitudinal")).toHaveAttribute("aria-selected", "true");
  await expect(ai.tab("longitudinal")).toHaveAttribute("tabindex", "0");
  await expect(ai.tab("training")).toHaveAttribute("tabindex", "-1");
  await expect(ai.panel("longitudinal")).toBeVisible();
  await expect(ai.panel("training")).toBeHidden();
  await page.keyboard.press("ArrowRight");
  await expect(ai.tab("longitudinal")).toBeFocused();
  await expect(ai.tab("longitudinal")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(ai.tab("training")).toBeFocused();
  await expect(ai.tab("training")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(ai.tab("recruitment")).toBeFocused();
  await expect(ai.tab("recruitment")).toHaveAttribute("aria-selected", "true");
  await expect(ai.panel("recruitment")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(ai.tab("recruitment")).toBeFocused();
  await expect(ai.tab("recruitment")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(ai.tab("longitudinal")).toBeFocused();
  await expect(ai.tab("longitudinal")).toHaveAttribute("aria-selected", "true");
  await expect(ai.panel("longitudinal")).toBeVisible();
  await page.keyboard.press("Home");
  await expect(ai.tab("recruitment")).toBeFocused();
  await expect(ai.tab("recruitment")).toHaveAttribute("aria-selected", "true");
  expect(page.url()).toBe(url);

  // URL の ai（画面の状態の aiTab。§3.7.6）で初めのタブを選ぶ
  await openResultDetail(page, resultId, "?ai=training", "none");
  await expect(ai.tab("training")).toHaveAttribute("aria-selected", "true");
  await expect(ai.panel("training")).toBeVisible();
  await expect(ai.panel("recruitment")).toBeHidden();
});

test("M7-ai-38 生成の要求が 409 AI_ALREADY_GENERATING（別の画面で生成中）: 生成中の表示で読み直し（GET …/recruitment）、生成が終わると表示になる。読み直しの間にタブを切り替えても読み直しは続く", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId);
  const ai = aiArea(page);
  const gets: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "GET" && req.url().endsWith(`/${resultId}/ai-analysis/recruitment`)) {
      gets.push(req.url());
    }
  });
  // 実際の生成を通して終わるまで待ってから、画面には別の画面で生成中のときの応答（409）を返す
  await page.route(`**/api/v1/admin/results/${resultId}/ai-analysis/recruitment`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    return route.fulfill({
      status: 409,
      contentType: "application/json",
      body: JSON.stringify({
        error: {
          code: "AI_ALREADY_GENERATING",
          message: "AI 解説を生成中です。しばらくしてから再度お試しください",
          details: {},
        },
      }),
    });
  });
  await ai.genButton("recruitment").click();
  await expect(ai.loading).toBeVisible();
  await expect(ai.panel("recruitment")).toHaveAttribute("data-status", "generating");
  await expect(ai.genButton("recruitment")).toHaveCount(0);

  // 育成・定着のタブへ移っても、採用向けのパネルは隠れているだけで読み直しを続ける（§2.1）
  await ai.tab("training").click();
  await expect(ai.panel("recruitment")).toBeHidden();
  await ai.tab("recruitment").click();
  await expect(ai.view).toBeVisible({ timeout: 15_000 });
  await expect(ai.panel("recruitment")).toHaveAttribute("data-status", "completed");
  expect(gets.length).toBeGreaterThanOrEqual(1);
});

test("M7-ai-38 開いたときに生成中（別の画面で始まっている。11-6 §2.3.5）: 案内と生成中の表示（生成ボタンは無い）で 3 秒ごとに読み直し（GET …/recruitment）、その生成が失敗すると読み直しを止めて失敗の枠と生成ボタンを出す。押すと作り直して表示になる", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  aiGenerationElsewhere(adminOrg, resultId, "start");
  const gets = watchAiGets(page, resultId);
  await openResultDetail(page, resultId);
  const ai = aiArea(page);
  const panel = ai.panel("recruitment");
  await expect(panel).toHaveAttribute("data-status", "generating");
  await expect(panel.locator(".ai-intro")).toBeVisible();
  await expect(ai.loading).toBeVisible();
  await expect(ai.genButton("recruitment")).toHaveCount(0);

  // 読み直しは 3 秒ごと（応答を待ってから次を送るので、間隔は 3 秒を下回らない）
  await expect.poll(() => gets.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  expect(gets[1]! - gets[0]!).toBeGreaterThanOrEqual(POLL_INTERVAL_MS - POLL_JITTER_MS);

  // 別の画面の生成が失敗すると、次の読み直しで失敗の枠と生成ボタンに変わり、読み直しを止める
  aiGenerationElsewhere(adminOrg, resultId, "fail", "invalid_json");
  await expect(ai.fail).toHaveText(FAILED_INVALID_JSON, { timeout: 10_000 });
  await expect(panel).toHaveAttribute("data-status", "failed");
  await expect(ai.loading).toHaveCount(0);
  await expect(ai.genButton("recruitment")).toBeEnabled();
  const stoppedAt = gets.length;
  await page.waitForTimeout(POLL_INTERVAL_MS + 1_000);
  expect(gets).toHaveLength(stoppedAt);

  // 作り直す（この受験の氏名ではスタブが成功する）
  await ai.genButton("recruitment").click();
  await expect(ai.view).toBeVisible({ timeout: 30_000 });
  await expect(panel).toHaveAttribute("data-status", "completed");
  await expect(ai.fail).toHaveCount(0);
});

test("M7-ai-38 読み直しが 10 分たっても終わらない（11-6 §2.3.4・§2.3.5。ブラウザの時計を進める）: 生成中の表示の代わりに T-29 の枠を出し、生成ボタンは出さない（状態は生成中のまま）", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  aiGenerationElsewhere(adminOrg, resultId, "start");
  const gets = watchAiGets(page, resultId);
  await page.clock.install();
  await openResultDetail(page, resultId);
  const ai = aiArea(page);
  const panel = ai.panel("recruitment");
  await expect(ai.loading).toBeVisible();
  // 読み直しが始まってから（最初の GET が出てから）、ブラウザの時計を 10 分 30 秒進める（サーバの開始日時は今のままなので、
  // サーバは滞留とみなさず生成中を返す）
  await expect.poll(() => gets.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await page.clock.fastForward("10:30");
  await expect(ai.fail).toHaveText(POLLING_TIMEOUT, { timeout: 15_000 });
  await expect(ai.fail).toHaveAttribute("role", "alert");
  await expect(ai.loading).toHaveCount(0);
  await expect(ai.genButton("recruitment")).toHaveCount(0);
  await expect(panel).toHaveAttribute("data-status", "generating");
  await expect(panel.locator(".ai-intro")).toBeVisible();
});

test("M7-ai-39 育成・定着の 8 項目（11-6 §2.5.3・§2.5.4）: 見出しと 2 行 × 4 の項目（ラベルで選択欄に結び付き、先頭は値が空の「選択してください」、続けてマスタの表示名）。3 つだけ選んで押すと、未選択の 5 つが不正の表示（aria-invalid・赤枠と影）になり、選んだ 3 つには付かず、要求は出ず、焦点は最初の未選択の欄。選び直した欄は不正の表示が消え、空に戻しても次に押すまでは付かない", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId, "?ai=training", "none");
  const ai = aiArea(page);
  const panel = ai.panel("training");
  const posts = watchAiPosts(page, resultId, "training");

  // 見出しは h2（生成前の案内の見出し h2 と同じ段。生成済みは結果の見出し h1 の次に来る。11-6 §2.5.3 の 1.2 版）。行は 2 つで
  // 各 4 項目、並びは §2.5.3 の表（TRAINING_CONTEXT_KEYS）
  await expect(ai.ctx.locator("h2.ai-ctx-h")).toHaveText(TRAINING_CONTEXT_HEADING);
  await expect(ai.ctx.locator(".ai-ctx-row")).toHaveCount(2);
  for (const row of [0, 1]) {
    await expect(ai.ctx.locator(".ai-ctx-row").nth(row).locator(".ai-ctx-item")).toHaveCount(4);
  }
  await expect(ai.ctx.locator(".ai-ctx-label")).toHaveText(
    TRAINING_CONTEXT_KEYS.map((key) => TRAINING_CONTEXT_ITEMS[key].label),
  );
  expect(await ai.selects.evaluateAll((els) => els.map((el) => el.id))).toEqual(
    TRAINING_CONTEXT_KEYS.map((key) => `ai-ctx-${key}`),
  );
  for (const key of TRAINING_CONTEXT_KEYS) {
    const select = panel.getByLabel(TRAINING_CONTEXT_ITEMS[key].label, { exact: true });
    await expect(select, key).toHaveAttribute("id", `ai-ctx-${key}`);
    await expect(select.locator("option"), key).toHaveText([
      TRAINING_CONTEXT_PLACEHOLDER,
      ...TRAINING_CONTEXT_ITEMS[key].options.map((option) => option.label),
    ]);
    expect(
      await select.locator("option").evaluateAll((els) =>
        els.map((el) => ({
          value: (el as HTMLOptionElement).value,
          disabled: (el as HTMLOptionElement).disabled,
        })),
      ),
      key,
    ).toEqual([
      { value: "", disabled: false },
      ...TRAINING_CONTEXT_ITEMS[key].options.map((option) => ({
        value: option.code,
        disabled: false,
      })),
    ]);
    await expect(select, key).toHaveValue("");
    await expect(select, key).toHaveClass("is-placeholder");
    await expect(select, key).toBeEnabled();
    await expect(select, key).not.toHaveAttribute("aria-invalid");
  }

  // 3 つだけ選ぶ（1 行目の 1・2 列と 2 行目の 1 列）。選んだ欄は未選択の表示でなくなる
  const chosen = ["tenure", "evaluation", "relationship"] as const;
  await selectTrainingContext(page, {
    tenure: TRAINING_CONTEXT_SAMPLE.tenure,
    evaluation: TRAINING_CONTEXT_SAMPLE.evaluation,
    relationship: TRAINING_CONTEXT_SAMPLE.relationship,
  });
  for (const key of chosen) await expect(ai.select(key), key).not.toHaveClass("is-placeholder");

  // 押すと、未選択の 5 つ（画面の並び）が不正の表示（枠 #FF0000 と同じ色の外側の影 6px）になり、生成を始めない
  await ai.genButton("training").click();
  const missing = TRAINING_CONTEXT_KEYS.filter(
    (key) => !(chosen as readonly string[]).includes(key),
  );
  expect(missing).toEqual(["expectedRole", "recentState", "wish", "changeSinceJoining", "concern"]);
  for (const key of missing) {
    await expect(ai.select(key), key).toHaveAttribute("aria-invalid", "true");
    await expect(ai.select(key), key).toHaveCSS("border-top-color", "rgb(255, 0, 0)");
    await expect(ai.select(key), key).toHaveCSS("box-shadow", "rgb(255, 0, 0) 0px 0px 6px 0px");
  }
  for (const key of chosen) {
    await expect(ai.select(key), key).not.toHaveAttribute("aria-invalid");
    await expect(ai.select(key), key).not.toHaveCSS("box-shadow", "rgb(255, 0, 0) 0px 0px 6px 0px");
  }
  // 焦点は最初の未選択の欄（今後期待する役割）。生成の入口はそのままで、生成中にならない
  await expect(ai.select("expectedRole")).toBeFocused();
  await expect(ai.genButton("training")).toBeEnabled();
  await expect(ai.loadingIn("training")).toHaveCount(0);
  await expect(panel).toHaveAttribute("data-status", "not_generated");
  expect(posts).toHaveLength(0);

  // 選び直した欄は不正の表示が消える（ほかの未選択の欄は残る）
  await selectTrainingContext(page, { expectedRole: TRAINING_CONTEXT_SAMPLE.expectedRole });
  await expect(ai.select("expectedRole")).not.toHaveAttribute("aria-invalid");
  await expect(ai.select("expectedRole")).not.toHaveClass("is-placeholder");
  for (const key of missing.slice(1)) {
    await expect(ai.select(key), key).toHaveAttribute("aria-invalid", "true");
  }

  // 選んだ欄を「選択してください」に戻すと未選択の表示になるが、不正の表示は次に押したときに付く（§2.5.4 の 1）
  await ai.select("tenure").selectOption({ label: TRAINING_CONTEXT_PLACEHOLDER });
  await expect(ai.select("tenure")).toHaveValue("");
  await expect(ai.select("tenure")).toHaveClass("is-placeholder");
  await expect(ai.select("tenure")).not.toHaveAttribute("aria-invalid");
  await ai.genButton("training").click();
  await expect(ai.select("tenure")).toHaveAttribute("aria-invalid", "true");
  await expect(ai.select("tenure")).toBeFocused();
  expect(posts).toHaveLength(0);
});

test("M7-ai-39 育成・定着の生成（11-6 §2.5.4・§2.5.5）: 8 つ選んで押すと、要求の本文が { context: 8 項目のコード } で、生成中は 8 項目が選んだ値のまま選べない。終わると表示（見出し帯の札「在籍スタッフ向け」、チップ 3 つとその色、1.〜4. の節、末尾）が出て、8 項目は保存した値で選べず、案内と生成ボタンは無い。再読み込みしても同じで、要求は出ない", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId, "?ai=training", "none");
  const ai = aiArea(page);
  const panel = ai.panel("training");
  const posts = watchAiPosts(page, resultId, "training");

  await selectTrainingContext(page, TRAINING_CONTEXT_SAMPLE);
  const release = await holdAiPost(page, resultId, "training");
  const post = nextAiPost(page, resultId, "training");
  await ai.genButton("training").click();
  // 要求の本文は 8 項目のコード（表示名ではない。11-6 §3.4）
  expect((await post).postDataJSON()).toEqual({ context: TRAINING_CONTEXT_SAMPLE });

  // 生成中（§2.3.5）: 案内と 8 項目（選んだ値のまま選べない）と生成中。生成ボタンは無い
  await expect(ai.loadingIn("training")).toBeVisible();
  await expect(ai.loadingIn("training").getByRole("status").locator(".ttl")).toHaveText(
    GENERATING.title,
  );
  await expect(ai.genButton("training")).toHaveCount(0);
  await expect(panel.locator(".ai-intro")).toBeVisible();
  for (const key of TRAINING_CONTEXT_KEYS) {
    await expect(ai.select(key), key).toBeDisabled();
    await expect(ai.select(key), key).toHaveValue(TRAINING_CONTEXT_SAMPLE[key]);
  }
  release();

  // 表示（§2.5.5）
  await expect(ai.trainingView).toBeVisible({ timeout: 30_000 });
  await expect(panel).toHaveAttribute("data-status", "completed");
  const expectSaved = async (label: string) => {
    await expect(panel.locator(".ai-intro"), label).toHaveCount(0);
    await expect(ai.genButton("training"), label).toHaveCount(0);
    await expect(ai.loadingIn("training"), label).toHaveCount(0);
    await expect(panel.locator(".ai-start.ai-start--training > *"), label).toHaveClass(["ai-ctx"]);
    for (const key of TRAINING_CONTEXT_KEYS) {
      await expect(ai.select(key), `${label} ${key}`).toBeDisabled();
      await expect(ai.select(key), `${label} ${key}`).toHaveValue(TRAINING_CONTEXT_SAMPLE[key]);
      expect(
        await ai.select(key).evaluate((el) => {
          const select = el as HTMLSelectElement;
          return select.options[select.selectedIndex]?.text ?? "";
        }),
        `${label} ${key}`,
      ).toBe(trainingContextLabel(key, TRAINING_CONTEXT_SAMPLE[key]));
    }
    const view = ai.trainingView;
    await expect(view.locator(".head h2"), label).toHaveText(TRAINING_VIEW.band);
    await expect(view.locator(".head .tag"), label).toHaveText(TRAINING_VIEW.tag);
    const order = await view
      .locator(".head .tag, .chips, h3.lab, .foot")
      .evaluateAll((els) =>
        els.map((el) =>
          el.classList.contains("tag")
            ? "札"
            : el.classList.contains("chips")
              ? "判定チップ"
              : el.classList.contains("foot")
                ? "末尾"
                : (el.textContent ?? "").trim(),
        ),
      );
    expect(order, label).toEqual(["札", "判定チップ", ...TRAINING_VIEW.sections, "末尾"]);
    await expect(view.locator(".foot"), label).toHaveText(TRAINING_VIEW.footer);
    // 判定チップ（§2.5.5 の 2）: マッチ度 → 離職リスク → サポートの必要度。色は表示された値から §2.5.5 の表で求めた段階
    const chips = view.locator(".chips .chip");
    await expect(chips.locator(".k"), label).toHaveText(TRAINING_VIEW.chips);
    for (const [i, kind] of (["match", "risk", "support"] as const).entries()) {
      const value = (await chips.nth(i).locator(".v").textContent()) ?? "";
      await expect(chips.nth(i), `${label} ${kind}`).toHaveAttribute(
        "class",
        `chip ${trainingTone(kind, value)}`,
      );
    }
  };
  await expectSaved("生成の直後");
  await expect(ai.root).not.toContainText("生成日時");
  expect(posts).toHaveLength(1);

  // 再読み込みしても保存済みを表示し（8 項目は保存した値）、生成ボタンが無く、要求が出ない
  await page.reload();
  await expectComparison(page, "none");
  await expect(ai.trainingView).toBeVisible();
  await expect(panel).toHaveAttribute("data-status", "completed");
  await expectSaved("再読み込みの後");
  await expect(panel.getByRole("button")).toHaveCount(0);
  expect(posts).toHaveLength(1);
});

test("M7-ai-39 生成済みの 8 項目は保存した値（11-6 §2.5.3 の初めの値・§2.5.4 の 4）: 生成前のまま開いている画面の裏で、同じ結果の育成・定着を別の要求（画面と同じ API）で見本の 8 項目で生成済みにしてから、この画面で全項目の違う 8 項目を選んで押すと、応答は保存済み（作り直さない）で、8 項目はこの画面で選んだ値ではなく保存した見本の値を選べない状態で出し、焦点は育成・定着のタブ", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId, "?ai=training", "none");
  const ai = aiArea(page);
  const panel = ai.panel("training");
  await expect(panel).toHaveAttribute("data-status", "not_generated");

  // 別の画面の生成（同じブラウザのログインで、画面と同じ API に見本の 8 項目を送る）
  const elsewhere = await page.request.post(
    `/api/v1/admin/results/${resultId}/ai-analysis/training`,
    { data: { context: TRAINING_CONTEXT_SAMPLE } },
  );
  expect(elsewhere.status()).toBe(200);

  // この画面（生成前のまま）で、見本と全項目の違う 8 項目を選んで押す
  const other = {
    tenure: "under_1y",
    evaluation: "above",
    expectedRole: "leader",
    recentState: "motivated",
    relationship: "good",
    wish: "expand_role",
    changeSinceJoining: "growing",
    concern: "none",
  } as const;
  for (const key of TRAINING_CONTEXT_KEYS)
    expect(other[key], key).not.toBe(TRAINING_CONTEXT_SAMPLE[key]);
  await selectTrainingContext(page, other);
  const post = nextAiPost(page, resultId, "training");
  await ai.genButton("training").click();
  const request = await post;
  expect(request.postDataJSON()).toEqual({ context: other });
  const response = await request.response();
  expect(response?.status()).toBe(200);
  expect(await response?.json()).toMatchObject({
    status: "completed",
    context: TRAINING_CONTEXT_SAMPLE,
  });

  // 表示と、保存した 8 項目（選べない）。焦点は育成・定着のタブ（押した生成ボタンは消える）
  await expect(ai.trainingView).toBeVisible({ timeout: 30_000 });
  await expect(panel).toHaveAttribute("data-status", "completed");
  for (const key of TRAINING_CONTEXT_KEYS) {
    await expect(ai.select(key), key).toBeDisabled();
    await expect(ai.select(key), key).toHaveValue(TRAINING_CONTEXT_SAMPLE[key]);
    expect(
      await ai.select(key).evaluate((el) => {
        const select = el as HTMLSelectElement;
        return select.options[select.selectedIndex]?.text ?? "";
      }),
      key,
    ).toBe(trainingContextLabel(key, TRAINING_CONTEXT_SAMPLE[key]));
  }
  await expect(ai.tab("training")).toBeFocused();
});

test("M7-ai-39 開いたときに育成・定着が生成中（別の画面で始まっている。11-6 §2.3.5。読み直しの 3 秒はブラウザの時計で進める）: 案内と 8 項目（選べない）と生成中（生成ボタンは無い）で GET …/training を読み直し、その生成が失敗すると失敗の枠と生成ボタンを出し、8 項目は未選択のまま選べる", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  aiGenerationElsewhere(adminOrg, resultId, "start", "", "training");
  const gets = watchAiGets(page, resultId, "training");
  const recruitmentGets = watchAiGets(page, resultId, "recruitment");
  await page.clock.install();
  await openResultDetail(page, resultId, "?ai=training", "none");
  const ai = aiArea(page);
  const panel = ai.panel("training");
  await expect(panel).toHaveAttribute("data-status", "generating");
  await expect(panel.locator(".ai-intro")).toBeVisible();
  await expect(ai.loadingIn("training")).toBeVisible();
  await expect(ai.genButton("training")).toHaveCount(0);
  for (const key of TRAINING_CONTEXT_KEYS) {
    await expect(ai.select(key), key).toBeDisabled();
    await expect(ai.select(key), key).toHaveValue("");
  }
  // 採用向けのパネルは生成前のまま（種類ごとに別々に読み直す）
  await expect(ai.panel("recruitment")).toHaveAttribute("data-status", "not_generated");

  // 読み直し（3 秒ごと）: 時計を 3 秒進めると GET …/training が出て、まだ生成中
  const polled = page.waitForResponse(
    (res) =>
      res.request().method() === "GET" &&
      new URL(res.url()).pathname === `/api/v1/admin/results/${resultId}/ai-analysis/training`,
  );
  await page.clock.fastForward(3_000);
  expect(((await (await polled).json()) as { status: string }).status).toBe("generating");
  expect(gets.length).toBeGreaterThanOrEqual(1);

  // 別の画面の生成が失敗すると、次の読み直し（時計を 3 秒進める）で失敗の枠と生成ボタンに変わり、8 項目は未選択のまま選べる
  aiGenerationElsewhere(adminOrg, resultId, "fail", "invalid_json", "training");
  await page.clock.fastForward(3_000);
  await expect(ai.failIn("training")).toHaveText(FAILED_INVALID_JSON, { timeout: 10_000 });
  await expect(panel).toHaveAttribute("data-status", "failed");
  await expect(ai.loadingIn("training")).toHaveCount(0);
  await expect(ai.genButton("training")).toBeEnabled();
  expect(
    await panel
      .locator(".ai-start.ai-start--training > *")
      .evaluateAll((els) => els.map((el) => el.className)),
  ).toEqual(["ai-intro ai-intro--training", "ai-ctx", "ai-fail", "ai-gen-btn"]);
  for (const key of TRAINING_CONTEXT_KEYS) {
    await expect(ai.select(key), key).toBeEnabled();
    await expect(ai.select(key), key).toHaveValue("");
  }
  expect(recruitmentGets).toHaveLength(0);
});

test("M7-ai-40 責任者の受験（職業が責任者で役職が未設定の受験と、役職を責任者にした受験）: タブは経年比較だけで、選ばれている（パネルはロック画面）。AI 解説の領域と目次の「AI解説」が出る（目次は 8 つ）。採用向け・育成・定着の API は 409 AI_NOT_APPLICABLE、経年比較の GET は 200（前回・次の受験・受験回・再受験リンクを持ち、E2E のサーバでは有効なので enabled が真）", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  // 役職を責任者にした受験（求職者の受験の役職を、画面と同じ API で変える。11-2 §3.6）
  const byRole = submitType(adminOrg.organizationId, "conductor");
  const patch = await page.request.patch(`/api/v1/admin/respondents/${byRole.respondentId}`, {
    data: { staffRole: "manager" },
  });
  expect(patch.status()).toBe(200);

  for (const [label, resultId] of [
    // seed の 8 番目（テストテスト 08）は職業コード 10「責任者」で、役職は未設定
    ["職業が責任者", seedExam(adminOrg, 8).resultId],
    ["役職を責任者にした", byRole.resultId],
  ] as const) {
    // AI 解説の領域（§2.1・§2.2）: 出せるタブは経年比較だけで、URL に ai が無くても経年比較を選ぶ。採用向け・育成・定着のパネルは
    // 描かない。前回も次の受験も無いので、パネルはロック画面（11-7 §2.4）
    await openResultDetail(page, resultId);
    const ai = aiArea(page);
    await expect(ai.root, label).toHaveCount(1);
    expect(await bodyOrder(page), label).toEqual([
      "rd-head",
      "rsn-wrap",
      "ai",
      "rs2",
      "dialog",
      "dialog",
    ]);
    await expect(ai.tabs, label).toHaveText(["経年比較AI解説"]);
    await expect(ai.tab("longitudinal"), label).toHaveAttribute("aria-selected", "true");
    await expect(ai.panel("longitudinal"), label).toBeVisible();
    await expect(ai.panel("recruitment"), label).toHaveCount(0);
    await expect(ai.panel("training"), label).toHaveCount(0);
    await expectLongitudinalScreen(page, "lock", label);
    await expect(resultDetail(page).tocLinks, label).toHaveText([
      "AI解説",
      "概要",
      "16の特性",
      "リスク",
      "組織との相性",
      "人物像",
      "育て方",
      "接し方",
    ]);

    // API（§3.4）: 採用向け・育成・定着は GET・POST とも 409（K-21）。育成・定着の POST は正しい本文（8 項目）で送る（本文の検証
    // （§3.5 の 1。違えば 422）が責任者の判定より先のため）。経年比較は GET が 200 で、状態と、前回・次の受験・受験回（links）を返す
    // （11-6 §3.6・11-7 §3.5.1）。経年比較は E2E のサーバで有効なので enabled は真（11-6 §2.7.4・§3.8）
    const base = `/api/v1/admin/results/${resultId}/ai-analysis`;
    for (const [method, kind] of [
      ["GET", "recruitment"],
      ["POST", "recruitment"],
      ["GET", "training"],
      ["POST", "training"],
    ] as const) {
      const res =
        method === "GET"
          ? await page.request.get(`${base}/${kind}`)
          : kind === "training"
            ? await page.request.post(`${base}/${kind}`, {
                data: { context: TRAINING_CONTEXT_SAMPLE },
              })
            : await page.request.post(`${base}/${kind}`);
      expect(res.status(), `${label} ${method} ${kind}`).toBe(409);
      expect((await res.json()) as unknown, `${label} ${method} ${kind}`).toMatchObject({
        error: { code: "AI_NOT_APPLICABLE", message: "この受験では、この AI 解説は使えません" },
      });
    }
    const longitudinal = await page.request.get(`${base}/longitudinal`);
    expect(longitudinal.status(), label).toBe(200);
    expect((await longitudinal.json()) as unknown, label).toMatchObject({
      resultId,
      kind: "longitudinal",
      status: "not_generated",
      enabled: true,
      access: "visible",
      current: { resultId },
      previous: null,
      next: null,
      latest: null,
      links: {
        exams: [{ resultId }],
        nextResultId: null,
        reexamLink: `${answerLink(adminOrg.organizationId, "executive")}&prev=${resultId}`,
      },
    });
  }
});

/** 経年比較の見本の氏名（11-7 §5 の前提の見本の値。2 回とも同じ氏名）と、「{氏名}」を置き換える名字（11-6 §2.6.7） */
const LONGITUDINAL_NAME = "E2E-経年 見本";
const LONGITUDINAL_FAMILY = "E2E-経年";
/** 名字も違う見本の氏名（M7-ai-42 で組み合わせを置き換える前回。11-7 の M7-keinen-42 と同じ） */
const LONGITUDINAL_OTHER_NAME = "E2E-別人 一郎";

/**
 * 経年比較の文言（11-6 §2.15 の longitudinal の読み上げ・作成中・確認画面の失敗の文・レポートと、§3.4 の 409 の応答の message、
 * 06 §3.5.9 の失敗の理由の文）のうち、ここで確かめるもの
 */
const LONGITUDINAL = {
  generate: "経年比較レポートを作成する",
  /** 読み上げ（§2.6.4。11-7 のパネルの通知の領域に入る） */
  live: {
    started: "経年比較レポートを作成しています。1〜2分ほどかかります",
    done: "経年比較レポートができました",
    elsewhere: "別の画面でレポートを作成中です",
  },
  /** 作成中のカード（§2.6.6） */
  generating: {
    title: "経年比較レポートを作成しています",
    here: "1〜2分ほどかかります。画面を閉じずに、このままお待ちください。",
    elsewhere: "別の画面から作成が始まっています。終わると、ここに表示されます。",
  },
  /** 確認画面のエラーの枠の文（§2.6.4 の表） */
  errors: {
    retry: "レポートをうまく作成できませんでした。お手数ですが、もう一度作成してください。",
    slow: "作成に時間がかかっています。作成済みなら、ページを再読み込みすると表示されます。表示されない場合は、もう一度作成してください。",
    previousFailed: "さきほどの作成に失敗しました。もう一度お試しください。",
    disabled: "この AI 解説は準備中です。",
  },
  /** 502 のほかの理由（timeout）の文（aiFailureText。06 §3.5.9 の T-30 群） */
  timeoutReason: "生成に時間がかかりすぎたため中断しました。再試行してください",
  /** 409 の応答の message（§3.4） */
  pairChanged: "比較する受験が変わりました。ページを再読み込みしてください",
  previousRequired: "前回の受験が見つかりません。ページを再読み込みしてください",
  /** 404 の通知（§3.4 の RESULT_NOT_FOUND の message。今の採用向けと同じ） */
  notFound: "診断結果が見つかりません",
  /** 表示制限の見出しと本文（§2.6.6。11-7 の状態 7 も同じ部品） */
  hidden: {
    title: "このスタッフの経年比較は、責任者のアカウントでのみ表示されます",
    body: "必要な場合は、責任者にご確認ください。",
  },
  /** レポート（§2.6.7・§2.6.8） */
  report: {
    disc: "責任者・幹部向けの参考情報です。本人への共有や、人事評価の根拠にはお使いにならないでください。",
    chips: ["変化の大きさ", "離職リスク", "これからの重点"],
    bumped: "最近の様子を加味",
    good: "良い変化",
    watch: "注意したい変化",
    sections: [
      "前回からの変化",
      "そのほかの接し方",
      "次の面談（1対1）の進め方",
      "前回と今回のスコア比較",
    ],
    usedTag: "今回の育成・定着AIの内容を反映しています",
    noteChanged: "変化のあった項目だけを表示しています",
    noteAll: "すべての項目を表示しています",
    showFlat: (n: number) => `変化の小さい${n}項目も表示する`,
    hideFlat: "変化のあった項目だけに戻す",
    nextWithYm: (ym: string) => `次回の受験（${ym}ごろ）で確かめること`,
    nextPlain: "次回の受験で確かめること",
    passed: (ym: string, n: number) =>
      `再受験の時期になりました（目安：${ym}ごろ）。再受験の結果で、この${n}つを確かめてください。`,
    notYet: (n: number) =>
      `受験から1年たつと、この結果のページにお知らせが出ます。次回の受験結果で、この${n}つを確かめてください。`,
    foot: (prev: string, now: string) =>
      `信頼係数：前回 ${prev} ／ 今回 ${now}。診断スコアと、育成・定着AIの入力内容をもとにAIが作成した参考情報です。人事評価の根拠ではなく、関わり方の参考としてお使いください。`,
  },
} as const;

/** 経年比較のスタブの決まった文（11-6 §3.7.3）のうち、名字の置き換えと一手の関係を確かめるもの */
const LONGITUDINAL_STUB = {
  headline: (family: string) => `（スタブ）${family}さんの前回からの変化の見出しです。`,
  /** 最優先の一手の引用（「」で囲む。§2.6.7 の quote） */
  say: (family: string) => `「（スタブ）${family}さんに、そのまま言える一言です。」`,
  /** 入力に育成・定着の一手があるときだけの top.ref */
  ref: "（スタブ）育成・定着AI解説の一手と同じ方向です。",
};

/** 経年比較の性格特性の並びの先頭 3 項目（11-6 §2.6.2。スタブの根拠は入力文のスコアの最初の 3 行） */
const FIRST_TRAITS = [
  { key: "communication", label: "コミュニケーション力" },
  { key: "cooperativeness", label: "協力性" },
  { key: "adaptability", label: "適応力" },
] as const;

/** 経年比較の項目の数（性格特性 16・リスク 7・組織との相性 5・ソーシャルスタイル 4。11-6 §2.6.2） */
const LONGITUDINAL_ITEM_COUNT = 32;

/** 経年比較の応答（GET …/ai-analysis/longitudinal。11-6 §3.6）の受験のうち、期待を求めるのに使う項目 */
interface LongitudinalExamState {
  readonly resultId: string;
  readonly submittedAt: string;
  readonly reliability: number;
  readonly scores: {
    readonly traits: Readonly<Record<(typeof FIRST_TRAITS)[number]["key"], number>>;
    readonly risks: Readonly<Record<string, number>>;
  };
}

/** 経年比較の応答のうち、ここで確かめる項目 */
interface LongitudinalState {
  readonly status: string;
  readonly enabled: boolean;
  readonly current: LongitudinalExamState;
  readonly previous: LongitudinalExamState | null;
  readonly latest: {
    readonly previousResultId: string;
    readonly usedTrainingAction: boolean;
  } | null;
}

/** 経年比較の応答を読む（画面と同じオーナーの Cookie で。GET は監査ログを書かない） */
async function longitudinalStateOf(page: Page, resultId: string): Promise<LongitudinalState> {
  const res = await page.request.get(`/api/v1/admin/results/${resultId}/ai-analysis/longitudinal`);
  expect(res.status()).toBe(200);
  return (await res.json()) as LongitudinalState;
}

/** 送信日時（ISO 8601）の Asia/Tokyo の年と月 */
function tokyoYearMonth(iso: string): { readonly year: number; readonly month: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", year: "numeric", month: "numeric" })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  return { year: Number(parts.year), month: Number(parts.month) };
}

/** 値の書き方（11-6 §2.6.2 の 1: 小数第 2 位に丸め、末尾の 0 を付けない） */
const valueText = (v: number): string => String(Math.round(v * 100) / 100);

/** 差の書き方（11-6 §2.6.2 の 3・4: 小数第 1 位に丸めた差。正は「+」、負は「−」（U+2212）と絶対値、0 は「±0」） */
function signedText(prev: number, now: number): string {
  const d = Math.round((Math.round(now * 100) / 100 - Math.round(prev * 100) / 100) * 10) / 10;
  if (d > 0) return `+${d}`;
  return d < 0 ? `−${Math.abs(d)}` : "±0";
}

/** 信頼係数の書き方（11-6 §2.6.2 の 16。40 以上の値は四捨五入した整数に「%」） */
function trustText(v: number): string {
  expect(v, "信頼係数が 40 以上の見本").toBeGreaterThanOrEqual(40);
  return `${Math.round(v)}%`;
}

/** 要素の子の class（並びの確かめ） */
const childClasses = (root: Locator): Promise<string[]> =>
  root.evaluate((el) => Array.from(el.children).map((child) => child.getAttribute("class") ?? ""));

/** スクロールする領域 .rd-scroll の内側の余白の下の上端（11-4 §2.1。先頭まで戻す判定の基準。11-7 §2.14） */
const scrollInnerTop = (page: Page): Promise<number> =>
  resultDetail(page).scroll.evaluate(
    (el) => el.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(el).paddingTop),
  );

/** 今回の育成・定着を見本の 8 項目で生成済みにする（画面と同じ API。経年比較の入力とレポートに 8 項目の写しと一手が入る。11-6 §2.6.8） */
async function generateTraining(page: Page, resultId: string): Promise<void> {
  const res = await page.request.post(`/api/v1/admin/results/${resultId}/ai-analysis/training`, {
    data: { context: TRAINING_CONTEXT_SAMPLE },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { status: string }).status).toBe("completed");
}

test("M7-ai-41 経年比較（11-7 の再受験の流れで同じ氏名の 2 回の受験。今回は育成・定着を生成済み）: 確認画面の「✦ 経年比較レポートを作成する」を押すと、要求の本文は前回の結果で、作成中（通知の領域と作成中のカードだけ。見出しに焦点、パネルの先頭まで戻す、読み上げ「…作成しています…」）→ レポート（読み上げ「…できました」と見出しへの焦点。上に受験回の切り替え。§2.6.7 の並び、「{氏名}」は名字、カード 3 つ（離職リスクは 8 項目の写しのサインで上げる）、良い変化・注意したい変化と根拠は性格特性の先頭 3 項目の実際の値、反映の帯・一手の関係・末尾は 8 項目の写しで、次回は 1 年後の年月）。「変化の小さい{n}項目も表示する」で隠れていた n 行が出て説明と文言と aria-expanded が変わり（URL は変えない）、もう一度押すと戻る。再読み込みしてもレポートで、作成のボタンが無く、要求が出ない", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(150_000);
  const first = submitNamed(adminOrg.organizationId, LONGITUDINAL_NAME);
  const second = addReexamChanged(adminOrg, first.resultId, LONGITUDINAL_NAME);
  await loginViaUi(page, adminOrg.ownerEmail);
  await generateTraining(page, second.resultId);
  await openResultDetail(page, second.resultId, "?ai=longitudinal", "none");
  const lg = longitudinal(page);
  const rd = resultDetail(page);
  await expectLongitudinalScreen(page, "ready");
  expect((await longitudinalStateOf(page, second.resultId)).previous?.resultId).toBe(
    first.resultId,
  );

  // 確認画面で、パネルの先頭をスクロールする領域の上端より 150px 上へ出してから押す（作成のボタンは固定の目次の下に見えている）。
  // 押した後に作成中の短いカードに置き換わっても先頭は上端より上のままなので、先頭まで戻す（scrollPanelIntoView）が目次の下へ動かす
  // （先頭が上端の少し上なだけだと、置き換えのときのブラウザのスクロールの位置の調整で上端の下に入り、先頭まで戻す条件に当たらない）
  const innerTop = await scrollInnerTop(page);
  await rd.scroll.evaluate(
    (el, dy) => el.scrollBy(0, dy),
    (await rectOf(lg.root)).top - innerTop + 150,
  );
  await expect(page.locator("#rsn")).toHaveClass("stuck");
  expect((await rectOf(lg.root)).top).toBeLessThan(innerTop - 100);
  expect((await rectOf(lg.generate)).top).toBeGreaterThan((await rectOf(rd.toc)).bottom + 20);
  await expect(lg.generate).toBeInViewport({ ratio: 1 });
  const posts = watchAiPosts(page, second.resultId, "longitudinal");
  const release = await holdAiPost(page, second.resultId, "longitudinal");
  const post = nextAiPost(page, second.resultId, "longitudinal");
  await lg.generate.click();
  expect((await post).postDataJSON()).toEqual({ previousResultId: first.resultId });

  // 作成中（§2.6.6。要求を止めている間）: パネルは通知の領域と作成中のカードだけ（受験回の切り替えと帯は出さない。§2.6.1）。カードは
  // role="status"、輪は読み上げない。見出しに焦点が移り（押したボタンが消えても body に落ちない）、パネルの先頭が目次の下に戻る
  // （11-7 §2.14）。押した時点の読み上げ
  await expectLongitudinalScreen(page, "generating");
  expect(await childClasses(lg.root)).toEqual(["sr", "card gen"]);
  await expect(lg.generating).toHaveAttribute("role", "status");
  await expect(lg.generating.locator(".spin")).toHaveAttribute("aria-hidden", "true");
  await expect(lg.generating.locator("h2")).toHaveText(LONGITUDINAL.generating.title);
  await expect(lg.generating.locator("p")).toHaveText(LONGITUDINAL.generating.here);
  await expect(lg.generating.locator("h2")).toBeFocused();
  await expect(lg.live).toHaveText(LONGITUDINAL.live.started);
  await expect
    .poll(async () => {
      const root = await rectOf(lg.root);
      return (
        root.top >= (await rectOf(rd.toc)).bottom - 0.5 &&
        root.top < (await rectOf(rd.scroll)).bottom
      );
    })
    .toBe(true);

  // 放すとレポート（状態 4）。できたときの読み上げ。作成中の見出しが消えたので、焦点はレポートの見出し帯の見出し。パネルの並びは
  // 確認画面と同じ（通知の領域・受験回の切り替え・レポート。見える次の受験が無いので帯は無い。11-7 §2.4）
  release();
  await expect(lg.report).toBeVisible({ timeout: 30_000 });
  await expectLongitudinalScreen(page, "report");
  await expect(lg.live).toHaveText(LONGITUDINAL.live.done);
  const headline = lg.report.locator(".rp-head h2");
  await expect(headline).toBeFocused();
  expect(await childClasses(lg.root)).toEqual(["sr", "exsw", "rp"]);
  const state = await longitudinalStateOf(page, second.resultId);
  expect(state).toMatchObject({
    status: "completed",
    latest: { previousResultId: first.resultId, usedTrainingAction: true },
  });
  const prev = state.previous!;
  const now = state.current;

  // §2.6.7 の上からの並び: 見出し帯・注意書き・カード 3 つ・良い変化と注意したい変化・反映の帯（8 項目の写しがある）・最優先の一手・
  // 前回からの変化・そのほかの接し方・次の面談・スコア比較・次回・末尾（警告は、信頼係数が 40% 以上で算出されていない項目も無いので出ない）
  expect(await childClasses(lg.report)).toEqual([
    "rp-head",
    "disc",
    "chips",
    "np",
    "used",
    "today",
    "sec",
    "sec",
    "sec",
    "sec",
    "next",
    "foot",
  ]);
  await expect(lg.report.locator(".sec-t")).toHaveText([...LONGITUDINAL.report.sections]);

  // 見出し帯（期間の帯は前回と今回の年月と「1か月未満」）。出力の「{氏名}」は今回の受検者の名字になり、レポートのどこにも残らない
  const from = tokyoYearMonth(prev.submittedAt);
  const to = tokyoYearMonth(now.submittedAt);
  await expect(lg.report.locator(".rp-span")).toHaveText(
    `${from.year}年${from.month}月 → ${to.year}年${to.month}月（1か月未満）`,
  );
  await expect(headline).toHaveText(LONGITUDINAL_STUB.headline(LONGITUDINAL_FAMILY));
  await expect(lg.report.locator(".today .say")).toHaveText(
    LONGITUDINAL_STUB.say(LONGITUDINAL_FAMILY),
  );
  await expect(lg.report).not.toContainText("{氏名}");
  await expect(lg.report.locator(".disc")).toHaveText(LONGITUDINAL.report.disc);

  // カード 3 つ。離職リスクは、8 項目の写しの現場のサインが 3 つ（最近の様子・他スタッフとの関係・気になっていること）なので、今回の段階
  // （4 項目の平均が 75 未満で「非常に高い」より下）を「非常に高い」に上げ、「最近の様子を加味」を添える（§2.6.2 の 9・10）
  await expect(lg.report.locator(".chips .c-k")).toHaveText([...LONGITUDINAL.report.chips]);
  const riskKeys = [
    "low_motivation",
    "resignation_trouble",
    "mental_distress",
    "communication_issue",
  ];
  const average =
    riskKeys.reduce((sum, key) => sum + Math.max(0, now.scores.risks[key] ?? 0), 0) /
    riskKeys.length;
  expect(average).toBeLessThan(75);
  await expect(lg.report.locator(".chips > .chip").nth(1).locator(".c-v")).toHaveText(
    `非常に高い${LONGITUDINAL.report.bumped}`,
  );

  // 良い変化・注意したい変化（§2.6.7 の 5）: スタブの readings の種類 a・b の根拠（入力文のスコアの最初の 3 行）から、閾値以上に変わった
  // 性格特性の先頭 3 項目（性格特性にリスクの向きは無い）を、AI の文ではなく実際の値と差で並べる。根拠（§2.6.7 の 8）も同じ 3 行
  const traits = FIRST_TRAITS.map(({ key, label }) => ({
    label,
    prev: prev.scores.traits[key],
    now: now.scores.traits[key],
  }));
  for (const [cls, title] of [
    ["np-g", LONGITUDINAL.report.good],
    ["np-w", LONGITUDINAL.report.watch],
  ] as const) {
    const card = lg.report.locator(`.np-c.${cls}`);
    await expect(card.locator(".np-t"), title).toHaveText(title);
    await expect(card.locator(".np-n"), title).toHaveText(`${traits.length}項目`);
    await expect(card.locator(".nl-nm"), title).toHaveText(traits.map((t) => t.label));
    await expect(card.locator(".nl-v"), title).toHaveText(
      traits.map((t) => `${valueText(t.prev)} → ${valueText(t.now)}`),
    );
    await expect(card.locator(".nl-r > b"), title).toHaveText(
      traits.map((t) => signedText(t.prev, t.now)),
    );
  }
  const ev = `根拠：${traits.map((t) => `${t.label} ${valueText(t.prev)}→${valueText(t.now)}`).join("／")}`;
  await expect(lg.report.locator(".read .ev")).toHaveText([ev, ev, ev]);

  // 育成・定着の反映（§2.6.8）: 札と、写しの 今後期待する役割・本人の希望・気になっていること・最近の様子。一手の関係（top.ref）は、
  // 入力に育成・定着の一手があるので出る（11-6 §3.7.3）
  await expect(lg.report.locator(".used .used-k")).toHaveText(LONGITUDINAL.report.usedTag);
  await expect(lg.report.locator(".used .used-i")).toHaveText(
    (["expectedRole", "wish", "concern", "recentState"] as const).map(
      (key) =>
        `${TRAINING_CONTEXT_ITEMS[key].label}：${trainingContextLabel(key, TRAINING_CONTEXT_SAMPLE[key])}`,
    ),
  );
  await expect(lg.report.locator(".today .t-ref")).toHaveText(LONGITUDINAL_STUB.ref);

  // 次回（次の受験が無く 1 年もたっていないので、見出しに今回の 1 年後の年月）と末尾（8 項目の写しがある文）
  await expect(lg.report.locator(".next .n-t")).toHaveText(
    LONGITUDINAL.report.nextWithYm(`${to.year + 1}年${to.month}月`),
  );
  await expect(lg.report.locator(".next li")).toHaveCount(3);
  await expect(lg.report.locator(".next .n-d")).toHaveText(LONGITUDINAL.report.notYet(3));
  await expect(lg.report.locator(".foot")).toHaveText(
    LONGITUDINAL.report.foot(trustText(prev.reliability), trustText(now.reliability)),
  );

  // スコア比較（§2.6.7 の 11）: 32 項目の行のうち、変化なしの行（.flat）は初めは隠れ、その数が切り替えのボタンの n
  const compareNote = lg.report.locator("section.sec").last().locator(".sec-d");
  const rows = lg.compare.locator(".row");
  const shownRows = () =>
    rows.evaluateAll((els) => els.filter((el) => el.getClientRects().length > 0).length);
  await expect(rows).toHaveCount(LONGITUDINAL_ITEM_COUNT);
  const flat = await lg.compare.locator(".row.flat").count();
  expect(flat).toBeGreaterThan(0);
  await expect(lg.toggle).toHaveText(LONGITUDINAL.report.showFlat(flat));
  await expect(lg.toggle).toHaveAttribute("aria-controls", "kh-cmp");
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "false");
  await expect(compareNote).toHaveText(LONGITUDINAL.report.noteChanged);
  expect(await shownRows()).toBe(LONGITUDINAL_ITEM_COUNT - flat);

  // 押すと変化なしの n 行も出て、説明とボタンの文言と aria-expanded が変わる（URL は変えない）。もう一度押すと戻る
  const url = page.url();
  await lg.toggle.click();
  await expect(lg.toggle).toHaveText(LONGITUDINAL.report.hideFlat);
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "true");
  await expect(lg.compare).toHaveClass("show-flat");
  await expect(compareNote).toHaveText(LONGITUDINAL.report.noteAll);
  await expect.poll(shownRows).toBe(LONGITUDINAL_ITEM_COUNT);
  expect(page.url()).toBe(url);
  await lg.toggle.click();
  await expect(lg.toggle).toHaveText(LONGITUDINAL.report.showFlat(flat));
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "false");
  await expect(compareNote).toHaveText(LONGITUDINAL.report.noteChanged);
  await expect.poll(shownRows).toBe(LONGITUDINAL_ITEM_COUNT - flat);

  // 再読み込みしても保存済みのレポート（変化なしは隠した形から）。作成のボタンは無く、要求は出ない
  await page.reload();
  await expectComparison(page, "none");
  await expectLongitudinalScreen(page, "report");
  await expect(headline).toHaveText(LONGITUDINAL_STUB.headline(LONGITUDINAL_FAMILY));
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "false");
  await expect(lg.generate).toHaveCount(0);
  expect(posts).toHaveLength(1);
});

test("M7-ai-41 経年比較のスコア比較の切り替えは画面の状態（aiKeinenFlat。11-6 §2.6.7・§3.7.6）に書く: 受験日を 1 年より前にした 2 回の受験でレポートを作り、「変化の小さい{n}項目も表示する」を押してから、1 年経過の帯 → 専用リンク画面 → ← 戻る（キーボード）でレポートを作り直すと、変化なしを出した形（.show-flat・aria-expanded が真）で始まり、焦点はレポートの見出し。切り替えを戻してから同じことをすると、隠した形で始まる（URL は変えない）。次回の見出しと文は 1 年が過ぎた形", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(150_000);
  const first = submitNamed(adminOrg.organizationId, LONGITUDINAL_NAME);
  const second = addReexamChanged(adminOrg, first.resultId, LONGITUDINAL_NAME);
  // 受験日を 1 年より前にする（1 年経過の帯を出す。前回は今回より前のまま。E2E に限った直接書き込み）
  backdateResult(first.resultId, 500);
  backdateResult(second.resultId, 400);
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, second.resultId, "?ai=longitudinal", "none");
  const lg = longitudinal(page);
  await expectLongitudinalScreen(page, "ready");
  await lg.generate.click();
  await expect(lg.report).toBeVisible({ timeout: 30_000 });
  await expectLongitudinalScreen(page, "report");
  const headline = lg.report.locator(".rp-head h2");

  // 次回（§2.6.7 の 12）: 次の受験が無く 1 年が過ぎたので、見出しに年月を付けず、下の文は再受験の時期の文（目安は今回の 1 年後の年月）
  const to = tokyoYearMonth((await longitudinalStateOf(page, second.resultId)).current.submittedAt);
  await expect(lg.report.locator(".next .n-t")).toHaveText(LONGITUDINAL.report.nextPlain);
  await expect(lg.report.locator(".next .n-d")).toHaveText(
    LONGITUDINAL.report.passed(`${to.year + 1}年${to.month}月`, 3),
  );

  // 変化なしを出す（画面の状態に書く。URL は変えない）
  const url = page.url();
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "false");
  await lg.toggle.click();
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "true");
  await expect(lg.compare).toHaveClass("show-flat");

  // 1 年経過の帯（次の受験が無いので、レポートがあっても出る。11-7 §2.9）→ 専用リンク画面（レポートの部品は消える）→ ← 戻る（キーボード）
  // でレポートを作り直す。初めの値は画面の状態の値（真）で、焦点は作り直したレポートの見出し
  await expect(lg.band).toBeVisible();
  await lg.bandButton.click();
  await expectLongitudinalScreen(page, "req");
  await expect(lg.report).toHaveCount(0);
  await expect(lg.heading).toBeFocused();
  await focusByKeyboard(lg.root.getByRole("button", { name: "← 戻る", exact: true }));
  await page.keyboard.press("Enter");
  await expectLongitudinalScreen(page, "report");
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "true");
  await expect(lg.toggle).toHaveText(LONGITUDINAL.report.hideFlat);
  await expect(lg.compare).toHaveClass("show-flat");
  await expect(headline).toBeFocused();

  // 切り替えを戻すと（画面の状態も偽に戻る）、次に作り直したときは隠した形
  await lg.toggle.click();
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "false");
  await lg.bandButton.click();
  await expectLongitudinalScreen(page, "req");
  await lg.root.getByRole("button", { name: "← 戻る", exact: true }).click();
  await expectLongitudinalScreen(page, "report");
  await expect(lg.toggle).toHaveAttribute("aria-expanded", "false");
  await expect(lg.compare).not.toHaveClass("show-flat");
  expect(page.url()).toBe(url);
});

test("M7-ai-42 失敗と作り直し: スタブの不正な JSON の氏名の受験で採用向けを生成 → 失敗の枠（T-18 に続く理由の文。role=alert）と生成ボタン → もう一度押すと作り直しの要求が出て（2 本目）、また失敗の枠。キーボードで押したときは、生成中・失敗の後とも焦点が選んでいるタブにある（body に落ちない）", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitNamed(adminOrg.organizationId, "__INVALID_JSON__");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId);
  const ai = aiArea(page);
  const panel = ai.panel("recruitment");
  const posts = watchAiPosts(page, resultId);
  const activeTag = () => page.evaluate(() => document.activeElement?.tagName ?? "");

  // 1 本目（マウス）: 失敗の枠は生成ボタンのすぐ上（案内 → 失敗の枠 → 生成ボタン。§2.4.1・§2.3.4）
  await ai.genButton("recruitment").click();
  await expect(ai.fail).toHaveText(FAILED_INVALID_JSON);
  await expect(ai.fail).toHaveAttribute("role", "alert");
  await expect(panel).toHaveAttribute("data-status", "failed");
  await expect(ai.genButton("recruitment")).toBeEnabled();
  const start = await panel
    .locator(".ai-start > *")
    .evaluateAll((els) => els.map((el) => el.className));
  expect(start).toEqual(["ai-intro", "ai-fail", "ai-gen-btn"]);
  expect(posts).toHaveLength(1);

  // 2 本目（キーボード）: 押した生成ボタンは消えるので、焦点は選んでいるタブに移る。生成中は失敗の枠を出さない
  const release = await holdAiPost(page, resultId);
  await focusByKeyboard(ai.genButton("recruitment"));
  await page.keyboard.press("Enter");
  await expect(ai.loading).toBeVisible();
  await expect(ai.fail).toHaveCount(0);
  await expect(ai.genButton("recruitment")).toHaveCount(0);
  await expect(ai.tab("recruitment")).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
  release();
  await expect(ai.fail).toHaveText(FAILED_INVALID_JSON);
  await expect(ai.genButton("recruitment")).toBeVisible();
  await expect(ai.loading).toHaveCount(0);
  await expect(ai.tab("recruitment")).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
  expect(posts).toHaveLength(2);

  // 再読み込みしても失敗の枠と生成ボタン（状態は保存されている）
  await page.reload();
  await expectComparison(page, "none");
  await expect(ai.fail).toHaveText(FAILED_INVALID_JSON);
  await expect(ai.genButton("recruitment")).toBeVisible();
  expect(posts).toHaveLength(2);
});

test("M7-ai-42 育成・定着の失敗と作り直し: スタブの不正な JSON の氏名の受験で 8 つ選んで押すと、失敗の枠（T-18 に続く理由の文。role=alert）と生成ボタンが出て、8 項目は選んだ値のまま選べる。もう一度（キーボードで）押すと同じ 8 項目で作り直しの要求が出て（2 本目）、生成中・失敗の後とも焦点は育成・定着のタブ（body に落ちない）、また失敗の枠。再読み込みすると 8 項目は未選択に戻る", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitNamed(adminOrg.organizationId, "__INVALID_JSON__");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId, "?ai=training", "none");
  const ai = aiArea(page);
  const panel = ai.panel("training");
  const gen = ai.genButton("training");
  const posts = watchAiPosts(page, resultId, "training");
  const activeTag = () => page.evaluate(() => document.activeElement?.tagName ?? "");
  const expectSelected = async (label: string, enabled: boolean) => {
    for (const key of TRAINING_CONTEXT_KEYS) {
      await expect(ai.select(key), `${label} ${key}`).toHaveValue(TRAINING_CONTEXT_SAMPLE[key]);
      if (enabled) await expect(ai.select(key), `${label} ${key}`).toBeEnabled();
      else await expect(ai.select(key), `${label} ${key}`).toBeDisabled();
    }
  };

  // 1 本目（マウス）: 失敗の枠は 8 項目と生成ボタンの間（案内 → 8 項目 → 失敗の枠 → 生成ボタン。§2.5.1・§2.3.4）
  await selectTrainingContext(page, TRAINING_CONTEXT_SAMPLE);
  await gen.click();
  await expect(ai.failIn("training")).toHaveText(FAILED_INVALID_JSON);
  await expect(ai.failIn("training")).toHaveAttribute("role", "alert");
  await expect(panel).toHaveAttribute("data-status", "failed");
  await expect(gen).toBeEnabled();
  expect(
    await panel
      .locator(".ai-start.ai-start--training > *")
      .evaluateAll((els) => els.map((el) => el.className)),
  ).toEqual(["ai-intro ai-intro--training", "ai-ctx", "ai-fail", "ai-gen-btn"]);
  await expectSelected("1 本目の失敗の後", true);
  await expect(ai.trainingView).toHaveCount(0);
  expect(posts).toHaveLength(1);

  // 2 本目（キーボード）: この画面で選んだ 8 項目のまま送る。押した生成ボタンは消えるので、焦点は育成・定着のタブに移る
  const release = await holdAiPost(page, resultId, "training");
  const retry = nextAiPost(page, resultId, "training");
  await focusByKeyboard(gen);
  await page.keyboard.press("Enter");
  expect((await retry).postDataJSON()).toEqual({ context: TRAINING_CONTEXT_SAMPLE });
  await expect(ai.loadingIn("training")).toBeVisible();
  await expect(ai.failIn("training")).toHaveCount(0);
  await expect(gen).toHaveCount(0);
  await expectSelected("2 本目の生成中", false);
  await expect(ai.tab("training")).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
  release();
  await expect(ai.failIn("training")).toHaveText(FAILED_INVALID_JSON);
  await expect(gen).toBeVisible();
  await expect(ai.loadingIn("training")).toHaveCount(0);
  await expectSelected("2 本目の失敗の後", true);
  await expect(ai.tab("training")).toBeFocused();
  expect(await activeTag()).not.toBe("BODY");
  expect(posts).toHaveLength(2);

  // 再読み込みすると、失敗の枠と生成ボタン（状態は保存されている）と、未選択の 8 項目（失敗のときは 8 項目を保存しない。§2.5.3）
  await page.reload();
  await expectComparison(page, "none");
  await expect(ai.failIn("training")).toHaveText(FAILED_INVALID_JSON);
  await expect(gen).toBeVisible();
  for (const key of TRAINING_CONTEXT_KEYS) {
    await expect(ai.select(key), key).toHaveValue("");
    await expect(ai.select(key), key).toBeEnabled();
  }
  expect(posts).toHaveLength(2);
});

/** 生成の要求のそのほかの失敗（11-6 §2.3.4。応答は API の形のまま page.route で返す。status 0 は通信の失敗） */
const OTHER_POST_FAILURES = [
  {
    label: "404 RESULT_NOT_FOUND",
    status: 404,
    code: "RESULT_NOT_FOUND",
    message: "診断結果が見つかりません",
    toast: true,
    locked: true,
    gets: 0,
  },
  {
    label: "503 AI_KIND_DISABLED",
    status: 503,
    code: "AI_KIND_DISABLED",
    message: "この AI 解説は準備中です",
    toast: true,
    locked: false,
    gets: 0,
  },
  {
    label: "409 AI_NOT_APPLICABLE",
    status: 409,
    code: "AI_NOT_APPLICABLE",
    message: "この受験では、この AI 解説は使えません",
    toast: true,
    locked: false,
    gets: 0,
  },
  {
    label: "500 INTERNAL_ERROR",
    status: 500,
    code: "INTERNAL_ERROR",
    message: "サーバ内部でエラーが発生しました",
    toast: false,
    locked: false,
    gets: 1,
  },
  {
    label: "通信の失敗",
    status: 0,
    code: "",
    message: "",
    toast: false,
    locked: false,
    gets: 1,
  },
] as const;

test("M7-ai-42 生成の要求のそのほかの失敗（11-6 §2.3.4・§2.3.5）: 404 は通知に応答の文を出して生成ボタンを押せなくし、503 AI_KIND_DISABLED・409 AI_NOT_APPLICABLE は通知に応答の文を出して状態を変えず、500 と通信の失敗は GET で 1 回確かめて生成ボタンに戻る。どれも失敗の枠を出さず、キーボードで押したときの焦点は選んでいるタブにある（body に落ちない）", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  const ai = aiArea(page);
  const panel = ai.panel("recruitment");
  const gen = ai.genButton("recruitment");
  const gets = watchAiGets(page, resultId);
  const activeTag = () => page.evaluate(() => document.activeElement?.tagName ?? "");

  for (const failure of OTHER_POST_FAILURES) {
    await openResultDetail(page, resultId);
    const pattern = `**/api/v1/admin/results/${resultId}/ai-analysis/recruitment`;
    await page.route(pattern, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      if (failure.status === 0) return route.abort("failed");
      return route.fulfill({
        status: failure.status,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: failure.code, message: failure.message, details: {} },
        }),
      });
    });
    const getsBefore = gets.length;
    await focusByKeyboard(gen);
    await page.keyboard.press("Enter");

    if (failure.toast) await expect(alertToast(page), failure.label).toHaveText(failure.message);
    await expect(gen, failure.label).toBeVisible();
    if (failure.locked) await expect(gen, failure.label).toBeDisabled();
    else await expect(gen, failure.label).toBeEnabled();
    await expect(panel, failure.label).toHaveAttribute("data-status", "not_generated");
    await expect(ai.fail, failure.label).toHaveCount(0);
    await expect(ai.loading, failure.label).toHaveCount(0);
    await expect(ai.tab("recruitment"), failure.label).toBeFocused();
    expect(await activeTag(), failure.label).not.toBe("BODY");
    expect(gets.length - getsBefore, failure.label).toBe(failure.gets);
    if (!failure.toast) await expect(alertToast(page), failure.label).toHaveCount(0);
    await page.unroute(pattern);
  }
});

/** 経年比較の生成の要求に page.route で返す失敗（11-6 §2.6.4 の表の場面。応答は API の形のまま。§3.4） */
interface LongitudinalPostFailure {
  readonly label: string;
  readonly status: number;
  readonly code: string;
  readonly message: string;
  readonly details: Readonly<Record<string, string>>;
}

const LONGITUDINAL_404: LongitudinalPostFailure = {
  label: "404 RESULT_NOT_FOUND",
  status: 404,
  code: "RESULT_NOT_FOUND",
  message: LONGITUDINAL.notFound,
  details: {},
};

/** 確認画面のエラーの枠に文を出す失敗（文は §2.6.4 の表） */
const LONGITUDINAL_INLINE_FAILURES: ReadonlyArray<
  LongitudinalPostFailure & { readonly text: string }
> = [
  {
    label: "503 AI_KIND_DISABLED",
    status: 503,
    code: "AI_KIND_DISABLED",
    message: "この AI 解説は準備中です",
    details: {},
    text: LONGITUDINAL.errors.disabled,
  },
  {
    label: "502 invalid_json",
    status: 502,
    code: "AI_GENERATION_FAILED",
    message: "AI 解説の生成に失敗しました。再度お試しください",
    details: { reason: "invalid_json" },
    text: LONGITUDINAL.errors.retry,
  },
  {
    label: "502 timeout",
    status: 502,
    code: "AI_GENERATION_FAILED",
    message: "AI 解説の生成に失敗しました。再度お試しください",
    details: { reason: "timeout" },
    text: LONGITUDINAL.timeoutReason,
  },
];

/**
 * 経年比較の生成の要求（POST）に、next() が返す失敗を返す（null なら、そのままサーバへ送る）。ページを読み直しても続く（page.route）
 */
async function failLongitudinalPost(
  page: Page,
  resultId: string,
  next: () => LongitudinalPostFailure | null,
): Promise<void> {
  await page.route(
    `**/api/v1/admin/results/${resultId}/ai-analysis/longitudinal`,
    async (route) => {
      const failure = route.request().method() === "POST" ? next() : null;
      if (failure === null) return route.continue();
      return route.fulfill({
        status: failure.status,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: failure.code, message: failure.message, details: failure.details },
        }),
      });
    },
  );
}

test("M7-ai-42 経年比較の確認画面の失敗の文（11-6 §2.6.4。502・503・404 は page.route で返す）: 404 は通知に応答の文を出し、エラーの枠を出さずに作成のボタンを押せなくする（再読み込みで押せる）。503 AI_KIND_DISABLED は準備中の文、502 で理由が invalid_json なら作成し直しを促す文、ほかの理由（timeout）なら理由の文を、確認画面のエラーの枠（.sub-note の後、文字のリンクの前。role=alert）に出し、通知は出さず、作成のボタンを押せる。キーボードで押した後の焦点は、どの失敗でも確認画面の見出し（body に落ちない）。開いたときに状態が failed なら「さきほどの作成に失敗しました。…」で、押すと作り直してレポートになる", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(150_000);
  const first = submitNamed(adminOrg.organizationId, LONGITUDINAL_NAME);
  const second = addReexamChanged(adminOrg, first.resultId, LONGITUDINAL_NAME);
  await loginViaUi(page, adminOrg.ownerEmail);
  const lg = longitudinal(page);
  const activeTag = () => page.evaluate(() => document.activeElement?.tagName ?? "");
  let next: LongitudinalPostFailure | null = LONGITUDINAL_404;
  await failLongitudinalPost(page, second.resultId, () => next);
  const posts = watchAiPosts(page, second.resultId, "longitudinal");
  await openResultDetail(page, second.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.error).toHaveCount(0);

  /** キーボードで作成のボタンを押し、応答が届いた後、確認画面に戻って見出しに焦点がある（押したボタンが消えても body に落ちない） */
  const pressGenerate = async (label: string) => {
    const responded = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname ===
          `/api/v1/admin/results/${second.resultId}/ai-analysis/longitudinal`,
    );
    await focusByKeyboard(lg.generate);
    await page.keyboard.press("Enter");
    await responded;
    await expectLongitudinalScreen(page, "ready", label);
    await expect(lg.heading, label).toBeFocused();
    expect(await activeTag(), label).toBe("H2");
  };

  // 404: 通知に応答の文を出し、作成のボタンを押せなくする（エラーの枠は出さない。06 §3.5.9）
  await pressGenerate(LONGITUDINAL_404.label);
  await expect(alertToast(page)).toHaveText(LONGITUDINAL.notFound);
  await expect(lg.generate).toBeDisabled();
  await expect(lg.error).toHaveCount(0);
  expect(posts).toHaveLength(1);

  // 再読み込みすると押せる。503・502 はエラーの枠に文を出し（通知は出さない）、作成のボタンを押せる
  await page.reload();
  await expectComparison(page, "none");
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.generate).toBeEnabled();
  for (const failure of LONGITUDINAL_INLINE_FAILURES) {
    next = failure;
    await pressGenerate(failure.label);
    await expect(lg.error, failure.label).toHaveText(failure.text);
    await expect(lg.error, failure.label).toHaveAttribute("role", "alert");
    await expect(lg.generate, failure.label).toBeEnabled();
    await expect(alertToast(page), failure.label).toHaveCount(0);
    expect(await childClasses(lg.root.locator(".card")), failure.label).toEqual([
      "ih",
      "pair",
      "warn",
      "cta",
      "sub-note",
      "err",
      "lk",
    ]);
  }
  expect(posts).toHaveLength(1 + LONGITUDINAL_INLINE_FAILURES.length);

  // 開いたときに状態が failed（別の画面の作成が失敗した。アプリと同じリポジトリの関数で作る）: 「さきほどの作成に失敗しました。…」を出し、
  // 押すと作り直してレポートになる（サーバは failed の状態から生成し直す。§2.6.4）
  next = null;
  aiGenerationElsewhere(adminOrg, second.resultId, "start", "", "longitudinal");
  aiGenerationElsewhere(adminOrg, second.resultId, "fail", "provider_error", "longitudinal");
  await page.reload();
  await expectComparison(page, "none");
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.error).toHaveText(LONGITUDINAL.errors.previousFailed);
  await expect(lg.error).toHaveAttribute("role", "alert");
  await expect(lg.generate).toBeEnabled();
  await lg.generate.click();
  await expect(lg.report).toBeVisible({ timeout: 30_000 });
  await expectLongitudinalScreen(page, "report");
  await expect(lg.error).toHaveCount(0);
  await expect(alertToast(page)).toHaveCount(0);
});

test("M7-ai-42 経年比較の 409 LONGITUDINAL_*（本物の応答。11-6 §2.6.4・11-7 §2.11.1）: 確認画面を開いたまま、画面と同じ API で今回の前回を別の受験（名字も違う氏名）に組み合わせ直してから作成を押すと、409 LONGITUDINAL_PAIR_CHANGED の応答の文をエラーの枠に出し（通知は出さない）、結果詳細を読み直して確認画面は新しい前回（氏名の警告）になり、文は残る。次に押すと新しい前回で要求し、その前回の受検者を削除してあれば 409 LONGITUDINAL_PREVIOUS_REQUIRED で、読み直すと前回が無いのでロック画面になり、焦点はロック画面の見出し（body に落ちない）", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(120_000);
  // 古い順に、前回 A・名字も違う氏名の受験 B（後で今回の前回に組み合わせる）・今回 X（A の再受験）
  const a = submitNamed(adminOrg.organizationId, LONGITUDINAL_NAME);
  const b = submitNamed(adminOrg.organizationId, LONGITUDINAL_OTHER_NAME);
  const x = addReexamChanged(adminOrg, a.resultId, LONGITUDINAL_NAME);
  await loginViaUi(page, adminOrg.ownerEmail);
  const lg = longitudinal(page);
  await openResultDetail(page, x.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "ready");
  const warns = lg.root.locator(".card .warn");
  await expect(warns).toHaveCount(1);
  await expect(warns.filter({ hasText: LONGITUDINAL_OTHER_NAME })).toHaveCount(0);

  // 画面の外で（画面と同じ組み合わせの API）、今回 X の前回を A から B に置き換える。開いている確認画面は A のまま
  const link = await page.request.post(`/api/v1/admin/results/${x.resultId}/longitudinal/link`, {
    data: { otherResultId: b.resultId },
  });
  expect(link.status()).toBe(200);

  // 作成を押す: 要求は画面に出している前回 A で、サーバは 409 LONGITUDINAL_PAIR_CHANGED。応答の文をエラーの枠に出し、結果詳細を読み直す
  // と、確認画面は新しい前回 B（名字も違うので氏名の警告）になり、文は残る。焦点は確認画面の見出し。通知は出さない
  const pairChanged = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname ===
        `/api/v1/admin/results/${x.resultId}/ai-analysis/longitudinal`,
  );
  const firstPost = nextAiPost(page, x.resultId, "longitudinal");
  await focusByKeyboard(lg.generate);
  await page.keyboard.press("Enter");
  expect((await firstPost).postDataJSON()).toEqual({ previousResultId: a.resultId });
  const response = await pairChanged;
  expect(response.status()).toBe(409);
  expect((await response.json()) as unknown).toMatchObject({
    error: { code: "LONGITUDINAL_PAIR_CHANGED", message: LONGITUDINAL.pairChanged },
  });
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.error).toHaveText(LONGITUDINAL.pairChanged);
  await expect(lg.error).toHaveAttribute("role", "alert");
  await expect(warns.filter({ hasText: `（前回：${LONGITUDINAL_OTHER_NAME}）` })).toHaveCount(1);
  await expect(lg.error).toHaveText(LONGITUDINAL.pairChanged);
  await expect(lg.heading).toBeFocused();
  await expect(lg.generate).toBeEnabled();
  await expect(alertToast(page)).toHaveCount(0);

  // 前回 B の受検者を画面と同じ API で削除しておくと、次に押したときの要求は新しい前回 B で、サーバは 409 LONGITUDINAL_PREVIOUS_REQUIRED。
  // 結果詳細を読み直すと前回が無い（次の受験も無い）のでロック画面になり、確認画面の見出しが消えても焦点はロック画面の見出し
  const removed = await page.request.delete(`/api/v1/admin/respondents/${b.respondentId}`);
  expect(removed.status()).toBe(204);
  const previousRequired = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname ===
        `/api/v1/admin/results/${x.resultId}/ai-analysis/longitudinal`,
  );
  const secondPost = nextAiPost(page, x.resultId, "longitudinal");
  await focusByKeyboard(lg.generate);
  await page.keyboard.press("Enter");
  expect((await secondPost).postDataJSON()).toEqual({ previousResultId: b.resultId });
  const required = await previousRequired;
  expect(required.status()).toBe(409);
  expect((await required.json()) as unknown).toMatchObject({
    error: { code: "LONGITUDINAL_PREVIOUS_REQUIRED", message: LONGITUDINAL.previousRequired },
  });
  await expectLongitudinalScreen(page, "lock");
  await expect(lg.heading).toBeFocused();
  expect(await page.evaluate(() => document.activeElement?.tagName ?? "")).toBe("H2");
  await expect(lg.error).toHaveCount(0);
  await expect(alertToast(page)).toHaveCount(0);
});

test("M7-ai-42 経年比較の 409 LONGITUDINAL_PREVIOUS_REQUIRED の後の読み直しで表示制限（状態 7）になる（オーナーでない管理者。11-7 §2.3・§2.14 の 1.2 版）: 確認画面を開いたまま前回の受検者を削除してから作成を押すと、409 の後に読み直した結果詳細は前回が無く、次の受験（既存スタッフの再受験）が見えないので表示制限（見出しと本文だけ）になり、確認画面の見出しが消えても焦点は表示制限の見出し（body に落ちない）。通知は出さない", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(120_000);
  // 古い順に、前回 P（求職者）・今回 T（求職者。オーナーとして P と組み合わせる）・T の再受験 N（既存スタッフ。オーナーでない管理者には
  // 見えない次の受験）
  const p = submitNamed(adminOrg.organizationId, LONGITUDINAL_NAME);
  const t = submitNamed(adminOrg.organizationId, LONGITUDINAL_NAME);
  linkPrevious(adminOrg, t.resultId, p.resultId);
  addReexam(adminOrg, t.resultId, 51);
  await loginViaUi(page, adminOrg.adminEmail);
  const lg = longitudinal(page);
  await openResultDetail(page, t.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.generate).toBeEnabled();

  // 画面の外で（画面と同じ API）前回 P の受検者を削除しておく。開いている確認画面は P のまま
  const removed = await page.request.delete(`/api/v1/admin/respondents/${p.respondentId}`);
  expect(removed.status()).toBe(204);

  // 作成を押す（キーボード）: 要求は画面に出している前回 P で、サーバは 409 LONGITUDINAL_PREVIOUS_REQUIRED。結果詳細を読み直すと、前回が
  // 無く次の受験が見えないので表示制限（状態 7）になる。確認画面の見出しとボタンが消えても、焦点は表示制限の見出し
  const previousRequired = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname ===
        `/api/v1/admin/results/${t.resultId}/ai-analysis/longitudinal`,
  );
  const post = nextAiPost(page, t.resultId, "longitudinal");
  await focusByKeyboard(lg.generate);
  await page.keyboard.press("Enter");
  expect((await post).postDataJSON()).toEqual({ previousResultId: p.resultId });
  const required = await previousRequired;
  expect(required.status()).toBe(409);
  expect((await required.json()) as unknown).toMatchObject({
    error: { code: "LONGITUDINAL_PREVIOUS_REQUIRED", message: LONGITUDINAL.previousRequired },
  });
  await expectLongitudinalScreen(page, "hiddenNext");
  const hiddenHeading = lg.root.locator(".card.moved h2");
  await expect(hiddenHeading).toHaveText(LONGITUDINAL.hidden.title);
  await expect(lg.root.locator(".card.moved p")).toHaveText(LONGITUDINAL.hidden.body);
  await expect(hiddenHeading).toBeFocused();
  expect(await page.evaluate(() => document.activeElement?.tagName ?? "")).toBe("H2");
  await expect(lg.switcher).toHaveCount(0);
  await expect(lg.root.getByRole("button")).toHaveCount(0);
  await expect(lg.error).toHaveCount(0);
  await expect(alertToast(page)).toHaveCount(0);
});

test("M7-ai-42 経年比較の読み直しが 10 分たっても終わらない（11-6 §2.6.4・§2.3.5。ブラウザの時計を進める）: 別の画面で始まった作成中（本文と読み上げは別の画面の旨）の読み直しを打ち切ると、確認画面に戻って「作成に時間がかかっています。…」を出し、焦点は確認画面の見出し、作成のボタンを押せる。押すと要求が出て、サーバがまだ作成中（409 AI_ALREADY_GENERATING）なので作成中（この画面で始めた作成ではないので、本文は別の画面の旨）で読み直し、別の画面の作成が失敗すると確認画面に戻って「さきほどの作成に失敗しました。…」を出す。もう一度押すと作り直してレポートになる", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(120_000);
  const first = submitNamed(adminOrg.organizationId, LONGITUDINAL_NAME);
  const second = addReexamChanged(adminOrg, first.resultId, LONGITUDINAL_NAME);
  aiGenerationElsewhere(adminOrg, second.resultId, "start", "", "longitudinal");
  await loginViaUi(page, adminOrg.ownerEmail);
  const lg = longitudinal(page);
  const gets = watchAiGets(page, second.resultId, "longitudinal");
  await page.clock.install();
  await openResultDetail(page, second.resultId, "?ai=longitudinal", "none");
  await expectLongitudinalScreen(page, "generating");
  await expect(lg.generating.locator("p")).toHaveText(LONGITUDINAL.generating.elsewhere);
  await expect(lg.live).toHaveText(LONGITUDINAL.live.elsewhere);

  // 読み直しが始まってから（最初の GET が出てから）、ブラウザの時計を 10 分 30 秒進める（サーバの開始日時は今のままなので、サーバは
  // 滞留とみなさず作成中を返す）。打ち切ると確認画面に戻り、エラーの枠に時間がかかっている旨。作成のボタンを押せる
  await expect.poll(() => gets.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await page.clock.fastForward("10:30");
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.error).toHaveText(LONGITUDINAL.errors.slow);
  await expect(lg.error).toHaveAttribute("role", "alert");
  await expect(lg.heading).toBeFocused();
  await expect(lg.generate).toBeEnabled();

  // 押すと要求が出る（本文は前回）。サーバは別の画面の作成中（10 分たっていない）なので 409 AI_ALREADY_GENERATING で、作成中に戻って
  // 読み直す（サーバはこの画面の作成を始めていないので、本文は別の画面で始まった旨。11-6 §2.6.6 の 1.4 版）
  const post = nextAiPost(page, second.resultId, "longitudinal");
  const generating = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname ===
        `/api/v1/admin/results/${second.resultId}/ai-analysis/longitudinal`,
  );
  await lg.generate.click();
  expect((await post).postDataJSON()).toEqual({ previousResultId: first.resultId });
  const already = await generating;
  expect(already.status()).toBe(409);
  expect((await already.json()) as unknown).toMatchObject({
    error: { code: "AI_ALREADY_GENERATING" },
  });
  await expectLongitudinalScreen(page, "generating");
  await expect(lg.generating.locator("p")).toHaveText(LONGITUDINAL.generating.elsewhere);
  await expect(lg.error).toHaveCount(0);
  const polledAfter = gets.length;

  // 別の画面の作成が失敗すると、次の読み直しで確認画面に戻り、「さきほどの作成に失敗しました。…」（この画面の要求の 502 ではない）
  aiGenerationElsewhere(adminOrg, second.resultId, "fail", "provider_error", "longitudinal");
  await page.clock.fastForward(3_000);
  await expect.poll(() => gets.length, { timeout: 15_000 }).toBeGreaterThan(polledAfter);
  await expectLongitudinalScreen(page, "ready");
  await expect(lg.error).toHaveText(LONGITUDINAL.errors.previousFailed);
  await expect(lg.heading).toBeFocused();
  await expect(lg.generate).toBeEnabled();

  // もう一度押すと、サーバは failed の状態から作り直してレポートになる
  await lg.generate.click();
  await expect(lg.report).toBeVisible({ timeout: 30_000 });
  await expectLongitudinalScreen(page, "report");
  await expect(lg.live).toHaveText(LONGITUDINAL.live.done);
});

/** リスクの結果詳細の表示名（11-4 §2.10） */
const RISK_LABELS = [
  "不祥事が発生する",
  "苦情を強く主張する",
  "メンタル面の不服が起こる",
  "不注意からミスが発生する",
  "退職時におけるトラブル発生",
  "コミュニケーションが原因で業務に支障がでる",
  "モチベーションの不足により就業辞退に繋がる",
];
/** 比較なしの文言（11-4 §2.6） */
const NO_COMPARISON = "右上で比較組織を選ぶと表示されます";

/** PDF のテキストと同じ形（NFKC・空白なし）にした文 */
const asPdfText = (text: string): string => text.normalize("NFKC").replace(/\s+/g, "");

/** 育て方・接し方の見出しとラベル（11-4 §2.13・§2.14。全画面・非表示のどちらの PDF にも載る） */
const LEARN_STYLE_LABELS = [
  "育成タイプ",
  "このタイプへの関わり方",
  "関わり方のコツ",
  "あなた（責任者・上司）のタイプ別の接し方",
].map(asPdfText);

/** 旧のセクション 5・6 の見出し（PR-7.8b で無くなった） */
const OLD_SECTION_HEADINGS = ["育成方法", "タイプ別の対処法"];

/**
 * PDF のテキスト。Chromium が埋め込む Noto Sans JP の ToUnicode は一部の漢字を康熙部首（例: 立 → ⽴）に写すため
 * NFKC で正規化し、中黒（・ → ‧ U+2027）と、NFKC では戻らない CJK 部首補助の字（長 → ⻑ U+2ED1）を戻し、行の折り返しに
 * 左右されないよう空白をすべて除く（08 D08-23 のテキスト抽出で日本語を確かめる）
 */
async function pdfText(bytes: Buffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: true });
  return text.normalize("NFKC").replaceAll("‧", "・").replaceAll("⻑", "長").replace(/\s+/g, "");
}

/** 要素の中の文字の節点（前後の空白を除いて空でないもの。上から） */
const textPieces = (root: Locator): Promise<string[]> =>
  root.evaluate((el) => {
    const pieces: string[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = (node.textContent ?? "").trim();
      if (text !== "") pieces.push(text);
    }
    return pieces;
  });

async function downloadVia(
  page: Page,
  mode: "full" | "restricted",
): Promise<{ filename: string; bytes: Buffer }> {
  await page.getByRole("button", { name: "ダウンロード", exact: true }).click();
  const dialog = page.locator("dialog[open]");
  await dialog
    .getByLabel(
      mode === "full"
        ? "全画面ダウンロード"
        : "評価・組織との合致度・リスクを非表示にしてダウンロード",
    )
    .check();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 120_000 }),
    dialog.getByRole("button", { name: "ダウンロードを開始する" }).click(),
  ]);
  const path = await download.path();
  await expect(dialog).toHaveCount(0);
  return { filename: download.suggestedFilename(), bytes: await readFile(path) };
}

test("E-21 PDF: 2 モード、ファイル名、restricted の非表示、比較組織の引き継ぎ。育て方・接し方が載り、旧の見出しが無い（描画完了を待つグラフは 0 個）。全画面の AI 解説は採用向けの表示だけで、画面の採用向けの表示の文字がすべて載る（育成・定着を生成してそのタブを表示していても採用向けだけで、育成・定着の表示の文（見出し帯・札・節の見出し・末尾）は載らない。タブの行・生成ボタンは載らない。PR-7.12 まで）", async ({
  page,
  adminOrg,
}) => {
  test.setTimeout(240_000);
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  await openResultDetail(page, resultId);
  // 採用向けの AI 解説を completed にしておく（full には掲載、restricted には掲載しない）。画面の表示の文字を控えてから、
  // 育成・定着も生成してそのタブを表示する（PR-7.12 までは、表示中のタブにかかわらず全画面の PDF に採用向けだけを載せる。11-6 §2.12）
  const ai = aiArea(page);
  await ai.genButton("recruitment").click();
  await expect(ai.view).toBeVisible({ timeout: 30_000 });
  const recruitmentPieces = (await textPieces(ai.view)).map(asPdfText);
  expect(recruitmentPieces.length).toBeGreaterThan(30);
  await ai.tab("training").click();
  await expect(ai.panel("training")).toBeVisible();
  await selectTrainingContext(page, TRAINING_CONTEXT_SAMPLE);
  await ai.genButton("training").click();
  await expect(ai.trainingView).toBeVisible({ timeout: 30_000 });
  await expect(ai.panel("training")).toHaveAttribute("data-status", "completed");
  /** 育成・定着の表示だけにある文（§2.5.5 の見出し帯・札・節の見出し・末尾） */
  const trainingOnly = [
    TRAINING_VIEW.band,
    TRAINING_VIEW.tag,
    ...TRAINING_VIEW.sections,
    TRAINING_VIEW.footer,
  ].map(asPdfText);
  const trainingScreen = (await textPieces(ai.trainingView)).map(asPdfText).join("");
  for (const text of trainingOnly) expect(trainingScreen).toContain(text);

  // 比較組織を選んだ状態でダウンロード（合致度のカードの「組織全体（n人）と比べた近さ」で待つ）
  await page.getByLabel("比較組織").selectOption("organization");
  await expect(page.locator("#rs-gat .s")).toContainText("組織全体（");
  await page.getByRole("button", { name: "ダウンロード", exact: true }).click();
  await expect(page.locator("dialog[open]").getByTestId("pdf-comparison")).toContainText(
    "比較対象: 組織全体",
  );
  await page.keyboard.press("Escape");

  const full = await downloadVia(page, "full");
  expect(full.filename).toBe(`result-${resultId.slice(0, 8)}-full.pdf`);
  expect(full.bytes.length).toBeGreaterThan(1024);
  expect(full.bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  const fullText = await pdfText(full.bytes);
  expect(fullText).toContain("様の診断結果");
  expect(fullText).toContain("組織内のポジション");
  expect(fullText).toContain("組織との合致度");
  for (const label of RISK_LABELS) expect(fullText).toContain(label);
  expect(fullText).toContain("色分けの目安");
  expect(fullText).not.toContain(NO_COMPARISON);
  expect(fullText).toContain("AI解説");
  expect(fullText).toContain("この人物の要約");
  expect(fullText).toContain("診断スコア(16特性・ソーシャルスタイル・リスク指標)");
  // 採用向けの表示（見出し帯・注意書き・判定チップ・要約・強みと注意点・質問・接し方・辞めそうなサイン・末尾）の文字がすべて載る
  expect(recruitmentPieces.filter((piece) => !fullText.includes(piece))).toEqual([]);
  // PR-7.12 まで、印刷用ページは採用向けの表示だけを置く（タブの行・生成前の案内・生成ボタン・育成・定着は描かない。育成・定着が
  // 生成済みでタブを表示していても、育成・定着の表示は載らない）
  expect(fullText).not.toContain("採用向けAI解説を生成");
  expect(fullText).not.toContain("育成・定着AI解説");
  expect(fullText).not.toContain(asPdfText(TRAINING_INTRO.title));
  expect(trainingOnly.filter((text) => fullText.includes(text))).toEqual([]);
  // 育て方・接し方（11-4 §2.18。PR-7.8b）が載り、旧のセクション 5・6 の見出しは無い
  for (const label of LEARN_STYLE_LABELS) expect(fullText).toContain(label);
  for (const heading of OLD_SECTION_HEADINGS) expect(fullText).not.toContain(heading);

  const restricted = await downloadVia(page, "restricted");
  expect(restricted.filename).toBe(`result-${resultId.slice(0, 8)}-restricted.pdf`);
  expect(restricted.filename).not.toMatch(/テスト/);
  const restrictedText = await pdfText(restricted.bytes);
  // 評価の箱・合致度のカード・注意したいリスクのカード・リスクのセクション（と目次の「リスク」）と、AI 解説の領域（と目次の
  // 「AI解説」）が無い（11-4 §2.18）
  expect(restrictedText).not.toContain("組織との合致度");
  for (const label of RISK_LABELS) expect(restrictedText).not.toContain(label);
  expect(restrictedText).not.toContain("注意したいリスク");
  expect(restrictedText).not.toContain("色分けの目安");
  expect(restrictedText).not.toContain("AI解説");
  expect(restrictedText).not.toContain("この人物の要約");
  expect(restrictedText).not.toContain("診断スコア(16特性・ソーシャルスタイル・リスク指標)");
  expect(restrictedText).not.toContain(asPdfText("AI 採用・育成アドバイザー"));
  expect(restrictedText).not.toContain(asPdfText(CAUTION));
  expect(trainingOnly.filter((text) => restrictedText.includes(text))).toEqual([]);
  // 組織内のポジションは印字する（K-15、06 D06-26）。フッターに非表示の注記
  expect(restrictedText).toContain("組織内のポジション");
  expect(restrictedText).toContain("評価・合致度・リスク非表示");
  // 育て方・接し方は非表示の PDF でも消さない（11-4 §2.18）
  for (const label of LEARN_STYLE_LABELS) expect(restrictedText).toContain(label);
  for (const heading of OLD_SECTION_HEADINGS) expect(restrictedText).not.toContain(heading);

  // 比較組織を外すと、比較項目は固定文言のまま印字する（06 D06-16）
  await page.getByLabel("比較組織").selectOption("");
  await page.getByRole("button", { name: "ダウンロード", exact: true }).click();
  await expect(page.locator("dialog[open]").getByTestId("pdf-comparison")).toHaveText(
    "比較組織: 未選択",
  );
  await page.keyboard.press("Escape");
  const noScope = await pdfText((await downloadVia(page, "full")).bytes);
  expect(noScope).toContain(NO_COMPARISON);
});

test("E-21 印刷用ページはトークンなしで 404（ログイン画面へ転送しない）、検索避けと Referer 抑止のヘッダー", async ({
  page,
  adminOrg,
}) => {
  const { resultId } = submitType(adminOrg.organizationId, "conductor");
  await loginViaUi(page, adminOrg.ownerEmail);
  // 管理者 Cookie があってもトークンが無ければ 404（08 I-47 (h)）
  const res = await page.request.get(`/admin/results/${resultId}/print?mode=full`, {
    maxRedirects: 0,
  });
  expect(res.status()).toBe(404);
  expect(res.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  expect(res.headers()["referrer-policy"]).toBe("no-referrer");
});
