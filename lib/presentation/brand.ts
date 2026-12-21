// サービス名と文字のロゴ（11-8 §2.3.3・§2.15。K-37）。サイドメニュー・上の帯・重ねて出すメニューの文字のロゴ（BrandLogo）が読む。
// 参照元の製品名の画像の代わりに、文字のロゴ「適性検査」（折りたたみのときは 2 行の「適性」「検査」）を出す。画像のロゴに
// 差し替えるときは、logo.full（展開）と logo.compact（折りたたみ）に public/ の下の画像のパスを入れる（今は両方 null で文字を出す。
// 画像の代替テキストは name）。画面の部品（Client Component）からも読む純粋なモジュール。
// 依頼主の確認が要る文言（11-8 7 章の 9。11 総論 7.2 の 34）は、確認まで仕様書の案のまま: 文字のロゴと、折りたたみの 2 行
export const BRAND: {
  readonly name: string;
  readonly compactLines: readonly [string, string];
  readonly logo: { readonly full: string | null; readonly compact: string | null };
} = Object.freeze({
  name: "適性検査",
  compactLines: Object.freeze(["適性", "検査"] as const),
  logo: Object.freeze({ full: null, compact: null }),
});
