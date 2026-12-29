# 基本設計 07 AI 解説・PDF 出力設計

| 項目 | 内容 |
|---|---|
| 文書名 | 適性検査システム 基本設計 07 AI 解説・PDF 出力設計 |
| 版 | 1.14 |
| 作成日 | 2026-09-17（1.1 版: 2026-09-21、1.2 版: 2026-09-21 最終点検、1.3 版: 2026-09-21 K-06（Supabase → Firebase）に伴う部分改版、1.4 版: 2026-09-21 Firebase 化後の分冊間整合（02・04 の 2.1 版に合わせた）、1.5 版: 2026-09-24 本番デプロイで判明した事項の反映、1.6 版: 2026-11-11 M7 の PR-7.8a（結果詳細の枠と上半分）で変わった描画完了の待ちの個数の注記（§9.6）、1.7 版: 2026-11-11 M7 の PR-7.8b（結果詳細の下半分と片付け）で変わった印刷用ページの注記（§0.2・§9.4〜§9.6・§12）、1.8 版: 2026-11-14 M7 の PR-7.9（AI 解説の 3 つのタブと採用向け。11-6）で変わった AI 解説の流れ・種類ごとの `max_tokens`・ログ・provider の形・状態と再試行・日次上限の廃止・保存と表示・費用・PR-7.12 までの PDF の AI 解説（§0.2・§1・§4.2・§4.8・§5.1・§5.3・§5.4・§6・§7・§8・§9.5・§10・§12）、1.9 版: 2026-11-19 M7 の PR-7.10（育成・定着の AI 解説。11-6）で変わったファイル構成・版とレジストリ（`approvedForProduction`）・種類ごとの版の環境変数と起動時の検証・育成・定着の差し込み・出力の型とスキーマ・スタブの育成・定着の出力・育成・定着の保存と表示（§0.2・§1・§2.2・§2.3・§3.2・§4.2・§5.1・§5.4・§7.1・§7.2・§10・§12）、1.10 版: 2026-12-04 M7 の PR-7.11a（経年比較のタブ・組み合わせ・1 年経過の帯。11-6・11-7）で変わった経年比較の状態遷移（手動の組み合わせが生成前に戻す）と表示（§6.2・§7.2）、1.11 版: 2026-12-09 M7 の PR-7.11b（経年比較の AI とレポート。11-6）で変わった経年比較の生成（版 `longitudinal-v1` と `AI_LONGITUDINAL_PROMPT_VERSION`、入力文と差し込み、出力のスキーマと型、provider とスタブ、状態遷移、保存の形と 3 項目、表示）と、11-6 §2.9 と今のコードに合わせた呼び出しの形（`messages.create`・`thinking` の `display`）の注記（§0.2・§1・§2.2・§2.3・§3.2・§4.2・§4.4・§4.8・§5.1・§5.3・§5.4・§6.2・§7・§8・§10・§12）、1.12 版: 2026-12-10 M7 の PR-7.12（PDF。11-5、11-6・11-7 の印刷の形）で変わった PDF の作り方（ダウンロードの画面・API・印刷トークンの `view`・印刷用ページ・A4 縦・余白 10mm・ヘッダーとフッターなし・幅 1200px・縮尺 0.598・画面の状態の写し・改ページ・字体と待ち合わせ・ファイル名）と、全画面の PDF の AI 解説（表示中のタブの 1 種類）（§0・§0.1・§0.2・§7.2・§9・§10〜§12）、1.13 版: 2026-12-21 M7 の PR-7.13a（管理画面の枠と利用停止。11-8）で変わった印刷用ページの書体（同梱の Inter で写る数字・英字と、Inter の読み込みの待ち合わせ）（§9.6・§9.7・§12）、1.14 版: 2026-12-29 管理画面の小さな直し（PR #44。11-8）で足した、印刷用ページが描けないときの画面（§9.4・§10）。§13） |
| 対象 | `lib/ai/`、`lib/pdf/`、印刷用ページ、`lib/services/ai-analysis.ts` / `pdf-export.ts` の 07 担当部分を実装する担当者。04（API）、06（管理者画面）、08（テスト）の担当者 |

## 0. 本書の位置づけ

本書は、共通定義（`docs/基本設計/00_共通定義.md`。以下「00」）§6 の分冊担当に従い、次の 2 つを確定するものです。

1. **AI 解説**（要件定義書 §6.6、§6.2 A-09、付録D）: 付録D のプロンプト全文を Claude API（Anthropic）でどう使うか、JSON 出力をどう強制するか、連携先を差し替えるための `lib/ai/` の provider インターフェース、生成のトリガー・状態管理・再試行・タイムアウト・Vercel の実行時間制限への対処、コストの見積もり方、`aiAnalyses` への保存と表示。
2. **PDF 出力**（要件定義書 §6.2 A-10、§9 出力、付録E §7）: A4 縦・結果詳細と同一レイアウト・2 モードの PDF を生成する方式の比較と推奨、グラフの取り込み方、印刷用ページ、認可、保存先（Cloud Storage for Firebase。本フェーズでは使わない）とダウンロード URL の有効期限。

他分冊との境界:

- 00 §3.6 の `AiAnalysisInput` / `AiAnalysisOutput` / `AiProvider` / `AiGenerationStatus` をそのまま使い、本書は**追加のみ**行います（名称変更は行いません）。
- `aiAnalyses` コレクションと `results` の AI 関連フィールド（`aiGenerationStatus`、`latestAiAnalysisId` ほか）のフィールド定義・検証スキーマ・書き込み手順は 02 分冊（00 §2.2）。本書はそこに「何を」書くかを定めます。
- `POST/GET /api/v1/admin/results/{resultId}/ai-analysis/{kind}`（1.8 版で種類ごとに。旧の種類なしの `…/ai-analysis` は M7 の PR-7.9 で消した）と `GET …/pdf` の API 契約、状態遷移の手順、監査ログ（日次上限は 1.8 版で廃止した。D07-26）、PDF 印刷トークン（`issuePdfToken` / `verifyPdfToken`）は 04 分冊（04 §5.9、§5.10、§7.1、§7.2）が定めています。本書はその契約の「provider 側」「`lib/pdf/` 側」を定め、04 から本書への依頼（`signal` の受け取り、印刷用ページのデータ取得と可視性再検証）に答えます。
- AI 解説の 7 ブロックの画面表示・免責表示・ポーリング、ダウンロード設定ダイアログ、`restricted` で非表示にする項目の一覧は 06 分冊（06 §3.5.9、§3.5.11、§9）。本書は 06 §9 の「07 への依頼」に答えます。1.8 版: AI 解説の画面表示（タブ・案内・生成中・失敗・採用向けの表示・読み直し）は 11-6 §2 が正で、06 §3.5.9 はその要約と参照になりました。1.12 版: ダウンロードのポップアップと作成中・失敗の表示、非表示の PDF で描かない項目、PDF の作り方と印刷用ページは 11-5 §2.4〜§2.6・§3.4〜§3.10 が正です（本書 §9 はその要約と参照）。
- 実行基盤（Node.js ランタイム、`maxDuration`、`puppeteer-core` + `@sparticuz/chromium` の候補、Cloud Storage for Firebase のバケットとルール、環境変数の管理）は 01 分冊。本書は 01 が「07 が最終判断」とした事項（PDF 方式の採否、Storage 保存の要否、モデル名の初期値）を確定します。
- テストの実装は 08 分冊。本書は §10 に観点だけを列挙します。

### 0.1 参照した要件

| 参照元 | 参照した内容 |
|---|---|
| 要件定義書 §6.2 A-09 | 「AI解説を表示」ボタンで生成・表示。生成済みなら保存済みを表示し、「AI解説を非表示」で閉じる（1.8 版: M7 で表示／非表示をやめ、AI 解説の領域の種類ごとの生成ボタンと、生成後の常時表示にした。11-6 の ai-05） |
| 要件定義書 §6.2 A-10 | 「ダウンロード」→ 設定選択（全画面／評価・合致度・リスクを非表示）→「ダウンロードを開始する」（1.12 版: M7 で「ダウンロード」→ ポップアップ「PDFでダウンロード」のカード 2 枚（「全画面ダウンロード」／「評価・組織との合致度・リスクを非表示にしてダウンロード」）→「ダウンロードする」に改めた。11-5 §2.4） |
| 要件定義書 §6.6 | ボタン押下で確定スコアをテンプレートに埋め込み LLM に送信し、JSON を受け取って 7 ブロックで表示。生成結果は保存し再表示時は再生成しない（生成前／生成中／生成完了）。使用モデル・API キーは既存から取得していない |
| 要件定義書 §8.4、§8.6 | 結果の AI 列（AI生成ステータス、AI生成文章、最新AI分析ID）、AI 分析（raw_json、model、prompt_version、分析種別、verdict 3 種、信頼係数） |
| 要件定義書 §9 | 個人情報保護（TLS、保存時の暗号化、アクセスログ、組織間分離）、出力（PDF: A4 縦、結果詳細と同一レイアウト、2 モード） |
| 要件定義書 §10 | 生成 AI（既存の応答フォーマットは Gemini 形式。API キー・モデル名は未取得）、PDF（SelectPDF 系プラグイン相当） |
| 要件定義書 §11 の 5 番 | 信頼係数の色は高いほど良い色（PDF でも同じ規則を使う） |
| 要件定義書 §12 | AI 連携のモデル名・生成パラメータ（maxOutputTokens=8192、thinkingConfig の存在のみ確認）、PDF の実際のレイアウト、負値のスライダー表示は未確認 |
| 付録D §1 | 入力（確定済みスコアと氏名・職業）、出力（厳密な JSON）、7 ブロック、生成状態、AI 分析レコードの項目、免責表示 |
| 付録D §2 | 出力 JSON スキーマ |
| 付録D §3 | プロンプト全文（system 指示、ユーザー入力テンプレート、`maxOutputTokens: 8192`、`thinkingLevel: high`） |
| 付録E §1〜§3 | レーダーチャートの軸順・設定値、ゲージ（PDF に同じ図を入れるため） |
| 付録E §7 | PDF ダウンロードの操作、既存実装（URL パラメータで結果ページを PDF 化）、新システムでの推奨方式（HTML→PDF 変換）（1.12 版: 付録E §7 は M7 の PR-7.12 で 11-5 §2.4・§2.5 の要約に改めた） |
| 付録C §7 | 数値表示の色分けルール（PDF のゲージ色に適用） |
| tests/fixtures/README.md | AI 生成文章と AI 分析へのリンクは除去済み（AI 出力の実例は検証用データに含まれない） |

### 0.2 決定事項との対応

| # | 決定事項 | 本書での対応 |
|---|---|---|
| 1 | Next.js（App Router、TypeScript）+ Firebase（Cloud Firestore、Firebase Authentication、Cloud Storage for Firebase）+ Vercel。グラフは ApexCharts（10 K-06） | AI 解説の保存先は Firestore の `aiAnalyses`（§7.1。Admin SDK 経由。00 §2.5）。PDF は Vercel の Node.js Function 上の Headless Chromium で、画面と同じ `react-apexcharts` の SVG をそのまま印刷する（§9）。本フェーズでは PDF を保存せず、保存する場合の保存先は Cloud Storage for Firebase（§9.11、D07-21）。1.7 版（M7 の PR-7.8b）: 印刷用ページは 11-4 の部品の印刷の形で描き、画面の状態は既定（育て方の第二候補は出さない、接し方のタイプ別の接し方はドライビングのタブの文 1 つ）で、ApexCharts は使わない。本項の改版は PR-7.12（11-5。10 K-26）。1.12 版（M7 の PR-7.12。11-5 §2.5。10 K-23・K-26）: 印刷用ページは、結果詳細と同じ部品（11-4 の結果詳細、11-6 の AI 解説の領域、11-7 の経年比較のタブの印刷の形。グラフは自作の SVG）を幅 1200px で、画面の状態（比較組織・たたみ方・並び・項目の説明・第二候補・接し方のタブ・AI 解説の表示中のタブ）のとおりに描き、Chromium が A4 縦・余白 10mm・縮尺 0.598・ヘッダーとフッターなしで印刷する（§9）。上の「画面と同じ `react-apexcharts` の SVG をそのまま印刷する」と、1.7 版の「画面の状態は既定」は当たらない |
| 2 | 既存不具合 10 件を修正 | 信頼係数の色は PDF でも緑系逆順（06 の色関数を印刷用ページで再利用。§9.5）。内部名は「感性開放型」に統一し、付録D プロンプトの転記部分だけ例外（§2.2） |
| 3 | 出題は Q1〜Q144 のみ | AI 入力は `ScoreResult`（採点済みの指標）だけを使い、回答そのものは送らない（§2.3） |
| 4 | 既存データは移行しない | AI 解説・PDF は新システムで生成された結果だけを対象にする。旧版ロジックの扱いは対象外 |
| 5 | AI 解説は Claude API（Anthropic）。差し替え可能な構造 | `AiProvider` インターフェース（00 §3.6）に `anthropic` と `stub` の 2 実装を持ち、`AI_PROVIDER` で切り替える（§5）。モデル ID・パラメータは skill「claude-api」に記載の仕様のみを根拠にする（§4）。1.8 版（M7 の PR-7.9）: AI 解説は 3 種類（採用向け・育成・定着・経年比較。11-6）になり、provider は種類を受け取る `generate(kind, …)` の形にした（PR-7.9 は採用向けだけを生成する）。1.9 版（M7 の PR-7.10）: 育成・定着も生成する（経年比較は PR-7.11b）。1.11 版（M7 の PR-7.11b）: 経年比較も生成する（3 種類とも。経年比較は、本番と Preview では依頼主の確認まで無効のまま） |
| 6 | 日本語のみ。管理画面は PC 幅 | プロンプト・出力・PDF はすべて日本語。PDF は A4 縦（§9.5）。印刷用ページは管理者画面の部品を再利用する |

### 0.3 本書で使う略記

- 「skill」= 本書執筆時に参照した Claude API リファレンス skill「claude-api」（モデル一覧の取得日 2026-06-24 と明記されたもの）。§4 のモデル ID・パラメータ・料金はすべてこの skill の記載を根拠にし、記憶で補っていません。
- 「D-xx」= 00 §8 の設計判断 ID。「D01-xx」「D02-xx」「D04-xx」「D06-xx」= 各分冊の ID。「D07-xx」= 本書 §12 の ID。

## 1. AI 解説の全体像

### 1.1 処理の流れ

```mermaid
sequenceDiagram
    participant B as ブラウザ（11-6 の AiArea・RecruitmentPanel）
    participant API as POST /api/v1/admin/results/{resultId}/ai-analysis/{kind}（04）
    participant S as lib/services/ai-analysis.ts（04 と共同）
    participant P as lib/ai/（本書）
    participant C as Claude API（Anthropic）
    participant DB as Firestore（results / aiAnalyses / auditLogs。Admin SDK）

    B->>API: 「採用向けAI解説を生成」
    API->>S: generateAi(ctx, resultId, kind, body)
    S->>DB: results・respondents 取得と organizationId 照合、表示上の役職、その種類の状態判定、generating へトランザクションで条件付き更新（04）
    S->>P: buildAiAnalysisInput({ respondentName, occupationCode, score })
    S->>P: getAiProvider().generate(kind, input, { model, promptVersion, signal })
    P->>P: プロンプト組み立て（§2）、zod スキーマ（§3）
    P->>C: messages.parse（system + user、output_config.format、cache_control）
    C-->>P: JSON（parsed_output）、usage、stop_reason
    P->>P: 検証（§3.4）。失敗は AiProviderError
    P-->>S: { output, rawText, model, analysisKind, usage, stopReason }
    S->>DB: aiAnalyses 文書を作成、results のその種類の項目を completed に更新（同一バッチ）、auditLogs
    S-->>API: AiKindResponse
    API-->>B: 200（採用向けの表示。11-6 §2.4.3）
```

- サービス（`lib/services/ai-analysis.ts`）が状態遷移・保存・監査ログを担い、`lib/ai/` は「入力を受け取って検証済み JSON を返す」ことだけを担います（04 §7.1「provider は生成のみ」）。
- 1.8 版（M7 の PR-7.9。11-6 §3.4・§3.5・§3.7）: AI 解説は 3 種類（`AiAnalysisKind`: `recruitment` 採用向け・`training` 育成・定着・`longitudinal` 経年比較）になり、API・状態（`results` の種類ごとの 4 項目）・provider は種類ごと。PR-7.9 では採用向けだけを生成し、育成・定着（`training-v1`）は PR-7.10、経年比較（`longitudinal-v1`）は PR-7.11b が足す（それまでは有効でない種類として API が 503 `AI_KIND_DISABLED`）。表示上の役職が責任者の受験の採用向け・育成・定着は 409 `AI_NOT_APPLICABLE`（K-21）。日次上限は廃止した（K-25。§6.4）。画面は結果詳細の AI 解説の領域（11-6 の `AiArea`。タブと種類ごとのパネル）で、旧の `AiAnalysisSection` は消した。
- 1.9 版（M7 の PR-7.10。11-6 §2.5・§2.7.2・§3.5）: 育成・定着（`training-v1`）を足した。要求の本文は 8 項目のコード（`{ "context": { … } }`）で、サービスが表示名にして user に入れる。成功の保存は `aiAnalyses`（`analysisKind: "training"`・`trainingContext`）と `results` の育成・定着の項目と `results.trainingContext` を同じバッチで書く。育成・定着は環境変数 `AI_TRAINING_PROMPT_VERSION` を設定したときだけ有効で、本番は依頼主の確認まで設定しない（§2.2）。経年比較は PR-7.11b まで有効でない種類のまま。
- 1.11 版（M7 の PR-7.11b。11-6 §2.6・§3.5・§3.7）: 経年比較（`longitudinal-v1`）を足した。要求の本文は前回の結果の ID（`{ "previousResultId": "…" }`）で、サービスが生成の前提（表示制限でない・前回がある・前回が画面に出したものと同じ・前回の受験日が今回より後でない）を確かめ、今回と前回の比べる値・今回の 8 項目・今回の育成・定着の一手から入力文（`buildLongitudinalUserText`。氏名を入れない）を作って `generate("longitudinal", { userText }, …)` を呼ぶ。成功の保存は `aiAnalyses`（`analysisKind: "longitudinal"`・`previousResultId`・`usedTrainingAction`・8 項目の写し。出力は配列の中の配列を包んだ保存の形。§7.1）と `results` の経年比較の項目を同じバッチで書く。経年比較は環境変数 `AI_LONGITUDINAL_PROMPT_VERSION` を設定したときだけ有効で、本番と Preview は依頼主の確認まで設定しない（§2.2）。上の図の `messages.parse`・`parsed_output` は、今は `messages.create` に同じ `format` を渡し、`parseAiOutputText` で検証する形（§4.2 の 1.11 版の注記）。
- `lib/ai/` は Firebase と Next.js に依存しません（`@anthropic-ai/sdk` と `zod` のみ。01）。`lib/scoring/` と `lib/masters/` から型と定義を import します（逆方向の import は禁止。01 §3.5 の `no-restricted-imports`）。

### 1.2 ファイル構成（`lib/ai/`）

```text
lib/ai/
├── kinds.ts                 # AiAnalysisKind・isAiAnalysisKind・AI_MAX_TOKENS（11-6 §3.7.1。1.8 版）
├── types.ts                 # 00 §3.6 の型 + 本書の追加型（§5.1。1.8 版で種類ごとの入力・出力）
├── errors.ts                # AiProviderError と AiFailureReason（§4.6）
├── schema.ts                # AiAnalysisOutput の zod スキーマと parseAiOutputText(kind, text)・parseStoredAiOutput(kind, output)・AI_OUTPUT_SCHEMAS（§3.2。08 の validate.ts はこのファイル。1.8 版で種類を受ける）
├── input.ts                 # buildAiAnalysisInput（04 §7.1 の契約）と埋め込み値の整形（§2.3）
├── prompts/
│   ├── index.ts             # PROMPT_REGISTRY: プロンプト版 → PromptDefinition（§2.2）。getPromptDefinitionForKind(kind, version)（種類の違う版は config_error。1.8 版）
│   ├── recruitment-v1.ts    # 付録D §3 の system 指示とユーザー入力テンプレート（§2.1）
│   ├── recruitment-v2.ts    # 付録D §5 のアイリスト向けのプロンプト（10 K-19。PR #13・#14）
│   ├── training-v1.ts       # 付録D §6 の育成・定着のプロンプト（11-6 別表A。1.9 版。本番は確認まで無効）。longitudinal-v1.ts は PR-7.11b（11-6）
│   └── longitudinal-v1.ts   # 付録D §7 の経年比較のプロンプト（11-6 別表B。1.11 版。本番は確認まで無効）と、入力文の組み立て buildLongitudinalUserText・一手の取り出し extractTrainingAction（11-6 §2.6.3・§2.6.8・§3.7.5）
├── prompt-builder.ts        # buildMessages(kind, input, promptVersion): { system, user }（§2.1。1.8 版で種類を受ける。1.9 版で採用向けと育成・定着。経年比較は PR-7.11b。1.11 版で経年比較も）
├── provider.ts              # getAiProvider(): AI_PROVIDER に応じた実装を返す（§5.2）
└── providers/
    ├── anthropic.ts         # AnthropicProvider（§5.3）
    └── stub.ts              # StubProvider（§5.4。ローカル・CI 用。01 D01-07）
```

## 2. プロンプト設計（付録D §3 の適用）

### 2.1 system と user の分割

付録D §3 の既存リクエストは Gemini 形式（`system_instruction` と `contents`）でした（要件定義書 §10）。Claude API の Messages API では `system`（システムプロンプト）と `messages[0]`（`role: "user"`）に 1 対 1 で対応させます。

| 付録D §3 の要素 | Claude API での位置 | 内容 |
|---|---|---|
| `system_instruction.parts[0].text`（「# あなたの役割」〜「# levers の出力形式（厳守）」） | `system`（`type: "text"` ブロック 1 個。`cache_control` 付き。§4.4） | 付録D §3 の全文をそのまま（§2.2 の 1 箇所の修正を除く） |
| `contents[0].parts[0].text`（「【氏名】〜【リスク】」のテンプレート） | `messages[0]`（`role: "user"`、`type: "text"`） | 山括弧の差し込み位置を `AiAnalysisInput` の値で置換したもの（§2.3） |
| `generationConfig.maxOutputTokens: 8192` | `max_tokens`（§4.2） | 値は skill の指針に従い見直す |
| `generationConfig.thinkingConfig.thinkingLevel: "high"` | `output_config.effort` と適応思考（§4.2） | 既存の「high」相当を `effort: "high"` に対応させる |

設計判断 D07-01: 付録D の system 指示に含まれる「出力は指定の JSON のみ」「コードフェンスを付けない」という指示は、§3 の構造化出力を使えば冗長になりますが、**削除しません**。理由: (1) 付録D 全文を初期値としてそのまま採用する方針（要件定義書 §6.6、00 §1.4）、(2) 将来 provider を差し替えて構造化出力が使えない場合にこの指示が JSON 化の最後の砦になる、(3) 指示があっても構造化出力の動作に害はない。

### 2.2 プロンプトの管理（版・レジストリ・転記ルール）

| 項目 | 内容 |
|---|---|
| 置き場所 | `lib/ai/prompts/recruitment-v1.ts`（付録D §3）と `lib/ai/prompts/recruitment-v2.ts`（付録D §5。アイリスト向け。10 K-19）に、system 指示全文とユーザー入力テンプレートを **文字列定数** として置く。Firestore には持たない（00 D-01 と同じ考え方。文言の変更はコード改版で行う） |
| 版の識別子 | 環境変数 `AI_PROMPT_VERSION`（00 §3.2）の値。初期値は `recruitment-v1`（設計判断 D07-02。`aiAnalyses.analysisKind` の値 `recruitment`（00 §2.2）に版番号を付けた形）。10 K-19（アイリスト向け）で `recruitment-v2`（付録D §5）を追加し、本番・`.env.example`・CI の値は `recruitment-v2` にしている（PR #13・#14）。`recruitment-v1` はレジストリに残す |
| レジストリ | `lib/ai/prompts/index.ts` の `PROMPT_REGISTRY: Readonly<Record<string, PromptDefinition>>`。起動時検証（01 §4.3 の env スキーマ）で `AI_PROMPT_VERSION` がレジストリに存在しなければ失敗させる（本書から 01 への依頼。§11） |
| 保存 | 生成に使った版を `aiAnalyses.promptVersion` に保存する（00 §2.2）。同じ結果に対して版が変わっても再生成はしない（要件定義書 §6.6「再表示時は再生成しない」） |
| 転記ルール | 付録D §3 の system 指示は **一字一句そのまま** 転記する。ただし次の 1 箇所だけ修正する（下記） |

付録D からの修正箇所（設計判断 D07-03。00 D-20 の判断を本書で確定）:

| 箇所 | 付録D の記載 | 本書での扱い | 理由 |
|---|---|---|---|
| 「# 適性タイプ」の辞書 | `コンタクター=人を活かす大組織のリーダー` | `コンダクター=人を活かす大組織のリーダー` に修正する | 推定: 既存プロンプトの誤記（00 §1.6）。ユーザー入力の【適性タイプ】には 00 §1.6 の短縮名「コンダクター」が入るため、辞書側が「コンタクター」のままだと該当タイプの受検者で辞書引きが失敗し得る。修正は 1 語のみで、他の文言には触れない |
| 「# 資質タイプ」の辞書 | `直感型／感性解放型（言語感覚）` | **そのまま残す** | 00 §1.4「付録D のプロンプト全文は初期値としてそのまま採用するため、プロンプト内の『感性解放型』表記はそのまま残す」。ユーザー入力には表示名（直感型など）のみを入れるため内部名の表記ゆれは AI 入力に現れない |
| 「# 資質タイプ（各0〜100 …）」 | 資質の範囲を 0〜100 と記載 | そのまま残す。値は 100 を超えても **そのまま渡す**（§2.3） | 実際の値域は 0〜約 150（付録B §4、00 §1.4。03 §5 の計算上の最大は 145）だが、既存プロンプトの記載を初期値として踏襲する。付録D は資質を「最高点=第一候補／2位=第二候補」の相対比較にしか使わず、絶対値の閾値判定が無いため、宣言範囲を超えた値が判定を狂わせる経路は無い（§2.3 補足）。依頼主確認事項（D07-04）。修正する場合は新しい版として追加する（`recruitment-v2` は 10 K-19 でアイリスト向けのプロンプト（付録D §5）に使っているため、別の版名にする） |

`PromptDefinition` の型:

```ts
// lib/ai/prompts/index.ts
export interface PromptDefinition {
  readonly version: string;          // "recruitment-v1"
  readonly analysisKind: string;     // "recruitment"（aiAnalyses.analysisKind）
  readonly system: string;           // 付録D §3 の system 指示全文（D07-03 の修正込み）
  readonly userTemplate: string;     // 付録D §3 のユーザー入力テンプレート（{{...}} 形式に置換済み。§2.3）
}

export const PROMPT_REGISTRY: Readonly<Record<string, PromptDefinition>> = {
  "recruitment-v1": RECRUITMENT_V1,
  "recruitment-v2": RECRUITMENT_V2,   // 付録D §5。アイリスト向け（10 K-19）
};

export function getPromptDefinition(version: string): PromptDefinition {
  const def = PROMPT_REGISTRY[version];
  if (!def) throw new AiProviderError("config_error", `unknown prompt version: ${version}`);
  return def;
}
```

1.9 版（M7 の PR-7.10。11-6 §2.7.1・§2.7.4・§3.7.2・§3.8）:

