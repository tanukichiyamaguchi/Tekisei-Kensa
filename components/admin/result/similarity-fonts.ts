// 類似分析のポップアップだけが使う 2 つの書体の CSS（11-5 §2.3.5・§3.10）。数字の Outfit（500・600・700・800。名前はパッケージのまま）と、
// 日本語の Noto Sans JP（400・500・700・900。類似分析だけが使う名前 "Sim Noto Sans JP"。pnpm fonts:generate で作る similarity-fonts.css）。
// どちらも npm のパッケージで同梱し、実行時に外部へ取りに行かない。書体のファイルは、文字を描くときに、使う太さと字の範囲（unicode-range）の
// 分だけ読まれる。
// 読むのは SimilarityDialog だけで、ポップアップを開いたときに import("./similarity-fonts") で読む。CSS が、縮めた形でも合わせて約 390KB
// （gzip で約 127KB）あるので、管理画面のレイアウトやほかの部品から、ふつうの import で読み込まない（Server Component からは import() でも
// 読み込まない。どちらも、読み込んだページの CSS に入り、そのページの表示を待たせる）。
// import() は startTransition の中で呼ぶ。Next.js は、動的に読む CSS を React の link 要素（precedence 付き）で描き、React は、その CSS が
// 届くまで（最長 60 秒）描き替えを画面に出さない。ふつうに呼ぶと、その間のほかの変化（応答の表示・入力・閉じる）も一緒に待たされる。
// startTransition の中で呼ぶと、待つのは、同じ扱いになる画面の移動だけになる
import "@fontsource/outfit/500.css";
import "@fontsource/outfit/600.css";
import "@fontsource/outfit/700.css";
import "@fontsource/outfit/800.css";
import "./similarity-fonts.css";
