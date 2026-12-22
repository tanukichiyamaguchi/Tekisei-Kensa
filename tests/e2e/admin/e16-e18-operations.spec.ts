// E-17 組織内分類（08 §3.4.3）。作り直した画面の部品で確かめる（11-3 §5.5）。
// E-16（チーム・除外・削除）は回答一覧の作り直しで M7-list-39・43（list-operations.spec.ts）に、E-17 の利用履歴は M7-list-44 に移した
// （11-2 §5.5。利用履歴はヘッダーではなく回答一覧の見出しの横から開く）。E-17 のアカウント画面（回答リンクのコピー・管理者を追加するリンクと、
// 責任者でない管理者に出ないもの）は M7-misc-34・35（account.spec.ts）に、E-18（招待とパスワードの設定）は M7-misc-39（auth.spec.ts）と
// M7-misc-37（account.spec.ts）に移した（11-8 §5.5）
import {
  expect,
  loginViaUi,
  obCell,
  obHeading,
  obPanel,
  obTotal,
  resultRows,
  test,
} from "../support/admin-ui";

test("E-17 組織内分類の人数が一覧の除外中でない行の数と一致し、分類の見出しとキャラクターの枠を押すとそのパネルが開いて Esc で閉じる", async ({
  page,
  adminOrg,
}) => {
  await loginViaUi(page, adminOrg.ownerEmail);
  // 一覧は 10 行で、除外中は 10 の 1 行。組織内分類は除外した受験を数えない（11-3 §2.2。K-39 Q-24）
  await expect(resultRows(page)).toHaveCount(10);
  const included = await resultRows(page).getByRole("switch", { checked: false }).count();
  expect(included).toBe(9);
  await page.goto("/admin/classification");
  await expect(obTotal(page).label).toHaveText("回答者");
  await expect(obTotal(page).count).toHaveText(String(included));

  await obHeading(page, "analytical").click();
  await expect(obPanel(page).getByRole("heading", { level: 2 })).toHaveText("アナリティカル");
  await page.keyboard.press("Escape");
  await expect(obPanel(page)).toBeHidden();
  await obCell(page, "pioneer").click();
  await expect(obPanel(page).getByRole("heading", { level: 2 })).toHaveText("ひなた");
  await page.keyboard.press("Escape");
  await expect(obPanel(page)).toBeHidden();
});