- `PromptDefinition` に `approvedForProduction`（真偽）を足した（上の写しの `analysisKind` の型は、PR-7.9 から `AiAnalysisKind`）。`recruitment-v1`・`recruitment-v2` は真、`training-v1`（`lib/ai/prompts/training-v1.ts`。付録D §6。11-6 別表A と一字一句同じ）は偽（依頼主の確認の前）。`PROMPT_VERSIONS` とレジストリに `training-v1` を足した（`longitudinal-v1` は PR-7.11b）。
- 版は種類ごとの環境変数で選ぶ: 採用向けは `AI_PROMPT_VERSION`（必須。今のまま）、育成・定着は `AI_TRAINING_PROMPT_VERSION`（任意。未設定・空なら育成・定着は無効）。起動時検証（01 §4.3 の `validateServerEnv`）は、設定されている版がレジストリにあること・その種類の版であること（`AI_TRAINING_PROMPT_VERSION=recruitment-v2` などは止める）と、`VERCEL_ENV` が `production` か `preview` なら `approvedForProduction` が真であることを確かめる。合わなければ、`serverEnv()` を呼ぶたびに起動時検証が失敗し、`serverEnv()` を使う要求（ログイン画面・管理画面と、受検者の登録・開始・回答の保存など）が 500 になる（デプロイは止まらない。01 §4.3）。本番・Preview は確認まで `AI_TRAINING_PROMPT_VERSION` を設定しない。確認の後は、10_決定記録に K 番号で記録し `approvedForProduction` を真にする PR の後に設定する（11-6 §2.7.4）。確認の前は、出た直しを同じ版に当ててよい（本番の分析が無いため）。
- `training-v1` の転記ルール: 参照元の育成・定着のプロンプトに 11-6 §2.7.2 の T-1〜T-11 を当てた全文（11-6 別表A）を、一字一句そのまま置く（参照元どおり残す 2 か所を含む。付録D §6）。参照元の原文と置き換えの表はコードに置かない。

1.11 版（M7 の PR-7.11b。11-6 §2.7.3・§2.7.4・§3.8）:

- `longitudinal-v1`（`lib/ai/prompts/longitudinal-v1.ts`。付録D §7）を `PROMPT_VERSIONS` とレジストリに足した。system は 11-6 別表B の §B.1 の囲みの中身を一字一句そのまま置き（125 行・7,768 字・末尾に改行 1 つ。付録D §7.1 と同じ。11-6 の M7-ai-07 で照らす）、user テンプレートは `{{prompt}}`（§2.3 の 1.11 版の注記）。`approvedForProduction` は偽（依頼主の確認の前）。
- 経年比較の版は `AI_LONGITUDINAL_PROMPT_VERSION`（任意。未設定・空なら経年比較は無効）。起動時検証は育成・定着と同じ（登録されていること・経年比較の版であること・本番と Preview では `approvedForProduction` が真であること。01 §4.3）。本番・Preview は確認まで設定しない。CI・E2E・結合テストは `longitudinal-v1` で有効にする（01 §6.2・§6.3）。

### 2.3 ユーザー入力テンプレートへの埋め込み規則

付録D §3 のテンプレートの山括弧部分を、`AiAnalysisInput`（00 §3.6: `respondentName`、`occupationLabel`、`result: ScoreResult`）から埋めます。テンプレートは実装上 `{{name}}` のような二重波括弧のプレースホルダに置き換えて保持し、`prompt-builder.ts` が置換します（山括弧のままだと値中の記号と衝突し得るため）。

03 §11 の引き渡し「AI 入力は `ScoreResult` の真値を渡し、パーセント表示の丸めは付録D の埋め込み位置で 07 が決める」に従い、整形規則を確定します（設計判断 D07-05）。

| プレースホルダ（付録D） | 取得元 | 整形規則 | 例 |
|---|---|---|---|
| `<氏名>` | `input.respondentName` | そのまま（前後の空白を除去） | 山田 太郎 |
| `<職種>` | `input.occupationLabel`（`lib/masters/occupations.ts` の表示名。00 §1.10） | そのまま | アイリスト、受付（10 K-19） |
| `<信頼係数>` | `result.reliability` | 四捨五入して整数（画面のゲージ表示と同じ。03 §9.2） | 89.71 → `90` |
| 16 尺度（`<協力性>` など 16 個） | `result.traits[TraitKey]` | 0.5 刻みの真値。整数なら小数を付けない（03 §9.2 `formatStep`） | 22.5 → `22.5`、27 → `27` |
| ソーシャルスタイル 4 値（`<SS_ドライビング>` など） | `result.socialStyles[SocialStyleKey]` | 0.25 刻みの真値。末尾の 0 を除く（最大 2 桁）。負値は 0（画面のレーダーと同じ。03 §8.4） | 28.75 → `28.75`、−1.5 → `0` |
| 資質 4 値（`<資質_直感型>` など） | `result.aptitudes[AptitudeKey]` | 1.25 刻みの真値。末尾の 0 を除く（最大 2 桁）。採点時に 0 以上にクランプ済み。**100 を超えてもそのまま渡す**（プロンプトの宣言「0〜100」の範囲外になるが、下記補足の理由で置換・圧縮しない。D07-04） | 122.5 → `122.5`、68.75 → `68.75` |
| `<適性タイプ>` | `result.aptitudeType` → `APTITUDE_TYPE_DEFINITIONS[].shortLabel`（00 §1.6 の短縮名） | 「タイプ」を除いた短縮名（プロンプトの辞書がその形のため） | `conductor` → `コンダクター` |
| 相性 5 軸（`<相性_適応する環境>` など） | `result.compatibility[CompatibilityKey]` | 整数の真値。**負値は 0** に置き換える（画面のスライダー表示（D-07、03 §8.4）と一致させ、プロンプトが宣言する 0〜100 の範囲を守る） | 83 → `83`、−7 → `0` |
| リスク 7 項目（`<リスク_不祥事>` など） | `result.risks[RiskKey]` | 2.5 刻みの真値。整数なら小数を付けない。**負値は 0**（付録B §5 の画面表示と一致） | 37.5 → `37.5`、−5 → `0` |

補足:

- プレースホルダの順序・ラベル（「コミュ起因の支障」「就業辞退」などの AI 入力ラベル）は付録D §3 のテンプレートどおりで、`RISK_DEFINITIONS[].aiLabel`（00 §3.5）と一致させます。テンプレート側はラベルを固定文字列として持ち、値だけを差し込みます。
- 負値を 0 に置き換える判断（D07-05）の理由: (1) 画面（相性スライダー・リスクゲージ）が負値を 0 として表示する（D-07、03 §8.4、付録B §5）ため、AI 解説が引用する数値と画面の数値を一致させる（AI 解説は「（意思決定15）」のように数値を引用する。付録D §3「cautions の書き方」）。(2) 付録D の system 指示 4 番に「0 と書かれていても『リスクなし』『能力ゼロ』とは解釈しない」とあり、0 は安全に扱われる。(3) 相性とリスクには付録D §3「判定基準」の **絶対閾値**（「意思決定が 20 未満」「ストレス耐性が 42 未満」「適応する業務が 25 未満」、リスク 4 項目の平均の区分）があり、負値をそのまま渡しても閾値判定の結果は 0 と同じで、置換による判定の変化は無い。依頼主が「負値をそのまま渡す」ことを望む場合は `formatCompatibilityForAi` の 1 関数を変えるだけで切り替えられるようにします。
- 資質の 100 超をそのまま渡す判断（D07-04 と対）の理由: (1) 画面も 122.5 のような真値を表示する（付録E §2 の実例 `[122.5, 132.5, 85, 37.5]`）ため、画面と AI 入力を一致させる。(2) 付録D は資質を「最高点=第一候補／2位=第二候補」の **相対比較** にしか使わず、絶対閾値が無いので、宣言範囲（0〜100）を超えた値が判定を変える経路が無い。(3) 100 に切り詰めると複数の型が 100 で同点になり、第一候補・第二候補の判別（相対比較そのもの）を壊す。負値の置換（相性・リスク）と 100 超の非置換（資質）は「画面の表示値と一致させ、付録D の判定基準を変えない」という同じ基準から出た判断です。プロンプトの宣言範囲の記載（0〜100）を実態（0〜約 150）に直すかどうかは D07-04 として依頼主に確認します。
- 16 タイプ得点・第一／第二候補・ソーシャルスタイル名は、付録D §3 のテンプレートに無いため渡しません（03 §8.4）。資質の候補は AI が 4 値から判断します（付録D「最高点=第一候補」）。
- 個人情報の扱い: AI に送る個人情報は氏名のみです（付録D §1 の仕様どおり）。電話番号・メールアドレスは送りません。氏名は `summary` に含まれて返るため、`aiAnalyses.output` と `aiAnalyses.rawText` は個人情報を含むデータとして扱います（02 の「個人情報の所在」に記載する）。
- 1.9 版（M7 の PR-7.10。11-6 §2.7.2・§2.7.5）: 育成・定着（`training-v1`）のテンプレートの差し込みは、採用向けと同じ 40 個（上の表と同じ規則）に、8 項目の表示名 `{{context.tenure}}`・`{{context.evaluation}}`・`{{context.expectedRole}}`・`{{context.recentState}}`・`{{context.relationship}}`・`{{context.wish}}`・`{{context.changeSinceJoining}}`・`{{context.concern}}`（`lib/masters/training-context.ts` の `trainingContextLabel`。11-6 §2.5.3）を足した 48 個。`placeholderValues(kind, input)` が種類ごとに作る（`buildMessages(kind, input, promptVersion)`。経年比較は PR-7.11b まで `config_error`）。8 項目はコードで受けて表示名にするので、AI に送る個人情報は採用向けと同じく氏名だけ。
- 1.11 版（M7 の PR-7.11b。11-6 §2.6.3・§2.7.3）: 経年比較（`longitudinal-v1`）の差し込みは `{{prompt}}` の 1 個だけで、値はサービスが `buildLongitudinalUserText`（`lib/ai/prompts/longitudinal-v1.ts`。日時・乱数を含めない純関数）で作った入力文（11-6 §2.6.3 の表の行。今回と前回の比べる値、今回と前回の職業の表示名、今回の 8 項目の表示名、今回の育成・定着の一手）。入力文に氏名は入れない。8 項目の表示名と一手の文は `sanitizeForPrompt`（11-6 §3.7.10）を通す。`placeholderValues("longitudinal", …)` は `prompt` だけを返す。

`buildAiAnalysisInput`（04 §7.1 の契約）と `buildMessages` の形:

```ts
// lib/ai/input.ts
import type { ScoreResult } from "@/lib/scoring/types";
import { getOccupationLabel } from "@/lib/masters/occupations";
import type { AiAnalysisInput } from "@/lib/ai/types";

export function buildAiAnalysisInput(args: {
  readonly respondentName: string;
  readonly occupationCode: number;
  readonly score: ScoreResult;
}): AiAnalysisInput {
  return {
    respondentName: args.respondentName.trim(),
    occupationLabel: getOccupationLabel(args.occupationCode),
    result: args.score,
  };
}

// lib/ai/prompt-builder.ts
export interface BuiltMessages {
  readonly system: string;   // PromptDefinition.system
  readonly user: string;     // テンプレートに値を埋めたもの
}
export function buildMessages(input: AiAnalysisInput, promptVersion: string): BuiltMessages;
```

`buildMessages` は純関数です（同じ入力で同じ文字列を返す。日時や乱数を含めない。§4.4 のキャッシュのため）。

### 2.4 ユーザー入力の例（03 §10.5 の T-06 回帰ベクトルを埋めたもの）

03 §10.5 の周期回答（T-06）の期待値を §2.3 の規則で埋めると、次のユーザー入力になります。08 のスナップショットテストの期待値として使えます（氏名・職種は仮の値）。

```text
【氏名】山田 太郎
【評価する職種】アイリスト（アシスタント・見習い）
【信頼係数】79%

【性格特性｜0〜30, 15=平均】
コミュニケーション力:17 協力性:15 適応力:13.5 優劣性:14 謙虚さ:13 反省力:14.5 規則遵守力:18.5 こだわり:13 感情の豊かさ:13.5 敏感さ:16 自己肯定感:15.5 革新的思考:13.5 行動力:15.5 前向きさ:16 リーダーシップ:16 発想力:13

【ソーシャルスタイル｜0〜30, 最高点が主軸】
ドライビング:4.75 エクスプレッシブ:3.75 エミアブル:4 アナリティカル:3.25

【資質｜0〜100, 最高=第一候補/2位=第二候補】
直感型:13.75 柔軟型:7.5 目標達成型:22.5 専門追求型:12.5

【適性タイプ】パイオニア

【組織との相性｜0〜100】
適応する環境:0 適応する業務:0 思考の傾向:11 意思決定:0 ストレス耐性:0

【リスク｜0〜100, 高いほど危険】
不祥事:27.5 苦情:47.5 メンタル不服:30 不注意ミス:57.5 退職トラブル:42.5 コミュ起因の支障:52.5 就業辞退:42.5
```

- 信頼係数 78.685 → `79`、相性の −3・−13・−7 → `0`、優劣性は計算値 14 のまま（要件定義書 §11 の 1 番）。

## 3. 構造化出力（JSON 出力の強制）

### 3.1 方式の比較と採用

| 方式 | 仕組み | 長所 | 短所 | 採否 |
|---|---|---|---|---|
| A. 構造化出力（`output_config.format`） | リクエストに JSON スキーマを渡し、応答テキストがスキーマに従うことを API が保証する。SDK の `client.messages.parse()` + `zodOutputFormat` で zod スキーマから生成し、応答を `parsed_output` として受け取る | skill が「推奨」と明記する方式。スキーマ準拠が API 側で保証され、コードフェンスや前置きが混入しない。適応思考・ストリーミング・Batches と併用可。`tool_choice` を使わないため、強制ツール呼び出しを受け付けないモデル（skill: Claude Fable 5.1）でも同じコードが動く | 対応モデルが限定される（skill: Claude Opus 5、Sonnet 5、Opus 4.8、Haiku 4.5、Fable 5/5.1 など）。スキーマ制約の一部（配列長、文字列長、数値範囲）は API 側で強制されず SDK がクライアント側で検証する。引用（citations）・prefill と併用不可（本設計では不要） | **採用**（設計判断 D07-06） |
| B. strict tool use（`strict: true` の tool 定義 + `tool_choice: {type: "tool"}`） | 「JSON を返すツール」を 1 つ定義し、`tool_use.input` としてスキーマ準拠の JSON を受け取る | スキーマ準拠が保証される。tool use を持つ provider なら広く使える | skill によると `tool_choice` の `any` / `tool` は Claude Fable 5.1 で 400 になるため、モデル変更時に書き換えが必要。応答が `tool_use` ブロックになり、`rawText` に保存する「生テキスト」が JSON 文字列化した `input` になる | 代替経路として provider 実装内に残す（`ANTHROPIC_OUTPUT_MODE` のような環境変数は増やさず、コード定数で切り替える） |
| C. プロンプト指示のみ（付録D の「出力形式（厳守）」） | system 指示で JSON のみを返すよう求め、応答テキストを `JSON.parse` する | どの provider でも動く | 保証がない。コードフェンス混入・欠落キーが起こり得る（既存の方式） | 差し替え先の provider が A・B を持たない場合の最終手段。`schema.ts` の `parseAiOutputText()`（§3.2。コードフェンス・前置きの拒否 + zod 検証）を必ず通す |

- 依頼文では「tool use による構造化出力を推奨」とありますが、skill は `output_config.format`（構造化出力）を推奨・正典（canonical）としており、A は B と同じ保証をより単純なコードで得られ、かつモデル差し替えに強いため A を採用します（D07-06）。B は A が使えない環境向けの代替として provider 内に実装可能な形で残します。

### 3.2 zod スキーマ（`lib/ai/schema.ts`）

付録D §2 のスキーマと 00 §3.6 の `AiAnalysisOutput` に 1 対 1 で対応させます。キー名は付録D のまま（`sokusenryoku`、`teichaku_risk`、`sougou`、`levers`。00 §3.6「camelCase に変換しない」）。

```ts
// lib/ai/schema.ts
import { z } from "zod";
import type { AiAnalysisOutput } from "@/lib/ai/types";
import { AiProviderError } from "@/lib/ai/errors";

export const LEVER_LABELS = ["関わり方", "任せ方", "認め方", "伸ばし方"] as const;

// 余分なキーは拒否する（.strict()）。構造化出力（§3.1 A）が要求する additionalProperties: false と同じ制約を、
// 方式 C（テキスト解析）でも同じスキーマで課すため（08 U-10「余分なキー」の期待値）
export const AiAnalysisOutputSchema = z
  .object({
    summary: z.string().describe("3〜4文。冒頭で氏名を使う"),
    verdict: z.object({
      sokusenryoku: z.enum(["非常に高い", "高い", "中", "低い", "非常に低い"]),
      teichaku_risk: z.enum(["非常に低い", "低い", "中", "高い", "非常に高い"]),
      sougou: z.enum(["推奨", "条件付きで推奨", "要検討", "非推奨"]),
    }).strict(),
    strengths: z.array(z.string()).describe("このサロンで活きる強み。2〜4個"),   // 10 K-19 で「クリニック」→「サロン」
    cautions: z.array(z.string()).describe("採用前に見極めたい注意点。2〜4個（根拠スコア付き）"),
    questions: z.array(
      z.object({
        q: z.string().describe("面接質問文"),
        intent: z.string().describe("見極めたいこと"),
      }).strict(),
    ).describe("3〜5個"),
    retention: z.object({
      levers: z.array(
        z.object({
          label: z.enum(LEVER_LABELS),
          text: z.string(),
        }).strict(),
      ).describe("必ず「関わり方」「任せ方」「認め方」「伸ばし方」の4つ・この順"),
      sign: z.string().describe("離職に向かう最初のサイン"),
      action: z.string().describe("引き止めの一手"),
    }).strict(),
  })
  .strict()
  // 以下は API 側では強制されない制約（skill: 配列長・文字列長は非対応）。SDK がクライアント側で検証する
  .refine((v) => v.summary.trim().length > 0, { message: "summary is empty" })
  .refine((v) => v.strengths.length >= 1 && v.strengths.length <= 6, { message: "strengths length" })
  .refine((v) => v.cautions.length >= 1 && v.cautions.length <= 6, { message: "cautions length" })
  .refine((v) => v.questions.length >= 1 && v.questions.length <= 8, { message: "questions length" })
  .refine(
    (v) => v.retention.levers.length === 4 && v.retention.levers.every((l, i) => l.label === LEVER_LABELS[i]),
    { message: "levers must be the 4 labels in order" },
  );

export type AiAnalysisOutputParsed = z.infer<typeof AiAnalysisOutputSchema>;

/**
 * 方式 C（構造化出力を持たない provider。§3.1）と stub の不正 JSON モード（§5.4）が使う、応答テキストの検証関数。
 * 付録D §3「出力形式（厳守）」のとおり「先頭が { で始まり末尾が } で終わる純粋な JSON」だけを受理する。
 * 失敗はすべて AiProviderError("invalid_json")（§3.4 と同じ扱い）。
 * 08 U-10 の期待値（コードフェンス付きテキスト・先頭が { でないテキストを拒否）に対応する。
 */
export function parseAiOutputText(text: string): AiAnalysisOutput {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    // ```json … ``` のコードフェンス、前置き・後置きの文章はここで落ちる。テキストは例外メッセージに含めない（氏名が含まれ得る。§4.8）
    throw new AiProviderError("invalid_json", "response text is not a bare JSON object", null, false);
  }
  let json: unknown;
  try {
    json = JSON.parse(trimmed);
  } catch {
    throw new AiProviderError("invalid_json", "response text is not valid JSON", null, false);
  }
  const result = AiAnalysisOutputSchema.safeParse(json);
  if (!result.success) {
    throw new AiProviderError("invalid_json", `schema validation failed: ${result.error.issues.map((i) => i.path.join(".")).join(", ")}`, null, false);
  }
  return result.data;
}
```

- `AiAnalysisOutputParsed` は 00 §3.6 の `AiAnalysisOutput` と構造が一致します（`readonly` の有無だけが異なる）。provider は `AiAnalysisOutput` 型で返します。
- 設計判断 D07-07: 配列長の検証は付録D の「2〜4個」「3〜5個」より緩い上限（6・8）で **失敗扱いにせず受け入れ** ます。理由: 付録D の個数は文体の指示であり、1 個多い・少ないだけで生成失敗にして再生成コストを払うより、そのまま表示する方が利用者の利益になる。0 個と `levers` の順序違反だけは失敗にします（画面の 7 ブロックが成立しないため）。
- `describe()` の文言は付録D §2 の説明を転記したものです（スキーマの `description` としてモデルに渡ります）。
- ファイル名は `lib/ai/schema.ts` を正とします（08 §2.6 PR-5.1 と U-10 は 08 1.1 版で本書に合わせて改版済み。§11）。方式 A では `zodOutputFormat(AiAnalysisOutputSchema)` が、方式 C と stub では `parseAiOutputText()` が同じスキーマを使うため、スキーマの定義は 1 箇所です（08 D08-10「スキーマの二重管理を避ける」に対応）。
- 1.9 版（M7 の PR-7.10。11-6 §2.8.2）: 育成・定着の出力のスキーマ `TrainingAiOutputSchema`（各段 `.strict()`。`urgent.why`・`role.why` は空でない。配列の数は指示より緩い上限: `hypotheses` 1〜5・`actions` 1〜6・`have` 1〜5・`lack` 1〜6・`steps` 1〜6・`daily` 1〜8・`oneonone` 1〜5。D07-07 と同じ考え方）と `HYPOTHESIS_LEVELS` を足し、`AI_OUTPUT_SCHEMAS` に登録した（経年比較は PR-7.11b）。`parseAiOutputText(kind, …)`・`parseStoredAiOutput(kind, …)` は表を引くだけなので変わらない。
- 1.11 版（M7 の PR-7.11b。11-6 §2.8.3）: 経年比較の出力のスキーマ `LongitudinalAiOutputSchema` と `LONGITUDINAL_LABELS`・`LONGITUDINAL_MODES`・`READING_TYPES`（11-6 §2.8.3 のコードのとおり）を足し、`AI_OUTPUT_SCHEMAS` に登録した（3 種類がそろったので、経年比較の版とスキーマが無いための分岐は消した）。`readings[].follow` は文字の配列の配列で、`aiAnalyses.output` には包んだ保存の形で書き、読むときに戻してから `parseStoredAiOutput` で確かめる（§7.1）。構造化出力に送る形での列挙の扱いは 11-6 §6 の 6 の 1.4 版。

### 3.3 付録D §2 スキーマとの対応表

| 付録D §2 のキー | 型 | `AiAnalysisOutput`（00 §3.6） | 画面の 7 ブロック（06 §3.5.9。1.8 版: 画面の並びと見出しは 11-6 §2.4.3。判定チップが先頭） | `aiAnalyses` のフィールド（00 §2.2、02） |
|---|---|---|---|---|
| `summary` | string | `summary` | 1. この人物の要約 | `output.summary` |
| `verdict.sokusenryoku` | enum 5 値 | `verdict.sokusenryoku` | 2. 即戦力性 | `output.verdict.sokusenryoku`（map のまま。別フィールドへの抜粋はしない） |
| `verdict.teichaku_risk` | enum 5 値 | `verdict.teichaku_risk` | 2. 離職リスク | `output.verdict.teichaku_risk` |
| `verdict.sougou` | enum 4 値 | `verdict.sougou` | 2. 総合判定 | `output.verdict.sougou` |
| `strengths[]` | string[] | `strengths` | 3. このサロンで活きる強み（10 K-19） | `output.strengths` |
| `cautions[]` | string[] | `cautions` | 4. 採用前に見極めたい注意点 | `output.cautions` |
| `questions[].q` / `.intent` | object[] | `questions` | 5. 面接で深掘りすべき質問 | `output.questions` |
| `retention.levers[].label` / `.text` | object[]（4 固定） | `retention.levers` | 6. 接し方・育て方（関わり方／任せ方／認め方／伸ばし方） | `output.retention.levers` |
| `retention.sign` / `.action` | string | `retention.sign` / `retention.action` | 7. 辞めそうなサイン＆引き止めの一手 | `output.retention.sign` / `output.retention.action` |

- `aiAnalyses.output` は検証済み JSON を map としてそのまま保存します（付録D §2 のキーのまま。00 §2.2）。1.x 版の `raw_json` と `verdict_*` 列は、Firestore では map の入れ子をそのままクエリ・表示できるため 1.3 版で `output` に統合しました（判定 3 種を一覧で集計する要件は本フェーズに無い）。生テキストは `rawText` に別途保存します（§7.1）。

### 3.4 検証失敗の扱い

| 事象 | 判定方法 | `AiFailureReason`（§4.6） | サービスの扱い（04 §5.9 手順 7） |
|---|---|---|---|
| `parsed_output` が `null`（SDK の検証失敗） | `response.parsed_output === null` | `invalid_json` | `failed` + `results.aiGenerationError = "invalid_json"`、502 |
| `refine` の失敗（配列 0 個、`levers` の順序違反） | `AiAnalysisOutputSchema.safeParse` が失敗 | `invalid_json` | 同上 |
| `stop_reason === "max_tokens"` | 応答が途中で切れた | `truncated` | `failed`、502。`max_tokens` は §4.2 の値で十分大きいため、発生したら設定不備として監視対象 |
| `stop_reason === "refusal"` | 安全上の理由で拒否 | `refusal` | `failed`、502。`results.aiGenerationError = "refusal"`。再試行は利用者操作に委ねる（§6.4） |

- 検証に失敗した生テキストは `aiAnalyses` に保存しません（成功時のみ文書を作成する。02）。障害調査のため、サーバログに **生テキストは出さず**、失敗理由・`stop_reason`・`usage`・リクエスト ID だけを出します（氏名が含まれ得るため。§4.8）。

## 4. Claude API の呼び出し仕様

本節のモデル ID・パラメータ・料金は skill「claude-api」（モデル一覧の取得日 2026-06-24）の記載を根拠にしています。skill に無い事項は書いていません。実装時に SDK の版を固定したうえで、§4.2 の各パラメータが受理されることを最初の 1 回の呼び出しで確認してください（§10 の AI-01）。

### 4.1 モデル ID

| 項目 | 値 | 根拠 |
|---|---|---|
| 初期値（`AI_MODEL`） | `claude-opus-5` | skill の既定（「ALWAYS use `claude-opus-5` unless the user explicitly names a different model」）。日付サフィックスは付けない（skill: モデル ID は表の文字列で完結） |
| 選定理由 | 付録D のプロンプトは「判定基準」「数値引用の論理チェック」など多段の条件判断を要求し、既存は `thinkingLevel: high` を使っていた（付録D §3）。skill の「Which Surface」の分類では単一呼び出しの抽出・生成タスクで、Opus 系の判断力をそのまま使うのが既存相当の品質を得る最短経路 | 要件定義書 §6.6、付録D §3、skill |
| コスト重視の代替（依頼主判断。D07-08） | `claude-sonnet-5`（skill 表: 入力 $2.00 / 出力 $10.00 per 1M トークン。1M コンテキスト。構造化出力対応） | skill の表。既定を変えるのは依頼主の判断であり本書は変更しない（skill: 「Never downgrade for cost - that's the user's decision」） |
| 使わないモデル | `claude-fable-5-1`（skill: 明示的に求められた場合のみ。30 日データ保持の要件、価格が Opus より高い、`tool_choice` の `any`/`tool` が 400）。`claude-haiku-4-5`（200K コンテキスト、`budget_tokens` 方式の思考。skill の表） | skill |

- skill の料金表（Anthropic 第一者 API）: `claude-opus-5` 入力 $5.00 / 出力 $25.00 per 1M トークン、1M コンテキスト。§8 のコスト見積もりはこの値を使います。
- 実際に組織で利用できるモデルは `client.models.list()`（skill: Models API、beta 不要）で確認できます。実装時の疎通確認手順に含めます（§10 AI-01）。

### 4.2 リクエストパラメータ（`claude-opus-5`）

