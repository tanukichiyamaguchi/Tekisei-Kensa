# Tekisei-Kensa（適性検査システム）

既存の適性検査システム（first-inspection.jp 相当）と同等の分析ロジック・視覚化を備えたシステムを構築するためのリポジトリです。

## ドキュメント

- [要件定義書](docs/要件定義書.md)
- [付録A 設問一覧](docs/付録A_設問一覧.md)
- [付録B 採点ロジック仕様](docs/付録B_採点ロジック仕様.md)
- [付録C 表示文言マスタ](docs/付録C_表示文言マスタ.md)
- [付録D AI 解説仕様](docs/付録D_AI解説仕様.md)
- [付録E グラフ仕様](docs/付録E_グラフ仕様.md)

## 基本設計書

- [00 共通定義](docs/基本設計/00_共通定義.md) — 用語、命名規約、テーブル一覧、型、API 規約、役割、設計判断一覧
- [01 システム構成](docs/基本設計/01_システム構成.md)
- [02 データベース設計](docs/基本設計/02_データベース設計.md)
- [03 採点エンジン設計](docs/基本設計/03_採点エンジン設計.md)
- [04 API 設計](docs/基本設計/04_API設計.md)
- [05 画面設計（受検者）](docs/基本設計/05_画面設計_受検者.md)
- [06 画面設計（管理者）](docs/基本設計/06_画面設計_管理者.md)
- [07 AI 解説と PDF](docs/基本設計/07_AI解説とPDF.md)
- [08 実装計画とテスト計画](docs/基本設計/08_実装計画とテスト計画.md)
- [09 要件対応表](docs/基本設計/09_要件対応表.md) — 要件定義書の機能・画面と分冊の対応、不具合修正の対応、未解決事項
- [10 決定記録](docs/基本設計/10_決定記録.md) — 依頼主の判断が必要だった事項への回答の記録
- [11 参照元の更新への追従](docs/基本設計/11_参照元の更新への追従.md) — 参照元の更新（2026-11-04 取得）を取り込む M7 の総論（PR の一覧と順、決めたこと、残っている点）。画面と機能ごとの [仕様書](docs/基本設計/11_参照元の更新/) は 8 つ（11-1 受験者側と採点、11-2 回答一覧、11-3 在籍・退職と組織内分類、11-4 結果詳細、11-5 比較・類似分析・PDF、11-6 AI 解説、11-7 再受験と経年比較、11-8 管理画面の枠・アカウント・お知らせ）

## 検証用データ

- [tests/fixtures/README.md](tests/fixtures/README.md) — 既存システムの回答データ 73 件を匿名化した検証用データの説明
- `tests/fixtures/existing_results.json` — データ本体
- `tests/verify_fixtures.py` — 整合性確認スクリプト（`python3 tests/verify_fixtures.py`）

## 開発

実装計画は [08 実装計画とテスト計画](docs/基本設計/08_実装計画とテスト計画.md) のマイルストーン（M0〜M7）に沿って進めます。M7（参照元の更新への追従）まで実装済みで、残りは受入（08 §4）です。受入は、始める前の公開（08 §4.2）が全部終わってから、依頼主が、本番のサイトの中に作る、受入だけに使う組織で、08 §4.5 の手順に沿って 1 回ずつ進めます。結果の記録は、受入のあとに `docs/受入/` に入れます。本番は Vercel（Hobby プラン、リージョン hnd1）で動いています。2026-09-23 に `firebase-ops` の create-owner で初期オーナーを作成し、ログインできることを確認しました。2026-09-24 に、本番で AI 解説の生成（`claude-opus-5`）と PDF のダウンロードを確認しました。PDF は M7 で作り直し、2026-12-22 に、依頼主が本番で見て「問題なく表示された」とのことです（08 §8.2）。10 K-18 で決めた `claude-opus-5-5` での生成は、受入の回 4 で確かめます。詳細は [検証記録](docs/検証記録/2026-09-24_M5_本番確認.md) にあります。

