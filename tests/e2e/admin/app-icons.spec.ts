// ブラウザのタブの絵とホーム画面の絵（app/favicon.ico・app/icon.png・app/apple-icon.png）。Next.js のファイルの名前の決まりで、すべての画面の
// head に link が入る。どちらの画面も、ログインしていない人が開き、絵も、proxy.ts のログイン画面への転送に当たらずに読める。絵の大きさと色は
// 単体テスト（tests/unit/app/icons.test.ts）が確かめる
import { expect, test } from "../support/admin-ui";

/** head の link（場所は、ファイルが変わると変わる ? の後ろを除いたもの）。favicon.ico の大きさは、中の 1 枚目の絵の大きさ */
const ICON_LINKS = [
  { rel: "icon", path: "/favicon.ico", sizes: "32x32", type: "image/x-icon" },
  { rel: "icon", path: "/icon.png", sizes: "192x192", type: "image/png" },
  { rel: "apple-touch-icon", path: "/apple-icon.png", sizes: "180x180", type: "image/png" },
];

for (const [name, url] of [
  ["受験者登録", "/"],
  ["ログイン画面", "/admin/login"],
] as const) {
  test(`ID なし ブラウザのタブの絵: ${name}（${url}）の head に、タブの絵とホーム画面の絵の link があり、どれもログインなしで 200 と画像の種類で返る`, async ({
    page,
  }) => {
    await page.goto(url);
    const links = await page
      .locator('head link[rel="icon"], head link[rel="apple-touch-icon"]')
      .evaluateAll((els) =>
        els.map((el) => ({
          rel: el.getAttribute("rel"),
          href: el.getAttribute("href") ?? "",
          sizes: el.getAttribute("sizes"),
          type: el.getAttribute("type"),
        })),
      );
    expect(
      links.map(({ href, ...link }) => ({ ...link, path: href.replace(/\?.*$/, "") })),
    ).toEqual(ICON_LINKS);
    for (const { href, type } of links) {
      const res = await page.request.get(href, { maxRedirects: 0 });
      expect(res.status(), href).toBe(200);
      expect(res.headers()["content-type"], href).toBe(type);
    }
  });
}