| パラメータ | 値 | 根拠（skill） |
|---|---|---|
| `model` | `AI_MODEL`（初期値 `claude-opus-5`） | §4.1 |
| `max_tokens` | `16000`（1.8 版から種類ごとの `AI_MAX_TOKENS[kind]`: 採用向け 16000・育成・定着 16000・経年比較 32000。K-25、11-6 §2.9） | skill「`max_tokens` defaults」: 非ストリーミングは約 16000 を既定にし、低くしすぎない。既存の 8192（付録D §3）より大きいが、出力 JSON は概算 1,500〜2,500 トークン（§8）で、上限は打ち切り防止のための余裕。ストリーミングは不要（応答は 1 個の JSON で、UI は完了を待つ方式。04 §7.1） |
| `system` | `[{ type: "text", text: PromptDefinition.system, cache_control: { type: "ephemeral" } }]` | §2.1、§4.4 |
| `messages` | `[{ role: "user", content: BuiltMessages.user }]` | §2.1 |
| `thinking` | `{ type: "adaptive" }`（省略時も同じ。明示する。1.11 版: 今は `{ type: "adaptive", display: "omitted" }`。下の 1.11 版の注記） | skill: Claude Opus 5 は思考が既定で有効（省略時は adaptive）。`budget_tokens` は 400 になるため使わない。`display` は指定しない（既定 `omitted`。思考内容を表示・保存しないため） |
| `output_config.effort` | `"high"` | skill: 既定 `high`（省略と同義）。既存の `thinkingLevel: high` に対応させて明示する。skill は「effort は最初の品質・コストのレバー」としているため、実測後に `medium` へ下げる余地を D07-09 として残す |
| `output_config.format` | `zodOutputFormat(AiAnalysisOutputSchema)`（1.8 版から種類のスキーマ `AI_OUTPUT_SCHEMAS[kind]` から種類ごとに 1 回だけ作って使い回す。PR-7.9 は採用向けだけ。1.9 版: 育成・定着の分（`TrainingAiOutputSchema`。11-6 §2.8.2）も作る。経年比較は PR-7.11b。1.11 版: 経年比較の分（`LongitudinalAiOutputSchema`。11-6 §2.8.3）も作り、3 種類ともモジュールを読み込むときに 1 回だけ作る） | §3.1 A |
| `temperature` / `top_p` / `top_k` | **送らない** | skill: Claude Opus 5 / Fable 5 / Opus 4.8 / 4.7 では削除済みで、送ると 400 |
| `tool_choice` / `tools` | 送らない（方式 A） | §3.1 |
| assistant prefill | 使わない | skill: 4.6 以降のモデルで 400 |
| `stream` | 使わない（`messages.parse` の非ストリーミング。1.11 版: 今は `messages.create` の非ストリーミング。下の 1.11 版の注記） | 上記 `max_tokens` の行 |
| リクエストオプション `timeout` | `240_000`（ミリ秒。TypeScript SDK はミリ秒） | skill「Client config」: `timeout` の単位は SDK により異なり TypeScript はミリ秒。04 D04-38 の 240 秒に合わせる |
| リクエストオプション `maxRetries` | `1` | skill: 既定 2（408/409/429/5xx と接続エラーを再試行）。タイムアウトも再試行対象で壁時計は `timeout × (maxRetries + 1)` に達し得るため、`maxDuration` 300 秒（01 §5.4）の内側に収めるよう 1 に下げる（§4.5） |
| リクエストオプション `signal` | サービスから渡される `AbortSignal`（04 §7.1 `GenerateOptions.signal`） | 04 D04-38 |

`client.messages.parse()` の呼び出し形（skill「Structured Outputs」の TypeScript 例に、上記のパラメータを当てはめたもの）:

```ts
// lib/ai/providers/anthropic.ts（抜粋）
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { AiAnalysisOutputSchema } from "@/lib/ai/schema";

const response = await client.messages.parse(
  {
    model: options.model,
    max_tokens: 16000, // 1.8 版: AI_MAX_TOKENS[kind]
    thinking: { type: "adaptive" },
    output_config: {
      effort: "high",
      format: zodOutputFormat(AiAnalysisOutputSchema),
    },
    system: [
      { type: "text", text: messages.system, cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: messages.user }],
  },
  { timeout: 240_000, maxRetries: 1, signal: options.signal },
);
```

- `client` は `new Anthropic({ apiKey })` で、`apiKey` は `serverEnv().ANTHROPIC_API_KEY`（01 §4.3 の `lib/utils/env.ts`。`AI_PROVIDER=anthropic` のとき存在することを起動時検証が保証する）をファクトリ（§5.2）が渡します（skill の「Client Initialization」）。サーバ専用の値で、`lib/ai/providers/anthropic.ts` と `lib/ai/provider.ts` 以外では参照しません（01 §3.2、01 §8.7）。`ANTHROPIC_API_KEY` には、ワークスペースに属する（workspace-scoped）API キーを使います。ワークスペースに属さないキーでは 400 `invalid_request_error`（「This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header ...」）になり、§4.6 の `invalid_request` として失敗します（2026-09-24。依頼主がワークスペースに属するキーを発行し直して解決）。
- `output_config` は `effort` と `format` を同じオブジェクトに入れます（skill: いずれも `output_config` の下）。
- リクエストオプションのうち `timeout` と `maxRetries` は skill の「Client config」に記載があります。`signal` は同じリクエストオプションに渡す想定ですが skill には記載がないため、実装時に SDK の型定義で確認し、無ければ `AbortSignal` の `abort` イベントで `timeout` を短縮する（`AbortSignal.timeout` と `Promise.race` を使わず、SDK の `timeout` を 240 秒に固定する）方式に倒します（§12 D07-10）。
- 1.11 版（M7 の PR-7.11b。11-6 §2.9 と今のコード（`lib/ai/providers/anthropic.ts`）に合わせた。上の表と写しは書いたときの形のまま）: 呼び方は `client.messages.create`（ストリームしない）に、上の表と同じ要求（`output_config.format` を含む）を送る形です。`messages.parse()` は応答の本文を解析し、失敗すると `stop_reason` を見る前に例外を投げるため（SDK 0.128 の実装）、§3.4 の判定の順（`refusal` → `max_tokens` → スキーマの検証）を守るように、`text` のブロックだけをつないだ文字列を `parseAiOutputText(kind, …)`（§3.2）で検証します（`parsed_output` は使わない。§1.1 の図・§3.4・§4.3 の `messages.parse`・`parsed_output` も、この形に読み替える。正規表現で抜き出すことはしない）。`thinking` は `{ type: "adaptive", display: "omitted" }`（思考の中身を表示・保存しないことを明示する）。`effort` は今のまま `high` を明示します（11-6 §2.9: 本番のモデルでは `effort` の既定が `medium` のため、いつも明示する。上の表の「既定 `high`」は `claude-opus-5` のときの記載）。`max_tokens` は `AI_MAX_TOKENS[kind]`（経年比較は 32000）、`format` は種類ごとに読み込みのときに 1 回だけ作ったもの、要求の設定は `timeout: 240000`・`maxRetries: 1`・`signal` のままです。要求ごとに `timeout` を渡すため、SDK の「大きな `max_tokens` にはストリームが要る」の確かめは働きません（11-6 §2.9）。経年比較の実機の時間・`usage`・32000 で途中で切れないか・スキーマが受け付けられるかは、承認の PR の H-12（M7-ai-45）で確かめます（11-6 §6 の 5・6）。

### 4.3 skill が警告する「古い書き方」を使わない

skill の「API Drift」と「Common Pitfalls」から、本設計に関係するものを列挙します。実装レビューのチェックリストとして使ってください。

| 使わない書き方 | 理由（skill） | 本設計での代わり |
|---|---|---|
| `thinking: { type: "enabled", budget_tokens: N }` | Claude Opus 5 では 400 | `thinking: { type: "adaptive" }` |
| `temperature`、`top_p`、`top_k` | Claude Opus 5 では 400 | 送らない |
| `output_format` パラメータ | 非推奨 | `output_config: { format }` |
| assistant メッセージの prefill（`{` で始めさせる） | 4.6 以降で 400 | 構造化出力 |
| `messages.create` の応答テキストを正規表現で JSON 抽出 | 保証がない | `messages.parse` の `parsed_output` |
| 応答の文字列一致でエラー判定 | 型付き例外がある | `Anthropic.RateLimitError` などの `instanceof`（§4.6） |
| ツール入力の文字列比較 | エスケープが変わり得る | 方式 B を使う場合も `tool_use.input` はオブジェクトとして扱う |
| `tiktoken` 等でのトークン数見積もり | Claude のトークナイザではない | `client.messages.countTokens`（§8.1） |

### 4.4 プロンプトキャッシュ

| 項目 | 内容 |
|---|---|
| 対象 | `system` ブロック（付録D の system 指示。約 6,700 文字）。ユーザー入力は受検者ごとに異なるためキャッシュしない |
| 指定 | `system[0].cache_control = { type: "ephemeral" }`（5 分 TTL）。skill「Prompt Caching」の明示ブレークポイント方式（「共有プレフィックス、可変サフィックス」の配置。トップレベルの自動キャッシュは可変のユーザー入力までキャッシュに書いてしまうため使わない） |
| 最小サイズ | skill: Claude Opus 5 の最小キャッシュ長は 512 トークン。system 指示はこれを大きく超える（§8.2 の概算 5,000〜7,000 トークン。実測は §8.1 の手順で置き換える）ためキャッシュ対象になる |
| 効果 | skill: キャッシュ読み取りは基本入力単価の約 0.1 倍、書き込みは 1.25 倍（5 分 TTL）。TTL は **キャッシュを書いた／読んだリクエストの開始時刻から** 数え、生成時間も TTL を消費する（skill「Choosing the TTL」: 4 分かかる生成の後は次の開始まで約 1 分しか残らない）。本設計は同期方式（§6.1、04 §5.9）で 1 件の完了を待ってから次を開始するため、命中する条件は「**前回の生成開始から 5 分以内に次の生成を開始した**」こと。生成が数十秒（§4.5）なら、同じ管理者が受検者の解説を続けて生成する場面で命中する。生成が散発的（開始間隔が 5 分超）なら毎回書き込みになり、system 入力分が約 25% 割増になる |
| 判断（D07-11） | 割増は system 入力分だけ（概算 $0.005〜0.01/回。§8）で小さく、まとめて生成する運用では system 入力分が 90% 減になるため、**5 分 TTL で有効にする**。1 時間 TTL（書き込み 2 倍）は初期値では採用しない（生成間隔が読めないため）。判断条件: §10 AI-02 で生成時間の実測（`elapsedMs`。§4.8）を取り、生成時間が長く（目安: 中央値が 2〜3 分以上）連続生成でも `cache_read_input_tokens` が 0 になる場合、または開始間隔が 5〜60 分に集中する運用が分かった場合は、1 時間 TTL（`cache_control: { type: "ephemeral", ttl: "1h" }`。skill）への切替を再検討する |
| キャッシュを壊さないための規則 | `PromptDefinition.system` は定数（日時・受検者 ID・乱数を含めない）。`buildMessages` は純関数（§2.3）。`tools` を使わない。モデルを変えるとキャッシュは別になる（skill: キャッシュはモデル単位） |
| 確認 | `response.usage.cache_read_input_tokens` / `cache_creation_input_tokens` をログに出し（§4.8）、連続生成時に read が 0 のままなら不変条件の破れを疑う（skill「Verifying Cache Hits」） |

- 1.11 版（M7 の PR-7.11b）: 経年比較も同じ指定です（system の 1 ブロックに `cache_control`。`longitudinal-v1` の system は 7,768 字）。経年比較のキャッシュの効き（`cacheReadInputTokens`）は、承認の PR の H-12 で見ます（11-6 §6 の 11）。

### 4.5 タイムアウトと実行時間の内訳

Vercel の Node.js Function は `maxDuration` を超えると打ち切られます（01 §5.4: AI 生成の Route Handler は 300 秒）。打ち切られると `results` が `generating` のまま残るため、04 §5.9 の滞留検知（10 分）で復旧しますが、可能な限り provider 側で先に失敗させて `failed` へ遷移させます（04 D04-38）。

| 段階 | 上限 | 備考 |
|---|---|---|
| サービスの前処理（`results` 文書の取得と `organizationId` 照合、状態判定、トランザクションによる条件付き更新） | 数秒 | 04 §5.9 手順 1〜4 |
| provider の 1 回の API 呼び出し | 240 秒（`timeout`） | skill: SDK のタイムアウトは再試行対象 |
| SDK の自動再試行 | 1 回（`maxRetries: 1`）。ただし `signal`（240 秒）が先に発火すれば再試行しない | `timeout × 2 = 480 秒` を `signal` の 240 秒で抑える。`signal` が使えない場合は `maxRetries: 0` にし、再試行は利用者の「再試行」ボタンに委ねる（D07-10） |
| 後処理（`aiAnalyses` の作成、`results` の更新、監査ログ） | 数秒 | |
| 合計 | 250 秒程度 | `maxDuration` 300 の内側 |

- 応答時間の目安: skill は Claude Opus 5 について具体的な秒数を示していません。付録D の出力（JSON 約 1,500〜2,500 トークン）と適応思考を含めると、数十秒に達し得ると見込みます。これは 01 §5.4 の見立て（既存が `maxOutputTokens=8192` と思考設定（`thinkingConfig`）を使っていたこと（要件定義書 §12）から「応答に数十秒以上かかり得る」とした推定）と整合します。要件定義書自体には応答時間の記載はありません（未確認（要件定義書 §12））。実測の中央値が 60 秒を超える場合は 04 §7.1 の基準に従い非同期化を検討します（§6.5）。

### 4.6 エラーの分類（`lib/ai/errors.ts`）

SDK の型付き例外を **具体的なものから順に** `instanceof` で判定し（skill「Error Handling」と `shared/error-codes.md`）、`AiProviderError` に変換してサービスへ返します。サービスは `reason` を `results.aiGenerationError`（フィールド名は 02 が確定）に保存し（04 §5.9 手順 7）、502 `AI_GENERATION_FAILED` の `details.reason` に載せます。

```ts
// lib/ai/errors.ts
export const AI_FAILURE_REASONS = [
  "provider_error",   // 5xx / 529 overloaded / 接続エラー（再試行で回復し得る）
  "rate_limited",     // 429
  "invalid_request",  // 400 / 404（モデル名の誤り、パラメータ不備。設定の問題）
  "auth_error",       // 401 / 403 / 402（API キー・権限・課金）
  "timeout",          // タイムアウト・AbortSignal
  "invalid_json",     // スキーマ検証失敗（§3.4）
  "truncated",        // stop_reason = max_tokens
  "refusal",          // stop_reason = refusal
  "config_error",     // プロンプト版・provider 名の不整合
] as const;
export type AiFailureReason = (typeof AI_FAILURE_REASONS)[number];

export class AiProviderError extends Error {
  constructor(
    public readonly reason: AiFailureReason,
    message: string,
    public readonly requestId: string | null = null,
    public readonly retryable: boolean = false,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}
```

SDK 例外との対応（skill `shared/error-codes.md` の TypeScript 列。`APIConnectionError` は TypeScript では `APIError` のサブクラスのため先に判定する）:

| SDK 例外（`Anthropic.*`） | HTTP | `reason` | `retryable` |
|---|---:|---|---|
| `RateLimitError` | 429 | `rate_limited` | true |
| `AuthenticationError`、`PermissionDeniedError` | 401、403 | `auth_error` | false |
| `APIError` かつ `error.status === 402`（`error.type === "billing_error"`。TypeScript SDK に 402 専用の例外クラスは無い（skill `shared/error-codes.md` の対応表）ため `status` / `type` で判定） | 402 | `auth_error`（課金停止。01 D01-15 の月額上限到達を含む） | **false**（skill: `billing_error` は Retryable: No。再試行で回復しないため、06 の「再試行」案内の対象外として `retryable: false` を返す） |
| `NotFoundError`、`BadRequestError`、`UnprocessableEntityError` | 404、400、422 | `invalid_request` | false |
| `InternalServerError` | 500 以上（529 overloaded を含む） | `provider_error` | true |
| `APIConnectionError`（タイムアウトを含む） | なし | `timeout`（`error.message` にタイムアウトの旨がある場合）／`provider_error` | true |
| その他の `APIError`（402 を除く） | 任意 | `provider_error` | true |
| `AbortSignal` による中断（`DOMException` の `AbortError`） | なし | `timeout` | true |

- `error.status` と `error.type`（skill: `"rate_limit_error"`、`"overloaded_error"`、`"billing_error"` など）をログに出します。メッセージ本文に個人情報は含まれない前提ですが、念のためユーザー入力（氏名）を含む文字列はログに連結しません。
- 04 §5.9 手順 7 の例（`provider_error`、`invalid_json`、`timeout`）はこの一覧の部分集合です。本書の一覧を正とし、02 の `results.aiGenerationError` には `reason` の文字列だけを保存します（自由文は保存しない）。

### 4.7 拒否（refusal）とサーバ側フォールバック

- skill は Claude Opus 5 / Fable 5.1 のコードで、サーバ側フォールバック（`fallbacks` パラメータ + beta ヘッダー）を既定で有効にすることを推奨しています。これは `client.beta.messages` 経由の呼び出しが前提です。
- 設計判断 D07-12: 本フェーズでは **採用しません**。理由: (1) 本設計は `client.messages.parse()`（非 beta）の構造化出力を使っており、beta 経路との併用可否が skill に記載されていない、(2) 入力は採点結果の数値と氏名・職種だけで、安全上の拒否が起きる可能性は低い、(3) 拒否は `failed`（`reason = refusal`）として記録し、利用者の「再試行」で回復できる。拒否が実運用で観測された場合に、skill の「Refusal Fallbacks」の手順で追加します（`betas: ["server-side-fallback-2026-06-01"]` + `fallbacks: [{ model: ... }]` の配列形、または `-2026-07-01` ヘッダー + `fallbacks: "default"`）。依頼主に方針を伝えます。

### 4.8 ログとメトリクス

サーバログ（Vercel Runtime Logs。01 §9）に、1 回の生成につき 1 行の JSON を出します。個人情報・生テキスト・API キーは含めません。

| 項目 | 取得元 |
|---|---|
| `resultId`、`organizationId`、`provider`、`model`、`promptVersion` | サービス |
| `kind`、`maxTokens`（1.8 版。種類と `AI_MAX_TOKENS[kind]`。11-6 §2.16） | サービス |
| `status`（`completed` / `failed`）、`reason`、`retryable` | provider の結果 |
| `detail`（失敗時のみ。`ai.generate` の warn、`status: failed`） | `AiProviderError` の message（例外クラス名・HTTP ステータス・`error.type` と、API のエラー本文の message 300 文字まで。PR #15） |
| `requestId` | SDK の応答ヘッダー（`request-id`。skill `error-codes.md` の例に `request_id` がある）。取得方法は SDK の `withResponse()` 等を実装時に確認 |
| `stopReason` | `response.stop_reason` |
| `inputTokens`、`outputTokens`、`cacheReadInputTokens`、`cacheCreationInputTokens` | `response.usage`（skill「Verifying Cache Hits」） |
| `elapsedMs` | 呼び出し前後の時刻差 |

- 監査ログ `result.ai_generate` の `details` に `inputTokens` / `outputTokens` を含めます（`auditLogs.details` は個人情報を含まない map。02 §3.8。04 §5.9 で `{ status, aiAnalysisId, inputTokens, outputTokens }` として確定済み。1.8 版で `kind` を足した: 成功は `{ status, kind, aiAnalysisId, inputTokens, outputTokens }`、失敗は `{ status, kind, reason }`）。月次のコスト集計に使えます。
- 1.8 版（11-6 §2.16）: 保存した出力が今のスキーマで読めないとき（生成済みなのに最新の分析の ID が無い・文書が無い・必須の項目が無い・参照が合わない・スキーマに合わない。11-6 §3.7.7）は、ログ `ai.output_unreadable`（warn）に `resultId`・`kind`・`aiAnalysisId`・`promptVersion` だけを出します（ID が無いときの `aiAnalysisId` は `null`、文書を読めない・合わないときの `promptVersion` は `null`）。記録の失敗のログ `ai.mark_failed_failed`・`ai.save_failed` にも `kind` を入れます。どのログにも氏名・プロンプトと入力の中身・出力の中身を出しません。
- 1.11 版（M7 の PR-7.11b。11-6 §2.16 の 1.4 版）: 経年比較の生成も `ai.generate` を 1 行出します（`kind: "longitudinal"`・`maxTokens: 32000`）。経年比較の生成の入力に使う育成・定着の分析が読めないときは `ai.output_unreadable`（`kind: "training"`）を出し、一手なしで続けます。どのログにも、氏名・入力文とプロンプトの中身・出力の中身・前回やほかの受験の ID を出しません。

## 5. provider インターフェース（`lib/ai/`）

### 5.1 型定義（`lib/ai/types.ts`）

00 §3.6 の型をそのまま置き、本書で必要な項目を **追加** します（`GenerateOptions` は 04 §7.1 の契約と同じ形）。1.8 版（M7 の PR-7.9）で、種類ごとの入力・出力（`AiInputByKind`・`AiOutputByKind`）と、種類を受け取る `generate(kind, …)` に改めました（11-6 §3.7.3 が正。下の写しの後の注記）。

```ts
// lib/ai/types.ts
import type { ScoreResult } from "@/lib/scoring/types";

/** 00 §3.6 と同一 */
export interface AiAnalysisInput {
  readonly respondentName: string;
  readonly occupationLabel: string;
  readonly result: ScoreResult;
}

/** 00 §3.6 と同一（付録D §2 のキーをそのまま） */
export interface AiAnalysisOutput {
  readonly summary: string;
  readonly verdict: {
    readonly sokusenryoku: "非常に高い" | "高い" | "中" | "低い" | "非常に低い";
    readonly teichaku_risk: "非常に低い" | "低い" | "中" | "高い" | "非常に高い";
    readonly sougou: "推奨" | "条件付きで推奨" | "要検討" | "非推奨";
  };
  readonly strengths: readonly string[];
  readonly cautions: readonly string[];
  readonly questions: ReadonlyArray<{ readonly q: string; readonly intent: string }>;
  readonly retention: {
    readonly levers: ReadonlyArray<{ readonly label: "関わり方" | "任せ方" | "認め方" | "伸ばし方"; readonly text: string }>;
    readonly sign: string;
    readonly action: string;
  };
}

export type AiGenerationStatus = "not_generated" | "generating" | "completed" | "failed";

/** 04 §7.1 の契約 */
export interface GenerateOptions {
  readonly model: string;          // AI_MODEL
  readonly promptVersion: string;  // AI_PROMPT_VERSION
  readonly signal: AbortSignal;    // 240 秒（04 D04-38）
}

/** 本書で追加: トークン使用量（コスト集計・キャッシュ確認用。§4.8） */
export interface AiUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadInputTokens: number;
  readonly cacheCreationInputTokens: number;
}

/** 本書で追加: generate() の戻り値（00 §3.6 の 3 項目に usage / stopReason / requestId を追加） */
export interface AiGenerateResult {
  readonly output: AiAnalysisOutput;   // 検証済み
  readonly rawText: string;            // aiAnalyses.rawText に保存する生テキスト（JSON 文字列）
  readonly model: string;              // 実際に応答したモデル（response.model）
  readonly promptVersion: string;      // 使ったプロンプト版
  readonly analysisKind: string;       // PromptDefinition.analysisKind（aiAnalyses.analysisKind）
  readonly usage: AiUsage | null;      // stub は null
  readonly stopReason: string | null;
  readonly requestId: string | null;
}

/** 00 §3.6 の AiProvider。generate の第 2 引数を GenerateOptions（signal 付き）に拡張 */
export interface AiProvider {
  readonly name: "anthropic" | "stub";   // aiAnalyses.provider に保存
  generate(input: AiAnalysisInput, options: GenerateOptions): Promise<AiGenerateResult>;
}
```

- 00 §3.6 の `generate()` の戻り値 `{ output, rawText, model }` は `AiGenerateResult` に含まれるため互換です。`options` は 00 の `{ model, promptVersion }` に `signal` を追加した形です（04 §7.1、D04-38）。
- 1.8 版（11-6 §3.7.3）: `AiProvider.generate<K extends AiAnalysisKind>(kind: K, input: AiInputByKind[K], options: GenerateOptions): Promise<AiGenerateResult<K>>`。`AiInputByKind` は採用向けが `AiAnalysisInput`、育成・定着が 8 項目を足した `TrainingAiInput`、経年比較が入力文だけの `LongitudinalAiInput`。`AiGenerateResult<K>` の `output` は `AiOutputByKind[K]`、`analysisKind` は `K`。PR-7.9 では育成・定着と経年比較の出力の型が `never`（スキーマと一緒に PR-7.10・PR-7.11b が入れ替える）で、provider は採用向け以外を `config_error` にします。
- 1.9 版（M7 の PR-7.10）: `AiOutputByKind.training` を `TrainingAiOutput`（11-6 §2.8.2 の `TrainingAiOutputSchema` と対応）にした。`TrainingAiInput` は `AiAnalysisInput` に `context: TrainingContext`（8 項目のコード）を足した形で、サービスが `{ ...buildAiAnalysisInput(…), context }` で組む。経年比較の出力の型は PR-7.11b まで `never`。
- 1.11 版（M7 の PR-7.11b。11-6 §2.8.3・§3.7.3）: `AiOutputByKind.longitudinal` を `LongitudinalAiOutput`（11-6 §2.8.3 の `LongitudinalAiOutputSchema` と 1 対 1）にした（`never` をやめた）。札・接し方・読みの種類の型 `LongitudinalLabel`・`LongitudinalMode`・`ReadingType` を足した。`LongitudinalAiInput` は入力文 `userText` だけ（00 §3.6）。
- 差し替え時の契約: 新しい provider は `AiProvider` を実装し、`name` のユニオンに値を追加し、`provider.ts` の分岐に加えるだけで済みます。プロンプト（§2）とスキーマ（§3.2）は provider 非依存なので共用します。構造化出力を持たない provider は §3.1 C（プロンプト指示のみ + zod 検証）で実装します。

### 5.2 ファクトリ（`lib/ai/provider.ts`）

```ts
// lib/ai/provider.ts
import { serverEnv } from "@/lib/utils/env";        // 01 §4.3 の唯一の環境変数読み出し口（process.env は直接読まない。01 §3.5 の Lint）
import type { AiProvider } from "@/lib/ai/types";
import { AiProviderError } from "@/lib/ai/errors";
import { createAnthropicProvider } from "@/lib/ai/providers/anthropic";
import { createStubProvider } from "@/lib/ai/providers/stub";

let cached: AiProvider | null = null;

export function getAiProvider(): AiProvider {
  if (cached) return cached;
  const env = serverEnv();
  switch (env.AI_PROVIDER) {
    case "anthropic": {
      // 01 §4.3 の serverEnv() は AI_PROVIDER=anthropic のとき ANTHROPIC_API_KEY の存在を保証するが、
      // 型は string | undefined のまま。非 null 断言（!）は使わず（04 §2.10 の no-non-null-assertion）、型を絞る
      const apiKey = env.ANTHROPIC_API_KEY;
      if (!apiKey) throw new AiProviderError("config_error", "ANTHROPIC_API_KEY is not set");
      cached = createAnthropicProvider({ apiKey });
      break;
    }
    case "stub":
      cached = createStubProvider();
      break;
  }
  return cached;
}

/** テスト用: 差し替えと解除 */
export function setAiProviderForTest(provider: AiProvider | null): void {
  cached = provider;
}
```

### 5.3 Anthropic 実装（`lib/ai/providers/anthropic.ts`）