必要なもの: Node.js 22 系（`.nvmrc`）、pnpm（`package.json` の `packageManager` の版。Corepack で有効化）、Java 21（Firebase Emulator の実行に必要）、bash と jq（`firebase-ops`・`firebase-deploy` の単体テストに必要）。

```bash
pnpm install --frozen-lockfile
pnpm run ci                # lint・format・typecheck・マスタ再生成検査・単体テスト（CI の検査の一部。CI ではこのほか、firebase-admin を require(esm) なしで読み込めるかの確認（PR #11）や、build 後に PDF の関数に Chromium が同梱されているかの確認（PR #15）なども行う）
pnpm test:integration:emu  # Firebase Emulator を起動して結合テストを実行し、終了後に止める
```

E2E（Playwright。ビルド済みのアプリを Emulator の中で起動する。CI では PR に `run-e2e` ラベルを付けると `e2e` ワークフローが実行される）:

```bash
pnpm exec playwright install chromium   # 初回のみ
pnpm build
pnpm firebase emulators:exec --only auth,firestore --project demo-tekisei "pnpm seed:local && pnpm test:e2e"
```

ローカルで受検者画面・管理 API を動かす手順（Emulator のみを使い、本番の Firebase プロジェクトには接続しません）:

```bash
cp .env.example .env.local        # PDF_TOKEN_SECRET と SEED_OWNER_PASSWORD を埋める
pnpm emulators                    # 別の端末で起動したままにする（Emulator UI: http://127.0.0.1:4000）
pnpm seed:local                   # 組織 1・オーナー 1・管理者 1・送信済み受検者 12（うち 2 は再受験でつながった経年比較の見本）・下書き 1 を投入
pnpm dev                          # http://localhost:3000
```

受検者画面は `http://localhost:3000/exam?q={組織ID}&p=user`（既存スタッフ用は `p=executives`）から開きます。組織 ID は `pnpm seed:local` の出力に表示されます。管理画面は `http://localhost:3000/admin/login` から、シードのオーナー（`owner@example.com`）・管理者（`admin@example.com`）と `SEED_OWNER_PASSWORD` でログインします（ブラウザは `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST` で Auth Emulator に接続します）。

- AI 解説: ローカルと CI は `AI_PROVIDER=stub`（API キー不要。確認用の固定文章を返す）。実際の Claude API を使うのは `AI_PROVIDER=anthropic` と `ANTHROPIC_API_KEY` を設定した環境だけです（キーはリポジトリや `.env.example` に書かない）。`ANTHROPIC_API_KEY` には、Anthropic のワークスペースに属する API キーを使います。ワークスペースに属さないキーでは、`anthropic-workspace-id` ヘッダーを求める 400 `invalid_request_error` になり、AI 解説を生成できません。育成・定着の AI 解説は、環境変数 `AI_TRAINING_PROMPT_VERSION`（任意）に版を設定したときだけ生成できます（空のままなら、育成・定着のタブは押せない生成ボタンと「この AI 解説は準備中です。」）。ローカルで試すときは `.env.local` に `training-v1` を設定します。CI（`ci.yml`・`e2e.yml`）は `training-v1` を設定しています。本番と Preview には、依頼主がプロンプトの全文（付録D §6）を確認し、その版を承認した後に設定します（承認の前の版を設定すると、起動時の検証が失敗し、ログイン画面・管理画面と、受検者の登録・開始・回答の保存が、要求のたびに 500 になります。受検の画面は開き、デプロイも止まらないので、変数を変えて再デプロイした後は、ログイン画面が開くことを確かめます。01 §4.3）。経年比較の AI 解説も同じく、環境変数 `AI_LONGITUDINAL_PROMPT_VERSION`（任意）に版を設定したときだけ作成できます（空のままなら、経年比較の確認画面は押せない作成のボタンと「この AI 解説は準備中です。」）。ローカルで試すときは `.env.local` に `longitudinal-v1` を設定します。CI（`ci.yml`・`e2e.yml`）は `longitudinal-v1` を設定しています。本番と Preview には、依頼主がプロンプトの全文（付録D §7）と文言を確認し、その版を承認した後に設定します（承認の前の版を設定したときは、育成・定着と同じく要求のたびに 500 になります）。
- PDF 出力: ローカルでは Chrome／Chromium の実行ファイルのパスを `PDF_CHROMIUM_EXECUTABLE_PATH` に設定します（未設定なら PDF だけが失敗し、他の機能は動きます）。Vercel では `@sparticuz/chromium` を使うため設定不要です。PDF は、結果詳細と同じ部品で幅 1200px に描いた印刷用ページを A4 縦・余白 10mm に縮めて写し、ヘッダー・フッター・ページ番号は付けません（たたんだセクション・並び・表示中の AI 解説のタブなど、ダウンロードのときの画面の状態も写します）。保存のファイル名には受検者の氏名が入ります（「{氏名}様_診断結果.pdf」。氏名とファイル名はログと監査ログに出しません）。

