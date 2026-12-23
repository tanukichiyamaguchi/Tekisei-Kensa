// 類似分析のポップアップだけが使う 2 つの書体の CSS（11-5 §2.3.5・§3.10）。数字の Outfit（500・600・700・800。名前はパッケージのまま）と、
// 日本語の Noto Sans JP（400・500・700・900。類似分析だけが使う名前 "Sim Noto Sans JP"。pnpm fonts:generate で作る similarity-fonts.css）。
// どちらも npm のパッケージで同梱し、実行時に外部へ取りに行かない。書体のファイルは、文字を描くときに、使う太さと字の範囲（unicode-range）の
// 分だけ読まれる。
// 読むのは SimilarityDialog だけで、ポップアップを開いたときに import("./similarity-fonts") で読む。CSS が、縮めた形でも合わせて約 390KB
// （gzip で約 127KB）あるので、管理画面のレイアウトやほかの部品から、ふつうの import で読み込まない（Server Component からは import() でも
// 読み込まない。どちらも、読み込んだページの CSS に入り、そのページの表示を待たせる）。
// import() の呼び方（SimilarityDialog の loadFonts）: Next.js は、動的に読む CSS を globalThis の _N_E_STYLE_LOAD で受け取り、React の link 要素
// （precedence 付き）で描く。React は、その CSS が届くまで（最長 60 秒）描き替えを画面に出さないので、ふつうに呼ぶと、応答の表示・入力・閉じる
// がすべて待たされる。startTransition の中で呼んでも、比較組織の選択と画面の移動は待たされ、ブラウザの「戻る」を押すと、そのあとの操作も
// すべて止まる。そこで、import() を呼ぶ間だけこの受け口を外し、webpack のふつうの読み方（head に足す link 要素）で読む。何も待たされず、
// 読めなかったときは、捕まえていない例外を出さずに、次に開いたときに読み直す。startTransition の中で呼ぶのは、Next.js の版が上がって
// 受け口の名前が変わったときのため（受け口が外れなくなっても、待たされるのは比較組織の選択と画面の移動だけで済む）
import "@fontsource/outfit/500.css";
import "@fontsource/outfit/600.css";
import "@fontsource/outfit/700.css";
import "@fontsource/outfit/800.css";
import "./similarity-fonts.css";