```ts
// lib/ai/providers/anthropic.ts
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { AiGenerateResult, AiProvider, AiAnalysisInput, GenerateOptions } from "@/lib/ai/types";
import { AiAnalysisOutputSchema } from "@/lib/ai/schema";
import { buildMessages } from "@/lib/ai/prompt-builder";
import { getPromptDefinition } from "@/lib/ai/prompts";
import { AiProviderError } from "@/lib/ai/errors";

const MAX_TOKENS = 16000;             // §4.2（1.8 版で AI_MAX_TOKENS[kind] に。下の注記）
const REQUEST_TIMEOUT_MS = 240_000;   // §4.2（04 D04-38）
const MAX_RETRIES = 1;                // §4.2

export function createAnthropicProvider(config: { readonly apiKey: string }): AiProvider {
  const client = new Anthropic({ apiKey: config.apiKey });

  return {
    name: "anthropic",
    async generate(input: AiAnalysisInput, options: GenerateOptions): Promise<AiGenerateResult> {
      const prompt = getPromptDefinition(options.promptVersion);
      const messages = buildMessages(input, options.promptVersion);
      const startedAt = Date.now();

      let response: Awaited<ReturnType<typeof client.messages.parse>>;
      try {
        response = await client.messages.parse(
          {
            model: options.model,
            max_tokens: MAX_TOKENS,
            thinking: { type: "adaptive" },
            output_config: { effort: "high", format: zodOutputFormat(AiAnalysisOutputSchema) },
            system: [{ type: "text", text: messages.system, cache_control: { type: "ephemeral" } }],
            messages: [{ role: "user", content: messages.user }],
          },
          { timeout: REQUEST_TIMEOUT_MS, maxRetries: MAX_RETRIES, signal: options.signal },
        );
      } catch (error) {
        throw toAiProviderError(error);   // §4.6 の対応表。instanceof を具体的な順に判定
      }

      if (response.stop_reason === "refusal") {
        throw new AiProviderError("refusal", "model refused", null, false);
      }
      if (response.stop_reason === "max_tokens") {
        throw new AiProviderError("truncated", "max_tokens reached", null, false);
      }
      const parsed = response.parsed_output;
      if (parsed === null || parsed === undefined) {
        throw new AiProviderError("invalid_json", "schema validation failed", null, false);
      }
      const rawText = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");

      return {
        output: parsed,
        rawText,
        model: response.model,
        promptVersion: prompt.version,
        analysisKind: prompt.analysisKind,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          cacheReadInputTokens: response.usage.cache_read_input_tokens ?? 0,
          cacheCreationInputTokens: response.usage.cache_creation_input_tokens ?? 0,
        },
        stopReason: response.stop_reason,
        requestId: null,   // 取得方法は実装時に SDK で確認（§4.8）
        // elapsedMs = Date.now() - startedAt はログにのみ出す（§4.8）
      };
    },
  };
}
```

- `response.content` は判別共用体で、`type` で絞り込んでから `text` を読みます（skill「Basic Message Request」）。思考ブロック（`type: "thinking"`）は無視します（既定 `display: "omitted"` で本文は空）。
- `toAiProviderError` の判定順: `Anthropic.RateLimitError` → `AuthenticationError` → `PermissionDeniedError` → `NotFoundError` → `BadRequestError` → `UnprocessableEntityError` → `InternalServerError` → `APIConnectionError` → `APIError` かつ（`error.status === 402` または `error.type === "billing_error"`）を `auth_error`（`retryable: false`）→ その他の `APIError` → `AbortError` → その他（§4.6 の表）。402 の判定は `APIConnectionError` より後・汎用の `APIError` より前に置きます（TypeScript SDK では `APIConnectionError` も `APIError` のサブクラスのため）。
- 1.11 版（M7 の PR-7.11b。11-6 §2.9・§3.7.3 の 1.4 版）: 上の写しは書いたときの形です。今のコードは `generate(kind, input, options)` で、種類の版を `getPromptDefinitionForKind(kind, version)` で引き（種類の違う版・登録されていない版は API を呼ばずに `config_error`）、`client.messages.create` に `max_tokens: AI_MAX_TOKENS[kind]`、`thinking: { type: "adaptive", display: "omitted" }`、`output_config: { effort: "high", format }`（`format` は種類ごとにモジュールを読み込むときに 1 回だけ作ったもの）を送ります。`stop_reason` が `refusal` なら `refusal`、`max_tokens` なら `truncated` にした後で、`text` のブロックだけをつないだ文字列を `parseAiOutputText(kind, …)` で検証し（`parsed_output` は使わない。§4.2 の 1.11 版の注記）、`requestId` は応答の `_request_id` です。経年比較も同じ形で生成します（経年比較の版とスキーマが無いための `config_error` の分岐は消した）。

### 5.4 スタブ実装（`lib/ai/providers/stub.ts`。01 D01-07）

| 項目 | 内容 |
|---|---|
| 用途 | `ANTHROPIC_API_KEY` を持たない開発者のローカル、CI の結合・E2E テスト（01 §6.2 は `AI_PROVIDER: stub`）。本番では起動時検証で拒否（01 §4.3） |
| 種類（1.8 版） | `generate(kind, …)`。PR-7.9 は採用向けだけを返し、育成・定着と経年比較は `AiProviderError("config_error")`（スタブの出力は PR-7.10・PR-7.11b。11-6 §3.7.3）。種類の違う版も実 provider と同じく `config_error`。1.9 版: 育成・定着も返す（経年比較だけ `config_error`。PR-7.11b）。1.11 版: 経年比較も返す（3 種類とも） |
| 育成・定着の出力（1.9 版。11-6 §3.7.3 の 1.2 版） | `verdict` は 8 項目と離職リスクの 4 項目の平均から決める（`risk` は付録D §6 の判定基準の離職リスクの (a)（平均の区分）と (b)（現場のサインの数）の高い方、`match` は現在の評価から、`support` は役割ギャップだけを数える）。ほかは固定の文（「（スタブ）…」。氏名を入れない）で、表示の条件を確かめられるように空の値と空でない値の両方を入れる。同じ入力で同じ出力。不正 JSON モード（D07-24）・`failWith`・`delayMs` は育成・定着にも効く |
| 経年比較の出力（1.11 版。11-6 §3.7.3 の 1.4 版） | 同じ入力で同じ出力。固定の文は「（スタブ）」で始め、氏名と実在の人の文を入れない（本人は `headline` と `top.say` の「{氏名}さん」）。`ev` は、入力文の【前回→今回のスコア】の行より後で「■」で始まらない最初の 3 行の、「（」の前までを「／」でつないだもので、3 つの `readings` に同じ `ev` を入れる。表示の条件を確かめられるように、空の値と空でない値の両方を入れる（`readings` は a・b・c、`levers` は 2 つ、`checks` は 3 つ、`top.ref` は入力文に育成・定着の一手の行があるときだけ空でない）。不正 JSON モード（D07-24）は経年比較に当てない（入力に氏名が無い）。`failWith`・`delayMs`・中止は経年比較にも効く |
| 出力 | `AiAnalysisOutput` の固定値を、入力から決定的に組み立てる（`summary` の冒頭に `respondentName`、`cautions` の 1 件目に `result.risks` の最大項目名と値を入れる）。判定 3 種は付録D §3 の「判定基準」を簡略化した決定的な規則で決める（例: リスク 4 項目の平均で `teichaku_risk`、`sougou` は `要検討` 固定）。同じ入力で同じ出力になること |
| 遅延 | 既定 500 ms（`createStubProvider({ delayMs })` で変更可）。06 の「生成中」表示の確認用 |
| 失敗の再現（単体テスト用） | `createStubProvider({ failWith: "timeout" })` のように `AiFailureReason` を渡すと、その理由の `AiProviderError` を投げる。テストコードからのみ使い、環境変数では切り替えない（環境変数を増やさない） |
| 不正 JSON モード（結合・E2E 用。設計判断 D07-24） | `getAiProvider()` 経由（`AI_PROVIDER=stub`）でも再現できるように、08 D08-22 の提案を採用する: `input.respondentName`（`trim` 後）が **`__INVALID_JSON__`** のとき、stub は付録D の「出力形式」に違反するテキスト（コードフェンス付き。例: `` ```json\n{"summary": …}\n``` ``）を組み立て、それを `parseAiOutputText()`（§3.2）に通す。同関数が `AiProviderError("invalid_json")` を投げるため、サービスは `failed` + `results.aiGenerationError = "invalid_json"` になる（08 I-43 の期待値）。判定は決定的で、環境変数を増やさない。実 provider（`anthropic`）にはこの特殊値の分岐を **置かない**（本番の受検者名がこの文字列になることは想定しないが、万一の場合も通常どおり生成される） |
| 戻り値 | `model: options.model`（`AI_MODEL` の値。`"stub"` 固定にしない。`aiAnalyses.model` のスキーマ検証（1〜100 文字。02）に収まる。08 U-12 の期待値）、`usage: null`、`stopReason: "end_turn"`、`rawText` は出力の `JSON.stringify` |

## 6. 生成のトリガー・状態管理・再試行

### 6.1 トリガー

- 管理者が結果詳細の生成ボタン（1.8 版から AI 解説の領域の種類ごとの「採用向けAI解説を生成」など。11-6 §2.3.2。旧の「AI解説を表示」は無くなった）を押したときだけ生成します（要件定義書 §6.2 A-09、§6.6）。受検者の送信時には生成しません（受検者に結果を見せない設計（要件定義書 §4）と、生成コストを閲覧された結果だけに限るため。設計判断 D07-13）。
- 同じ結果・同じ種類に対する 2 回目以降の要求は保存済みを返し、再生成しません（要件定義書 §6.6。04 §5.9 手順 4。1.8 版: 保存した出力が今のスキーマで読めないときだけ作り直す。11-6 §2.3.4）。プロンプト版やモデルを変えた後も同様です。管理者が意図的に再生成する機能は既存に無く、本フェーズでも作りません（D07-14。必要なら 04 に `POST …/ai-analysis/{kind}?force=true` を owner 限定で追加する）。

### 6.2 状態遷移（04 §5.9 の再掲と provider 側の責任）

1.8 版（M7 の PR-7.9）: 状態は種類ごとに `results` の 4 項目で持ちます（採用向けは下の図の `aiGenerationStatus` ほか、育成・定着と経年比較は 11-6 §3.1）。ある種類の遷移は、ほかの種類の項目を変えません。

1.10 版（M7 の PR-7.11a。11-7 §3.2・§3.5.3）: 経年比較だけ、手動の組み合わせ（02 の `linkPreviousResult()`。04 §5.14）が、新しい側の受験の状態が `failed` か滞留した `generating`（開始から 10 分以上）なら、前回を変えるのと同じトランザクションで `not_generated` に戻します（開始日時と理由も `null`。`latestLongitudinalAiAnalysisId` は書かない）。状態が `generating`（10 分未満）か `completed` の受験の前回は変えません（409。11-6 §3.3 の I-ai-3）。経年比較の生成（`not_generated` → `generating`）は PR-7.11b まで 503 のままです。

1.11 版（M7 の PR-7.11b。11-6 §3.5・§3.7.9 の 1.4 版）: 経年比較も下の図のとおりに遷移します。生成を始める前に、サービスが前提（表示制限・前回なし・前回の ID・受験日の前後）を確かめ（04 §5.9 の 2.12 版）、生成の開始のトランザクション（`markAiGenerationStarted` の `expectedPreviousResultId`）が `results.previousResultId` との一致を確かめます（違えば 409 `LONGITUDINAL_PAIR_CHANGED` で、何も書かない。11-6 §3.3 の I-ai-4）。生成中・生成済みのあいだは、手動の組み合わせが前回を変えません（上の 1.10 版の注記。I-ai-3）。表示制限の応答と、オーナーでない管理者が見る、比べた前回が無効になった受験の応答は、状態を生成前の形で返します（保存値は変えない。11-6 §2.6.5 の 1.4 版）。

```mermaid
stateDiagram-v2
    [*] --> not_generated
    not_generated --> generating: POST（トランザクションで条件付き更新に成功）
    failed --> generating: POST（再試行）
    generating --> completed: AiGenerateResult を受領し aiAnalyses 作成 / results 更新（同一バッチ）に成功
    generating --> failed: AiProviderError（reason を results.aiGenerationError に保存）
    generating --> failed: 10 分滞留を次の POST/GET が検知（04 D04-34）
    completed --> completed: POST（保存済みを返す）
```

| 責任 | 担当 |
|---|---|
| 状態の判定・遷移・二重起動防止・監査ログ | サービス（04 §5.9 手順 1〜11）と 02 のリポジトリ関数（`markAiGenerationStarted({ resultId, viewer, kind, staleAfterMs })`・`saveAiAnalysis()`・`markAiGenerationFailed()`。いずれも 1.8 版で `kind` を受ける。02 §8.6。日次上限と `countAiAnalysesSince()` の呼び出しは 1.8 版で無くなった）。滞留判定（10 分）は `staleAfterMs` として 04 が渡し、02 がトランザクション内で行う。1.11 版: 経年比較は、生成の前提で確かめた前回の ID を `expectedPreviousResultId` で渡し、02 がトランザクション内で `results.previousResultId` との一致を確かめる |
| プロンプト組み立て、API 呼び出し、検証、エラー分類 | provider（本書 §2〜§5） |
| `aiAnalyses` 文書の値の組み立て | 02 の `saveAiAnalysis({ resultId, viewer, generated: AiGenerateResult, reliability, meta })` が §7.1 の対応で写す（`organizationId`・`respondentId` は `results` 文書の値を使う。02 §10 I-7） |
| `failed` 時の `results.aiGenerationError`（その種類の理由の項目） | `AiProviderError.reason` の文字列（§4.6）。provider が投げた例外以外（Firestore の書き込みエラーなど）は `internal_error` とする（04 §5.9 手順 10 で確定） |

### 6.3 タイムアウトと Vercel の実行時間制限への対処

§4.5 の内訳のとおり、provider の 240 秒タイムアウト（`signal` と SDK `timeout`）を `maxDuration` 300 秒の内側で先に発火させます。打ち切られた場合の復旧は 04 §5.9 手順 6・7 の滞留検知（その種類の開始日時。採用向けは `results.aiGenerationStartedAt`。から 10 分。02 §3.5 で確定。GET で検知した場合も 02 の `markAiGenerationFailed()` により監査ログ `result.ai_generate`（`failed`、`timeout`）が残る）に依存します。ブラウザ側は 11-6 §2.3.5 の読み直し（`GET …/ai-analysis/{kind}`。3 秒間隔、最大 10 分。04 D04-34 の滞留判定と同じ）で状態を追います。

### 6.4 再試行の方針

| 層 | 再試行 | 根拠 |
|---|---|---|
| SDK（`maxRetries: 1`） | 408/409/429/5xx と接続エラーを 1 回だけ自動再試行（skill「Client config」） | 時間予算（§4.5） |
| provider | 追加の再試行はしない（`invalid_json` でも再生成しない） | 1 回の生成が数十秒〜数分になり得るため、自動再生成は `maxDuration` を超えるリスクが高い。`invalid_json` は構造化出力の採用でまれになる見込み |
| サービス・画面 | `failed` の種類は、失敗の枠（理由の文）の下の同じ生成ボタン（1.8 版。「再試行」のボタンは無くなった。11-6 §2.3.4）。利用者操作で `POST` を再送する | D-10、04 §5.9 |
| 日次上限 | 1.8 版で廃止した（K-25。D07-26）。回数の上限は無く、費用は Anthropic Console の利用上限で管理する（01 D01-15・D01-17）。02 Q14 のインデックスと `countAiAnalysesSince` は、`scripts/verify-firebase.ts` とインデックスの結合テストのため残る | 11-6 §2.10、04 §2.8 |

### 6.5 非同期化の判断基準（将来）

04 §7.1 のとおり、実測の生成時間の中央値が 60 秒を超える場合は非同期化します。その場合の本書側の変更点: (1) `POST` は `generating` へ遷移後すぐ 202 を返し、(2) 生成本体を Route Handler の応答後に続ける仕組み（Next.js の `after()` または Vercel の `waitUntil` 相当。01 の判断）で実行し、(3) provider の `signal` はその仕組みの上限に合わせる。`AiProvider` のインターフェースは変わりません。

## 7. 保存と表示

### 7.1 `aiAnalyses` への保存（00 §2.2 のフィールドとの対応）

| フィールド（00 §2.2。詳細は 02） | 値 | 取得元 |
|---|---|---|
| `organizationId`、`resultId`、`respondentId` | 対象結果の値（string の ID。`DocumentReference` は使わない。00 §2.1） | サービス |
| `analysisKind` | `AiGenerateResult.analysisKind`（生成した種類。PR-7.9 は `recruitment` だけ。1.8 版で `saveAiAnalysis` に渡す `kind` と違えば保存しない。1.9 版で `training` も。1.11 版で `longitudinal` も） | provider（`PromptDefinition`） |
| `trainingContext`・`previousResultId`・`usedTrainingAction`（1.9 版。02 §3.6、11-6 §3.2） | `trainingContext` は、育成・定着では生成の要求の 8 項目（検証したコード。11-6 §2.5.3）、ほかの種類では `null`。`previousResultId`・`usedTrainingAction` は経年比較の項目で、PR-7.11b まで `null`。1.11 版: 経年比較は、`previousResultId` に生成の前提で確かめた前回の結果の ID、`usedTrainingAction` に育成・定着の一手を入力に入れたか、`trainingContext` に今回の `results.trainingContext` の写し（無ければ `null`）を書く | サービス（要求の本文。1.11 版: 経年比較は前提で確かめた前回と今回の結果） |
| `provider` | `AiProvider.name`（`anthropic` / `stub`） | provider |
| `model` | `AiGenerateResult.model`（応答の `model`。`AI_MODEL` がエイリアスでも実際に応答したモデル名が入る） | provider |
| `promptVersion` | `AiGenerateResult.promptVersion` | provider |
| `output` | `AiGenerateResult.output`（検証済み。付録D §2 のキーのまま map で保存。`verdict` も map の入れ子で持ち、別フィールドへ抜粋しない。§3.3。1.11 版: 経年比較の `readings[].follow`（配列の中の配列）だけは、Firestore が持てないので `{ items: [...] }` に包んだ保存の形で書き、読むときに戻す。02 §3.6・§8.6、11-6 §3.2 の 1.4 版） | provider |
| `rawText` | `AiGenerateResult.rawText` | provider |
| `usage` | `AiGenerateResult.usage`（map。stub は `null`） | provider |
| `stopReason` | `AiGenerateResult.stopReason` | provider |
| `requestId` | `AiGenerateResult.requestId` | provider |
| `status` | `completed`（失敗時は文書を作らないため常に `completed`。00 §2.2 の `status` は将来の非同期化（§6.5）に備えたもの） | サービス |
| `reliability` | `input.result.reliability`（生成時点の真値。付録D §1、要件定義書 §8.6） | サービス |
| `generatedBy` | クレームの `uid`（ログイン中の管理者。00 §5）。02 §3.6 で同名に確定（04 2.0 版の `generatedByUid` は取り下げ） | サービス（`viewer.uid`） |
| `createdAt`、`updatedAt` | `FieldValue.serverTimestamp()`（00 §2.1 の監査フィールド。1.x 版の `generated_at` は `createdAt` に統合） | サービス |

- その種類の最新の分析の ID（採用向けは `results.latestAiAnalysisId`）を新しい文書の ID に向け、その種類の状態を `completed` にします（04 §5.9 手順 9。1.8 版）。`aiAnalyses` の作成と `results` の更新と監査ログ `result.ai_generate` は 02 の `saveAiAnalysis()` が同一バッチで行い、片方だけが残らないようにします（00 §2.2 の複数文書書き込みの方針。02 §8.6）。履歴は残りますが（00 §2.2「生成履歴」）、本フェーズでは再生成しないため 1 結果 1 文書です。1.9 版（M7 の PR-7.10）: 育成・定着の成功では、同じバッチで `results.trainingContext` に同じ 8 項目を書きます（02 I-ai-2。生成の開始と失敗では書かない。11-6 §3.5 の 12）。1.11 版（M7 の PR-7.11b）: 経年比較の成功では、`results` の経年比較の項目（状態・最新の分析の ID・理由）だけを書き、`results.trainingContext` と `results.previousResultId` は書きません（11-6 §3.5 の 12）。
- `aiAnalyses` は組織に属する文書のため `organizationId` を必ず持ち、読み取り時はサーバでクレームの `organizationId` と照合します（00 §2.1）。論理削除の対象外です（00 §2.2）。

### 7.2 表示

- 画面表示（1.8 版から 11-6 §2.1〜§2.4 の AI 解説の領域: タブ・生成前の案内・生成ボタン・生成中・失敗の枠・採用向けの表示（注意書き → 判定チップ → 要約 → 強み・注意点 → 質問 → 接し方 → 辞めそうなサイン → 末尾）、読み直し）は 11-6 と 06 §3.5.9 に従います。生成日時は出しません（ai-08）。判定チップは参照元の 4 色で塗り分けます（K-39 Q-28。06 D06-15 を改めた。値の文字は K-49 の色。11-6 §2.4.4）。
- PDF への掲載: `results.aiGenerationStatus == "completed"` **かつ `mode = full`** のときだけ掲載します（1.8 版から、PR-7.12 までは表示上の役職が責任者でない受験の採用向けの表示（11-6 §2.4.3）を、AI 解説の領域 `#ai` に置く。§9.5）。**`restricted` モードでは掲載しません**（設計判断 D07-15。06 §3.5.11 の提案「`restricted` でも掲載する（判定はリスク値ではないため）」は **不採用**）。理由: (1) 付録D §3「cautions の書き方（必須）」は「注意点には根拠スコアを必ず『（◯◯リスク◯◯）』のように添える」「最低 3 箇所は実際の数値を引用する」と **必須** で指示し、同 §3「リスク」節も「cautions と retention（特に sign・action）に、関連するリスクの数値を根拠として反映する」と指示しているため、AI 解説の本文にはリスク値が「引用され得る」のではなく **必ず引用される**。(2) `verdict.teichaku_risk`（離職リスク）はリスク値と特性から判断した判定であり、それ自体がリスクの印字になる。(3) したがって `restricted` の要件「評価・組織との合致度・リスクを非表示」（要件定義書 §6.2 A-10、付録E §7）を満たす PDF は AI 解説を含められない。依頼主が「`restricted` でも AI 解説を掲載する」と明示的に確認した場合に限り、`visibilityForMode()`（§9.5）の 1 行を `showAiAnalysis: aiCompleted` に戻して切り替えます（依頼主確認事項として §12 に残す）。1.12 版: 非表示の PDF に載せないことは、10 K-16・K-24 で決まりました（`visibilityForMode(mode)` は 1.12 版で生成の状態を受け取らない形にした。§9.5）。全画面の PDF の載せ方は下の 1.12 版のとおりです。
- 1.9 版（M7 の PR-7.10）: 育成・定着の表示（見出し帯・判定チップ 3 つ・4 つの節・末尾）は 11-6 §2.5.5 と 06 §3.5.9 に従います。PDF には PR-7.12 まで載せません（全画面の PDF の AI 解説は、育成・定着のタブを表示していても採用向けの表示だけ。11-6 §2.12 の 1.2 版）。
- 1.10 版（M7 の PR-7.11a）: 経年比較のタブは、11-7 の画面（ロック画面・専用リンク画面・組み合わせ画面・確認画面・新しい受験の案内）と表示制限（11-7 §2.3 の状態 1・7）を、11-7 §2 と 06 §3.5.9 に従って出します。確認画面の作成のボタンは PR-7.11b まで押せず（「この AI 解説は準備中です。」）、レポートの表示は PR-7.11b、PDF への掲載は PR-7.12 です（全画面の PDF の AI 解説は、経年比較のタブを表示していても採用向けの表示だけ）。
- 1.11 版（M7 の PR-7.11b）: 経年比較は、確認画面の作成のボタンで生成し、作成中のカードと経年比較レポートを、11-6 §2.6.4・§2.6.6・§2.6.7 と 06 §3.5.9 に従って出します（表示の前に「{氏名}」を今回の受検者の名字に置き換える。保存した出力は変えない）。本番と Preview では、依頼主の確認まで経年比較を無効のまま入れます（押せない作成のボタンと「この AI 解説は準備中です。」。11-6 §2.7.4）。PDF への掲載は PR-7.12 のままです（全画面の PDF の AI 解説は、経年比較のタブを表示していても採用向けの表示だけ）。
- 1.12 版（M7 の PR-7.12。11-5 §2.5.6、11-6 §2.12、11-7 §2.16）: 全画面の PDF には、画面の状態の表示中のタブ（`aiTab`。出せないタブなら画面と同じ規則で選び直す）の 1 種類を、生成前の案内・生成中・生成済み・失敗のどれでも、そのときのサーバの状態で、画面と同じ見た目の印刷の形で載せます（タブの行は画面と同じ出せるタブ。表示上の役職が責任者の受験は経年比較のタブだけで、採用向けと育成・定着の分析は読まない）。上の、`completed` かつ `mode = full` のときだけ掲載する形と、1.8 版〜1.11 版の、PR-7.12 まで全画面の PDF の AI 解説を採用向けの表示だけにする注記は当たりません（D07-15 の 1.12 版。10 K-24・K-26）。読むのは表示中のタブの種類の分だけで（11-6 §3.7.8 の 1.5 版の `loadPrintAiArea`）、経年比較のスコア比較の変化の小さい項目の表示（`aiKeinenFlat`）も写します。本番と Preview では育成・定着と経年比較の生成が無効のままなので、育成・定着のタブの PDF は案内・8 項目・押せない生成ボタンと「この AI 解説は準備中です。」、経年比較のタブの PDF は 11-7 の画面（ロック画面・確認画面など）になります（11 総論 5.4 の PR-7.12）。
- 免責表示（付録D §1）は PDF でも AI 解説の末尾に印字します。

## 8. コスト見積もり（概算）

本節の数値はすべて **概算** です。1.8 版（M7 の PR-7.9）: 11-6 §2.9 の概算（Claude Opus 5.5 の料金 入力 100 万トークンあたり $4・出力 $20 で、採用向け・育成・定着は 1 回およそ $0.1〜0.3、経年比較はおよそ $0.15〜0.4）を正とし、下の表は採用向けだけの初版の概算として残します。実際の値は H-12（M7-ai-45）で `usage` から確かめます（1.11 版: 経年比較を含む 3 種類の実際の値は、承認の PR の H-12 で確かめる。PR-7.11b では実機を呼んでいない。11 総論 8.4 の 5・6・11）。トークン数は付録D §3 のプロンプト長（system 指示 約 6,700 文字、ユーザー入力テンプレート 約 700 文字。本書執筆時に付録D から機械的に数えた文字数）から仮定で換算したもので、実際の値は §8.1 の手順で計測して置き換えてください。

### 8.1 トークン数の計測方法

- skill「Token Counting」: `client.messages.countTokens({ model, system, messages })` の `input_tokens` を使う。`tiktoken` 等は使わない（Claude のトークナイザではなく 15〜20% 以上ずれる）。
- 実装後の最初の作業として、§2.4 のユーザー入力と system 指示で `countTokens` を 1 回呼び、下表の「入力トークン」を実測値に置き換えます（§10 AI-02）。出力トークンと思考トークンは `response.usage.output_tokens` を数十件分集計して置き換えます。

### 8.2 1 回の生成あたりの概算

前提（概算の仮定）: 日本語 1 文字 ≈ 1 トークン前後と仮定。出力 JSON は 7 ブロック合計で 1,200〜2,000 文字程度と仮定。適応思考の出力トークンは `effort: high` で本文の 1〜4 倍と幅を持たせる。料金は skill の表（`claude-opus-5`: 入力 $5.00 / 1M、出力 $25.00 / 1M。キャッシュ読み取りは入力の約 0.1 倍、書き込みは 1.25 倍）。

| 項目 | トークン（概算） | 単価 | 金額（概算、USD） |
|---|---:|---|---:|
| system 指示（キャッシュ未命中・書き込み） | 約 5,000〜7,000 | $5.00 × 1.25 / 1M | 0.031〜0.044 |
| system 指示（キャッシュ命中） | 同上 | $5.00 × 0.1 / 1M | 0.003〜0.004 |
| ユーザー入力 + スキーマ相当 | 約 700〜1,000 | $5.00 / 1M | 0.004〜0.005 |
| 出力 JSON | 約 1,500〜2,500 | $25.00 / 1M | 0.038〜0.063 |
| 思考（適応、high） | 約 1,500〜8,000 | $25.00 / 1M | 0.038〜0.200 |
| **合計（キャッシュ未命中）** | | | **約 0.11〜0.31** |
| **合計（キャッシュ命中）** | | | **約 0.08〜0.27** |