| コマンド                    | 内容                                                                                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                 | 単体テスト（Vitest、`tests/unit/`。Firebase 不要）                                                                                                            |
| `pnpm test:integration:emu` | 結合テスト（`tests/integration/`。Emulator の起動から停止まで行う）                                                                                           |
| `pnpm test:integration`     | 結合テストのみ（`pnpm emulators` を別に起動しておく）                                                                                                         |
| `pnpm test:e2e`             | E2E（`tests/e2e/`。Emulator の中で、`pnpm build` 済みのアプリに対して実行する）                                                                               |
| `pnpm typecheck`            | TypeScript の型検査                                                                                                                                           |
| `pnpm lint` / `pnpm format` | ESLint / Prettier の検査（`pnpm format:write` で整形）                                                                                                        |
| `pnpm build`                | Next.js のビルド（`next build --webpack`。Turbopack のビルドでは `outputFileTracingIncludes` が適用されず、PDF の関数に Chromium が同梱されないため。PR #15） |
| `pnpm masters:generate`     | 付録A・付録B から `lib/masters/data/*.json` を再生成する                                                                                                      |
| `pnpm masters:check`        | 生成物が付録と一致しているかを検査する（CI で実行）                                                                                                           |
| `pnpm texts:generate`       | 付録C から `lib/masters/data/texts/*.json`（表示文言マスタ）を再生成する                                                                                      |
| `pnpm texts:check`          | 文言マスタの生成物が付録C と一致しているかを検査する（CI で実行）                                                                                             |
| `pnpm fonts:generate`       | 類似分析の日本語の書体の CSS（`similarity-fonts.css`）を npm のパッケージから作り直す（版を上げたとき。一致の検査は `pnpm test`）                             |
| `pnpm check-env`            | `.env.local` と環境変数の検証（値は表示しない）                                                                                                               |
| `pnpm emulators`            | Firebase Emulator（Auth 9099、Firestore 8080、UI 4000）を起動する                                                                                             |
| `pnpm seed:local`           | Emulator にローカル用のデータを投入する（Emulator 以外には接続を拒否する）                                                                                    |
| `pnpm owner:create`         | 組織と初期オーナーを作成する（02 §9.6。実プロジェクトでは `firebase-ops` から実行する）                                                                       |
| `pnpm admin:set-role`       | 管理者の役割変更・利用停止と解除・削除・クレームとの同期（02 §9.9。実プロジェクトでは `firebase-ops` から実行する）。組織の停止の始まりと終わりも知らせる     |
| `pnpm m7:backfill`          | M7 で足した項目を、前からある文書に補う（`--dry-run` で件数だけを出す。実プロジェクトでは `firebase-ops` から実行する。08 §8.2）                              |
| `pnpm firebase:verify`      | 実プロジェクトに対する実装時確認（08 D08-33。`--confirm-project <ID>` が必要。通常は `firebase-ops` から。インデックスを消す前とあとにも）                    |
| `pnpm firestore:deploy`     | ルール・インデックスのデプロイ（通常は GitHub Actions の `firebase-deploy` を使う）                                                                           |

