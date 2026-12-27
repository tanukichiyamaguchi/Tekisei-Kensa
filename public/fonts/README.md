# public/fonts

PDF の印刷用ページだけが `@font-face` で読み込む日本語フォントです（07 §9.7、D07-20）。画面では使いません。

画面の書体は、npm のパッケージ（`@fontsource/…`。01 §3.2）で同梱しています: 数字と英字の Inter（受検者画面と管理画面）と Montserrat（管理画面の一部）、類似分析のポップアップだけが使う Outfit（数字）と Noto Sans JP（日本語。11-5 §2.3.5）。ほかの日本語は、端末の書体で描きます。

| ファイル                   | 内容                                                                       |
| -------------------------- | -------------------------------------------------------------------------- |
| `NotoSansJP-Regular.woff2` | Noto Sans JP Regular（ウェイト 400、Version 2.004）を woff2 に変換したもの |
| `NotoSansJP-Bold.woff2`    | Noto Sans JP Bold（ウェイト 700、Version 2.004）を woff2 に変換したもの    |
| `OFL.txt`                  | SIL Open Font License 1.1（google/fonts の `ofl/notosansjp/OFL.txt`）      |

- 入手元: Google Fonts（`fonts.gstatic.com` の TrueType）。fontTools で woff2 に変換しただけで、サブセット化はしていません（07 §9.7）。
- ライセンス: SIL Open Font License 1.1。フォントを再配布する場合は `OFL.txt` を同梱してください。