- 1 USD = 150 円と仮定すると 1 回あたり **約 12〜47 円（概算）** です。思考トークンの幅が支配的なため、実測後に `effort` を `medium` に下げる余地があります（D07-09。skill: 「measure on a sample of real requests before raising a default, and tune per route」）。
- `claude-sonnet-5` に切り替えた場合（D07-08、依頼主判断）は単価が入力 $2.00 / 出力 $10.00 のため、同じトークン数なら約 0.4 倍です。

### 8.3 月額の概算

| 想定 | 生成回数／月 | 金額（概算、USD） |
|---|---:|---:|
| 小規模（1 組織、受検者 20 名／月を全員生成） | 20 | 2〜6 |
| 中規模（10 組織、各 20 名） | 200 | 22〜62 |
| 上限運用（04 §2.8 の日次上限 200 回／組織・日を 1 組織が毎日使い切る最悪値。1.8 版で日次上限は廃止した） | 6,000 | 660〜1,860 |

- 予算管理: Anthropic Console の月額上限（01 D01-15）で抑えます（1.8 版で組織別の日次上限（01 D01-17、04 §2.8）は廃止した。K-25、D07-26）。§4.8 の監査ログ `details` のトークン数から組織別の実績を集計できます。

## 9. PDF 出力

1.12 版（M7 の PR-7.12）: PDF のダウンロードの画面（ポップアップ・作成中と失敗の表示）・API・印刷トークン・印刷用ページ・用紙と縮尺・改ページ・ファイル名は、11-5（`docs/基本設計/11_参照元の更新/11-5_比較・類似分析・PDF.md`）の §2.4〜§2.6・§3.4〜§3.10 が正です（10 K-26）。§9.1〜§9.10 は 11-5 の要約と参照に作り直し、1.11 版までの作り（余白 上下 14mm・左右 12mm、A4 の幅で描く配置、ヘッダーとフッター、ApexCharts の描画の待ち合わせ、画面の状態を写さない描き方）の記述は消しました。AI 解説の領域の印刷の形は 11-6 §2.12、経年比較のタブの印刷の形は 11-7 §2.16 です。§9.11〜§9.13 は本書が正のままです。

### 9.1 要件の整理

1.12 版（M7 の PR-7.12）で表を 11-5 §2.4〜§2.6 の要約に作り直した。

| 要件 | 内容 | 根拠 |
|---|---|---|
| 用紙 | A4 縦 | 要件定義書 §9 出力、11-5 §2.5.2 |
| レイアウト | 結果詳細と同じ見た目。11-4 の部品の印刷の形を幅 1200px で描き、A4 の写す範囲（190 × 277 mm）に縮めて写す（§9.5） | 要件定義書 §9、11-5 §2.5.2・§2.5.3、10 K-26 |
| モード | `full`（全画面）／`restricted`（評価・組織との合致度・リスクと AI 解説を非表示。組織内のポジションは載せる） | 要件定義書 §6.2 A-10、00 §1.8、11-5 §2.5.5、10 K-15・K-16・K-24 |
| 画面の状態 | 比較組織（比較あり・0 人・未選択の表示のまま）・たたんでいるセクション・16の特性の並び・開いている項目の説明・第二候補・接し方のタブ・AI 解説の表示中のタブ（経年比較の変化の小さい項目の表示を含む）を写す | 11-5 §2.5.3、10 K-26 |
| AI 解説 | 全画面の PDF だけ、表示中のタブの 1 種類を、そのときのサーバの状態で載せる（§7.2） | 11-5 §2.5.6、11-6 §2.12、10 K-24 |
| 改ページ | 開いているセクションは新しいページから。たたんだセクションの前と、非表示の PDF の概要の前では改ページしない。カード・見出しを切らない位置を参照元と同じ計算で探す | 11-5 §2.5.7、10 K-46・K-47 |
| グラフ | 11-4 の部品の自作の SVG（16の特性のレーダー、育て方・接し方の小さいレーダー）と CSS（メーター・相性の線・評価の箱）（§9.6） | 11-4、付録E §1〜§5、10 K-23 |
| 色 | 画面と同じ（K-49・K-50 で変えた色を含む。印刷のための別の色を作らない） | 11-5 §2.5.3 |
| ヘッダー・フッター | 付けない（ページ番号も付けない） | 11-5 §2.5.2、10 K-26 |
| API | `GET /api/v1/admin/results/{resultId}/pdf?mode=&scope=&teamCode=` と画面の状態のクエリで `application/pdf` を返す。ファイル名「{氏名}様_診断結果.pdf」（非表示の PDF は「{氏名}様_診断結果（評価・リスクなし）.pdf」）。`maxDuration` 120 | 04 §5.10、11-5 §2.6・§3.4、10 K-39 Q-30、01 §5.4 |
| ダウンロードの画面 | 「ダウンロード」→ ポップアップ「PDFでダウンロード」のカード 2 枚 →「ダウンロードする」→ 画面全体の作成中の表示 → 保存（失敗は失敗の表示） | 11-5 §2.4 |
| 未確認 | 参照元の PDF の実物（作成していない） | 11-5 §6 の 2、D-18 |

- D-18 の仮置きを本書で確定します: 「同一レイアウト」は **同じセクション・同じ順序・同じ図と文言** を意味し、PC 幅 1440px の画面をそのまま縮小した見た目ではなく、A4 の幅に合わせて再配置します（§9.5）。1.12 版（M7 の PR-7.12）: 10 K-26 で改めた。画面と同じ見た目を幅 1200px で描き、A4 に縮めて写す（11-5 §2.5.2。§9.5）。参照元の PDF と見比べる手動確認は M7-compare-46・47（残る（PR-7.12 の依頼主の手動確認の結果を書き足す））。

### 9.2 生成方式の比較と推奨

| 観点 | A. `@react-pdf/renderer` | B. Vercel 上の Headless Chromium（`puppeteer-core` + `@sparticuz/chromium`、または `playwright-core` + 同 Chromium） | C. 外部 PDF サービス（HTML→PDF の SaaS） |
|---|---|---|---|
| 仕組み | React コンポーネントを PDF プリミティブ（`Document` / `Page` / `View` / `Text` / `Svg`）で書き、Node.js でレンダリング | 印刷用 HTML ページを Chromium で開き、`page.pdf()` で A4 に印刷 | HTML または URL を外部 API に送り PDF を受け取る |
| 画面部品の再利用 | 不可。PDF 専用の部品を別途実装（06 の `components/admin/result/*` は DOM 前提） | 可。06 の部品と `components/charts/*` をそのまま印刷用ページに置く | 可（URL 方式）だが、外部サービスが管理者画面にアクセスできる必要がある |
| ApexCharts のグラフ | 不可。ApexCharts は DOM/SVG 描画のため、別途 SVG を生成して `Svg` に変換する必要がある（レーダーの再実装に近い） | 画面と同じ SVG をそのまま印刷（ベクター） | URL 方式なら可 |
| 日本語 | フォントファイルを登録すれば可 | Chromium 環境に日本語フォントを用意する必要がある（§9.7） | サービス依存 |
| 個人情報 | サーバ内で完結 | サーバ内で完結（自分自身の印刷用ページに一時トークンでアクセス。04 §7.2） | **氏名を含む結果画面を第三者に送る**（要件定義書 §9 の個人情報保護に反しやすい。契約・所在地の確認が必要） |
| Vercel での制約 | 軽量。追加バイナリ不要 | Chromium の同梱で関数サイズが増える（01 §5.4: 展開後 250 MB の上限に収める）。コールドスタートで数秒。メモリ 1 GB 以上を推奨 | 外部依存・従量課金・障害点の追加 |
| レイアウトの一致 | 別実装のため画面との乖離が起きやすい | 同じ CSS・同じ部品で最も一致しやすい | 同上（URL 方式） |
| 既存との対応 | ― | 既存も「結果ページを PDF 化」する方式（付録E §7: URL パラメータ `trigger_pdf=true` で結果ページを PDF 化する SelectPDF 系プラグイン） | 推定: SelectPDF 系プラグインは外部 API に URL を渡して PDF 化する製品と推定されるが、既存の実装形態（外部サービスへ URL／HTML を送っていたか、サーバ内で完結していたか）は要件定義書 §10・付録E §7 に記載が無く未確認（要件定義書 §12: PDF の実際のレイアウト・実行結果は未取得） |
| 推奨 | 採用しない | **採用**（設計判断 D07-16。01 D01-04 の候補を確定） | 採用しない |

- 推奨理由: (1) 「結果詳細と同一レイアウト」（要件定義書 §9）を満たす最短経路が画面部品の再利用であり、B だけがそれを可能にする、(2) ApexCharts（決定事項 1）の SVG をそのまま印刷でき、グラフの再実装が不要、(3) 個人情報を外部に出さない、(4) 既存も同じ「ページを PDF 化」する方式で、付録E §7 も HTML→PDF 変換を推奨している。
- ライブラリの選択: 01 §3.2 の候補どおり `puppeteer-core` + `@sparticuz/chromium` とします。`playwright-core` でも同じ設計が成り立ちます（E2E で Playwright を使うため（01 §3.2）、実装者が慣れている方を選んでよい。ただし Vercel 上で動かす Chromium バイナリは `@sparticuz/chromium` で、`playwright-core` の `chromium.launch({ executablePath })` に渡す）。本書のコードは `puppeteer-core` で書きます。
- 代替の保険: B が Vercel の関数サイズ上限に収まらない場合の代替は A ではなく、**別のホスティング（例: Chromium を持つコンテナ）に PDF 生成だけを切り出す** ことです（`lib/pdf/` の `renderPdf` インターフェース（§9.8）は変えない）。A は画面との二重実装になるため最後の選択肢です。
- 1.12 版（M7 の PR-7.12）: 方式 B のまま（D07-16）。10 K-26 は、参照元がブラウザで画面を画像にして PDF にするのに対し、文字の鮮明さ・検索・ファイルの大きさのために、サーバで作る今の仕組みを生かすと決めた（11-5 §1.4 の 8）。上の表のグラフの行の ApexCharts は、グラフを自作の SVG にした（10 K-23）ので当たらず、B の「画面と同じ SVG をそのまま印刷（ベクター）」は 11-4 の部品の自作の SVG に読み替える（§9.6）。印刷用ページは、画面と同じ部品の印刷の形（11-4・11-6・11-7）を描く（§9.4）。上の表の「既存との対応」の行と推奨理由の (4) が引く付録E §7 の記述（既存の実装と推奨の方式）は、付録E §7 を M7 の PR-7.12 で 11-5 §2.4・§2.5 の要約に改めたので、今の付録E には無い（既存の実装の記述は要件定義書 §10 に残る）。

### 9.3 処理の流れ

1.12 版（M7 の PR-7.12）で 11-5 §2.5.1 の要約に作り直した（流れの図は 11-5 §2.5.1 が正。1.11 版までの図の、比較組織の母集団の 0 件の確かめ（409）・レーダーの描画完了の待ち・ヘッダーとフッターのテンプレートは消した）。

1. ブラウザ（結果詳細の `DownloadAction`。11-5 §2.4.4）が、選んだ `mode`、比較の状態の比較組織（`scope`・`teamCode`。未選択でなければ、読み込み中・失敗・0 人でも付ける）、画面の状態（`encodeResultViewState`）をクエリに付けて `GET …/pdf` を呼ぶ（`lib/utils/admin-api.ts` の `downloadPdf`）。
2. API（04 §5.10）は `readPdfQuery` でクエリを読み、`exportPdf(ctx, { resultId, mode, scope, view })` が、結果が見えるか（`loadVisibleResult`。見えなければ 404）→ 受検者の氏名（ファイル名。無ければ 404。ログに出さない）→ 印刷トークン（120 秒。画面の状態 `view` を含む。04 §7.2）→ `renderResultPdf`（全体 90 秒）→ 監査ログ `result.pdf_export` の順に進む。比較組織の母集団が 0 人でもエラーにしない。
3. `renderResultPdf`（§9.8）は Chromium を起動し、幅 1200px・印刷の媒体で印刷用ページを開き、印刷用ページが準備の印（`data-print-ready`。失敗は `data-print-error`）を付けるのを待って、`page.pdf`（A4 縦・余白 10mm・縮尺 0.598・ヘッダーとフッターなし）を呼ぶ。
4. 印刷用ページ（§9.4）は、トークンを検証して `loadPrintData` で結果詳細の表示用データ・比較の状態・画面の状態と、全画面なら表示中のタブの AI 解説を読み、`PrintResultDocument` が写す範囲を描く。`PdfPaginator` が字体・画像・高さの安定を待って区切りを計算し、ページの枠を組み立てて準備の印を付ける（§9.6、11-5 §2.5.7〜§2.5.9）。
5. API は `application/pdf` と、ファイル名を載せた `Content-Disposition`（`filename="result.pdf"` と `filename*`。11-5 §2.6）を返す。ブラウザは `filenameFromDisposition` でファイル名を読み、作成中の表示を「保存しています」にしてから保存する（11-5 §2.4.4）。

### 9.4 印刷用ページ

1.12 版（M7 の PR-7.12）で、データ取得と描画の行を 11-5 §3.6 の要約に改めた（パス・認可・監査ログ・検索避け・ミドルウェア・キャッシュは今のまま。11-5 §3.6 の表の 1 行目）。

| 項目 | 内容 |
|---|---|
| パス | `app/(admin)/admin/results/[resultId]/print/page.tsx`（01 §5.4、06 §9 の配置案を採用）。ルートグループは `(admin)` だが、**管理者 Cookie を要求せず**、クエリ `token` だけで認可する（04 §7.2） |
| レイアウト | `app/(admin)/admin/results/[resultId]/print/layout.tsx` を置き、管理者画面のサイドメニュー・ヘッダー（`AdminShell`）を描画しない最小のラッパーにする。00 §3.3 のルートレイアウト（`app/layout.tsx`）の内側では `html` / `body` を再定義できないため、1.1 版の「最小の `html` / `body`」はこの読み替えとする（06 §1.3 D06-27）。06 の `app/(admin)/admin/layout.tsx` は CSS の読み込みだけで認証チェックを持たないため、印刷用ページは本書の認可（下記）だけで開け、06 の部品が必要とする CSS クラスは継承される。印刷用 CSS（§9.5）とフォント（§9.7）はこの `print/layout.tsx` で読み込む。1.12 版: 読み込むのは 11-5 §3.10 の `print.css`（同梱の Noto Sans JP の `@font-face`、`@page`（A4 縦・余白 10mm）、管理画面の最小幅の解除、写す範囲 `#pdf-src` とページの枠 `#pdf-pages` の指定）。タブの名前（題）は今のまま「診断結果（印刷用）」（11-5 §3.6 の 1.1 版） |
| 認可の流れ | (1) `token` が無い／検証失敗 → 404（`verifyPdfToken` は `ApiError(404, NOT_FOUND)` を投げる。04 §7.2）。(2) トークンの `resultId` とパスの `[resultId]` の一致、`mode` / `scope` / `teamCode` とクエリの一致を確認（クエリの改ざん防止。不一致は 404）。(3) Admin SDK で取得した `results` 文書の `organizationId` とトークンの `organizationId` の一致を確認。(4) 文書の `respondentKind == "executive"` なら、トークンのペイロードの `role`（発行時のクレームの値。04 §7.2 D04-39 で 2.0 版に追加）が `owner` / `super_admin` であることを確認する。`adminUsers/{uid}` は再読しない（トークンは 120 秒の短命で、発行時に `requireAdmin` が停止・削除・役割を確認済み。1.3 版の文書再読は取り下げ。04 §7.2、08 I-47 (g)）。実装上は `{ uid: adminUid, organizationId, role }` を 02 の `Viewer` として `getResult({ resultId, viewer })` に渡せば、リポジトリが (3)(4) を同じ規則で判定して `null` を返す。いずれかに失敗したら 404。1.12 版: トークンに画面の状態 `view` が入った（§9.9）。印刷用ページは画面の状態をトークンの `view` からだけ読み、クエリには載せない（11-5 §3.5）。印刷用ページの URL（`buildPrintUrl`）は今のまま |
| データ取得 | `lib/services/print-data.ts`（本書が追加。§11）の `loadPrintData()`（11-5 §3.6）が、Admin SDK（`lib/firebase/admin.ts` 経由の `lib/db/` リポジトリ。00 §2.5）で次の順に読む: 認可の流れ（上の行）→ 結果（`getResult({ resultId, viewer })`）→ 結果詳細の表示用データ（`loadResultDetailBase(viewer, result)` が受検者を閲覧範囲で読み、AI 解説の領域と 1 年経過の帯を除いた結果詳細 `ResultDetailBaseDto` を作る。監査ログを書かず、AI 解説の文書を読まない。結果詳細の `getResultDetail` と共用。04 §8.3）→ 全画面の PDF なら AI 解説の領域（`loadPrintAiArea(source, viewState, { now, requestId: null })`。画面の状態の表示中のタブの種類だけを読む。11-6 §3.7.8 の 1.5 版）→ トークンの `scope` があれば比較（`computeComparison`。母集団 0 人の 409 `POPULATION_EMPTY` は 0 人の状態にし、ほかの `ApiError` ではページを 404 にする）。戻り値の `PrintData` は、表示用データ（`buildResultDetailView`）・比較の状態（未選択・比較あり・0 人）・`mode`・`visibility`（§9.5）・画面の状態（トークンの `view` を `decodeResultViewState` で読んだもの）・AI 解説の領域（`PrintAiArea`。非表示の PDF は `null`）。`viewer` はトークンの `{ adminUid, organizationId, role }` から作る。Admin SDK はセキュリティルールの対象外（全拒否ルールでも読める。00 §2.5）ため、認可は必ずこの関数とリポジトリのコードで行う（1.11 版までの、採用向けの最新の分析（`getAiAnalysis`）と `fetchPopulation` → `compareWithPopulation` を読む形は、この形に改めた） |
| 描画 | `components/pdf/PrintResultDocument.tsx`（Server Component）が、写す範囲 `div#pdf-src`（幅 1200px。初めは `hidden`）の中に、比較の状態を固定する `ComparisonProvider`（`initialState`。API を呼ばない）と本文の入れ物 `div.result-detail[data-print-mode]`（間 16px。11-4 別表D の 17）を置き、その中に 11-4 の `ResultDetailBody`（`variant="print"`・`initialViewState`・`visibility`。全画面なら `aiArea` に 11-6 の `AiArea` の印刷の形（`print`・`initialFlat`））を描く。その後ろにページの枠の入れ物 `div#pdf-pages` と `PdfPaginator`（`folded`・`skipOverview`）を置く（11-5 §2.5.8・§3.6 の 1.1 版）。ボタン類は画面と同じ位置・見た目で処理を付けずに描き、見出しの「類似分析」「ダウンロード」のボタンは描かない（11-5 §2.5.3・§2.5.4、11-4 §2.18）。ヘッダー・フッター・出力日時は描かない（ページは時刻を `loadPrintData` にだけ渡す）。1.11 版までの、06 の部品と `components/charts/*` を再利用する形と、画面の状態を既定で描く形（1.7 版の注記）は、この形に改めた |
| 予期しない失敗（1.14 版） | 描画で予期しない例外が出たときは、管理画面の失敗の画面（06 §1.1 の E-03。`app/(admin)/admin/error.tsx`）が、枠なしで、見出し「エラーが発生しました」と文だけを出す（1.13 版までは、Next.js の英語の画面だった）。HTTP の状態は 500 のままなので、PDF の作成は、これまでどおり `print_page_unavailable` の失敗にする（§9.10。この画面が PDF に写ることは無い）。文は、書体を読み込まない字（`sans-serif`）で描く。PDF の作成は、通信が静まるのを待ってから HTTP の状態を見るので、この画面が書体を読み始めると、失敗と分かるのが遅れるため（11-8 §2.1.2） |
| 監査ログ | 書かない（04 §7.2。GET 側で 1 件） |
| 検索避け | `robots: { index: false, follow: false }` を `metadata` で指定し、応答ヘッダー `X-Robots-Tag: noindex, nofollow` と `Referrer-Policy: no-referrer`（URL にトークンが載るため）を付ける。01 §8.7 の `next.config.ts`（`printPageHeaders`）で反映済み |
| ミドルウェア | 管理者ログインを要求する `middleware.ts` の未認証遮断から `/admin/results/{resultId}/print` を除外する。01 §5.5 `PUBLIC_ADMIN_PATHS` と 04 §8.5 D04-41 で確定済み。除外しないと Chromium のアクセスがログイン画面へリダイレクトされる |
| キャッシュ | `export const dynamic = "force-dynamic"`。応答ヘッダー `Cache-Control: no-store` |

### 9.5 レイアウト仕様（A4 縦）

1.12 版（M7 の PR-7.12）で 11-5 §2.5.2〜§2.5.8 の要約に作り直した（1.11 版までの余白 上下 14mm・左右 12mm、本文 186mm、ビューポート 794px、ヘッダーとフッター、セクション 1〜7 の A4 の幅への配置とレーダーの大きさ、第一候補と第二候補を続けて印字する形の記述は消した。D07-17・D07-18 の 1.12 版）。

| 項目 | 値 | 備考 |
|---|---|---|
| 用紙・向き | A4 縦（210 × 297 mm） | 要件定義書 §9、11-5 §2.5.2 |
| 余白 | 上下左右 10 mm（写す範囲は 190 × 277 mm） | 印刷用ページの `@page { size: A4 portrait; margin: 10mm; }`（11-5 §3.10）と `page.pdf` の `margin`（§9.8）。D07-17 |
| 写す範囲の幅 | 1200 px（CSS の px）。画面の幅によらず、いつもこの幅で描く | 11-5 §2.5.2。`lib/pdf/layout.ts` の `PDF_LAYOUT_WIDTH_PX`。ビューポートも幅 1200（§9.8） |
| 縮尺 | 0.598（1200px が 190mm に入る。右に 0.1mm 余る） | `page.pdf` の `scale`。`PDF_SCALE` |
| 1 ページの高さ | 1200 × 277 ÷ 190 = 1749.47 px（区切りの計算に使う）。ページの枠の高さはその小数を切り捨てた 1749 px | `PDF_PAGE_HEIGHT_PX`・`PDF_PAGE_BOX_HEIGHT_PX` |
| ヘッダー・フッター・ページ番号 | 付けない（`displayHeaderFooter: false`） | 11-5 §2.5.2、10 K-26 |
| 文字 | 文字のまま（選べる・検索できる）。グラフとイラストは SVG のまま | 11-5 §2.5.2 |
| 写す範囲 | 結果詳細の本文の並びのとおり、見出しの塊（「類似分析」「ダウンロード」のボタンは描かず、場所も詰める）、目次（ページの先頭にいるときの表示）、AI 解説の領域（全画面の PDF だけ）、7 つのセクション。「回答一覧に戻る」と 1 年経過の帯は写さない | 11-5 §2.5.3・§2.5.4 |
| 画面の状態 | 比較組織（比較あり・0 人・未選択）、たたみ方、16の特性の並び、項目の説明、第二候補、接し方のタブ、AI 解説の表示中のタブ（経年比較の変化の小さい項目の表示を含む）を写す。ボタン類は画面と同じ位置・見た目で描き、押しても何も起きない | 11-5 §2.5.3（11-4 §2.18 の `initialViewState`）。D07-18 |
| 色 | 画面と同じ（K-49・K-50 で変えた色を含む。印刷のための別の色を作らない。`print.css` は地を白にするだけ） | 11-5 §2.5.3 |
| 改ページ | 描いている 7 つのセクションの上端の 16px 上で、新しいページにする（たたんだセクションの前と、非表示の PDF の概要の前には入れない）。そのほかは、文字・図・見出しとその直後・枠のある箱・ひとまとまりのカードを切らない位置を、参照元と同じ計算で探す。1 ページの高さを少し超えるページ（次の強制の区切りまでが 1 ページの高さの 1.08 倍以内）は 1 ページに縮める | 11-5 §2.5.7・§2.5.8、10 K-46・K-47。計算は `lib/pdf/page-breaks.ts`（§9.8） |
| ページの組み立て | 区切りごとにページの枠（幅 1200px・高さ 1749px）を作り、写す範囲の写しを区切りの位置までずらして置く。写しのうち、そのページの範囲にかからない要素は `visibility: hidden` にする | 11-5 §2.5.8 |
| AI 解説 | 全画面の PDF だけ、表示中のタブの 1 種類を、生成前の案内・生成中・生成済み・失敗のどれでもそのときのサーバの状態で描く（表示上の役職が責任者の受験は経年比較のタブだけ）。非表示の PDF には描かない | 11-5 §2.5.6、11-6 §2.12、11-7 §2.16、§7.2。D07-15 |
| 字体 | §9.7 | |

`restricted` モードの非表示（11-5 §2.5.5・§3.8）:

```ts
// lib/pdf/visibility.ts（1.12 版。11-5 §3.8）
export type PdfMode = "full" | "restricted";

export interface PdfSectionVisibility {
  readonly showGrade: boolean;      // 評価の箱 rs-hyo
  readonly showMatchScore: boolean; // 組織との合致度のカード rs-gat
  readonly showRisks: boolean;      // 注意したいリスクのカード rs-risk1 とリスクのセクション rs-rk（目次の「リスク」も）
  readonly showPosition: boolean;   // 組織内のポジション（K-15。常に true）
  readonly showAiAnalysis: boolean; // AI 解説の領域 ai（目次の「AI解説」も）。全画面のときだけ true（生成済みかどうかは問わない）
}

/** full: すべて true。restricted: showGrade・showMatchScore・showRisks・showAiAnalysis が false、showPosition は true */
export function visibilityForMode(mode: PdfMode): PdfSectionVisibility;
```

- 描かない要素の場所は詰めます（参照元は `display: none`）。組織内のポジション（名前・説明・絵）は非表示の PDF にも載せ、偏差値は出しません（10 K-15、K-39 Q-26。11-5 §2.5.5）。1.11 版までの、`restricted` でも立ち位置・偏差値を印字する形と、`showPosition` を切り替える予告（08 U-14・E-21・A-11 の改版）は当たりません（組織内のポジションは K-15 で載せることに、偏差値は K-39 Q-26 で出さないことに決まった）。
- 非表示の PDF では、AI 解説の文書（`aiAnalyses`）を読みません（§7.2、D07-15）。`visibilityForMode` は 1.12 版で生成の状態を受け取らない形にしました（1.11 版までの `visibilityForMode(mode, aiCompleted)`）。
- `visibility` は 11-4 の `ResultDetailBody` が受け取り（画面では省略して、すべて表示）、描かない要素を決めます（11-4 §2.18）。

### 9.6 グラフ・画像と待ち合わせ

1.12 版（M7 の PR-7.12）で 11-5 §2.5.9 の要約に作り直した（見出しも 1.11 版までの「グラフを PDF に入れる方法（ApexCharts の SVG）」から改めた）。ApexCharts は PR-7.8b で依存から外し（10 K-23）、1.11 版までの ApexCharts の SVG を印刷する方式・アニメーションの止め方・`PrintReadyMarker` による描画完了の検知・代替（`chart.dataURI()`）の記述は消した（`PrintReadyMarker` と `components/charts/print-ready-context.ts` は PR-7.12 で消した。11-5 §4.3）。