Firebase プロジェクトは `tekisei-kensa-697c4` の 1 つだけで運用します（10 K-13）。このプロジェクトに対する運用スクリプト（`owner:create`、`admin:set-role`、`firebase:verify`、`m7:backfill`）は、GitHub の Actions タブから `firebase-ops` ワークフローを手動実行して行います（10 K-12。`admin:set-role` の画面での動かし方は 02 §9.9.1）。ルール・インデックスのデプロイは `firebase-deploy` ワークフローです。「消す本数」の欄は、ふだんは空のまま動かします（定義に無いインデックスが本番にあっても、消えずに、ログに数が出ます）。使わなくなったインデックスを本番から消すときだけ、`main` で、その本数を入れて動かします（本番にあって定義に無い本数と違えば、消さずに止まります。やり方は 08 §8.2）。

主なディレクトリ:

- `lib/scoring/` — 採点エンジン（純関数。`scoreAnswers`、`compareWithPopulation`、類似分析の距離と類似度）。基本設計 03
- `lib/masters/` — 設問・配点・指標定義などのマスタ。`data/` は生成物（手で編集しない）
- `lib/presentation/` — 画面の規則と文言（表示用の丸めと色、レーダーの軸と座標、受験のステップと入力の規則、管理画面の各画面の表示の組み立て、受検者画面と管理画面の文言）
- `lib/utils/` — ブラウザから API を呼ぶ口（`respondent-api.ts`、`admin-api.ts`）と Firebase Auth の操作（`admin-auth.ts`）
- `lib/firebase/` — Firebase Admin SDK（サーバ専用）とクライアント SDK（Auth のみ）の初期化
- `lib/db/` — Firestore のデータアクセス層（文書型・書き込み前スキーマ・マッパー・リポジトリ）。基本設計 02
- `lib/auth/` — セッション Cookie、カスタムクレーム、受検者・招待・PDF のトークン、管理者アカウント操作
- `lib/ai/` — AI 解説（Claude API の provider とスタブ、付録D のプロンプト、出力スキーマ）。基本設計 07 §1〜§8
- `lib/pdf/` — PDF 生成（Chromium で印刷用ページ `/admin/results/{id}/print` を開いて A4 に印刷。用紙の定数・改ページの計算・ファイル名も）。基本設計 07 §9、11-5 §2.5
- `lib/services/` — API 共通処理（`handle()`、エラー、監査ログ、レート制限）と Route Handler の業務処理。基本設計 04
- `app/` — Next.js（App Router）。受検者画面 `app/(respondent)/exam/**`、受検者 API `app/api/v1/respondent/**`、認証 `/auth/*`、管理画面 `app/(admin)/admin/**`、管理者 API `app/api/v1/admin/**`
- `components/respondent/` — 受検者画面の部品（基本設計 05 §3）
- `components/admin/`・`components/charts/`・`components/ui/` — 管理画面の部品、グラフ（自作の SVG のレーダー。11-4、類似分析は 11-5）、汎用部品（基本設計 06）。`components/admin/result/similarity-fonts.css` は生成物（手で編集しない）
- `public/fonts/` — PDF 用の日本語フォント Noto Sans JP（SIL Open Font License。`OFL.txt` 同梱）。画面の書体は npm のパッケージ（`@fontsource/…`）で同梱する（01 §3.2）
- `public/images/` — 適性タイプ・資質・ソーシャルスタイル・立ち位置のイラスト（SVG。10 K-05 により実装者が作成。同名のファイルで差し替え可能）
- `firebase/` — Firebase の設定（`firebase.json`、ルール（全拒否）、インデックス）
- `tests/` — 単体（`unit/`）、Emulator 上の結合（`integration/`）、Playwright の E2E（`e2e/`）
- `scripts/` — マスタ・文言・書体の CSS の生成（`generate-masters`、`generate-texts`、`generate-similarity-fonts`）、環境変数の検証（`check-env`）、運用スクリプト（`create-owner`、`set-admin-role`、`verify-firebase`、`backfill-m7`）、Emulator 用のデータの投入（`seed-local`）