| 項目 | 内容 |
|---|---|
| グラフ | 11-4 の部品の自作の SVG（16の特性のレーダー、育て方・接し方の小さいレーダー）と CSS（メーター・相性の線・評価の箱）を印刷の形で描き、Chromium がベクターのまま印刷する（PNG にしない。D07-19）。吹き出しと当たりの線の処理は付けない（11-4 §2.18） |
| 動き | 写す範囲とページの枠の中の `animation`・`transition` を止める（11-5 §3.10 の `print.css`） |
| イラスト | `img` 要素（06 §7 の方針。`next/image` を使わない）。`public/images/...`（00 §3.8）を同じオリジンから読む。読み込みは下の待ち合わせで待つ |
| 待ち合わせ | 印刷用ページの `PdfPaginator`（`components/pdf/PdfPaginator.tsx`。Client Component で、何も描かない）が、(1) `document.fonts.ready` と同梱の Noto Sans JP の 400・700 の読み込み、(2) 写す範囲のすべての `img` の読み込み（失敗を含む）、(3) 写す範囲の高さが 300 ミリ秒ごとの確認で 4 回続けて変わらないこと（最短 1.2 秒。8 秒を過ぎたら失敗にせずに進む）を待ってから区切りを計算し（§9.5）、ページの枠を組み立て、写しの `img` を待ち、描画を 2 フレーム待ってから `html` に `data-print-ready="true"` を付ける（11-5 §2.5.9 と 1.1 版）。1.13 版（M7 の PR-7.13a。11-5 1.2 版 §2.5.9）: (1) を、`document.fonts.ready` を待ってから、同梱の Noto Sans JP の 400・700（字「あ」）と Inter の 400〜900（`lib/pdf/print-fonts.ts` の `PRINT_FONT_LOADS`。字「0Aa」で latin の範囲のファイルを読む）を `document.fonts.load` で読み込み、写す範囲を見せ、配置を 1 回読んでから `document.fonts.ready` をもう一度待つ形に改めた。Inter（`@fontsource/inter`）は字の範囲ごとに、描くときにだけ取りに行くので、写す範囲を隠したままでは読み込まれず、測ったあとに届くと字幅が変わって区切りがずれるため（見せたあとの 2 回目の待ちは、見せて初めて要る字の範囲の読み込みを待つ）。E2E（`tests/e2e/admin/print-fonts.spec.ts`）で、Inter の書体ファイルの応答を 2.5 秒遅らせても、`data-print-ready` を付けた時点で Inter が読み込み済みで、区切りが遅らせないときと ±1px で同じこと、2 回目の待ちが見せたあとに要った latin-ext の範囲（その字を含む架空の氏名で試した）の読み込みを待つことを確かめた（(1) を PR-7.12 の形のままにすると、Inter を遅らせたときに区切りが数 px ずれた） |
| 失敗 | 途中の例外（字体の読み込みの失敗を含む。1.13 版: Inter の読み込みの失敗も同じ）は、`html` に `data-print-error="pagination"` を付ける（ブラウザの console には出さない）。`renderResultPdf` はこれを `pagination_failed` にする（§9.10。11-5 1.1 版 §2.5.9） |
| 写す範囲を隠す | 写す範囲 `#pdf-src` は初めから `hidden` で描き、(1) の後に見せ、ページを組み立てたあとにもう一度隠す（測る前に見せるので、測り方と区切りは変わらない）。本番と同じ Chromium（153.0.8010.0）と同梱の書体だけで描いた見本で、字体の読み込みより前に描いた日本語が空白のまま写った崩れの直し（11-5 1.1 版 §2.5.8。§9.7） |

### 9.7 日本語フォント

- `@sparticuz/chromium` の Chromium 実行環境には日本語フォントが無い前提で設計します（06 §9 の指摘。未確認のため、無いものとして扱う方が安全）。1.12 版（M7 の PR-7.12）: 本番の `@sparticuz/chromium`（153.0.0）に付く書体は Open Sans（日本語の字形を持たない）だけで、本番と同じ Chromium（153.0.8010.0）と同梱の書体だけで描いた見本でも、日本語は印刷用ページが読み込む Noto Sans JP で描かれた（11-5 1.1 版 §2.5.8・§2.5.9）。
- 設計判断 D07-20: 印刷用レイアウトでのみ、リポジトリに同梱した Web フォント **Noto Sans JP**（Google Fonts で配布される SIL Open Font License のフォント。Regular と Bold の 2 ウェイト、`woff2`）を `@font-face` で読み込みます。配置は `public/fonts/NotoSansJP-Regular.woff2` / `NotoSansJP-Bold.woff2`（01 §2 のツリーに反映済み）。画面（06 §2.2）はシステムフォントのままで、印刷用ページだけが `font-family: "Noto Sans JP", system-ui, sans-serif` を指定します。1.12 版（M7 の PR-7.12。11-5 §3.10）: 印刷用ページの `print.css` は、同梱の Noto Sans JP（400・700。`font-display: block`）を `@font-face` で読み込むが、`.print-root` に書体の並びを指定しない（1.11 版までの `.print-root` の並びの指定は消した）。写す範囲の要素は、11-4・11-6・11-7 の CSS が決める書体の並び（結果詳細の本文 `#rs2` などは並びに Noto Sans JP を含む）か、管理画面の `.admin-root` の並び（先頭が system-ui）を受け継ぎ、字体を読み込んだ後に描けば、どちらも日本語を並びの Noto Sans JP で描く。数字・英字は、書体の並びが Inter か system-ui で始まる要素では、本番の Chromium に付く Open Sans で写る（Inter の読み込みは 11-8 の PR-7.13a。11-5 1.1 版 §2.5.9）。1.13 版（M7 の PR-7.13a。11-8 §2.2.2）: 画面も、管理画面のレイアウトが Inter（400〜900）と Montserrat（400・500・700）を同梱して読む（上の「画面（06 §2.2）はシステムフォントのまま」は 11-8 が改めた）。印刷用ページも同じレイアウトの内側にあり、`.admin-root` の書体の並び（`--font-admin`。`var(--font-inter), var(--font-jp)`）は Inter で始まるので、書体の並びが Inter で始まる要素（`.admin-root` を受け継ぐ要素と、11-4 の CSS の Inter で始まる並び）の数字・英字は同梱の Inter で写る（本番の Chromium に付く Open Sans で写るのは PR-7.12 まで）。日本語は今のまま同梱の Noto Sans JP で写り、並びが Noto Sans JP で始まる要素（11-6 の AI 解説の本文など）は数字・英字も Noto Sans JP で写る。
- 配置を `public/fonts/` にする理由（08 R-03 / D08-09 の `lib/pdf/fonts/` 案に対する本書の回答）: フォントは Chromium が印刷用ページを HTTP で取得する際に読み込む **静的アセット** であり、Node.js の関数コードから `fs` で読むものではありません。`public/` 配下は Next.js が静的ファイルとして配信し、Route Handler の関数バンドルには含まれない（推定: Next.js の出力ファイルトレースは `import` で到達するファイルだけを関数に同梱する。実装初期に Vercel のビルド出力で関数サイズを確認する。§10 PDF-02）ため、08 R-04（Chromium + フォントの関数サイズ）の対象は Chromium だけになります。`lib/pdf/fonts/` に置くと、参照されないまま関数バンドルに含まれるか、逆に静的配信されず `@font-face` から読めないかのどちらかになるため採用しません。
- サブセット化（08 D08-09 の「検討」に対する本書の判断）: 初期値では **サブセット化しません**。理由: (1) 上記のとおり関数サイズには影響しない、(2) AI 解説の本文（§7.2）は任意の日本語文字列で、サブセット（例: JIS X 0208 のみ）から外れた文字が豆腐になるリスクを PDF に持ち込まない、(3) フォントは同一オリジンからの読み込みで Vercel の静的配信キャッシュが効き、1 回の生成でのコストは読み込み時間だけ。印刷用ページの読み込み（`networkidle0`。§9.10 の 30 秒）が実測で逼迫する場合にのみ、JIS X 0208 + 基本ラテンへのサブセット化を再検討します（その場合も `public/fonts/` に置く）。
- 読み込み完了の待ち合わせ: 1.12 版（M7 の PR-7.12）から、印刷用ページの `PdfPaginator` が区切りを計算する前に、`document.fonts.ready` と Noto Sans JP の 400・700 の読み込み（`document.fonts.load`）を待ちます（§9.6、11-5 §2.5.9）。写す範囲 `#pdf-src` は、この読み込みまで隠しておきます（11-5 1.1 版 §2.5.8。本番の Chromium では、書体の並びの先頭が system-ui の要素の日本語を字体の読み込みより前に描くと、読み込んだ後も字形の無い字（空白）のまま写ったため）。`renderResultPdf` は `document.fonts.ready` を待ちません（1.11 版までの、`data-print-ready` の待機の後に `document.fonts.ready` を待つ形は当たらない）。1.13 版（M7 の PR-7.13a。11-5 1.2 版 §2.5.9）: Noto Sans JP に加えて同梱の Inter の 400〜900 も読み込んでから写す範囲を見せ、見せたあと配置を 1 回読んでから `document.fonts.ready` をもう一度待ちます（§9.6）。
- 1.12 版（M7 の PR-7.12）: ヘッダー・フッターを付けなくなった（11-5 §2.5.2）ので、テンプレートに同じ `@font-face` を埋め込む記述（`lib/pdf/templates.ts`）は消した（ファイルも消した。11-5 §4.3）。
- 01 §3.2 の依頼どおり、実装初期に Vercel Preview で日本語が豆腐（□）にならないことを確認します（§10 PDF-02）。1.12 版: 手動確認 M7-compare-46 で、日本語と折りたたみの矢印が欠けた字形にならないことを見る（残る（PR-7.12 の依頼主の手動確認の結果を書き足す））。
- 1.12 版（M7 の PR-7.12）: 結果詳細の折りたたみのボタンの矢印「▴」（U+25B4）は、同梱の Noto Sans JP にも本番の Chromium に付く Open Sans にも字形が無いので、印刷の形だけ、同じ大きさの上向きの三角の SVG で描く（依頼主の確認で決めた（2026-12-09）。画面は文字のまま。形と大きさは 11-4 1.6 版 §2.16、11-5 1.1 版 §2.5.9）。AI 解説の「✦」は画面と同じく SVG（11-6 の `SparkIcon`）で描く。AI の出力などに、同梱の Noto Sans JP に字形の無い字（絵文字など）が入ると、本番の PDF では欠ける見込み（PR-7.12 の範囲の外で、確かめていない）。

### 9.8 `lib/pdf/` の設計

1.12 版（M7 の PR-7.12）で、構成と `render-result-pdf.ts` の設定を 11-5 §3.4・§3.8 の形に改めた（`templates.ts` を消し、`layout.ts`・`page-breaks.ts`・`filename.ts` を足した）。

```text
lib/pdf/
├── types.ts              # RenderResultPdfArgs / RenderedPdf（1.12 版でヘッダー・フッターの文字の 3 項目をやめた）
├── errors.ts             # PdfGenerationError と reason 6 種（browser_launch_failed / print_page_unavailable / page_ready_timeout / pagination_failed / pdf_timeout / aborted。1.12 版で chart_timeout を page_ready_timeout に改名し、pagination_failed を足した）
├── browser.ts            # launchBrowser(): Vercel（isVercel()）では @sparticuz/chromium、ローカル・CI では PDF_CHROMIUM_EXECUTABLE_PATH（§9.12）
├── render-result-pdf.ts  # renderResultPdf(): 印刷用ページを開いて PDF 化（本節。11-5 §3.4）
├── layout.ts             # 用紙・余白・縮尺の定数（PDF_LAYOUT_WIDTH_PX・PDF_MARGIN_MM・PDF_SCALE・PDF_PAGE_HEIGHT_PX・PDF_PAGE_BOX_HEIGHT_PX）と、改ページに使う要素の id（PDF_SECTION_IDS・PDF_KEEP_TOGETHER_IDS）。1.12 版（11-5 §2.5.2・§2.5.7）
├── page-breaks.ts        # 改ページの純関数（forcedBreakPositions・computeCutPoints・pageSlices と、印の付け方の markRange・breakBitsOf・isHeadingCandidate）。1.12 版（11-5 §2.5.7・§3.8）
├── filename.ts           # pdfFilename(name, mode)・contentDispositionFor(filename)（ファイル名と Content-Disposition。ブラウザでも使う）。1.12 版（11-5 §2.6・§3.8）
├── protection-bypass.ts  # protectionBypassHeaders(): Preview の x-vercel-protection-bypass ヘッダー（§9.13）。値は serverEnv() から読む
├── visibility.ts         # PdfMode / PdfSectionVisibility / visibilityForMode（§9.5。1.12 版で引数を mode だけにした）
└── print-url.ts          # buildPrintUrl(origin, resultId, mode, scope, token)
```

- `render-result-pdf.ts` の骨子（下記）が呼ぶ関数と定数の置き場所: `launchBrowser()` は `browser.ts`、`buildPrintUrl()` は `print-url.ts`、`protectionBypassHeaders()` は `protection-bypass.ts`、用紙と縮尺の定数は `layout.ts`、`PdfGenerationError` は `errors.ts`。`lib/pdf/` は Firebase と Next.js に依存しません（`puppeteer-core`、`@sparticuz/chromium`、`lib/utils/env.ts` と、1.12 版から `filename.ts` が読む文言の `lib/presentation/pdf-texts.ts`）。印刷用ページのデータ取得は `lib/services/print-data.ts`（§9.4）、印刷用ページで区切りを測ってページを組み立てるのは `components/pdf/` の `PdfPaginator.tsx`・`pdf-pagination-dom.ts`（11-5 §3.8・§3.9）が担います。

```ts
// lib/pdf/types.ts（1.12 版）
import type { PdfMode } from "@/lib/pdf/visibility";
import type { ComparisonScope } from "@/lib/scoring/types";

export interface RenderResultPdfArgs {
  readonly origin: string;                 // 自分自身の公開オリジン。appBaseUrl()（01 §4.3）の値（§9.13）
  readonly resultId: string;
  readonly mode: PdfMode;
  readonly scope: ComparisonScope | null;
  readonly token: string;                  // issuePdfToken の戻り値（04 §7.2。画面の状態 view を含む）
  readonly signal?: AbortSignal;           // 全体の打ち切り（サービスが 90 秒で発火。§9.10）
}

export interface RenderedPdf {
  readonly bytes: Uint8Array;
  readonly pageCount: number | null;       // PDF のページの数（数えられなければ null）
  readonly elapsedMs: number;
}

export function renderResultPdf(args: RenderResultPdfArgs): Promise<RenderedPdf>;
```

- 1.11 版までの `RenderResultPdfArgs` の `headerText`・`submittedAtText`・`generatedAtText`（ヘッダー・フッターの文字）はやめました。

```ts
// lib/pdf/render-result-pdf.ts（骨子。1.12 版。11-5 §3.4）
import { launchBrowser } from "@/lib/pdf/browser";
import { PdfGenerationError } from "@/lib/pdf/errors";
import { PDF_LAYOUT_WIDTH_PX, PDF_MARGIN_MM, PDF_SCALE } from "@/lib/pdf/layout";
import { buildPrintUrl } from "@/lib/pdf/print-url";
import { protectionBypassHeaders } from "@/lib/pdf/protection-bypass";
import type { RenderResultPdfArgs, RenderedPdf } from "@/lib/pdf/types";

const NAVIGATION_TIMEOUT_MS = 30_000;
const PRINT_READY_TIMEOUT_MS = 20_000;   // 区切りの計算とページの組み立ての待ち（時間切れは page_ready_timeout）
const PDF_TIMEOUT_MS = 20_000;
/** 印刷用ページ（PdfPaginator）がページを組み立て終えたか、失敗したことを示す属性 */
const PRINT_SETTLED_SELECTOR = 'html[data-print-ready="true"], html[data-print-error]';
const MARGIN = `${PDF_MARGIN_MM}mm`;

export async function renderResultPdf(args: RenderResultPdfArgs): Promise<RenderedPdf> {
  const startedAt = Date.now();
  const browser = await launchBrowser();
  // args.signal が発火したらブラウザを閉じる（そのときの失敗は aborted）
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: PDF_LAYOUT_WIDTH_PX, height: 1750, deviceScaleFactor: 2 });
    await page.setExtraHTTPHeaders(protectionBypassHeaders());   // §9.13（Preview のみ）
    await page.emulateMediaType("print");                         // 開く前に印刷の媒体にする（測るときと PDF にするときの見え方をそろえる）
    const url = buildPrintUrl(args.origin, args.resultId, args.mode, args.scope, args.token);
    const res = await page.goto(url, { waitUntil: "networkidle0", timeout: NAVIGATION_TIMEOUT_MS });
    if (!res || !res.ok()) throw new PdfGenerationError("print_page_unavailable", `print page status ${res?.status() ?? "none"}`);
    await page.waitForSelector(PRINT_SETTLED_SELECTOR, { timeout: PRINT_READY_TIMEOUT_MS });
    const printError = await page.evaluate(() => document.documentElement.getAttribute("data-print-error"));
    if (printError !== null) throw new PdfGenerationError("pagination_failed", "pagination_failed: data-print-error");
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
      scale: PDF_SCALE,
      displayHeaderFooter: false,
      timeout: PDF_TIMEOUT_MS,
    });
    const bytes = new Uint8Array(pdf);
    return { bytes, pageCount: countPages(bytes), elapsedMs: Date.now() - startedAt };   // countPages: PDF のページの数
  } finally {
    await browser.close();   // 関数の再利用時にプロセスを残さない
  }
}
```

- 1.12 版: 実装は処理の段階ごとに失敗を包み、その段階の理由の `PdfGenerationError` にします（ページの用意・ビューポート・保護の回避の見出し・印刷の媒体・取得は `print_page_unavailable`、準備の印の待ちと `data-print-error` の読み取りは `page_ready_timeout`、`page.pdf` は `pdf_timeout`。message は固定の文か、理由と例外の型の名前・応答の状態の番号だけで、印刷用 URL・トークンを含めない。11-5 1.1 版 §3.4）。`page.pdf` の `tagged` は指定しません（puppeteer-core 25.11.0 の既定のまま。11-5 1.1 版 §3.4）。
- `launchBrowser()`（`lib/pdf/browser.ts`）: `isVercel()`（01 §4.3 の `lib/utils/env.ts`。`serverEnv().VERCEL === "1"`）が真のときは `@sparticuz/chromium` の `executablePath()` と推奨 `args` / `headless` を `puppeteer-core` の `launch` に渡す。それ以外（ローカル・CI）は `serverEnv().PDF_CHROMIUM_EXECUTABLE_PATH`（§9.12）を使い、未設定なら `PdfGenerationError("browser_launch_failed")` を投げる。`process.env` は直接読まない（01 §3.5 の `no-restricted-syntax`。01 §12 の 07 宛て改版依頼 (1)(2) に対応）。`@sparticuz/chromium` と `puppeteer-core` の版の組み合わせは 01 §3.2 の方針で固定する。Vercel では `@sparticuz/chromium` の `bin/*.br` を PDF の関数に同梱する必要がある。`next.config.ts` の `outputFileTracingIncludes` に pnpm の実体パス `./node_modules/.pnpm/@sparticuz+chromium@*/node_modules/@sparticuz/chromium/bin/**` を指定する（`node_modules/@sparticuz/chromium` はシンボリックリンクのため）。Next.js 16.3.6 の Turbopack ビルドでは `outputFileTracingIncludes` が適用されないため、`package.json` の build は `next build --webpack` にしている（同梱されず本番で `browser_launch_failed` になったことへの対応。PR #15）。
- URL 中のトークンは Chromium のプロセス内でしか使われず、ログにも出しません（`buildPrintUrl` の結果をログに出さない）。
- `PdfGenerationError`（`lib/pdf/errors.ts`）の `reason`: `browser_launch_failed` / `print_page_unavailable` / `page_ready_timeout` / `pagination_failed` / `pdf_timeout` / `aborted`（1.12 版。`chart_timeout` を `page_ready_timeout` に改名し、`pagination_failed` を足した。11-5 §3.4）。サービスは 500 `PDF_GENERATION_FAILED` の `details.reason` に載せ、ログに出します（04 §5.10）。失敗時のログ（`pdf.export`、error、`status: failed`）には `detail` として `PdfGenerationError` の message を出します（Chromium 起動失敗時は例外の message 300 文字まで。印刷用 URL・トークン・氏名は含めない。PR #15）。1.12 版: 失敗のログにも比較の種類 `scope` を入れ、`PdfGenerationError` でない失敗の理由は `internal_error`（`detail` は例外の型の名前だけ）。氏名・ファイル名・画面の状態・印刷用 URL・トークンは出しません（11-5 1.1 版 §3.4）。

### 9.9 認可（PDF 印刷トークン）

04 §7.2 の契約（`issuePdfToken` / `verifyPdfToken`、HMAC-SHA256、`PDF_TOKEN_SECRET`、有効期限 120 秒、Firestore に保存しない）をそのまま採用します。本書の追加点:

- 印刷用ページはトークンの `mode` / `scope` とクエリの `mode` / `scope` / `teamCode` の一致を検証します（§9.4）。トークンだけを正とし、クエリは Chromium 側の URL 組み立ての便宜です。
- トークンは 1 回の生成で 1 個発行し、再利用しません。有効期限 120 秒は `maxDuration` 120 秒と同じで、関数終了後には使えません。
- `PDF_TOKEN_SECRET` は 04 D04-40 の追加依頼を本書も支持します（§11）。
- 1.12 版（M7 の PR-7.12。11-5 §3.5）: トークンに画面の状態 `view`（`encodeResultViewState(view).toString()` の文字。既定だけなら空の文字。1024 文字まで）を必須で足しました。印刷用ページは画面の状態をトークンの `view` からだけ読み、クエリに載せません（改ざんできない）。`view` の無い前の形のトークンは 404 です（検証のスキーマは余分なキーも許さない）。いちばん長い `view`（画面の状態の 7 項目をすべて既定でない値にしたもの）でも 141 字で、上限に届きません（11-5 1.1 版 §3.5）。

### 9.10 タイムアウト・失敗時の扱い

| 段階 | 上限 | 失敗時の `reason` |
|---|---|---|
| Chromium 起動 | 15 秒（コールドスタートを含む） | `browser_launch_failed` |
| 印刷用ページの取得（`networkidle0`） | 30 秒 | `print_page_unavailable` |
| 区切りの計算とページの組み立て（印刷用ページが `data-print-ready` か `data-print-error` を付けるまで。1.12 版。1.11 版までの「レーダー描画完了」を改めた） | 20 秒 | 時間切れは `page_ready_timeout`（1.12 版で `chart_timeout` を改名）、`data-print-error` は `pagination_failed`（1.12 版） |
| `page.pdf` | 20 秒 | `pdf_timeout` |
| 全体（サービスの `AbortSignal`） | 90 秒 | `aborted` |
| Route Handler の `maxDuration` | 120 秒（01 §5.4） | 打ち切り（500 にもならずに切れる。06 のダイアログはタイムアウトとして扱う）。1.12 版: 11-5 の作成中の表示は、どの失敗でも同じ失敗の表示にする（11-5 §2.4.6） |

- 失敗時は 500 `PDF_GENERATION_FAILED`（04 §5.10）。再試行は利用者操作に委ねます（自動再試行はしない。1 回で最大 90 秒かかるため）。
- 同一結果に対する同時ダウンロードは制限しません（状態を持たないため）。Firewall のレート制限（01 §8.4: IP あたり 1 分に 10 件）で抑えます。
- メモリ: Chromium のため関数メモリは 1 GB 以上を推奨します（設定方法は 01 の担当。§11）。
- 1.12 版（M7 の PR-7.12。11-5 §2.5.9・§3.4）: 印刷用ページの中の待ち（字体・画像・高さの安定。高さの安定は最長 8 秒）は、上の 20 秒の内側です。画面は作成中の表示でページを覆い、同時に 2 つ作りません（11-5 §2.4.4。サーバは今のまま制限しない）。

### 9.11 保存先（Cloud Storage for Firebase）とダウンロード URL の有効期限

設計判断 D07-21: 本フェーズでは **PDF を Storage に保存せず**、生成したバイト列を `GET …/pdf` の応答としてそのまま返します（04 §5.10 の「同期ストリーム返却を基本」に一致。00 §2.1「本フェーズでは PDF を Storage に保存しない」、00 §3.2 `FIREBASE_STORAGE_BUCKET` は任意）。

理由: (1) PDF は結果文書からいつでも再生成できる（01「PDF は再生成できる」）、(2) 氏名を含む PDF の保存先を増やさない方が個人情報保護（要件定義書 §9）に沿う、(3) 保存すると 24 時間削除のクリーンアップが必要になり、本フェーズの範囲を超える（10 K-04 により受検者の物理削除は行わないため、削除連動は不要）、(4) ダウンロードは管理者の 1 操作で完結し、URL を第三者に渡す要件が無い（要件定義書 §6.2 A-10）。

将来、保存が必要になった場合（例: 生成に時間がかかり非同期化する、同じ PDF を複数回配布する）の仕様を本書で確定しておきます。1.x 版で 01 §8.5 と 02 §9（Supabase Storage のポリシー）の食い違いを 01 側で確定した内容を、Cloud Storage for Firebase に読み替えたものです。方針は変えません: **利用者はバケットを直接読まず、サーバが発行する署名付き URL だけで取得する**。理由: (1) ダウンロードは 04 §5.10 の `POST …/pdf` が返す署名付き URL で行い、ブラウザが Firebase クライアント SDK で Storage を直接読む経路は無い（`lib/firebase/client.ts` は Storage を初期化しない。00 §3.3）ので、`storage.rules` は全拒否のままでよい（00 §2.1、D-28）、(2) 幹部の可視性（`admin` 役割には見せない）はルールで再実装せず、署名付き URL の発行時にサービスが `results` の可視性を確認する、(3) timestamp 付きのパスは同一結果の再生成で古いオブジェクトと衝突せず、24 時間削除の判定にも使える。

| 項目 | 内容 | 根拠 |
|---|---|---|
| バケット | 既定バケット（`FIREBASE_STORAGE_BUCKET`。00 §3.2）。パスの先頭を `pdf-exports/` にする | 00 §2.1、01 |
| オブジェクトパス | `pdf-exports/{organizationId}/{resultId}/{mode}-{timestamp}.pdf`（氏名を含めない。`timestamp` は UTC の `YYYYMMDDTHHmmssZ`） | 00 §2.1（kebab-case）、1.x 版 01 §8.5 の timestamp 付きキーを踏襲 |
| 書き込み | サーバ（Admin SDK。サービスアカウント）のみ | 00 §2.5 |
| 読み取り | 利用者はバケットを読めない。`storage.rules` は全拒否（`allow read, write: if false;`）のまま変えない。取得は署名付き URL のみ | 00 §2.1、D-28 |
| ダウンロード URL | Admin SDK（`bucket.file(path).getSignedUrl({ action: "read", expires })`）の署名付き URL。**有効期限 60 秒**。発行前にサービスが `results` の可視性（幹部の役割制限を含む）を確認する。実装時確認: Vercel 上のサービスアカウント（`FIREBASE_SERVICE_ACCOUNT_KEY`）で署名付き URL を生成できること（署名に秘密鍵が必要。Emulator では Storage を使わないため署名付き URL のテストは Preview で行う） | 04 §5.10 |
| API | 04 §5.10 の記載どおり `POST …/pdf` を追加して `{ "downloadUrl": "…", "expiresAt": "…" }` を返す（302 リダイレクトにしない） | 04 §5.10 |
| 保持 | 生成後 24 時間で削除。生成時に同一結果の古いオブジェクトを削除する方式（Cron 不要）。バケットのライフサイクルルール（1 日で削除）を併用できるかは実装時確認 | 01 |
| 削除連動 | 本フェーズは物理削除を行わない（10 K-04）ため不要。将来物理削除を設計する場合は `pdf-exports/{organizationId}/{resultId}/` 配下の削除を同じスクリプトに含める | 10 K-04、00 D-11 |
| 設定 | 1.x 版の Storage マイグレーション（`create_storage_pdf_exports.sql`）は廃止。保存を有効にする場合は 01 が `FIREBASE_STORAGE_BUCKET` を必須にし、`storage.rules`（全拒否）を CLI でデプロイする | 00 §3.2、§3.3 |

### 9.12 ローカル開発と CI

| 環境 | Chromium | 備考 |
|---|---|---|
| ローカル | 開発者の PC にある Chrome／Chromium、または E2E 用に導入済みの Playwright の Chromium（01 §6.2 `playwright install chromium`）。実行ファイルのパスは環境変数 `PDF_CHROMIUM_EXECUTABLE_PATH`（**本書で追加**。01 1.1 版 §4.1・§4.3 の `serverSchema` に `z.string().min(1).optional()` として反映済み。00 §3.2 には 00 1.1 版（D-27）で掲載済み。未設定ならローカルでは PDF 生成を「未設定」エラー（`browser_launch_failed`）にし、他の機能は動く） | `@sparticuz/chromium` は Lambda 系の Linux 向けで、macOS／Windows のローカルでは使わない |
| CI（GitHub Actions） | Playwright の Chromium（E2E のために既に導入。01 §6.2、08 §3.4.2）。`e2e.yml` で `pnpm exec playwright install --with-deps chromium` の後に、その実行ファイルのパスを `PDF_CHROMIUM_EXECUTABLE_PATH` に設定する（例: `echo "PDF_CHROMIUM_EXECUTABLE_PATH=$(node -e "console.log(require('@playwright/test').chromium.executablePath())")" >> "$GITHUB_ENV"`。08 §3.4.2 への追加依頼。§11。1.12 版: 例を今の `e2e.yml` と同じ `require('@playwright/test')` に直した（依存は `@playwright/test` だけで、`playwright` は直接読めない）。導入のコマンドも今の `e2e.yml` と同じ `--with-deps` 付きに直した（OS の依存のライブラリと書体も入る））。日本語フォントは印刷用ページの `@font-face`（§9.7）で読むため、08 §3.4.2 の `fonts-noto-cjk` は必須ではないが、ヘッダー・フッターの描画失敗時の保険として残してよい（1.12 版（M7 の PR-7.12）: ヘッダー・フッターは無くなった（11-5 §2.5.2）ので、この保険の理由も無くなった。今の `e2e.yml` は `fonts-noto-cjk` を入れていない。本番の Chromium（`@sparticuz/chromium`）に付く書体は Open Sans だけで、日本語は印刷用ページが読み込む同梱の Noto Sans JP で描く（§9.7）。CI・E2E の Chromium は端末のほかの書体でも描けるので、本番と同じ書体の組み合わせでだけ起きる崩れ（字体の読み込みより前に描いた日本語が空白で写るなど）は E2E では見つけられない。11-5 1.1 版 §2.5.8） | E2E の中で PDF ダウンロードを 1 回実行し、`application/pdf` と先頭バイト `%PDF-` を確認する（§10 PDF-01）。01 §4.1・§6.3 は 1.2 版で「Vercel には置かない（CI では `e2e.yml` が設定する）」に改版済み |
| Vercel Preview／本番 | `@sparticuz/chromium` | §9.13 |

### 9.13 自分自身へのアクセス（オリジン）と Preview の Deployment Protection

- Chromium が開く印刷用ページの URL のオリジンは、01 §4.3 の **`appBaseUrl()`** の値を使います（設計判断 D07-22。1.0 版の「受信リクエストの `Host` / `x-forwarded-proto` から組み立てる」は取り下げ）。`appBaseUrl()` は `NEXT_PUBLIC_APP_BASE_URL` があればその値、無ければ `https://${VERCEL_URL}`（Preview のデプロイごとの URL。01 §4.2）、どちらも無ければ `http://localhost:3000` を返すため、Preview ごとに変わる URL でも動きます。`lib/services/pdf-export.ts` が `appBaseUrl()` を呼び、`RenderResultPdfArgs.origin` に渡します。受信ヘッダーを使わない理由: (1) 04 §2.10 の `RequestMeta` は `requestId` / `ipAddress` / `userAgent` のみで `Host` / `x-forwarded-proto` を持たない、(2) 受信 `Host` から組み立てると、`Host` が改ざんされたリクエストで **印刷トークン付きの URL を外部ホストへ送る** 経路になり得る（トークンは 120 秒有効で、受け取ったホストが印刷用ページを開ける）。`appBaseUrl()` は環境変数（Vercel が設定する自ドメイン）だけを根拠にするため、この経路がありません。
- 01 §5.2 は Preview を Vercel Authentication で保護します。この状態では Chromium の自己アクセスも認証画面に遮られます。対処: Vercel の「Protection Bypass for Automation」を有効にし、Vercel が提供する環境変数 `VERCEL_AUTOMATION_BYPASS_SECRET`（01 1.1 版 §4.1 の派生表・§4.3 の `serverSchema` に反映済み。00 §3.2 には Vercel の自動設定変数として追記しない（01 D01-30））の値を `serverEnv()` から読み、`x-vercel-protection-bypass` ヘッダーに載せて印刷用ページを取得します（`lib/pdf/protection-bypass.ts` の `protectionBypassHeaders()` → `page.setExtraHTTPHeaders`）。本番では不要（変数が無ければ空のヘッダー集合を返す）。この設定は 01 §5.2・§7.2（D01-31）で確定済みです。推定: 変数名・ヘッダー名は Vercel の機能名から推定したもので、実装時に Vercel のドキュメントで確認します（D07-23）。
- 印刷用ページは外部リソースを読み込みません（01 §8 のセキュリティヘッダー（CSP）が Chromium にも適用される。フォントも同一オリジン。§9.7）。

## 10. テスト観点（08 への引き渡し）

08 分冊が実装します。本書は観点のみ列挙します。

| ID | 対象 | 観点 |
|---|---|---|
| AI-01 | 疎通確認（手動、実装初期に 1 回） | `client.models.list()` で `AI_MODEL` が利用可能なこと。§4.2 のパラメータで 1 回生成し、400 が出ないこと（`temperature` 等を送っていないこと、`output_config.format` が受理されること） |
| AI-02 | トークン計測（手動） | `countTokens` で system 指示とユーザー入力の実測値を取り、§8.2 の概算を置き換える |
| AI-03 | `buildMessages` | §2.4 のユーザー入力とスナップショット一致（T-06 の `ScoreResult` を入力）。負値の 0 置換、`formatStep`、信頼係数の四捨五入、`shortLabel` の使用。同じ入力で同じ文字列（純関数） |
| AI-04 | プロンプト定数 | `RECRUITMENT_V1.system` が付録D §3 の本文と、D07-03 の 1 語（コンタクター→コンダクター）以外で一致すること（付録D をテストのフィクスチャとして読み込み差分を検査）。「感性解放型」がプロンプト定数以外のコード・マスタに出現しないこと（00 §1.11 の 8 番） |
| AI-05 | zod スキーマ | 付録D §2 の例が通る。`levers` の順序違反・0 個の配列・enum 外の判定値・余分なキー（`.strict()`）が失敗する。5 個の `strengths` は通る（D07-07）。`parseAiOutputText()` がコードフェンス付きテキスト・先頭が `{` でないテキスト・不正 JSON を `invalid_json` で拒否し、例外メッセージに入力テキストを含めない（08 U-10 に対応） |
| AI-06 | Anthropic provider（モック） | SDK の `fetch` をモックした応答で `parsed_output` を得られること。`stop_reason = refusal` / `max_tokens` が `refusal` / `truncated` になること。429 / 500 / 接続エラーが §4.6 の `reason` に写ること。`AbortSignal` 発火で `timeout` になること。1.11 版: 今の形では、応答の `text` のブロックから `parseAiOutputText` で出力を得ること（`parsed_output` は使わない。§4.2 の 1.11 版の注記）と、経年比較の要求の形（`max_tokens` 32000・`thinking` の `display: "omitted"`・経年比較の `format`。11-6 の M7-ai-18） |
| AI-07 | stub provider | 決定的な出力、`failWith` の動作、`delayMs`、`model` が `options.model` と一致、`respondentName = "__INVALID_JSON__"` で `invalid_json` の `AiProviderError` を投げる（D07-24。08 I-43 の前提）。1.8 版: `generate("training", …)`・`generate("longitudinal", …)` が `config_error`（PR-7.9）。1.9 版: 育成・定着の出力がスキーマに合うこと、`verdict` の規則（離職リスクの平均の境目、サインの数、1 つで 1 段上げて非常に高いで止まること、`match` と `support` の対応）、育成・定着でも `__INVALID_JSON__` で `invalid_json` になること（11-6 の M7-ai-36・42 の前提）。1.11 版: 経年比較の出力がスキーマに合い、同じ入力で同じ出力になること、`ev` と `top.ref` の決め方、経年比較には `__INVALID_JSON__` を当てないこと（11-6 §3.7.3 の 1.4 版） |
| AI-08 | サービス結合（04 と共同。Firestore Emulator 上） | `completed` 後の `aiAnalyses` 文書のフィールド（§7.1）、`output` が provider の `output` と一致（`verdict` の map を含む）、`rawText` の保存、`results.latestAiAnalysisId` の更新と `aiGenerationStatus == "completed"` が同一バッチで反映される、失敗時に文書が作られず `results.aiGenerationError == reason` |
| AI-09 | ログ | ログ行に氏名・生テキスト・API キーが含まれないこと（`summary` の文字列がログに現れない）。1.8 版: `ai.generate` に `kind`・`maxTokens` があること（11-6 の M7-ai-36） |
| AI-10 | 種類ごとの API と状態（1.8 版。11-6 §5） | 11-6 の M7-ai-18（種類ごとの `max_tokens`・種類の違う版の `config_error`）・M7-ai-24・25（日次上限が無い）・27（責任者の受験の 409）・28（有効でない種類の 503）・32〜34・36 と、E2E の M7-ai-38・40・42・44・50（PR-7.9 の分）。1.9 版: 育成・定着の分（11-6 の M7-ai-06・08・17・18・19・26・28・33・34・36。11-6 §5 の「PR-7.10 での見方」）。1.11 版: 経年比較の分（11-6 §5 の「PR-7.11b での見方」。実機の H-12・M7-ai-45 は承認の PR） |
| PDF-01 | E2E（Playwright、CI） | 詳細画面からダウンロード（`full` / `restricted`）し、`Content-Type: application/pdf`、先頭 `%PDF-`、`Content-Disposition` のファイル名に氏名が無いこと。1.12 版（M7 の PR-7.12。11-5 §5）: E2E は M7-compare-39〜41（ポップアップから全画面・非表示の PDF を保存し、保存したファイル名は「{氏名}様_診断結果.pdf」（非表示は「（評価・リスクなし）」付き）、すべてのページが A4）。上の「ファイル名に氏名が無いこと」は 10 K-39 Q-30 で改めた。`application/pdf`・先頭 `%PDF-`・`Content-Disposition`（`filename="result.pdf"` と `filename*`）は結合テストの M7-compare-29 |
| PDF-02 | 実機確認（Preview） | 日本語が正しく描画される（豆腐が無い）。A4 縦、ヘッダー・フッター、ページ番号。レーダー 4 個が描画され、色が画面と一致（信頼係数 90% が緑系、リスク 90% が赤）。1.12 版（M7 の PR-7.12）: 手動確認 M7-compare-46・47・48（Vercel Preview。日本語と折りたたみの矢印が欠けた字形にならない、右端が切れない、改ページ、作成の時間と大きさ）と 11-7 の M7-keinen-52。上の「ヘッダー・フッター、ページ番号」と「レーダー 4 個」は当たらない（ヘッダー・フッターは付けない。グラフは 16の特性のレーダーと育て方・接し方の小さいレーダーの自作の SVG）。残る（PR-7.12 の依頼主の手動確認の結果を書き足す） |
| PDF-03 | `restricted` | PDF のテキスト抽出（08 が選ぶ PDF 解析ライブラリ）で「評価」「合致度」「リスク」の見出しと数値が含まれず、AI 解説（セクション 7 の見出し・7 ブロック・免責表示。1.8 版: AI 解説の領域（採用向けの表示の全体）と目次の「AI解説」）も含まれず、立ち位置が含まれること（D07-15）。同じ結果の `full` では AI 解説（`completed` の場合。1.8 版: 採用向けの表示の全体。PR-7.12 まで表示中のタブにかかわらず採用向け）が含まれること。1.12 版（M7 の PR-7.12）: 単体テストの M7-compare-15（`visibilityForMode(mode)`。08 の U-14 の置き換え）、E2E の M7-compare-41（非表示の PDF に組織との合致度・注意したいリスク・リスクと AI 解説（タブ・目次の「AI解説」）が無く、組織内のポジションの名前がある）と 11-6 の M7-ai-43、結合テストの M7-compare-32 と 11-6 の M7-ai-35（非表示では `ai` が `null` で `aiAnalyses` を読まない）。全画面の AI 解説は表示中のタブの 1 種類（上の「PR-7.12 まで表示中のタブにかかわらず採用向け」は当たらない） |
| PDF-04 | 認可 | トークン無し・改ざん・期限切れ・`resultId` 不一致で印刷用ページが 404。`admin` の管理者が発行したトークンで幹部の結果を開くと 404。管理者 Cookie だけでは印刷用ページを開けない。1.12 版（M7 の PR-7.12）: 結合テストの M7-compare-33（I-47 の (a)〜(h) と、トークンの `view` の書き換え）と単体テストの M7-compare-16（`view` の往復・書き換え・1025 文字と、`view` の無い前の形のトークン） |
| PDF-05 | 母集団 0 件 | `scope` 指定で 409 `POPULATION_EMPTY`（Chromium を起動しない）。1.12 版（M7 の PR-7.12）: 0 人の比較組織も 409 にせず、0 人の表示のまま PDF にする（04 D04-35 を取り下げた）。結合テストの M7-compare-30（`renderResultPdf` が呼ばれ、トークンの `scope` がそのチームで、印刷用ページの比較は 0 人の状態）と E2E の M7-compare-42（0 人のチームの文）。上の 409 は当たらない |
| PDF-06 | 失敗 | 印刷用ページが 500 を返す・レーダーが描画されない（`data-print-ready` が付かない）ケースで 500 `PDF_GENERATION_FAILED` と `reason`、`browser.close()` が呼ばれること。1.12 版（M7 の PR-7.12）: 単体テストの M7-compare-17（印刷用ページが `data-print-error` を付けると `pagination_failed`、準備の印が付かないと `page_ready_timeout`、`browser.close()` が 1 回。上の「レーダーが描画されない」は、区切りの計算とページの組み立ての待ちに読み替える）と E2E の M7-compare-43（PDF の API の 500 と通信の失敗で失敗の表示）。1.14 版: サーバの本物の失敗（比べる組織の、ほかの人の結果が読めない）でも、ID の無い E2E（`ai-and-pdf.spec.ts`）で、PDF の API が 500 と `print_page_unavailable` を返して失敗の表示になり、ファイルが保存されず、直ったあとは作れることと、印刷用ページが 500 で失敗の画面（§9.4）を出し、書体を読み込まないことを確かめる |
| PDF-07 | ローカル | `PDF_CHROMIUM_EXECUTABLE_PATH` 未設定時に PDF 以外の機能が影響を受けず、PDF は 500 `PDF_GENERATION_FAILED`（`reason = browser_launch_failed`）になること。1.12 版（M7 の PR-7.12）: 結合テストの M7-compare-34（今のまま。失敗のログに理由と比較の種類があり、どのログにも氏名とファイル名が無いことも確かめる） |
| PDF-08 | 関数サイズ・同梱（Preview のビルドログ、CI） | PDF の Route Handler の関数サイズが 01 §5.4 の上限（展開後 250 MB）に収まり、`public/fonts/` のフォントが関数バンドルに含まれていないこと（§9.7 の推定の確認）。`ci.yml` の build 後に `.next/server/app/api/v1/admin/results/[resultId]/pdf/route.js.nft.json` に `chromium/bin/chromium.br` が含まれることを grep で確認する（PR #15）。1.12 版（M7 の PR-7.12）: 変えていない（`ci.yml` の build の後の確かめのまま） |

## 11. 他分冊への引き渡し事項

| 宛先 | 事項 |
|---|---|
| 00（共通定義） | 反映済み（00 1.1 版）: (1) §3.6 の `AiProvider` を本書 §5.1 の形（`GenerateOptions`（`signal` 付き）、`AiGenerateResult`、`name` のユニオン `"anthropic" \| "stub"`）に更新。(2) §3.2 に `PDF_CHROMIUM_EXECUTABLE_PATH` と `PDF_TOKEN_SECRET` を掲載（D-27）。`VERCEL_AUTOMATION_BYPASS_SECRET` と `VERCEL` は 01 D01-30 のとおり載せない。残る依頼はない |
| 01（構成） | (1) `AI_MODEL` の初期値 `claude-opus-5`、`AI_PROMPT_VERSION` の初期値 `recruitment-v1`（`.env.example` に記載。01 1.1 版 §4.1 で反映済み）。(2) 起動時検証に「`AI_PROMPT_VERSION` が `PROMPT_REGISTRY` に存在する」を追加（§2.2。01 1.1 版 §4.3 で反映済み）。(3) 環境変数 `PDF_CHROMIUM_EXECUTABLE_PATH`（任意）と `VERCEL_AUTOMATION_BYPASS_SECRET`（Vercel 自動設定、Preview 専用）は 01 1.1 版 §4.1・§4.3 の `serverSchema`（`z.string().optional()`）に反映済みであることを確認した。追加の依頼: §4.1 の `PDF_CHROMIUM_EXECUTABLE_PATH` の設定場所「Vercel・CI には置かない」を「Vercel には置かない（CI では `e2e.yml` が Playwright の Chromium のパスを設定する。08 §3.4.2）」に改める（§9.12）。(4) PDF 生成方式を `puppeteer-core` + `@sparticuz/chromium` で確定（D07-16）。関数メモリ 1 GB 以上（§9.10）。(5) Preview の Deployment Protection に対する Protection Bypass for Automation の有効化（§9.13、D07-23。01 D01-31 で確定済み）。(6) `public/fonts/` に Noto Sans JP（OFL）を同梱（§9.7。01 §2 で反映済み。サブセット化はしない）。(7) 印刷用ページに `X-Robots-Tag: noindex` と `Referrer-Policy: no-referrer`（§9.4）。(8) Cloud Storage for Firebase は本フェーズでは使わない（`FIREBASE_STORAGE_BUCKET` は任意。`storage.rules` は全拒否。D07-21、00 §2.1・§3.2）。(9) `PDF_TOKEN_SECRET` の追加（04 D04-40）を支持。(10) 本書は環境変数を `serverEnv()` / `isVercel()` / `appBaseUrl()`（01）経由でのみ読み、`process.env` を直接読まない（§5.2、§9.8、§9.13）。(11) 将来 PDF を Storage に保存する場合の仕様は本書 §9.11（`pdf-exports/{organizationId}/{resultId}/{mode}-{timestamp}.pdf`、利用者は読み取り不可・Admin SDK の署名付き URL 60 秒のみ、ライフサイクル 24 時間）を正とし、01 は Storage の設定（バケット、`storage.rules` のデプロイ、サービスアカウントの署名権限）だけを持つ。(12) Firebase Auth のメールテンプレートと同様、AI 解説・PDF に Firebase 固有の設定は無い |
| 02（Firestore データモデル） | **1.4 版: (1)〜(4) は 02 2.1 版 §3.5・§3.6・§8.6・§14 に反映済み**（`generatedBy` の名称も 02 §3.6 で確定）。(1) `aiAnalyses` のフィールドは §7.1 の表（`provider` の値は `anthropic` / `stub`、`output` は付録D §2 のキーのままの map、`verdict` の別フィールドへの抜粋はしない、`usage`・`stopReason`・`requestId`・`reliability`・`generatedBy` を持つ、`createdAt` が生成日時）。1.x 版の `raw_json`・`verdict_*`・`generated_at` は廃止。(2) `results` の AI 関連フィールドは `aiGenerationStatus`（00 §1.8 の 4 値）、`aiGenerationError`（§4.6 の `AiFailureReason` の文字列または `internal_error` のみ。自由文は保存しない）、`aiGenerationStartedAt`（滞留検知用。04 D04-34）、`latestAiAnalysisId`。名称は 02 が確定してよいが、本書・04・06 は上記の名称で参照している。(3) `aiAnalyses` の作成と `results` の更新を同一バッチで行うリポジトリ関数を用意する（§7.1）。(4) 1.x 版の Storage マイグレーション（`create_storage_pdf_exports.sql`）と `pdf_exports_select_same_org` ポリシーは廃止（Firebase では `storage.rules` 全拒否のみ。§9.11） |
| 03（採点） | AI 入力の整形規則を §2.3 で確定（相性・リスクの負値は 0、資質の 100 超はそのまま、信頼係数は四捨五入、16 尺度は `formatStep`）。`lib/presentation/rounding.ts` の `formatStep` と `negative-values.ts` の `clampForSlider` / `clampPercent` を `lib/ai/input.ts` から再利用する |
| 04（API・services） | **1.4 版: (1)〜(8) は 04 2.0〜2.1 版に反映済み**（(5) は「トークンの `role` で再検証。`adminUsers` は再読しない」に本書側を合わせた。(8) は `countAiAnalysesSince()` の `count()` 集計で確定）。(1) `GenerateOptions.signal` を受け取る（§4.2、§5.1）。(2) 失敗理由は `AiProviderError.reason`（§4.6）を保存し、`details.reason` に載せる。Firestore の書き込みエラー等は `internal_error`。402（課金）は `auth_error` かつ `retryable: false`（§4.6）。(3) 監査ログ `result.ai_generate` の `details` に `inputTokens` / `outputTokens` を追加（§4.8）。(4) `exportPdf` は **`appBaseUrl()`（01 §4.3）** でオリジンを求め（`RequestMeta` からは求めない。D07-22）、`issuePdfToken` → `renderResultPdf`（§9.8）の順で呼び、全体 90 秒の `AbortSignal` を渡す（§9.10）。(5) 印刷用ページのデータ取得関数 `lib/services/print-data.ts`（Admin SDK + アプリ層の可視性再検証。トークンの `role` を `Viewer` として 02 のリポジトリ関数に渡す）を本書側が実装する（§9.4）。(8) 日次上限の件数の数え方は `countAiAnalysesSince()`（02 Q14）で確定（§6.4。1.8 版で日次上限は廃止した。D07-26）。(6) 管理者認証ミドルウェアから `/admin/results/*/print` を除外（§9.4）。(7) 非同期化する場合の変更点は §6.5。1.12 版（M7 の PR-7.12。11-5 §3.4〜§3.6）: `exportPdf` は受検者の氏名からファイル名を作り（ログに出さない）、印刷トークンに画面の状態 `view` を入れ、比較組織の母集団の 0 件の確かめ（409。04 D04-35）をやめた（04 2.13 版 §5.10・§7.2）。印刷用ページのデータ取得は (5) の `print-data.ts` の `loadPrintData`（§9.4）で、結果詳細と同じ監査ログを書かない取得 `loadResultDetailBase` を共用する（04 2.13 版 §8.3） |
| 05（受検者画面） | 影響なし（受検者は AI 解説・PDF に触れない） |
| 06（管理者画面） | (1) `PdfSectionVisibility` は `lib/pdf/visibility.ts` に置き、各セクション部品が `visibility?` を受け取る（§9.5）。(2) 第二候補は PDF で続けて印字（D07-18）。(3) AI 解説は `completed` **かつ `full`** のときのみ掲載し、**`restricted` では掲載しない**（D07-15）。06 §3.5.11 の提案「`restricted` でも掲載する（判定はリスク値ではないため）」は、付録D §3 が `cautions` へのリスク数値の引用を必須としている（「最低 3 箇所は実際の数値を引用する」）ため不採用。06 は 1.2 版で §3.5.11・§9 を本書に合わせて改版済み（06 D06-29）。(4) `PrintReadyMarker` のために `TraitRadar` / `AptitudeRadar` / `SocialStyleRadar` が `onMounted?: () => void` を受け取れるようにする（§9.6。06 1.1 版で反映済み）。(5) `DonutGaugeProps.size = 96` を PDF で使う。(6) 06 §9 の依頼により `PdfSectionVisibility.showPosition`（当面 `true`）を 1.2 版で追加した（§9.5、06 D06-26）。1.12 版（M7 の PR-7.12）: (1) は 11-5 §3.8 の形（`visibilityForMode(mode)`。`visibility` は 11-4 の `ResultDetailBody` が受け取る。§9.5）、(2) は D07-18 の 1.12 版（第二候補は画面の状態に従う）、(3) は D07-15 の 1.12 版（全画面の PDF は表示中のタブの 1 種類）に改めた。(4)・(5) は、ApexCharts とドーナツゲージを使わなくなった（10 K-23）ので当たらない（`PrintReadyMarker` は消した。§9.6）。(6) は 10 K-15 で載せることに決まった。ダウンロードのポップアップと作成中・失敗の表示は 11-5 §2.4 |
| 08（テスト） | §10 の AI-01〜AI-09、PDF-01〜PDF-08。08 §9 の「07 が確定すべき事項」への回答: (1) AI 出力検証のファイル名は **`lib/ai/schema.ts`** を正とし、08 §2.6 PR-5.1 と U-10 の `lib/ai/validate.ts` を `schema.ts` に改版する。(2) 構造化出力（方式 A）を使い、U-10 のスキーマは `AiAnalysisOutputSchema` と同一定義（D08-10 のとおり二重管理しない）。方式 C・stub 用のテキスト検証は同ファイルの `parseAiOutputText()`（§3.2）で、U-10 の「コードフェンス付きテキスト・先頭が `{` でないテキスト・余分なキーを拒否」はこの関数と `.strict()` で満たす。(3) stub の不正 JSON モードは D08-22 の提案どおり `respondentName = "__INVALID_JSON__"` で切り替える（D07-24、§5.4）。(4) U-12 の stub の `model` は `options.model`（`AI_MODEL` の値）で一致。(5) U-11 の「未置換の山括弧が残らない」は、テンプレートを `{{...}}` 形式で保持する（§2.3）ため「**未置換の `{{`／`}}` が残らない**」に改める（付録D の山括弧はそもそもテンプレート定数に無い）。(6) フォントは `public/fonts/` に置き、サブセット化しない（§9.7）。R-03 / D08-09 の「`lib/pdf/fonts/` に同梱、サブセット化を検討」と R-04 の「Chromium + フォント」を、「`public/fonts/`（静的配信、関数バンドル外）、R-04 の対象は Chromium のみ」に改版する。(7) `e2e.yml`（§3.4.2）に Playwright の Chromium の実行パスを `PDF_CHROMIUM_EXECUTABLE_PATH` に設定するステップを追加する（§9.12）。(8) E-21 の `restricted` の検査に「AI 解説が含まれない」を加える（PDF-03）。1.12 版（M7 の PR-7.12）: PDF のテストは 11-5 §5・11-6 §5・11-7 §5 の ID に置き換えた（§10 の PDF-01〜08 の 1.12 版。E-21 は M7-compare-39〜43 など、H-04 は M7-compare-46・47、PF-07 は M7-compare-48。08 2.19 版）。(7) の `e2e.yml` のステップは今のまま |

## 12. 未確認事項・設計判断一覧

00 §8 の D-xx を踏襲したものと、本書で追加した D07-xx を一覧化します。

| ID | 区分 | 内容 | 本書での仮置き | 影響分冊 |
|---|---|---|---|---|
| D-09 | 設計判断（依頼主確認事項） | 合致度の色分け | PDF でも既存どおり（付録C §7）。信頼係数のみ緑系逆順（06 の色関数を再利用。§9.5） | 06、07 |
| D-10 | 設計判断 | AI 生成状態 `failed` | `AiFailureReason` を `results.aiGenerationError` に保存し、「再試行」で `generating` に戻す（§6.2、§6.4）。1.8 版: 種類ごとの理由の項目に保存し、失敗の枠の下の同じ生成ボタンで作り直す（11-6 §2.3.4） | 02、04、07 |
| D-17 | 未確認（要件定義書 §12） | AI 連携のモデル名・生成パラメータ | `claude-opus-5`、`max_tokens 16000`（1.8 版から種類ごと: 採用向け 16000・育成・定着 16000・経年比較 32000。K-25）、適応思考、`effort high`、構造化出力、`temperature` 等は送らない（§4.1、§4.2。skill の記載を根拠） | 07 |
| D-18 | 未確認（要件定義書 §12） | PDF の実際のレイアウト | 同じセクション・順序・図・文言を A4 縦に再配置（§9.1、§9.5）。ピクセル一致は目標にしない。1.12 版（M7 の PR-7.12）: 10 K-26 で改めた。画面（幅 1200px）と同じ見た目を、A4 縦・余白 10mm・縮尺 0.598 で写す（11-5 §2.5.2）。参照元の PDF の実物は今も未確認（11-5 §6 の 2）で、見た目と改ページは手動確認 M7-compare-46・47 で見る（残る（PR-7.12 の依頼主の手動確認の結果を書き足す）） | 07、11-5 |
| D-20 | 推定 | 付録D の「コンタクター」 | 「コンダクター」に修正して転記（D07-03） | 07 |
| D07-01 | 設計判断 | 付録D の「JSON のみ」指示を構造化出力採用後も残す | 残す（将来の provider 差し替えの保険） | 07 |
| D07-02 | 設計判断 | `AI_PROMPT_VERSION` の初期値 | `recruitment-v1` | 01、07 |
| D07-03 | 推定（D-20 の確定） | 付録D プロンプトの誤記修正 | 「コンタクター」→「コンダクター」の 1 語のみ修正。他は一字一句そのまま | 07、08 |
| D07-04 | 設計判断（依頼主確認事項） | 付録D の「資質タイプ（各0〜100）」の範囲記載（実際は 0〜約 150）と、100 超の値の渡し方 | プロンプトの記載はそのまま残し、値は 100 を超えてもそのまま渡す（付録D は資質を相対比較にしか使わず絶対閾値が無い。画面の表示値と一致させる。§2.3 補足）。記載を実態に直すなら `recruitment-v2` として追加 | 07 |
| D07-05 | 設計判断 | AI 入力の整形（相性・リスクの負値の 0 置換、信頼係数の四捨五入、`formatStep`、短縮名） | §2.3 の表。負値の置換は「画面の表示値と一致させ、付録D の絶対閾値の判定結果を変えない」基準（D07-04 と同じ基準） | 03、07、08 |
| D07-06 | 設計判断 | JSON 出力の強制方式 | 構造化出力（`output_config.format` + `messages.parse`）。strict tool use は代替経路。1.11 版: 今は `messages.create` に同じ `format` を渡し、`text` のブロックを `parseAiOutputText` で検証する（§4.2 の 1.11 版の注記） | 07 |
| D07-07 | 設計判断 | 配列個数の検証 | 付録D の個数指定より緩い上限で受け入れ、0 個と `levers` の順序違反のみ失敗 | 07、08 |
| D07-08 | 決定済み（10 K-03） | コスト重視のモデル代替 | `claude-opus-5` で確定。`claude-sonnet-5` への切替は環境変数のみで可能だが、依頼主は現時点で不要と判断 | 07 |
| D07-09 | 設計判断（実測後に判断） | `effort` の値 | `high`。実測後に `medium` へ下げる余地 | 07 |
| D07-10 | 未確認（SDK 仕様） | リクエストオプション `signal` の可否 | 使えれば `signal` + `maxRetries 1`。使えなければ `timeout 240 秒` + `maxRetries 0` | 04、07 |
| D07-11 | 設計判断（実測後に再判断） | プロンプトキャッシュ | system ブロックに 5 分 TTL の `cache_control` を付ける。命中条件は「前回の生成開始から 5 分以内に次の生成を開始」（生成時間も TTL を消費する。skill）。生成時間の実測（§4.8 `elapsedMs`）と `cache_read_input_tokens` を見て、命中しない運用なら 1 時間 TTL を再検討（§4.4） | 07 |
| D07-12 | 設計判断（依頼主に周知） | サーバ側フォールバック（`fallbacks`） | 本フェーズでは採用しない。拒否は `failed` + 再試行 | 07 |
| D07-13 | 設計判断 | 生成のトリガー | 管理者のボタン押下のみ。送信時に自動生成しない | 04、07 |
| D07-14 | 設計判断 | 意図的な再生成機能 | 作らない（必要なら owner 限定の `force` を 04 に追加） | 04、07 |
| D07-15 | 設計判断（依頼主確認事項。10 K-16・K-24 で決まった。1.12 版で改めた） | AI 解説の PDF 掲載 | `completed` かつ `full` のときのみ掲載し、**`restricted` では掲載しない**（付録D §3 が `cautions` へのリスク数値の引用を必須としており、`teichaku_risk` の判定も印字されるため。§7.2）。06 §3.5.11 の「`restricted` でも掲載」提案は不採用。依頼主が「`restricted` でも掲載する」と明示的に確認した場合のみ `visibilityForMode()` の 1 行で切り替える。1.12 版（M7 の PR-7.12。10 K-24・K-26、11-5 §2.5.6、11-6 §2.12）: 非表示（`restricted`）の PDF に載せないことは 10 K-16・K-24 で決まった。全画面の PDF には、画面の状態の表示中のタブの 1 種類（表示上の役職が責任者の受験は経年比較のタブだけ）を、生成前の案内・生成中・生成済み・失敗のどれでもそのときの状態で載せる（上の「`completed` かつ `full` のときのみ」と「`visibilityForMode()` の 1 行で切り替える」は当たらない。11 総論 2.5 の表。§7.2） | 06、07、08、11-5、11-6 |
| D07-16 | 設計判断（01 D01-04 の確定） | PDF 生成方式 | `puppeteer-core` + `@sparticuz/chromium`。`@react-pdf/renderer` と外部サービスは不採用。1.12 版（M7 の PR-7.12）: 10 K-26（サーバで作り、見た目を参照元に合わせる）でも、この方式のまま（§9.2） | 01、07 |
| D07-17 | 設計判断（実機確認で調整。1.12 版で 10 K-26 により改めた） | A4 の余白・本文幅・レーダーのサイズ | 上下 14 mm 左右 12 mm、本文 186 mm、レーダー 320 / 280 px。1.12 版（M7 の PR-7.12。11-5 §2.5.2）: 上下左右 10 mm（写す範囲 190 × 277 mm）。写す範囲の幅 1200 px で描き、縮尺 0.598 で印刷する。ヘッダー・フッター・ページ番号は付けない。グラフの大きさは画面と同じ（11-4）。上の値は当たらない（§9.5） | 07、11-5 |
| D07-18 | 設計判断（06 の提案を採用。1.12 版で 10 K-26 により改めた） | 育成方法の第二候補 | PDF では第一候補・第二候補を続けて印字。1.7 版（M7 の PR-7.8b）: 印刷用ページは 11-4 の部品の印刷の形で描き、画面の状態は既定（育て方の第二候補は出さない、接し方のタイプ別の接し方はドライビングのタブの文 1 つ）で、ApexCharts は使わない。本項の改版は PR-7.12（11-5。10 K-26）。1.12 版（M7 の PR-7.12。11-5 §2.5.3）: 第二候補は画面の状態に従う（画面で出していれば描く）。接し方のタブ・たたみ方・16の特性の並び・項目の説明も画面の状態のとおりに描く。上の「第一候補・第二候補を続けて印字」と、1.7 版の「画面の状態は既定」は当たらない（§9.5） | 06、07、11-5 |
| D07-19 | 設計判断 | グラフの取り込み | ApexCharts の SVG をベクターのまま印刷。PNG 化しない。1.7 版（M7 の PR-7.8b）: グラフはすべて自作の SVG と CSS（10 K-23）で、印刷用ページも同じ部品の SVG をベクターのまま印刷する（PNG 化しないのは同じ）。ApexCharts は使わない。本項の改版は PR-7.12（11-5）。1.12 版（M7 の PR-7.12。11-5 §2.5.2・§2.5.9）: 1.7 版の形で確定した（自作の SVG をベクターのまま印刷し、PNG にしない）。描き終わりの待ちは、印刷用ページの `PdfPaginator` が字体・画像・高さの安定を待つ形（§9.6） | 06、07 |
| D07-20 | 未確認（Chromium 環境のフォント）＋ 推定（`public/` は関数バンドル外） | 日本語フォント | Noto Sans JP（OFL）を `public/fonts/` に同梱し印刷用ページの `@font-face` で読み込む。サブセット化しない（AI 解説の任意文字の豆腐化を避ける。§9.7）。`public/` が関数バンドルに含まれないことは Preview のビルドログで確認（PDF-08）。1.12 版（M7 の PR-7.12）: 本番の `@sparticuz/chromium`（153.0.0）に付く書体は Open Sans だけで、日本語は同梱の Noto Sans JP で描く（§9.7）。印刷用ページは、写す範囲を字体の読み込みまで隠す（11-5 1.1 版 §2.5.8）。1.13 版（M7 の PR-7.13a）: 管理画面と印刷用ページは Inter（`@fontsource/inter` 5.3.0）と Montserrat（`@fontsource/montserrat` 5.3.1）も同梱して読み（11-8 §2.2.2、01 §3.2）、書体の並びが Inter で始まる要素の数字・英字は Inter で写る。`PdfPaginator` は Noto Sans JP に加えて Inter の 400〜900 も読み込んでから写す範囲を見せ、見せたあとに `document.fonts.ready` をもう一度待つ（§9.6・§9.7、11-5 1.2 版 §2.5.9） | 01、07、08 |
| D07-21 | 設計判断（1.3 版で Cloud Storage for Firebase に読み替え） | PDF の Storage 保存 | 本フェーズは保存せず同期ストリーム返却（00 §2.1、§3.2 と一致）。保存する場合の仕様は §9.11 に確定（既定バケットの `pdf-exports/{organizationId}/{resultId}/{mode}-{timestamp}.pdf`、`storage.rules` は全拒否のまま、Admin SDK の署名付き URL 60 秒のみ、24 時間削除。署名付き URL の生成可否は実装時確認） | 01、02、04、07 |
| D07-22 | 設計判断 | 印刷用ページのオリジン | 01 §4.3 の `appBaseUrl()`（`NEXT_PUBLIC_APP_BASE_URL`、無ければ `https://${VERCEL_URL}`）を使う。受信 `Host` からは組み立てない（`RequestMeta` に `Host` が無く、`Host` 改ざんで印刷トークン付き URL が外部へ送られる経路を作らないため。§9.13） | 04、07 |
| D07-23 | 推定（Vercel の機能名） | Preview の Deployment Protection の回避 | Protection Bypass for Automation と `x-vercel-protection-bypass` ヘッダー（値は `serverEnv().VERCEL_AUTOMATION_BYPASS_SECRET`）。実装時に確認 | 01、07 |
| D07-24 | 設計判断（08 D08-22 の提案を採用） | stub provider の不正 JSON モード | `respondentName = "__INVALID_JSON__"` のとき、コードフェンス付きテキストを `parseAiOutputText()` に通して `invalid_json` を発生させる。環境変数は増やさない。実 provider には分岐を置かない（§5.4）。1.9 版: 育成・定着にも当てる（経年比較は氏名を入力に持たないので当てない。11-6 §3.7.3） | 07、08 |
| D07-25 | 設計判断（1.3 版。10 K-06） | `aiAnalyses` の保存形 | 検証済み JSON を `output` map にそのまま保存し、`verdict` 3 種の別フィールドへの抜粋（1.x 版の `verdict_*` 列）と `raw_json` を廃止する（§3.3、§7.1）。理由: Firestore は map の入れ子をそのまま保存・読み戻しでき、判定 3 種で横断集計する要件が本フェーズに無い。`rawText`・`usage`・`stopReason`・`requestId` は 00 §2.2 のとおり保存する。`aiAnalyses` の作成と `results` の更新は同一バッチで行う | 02、04、07、08 |
| D07-26 | 設計判断（1.8 版。10 K-25、11-6 §2.10） | AI 解説の生成の日次上限（D07-09 の `effort` とは別の判断） | 廃止する（組織あたり 1 日 200 回と 429 `AI_DAILY_LIMIT_EXCEEDED` を消す。参照元に回数の上限は無い）。費用は Anthropic Console の利用上限で管理する（01 D01-15・D01-17）。`countAiAnalysesSince` と 02 Q14 は verify とインデックスの結合テストのため残す（§6.4、§8.3） | 01、02、04、07、08 |

## 13. 改版履歴

| 版 | 日付 | 内容 |
|---|---|---|
| 1.0 | 2026-09-17 | 初版 |
| 1.3 | 2026-09-21 | K-06（Supabase → Firebase。10）に伴う部分改版。§0・§0.2 の決定事項 1 と分冊境界、§1.1 の流れ図（Firestore・Admin SDK・同一バッチ）、§2.2・§2.3・§3.3・§3.4・§4.5・§4.6・§4.8・§5.1・§5.4・§6.2〜§6.4・§7.1・§7.2 の `aiAnalyses`・`results` のフィールド名（`output`・`rawText`・`analysisKind`・`promptVersion`・`aiGenerationError`・`aiGenerationStartedAt`・`latestAiAnalysisId`）と保存形（D07-25）、§9.3・§9.4 の印刷用ページのデータ取得と可視性再検証（Admin SDK、`adminUsers/{uid}` の `role`）、§9.9、§9.11 を Cloud Storage for Firebase に読み替え（本フェーズは未使用のまま。D07-21）、§10 AI-08、§11 の 01・02・04 への引き渡し、D-10。Claude API の呼び出し仕様（§4）、プロンプト（§2）、PDF の生成方式・Vercel の実行時間・Chromium（§9）は変更なし |
| 1.2 | 2026-09-21 | 最終点検（09）。06 §9 の依頼により `PdfSectionVisibility.showPosition`（当面 `true`。06 D06-26）を追加（§9.5、§11）。§6.3 のポーリング上限を 06 §3.5.9 と同じ 10 分に訂正。§9.4 のレイアウト行を 06 D06-27 の読み替えに、検索避け・ミドルウェア行を 01 §8.7・§5.5、04 D04-41 で確定済みに更新。§9.12・§11 の「00 §3.2 未掲載」「01 への改版依頼」を反映済みに更新 |
| 1.1 | 2026-09-21 | レビュー指摘への対応。must: `restricted` の PDF に AI 解説を掲載しない（付録D §3 の必須引用のため。§7.2、§9.5、§10 PDF-03、§11、D07-15）。should: 印刷用ページのオリジンを `appBaseUrl()` に（§9.8、§9.13、D07-22）、環境変数の読み取りを `serverEnv()` / `isVercel()` に統一し非 null 断言を排除（§4.2、§5.2、§9.8）、`PDF_CHROMIUM_EXECUTABLE_PATH` の 00 §3.2 追記依頼と CI での設定（§9.12、§11）、Storage 仕様の 01／02 の食い違いを 01 §8.5 で確定（§9.11、§11、D07-21）、08 への回答（`schema.ts`、`parseAiOutputText()`、`.strict()`、stub の不正 JSON モードと `model`、U-11 の `{{…}}` 検査。§3.2、§5.4、§10、§11、D07-24）、フォント配置の理由とサブセット化の判断（§9.7、D07-20）、SelectPDF の記述を推定に（§9.2）、資質の 100 超と相性の負値の扱いの理由を揃えた（§2.2、§2.3、D07-04、D07-05）、`lib/pdf/` のツリーに `errors.ts` / `templates.ts` / `protection-bypass.ts` を追加（§9.8）、402 を `auth_error`・`retryable: false` に（§4.6、§5.3）、§4.4・§4.5 の参照誤りの訂正、キャッシュ TTL の命中条件（§4.4、D07-11） |
| 1.4 | 2026-09-21 | Firebase 化後の分冊間整合。02 2.1 版・04 2.1 版に合わせ、§4.8（監査ログ `details` のトークン数は 04 §5.9 で確定）、§6.2（状態遷移は 02 の `markAiGenerationStarted`・`saveAiAnalysis`・`markAiGenerationFailed`・`countAiAnalysesSince` と 04 §5.9 の分担）、§6.3（GET で滞留を検知した場合も監査ログが残る）、§6.4（日次上限は `count()` 集計で確定）、§7.1（`generatedBy` で確定、同一バッチは `saveAiAnalysis()`）、§9.3・§9.4（印刷トークンの `adminUid`・`role`。可視性の再検証はトークンの `role` で行い `adminUsers` を再読しない）、§11 の 02・04 宛てを反映済みに更新。Claude API の呼び出し仕様・プロンプト・PDF の生成方式は変更なし |
| 1.5 | 2026-09-24 | 本番デプロイで判明した事項の反映（§1.2・§2.2 のプロンプト `recruitment-v2`（アイリスト向け）と `AI_PROMPT_VERSION` の現在値、§2.3・§2.4・§3.2・§3.3 の職種例と「サロン」の文言（10 K-19。PR #13・#14）、§4.2 のワークスペースに属する API キー、§4.8・§9.8 の失敗時ログの `detail`、§9.8 の Chromium バイナリの同梱と `next build --webpack`、§10 PDF-08 の CI での同梱確認（PR #15）） |
| 1.6 | 2026-11-11 | M7 の PR-7.8a（結果詳細の枠と上半分。11-4）。§9.6 の描画完了の検知に、期待するレーダーの個数が PR-7.8a から 2 個（資質・ソーシャルスタイル）、PR-7.8b で 0 個になる注記だけを足した（§9.4〜§9.6 の作り直しは 11-5 の PR-7.12。11 総論 6.1）。表の版と作成日に、1.5 版の記載が漏れていたのを足した |
| 1.7 | 2026-11-11 | M7 の PR-7.8b（結果詳細の下半分と片付け。11-4）。注記だけを足した（§9.4〜§9.6 の作り直しは 11-5 の PR-7.12。11 総論 6.1）: §9.6 の描画完了の検知に、期待する個数が 0 個になり印はハイドレーションの後に付くこと。§9.4 の描画の行に、印刷の形ではボタン類を処理なしで描くこと（11-4 §2.18）。§0.2 の決定事項 1 の行、§9.5 の育成方法・ソーシャルスタイルの行、§12 の D07-18・D07-19 に、PR-7.8b から印刷用ページは 11-4 の部品の印刷の形で、画面の状態は既定（第二候補は出さない・タイプ別の接し方はドライビングのタブの文）、ApexCharts は使わないこと（改版は PR-7.12。10 K-26）。検証のあと: §9.6 の見出しの下と方式・アニメーション・代替の行に、ApexCharts を外したので当たらないことを書いた |
| 1.8 | 2026-11-14 | M7 の PR-7.9（AI 解説の 3 つのタブと採用向け。11-6 §3.4〜§3.7・§4.1。11 総論 5.4・6.1）。AI 解説の 3 種類と種類ごとの API・状態・provider（§0.2 の決定事項 5、§1.1 の流れ図と注記、§1.2 の `kinds.ts`・`schema.ts`・`prompts/index.ts`・`prompt-builder.ts`）。§4.2 の種類ごとの `max_tokens`（16000・16000・32000）と `format`。§4.8 のログの `kind`・`maxTokens`、監査ログの `details.kind`、`ai.output_unreadable`。§5.1 の `generate(kind, …)` と種類ごとの入力・出力、§5.3 の上限の注記、§5.4 のスタブの種類（PR-7.9 は採用向けだけ）。§6.1〜§6.4 の生成のきっかけ（種類ごとの生成ボタン）・状態（種類ごと）・作り直し（失敗の枠の下の同じ生成ボタン）・日次上限の廃止（D07-26 を足した。D07-09 は `effort` の判断で変えていない）。§7.1 の `analysisKind`、§7.2 の表示（11-6 の AI 解説の領域、生成日時なし、判定チップの 4 色）と PDF。§8 の費用（11-6 §2.9 の概算を正に）と §8.3 の日次上限。§9.5 の PDF の AI 解説（PR-7.12 まで採用向けの表示だけ）。§10 の AI-07・AI-09 と AI-10（11-6 の M7-ai のテスト）。§12 の D-10・D-17 と D07-26。§0 と §0.1 の API のパス・日次上限と画面表示の正（11-6 §2）、§3.3 の表の画面の列の注記、§6.1 の再生成の例のパス、§11 の 04 の行の (8)。検証のあと: §4.8 の `ai.output_unreadable` を出す場合（最新の分析の ID が無い・必須の項目が無いを足した）、§9.5 の AI 解説の行の 1.7 版までの記述（判定の色なし・7 ブロック）を前の版の記述と分かる形に、§10 の AI-07 の表の崩れ（コードの中の縦線）と PDF-03 の 1.8 版の読み方 |
| 1.9 | 2026-11-19 | M7 の PR-7.10（育成・定着の AI 解説。11-6 §2.5・§2.7・§2.8.2・§3.7・§3.8・§4.1。11 総論 5.4・6.1）。§0.2 の決定事項 5 の注記。§1.1 の流れ図の `generateAi` の `body` と注記（育成・定着の要求の本文と保存）、§1.2 の `training-v1.ts` と `prompt-builder.ts` の注記。§2.2 の 1.9 版の注記（`approvedForProduction`・`training-v1` の登録、種類ごとの版の環境変数 `AI_TRAINING_PROMPT_VERSION`、起動時の種類と承認の検証、転記ルール）。§2.3 の育成・定着の差し込み（48 個）。§3.2 の `TrainingAiOutputSchema`。§5.1 の `AiOutputByKind.training` と `TrainingAiInput`。§4.2 の `output_config.format` の注記。§5.4 のスタブの育成・定着の出力と `verdict` の決め方。§7.1 の `trainingContext` の行と `results.trainingContext` の注記、§7.2 の育成・定着の表示と PDF（PR-7.12 まで載せない）。§10 の AI-07・AI-10、§12 の D07-24 |
| 1.10 | 2026-12-04 | M7 の PR-7.11a（経年比較のタブ・組み合わせ・1 年経過の帯。11-6 §3.3・§4.1、11-7 §3.2・§3.5.3・§4.1。11 総論 5.4・6.1）。§6.2 に、経年比較だけ、手動の組み合わせが `failed` と滞留した `generating` を生成前に戻すこと（I-ai-3。最新の分析の ID は書かない）を足した。§7.2 に、経年比較のタブは 11-7 の画面と表示制限を出し、レポートは PR-7.11b、PDF は PR-7.12 であることを足した |
| 1.11 | 2026-12-09 | M7 の PR-7.11b（経年比較の AI とレポート。11-6 §2.6〜§3.10・§4.1 の 1.4 版。11 総論 5.4・6.1）。§0.2 の決定事項 5、§1.1 の注記（経年比較の要求の本文・入力文・保存・有効にする変数）、§1.2 の `longitudinal-v1.ts` と `prompt-builder.ts`。§2.2 の 1.11 版の注記（`longitudinal-v1` の登録と転記、`AI_LONGITUDINAL_PROMPT_VERSION` と起動時の検証）、§2.3 の `{{prompt}}` の差し込み。§3.2 の `LongitudinalAiOutputSchema`。§4.2 の `thinking`・`format`・`stream` の行と、11-6 §2.9 と今のコードに合わせた呼び出しの形の注記（`messages.create` に `format` を渡し `parseAiOutputText` で検証する、`thinking` の `display: "omitted"`、`effort` を明示する理由）。§4.4・§4.8 の経年比較の分。§5.1 の `AiOutputByKind.longitudinal`、§5.3 の今の形の注記、§5.4 のスタブの経年比較の出力。§6.2 の経年比較の生成の前提と前回の一致。§7.1 の `analysisKind`・3 項目・`output` の保存の形と `results` に書く項目、§7.2 の経年比較の表示。§8 の実機の確かめ（承認の PR）。§10 の AI-06・AI-07・AI-10、§12 の D07-06。§9 は変えていない（PR-7.12） |
| 1.12 | 2026-12-10 | M7 の PR-7.12（PDF。11-5 §2.4〜§2.6・§3.4〜§3.10・§4.1 の 1.1 版、11-6 §2.12・§3.7.8 の 1.5 版、11-7 §2.16 の 1.3 版。11 総論 5.4・6.1）。§9 を 11-5 の要約と参照に作り直した: §9 の前書き（11-5 が正）、§9.1 の要件の表（A4 縦・幅 1200px を縮めて写す・2 モード・画面の状態・表示中のタブの AI 解説・改ページ・ヘッダーなし・氏名のファイル名。D-18 の確定の文に 10 K-26 の注記）、§9.2 の注記（方式 B のまま、グラフの行の読み替え、付録E §7 の記述は今は無いこと）、§9.3 の流れ（図を消して 11-5 §2.5.1 の要約に）、§9.4 のデータ取得（`loadPrintData`・`loadResultDetailBase`・`loadPrintAiArea`）と描画（`PrintResultDocument`・`PdfPaginator`）、レイアウトと認可の行の注記、§9.5 の用紙と縮尺（余白 10mm・幅 1200px・縮尺 0.598・ページの枠 1749px・ヘッダーなし）・写す範囲・画面の状態・改ページ・`visibilityForMode(mode)`、§9.6（見出しを「グラフ・画像と待ち合わせ」に改め、`PdfPaginator` の待ち合わせと失敗の扱い、写す範囲を字体の読み込みまで隠すこと）、§9.7（`print.css` の字体の指定、本番の Chromium の書体は Open Sans だけ、待ち合わせ、ヘッダー・フッターのテンプレートの記述を消した、折りたたみの矢印は印刷の形だけ SVG（依頼主の確認で決めた（2026-12-09）））、§9.8 の `lib/pdf/` の構成（`templates.ts` を消し、`layout.ts`・`page-breaks.ts`・`filename.ts` を足した）と型・骨子（ビューポート 1200・印刷の媒体・`page.pdf` の設定・準備の印と `pagination_failed`・`tagged`）・失敗のログ、§9.9 のトークンの `view`、§9.10 の待ちの段（`page_ready_timeout`・`pagination_failed`）、§9.12 の `fonts-noto-cjk` の注記と、CI の行の例（`require('@playwright/test')` と導入のコマンドの `--with-deps`）。§0 の 06 との境界と §0.1 の A-10・付録E §7 の行、§0.2 の決定事項 1、§7.2 の全画面の PDF の AI 解説（表示中のタブの 1 種類を、生成済みかどうかを問わず載せる。責任者の受験は経年比較のタブだけ）、§10 の PDF-01〜08 を 11-5 §5 などの ID に、§11 の 04・06・08 の行、§12 の D-18・D07-15〜D07-20 |
| 1.13 | 2026-12-21 | M7 の PR-7.13a（管理画面の枠と利用停止。11-8 §2.2.2・§4.1 の 1.2 版、11-5 §2.5.9 の 1.2 版。11 総論 5.4・6.1）。管理画面のレイアウトが Inter・Montserrat を同梱して読むようになったので、§9.7 と D07-20 に、印刷用ページの書体の並びが Inter で始まる要素の数字・英字は同梱の Inter で写ること（本番の Chromium の Open Sans で写るのは PR-7.12 まで）と、日本語は今のまま Noto Sans JP であることを書いた。§9.6 の待ち合わせと §9.7 の読み込み完了の待ち合わせに、`PdfPaginator` の (1) で Inter の 400〜900（`lib/pdf/print-fonts.ts`）も読み込み、写す範囲を見せたあとに `document.fonts.ready` をもう一度待つことと、その理由と E2E の確かめを足した。§9.6 の失敗の行に Inter の読み込みの失敗を足した |
| 1.14 | 2026-12-29 | 管理画面の小さな直し（PR #44。11 総論 5.4、10 K-61、11-8 §2.1.2）。§9.4 に、印刷用ページの描画で予期しない例外が出たときの画面（日本語の見出しと文だけ。枠なしで、書体を読み込まない。HTTP の状態は 500 のまま）の行を足した。§10 の PDF-06 に、サーバの本物の失敗で確かめる E2E を足した。PDF の作り方・失敗の理由（`reason`）・時間の上限は変えていない |
