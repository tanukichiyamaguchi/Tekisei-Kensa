# 基本設計 04 API・サーバ処理設計

| 項目 | 内容 |
|---|---|
| 文書名 | 適性検査システム 基本設計 04 API・サーバ処理設計 |
| 版 | 2.19 |
| 作成日 | 2026-09-17（1.1 版: 2026-09-19、1.2 版: 2026-09-21、2.0 版: 2026-09-21。技術構成の変更（Supabase → Firebase。10 K-06）を反映した全面改版。2.1 版: 2026-09-21。Firebase 化後の分冊間整合（02 2.1 版の関数名・型名に統一）。2.2 版: 2026-09-24。本番デプロイで判明した事項の反映。2.3 版: 2026-11-09。M7 の PR-7.3（受検者画面。11 総論 5.4、11-1 §3.4）。2.4 版: 2026-11-10。M7 の PR-7.4（再受験のつながりと母集団。11 総論 5.4、11-1 §3.4.1・§3.4.3、11-5 §2.1）。2.5 版: 2026-11-10。M7 の PR-7.5（回答一覧の API。11 総論 5.4、11-2 §3.5〜§3.11）。2.6 版: 2026-11-10。M7 の PR-7.6（回答一覧の画面。11 総論 5.4、11-2 §4.1）。2.7 版: 2026-11-10。M7 の PR-7.7a（組織内分類。11 総論 5.4、11-3 §3.2・§4.1）。2.8 版: 2026-11-11。M7 の PR-7.7b（在籍・退職。11 総論 5.4、11-3 §3.3〜§3.6・§4.1）。2.9 版: 2026-11-14。M7 の PR-7.9（AI 解説の 3 つのタブと採用向け。11 総論 5.4、11-6 §3.4〜§3.7・§4.1）。2.10 版: 2026-11-19。M7 の PR-7.10（育成・定着の AI 解説。11 総論 5.4、11-6 §3.4〜§3.8・§4.1）。2.11 版: 2026-12-04。M7 の PR-7.11a（経年比較のタブ・組み合わせ・1 年経過の帯。11 総論 5.4、11-6 §3.6・§3.7・§4.1、11-7 §3.5〜§3.8・§4.1）。2.12 版: 2026-12-09。M7 の PR-7.11b（経年比較の AI とレポート。11 総論 5.4、11-6 §2.6.5・§3.4〜§3.7・§4.1 の 1.4 版）。2.13 版: 2026-12-10。M7 の PR-7.12（PDF。11 総論 5.4、11-5 §3.4〜§3.6・§4.1 の 1.1 版）。2.14 版: 2026-12-21。M7 の PR-7.13a（管理画面の枠と利用停止。11 総論 5.4、11-8 §2.7.1・§3.6・§4.1 の 1.2 版）。2.15 版: 2026-12-22。M7 の PR-7.13b（アカウント画面と認証の画面。11 総論 5.4、11-8 §3.7〜§3.9・§3.11・§4.1 の 1.3 版）。2.16 版: 2026-12-23。M7 の PR-7.14（類似分析。11 総論 5.4、11-5 §3.3・§3.7・§3.8・§4.1 の 1.3 版）。2.17 版: 2026-12-27。M7 の PR-7.16（新機能のお知らせ。11 総論 5.4、11-8 §3.7・§3.10・§3.12・§3.14・§4.1 の 1.5 版）。2.18 版: 2026-12-28。M7 の PR-7.17（使わなくなったものの片付け。11 総論 5.4）。2.19 版: 2026-12-29。管理画面の小さな直し（PR #44。11 総論 5.4、10 K-61）。改版履歴は §12） |
| 対象 | 実装者（Route Handler、`lib/services/`、`lib/auth/`、`lib/db/` の実装担当）、05〜08 分冊の設計者 |

## 0. 本書の位置づけ

本書は、共通定義（`00_共通定義.md` 2.0 版。以下「00」）の §4 で「代表」として挙げたエンドポイントを **確定** し、各 API の入出力（`Dto` / `Input`）、認可、エラー、サーバ側の処理手順（`lib/services/`）、入力検証、監査ログの書き込み箇所、レート制限、長時間処理（AI 解説・PDF）の扱いを定めるものです。

- 用語・識別子・コレクション名・フィールド名・型名は 00 に従います。Firestore のフィールド定義・検証スキーマ・複合インデックス・アクセス層（`lib/db/`）・セッション Cookie と各種トークンの実装は 02 分冊（`02_データベース設計.md`。題名は「データモデル設計（Firestore）」。以下「02」）、採点・比較の純関数は 03 分冊（以下「03」）、環境変数・ライブラリ・実行基盤・Firebase プロジェクトの設定は 01 分冊（以下「01」）が定めたものをそのまま使い、本書では参照に留めます。
- 2.1 版で、本書が呼ぶアクセス層（`lib/db/repositories/`、`lib/db/mappers/`）と `lib/auth/` の関数名・型名・`RepositoryError` のコードを 02 2.1 版（§8、§9）に **統一** しました（2.0 版の仮置き名は廃止）。02 の契約は §8.4 に要約し、各 API の処理手順は 02 の関数名で記述しています。02 と本書で食い違いが見つかった場合は、関数名・型名・コレクション・フィールドは 02、API の入出力・エラーコードは本書が正です（00 §6）。
- 本書の範囲外: 画面のレイアウトと文言（05・06）、AI プロンプトと PDF レイアウト（07）、テスト計画（08）。
- 本書と 00 が矛盾した場合は 00 を正とします。本書と 01〜03 の間で食い違いがある箇所は §11 の一覧に明記し、本書での採用案を示しています。
- 05〜08 が本書に依頼した API・Dto・エラーコードのうち、本書が名称や形を変えて確定したものは §10 の引き渡し事項に「読み替え」として列挙しています（API の契約は本書が正。05 §7.1、06 §8.2 の記載どおり）。
- 2.0 版の方針: API のパス・リクエスト・レスポンス・エラーコードは 1.2 版を **原則維持** し、Supabase Auth・RLS・SQL 関数（RPC）に依存していた記述だけを Firebase Authentication（セッション Cookie、カスタムクレーム）と Cloud Firestore（Admin SDK、バッチ／トランザクション、サーバ側の認可 3 段階。00 §4.1）に置き換えました。変更した契約は §3 の一覧に「2.0 版で変更」と付記し、§12 にまとめています。

### 0.1 参照した要件

| 参照元 | 参照した内容 |
|---|---|
| 要件定義書 §3、§4 | 受検者はログイン不要、管理者はメール＋パスワード、役割（管理者・オーナー・管理者追加・スーパーアドミン） |
| 要件定義書 §5 | 業務フロー（リンク送付→登録→回答→送信→採点→閲覧→チーム・除外・削除） |
| 要件定義書 §6.1 U-01〜U-09 | 受検者登録の入力項目、職業コード、`q` / `p` パラメータ、開始画面、ページ単位の回答保存、送信時の採点、完了後遷移 |
| 要件定義書 §6.2 A-01〜A-13 | ログイン、回答一覧（列・並び順）、チーム設定、除外設定、削除、利用履歴、結果詳細、比較組織選択、AI 解説、PDF、組織内分類、アカウント、幹部データの閲覧制限 |
| 要件定義書 §6.3、§6.6 | 送信時の同期採点、AI 解説の生成状態と保存 |
| 要件定義書 §7 | 画面一覧と結果詳細のセクション構成（1〜2 リクエストで描画するための応答設計） |
| 要件定義書 §8 | データモデル（受検者・回答・結果・AI 分析・利用履歴） |
| 要件定義書 §9 | 個人情報保護（アクセスログ）、認証、性能（1〜2 リクエスト、採点 2 秒以内）、可用性（ページ単位保存・再開） |
| 要件定義書 §11 | 不具合 10 件（特に 3・6・10 番: 母集団の統一、比較値の非永続化） |
| 要件定義書 §12 | 未確認事項（中断・再開、削除ダイアログ、幹部の非表示挙動、完了画面など） |
| 付録B §9〜§10 | 比較計算の式（API で都度計算） |
| 付録C §8 | 組織内分類の集計単位（分類 × キャラクター） |
| 付録D §1〜§2 | AI 解説の入出力と JSON スキーマ（API 応答の形） |
| 付録E §7 | PDF の 2 モード |
| tests/fixtures/README.md | 比較計算の観測値（応答 JSON の項目が検証項目を網羅していること） |
| 10 決定記録 K-01〜K-06 | 母集団に本人・幹部を含める（K-01）、データは削除しない（K-04）、技術構成の変更（K-06） |

### 0.2 決定事項との対応

| # | 決定事項 | 本書での対応 |
|---|---|---|
| 1 | Next.js（App Router）+ Firebase（Cloud Firestore、Firebase Authentication、Cloud Storage for Firebase）+ Vercel（10 K-06） | Route Handler（`app/api/v1/**/route.ts`）のみで API を構成（§1）。Firestore へのアクセスはすべてサーバ側の Admin SDK（`lib/db/`）で行い、ブラウザから直接触れない（00 §2.5、D-28）。管理者 API はセッション Cookie（`verifySessionCookie`）とカスタムクレーム（`organizationId`、`role`）で認可し、取得した文書の `organizationId` を必ず照合する（認可 3 段階。00 §4.1、§2.5.1）。受検者 API は組織 ID とセッショントークン Cookie（SHA-256 ハッシュ照合。00 D-32）で認可する（§2.5.2）。ログイン・ログアウトは `POST/DELETE /auth/session`、管理者追加は `POST /auth/invite`（§6） |
| 2 | 不具合 10 件の修正 | 比較 API は母集団を 02 の `fetchPopulation()`（00 §1.11 のクエリ。`results` の複製フィールドによる単一クエリ）で 1 回だけ取得し、差分・偏差・レーダー系列を同じ結果から返す（§5.5）。比較値は保存しない（00 D-30）。優劣性・思考の傾向は 03 の純関数に委ね、API 側で値を加工しない |
| 3 | 出題は Q1〜Q144 のみ | 回答保存 API は `questionNo` 1〜144 以外を 422 で拒否（§4.4）。送信 API は Q1〜Q144 の揃いを検証（§4.5）。`assessmentSessions.answers` map のキーは `"1"`〜`"144"` に限る（00 §2.2） |
| 4 | 既存データは移行しない | 移行用 API は作らない。`results.scoringVersion` は送信時に `SCORING_VERSION` を保存 |
| 5 | AI 解説は Claude API、差し替え可能 | AI 解説 API は `lib/ai/` の `AiProvider` 経由でのみ生成し、provider 名を応答に含める（§5.9） |
| 6 | 日本語のみ、管理画面 PC 幅、受検者画面スマートフォン対応 | エラーメッセージは日本語固定。受検者 API は、1 ステップのうち未送信の選択（1〜41 問）を 1 回にまとめて保存する（画面は選んだ時点で送り、送るのは同時に 1 本だけ。送信中に選んだ分は次の 1 回にまとめる。§4.4、11-1 §2.4.5） |

## 1. 全体方針

### 1.1 Route Handler と Server Action の使い分け

00 §4.1 のとおり **Server Action は使いません**。ブラウザからの更新操作はすべて Route Handler（`app/api/v1/**/route.ts`）を経由します。

| 処理の種類 | 実装場所 | 理由 |
|---|---|---|
| ブラウザからの更新（登録、回答保存、送信、チーム・除外変更、削除、AI 生成、アカウント変更） | Route Handler | 入力検証・認可・監査ログ・エラー形式を 1 か所（§2）に集約し、結合テスト（08）で HTTP レベルで検証できるようにする |
| ブラウザからの再取得（比較計算、一覧の絞り込み、AI 解説の取得、PDF） | Route Handler | 同上。比較計算は都度計算のため GET で呼ぶ（00 §4.1） |
| 画面の初期表示データ | Server Component が `lib/services/` を直接呼ぶ（00 §3.3） | HTTP を経由しないことで初期描画の往復を減らす（要件定義書 §9 性能）。**Route Handler と同じ service 関数を呼ぶ** ため、認可と監査ログの挙動は API と一致する |
| 認証操作（ログイン時の ID トークン取得、パスワード再設定メールの送信、再設定コードによるパスワード設定） | ブラウザから Firebase Auth クライアント SDK（`lib/firebase/client.ts`。00 §2.5、§4.2） | `/api/v1` には置かない。ID トークンは `POST /auth/session` に渡すためだけに使い、ブラウザに保存しない（00 D-31） |
| セッション Cookie の発行・破棄、招待受理 | `app/auth/session/route.ts`（`POST` / `DELETE`）、`app/auth/invite/route.ts`（00 §3.3） | Auth 系の Route Handler。§6 |

- 設計判断 D04-01: Server Component から service を直接呼ぶ場合も、閲覧系の監査ログ（`result.view` など）は service 内で書きます（Route Handler に書かない）。これにより、画面の初期表示でも API 経由でも同じ記録が残ります。
- 設計判断 D04-02: Route Handler の実行ランタイムはすべて Node.js（01）。`export const runtime = "nodejs"` を各 `route.ts` に明記します。Firebase Admin SDK は Edge ランタイムで動作しないため（00 D-31。実装時確認）、`middleware.ts` では Admin SDK を使いません（§8.5）。

### 1.2 層構成

```mermaid
flowchart TB
    subgraph browser["ブラウザ"]
        R["受検者画面 (05)"]
        A["管理者画面 (06)"]
        SDK["Firebase Auth クライアント SDK（lib/firebase/client.ts）"]
    end
    subgraph next["Next.js（Vercel Node.js Function）"]
        MW["middleware.ts（Cookie の有無だけを見る。Edge）"]
        RH["app/api/v1/**/route.ts、app/auth/**/route.ts（入力検証・認可・応答整形）"]
        SC["Server Component（初期表示）"]
        SV["lib/services/（ユースケース、監査ログ）"]
        AU["lib/auth/（セッション Cookie、クレーム、受検者トークン、PDF トークン）"]
        DB["lib/db/（collections、repositories、mappers。Admin SDK）"]
        SCO["lib/scoring/（純関数。03）"]
        AI["lib/ai/（07）"]
        PDF["lib/pdf/（07）"]
    end
    subgraph fb["Firebase"]
        AUTH["Firebase Authentication"]
        FS["Cloud Firestore（セキュリティルールは全拒否。Admin SDK のみ）"]
        ST["Cloud Storage for Firebase（本フェーズでは未使用。07 D07-21）"]
    end
    R --> RH
    A --> RH
    A --> SC
    SDK --> AUTH
    MW --> RH
    RH --> AU
    RH --> SV
    SC --> SV
    SV --> DB
    SV --> SCO
    SV --> AI
    SV --> PDF
    DB --> FS
    AU --> AUTH
    AU --> DB
    PDF -.-> ST
```

| 層 | 責務 | してはいけないこと |
|---|---|---|
| Route Handler | HTTP の入出力。`Request` から入力を取り出し zod で検証（§2.3）、認可コンテキストを得て（§2.5）、service を 1 つ呼び、結果を `Dto` にして返す。例外を §2.4 のエラー応答に変換する | Firestore のクエリを書く、採点・比較の計算をする、監査ログを直接書く |
| `lib/services/` | ユースケース単位の処理。整合性の単位（バッチ／トランザクション）の指定、監査ログ、状態遷移の判定、認可 3 段階のうち「文書の `organizationId` の照合」と「役割による幹部可視性」の判定 | HTTP（`Request` / `Response`）に触れる、`process.env` を読む（01 の `serverEnv()` 経由のみ）、`firebase-admin` を直接 import する（00 §3.3） |
| `lib/auth/` | セッション Cookie の発行・検証・失効（`session-cookie.ts`）、クレームの型と取得（`claims.ts`）、管理者コンテキストの解決（`admin-context.ts`）、受検者トークンの発行・ハッシュ・検証（`respondent-token.ts`、`respondent-session.ts`）、PDF 印刷トークン（`pdf-token.ts`） | 業務データの読み書き（`adminUsers` と `assessmentSessions` の認可用の取得を除く） |
| `lib/db/` | Admin SDK の Firestore への読み書き（コレクションごとのリポジトリ関数。02）、バッチ／トランザクションの実装、`Doc` ↔ ドメイン型の変換（`mappers/`。`Timestamp` ↔ `Date`、`ScoreResult` ↔ `results` 文書） | 認可判定（`organizationId` の等価条件をクエリに含めることは行うが、判定の責任は service）、業務ルール |
| `lib/scoring/`、`lib/masters/` | 採点・比較の純関数（03） | I/O |

- Firestore にはセキュリティルールによる認可がありません（00 D-28。ルールは全拒否で、Admin SDK には適用されない）。1.x 版で RLS が担っていた「他組織・削除済み・幹部の非表示」は、すべて **service のコード** で行います。組織に属する文書へのクエリは必ず `organizationId` の等価条件を含め、単一文書の取得後も `organizationId` をクレームと照合します（00 §2.1）。この 2 点を欠いた実装は結合テスト（08）で検出します。

### 1.3 リクエスト処理の共通の流れ

```mermaid
sequenceDiagram
    participant B as ブラウザ
    participant M as middleware.ts（Edge）
    participant H as Route Handler（Node.js）
    participant Z as zod スキーマ
    participant AU as lib/auth
    participant S as lib/services
    participant D as lib/db（Admin SDK）
    B->>M: HTTP リクエスト
    M->>M: /admin/**, /api/v1/admin/** ならセッション Cookie の有無だけを確認。無ければ 302 / 401
    M->>H: 通過
    H->>H: requestId を採番、Content-Type / Accept を確認
    H->>Z: パス・クエリ・JSON を検証
    Z-->>H: 型付き入力（失敗は 422）
    H->>AU: 管理者コンテキスト（verifySessionCookie → クレーム → adminUsers）or 受検者セッション（トークンハッシュ照合）を解決
    AU-->>H: AdminContext / RespondentSessionContext（失敗は 401/403）
    H->>S: service(input, context)
    S->>D: 読み書き（クエリは organizationId 条件付き。取得後に organizationId を照合）
    S->>D: auditLogs へ追記（更新系は同一バッチ／トランザクション内）
    D-->>S: 結果
    S-->>H: ドメインオブジェクト
    H-->>B: Dto（JSON）または エラー { error: { code, message, details } }
```

## 2. 共通仕様

### 2.1 URL・メソッド・ヘッダー

| 項目 | 規約（00 §4.1 の再掲と補足） |
|---|---|
| ベースパス | `/api/v1`。受検者用 `/api/v1/respondent/...`、管理者用 `/api/v1/admin/...` |
| メソッド | 取得 GET、作成 POST、部分更新 PATCH、全置換 PUT、削除 DELETE。GET は副作用を持たない（監査ログの追記は副作用とみなさない） |
| パスパラメータ | Firestore の文書 ID（`{sessionId}`、`{resultId}`、`{respondentId}`、`{organizationId}`。自動 ID は英数字 20 文字。00 §2.1）。形式は `^[A-Za-z0-9]{1,128}$` とし（00 §4.1「英数字 1〜128 文字程度」）、満たさなければ 404（存在しない扱い。設計判断 D04-03: 400 にすると ID の推測に手掛かりを与えるため）。存在確認は Firestore の取得結果で行う。2.0 版で UUID から変更 |
| クエリ・JSON キー | camelCase |
| リクエストの Content-Type | POST／PUT／PATCH は `application/json`。それ以外は 415 `UNSUPPORTED_MEDIA_TYPE`。2.15 版で書き足した（前からの作り）: 本文の無い POST（リンクの作り直し・`login-events`・採用向けの AI 解説の生成と、受検者の `start`・`submit`）は、Content-Type を見ない（§6.1 の CSRF）。2.17 版: お知らせの既読（§5.13）も本文の無い POST で、同じ扱い（管理画面の 4 つと受検者の 2 つで、合わせて 6 つ） |
| 応答の Content-Type | `application/json; charset=utf-8`。PDF のみ `application/pdf` |
| 日時 | ISO 8601、UTC、`Z` 付き（例: `2026-09-17T01:23:45.678Z`）。Firestore の `Timestamp` ↔ `Date` ↔ ISO 文字列の変換は `lib/db/mappers/`（02）と Dto の組み立てで行い、service の中では `Date` で扱う |
| 数値 | JSON の number。採点値は丸めない（03 §9）。Firestore の number をそのまま返す（1.x 版の `numeric` 文字列変換は不要） |
| 一覧応答 | `{ "items": [...], "total": n }`（利用履歴・管理者一覧）。回答一覧は `{ "generatedAt", "rows": [...] }`（§5.3）。2.5 版から、一覧 API はページングせず全件を返す（§2.2） |
| 応答ヘッダー | `X-Request-Id`（サーバが採番した UUID。リクエスト ID は文書 ID ではないため UUID のまま）。`Cache-Control: no-store`（個人情報を含むため全 API で固定） |
| リクエスト ID | `X-Request-Id` ヘッダーをクライアントが送ってきても使わず、サーバで採番する（ログの偽装防止） |
| 文字数 | 文字数の上限はコードポイント単位（`Array.from(s).length`）で数える。02 の検証スキーマと同じ規則にする |

### 2.2 ページング・並び替え

2.5 版（M7 の PR-7.5。11-2 §3.5・§3.8）から、一覧 API（回答一覧、利用履歴）はクエリを受け取らず（付いていても無視する）、閲覧範囲の全件を返します。検索・絞り込み・並び替え・表示の上限（回答一覧は 100 行ずつの「さらに表示」）は画面で行います（11-2 §2.7・§2.8。参照元どおり）。2.4 版までの `page`・`pageSize`・`sort`・`order` と、応答の `page`・`pageSize` はやめました。2.6 版（M7 の PR-7.6）で、旧レイアウトの画面の URL のクエリの解釈だけが使っていた `pagingSchema`（§2.3）・`listResultsQuerySchema` と、`PagedDto`・`ResultListItemDto`（§8.2）・旧 `listResults(ctx, query)`（§8.3）を消しました（11-2 §4.3）。

- 設計判断 D04-04（2.5 版で改めた）: 一覧 API はページングせず全件を返します。1 組織あたり数百件規模（00 D-30 の推定）では、応答は数百 KB 以内に収まります（件数の上限の目安は §5.3 D04-55）。2.4 版までは `pageSize` の上限 200 のページングでした。
- Firestore の `offset()` は読み飛ばした文書も読み取りとして数えられます（実装時確認）。2.5 版から、利用履歴も `offset()` と `count()` 集計（02 Q13）を使わず、全件を読みます（§5.8）。

### 2.3 入力検証（zod）

00 §2.1「検証ライブラリは 01 が選定」のとおり `zod` を使います（01。1.x 版から変更なし）。スキーマは **Route Handler と同じディレクトリではなく `lib/services/schemas/`** に置き、Route Handler・Server Component・テストから共有します（設計判断 D04-05）。Firestore に型制約が無いため（00 §2.1）、API の入力検証（本節）に加えて **書き込み前の文書スキーマ検証** を 02 が定めますが、両者は同じ zod を使い、値の制約（`teamCode` の `A`〜`Z`、`choiceCode` の 1〜5 など）は共通スキーマから共有します。

共通スキーマ（コピー用）:

```ts
// lib/services/schemas/common.ts
import { z } from "zod";

/** Firestore の文書 ID（自動 ID は英数字 20 文字、Firebase Auth の uid は英数字 28 文字）。00 §4.1 */
export const docIdSchema = z.string().regex(/^[A-Za-z0-9]{1,128}$/);

/** コードポイント単位で文字数を数える */
const cpLength = (s: string): number => Array.from(s).length;

/** 前後空白を除去し、空白のみを拒否する必須文字列 */
export const requiredText = (max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length > 0, { message: "必須項目です" })
    .refine((s) => cpLength(s) <= max, { message: `${max} 文字以内で入力してください` });

export const teamCodeSchema = z.string().regex(/^[A-Z]$/, { message: "チームは A〜Z です" });

export const choiceCodeSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);

export const scoredQuestionNoSchema = z.number().int().min(1).max(144);

/** 暦日 YYYY-MM-DD（1900-01-01〜2100-12-31 の実在する日）。02 §5 の lib/db/schemas/values.ts から再 export する（2.5 版。11-2 §3.1） */
export { calendarDateSchema } from "@/lib/db/schemas/values";

export const comparisonScopeQuerySchema = z
  .object({
    scope: z.enum(["organization", "team"]),
    teamCode: teamCodeSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.scope === "team" && v.teamCode === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["teamCode"], message: "scope=team のときは teamCode が必要です" });
    }
    if (v.scope === "organization" && v.teamCode !== undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["teamCode"], message: "scope=organization のときは teamCode を指定できません" });
    }
  });

export const pdfModeSchema = z.enum(["full", "restricted"]);
```

検証の規則:

| 規則 | 内容 |
|---|---|
| 未知のキー | JSON ボディの未知キーは無視する（`z.object` の既定。`strict()` は使わない）。将来のキー追加でクライアントを壊さないため。2.10 版: 例外として、育成・定着の生成の要求の `context`（8 項目）は、余分なキーも 422 にする（外側の未知のキーは無視する。§5.9、11-6 §3.4 の 1.2 版）。2.11 版: 例外として、経年比較の組み合わせの要求（`linkLongitudinalInputSchema`。`lib/services/schemas/admin-longitudinal.ts`）は `z.strictObject({ otherResultId })` で、余分なキーも 422 にする（§5.14、11-7 §3.5.3 の 1.1 版） |
| 検証失敗 | 422 `VALIDATION_ERROR`。`details.issues` に `{ path: "answers[3].choiceCode", message: "..." }` の配列を入れる。**入力値そのものは `details` に含めない**（個人情報の混入防止。01 のログ方針） |
| JSON 構文エラー | 400 `INVALID_JSON` |
| 電話番号 | 必須。前後の空白を除いて 1〜30 文字（`requiredText(PHONE_MAX_LENGTH)`）。書式・桁数・文字の種類は検査せず、正規化しない（全角の数字・ハイフンもそのまま `respondents.phoneNumber`・`usageLogs.phoneNumber` に保存する。10 K-39 Q-17・K-42、11-1 §2.2.5。設計判断 D04-06（2.3 版で改めた））。上限の値は画面の検査と同じ定数（`lib/presentation/registration-rules.ts`）。表示・赤枠の条件は 05 分冊 |
| 氏名 | 前後の空白を除いて 1〜100 文字（`requiredText(NAME_MAX_LENGTH)`。10 K-42）。文字種は制限しない（02 の `respondents.name` の検証スキーマと同じ上限にする） |

検証エラー応答の例:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "入力内容に誤りがあります",
    "details": {
      "issues": [
        { "path": "phoneNumber", "message": "30 文字以内で入力してください" },
        { "path": "occupationCode", "message": "職業を選択してください" }
      ]
    }
  }
}
```

### 2.4 エラー応答とエラーコード一覧

形式は 00 §4.1 のとおりです。`code` は本書で一覧化し、`lib/services/errors.ts` の `ApiError` クラスで表現します。

```ts
// lib/services/errors.ts
export type ApiErrorCode =
  | "INVALID_JSON" | "UNSUPPORTED_MEDIA_TYPE" | "VALIDATION_ERROR"
  | "UNAUTHENTICATED" | "ID_TOKEN_INVALID" | "RESPONDENT_TOKEN_INVALID" | "RESPONDENT_TOKEN_EXPIRED"
  | "FORBIDDEN" | "ADMIN_SUSPENDED" | "ADMIN_NOT_REGISTERED" | "ROLE_REQUIRED"
  | "NOT_FOUND" | "ORGANIZATION_NOT_FOUND" | "SESSION_NOT_FOUND" | "RESULT_NOT_FOUND" | "RESPONDENT_NOT_FOUND"
  | "SESSION_ALREADY_SUBMITTED" | "ANSWERS_INCOMPLETE" | "LEFT_BEFORE_HIRED" | "POPULATION_EMPTY"
  | "AI_ALREADY_GENERATING" | "AI_GENERATION_FAILED" | "AI_NOT_APPLICABLE" | "AI_KIND_DISABLED"
  | "LONGITUDINAL_LINK_CONFLICT" // 2.11 版（11-7 §3.6）
  | "LONGITUDINAL_PREVIOUS_REQUIRED" | "LONGITUDINAL_PAIR_CHANGED" | "LONGITUDINAL_ORDER_INVALID" // 2.12 版（11-6 §3.4）
  | "PDF_GENERATION_FAILED" | "INVITE_TOKEN_INVALID" | "EMAIL_ALREADY_REGISTERED" | "CURRENT_PASSWORD_MISMATCH"
  | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}
```

| HTTP | `code` | `message`（日本語。この文言を返す） | 発生箇所 |
|---:|---|---|---|
| 400 | `INVALID_JSON` | リクエスト本文を JSON として読み取れません | 全 POST／PUT／PATCH |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Content-Type は application/json を指定してください | 同上 |
| 422 | `VALIDATION_ERROR` | 入力内容に誤りがあります | 全 API（`details.issues`） |
| 401 | `UNAUTHENTICATED` | ログインが必要です | 管理者 API（セッション Cookie なし・検証失敗・期限切れ・失効済み。§2.5.1） |
| 401 | `ID_TOKEN_INVALID` | ログインに失敗しました。もう一度ログインしてください | `POST /auth/session`（ID トークンの検証失敗・期限切れ・`auth_time` が古い。§6.1）、`PATCH /api/v1/admin/me` の再認証トークン（§5.1。ただしこちらは 422 `CURRENT_PASSWORD_MISMATCH` に変換する）。2.0 版で追加 |
| 401 | `RESPONDENT_TOKEN_INVALID` | 受検セッションを確認できません。受検リンクから登録し直してください | 受検者 API（Cookie なし・不一致） |
| 401 | `RESPONDENT_TOKEN_EXPIRED` | 受検セッションの有効期限が切れました。受検リンクから登録し直してください | 受検者 API（期限切れ） |
| 403 | `FORBIDDEN` | この操作を行う権限がありません | 汎用 |
| 403 | `ADMIN_SUSPENDED` | このアカウントは利用停止中です | `adminUsers.isSuspended == true` または `deletedAt` 設定済み。2.14 版: 責任者（`owner`）以外で、組織の有効な責任者が 1 人以上いて全員が停止（11-8 §2.7.1・§3.6。§2.5.1 の手順 5）。`GET /me`・`PATCH /me` では、組織が論理削除済みのときも（§5.1） |
| 403 | `ADMIN_NOT_REGISTERED` | 管理者として登録されていません | セッション Cookie は有効だが、クレームに `organizationId` が無い・`role` が 3 値以外、または `adminUsers/{uid}` 文書が無い・文書の `organizationId` がクレームと一致しない（00 §5。§2.5.1） |
| 403 | `ROLE_REQUIRED` | この操作には責任者の権限が必要です | owner／super_admin 限定 API を admin が呼んだ（2.15 版: M7 の PR-7.13b で、画面の役割の表示「責任者」に合わせて文を改めた。2.14 版までは「この操作にはオーナー権限が必要です」。10 K-19、11-8 §3.13） |
| 404 | `NOT_FOUND` | 指定されたリソースが見つかりません | 文書 ID の形式不正。AI 解説の `kind`（§5.9）と、お知らせの `key`（§5.13）が、決まった値のどれでもないとき（2.19 版で実物に合わせた。2.18 版までは「未定義パス」も挙げていた。下の 2.19 版の箇条） |
| 404 | `ORGANIZATION_NOT_FOUND` | 受検リンクが無効です。管理者にお問い合わせください | 受検者登録（組織なし・論理削除済み） |
| 404 | `SESSION_NOT_FOUND` | 受検セッションが見つかりません | 送信 API のみ（送信トランザクション内で `assessmentSessions` 文書を見つけられない。§4.5 手順 6）。Cookie とセッション ID の検証（§2.5.2）では文書が無い場合も 401 `RESPONDENT_TOKEN_INVALID` に統一し、このコードは返さない |
| 404 | `RESULT_NOT_FOUND` | 診断結果が見つかりません | 管理者 API（他組織・削除済み・admin に対する幹部データを含む） |
| 404 | `RESPONDENT_NOT_FOUND` | 受検者が見つかりません | 管理者 API（同上） |
| 409 | `SESSION_ALREADY_SUBMITTED` | この受検はすでに送信済みです | 回答保存・送信・開始 |
| 422 | `ANSWERS_INCOMPLETE` | 未回答の設問があります | 送信（`details.missing` に設問番号の配列） |
| 422 | `LEFT_BEFORE_HIRED` | 退職日が入社日より前になっています | `PATCH /api/v1/admin/respondents/{id}` の `employment`（退職日 < 入社日。§5.6、11-2 §3.9。2.5 版。画面は先に同じ判定をして通知を出すので、通常はこのエラーにならない） |
| 409 | `POPULATION_EMPTY` | 比較対象となる受検者がいません | 比較計算（母集団 0 件。03 D3-08） |
| 409 | `AI_ALREADY_GENERATING` | AI 解説を生成中です。しばらくしてから再度お試しください | AI 生成 |
| 502 | `AI_GENERATION_FAILED` | AI 解説の生成に失敗しました。再度お試しください | AI 生成（provider エラー・JSON 検証失敗・タイムアウト） |
| 409 | `AI_NOT_APPLICABLE` | この受験では、この AI 解説は使えません | AI 解説の採用向け・育成・定着の生成と取得で、表示上の役職が責任者の受験（K-21。§5.9、11-6 §3.4。2.9 版） |
| 503 | `AI_KIND_DISABLED` | この AI 解説は準備中です | AI 解説の生成で、その種類が有効でなく生成済みでない（11-6 §2.7.4・§3.4。2.9 版。PR-7.9 では育成・定着と経年比較） |
| 409 | `LONGITUDINAL_LINK_CONFLICT` | この受験は、すでに別の受験と組み合わされています。選び直してください。 | 経年比較の手動の組み合わせ（§5.14。`details.reason` に拒んだ理由。11-7 §3.5.3・§3.6。2.11 版） |
| 409 | `LONGITUDINAL_PREVIOUS_REQUIRED` | 前回の受験が見つかりません。ページを再読み込みしてください | 経年比較の生成で、前回が無い（今回の `previousResultId` が `null`、前回の結果が無い・ほかの組織・論理削除済み、前回の受検者が無い。§5.9、11-6 §3.4。2.12 版） |
| 409 | `LONGITUDINAL_PAIR_CHANGED` | 比較する受験が変わりました。ページを再読み込みしてください | 経年比較の生成で、要求の `previousResultId` が今の `results.previousResultId` と違う（生成の開始のトランザクションで違ったときも。§5.9、11-6 §3.4。2.12 版） |
| 409 | `LONGITUDINAL_ORDER_INVALID` | 前回の受験日が、今回より後になっています。組み合わせを選び直してください | 経年比較の生成で、前回の送信日時が今回より後（同じ時刻は後としない。§5.9、11-6 §3.4。2.12 版） |
| 500 | `PDF_GENERATION_FAILED` | PDF の生成に失敗しました。再度お試しください | PDF |
| 404 | `INVITE_TOKEN_INVALID` | 管理者追加用リンクが無効です。管理者に新しいリンクを発行してもらってください | 招待受理。2.15 版: 登録の画面はこの文を出さず、リンクが使えないときの通知を出す（11-8 §2.12.4） |
| 409 | `EMAIL_ALREADY_REGISTERED` | このメールアドレスはすでに登録されています | 招待受理、メール変更（Firebase Auth の `auth/email-already-exists`） |
| 422 | `CURRENT_PASSWORD_MISMATCH` | 現在のパスワードが正しくありません | パスワード変更（再認証トークンの検証失敗。§5.1）。2.15 版: メールアドレスの変更だけ（パスワードは再設定のメールで変えるようになった。§5.1） |
| 429 | `RATE_LIMITED` | アクセスが集中しています。しばらくしてから再度お試しください | レート制限（§2.8）、Firebase の `auth/too-many-requests`、Firestore の `resource-exhausted` |
| 503 | `SERVICE_UNAVAILABLE` | 一時的にご利用いただけません。しばらくしてから再度お試しください | Firestore・Firebase Auth の一時的な失敗（`unavailable`、`deadline-exceeded`、トランザクションの再試行上限超過）。2.0 版で追加。`Retry-After: 5` を付ける |
| 500 | `INTERNAL_ERROR` | サーバ内部でエラーが発生しました | 予期しない例外。`details` は空、`X-Request-Id` で追跡 |

- 設計判断 D04-07: 他組織のリソース、論理削除済みのリソース、`admin` が見られない幹部（`executive`）のリソースは、いずれも **404** で返し、403 と区別しません（存在自体を見せない。00 §5）。Firestore にはこの絞り込みを担うルールが無いため、service が「取得した文書の `organizationId` がクレームと一致しない」「`deletedAt != null`」「`respondentKind == "executive"` かつ `canViewExecutives == false`」のいずれかを検出したときに、これらのコードを投げます。
- 設計判断 D04-08: `AI_GENERATION_FAILED` は 502（上流エラー）にします。500 と区別することで、監視（01）で自システムの障害と外部 API の障害を分けて数えられます。
- 2.9 版: AI 生成の日次上限（K-03 の 200 回）を廃止したので（K-25。§2.8）、429 `AI_DAILY_LIMIT_EXCEEDED` を消しました。経年比較の 409 `LONGITUDINAL_PREVIOUS_REQUIRED`・`LONGITUDINAL_PAIR_CHANGED`・`LONGITUDINAL_ORDER_INVALID` は、経年比較の生成を作る PR-7.11b で足します（11-6 §3.4）。
- 2.11 版: 経年比較の手動の組み合わせ（§5.14）を拒んだときの 409 `LONGITUDINAL_LINK_CONFLICT` を足しました（11-7 §3.6）。`message` は参照元の画面の文言で、`details.reason` は英字の値だけです（`hidden`・`same_time`・`already_linked`・`has_previous`・`generating`・`completed` のどれか。ID・氏名を入れない）。`hidden` と、トランザクションの前の `same_time` は service（`linkLongitudinalPrevious`）が投げ、ほか（トランザクションの中で確かめ直す `same_time` を含む）はリポジトリの `linkPreviousResult()`（02 §8.5）が `RepositoryError`（`LONGITUDINAL_LINK_CONFLICT`。02 §5.6）を `details.reason` 付きで投げ、`lib/services/firebase-errors.ts` が同じ `reason` の 409 に写します。2.9 版の注記の経年比較の生成の 3 つ（`LONGITUDINAL_PREVIOUS_REQUIRED`・`LONGITUDINAL_PAIR_CHANGED`・`LONGITUDINAL_ORDER_INVALID`）は、PR-7.11b のままです。
- 2.12 版: 経年比較の生成（§5.9）の 409 `LONGITUDINAL_PREVIOUS_REQUIRED`・`LONGITUDINAL_PAIR_CHANGED`・`LONGITUDINAL_ORDER_INVALID` を足しました（11-6 §3.4 の 1.4 版）。`message` は 11-6 §3.4 の表の文のまま（句点なし）で、`details` は空です。3 つとも service の生成の前提の確かめ（`assertLongitudinalPremise`。§5.9 の 2.12 版の注記）が投げます。`LONGITUDINAL_PAIR_CHANGED` は、生成の開始のトランザクションで前回が変わっていたときにリポジトリが投げる `RepositoryError`（`LONGITUDINAL_PAIR_CHANGED`。02 §5.6）からも、`lib/services/firebase-errors.ts` が同じ 409 と文に写します。
- 2.19 版（管理画面の小さな直し。PR #44）で実物に合わせた（前からの作り）: `/api/v1/` と `/auth/` の下の、どの API にも当たらない URL には、この形の JSON でなく、無いアドレスの画面（06 §1.1 の E-04。`app/not-found.tsx`）の HTML が 404 で返ります（2.18 版までは、Next.js の英語の画面の HTML）。`/api/v1/admin/` の下は、セッション Cookie が無ければ、先に §8.5 の遮断が 401 `UNAUTHENTICATED` の JSON を返します。
- `message` は画面にそのまま表示できる日本語にします（06・05 分冊は原則としてこの文言を表示し、必要なら上書きします）。個人情報・トークン・Firestore のパス・スタックトレース・Firebase のエラーコード文字列を含めません。
- 05 §7.1 が仮称として挙げた 401 `UNAUTHORIZED` は採用せず、`RESPONDENT_TOKEN_INVALID`（Cookie なし・不一致・文書なし）と `RESPONDENT_TOKEN_EXPIRED`（期限切れ）の 2 つに分けます（設計判断 D04-42: 画面の表示は同じ E-04 でよいが、期限切れは「登録し直し」の案内、それ以外は「受検リンクから開き直す」の案内に分けられるようにする）。05 §7.1・§9・D05-26 の読み替えは §10 に列挙します。

#### Firebase 由来のエラーの対応表（`lib/services/firebase-errors.ts`）

Admin SDK の例外（`FirebaseAuthError` の `code`、Firestore の gRPC ステータスコード）は Route Handler に漏らさず、`translateFirebaseError(error): ApiError` で §2.4 のコードに変換します（1.x 版の `translateRpcError` を置き換え。設計判断 D04-60）。対応表に無いものは 500 `INTERNAL_ERROR` にし、元の `code` はサーバログにだけ出します（応答には含めない）。コード名は Admin SDK の版で変わり得るため、実装時確認とします。

| 由来 | Firebase のエラーコード（実装時確認） | 変換後 | 備考 |
|---|---|---|---|
| `verifySessionCookie` | `auth/session-cookie-expired`、`auth/session-cookie-revoked`、`auth/invalid-session-cookie-duration`、`auth/argument-error`（Cookie 文字列が不正） | 401 `UNAUTHENTICATED` | 失効（`revokeRefreshTokens` 後）と期限切れは区別しない。画面は `/admin/login` へ |
| `verifyIdToken` | `auth/id-token-expired`、`auth/id-token-revoked`、`auth/invalid-id-token`、`auth/argument-error` | 401 `ID_TOKEN_INVALID` | `POST /auth/session` のみ。`PATCH /me` の再認証では 422 `CURRENT_PASSWORD_MISMATCH` |
| `verifyIdToken` / `verifySessionCookie`（`checkRevoked = true`） | `auth/user-disabled` | `POST /auth/session` では 401 `ID_TOKEN_INVALID`、管理者 API では 403 `ADMIN_SUSPENDED` | 無効化ユーザーが拒否されること自体が実装時確認（00 §5）。拒否されない場合は `adminUsers.isSuspended` で判定する（§2.5.1 手順 4 が常に行う） |
| `createUser` / `updateUser` | `auth/email-already-exists` | 409 `EMAIL_ALREADY_REGISTERED` | |
| `createUser` / `updateUser` | `auth/invalid-email`、`auth/invalid-password`、`auth/invalid-display-name` | 422 `VALIDATION_ERROR`（`issues[0].path` に `email` / `password` / `name`） | パスワード強度は Firebase コンソールのパスワードポリシー（01）で強制される場合、`auth/invalid-password` に含まれる（実装時確認）。2.15 版: Admin SDK（14.4.0）が `auth/invalid-password` にするのは、SDK が送る前に見る「6 文字以上の文字列」に合わないときと、サーバの答えが `WEAK_PASSWORD` のとき（ソースを読んで確かめた）。コンソールのポリシーに合わないときのサーバの答え（`PASSWORD_DOES_NOT_MEET_REQUIREMENTS`）は SDK の対応表に無く、返ったとすると `auth/internal-error` で 500 になる見込み。ポリシーが Admin SDK の書き込みに当たるかは確かめていないので、規則は入力検証で課す（§6.1 の `acceptInviteInputSchema`）。当たるときのために、コンソールのポリシーの値（最小の長さ 8・「数字」を必須。01 §5.3）は、入力検証を通ったパスワードなら必ず合うように決め、運用の乱数のパスワードにも、必ず英字と数字を入れる（2026-12-29。02 §9.6、10 K-62） |
| `getUser` / `updateUser` / `setCustomUserClaims` / `revokeRefreshTokens` | `auth/user-not-found` | 403 `ADMIN_NOT_REGISTERED` | セッション Cookie の uid が Auth に存在しない（運用でユーザーを削除した直後） |
| Firebase Auth 全般 | `auth/too-many-requests` | 429 `RATE_LIMITED` | |
| Firebase Auth 全般 | `auth/internal-error`、`auth/insufficient-permission`、`auth/invalid-credential`（サービスアカウントの不備） | 500 `INTERNAL_ERROR` | 構成ミス。01 の起動時検証で早期に検出する |
| Firestore | `aborted`（トランザクションの競合。SDK が既定回数再試行した後）、`unavailable`、`deadline-exceeded` | 503 `SERVICE_UNAVAILABLE` | ブラウザ側は同じ操作の再試行を促す |
| Firestore | `resource-exhausted` | 429 `RATE_LIMITED` | 割り当て超過 |
| Firestore | `failed-precondition`（複合インデックス未定義・トランザクション内での読み取り順序違反） | 500 `INTERNAL_ERROR` | 実装不備。未定義の複合インデックスは、結合テスト（08 の I-50）が、発行したクエリの形と定義を照らして検出する（Emulator は警告を出さない。00 D-33。2.18 版） |
| Firestore | `permission-denied` | 500 `INTERNAL_ERROR` | Admin SDK では通常発生しない（サービスアカウントの権限不足 = 構成ミス） |
| Firestore | `not-found`（`update()` の対象文書が無い） | 呼び出し側の service が文脈に応じて 404（`RESPONDENT_NOT_FOUND` など）に変換 | トランザクション内では事前の `get` で判定するため通常は発生しない |

### 2.5 認可の共通処理（`lib/auth/`）

#### 2.5.1 管理者コンテキスト（セッション Cookie → カスタムクレーム → `adminUsers` 文書）

00 §4.1 の認可 3 段階「(1) セッション Cookie の検証、(2) クレームの `role` による機能制限、(3) 取得した文書の `organizationId` とクレームの `organizationId` の一致確認」のうち、(1)(2) を `requireAdmin` / `requireOwner` が、(3) を各 service が行います。

```ts
// lib/auth/claims.ts（02 が確定。本書は形だけを示す）
import type { AdminRole } from "@/lib/db/types";   // "owner" | "admin" | "super_admin"（02 参照）

/** Firebase Auth のカスタムクレーム（00 §5）。setCustomUserClaims でサーバだけが設定する */
export interface AdminClaims {
  readonly organizationId: string;
  readonly role: AdminRole;
}

/** DecodedIdToken（verifySessionCookie / verifyIdToken の戻り）からクレームを取り出す。形が合わなければ null（02 §9.2） */
export function parseAdminClaims(decoded: DecodedIdToken): AdminClaims | null;
export function canViewExecutives(role: AdminRole): boolean;      // owner / super_admin → true
export function canManageOrganization(role: AdminRole): boolean;  // 同上（requireOwner が使う）
```

```ts
// lib/auth/session-cookie.ts（02 §9.11 が確定。本書は 04 が呼ぶ関数と定数を示す）
import type { DecodedIdToken } from "firebase-admin/auth";

export const SESSION_COOKIE_NAME: string;                                   // 環境変数 SESSION_COOKIE_NAME。初期値 "admin_session"（00 §3.2）
export const SESSION_COOKIE_MAX_AGE_MS: number;                             // 7 日（§6.1 D04-53。createSessionCookie の許容範囲 5 分〜14 日の内側。実装時確認）

/** verifyIdToken(idToken, true) と auth_time の確認 → createSessionCookie(idToken, { expiresIn }) の順に行う（§6.1）。クレームは検査しない（D04-54） */
export async function createAdminSessionCookie(idToken: string): Promise<{ readonly cookie: string; readonly expiresAt: Date; readonly uid: string }>;

/** verifySessionCookie(cookie, true)（失効チェックあり）。失効・無効は null。requireAdmin が null を ApiError(401, UNAUTHENTICATED) に変換する */
export async function verifyAdminSessionCookie(cookie: string): Promise<DecodedIdToken | null>;

/** revokeRefreshTokens(uid)。以後、この uid の既存セッション Cookie は verifyAdminSessionCookie で null になる（00 §5） */
export async function revokeAdminSessions(uid: string): Promise<void>;

/** Set-Cookie の属性（本書が定める）。HttpOnly、Secure（ローカルのみ外す）、SameSite=Lax、Path=/、Max-Age は expiresIn と同じ */
export function sessionCookieOptions(expiresAt: Date, isLocal: boolean): { name: string; httpOnly: true; secure: boolean; sameSite: "lax"; path: "/"; expires: Date };
```

```ts
// lib/auth/admin-context.ts
import type { AdminRole, AnnouncementKey } from "@/lib/db/types";

export interface AdminContext {
  readonly uid: string;                  // Firebase Auth の uid = adminUsers の文書 ID（00 D-22）。Dto では adminUserId として返す
  readonly organizationId: string;       // クレームの organizationId（adminUsers 文書の同名フィールドと一致することを手順 4 で確認済み）
  readonly role: AdminRole;              // クレームの role
  readonly canViewExecutives: boolean;   // role が owner または super_admin（00 §5、D-14）
  readonly email: string | null;         // セッション Cookie の email クレーム（表示用。Firebase Auth が正で adminUsers には持たない。00 §2.2）
  readonly displayName: string;          // adminUsers.displayName
  readonly dismissedAnnouncements: ReadonlySet<AnnouncementKey>; // 2.14 版: adminUsers.dismissedAnnouncements の既読のキー（11-8 §3.6。未読の計算に使い、文書を読み直さない。使うのはお知らせの PR-7.16）。2.17 版: PR-7.16 で、pendingAnnouncementsFor(ctx)（§8.3）が使い始めた
  readonly request: RequestMeta;         // §2.6 の監査ログ用
}

export interface RequestMeta {
  readonly requestId: string;
  readonly ipAddress: string | null;     // x-forwarded-for の先頭
  readonly userAgent: string | null;     // 500 文字で切り詰め
}

/**
 * セッション Cookie から管理者コンテキストを解決する。
 * - Cookie なし・検証失敗・期限切れ・失効 → ApiError(401, UNAUTHENTICATED)
 * - クレーム不正、adminUsers 文書なし、文書の organizationId 不一致 → ApiError(403, ADMIN_NOT_REGISTERED)
 * - adminUsers.isSuspended または deletedAt → ApiError(403, ADMIN_SUSPENDED)
 * - 責任者以外で、組織の有効な責任者が 1 人以上いて全員停止 → ApiError(403, ADMIN_SUSPENDED)（2.14 版。下の手順 5）
 */
export async function requireAdmin(request: Request): Promise<AdminContext>;

/**
 * Server Component 用（引数なし）。Cookie は next/headers の cookies() から読み、
 * RequestMeta は headers() から組み立てる（requestId は採番）。判定は Request 版と同じ（§8.3）。
 * 2.14 版: 名前をコードの requireAdminFromCookies に直した（2.13 版までは同じ名前の requireAdmin() と書いていた）。
 */
export async function requireAdminFromCookies(): Promise<AdminContext>;

/** owner / super_admin 以外なら ApiError(403, ROLE_REQUIRED) */
export function requireOwner(ctx: AdminContext): AdminContext;
```

処理手順（`requireAdmin`）:

1. Cookie（名前は `SESSION_COOKIE_NAME`、既定 `admin_session`）を読み、無ければ 401 `UNAUTHENTICATED`。
2. `verifyAdminSessionCookie(cookie)`（内部で `verifySessionCookie(cookie, true)`）。`null`（検証失敗・期限切れ・失効（`revokeRefreshTokens` 後））はすべて 401 `UNAUTHENTICATED`（§2.4 の対応表）。無効化（`disabled`）ユーザーもここで拒否されることを期待するが、実装時確認とし、拒否されない場合に備えて手順 4 で `isSuspended` を必ず見る（00 §5）。
3. `parseAdminClaims(decoded)` が `null`（`organizationId` が無い、`role` が 3 値以外）なら 403 `ADMIN_NOT_REGISTERED`（00 §5 の「ログインできても管理 API を利用できない」。1.x 版と同じく画面は E-01 で扱えるよう 403 とし、Cookie 自体は有効なので 401 にはしない。設計判断 D04-09 改）。
4. `getAdminUser(uid)`（`lib/db/repositories/admin-users-repository.ts`。02 §8.3）で `adminUsers/{uid}` を 1 件取得する（00 D-22: クレームから 1 回の `get` で引ける）。文書が無い、または文書の `organizationId` / `role` がクレームと異なる（`scripts/set-admin-role` の途中失敗など）なら 403 `ADMIN_NOT_REGISTERED`（不一致のときは監査ログ `admin.claims_mismatch`（`actorKind: "system"`）を `writeAuditLog` で残す。02 §9.2）。`isSuspended == true` または `deletedAt != null` なら 403 `ADMIN_SUSPENDED`。
5. 組織の停止（2.14 版。M7 の PR-7.13a。11-8 §2.7.1・§3.6、10 K-39 Q-23）: クレームの `role` が `owner` でないとき（`admin`・`super_admin`）だけ、`listActiveOwners(organizationId)`（02 §8.3。Q-M7-2）で組織の有効な責任者（同じ `organizationId`・役割 `owner`・`deletedAt == null`。停止中も含む）を読み、`isSuspendedByOwners(owners)`（`lib/auth/organization-stop.ts`。1 人以上いて、全員の `isSuspended` が真）なら 403 `ADMIN_SUSPENDED`。有効な責任者が 0 人なら止めない。責任者本人は手順 4 の本人の停止だけで判定し、クエリを省く（有効な責任者に自分が入るので、判定は偽になる）。結果は保存しない（停止と解除をすぐ反映する）。エラーコード・監査ログ・ログは足していない。
6. `canViewExecutives = role in ("owner", "super_admin")`。`email` は復号したクレームの `email`（無ければ `null`。実装時確認: セッション Cookie に `email` クレームが含まれること。含まれない場合は `getUser(uid)` で引くが、`GET /me` 以外では使わないため §5.1 だけで呼ぶ）。`dismissedAnnouncements` は手順 4 で読んだ `adminUsers` の文書の既読のキーから作る（文書を読み直さない。2.14 版）。
7. `RequestMeta` を組み立てる（2.14 版: 手順 5 を足したので、2.13 版までの手順 5・6 を 6・7 に送った）。

- 幹部データの非表示は **service のクエリ条件と取得後の判定** で担保します（1.x 版の RLS の代替）。一覧・組織内分類・利用履歴は `admin` のとき `respondentKind == "applicant"` の等価条件を付け（00 §5）、単一文書の取得（結果詳細・比較・更新・削除・AI・PDF）は `respondents.kind`（または `results.respondentKind`）が `executive` かつ `canViewExecutives == false` なら 404 を返します（D04-07）。共通の判定関数を `lib/services/visibility.ts` に置きます（§8.1。`assertVisibleToAdmin(ctx, doc)`）。
- `super_admin` は `owner` と同じ扱いです（00 D-14）。
- 1 リクエストあたりの Firebase への往復は `verifySessionCookie`（公開鍵をキャッシュした後はローカル検証。`checkRevoked = true` のため `tokensValidAfterTime` の確認で Auth への問い合わせが 1 回発生する。実装時確認）と `adminUsers` の `get` 1 回です（2.14 版: 責任者以外は、手順 5 の Q-M7-2 のクエリ 1 回が足される。読み取りは有効な責任者の人数で、0 件でも 1。02 §12）。Server Component と Route Handler が同じ画面表示の中で複数回 `requireAdmin` を呼ぶ場合は、06 の `AdminShell` と同じくリクエスト単位で結果を共有します（React の `cache()`。06 §1.3）。
- 設計判断 D04-09 改（2.0 版）: 1.x 版の「利用停止の判定にのみサービスロールを使う」は、Admin SDK が常にサービスアカウントで動く 2.0 版では不要になり、`adminUsers` の取得を全リクエストで行う形に置き換えました。返す情報は状態のみで変わりません。

#### 2.5.2 受検者セッションコンテキスト

00 §4.1・D-32（乱数トークンを Cookie に、SHA-256 ハッシュを `assessmentSessions.sessionTokenHash` に保存）を実装します。トークンの発行・ハッシュ・検証の実体は `lib/auth/respondent-token.ts`（00 §3.3。02 が確定）で、本書はその契約と、`{sessionId}` との突き合わせ（`respondent-session.ts`）を定めます。

```ts
// lib/auth/respondent-token.ts（02 が確定。本書は契約を示す）
import { createHash, randomBytes } from "node:crypto";

export const RESPONDENT_COOKIE_NAME = "tk_session";                 // 01
export const RESPONDENT_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;      // 7 日（00 D-32。10 K-04「再開できる期間」。§11 D04-10）

export interface IssuedRespondentToken {
  readonly token: string;      // base64url 43 文字
  readonly tokenHash: string;  // sha256 hex 64 文字
  readonly expiresAt: Date;
}

export function issueRespondentToken(now: Date): IssuedRespondentToken {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashRespondentToken(token), expiresAt: new Date(now.getTime() + RESPONDENT_TOKEN_TTL_MS) };
}

export function hashRespondentToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Set-Cookie の属性（01）。ローカルのみ Secure を外す */
export function respondentCookieOptions(expiresAt: Date, isLocal: boolean) {
  return { name: RESPONDENT_COOKIE_NAME, httpOnly: true, secure: !isLocal, sameSite: "lax" as const, path: "/", expires: expiresAt };
}
```

```ts
// lib/auth/respondent-session.ts
import type { SessionStatus, RespondentKind } from "@/lib/db/types";   // 02 §5.3

export interface RespondentSessionContext {
  readonly sessionId: string;
  readonly organizationId: string;
  readonly respondentId: string;
  readonly kind: RespondentKind;
  readonly status: SessionStatus;   // draft | submitted
  readonly tokenExpiresAt: Date;
  readonly request: RequestMeta;
}

/**
 * Cookie のトークンと {sessionId} の組を検証する。
 * - Cookie なし → 401 RESPONDENT_TOKEN_INVALID
 * - 文書なし（sessionId が無い、sessionTokenHash 不一致、deletedAt あり）→ 401 RESPONDENT_TOKEN_INVALID
 * - tokenExpiresAt <= now → 401 RESPONDENT_TOKEN_EXPIRED
 * status の判定（draft 必須）は呼び出し側の service が行う（GET は submitted でも許可するため）
 */
export async function requireRespondentSession(request: Request, sessionId: string): Promise<RespondentSessionContext>;

/**
 * Server Component 用。next/headers の cookies() から tk_session を読む以外は requireRespondentSession と同じ。
 * 05 §1.3 の判定表（R-02〜R-05 の初期表示）が呼ぶ。RequestMeta は headers() から組み立てる（requestId は採番）。
 */
export async function requireRespondentSessionFromCookies(sessionId: string): Promise<RespondentSessionContext>;

/**
 * 受検リンク（/exam?q&p）を開き直したときの再開判定（1.x 版の 05 §6.3 の ResumeBanner。2.3 版から受験者側の画面は使わない。D04-43）。
 * Cookie のトークンのハッシュだけで assessmentSessions を 1 件引き、
 * 「organizationId と kind が一致」「status == draft」「deletedAt == null」「tokenExpiresAt > now」のときだけ sessionId を返す。
 * それ以外（Cookie なし・文書なし・別組織・別区分・submitted・期限切れ）は null を返し、例外を投げない。個人情報は返さない。
 */
export async function findResumableSession(
  cookieToken: string | null,
  organizationId: string,
  kind: RespondentKind,
): Promise<{ readonly sessionId: string; readonly answeredCount: number } | null>;
```

処理手順（`requireRespondentSession`）:

1. `sessionId` が文書 ID の形式（§2.1）でなければ 404 `NOT_FOUND`。
2. Cookie `tk_session` を読み、無ければ 401 `RESPONDENT_TOKEN_INVALID`。
3. `hashRespondentToken(token)` を計算し、`getSession(sessionId)`（`lib/db/repositories/assessment-sessions-repository.ts`。02 参照）で `assessmentSessions/{sessionId}` を 1 件取得する。文書が無い、`sessionTokenHash` がハッシュと一致しない、`deletedAt != null` のいずれかなら 401 `RESPONDENT_TOKEN_INVALID`（`sessionId` の存在有無を区別しない。404 `SESSION_NOT_FOUND` は返さない）。ハッシュの比較は `timingSafeEqual` で行う。
4. `tokenExpiresAt <= now` なら 401 `RESPONDENT_TOKEN_EXPIRED`。
5. `respondentId` で `respondents` を 1 件取得して `kind` を得る（`getRespondentById({ respondentId, organizationId: session.organizationId })`。02 §8.4。管理者の可視性判定を伴わない取得関数）。`null`（文書が無い・`deletedAt != null`・`organizationId` がセッションと異なる）の場合は整合性の異常として 401 `RESPONDENT_TOKEN_INVALID`（論理削除は 3 文書同一バッチのため通常は発生しない。00 §2.2）。コンテキストを返す。

処理手順（`findResumableSession`。設計判断 D04-43）:

1. `cookieToken` が無ければ `null`。
2. `hashRespondentToken(cookieToken)` で `getSessionByTokenHash({ organizationId, sessionTokenHash: hash, now })`（02 §8.4。`assessmentSessions` を `sessionTokenHash == hash` で 1 件引き（02 Q10。単一フィールドの等価条件のため複合インデックス不要）、`deletedAt != null`・期限切れ・組織不一致は `null` を返す。`sessionTokenHash` は乱数由来で実質一意。00 §2.1）。無ければ `null`。
3. `status == "draft"` でなければ `null`（削除済み・期限切れ・組織不一致は手順 2 で `null` になっている）。
4. `getRespondentById({ respondentId, organizationId })`（02 §8.4）で受検者を引き、`kind == kind` でなければ `null`（05 §6.3: 区分の取り違えを防ぐ）。
5. `answers` map のキー数を数え、`{ sessionId, answeredCount }` を返す（1.x 版の 05 の `ResumeBanner` は `sessionId` だけを使っていた。`answeredCount` は「n 問まで回答済み」の表示用で、氏名などは含めない）。

- 受検者 API は Admin SDK（サービスアカウント。セキュリティルールの対象外）で動くため、**全ての読み書きを `sessionId` 1 件とそれに紐づく `respondentId`・`usageLogs` 1 件に限定** し、`organizationId` はコンテキストの値を使います（00 D-23、D-28）。リクエストで組織 ID を受け取るのは登録 API（§4.2）と受検リンク検証 API（§4.1。`findResumableSession` を呼ぶ）だけです。
- `findResumableSession` は Cookie の所持者が「自分の」`draft` セッションを見つけるだけの関数で、`sessionId` を返した後の実際の再開は `requireRespondentSession` の通常の検証（トークン一致）を経ます。トークンを持たない第三者は `sessionId` を得られません。

### 2.6 監査ログ（`lib/services/audit.ts`）

`auditLogs` コレクション（00 §2.2、D-24）への追記は **すべて本書の service が行います**。1.x 版で DB 関数が書いていた `respondent.delete`、`session.submit`、`organization.rotate_invite_token` も、2.0 版では service が本処理と同じバッチ／トランザクションの中で書きます（Firestore に SQL 関数は無い。10 K-06）。`action` の一覧は本書が確定します（00 §2.2「04 が確定」）。

```ts
// lib/services/audit.ts
import type { RequestMeta } from "@/lib/auth/admin-context";
import type { AdminRole } from "@/lib/db/types";   // 02 参照

export type AuditAction =
  | "respondent.register" | "session.start" | "session.submit"
  | "admin.signup" | "admin.login" | "admin.claims_mismatch"
  | "result.list" | "result.view" | "result.comparison" | "result.ai_generate" | "result.pdf_export"
  | "result.similarity" // 2.16 版（類似分析。§5.15、11-5 §3.7）
  | "result.longitudinal_candidates" | "result.longitudinal_link" // 2.11 版（11-7 §3.7。link は 02 §8.5 の linkPreviousResult() が組み合わせのトランザクションに積む）
  | "respondent.update_team" | "respondent.update_exclusion" | "result.update_employment" | "result.update_staff_role" | "respondent.delete"
  | "usage_log.view" | "classification.view" | "employment.view" | "account.update" | "organization.rotate_invite_token"
  // 以下はリポジトリ・スクリプト（02 §9.6、§9.9）が書く。service からは呼ばないが、AuditAction の全集合は 02 §11 の表と一致させる
  | "organization.create" | "admin.create" | "admin.role_change" | "admin.suspend" | "admin.unsuspend" | "admin.delete";

export interface AuditEntry {
  readonly organizationId: string;
  readonly actorKind: "admin" | "respondent" | "system";
  readonly actorUid: string | null;         // admin: Firebase Auth の uid、respondent: respondentId、system: null（00 §2.2 の actorUid）
  readonly actorRole: AdminRole | null;     // admin のときクレームの role、それ以外は null（00 §2.2 の actorRole）
  readonly action: AuditAction;
  readonly targetCollection: string | null; // 00 §2.2 の targetCollection（COLLECTIONS の値）
  readonly targetId: string | null;
  readonly details: AuditDetails;
  readonly request: RequestMeta;            // ipAddress / userAgent を 02 の AuditEntry（ipAddress / userAgent の平坦なフィールド）に写す
}

/** details の値は文字列・数値・真偽値・null か、文字列の配列（例: account.update の fields）。ネストしたオブジェクトは入れない（02 §5.3 AuditDetails と同じ） */
export type { AuditDetailValue, AuditDetails } from "@/lib/db/types";

/** 単独で追記する（閲覧系）。02 の appendAuditLog() を呼ぶ。失敗しても業務処理は成功させる（ログに warn を出す）。設計判断 D04-11 */
export async function writeAuditLog(entry: AuditEntry): Promise<void>;

/** 更新系: 本処理と同じ WriteBatch / Transaction に auditLogs の create を積む（02 の addAuditLogToBatch(batch, entry) を呼ぶ）。本処理と一緒にコミットされ、失敗すれば本処理も失敗する */
export type { AuditWriter } from "@/lib/db/repositories/audit-logs-repository";   // WriteBatch | Transaction の別名。02 §8.6 が export する（lib/services/ は firebase-admin を import しない）
export function enqueueAuditLog(writer: AuditWriter, entry: AuditEntry): void;
```

- `lib/services/audit.ts` の `AuditEntry`（`request: RequestMeta` を持つ）は、02 §8.6 の `AuditEntry`（`ipAddress` / `userAgent` を平坦に持ち、`action` は `string`）へ `writeAuditLog` / `enqueueAuditLog` が変換します。登録・開始・送信・チーム／除外・区分と日付・役職・削除・再発行・AI 保存／失敗の監査ログは 02 のリポジトリ関数が `meta: RequestMeta` を受け取って同一バッチ／トランザクションに書くため、service は `request` を渡すだけです（02 §8.1）。service が自分で書くのは閲覧系（`writeAuditLog`）と `admin.login`・`account.update`・`admin.claims_mismatch` です。

| 規則 | 内容 |
|---|---|
| 書き込み経路 | すべて Admin SDK（`lib/db/repositories/audit-logs-repository.ts` の `appendAuditLog` / `addAuditLogToBatch`。02 §8.6）。1.x 版の「利用者セッションのクライアントで `actor_id = auth.uid()` を強制」は無くなったため、`actorUid` は service が `AdminContext.uid` / `RespondentSessionContext.respondentId` から必ず設定する（リクエストから受け取らない） |
| タイミング | 更新系（登録・開始・送信・チーム・除外・区分と日付・役職・削除・再発行・アカウント変更・AI 生成の完了／失敗）は本処理と **同じバッチ／トランザクション** に積み、成功時だけ残る。閲覧系（`result.list`、`result.view`、`result.comparison`、`result.pdf_export`、`usage_log.view`、`classification.view`、`employment.view`（2.8 版））はデータ取得の成功後に単独で追記する。失敗した操作は記録しない（失敗はアプリログ。01）。2.11 版: `result.longitudinal_candidates`（`{ count }`。候補の件数だけ）は閲覧系で、候補を作った後に単独で追記する（表示制限で候補が空のときも `count: 0` で書く）。`result.longitudinal_link`（`{ direction, replaced, resetState }`）は更新系で、リポジトリの `linkPreviousResult()` が組み合わせのトランザクションに積み、`previousResultId` を変えたときだけ残る（すでに同じ組み合わせなら書かない。§5.14）。2.15 版で、アカウント変更の書き方を実物に直した: `account.update` は同じバッチではなく、Firebase Auth と `adminUsers` を更新したあとに別の書き込みで書き、メールアドレスの変更では、そのあとにセッションを失効させる（§5.1）。`admin.signup` も別の書き込み（下の行）。2.16 版: `result.similarity`（`{ candidateCount, returnedCount }`。人数だけ）は閲覧系で、比べる相手を選んだ後に単独で追記する（相手が 0 人のときも書く。§5.15） |
| 失敗時 | 閲覧系の追記が失敗しても本処理の応答は変えない（設計判断 D04-11: 閲覧をログ障害で止めない。ただし `logger.warn` で `requestId` とともに記録し、監視対象にする）。更新系は同一バッチのため、監査ログだけが失敗することはない。2.15 版: 別の書き込みの `account.update`・`admin.signup` は、監査ログだけが失敗することがある。そのときは要求も失敗（500・503 など。§2.4）になるが、先に済んだ更新は戻さない |
| `details` | 個人情報を入れない。値は `{ before, after }` のようにフィールドの値だけ。配列は `account.update` の `fields`（例 `{ "fields": ["name"] }`）のように文字列の配列に限る（`AuditDetails` 型）。Firestore には map として保存する |
| `admin.signup` | 招待受理 `POST /auth/invite`（§6.3）が呼ぶ 02 の `createAdminAccount()`（`actorKind: "admin"`）が、`adminUsers` 文書の作成に続けて書く（`actorUid` = `createUser` が返した `uid`。設計判断 D04-36 改。同一バッチではないが各手順は冪等で、途中失敗は D02-40 の再要求で補完される）。`login-events`（§5.1）では書かない |
| `ipAddress` | `x-forwarded-for` の先頭要素をそのまま string で保存する（Firestore に `inet` 型は無い）。取得できなければ `null` |
| `createdAt` | `FieldValue.serverTimestamp()`（00 §2.1）。レート制限（§2.8）の範囲条件に使う |
| 2.0 版で追加した action | `session.submit`、`respondent.delete`、`organization.rotate_invite_token`（1.x 版は DB 関数が書いていた）。`session.start` は 1.1 版で追加済み（D04-12）。`action` の形式は `^[a-z_]+\.[a-z_]+$`（02 の検証スキーマ） |
| `actorRole`・`actorKind` | 00 §2.2 は `actorUid`・`actorRole` を挙げている。本書は受検者・システムの操作を区別するため `actorKind` を追加した（設計判断 D04-61）。02 §3.8 の文書定義と検証スキーマに反映済み |

### 2.7 ログ

01 の `logger` を使い、Route Handler の入口と出口で次を 1 行ずつ出します。

```json
{ "level": "info", "message": "request.end", "requestId": "…", "route": "/api/v1/admin/results/[resultId]/comparison", "method": "GET", "status": 200, "durationMs": 38, "organizationId": "…", "adminUserId": "…", "resultId": "…" }
```

- リクエストボディ・応答ボディ・Cookie・ID トークン・クエリの文字列値（`q` の検索語を含む）は出しません。
- `ApiError` は `status >= 500` のときだけ `error` レベル、それ以外は `info` に `code` を含めます。Firebase 由来の例外は変換前の `code`（`auth/...`、gRPC のステータス名）を `cause` として同じ行に出します（§2.4 の対応表）。
- 2.17 版で書き足した（前からの作り）: 実物の `handle`（§2.10 の雛形。`lib/services/http.ts`）がこの 1 行に出すのは、`level`・`message`・`time` のほかに、`requestId`・`route`・`method`・`status`・`durationMs` です。失敗の `request.error` には `code` も出します。`ApiError` でない例外（Firebase の失敗、入力の検証の失敗など）を変換したときは、元の例外の名前とコードも、`errorName`・`errorCode` で出します（上の箇条の `cause` は、実物ではこの `errorCode` です。gRPC は、ステータス名でなく番号で出ます。例「14」）。上の例の `organizationId`・`adminUserId`・`resultId` は出していません。`route` はパラメータの名前のまま（`[resultId]`・`[key]` など）で、送られた値は入りません。お知らせの既読の API の結合テスト（M7-misc-26）が、204・404・401 の 1 行の項目が上のとおり（`errorName`・`errorCode` は無い）であることと、送られたキー・本文・氏名・メールアドレス・`uid`・組織の ID が出ないことを確かめています（§5.13）。入力の検証の失敗（422）の 1 行に `errorName`・`errorCode` が出ることは、AI 解説の API の結合テスト（M7-ai-26）が確かめています。

### 2.8 レート制限

01 の方針を実装に落とします。Vercel Firewall（基盤側）に加えて、アプリ側で判定するものは次の 1 つです（2.9 版で AI 生成の日次上限を廃止した。下の注記）。件数は Firestore の **`count()` 集計クエリ** で数え、文書本体は読みません（実装時確認: 集計クエリが範囲条件と等価条件の組み合わせで使えること、必要な複合インデックス）。

| 対象 | 判定方法 | 上限（仮置き） | 応答 |
|---|---|---|---|
| 受検者登録 `POST /api/v1/respondent/sessions` | `auditLogs` を `organizationId == 対象組織`、`action == "respondent.register"`、`ipAddress == 接続元`、`createdAt > now − 10 分` で `count()`（`countRecentAuditLogs({ organizationId, action: "respondent.register", ipAddress, since })`。02 §8.6）。1.x 版と同じく **監査ログの `ipAddress` を使う**（設計判断 D04-13。`assessmentSessions` に IP を持たない）。複合インデックス `organizationId + action + ipAddress + createdAt` は 02 Q11 で定義済み | 20 件 / 10 分 / IP / 組織（01 の仮置き） | 429 `RATE_LIMITED`、`Retry-After: 600` |

- `ipAddress` が取得できない（`null`）場合はアプリ側の登録レート制限を適用しません（Firewall 側に委ねる）。
- 2.9 版: AI 解説の生成の日次上限（組織あたり 1 日 200 回、429 `AI_DAILY_LIMIT_EXCEEDED`。10 K-03）は廃止しました（K-25。参照元に回数の上限は無い。11-6 §2.10）。費用は Anthropic Console の利用上限で管理します（01 D01-15・D01-17）。`countAiAnalysesSince`（`aiAnalyses` の `count()`）と 02 の Q14 のインデックスは、`scripts/verify-firebase.ts` とインデックスの結合テストが使うので残します。
- 回答保存・送信・PDF・一覧は Firewall のみ（01）。`POST /auth/session` と `POST /auth/invite` も Firewall（IP あたり 1 分 5 件を推奨。§6）で、Firebase Auth 側の組み込み制限（`auth/too-many-requests`）は 429 `RATE_LIMITED` に変換します。
- 集計クエリが使えない場合の代替: 対象文書を `select()` で最小の射影にして `limit(上限 + 1)` で読み、件数を数える（読み取り回数は上限 + 1 で頭打ち）。

### 2.9 Vercel の実行時間制限と `maxDuration`

01 のとおり `route.ts` に `export const maxDuration` を書きます。

| Route Handler | `maxDuration` | 本書での扱い |
|---|---|---|
| `POST …/ai-analysis/{kind}` | 300 | 同期方式（§7.1）。応答を待つ間ブラウザは「生成中」を表示。2.9 版で種類ごとのルート（`app/api/v1/admin/results/[resultId]/ai-analysis/[kind]/route.ts`。11-6 §3.4）に移した（GET も同じファイル） |
| `GET …/pdf` | 120 | 同期生成してストリーム返却（§7.2） |
| `POST …/submit` | 既定（10 秒） | 採点は数十 ms（03 §10.9）。Firestore のトランザクション 1 回（読み取り 2 件、書き込み 5 件） |
| `GET /api/v1/admin/results`、`GET …/classification`、`GET …/comparison`、`GET …/similarity`（2.16 版） | 既定（10 秒） | 組織内の `results` を全件読む（数百件規模。類似分析は閲覧範囲の全件）。件数が増えた場合の見直しは §5.3 の目安に従う |
| その他 | 既定 | |

- Firestore の 1 トランザクション・1 バッチあたりの書き込み上限（500 件。実装時確認）に対し、本システムの最大は送信時の 5 件です（00 §2.2）。

### 2.10 Route Handler の雛形

全ての `route.ts` はこの形に揃えます（設計判断 D04-14: 共通ラッパー `handle()` で採番・ログ・エラー変換を一元化）。

```ts
// lib/services/http.ts
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { ApiError } from "@/lib/services/errors";
import { translateFirebaseError } from "@/lib/services/firebase-errors";
import { logger } from "@/lib/utils/logger";
import type { RequestMeta } from "@/lib/auth/admin-context";

export function requestMeta(request: Request): RequestMeta {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded ? forwarded.split(",")[0]?.trim() ?? null : null;
  const ua = request.headers.get("user-agent");
  return { requestId: randomUUID(), ipAddress: ip && ip.length > 0 ? ip : null, userAgent: ua ? ua.slice(0, 500) : null };
}

export async function readJson<T>(request: Request, parse: (input: unknown) => T): Promise<T> {
  const ct = request.headers.get("content-type") ?? "";
  if (!ct.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type は application/json を指定してください");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "INVALID_JSON", "リクエスト本文を JSON として読み取れません");
  }
  return parse(body);
}

export function json<T>(meta: RequestMeta, body: T, init: { status?: number; headers?: Record<string, string> } = {}) {
  return NextResponse.json(body, {
    status: init.status ?? 200,
    headers: { "Cache-Control": "no-store", "X-Request-Id": meta.requestId, ...init.headers },
  });
}

export async function handle(request: Request, route: string, fn: (meta: RequestMeta) => Promise<Response>): Promise<Response> {
  const meta = requestMeta(request);
  const started = Date.now();
  try {
    const res = await fn(meta);
    logger.info("request.end", { requestId: meta.requestId, route, method: request.method, status: res.status, durationMs: Date.now() - started });
    return res;
  } catch (e: unknown) {
    const err = toApiError(e);
    const level = err.status >= 500 ? "error" : "info";
    logger[level]("request.error", { requestId: meta.requestId, route, method: request.method, status: err.status, code: err.code, durationMs: Date.now() - started });
    return json(meta, { error: { code: err.code, message: err.message, details: err.details } }, { status: err.status });
  }
}

function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof ZodError) {
    const issues = e.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    return new ApiError(422, "VALIDATION_ERROR", "入力内容に誤りがあります", { issues });
  }
  return translateFirebaseError(e);   // §2.4 の対応表。該当しなければ 500 INTERNAL_ERROR
}
```

```ts
// app/api/v1/admin/results/[resultId]/comparison/route.ts（例）
import { handle, json } from "@/lib/services/http";
import { requireAdmin } from "@/lib/auth/admin-context";
import { comparisonScopeQuerySchema, docIdSchema } from "@/lib/services/schemas/common";
import { getComparison } from "@/lib/services/comparison";
import { ApiError } from "@/lib/services/errors";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ resultId: string }> }) {
  return handle(request, "/api/v1/admin/results/[resultId]/comparison", async (meta) => {
    const { resultId } = await params;
    if (!docIdSchema.safeParse(resultId).success) throw new ApiError(404, "NOT_FOUND", "指定されたリソースが見つかりません");
    const url = new URL(request.url);
    const query = comparisonScopeQuerySchema.parse(Object.fromEntries(url.searchParams));
    const ctx = await requireAdmin(request);
    const dto = await getComparison(ctx, { resultId, scope: query.scope === "team" ? { kind: "team", teamCode: query.teamCode! } : { kind: "organization" } });
    return json(meta, dto);
  });
}
```

- `teamCode!` の非 null 断言は `superRefine` で保証済みの箇所に限って許可します（Lint の `no-non-null-assertion` をこの行だけ無効化するより、`comparisonScopeQuerySchema` の `transform` で `ComparisonScope` に変換する実装を推奨）。

## 3. エンドポイント一覧（確定）

00 §4.2 の「代表」を確定し、本書で追加したものに「追加」を付けます。

### 3.1 受検者用（ログイン不要）

| メソッド | パス | 用途 | 認可 | 節 |
|---|---|---|---|---|
| GET | `/api/v1/respondent/organizations/{organizationId}` | 受検リンクの検証（組織名の取得）。追加 | なし（組織 ID の知識のみ） | §4.1 |
| POST | `/api/v1/respondent/sessions` | 受検者登録とセッション作成。Cookie 発行 | なし（レート制限あり） | §4.2 |
| GET | `/api/v1/respondent/sessions/{sessionId}` | 進行状態と保存済み回答の取得（再開） | セッショントークン | §4.3 |
| POST | `/api/v1/respondent/sessions/{sessionId}/start` | 「開始する」の記録。追加 | セッショントークン、`draft` | §4.3 |
| PUT | `/api/v1/respondent/sessions/{sessionId}/answers` | ステップ単位の回答保存（上書き。1〜41 問。画面は選んだ時点で送る。2.3 版で変更: ページ単位をやめた） | セッショントークン、`draft` | §4.4 |
| POST | `/api/v1/respondent/sessions/{sessionId}/submit` | 送信・採点・結果保存 | セッショントークン、`draft` | §4.5 |

### 3.2 管理者用（セッション Cookie 必須）

| メソッド | パス | 用途 | 認可 | 節 |
|---|---|---|---|---|
| GET | `/api/v1/admin/me` | ログイン中の管理者と組織情報、受検リンク 2 種と `adminInviteIssuedAt`（2.0 版で変更: `links.adminInvite` は再発行直後にしか平文を持てないため常に `null`。§5.1 D04-56）。2.15 版: `links.adminInvite` に管理者を追加するリンクをいつも入れ、`adminInviteIssuedAt` をやめた（§5.1）。2.17 版: まだ閉じていない新機能のお知らせのキー `pendingAnnouncements` を足した（§5.1） | admin 以上 | §5.1 |
| PATCH | `/api/v1/admin/me` | 氏名・メールアドレス・パスワードの変更（2.0 版で変更: `currentPassword` → `reauthIdToken`、`pendingEmail` 廃止、メール・パスワード変更後は再ログイン。§5.1）。2.15 版: 氏名とメールアドレスだけ（パスワードは再設定のメールで変える）。再認証と再ログインは、メールアドレスを変えるときだけ | admin 以上 | §5.1 |
| POST | `/api/v1/admin/me/login-events` | ログイン成功の記録（`admin.login`）。追加 | admin 以上 | §5.1 |
| POST | `/api/v1/admin/me/announcements/{key}/dismiss` | 新機能のお知らせの既読（ログインしている本人の分だけ。本文なし。2.17 版。11-8 §3.10） | admin 以上 | §5.13 |
| POST | `/api/v1/admin/organization/invite-token` | 管理者追加用リンクの再発行。追加（平文のトークンはこの応答でだけ返す）。2.15 版: 画面の名前は「リンクを作り直す」。平文は `GET /api/v1/admin/me` でも返す（§5.2） | owner／super_admin | §5.2 |
| GET | `/api/v1/admin/admin-users` | 同一組織の管理者一覧（アカウント画面 M-07。06 D06-20 の依頼）。追加（2.0 版で変更: `email` を含める） | owner／super_admin | §5.11 |
| GET | `/api/v1/admin/results` | 回答一覧の全行（同じ人の受験を 1 行にまとめ、つながりを返す。検索・絞り込み・並び替えは画面。2.5 版） | admin 以上（幹部は owner のみ） | §5.3 |
| GET | `/api/v1/admin/results/{resultId}` | 結果詳細（全指標・受検者情報・AI 解説の領域の出すタブと種類ごとの状態と本文。2.9 版） | 同上 | §5.4 |
| GET | `/api/v1/admin/results/{resultId}/comparison` | 比較計算（都度計算、非永続化） | 同上 | §5.5 |
| PATCH | `/api/v1/admin/respondents/{respondentId}` | チーム・除外・区分・入社日・退職日・役職の更新（つながった全受験に 1 回のバッチで書く。役職で受検者区分も変わる。2.5 版） | 同上 | §5.6 |
| DELETE | `/api/v1/admin/respondents/{respondentId}` | 削除（論理削除） | 同上 | §5.6 |
| GET | `/api/v1/admin/classification` | 組織内分類の人の一覧（同じ人の受験は代表の受験で数え、除外した受験は数えない。集計と絞り込みは画面。2.7 版） | 同上 | §5.7 |
| GET | `/api/v1/admin/employment` | 在籍・退職の人の一覧と基準日（組織内分類と同じ人。タブの振り分け・勤続・分析は画面。電話番号は返さない。2.8 版） | 同上 | §5.7 |
| GET | `/api/v1/admin/usage-logs` | 利用履歴（送信済みの全件。2.5 版） | 同上 | §5.8 |
| POST | `/api/v1/admin/results/{resultId}/ai-analysis/{kind}` | AI 解説の種類ごとの生成（生成済みなら保存済みを返す。`kind` は `recruitment`・`training`・`longitudinal`。2.9 版で種類なしの `…/ai-analysis` を置き換えた） | 同上 | §5.9 |
| GET | `/api/v1/admin/results/{resultId}/ai-analysis/{kind}` | AI 解説の種類ごとの取得（状態のポーリングにも使う。2.9 版） | 同上 | §5.9 |
| GET | `/api/v1/admin/results/{resultId}/longitudinal/candidates` | 経年比較の組み合わせの候補（閲覧範囲の受験から条件で絞り、氏名と受験日だけを返す。表示制限のときは空。2.11 版） | 同上 | §5.14 |
| POST | `/api/v1/admin/results/{resultId}/longitudinal/link` | 経年比較の手動の組み合わせ（送信日時の新しい方の受験の前回を古い方にし、組み合わせた後の経年比較の応答を返す。2.11 版） | 同上 | §5.14 |
| GET | `/api/v1/admin/results/{resultId}/similarity` | 類似分析（本人と 16 尺度の値が近い順に、閲覧範囲の中の最大 10 人の氏名・16 尺度の値・距離・結果 ID を返す。都度計算、非永続化。2.16 版） | 同上 | §5.15 |
| GET | `/api/v1/admin/results/{resultId}/pdf` | PDF 出力（`mode=full` / `restricted`） | 同上 | §5.10 |

### 3.3 認証系（`/api/v1` の外）

| メソッド | パス | 用途 | 認可 | 節 |
|---|---|---|---|---|
| POST | `/auth/session` | ID トークン → セッション Cookie の発行（ログイン）。2.0 版で追加（00 §3.3、§4.2） | なし（ID トークンの検証） | §6.1 |
| DELETE | `/auth/session` | セッション Cookie の削除と `revokeRefreshTokens`（ログアウト）。2.0 版で追加 | セッション Cookie（無くても 204） | §6.2 |
| POST | `/auth/invite` | 招待トークンによる管理者追加（Admin SDK `createUser` + カスタムクレーム + `adminUsers`）。2.0 版で変更: 本文からパスワードを外す。2.15 版: 登録する人が決めたパスワードを本文で受け取る（11-8 §3.11） | なし（招待トークンの知識のみ） | §6.3 |

- 1.x 版の `GET /auth/callback`（Supabase Auth のコード交換）は **廃止** しました（00 §3.3）。パスワード再設定はブラウザの Firebase Auth クライアント SDK（`sendPasswordResetEmail` → メールのリンク → `verifyPasswordResetCode` / `confirmPasswordReset`）で完結し、サーバ API は不要です（§6.4、設計判断 D04-58）。2.15 版（2026-12-29。10 K-62）: 今の本番では、メールのリンクは Firebase の画面で開き、新しいパスワードはそこで決めます（§6.4）。サーバ API が要らないことは変わりません。
- 役割変更・利用停止・管理者削除の API は本フェーズでは **提供しません**（§5.12。運用者が `scripts/set-admin-role` で Admin SDK により行う。00 §4.2）。
- 受検者登録（`POST /api/v1/respondent/sessions`）は要件定義書 §6.2 A-12 の「受検リンク発行」に対応する管理者側の操作を **必要としません**。受検リンクは組織 ID（`organizations` の文書 ID）から `GET /api/v1/admin/me` が組み立てて返す固定 URL であり（00 §3.7）、受検者ごとの事前登録はありません（要件定義書 §5 の業務フロー）。

## 4. 受検者 API

受検者 API はすべて Admin SDK（`lib/db/`。サービスアカウント）で Firestore にアクセスします（00 D-23、D-28）。セキュリティルールは適用されないため、§2.5.2 のコンテキストが示す `sessionId`・`respondentId`・`organizationId` 以外の文書に触れないことを service の責任とします。複数文書の整合が必要な書き込み（登録・送信）は 02 のリポジトリ関数がバッチ／トランザクションで行い、service はそれを 1 回呼びます（00 §2.2、§6「複製フィールドの同期手順は 02 が定め、04 はそれを `lib/services/` から呼ぶ」）。受検者 API が書く文書（2.3 版。11-1 §3.4）: 登録は `respondents`・`assessmentSessions`・`auditLogs` の 3 文書（利用履歴は作らない）。送信は `results` の作成と `assessmentSessions`・`respondents` の更新、利用履歴の作成（M7 より前の登録で文書があればその更新）、前回の結果の `updatedAt`（再受験のつながりを確定するときだけ。2.4 版）、`auditLogs`。登録のとき、同じ組織の `results` を前回の候補の判定のためだけに読みます（指標・氏名は読まない。前回の結果は判定に使う `organizationId`・`deletedAt` だけを射影して読み、その結果を前回とする次の受験（Q-M7-1）は有無だけを見るので文書名だけを読む。送信で読むときも同じ。11-1 §3.4.1。2.4 版）。

### 4.1 受検リンクの検証 `GET /api/v1/respondent/organizations/{organizationId}`

2.2 版までは、受検者登録画面（S-02）が無効なリンクの判定（フォームを出さない）と再開可能セッションの検索（`resumable`）に使っていました。2.3 版から受験者登録の画面は、この API も同名の service `getOrganizationForAssessment` も使いません（画面を開いた時点では組織を確かめず、無効なリンクでもフォームを出して「診断に進む」の登録 API（§4.2）で確かめる。受験リンクを開き直したときの再開の案内も出さない。11-1 §2.2.1・§3.4.4。D04-43）。API の契約は変えずに残します。応答の `organizationName` は画面で表示しません（05 D05-34）。

| 項目 | 内容 |
|---|---|
| 認可 | なし |
| パス | `organizationId`: `organizations` の文書 ID（§2.1 の形式） |
| クエリ | `kind`: `applicant` / `executive`（省略可。URL の `p=user` → `applicant`、`p=executives` → `executive` への変換は 05 分冊の画面側で行う。00 D-12） |
| 処理 | `getOrganization(organizationId)`（`lib/db/repositories/organizations-repository.ts`。02 参照）で `organizations/{organizationId}` を取得。無い、または `deletedAt != null` なら 404 `ORGANIZATION_NOT_FOUND`。あわせて Cookie `tk_session` があれば `findResumableSession(cookieToken, organizationId, kind)`（§2.5.2）を呼び、再開可能な `draft` セッションを `resumable` に入れる（`kind` 省略時は `applicant` として判定） |
| 監査ログ | なし |

レスポンス（200）:

```json
{
  "organizationId": "Org7Kq2mN4pR8sT1vW3x",
  "organizationName": "サンプル歯科医院",
  "kind": "applicant",
  "resumable": { "sessionId": "Ses3aB5cD7eF9gH1jK2m", "answeredCount": 57 }
}
```

- `resumable` は再開できるセッションが無いとき `null`。2.2 版までは 05 の `ResumeBanner` がこの値で表示を決めていました（2.3 版でやめた。11-1 §1.3）。
- Cookie が無効・別組織・別区分・送信済み・期限切れのいずれでも `resumable: null` を返し、エラーにはしません（受検リンクの検証自体は成功しているため）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 404 | `NOT_FOUND` | `organizationId` が文書 ID の形式でない |
| 404 | `ORGANIZATION_NOT_FOUND` | 組織なし・論理削除済み |
| 422 | `VALIDATION_ERROR` | `kind` が `applicant` / `executive` 以外 |

- 受付停止のためのフィールド（1.x 版で検討した `is_active`）は 2.0 版でも設けません。本書は `deletedAt == null` のみで判定し、受付停止は組織の論理削除で行います（§11 D04-15）。

### 4.2 受検者登録 `POST /api/v1/respondent/sessions`

要件定義書 §6.1 U-01〜U-03、§8.2、§8.7 に対応します。

| 項目 | 内容 |
|---|---|
| 認可 | なし。レート制限あり（§2.8） |
| 前提 | 組織が存在し論理削除されていない |
| 処理 | 組織の確認・レート制限のあと、前回の候補を判定する（再受験リンクの `prev`。`results` の読み取り 1 回と Q-M7-1 のクエリ 1 回。11-1 §2.2.8。2.4 版。§4.2.1）。1 つの WriteBatch で `respondents`、`assessmentSessions`、`auditLogs` に 1 文書ずつ作成（§4.2.2）。利用履歴（`usageLogs`）は作らない（送信のときに作る。11-1 §2.7.4。2.3 版）。応答で Cookie `tk_session` を発行 |
| 監査ログ | `respondent.register`（actor `respondent`、`details: { kind, previousCandidate }`。`kind` は保存した受検者区分（前回の候補を受け付けたら `executive`）、`previousCandidate` は前回の候補を受け付けたら `true`。前回の結果の ID は入れない。11-1 §2.7.5。2.4 版）。同じバッチに積む |

リクエスト:

```json
{
  "organizationId": "Org7Kq2mN4pR8sT1vW3x",
  "kind": "executive",
  "name": "見本 花子",
  "phoneNumber": "00000000000",
  "occupationCode": 2,
  "diagnosisExperience": "first_time",
  "previousResultId": "ResExample0000000001"
}
```

- `previousResultId` は再受験リンク（`/exam?q={organizationId}&p=executives&prev={前回の resultId}`）の `prev` で、画面は文書 ID の形のときだけ付けます（任意。11-1 §2.2.6 の手順 4・§2.2.8。2.4 版）。上の例は再受験リンクで受けたときの本文です（`p=executives` なので `kind` は `executive`。11-1 §3.4.1 の例と同じ形）。受験リンク・既存スタッフ用リンクで受けたときは `previousResultId` を付けません。

zod スキーマ:

```ts
// lib/services/schemas/respondent.ts
import { z } from "zod";
import { requiredText, docIdSchema } from "./common";
import { occupationCodeSchema } from "@/lib/db/schemas/values";
import { DIAGNOSIS_EXPERIENCES, RESPONDENT_KINDS } from "@/lib/db/types";
import { NAME_MAX_LENGTH, PHONE_MAX_LENGTH } from "@/lib/presentation/registration-rules";   // 画面の検査と同じ定数（値を 2 か所に置かない。11-1 §3.4.1）

export const respondentKindSchema = z.enum(RESPONDENT_KINDS);   // applicant | executive

export const registerRespondentInputSchema = z.object({
  organizationId: docIdSchema,
  kind: respondentKindSchema,                     // applicant | executive（画面が p から決める。11-1 §2.2.1）
  name: requiredText(NAME_MAX_LENGTH),            // 前後の空白を除いて 1〜100 文字（K-42）
  phoneNumber: requiredText(PHONE_MAX_LENGTH),    // 前後の空白を除いて 1〜30 文字（K-42）。書式は検査せず、正規化しない（K-39 Q-17）
  occupationCode: occupationCodeSchema,           // 1〜8、10（K-21）。旧コード 9 は保存済み文書の検証（storedOccupationCodeSchema）だけが読み、新規登録では受け付けない
  diagnosisExperience: z.enum(DIAGNOSIS_EXPERIENCES),
  previousResultId: z.string().max(200).optional(),  // 再受験リンクの prev。文書 ID の形でなければ service が無視する（422 にしない。11-1 §3.4.1。2.4 版）
});
export type RegisterRespondentInput = z.infer<typeof registerRespondentInputSchema>;
```

- 2.2 版までの電話番号の正規化（`lib/utils/phone-number.ts` の `normalizePhoneNumber` と `PHONE_PATTERN`。05 と共有していた。D05-16）は、2.3 版で登録の検証から外しました（11-1 §2.2.5）。使う所が無いので、ファイルも M7 の PR-7.17 で消しました（2.18 版）。

レスポンス（201）と `Set-Cookie`:

```json
{
  "sessionId": "Ses3aB5cD7eF9gH1jK2m",
  "organizationId": "Org7Kq2mN4pR8sT1vW3x",
  "kind": "executive",
  "status": "draft",
  "tokenExpiresAt": "2026-09-24T01:23:45.678Z",
  "nextUrl": "/exam/Ses3aB5cD7eF9gH1jK2m"
}
```

```text
Set-Cookie: tk_session=<base64url 43 文字>; Path=/; Expires=<tokenExpiresAt>; HttpOnly; Secure; SameSite=Lax
```

- 応答の `kind` は保存した受検者区分です（前回の候補を受け付けたら、入力が `applicant` でも `executive`。11-1 §3.4.1。2.4 版）。上の例は前回の候補を受け付けたとき、受け付けなかったときのどちらでも同じ形です（入力が `executive`）。候補の有無で応答の状態・Cookie・エラーを変えず、受験者に何も知らせません。形の違う値は `results` を読まずに候補なしとし、ほかの組織の結果・存在しない ID・論理削除済みは `results` の読み取り 1 回で止まります（Q-M7-1 は読まない。11-1 §2.2.8 の手順 1・2）。どれも候補なしとして同じ応答になります（`prev` からほかの組織の結果の有無は分からない）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 422 | `VALIDATION_ERROR` | 必須欠落、お名前 101 文字以上・電話番号 31 文字以上（前後の空白を除いて）、職業・過去の診断経験の値の不正、`organizationId` の形の不正（`path` が `organizationId`）、`previousResultId` が文字でない（`null`・数値など）・201 文字以上（`path` が `previousResultId`。2.4 版。200 文字以内の文字なら、文書 ID の形でなくても 422 にせず候補なしとして登録する） |
| 404 | `ORGANIZATION_NOT_FOUND` | 組織なし・論理削除済み |
| 429 | `RATE_LIMITED` | 同一組織・同一 IP で 10 分に 20 件超 |

#### 4.2.1 処理手順（`lib/services/respondent-registration.ts`）

```ts
export async function registerRespondent(input: RegisterRespondentInput, request: RequestMeta): Promise<{
  readonly sessionId: string; readonly organizationId: string; readonly kind: RespondentKind;
  readonly issued: IssuedRespondentToken;
}>;
```

1. `getOrganization(input.organizationId)` で組織を検証（§4.1 と同じ条件）。
2. レート制限の判定（§2.8）。
3. 前回の候補の判定（11-1 §2.2.8。2.4 版）: `input.previousResultId` が無い、または文書 ID の形（`docIdSchema`）でなければ候補なし。形が合えば 02 の `canLinkAsPrevious({ organizationId, resultId })` が真のときだけ候補（同じ組織の論理削除されていない結果で、まだほかの結果の前回になっていないもの。10 K-31 ①）。候補ありなら受検者区分を `executive` にする（入力が `applicant` でも。11-1 §1.4 の 7）。候補の有無を受験者に知らせず、前回の結果の ID をログに出さない。
4. `issueRespondentToken(now)` でトークンを発行。
5. 02 の `registerRespondent(input)`（§4.2.2。前回の候補と、それに合わせた受検者区分を渡す）を呼び、`respondentId`・`sessionId` を得る（service の関数名も `registerRespondent` だが、モジュールが異なる（`lib/services/respondent-registration.ts` と `lib/db/repositories/respondents-repository.ts`）。service 側は import 時に `registerRespondent as registerRespondentDocs` の別名を付ける）。
6. 応答（`kind` は保存した値）に Cookie を付けて返す。**生のトークンは応答ボディに含めない**（Cookie のみ。00 D-32）。

- 推定: 既存では受検者が登録のたびに User レコードとして作成される（要件定義書 §8.1）ため、同一人物の再登録は別レコードになると推定します（同一人物の再登録の扱いは要件定義書・付録に記載なし）。新システムでも 00 §1.1 の定義「1 文書 = 1 回の受検登録」に従い、同じ人が再度リンクから登録すれば別の受検者文書ができます。
- 設計判断 D04-16: 重複登録の抑止（同一電話番号の検出など）は要件に無いため行いません。誤って二重に登録された受検者は管理者が一覧から削除できます（要件定義書 §6.2 A-05）。同じ端末・同じブラウザで受験画面を開き直すと、未回答の設問がある最初のステップから表示します（11-1 §2.4.8。2.3 版で、受験リンクを開き直したときの再開の案内（`resumable`）を画面から使わなくなった）。

#### 4.2.2 登録バッチ `registerRespondent()`（02 §8.4 が確定。本書は契約と書く内容を示す）

受検者・セッション・監査ログの 3 文書を **1 つの WriteBatch** で作ります（2.3 版。利用履歴は作らない）（00 §2.2「複数文書の整合が必要な書き込み」。設計判断 D04-17 改: 1.x 版の RPC `register_respondent()` の置き換え。バッチは全件成功か全件失敗のどちらかになるため、途中失敗で受検者文書だけが残ることはない）。文書 ID は書き込み前に `collection.doc()` で採番し、相互参照（`respondents.sessionId`、`assessmentSessions.respondentId`）を同じバッチ内で埋めます。

```ts
// lib/db/repositories/respondents-repository.ts（02 §8.4 の契約の写し）
export interface RegisterRespondentInput {
  readonly organizationId: string;          // 呼び出し元が getOrganization() で存在確認済み
  readonly kind: RespondentKind;
  readonly name: string;                    // 前後空白除去済み
  readonly phoneNumber: string;             // 前後の空白を除いた入力のまま（正規化しない。11-1 §2.2.5）
  readonly occupationCode: number;
  readonly diagnosisExperience: DiagnosisExperience;
  readonly previousResultId: string | null; // 前回の候補（service が判定済み。11-1 §2.2.8。2.4 版）
  readonly sessionTokenHash: string;        // sha256 hex
  readonly tokenExpiresAt: Date;
  readonly meta: RequestMeta;               // respondent.register の ipAddress / userAgent（監査ログはリポジトリが同じバッチに書く）
}
export interface RegisteredRespondent {
  readonly respondentId: string;
  readonly sessionId: string;
  readonly registeredAt: Date;
}
export function registerRespondent(input: RegisterRespondentInput): Promise<RegisteredRespondent>;
```

バッチに積む文書（フィールドの詳細と検証スキーマは 02 が正。00 §2.2 の主要フィールドのみ示す）:

| コレクション | 文書 ID | 主なフィールド |
|---|---|---|
| `respondents` | 採番 | `organizationId`、`kind`、`name`、`phoneNumber`、`occupationCode`、`diagnosisExperience`、`teamCode: null`、`isExcluded: false`、`sessionId`、`usageLogId: null`（送信のときに書く。02 D02-36）、`previousResultId`（前回の候補か `null`。2.4 版）、`resultId: null`、`deletedAt: null`、`createdAt`／`updatedAt`（`serverTimestamp()`） |
| `assessmentSessions` | 採番（URL の `{sessionId}`） | `organizationId`、`respondentId`、`status: "draft"`、`sessionTokenHash`、`tokenExpiresAt`、`answers: {}`、`startedAt: null`、`lastSavedStepNo: null`（02 D02-37。`lastSavedPageNo` は書かない。2.3 版）、`lastAnsweredAt: null`、`submittedAt: null`、`resultId: null`、`deletedAt: null`、監査フィールド |
| `auditLogs` | 採番 | §2.6 の `respondent.register`（`actorKind: "respondent"`、`actorUid` = 採番した `respondentId`、`targetCollection: "respondents"`、`targetId` = 同じ、`details: { kind, previousCandidate }`。`kind` は保存した受検者区分、`previousCandidate` は前回の候補があれば `true`。2.4 版） |

- `deletedAt: null` を作成時に明示的に書くのは、母集団クエリの `deletedAt == null` 条件に一致させるためです（00 §1.11、§2.1）。
- `sessionTokenHash` の一意性: 32 バイトの乱数由来のため、存在確認は行いません（00 §2.1）。

### 4.3 進行状態の取得と開始

#### `GET /api/v1/respondent/sessions/{sessionId}`

中断・再開（00 D-16、D-32）と、受験画面の初期表示に使います（受験画面の Server Component は同名の service `getSessionProgress` を直接呼ぶ）。

| 項目 | 内容 |
|---|---|
| 認可 | セッショントークン（§2.5.2）。`submitted` でも 200 を返す（完了画面が状態を確認できるように） |
| 処理 | `assessmentSessions` 1 文書（`answers` map を含む。§2.5.2 の検証で取得済みの文書を再利用し、追加の読み取りは行わない）+ `organizations` 1 文書（`name`）。`answers` map（キー `"1"`〜`"144"`）を `questionNo` 昇順の配列に変換する（00 D-29） |
| 監査ログ | なし |

レスポンス（200）:

```json
{
  "sessionId": "Ses3aB5cD7eF9gH1jK2m",
  "organizationName": "サンプル歯科医院",
  "kind": "applicant",
  "status": "draft",
  "startedAt": "2026-09-17T01:25:00.000Z",
  "lastSavedStepNo": 2,
  "answeredCount": 57,
  "totalCount": 144,
  "answers": [
    { "questionNo": 1, "choiceCode": 2 },
    { "questionNo": 2, "choiceCode": 4 }
  ],
  "tokenExpiresAt": "2026-09-24T01:23:45.678Z"
}
```

- `answers` は `questionNo` 昇順の **配列** です（05 §7.1 の仮の `Record<QuestionNo, ChoiceCode>` ではない。設計判断 D04-44: JSON のキーが数値文字列になる `Record` より、配列の方が zod での検証と TypeScript の型が素直になる。画面側は `new Map(answers.map(a => [a.questionNo, a.choiceCode]))` で引く）。144 件でも約 4 KB のため分割しません。
- 今のステップ（再開位置）は応答に **含めません**。画面側が `answers` から、未回答の設問がある最初のステップを求めます（`resolveCurrentStepNo`。11-1 §2.4.8、05 D05-08）。`lastSavedStepNo`（1〜4 または `null`。M7 より前の文書は `null`。02 D02-37）は参考の値です（2.3 版で `lastSavedPageNo` を置き換えた。11-1 §3.4.4。§4.4 D04-18）。
- 受検者の氏名・電話番号は返しません（画面で使わない。要件定義書 §7 S-03・S-04 に表示なし）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 401 | `RESPONDENT_TOKEN_INVALID` | Cookie なし・不一致・文書なし（削除済みを含む） |
| 401 | `RESPONDENT_TOKEN_EXPIRED` | `tokenExpiresAt` 経過 |
| 404 | `NOT_FOUND` | `sessionId` が文書 ID の形式でない |

#### `POST /api/v1/respondent/sessions/{sessionId}/start`

「開始する」（要件定義書 §6.1 U-04）の押下を記録します。設計判断 D04-12: `assessmentSessions.startedAt`（00 §2.2）を埋めるための最小の API。設問ページへの遷移の可否は 05 §5.2.2 D05-32 に従い、**200 を受け取ったときだけ遷移** します（05 は `startedAt` を設問ページ表示の前提条件にしているため。1.2 版で 1.1 版の「失敗しても設問画面へ進めてよい」を取り下げ）。

| 項目 | 内容 |
|---|---|
| 認可 | セッショントークン、`status == "draft"`（`submitted` は 409 `SESSION_ALREADY_SUBMITTED`） |
| リクエスト | 本文なし（`Content-Type` 不要） |
| 処理 | トランザクション（`markSessionStarted({ sessionId, tokenExpiresAt, meta })`。02 §8.4）: `assessmentSessions/{sessionId}` を `transaction.get` → `status != "draft"` なら 409 → `startedAt == null` のときだけ `startedAt = serverTimestamp()` を設定（冪等）→ `tokenExpiresAt = now + 7 日` に延長 → 初回のみ `auditLogs` に `session.start` を同じトランザクションで作成。Cookie を同じ期限で再発行する（05 §6.1 に合わせる。設計判断 D04-45）。2 回目以降の冪等な呼び出しでは監査ログを書かない |
| レスポンス | 200（下記） |

レスポンス（200）:

```json
{
  "sessionId": "Ses3aB5cD7eF9gH1jK2m",
  "startedAt": "2026-09-17T01:25:00.000Z",
  "tokenExpiresAt": "2026-09-24T01:25:00.000Z"
}
```

- 05 §7.1 は `start` の応答を `RespondentSessionDto`（進行状態）としていますが、本書は上の最小形にします（設計判断 D04-45: `start` 直後の設問ページは Server Component が `getSessionProgress` で初期表示するため、応答に回答を含める必要がない）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 401 | `RESPONDENT_TOKEN_INVALID` / `RESPONDENT_TOKEN_EXPIRED` | Cookie 不正・期限切れ |
| 404 | `NOT_FOUND` | `sessionId` が文書 ID の形式でない |
| 409 | `SESSION_ALREADY_SUBMITTED` | 送信済み |

### 4.4 回答の保存 `PUT /api/v1/respondent/sessions/{sessionId}/answers`

要件定義書 §6.1 U-07（設問ごとに保持）、§9 可用性に対応します。**1 ステップのうち未送信の選択（1〜41 問）をまとめて保存** します（画面は選んだ時点で送る。11-1 §2.4.5・§3.4.2。2.3 版）。

| 項目 | 内容 |
|---|---|
| 認可 | セッショントークン、`status == "draft"` |
| 処理 | トランザクション 1 回（`saveAnswers`。02 §8.4）: `assessmentSessions/{sessionId}` を `transaction.get` → `status != "draft"` なら 409 → `answers` map を **フィールドパス指定の部分更新**（`answers.42`、`answers.43`、… を `FieldPath` で指定した `update()`。00 D-29。ほかのステップの回答は触らない）→ `lastSavedStepNo` / `lastAnsweredAt` を更新し、`tokenExpiresAt` を `now + 7 日` に延長。Cookie も同じ期限で再発行 |
| 監査ログ | なし（回答内容は評価情報。保存のたびに記録しない。送信時に `session.submit` が残る） |

リクエスト（`stepNo` はステップ番号 1〜4。2.3 版で通しページ番号 `pageNo` から変えた。11-1 §3.4.2）:

```json
{
  "stepNo": 2,
  "answers": [
    { "questionNo": 42, "choiceCode": 1 },
    { "questionNo": 43, "choiceCode": 3 }
  ]
}
```

zod スキーマ:

```ts
// lib/services/schemas/respondent.ts（続き）
import { choiceCodeSchema, scoredQuestionNoSchema } from "./common";
import { EXAM_STEP_COUNT } from "@/lib/masters/exam-steps";

/** ステップ番号 1〜4（11-1 §2.4.1） */
export const examStepNoSchema = z.number().int().min(1).max(EXAM_STEP_COUNT);

/** 1 ステップ分の回答（1〜41 問）。設問がそのステップに属するかは service が確かめる（11-1 §3.4.2） */
export const saveAnswersInputSchema = z
  .object({
    stepNo: examStepNoSchema,
    answers: z
      .array(z.object({ questionNo: scoredQuestionNoSchema, choiceCode: choiceCodeSchema }))
      .min(1)
      .max(41),
  })
  .superRefine((v, ctx) => {
    const seen = new Set<number>();
    v.answers.forEach((a, i) => {
      if (seen.has(a.questionNo)) {
        ctx.addIssue({ code: "custom", path: ["answers", i, "questionNo"], message: "設問番号が重複しています" });
      }
      seen.add(a.questionNo);
    });
  });
export type SaveAnswersInput = z.infer<typeof saveAnswersInputSchema>;
```

`stepNo` と設問番号の対応（service が使う純関数。`lib/masters/exam-steps.ts` に置く。画面のステップの定義（`EXAM_STEPS` など）は 05 の `lib/presentation/exam-steps.ts` が作る。設計判断 D04-46: service は `lib/presentation/` を import しないため、対応の関数は `lib/masters/` 側に置く。例外は入力の上限の定数 `NAME_MAX_LENGTH`・`PHONE_MAX_LENGTH`（§4.2。I/O の無い定数だけ）で、画面の検査と同じ値を 1 か所に置くため `lib/presentation/registration-rules.ts` から読む）:

```ts
// lib/masters/exam-steps.ts（純関数。I/O なし。2.3 版で lib/masters/exam-pages.ts を置き換えた）
import { ACTIVE_QUESTIONS, QUESTION_STEP_SIZES } from "./questions";
import type { QuestionNo } from "@/lib/scoring/types";

/** ステップの数（4） */
export const EXAM_STEP_COUNT = QUESTION_STEP_SIZES.length;

/** stepNo に属する設問番号の集合（QuestionDefinition.step で判定。範囲外の stepNo は空集合。03 §2.3） */
export function questionNosOfStep(stepNo: number): ReadonlySet<QuestionNo> {
  return new Set(ACTIVE_QUESTIONS.filter((q) => q.step === stepNo).map((q) => q.questionNo));
}
```

処理手順（`lib/services/answer-saving.ts`）:

1. `requireRespondentSession`。`status !== "draft"` なら 409 `SESSION_ALREADY_SUBMITTED`（トランザクション前の早期判定。最終判定はトランザクション内で行う）。
2. `questionNosOfStep(input.stepNo)` を求め、`answers[].questionNo` がすべてその集合に含まれることを確認。含まれない設問があれば 422 `VALIDATION_ERROR`（`details.issues[].path = "answers[i].questionNo"`、`message = "このステップの設問ではありません"`）。これにより `isActive = true`（1〜144）の確認も兼ねる。
3. `saveAnswers({ sessionId, answers, lastSavedStepNo: stepNo, tokenExpiresAt })`（02 §8.4。`answers` は `{ questionNo, choiceCode }` の配列を `Partial<Record<QuestionNo, ChoiceCode>>` に変換して渡す）をトランザクションで実行する。トランザクション内で `assessmentSessions/{sessionId}` を読み、`status != "draft"` または `deletedAt != null` なら中断して 409 `SESSION_ALREADY_SUBMITTED`（送信と保存が同時に走った場合の保護。1.x 版の DB トリガー `trg_answers_reject_after_submit` の代替）。`update()` には `answers.{questionNo}` をフィールドパス（`new FieldPath("answers", "42")`）で 1 問ずつ指定し、`lastSavedStepNo`、`lastAnsweredAt: serverTimestamp()`、`tokenExpiresAt`、`updatedAt` を同じ `update()` に含める（書き込みは 1 文書 1 回。00 §2.2 の理由 (2)）。`lastSavedPageNo` は書かない。
4. 更新後の `answers` のキー数（トランザクション内で読んだ文書の `answers` に今回の回答をマージして数える）を `answeredCount` にする。
5. 200 を返し、Cookie を再発行。

- 設計判断 D04-18（2.3 版で改）: 入力はステップ番号 `stepNo`（1〜4）とし、設問番号が `stepNo` のステップに属することを **サーバで検証** します（11-1 §3.4.2）。区切り（00 D-08）は 03 の `QUESTION_STEP_SIZES` と設問マスタの `step` に一元化されているため、区切りを変えても API の契約は変わりません。`lastSavedStepNo` は参考の値として保存するだけで、採点にも画面の今のステップの判定（回答から導出。11-1 §2.4.8）にも使いません。通しページ番号 `pageNo` を送る 2.2 版までの形は、`stepNo` が無いので 422 です（M7 の公開の時点で開いたままの古い画面。再読み込みで新しい画面になる。11-1 §3.6）。
- 設計判断 D04-19（2.3 版で改）: ステップの一部の設問だけの保存（1〜41 問）を受け付けます。画面は選んだ時点で未送信の選択を送ります（同時に 1 本。11-1 §2.4.5）。未回答チェックは画面（05）と送信 API（§4.5）で行います。
- 設計判断 D04-59（2.0 版）: 状態を条件にする更新（`draft` のときだけ保存・開始・送信する、`not_generated` / `failed` のときだけ AI 生成を開始する）は、すべて Firestore の **トランザクション**（`runTransaction`）で「読み取り → 条件判定 → 書き込み」を行います。Firestore にはフィールド値を条件にする更新（SQL の `UPDATE … WHERE status = …`）が無く、トランザクションの楽観ロック（読んだ文書が変更されていれば自動で再試行）が同時リクエストの片方だけを成功させる唯一の手段だからです。バッチ（`WriteBatch`）は条件判定を伴わない複数文書の書き込み（登録）にだけ使います。

レスポンス（200）:

```json
{
  "sessionId": "Ses3aB5cD7eF9gH1jK2m",
  "stepNo": 2,
  "savedCount": 2,
  "answeredCount": 43,
  "totalCount": 144,
  "lastSavedStepNo": 2,
  "tokenExpiresAt": "2026-09-24T02:00:00.000Z"
}
```

- 今のステップ（再開位置）は含めません（画面側が保存済み回答から導出する。11-1 §2.4.8。§10）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 401 | `RESPONDENT_TOKEN_INVALID` / `RESPONDENT_TOKEN_EXPIRED` | Cookie 不正・期限切れ |
| 404 | `NOT_FOUND` | `sessionId` が文書 ID の形式でない |
| 409 | `SESSION_ALREADY_SUBMITTED` | 送信済み（トランザクション内の `status` 判定を含む） |
| 422 | `VALIDATION_ERROR` | `stepNo` が無い・1〜4 以外（`pageNo` だけの 2.2 版までの形を含む）、設問番号が 1〜144 以外、選択肢が 1〜5 以外、重複、`stepNo` のステップに属さない設問番号、0 件・42 件以上 |
| 503 | `SERVICE_UNAVAILABLE` | トランザクションの再試行上限超過など Firestore の一時的な失敗（§2.4）。画面は未送信のまま残し、次の選択と「次へ」「送信する」のときに送り直す（11-1 §2.4.5。05 の `sessionStorage` の退避が効く） |

### 4.5 送信 `POST /api/v1/respondent/sessions/{sessionId}/submit`

要件定義書 §6.1 U-08、§6.3、§9 性能（採点は送信時に同期実行し 2 秒以内）に対応します。

| 項目 | 内容 |
|---|---|
| 認可 | セッショントークン、`status == "draft"` |
| リクエスト | 本文なし。**最終ページの回答は事前に §4.4 で保存されていること**（送信 API は回答を受け取らない。設計判断 D04-20: 保存と送信を分けることで、送信失敗時も回答が失われない） |
| 処理 | トランザクション 1 回（02 の `submitSession({ sessionId, meta }, deps)`。02 §8.4）の中で、`assessmentSessions` を読み → `status` 検査 → `assertAnswerMap`（03）→ `scoreAnswers`（03。純関数、数十 ms）→ `results` 作成、`assessmentSessions.status = "submitted"`、`respondents`（`resultId`・`usageLogId`）、利用履歴の作成（M7 より前の登録で文書があれば `resultId`・`submittedAt` の更新。11-1 §2.7.4。2.3 版）、前回の結果の `updatedAt`（再受験のつながりを確定するときだけ）、`auditLogs`（`session.submit`）の 5 書き込み（つなぐときは 6）をコミットする（00 §2.2）。前回の候補（`respondents.previousResultId`）があれば、同じトランザクションの中で前回の結果と Q-M7-1 を読んでつなぐかを決める（11-1 §2.7.3。2.4 版） |
| 二重送信防止 | (1) service がトランザクション前に `ctx.status` を確認し 409。(2) トランザクション内で読み直した `status != "draft"` なら中断して 409（楽観ロックにより、同時リクエストの片方だけがコミットに成功する。D04-59）。(3) 画面は送信中の印を立て、以後の「送信する」を無視する（11-1 §2.4.7） |
| 監査ログ | `session.submit`（同じトランザクション。`details: { scoringVersion, linkedPrevious }`、`targetCollection: "results"`、`targetId` = 採番した `resultId`。`linkedPrevious` は前回の結果につないだら `true`。前回の結果の ID は入れない。11-1 §2.7.5。2.4 版） |

処理手順（`lib/services/submission.ts`）:

```ts
export async function submitSession(ctx: RespondentSessionContext): Promise<{ readonly resultId: string; readonly submittedAt: string }>;
```

1. `ctx.status !== "draft"` なら 409 `SESSION_ALREADY_SUBMITTED`。
2. 02 の `submitSession({ sessionId, meta: ctx.request }, { scoreAnswers, assertAnswerMap })`（02 §8.4。service の `submitSession` とは別モジュール。import 時に別名を付ける）を呼ぶ。採点関数（03）は `deps` として service が渡し、リポジトリはトランザクションの中で次を行う:
   1. `assessmentSessions/{sessionId}` を `transaction.get`。無い、または `deletedAt != null` なら `SESSION_NOT_FOUND`（トークン検証の直後に削除された場合のみ）。`status != "draft"` なら `SESSION_ALREADY_SUBMITTED`。
   2. `respondents/{respondentId}` を `transaction.get`（`kind`・`teamCode`・`isExcluded` を `results` に複製するため。00 D-34）。`respondent.usageLogId` が `null` でなければ `usageLogs/{usageLogId}` を `transaction.get`（M7 より前の登録の利用履歴。02 D02-36。クエリではなく `get`。2.3 版）。`respondent.previousResultId`（前回の候補）が `null` でなく文書 ID の形（`docIdSchema`）なら、`results/{previousResultId}`（判定に使う `organizationId`・`deletedAt` だけを射影して `transaction.getAll` で読む。指標・氏名は読まない）と Q-M7-1（同じ組織で `previousResultId == 前回の候補` かつ `deletedAt == null` の `results`、limit 1。02 の `nextResultsQuery()` に `select()` を付けて、有無だけを見るので文書名だけを読む）を `transaction.get`（候補の無い受験と M7 より前の受検者は読まない。文書 ID の形でない候補も読まずにつながない: 登録は形を確かめた値しか書かないが、想定外の値で送信全体を失敗させないための守り。2.4 版）。**読み取りはすべて書き込みの前に行う**（Firestore のトランザクションの制約。実装時確認）。つなぐのは、前回の文書があり、`organizationId` が同じで、`deletedAt == null`、かつ Q-M7-1 が 0 件のときだけ（11-1 §2.7.3 の手順 3。10 K-31 ①）。つながないときも受検者区分（`executive`）と区分（在籍）はそのままで、受験者に知らせない。
   3. `answers` map を `toAnswerMap()`（02 §5.5 の mapper。キーを数値に変換）で `Record<number, number>` にし、`assertAnswerMap(map)`（03 §2.3）。`InvalidAnswerMapError` はトランザクションを中断して 422 `ANSWERS_INCOMPLETE` に変換し、`details.missing` に欠落設問番号（昇順）を入れる。`invalid` が空でなければ同じコードで `details.invalid` に設問番号だけを入れる（値は入れない）。採点前の検証のため、例外による中断では何も書かれない。
   4. `scoreAnswers(map)` → `ScoreResult`。`scoringVersion` は `SCORING_VERSION`。純関数のためトランザクションが再試行されても結果は同じ。
   5. `results` を採番して `create`: `organizationId`、`respondentId`、`sessionId`、`ScoreResult` の全フィールド（map のまま。`toResultDocFields(score)`。02 §5.5 `lib/db/mappers/`）、`submittedAt`（トランザクション内で採った `Timestamp.now()`。3 文書で同じ値。02 §8.1）、複製フィールド `respondentKind`・`teamCode`・`isExcluded`（`respondents` の値）、`aiGenerationStatus: "not_generated"`、`aiGenerationStartedAt: null`、`aiGenerationError: null`、`latestAiAnalysisId: null`、`deletedAt: null`、監査フィールド。M7 の項目: 区分 `employmentStatus = initialEmploymentStatus(respondent.kind)`（`applicant` → 求職者、`executive` → 在籍）、`hiredOn`・`leftOn`・`staffRole` = `null`、`previousResultId` = つないだ前回の結果の ID（つながなければ `null`。2.4 版）、AI の 3 系統の作成時の値（11-1 §2.7.2、02 §8.4）。
   6. `assessmentSessions` を `update`: `status: "submitted"`、`submittedAt: serverTimestamp()`、`resultId`。`answers` はそのまま残す（再採点や検証に使う）。
   7. `respondents` を `update`: `resultId`・`usageLogId`。利用履歴: `usageLogId` の文書があれば `update`（`resultId`、`submittedAt`。M7 より前の登録）、無ければ（`usageLogId` が `null`、または文書が無い）`create`（ID はトランザクションの外で採番。`organizationId`、`respondentId`、`resultId`、`respondentKind = respondent.kind`、`name`・`phoneNumber`・`diagnosisExperience` は受検者から写す、`registeredAt = respondents.createdAt`、`submittedAt`（結果と同じ値）。`usageLogCreateSchema` は `resultId`・`submittedAt` を必須にする。11-1 §2.7.4・§3.2.4。2.3 版）。
   8. つなぐときだけ、前回の結果に `updatedAt`（`serverTimestamp()`）だけを `update` する（同じ前回につなごうとする 2 つの送信を直列にし、やり直した側が Q-M7-1 で止まる。02 §10 の I-M7-2。2.4 版）。`respondents.previousResultId` は書き換えない（I-M7-3）。
   9. `auditLogs` を `create`（`session.submit`。`linkedPrevious` はつないだら `true`）。
3. リポジトリの例外を変換: `SESSION_ALREADY_SUBMITTED` → 409、`ANSWERS_INCOMPLETE` → 422、`SESSION_NOT_FOUND` → 404。Firestore の一時的な失敗は 503 `SERVICE_UNAVAILABLE`（§2.4）。
4. 200 を返す。Cookie は削除しない（完了画面が `GET …/sessions/{sessionId}` で状態を確認できるように残す。期限は延長しない）。

- `submittedAt` の応答値: `serverTimestamp()` はコミット後に確定するため、応答にはトランザクション内で採った `Date`（サーバの現在時刻）を返し、文書には `serverTimestamp()` を書きます。両者は数十 ms 程度ずれ得ますが、表示は分単位のため問題ありません（実装時確認: コミット後に `results` を読み直す方が厳密。読み取り 1 回の追加で済むため、厳密さを優先する場合は読み直す）。

レスポンス（200）:

```json
{
  "sessionId": "Ses3aB5cD7eF9gH1jK2m",
  "status": "submitted",
  "submittedAt": "2026-09-17T01:40:12.345Z",
  "nextUrl": "/exam/Ses3aB5cD7eF9gH1jK2m/complete"
}
```

- `resultId` と採点結果は受検者に返しません（要件定義書 §4: 受検者は結果を閲覧しない）。
- 2 秒の待ちは画面で行います（「ロード中」を出したまま、応答から 2,000 ミリ秒待って完了画面へ。11-1 §2.4.7）。API は採点が終わったらすぐ応答します（2.3 版で「既存の 2 秒待機は再現しない」を改めた。11-1 §3.4.3）。
- `ANSWERS_INCOMPLETE` の欠落設問番号は `details.missing`（05 §7.1 の仮称 `details.missingQuestionNos` ではない）。05 は `missing[0]`（無ければ `invalid[0]`）の設問があるステップ（`stepOf`）を今のステップにし、未回答に印を付けます（11-1 §2.4.7。§10）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 409 | `SESSION_ALREADY_SUBMITTED` | 送信済み |
| 422 | `ANSWERS_INCOMPLETE` | Q1〜Q144 に欠落。`details: { "missing": [141, 142, 143, 144] }` |
| 401 | `RESPONDENT_TOKEN_INVALID` / `RESPONDENT_TOKEN_EXPIRED` | Cookie 不正・期限切れ |
| 404 | `NOT_FOUND` | `sessionId` が文書 ID の形式でない |
| 404 | `SESSION_NOT_FOUND` | 送信トランザクションが `assessmentSessions` 文書を見つけられない（トークン検証の直後に論理削除された場合のみ。通常は発生しない） |
| 503 | `SERVICE_UNAVAILABLE` | トランザクションの再試行上限超過など Firestore の一時的な失敗（採点結果は保存されない。再送信可能） |
| 500 | `INTERNAL_ERROR` | 予期しない失敗（同上） |

### 4.6 受検フロー全体（シーケンス）

```mermaid
sequenceDiagram
    participant R as 受検者（ブラウザ）
    participant API as /api/v1/respondent
    participant S as lib/services
    participant SC as lib/scoring
    participant DB as Firestore（Admin SDK）
    Note over R: 受験者登録の画面は組織を読まない（「診断に進む」で確かめる。11-1 §2.2.1）
    R->>API: POST sessions（氏名・電話・職業・診断経験。再受験リンクなら previousResultId）
    API->>S: registerRespondent
    S->>DB: 前回の候補の判定（previousResultId があるとき。canLinkAsPrevious: results 1 + Q-M7-1）
    S->>DB: registerRespondent（respondents, assessmentSessions, auditLogs を 1 バッチ）
    S-->>API: sessionId + トークン
    API-->>R: 201 + Set-Cookie tk_session
    R->>API: POST sessions/{id}/start
    API->>DB: トランザクション: startedAt, tokenExpiresAt 延長, auditLogs session.start
    API-->>R: 200 + Set-Cookie（期限更新）
    loop 選んだ時点（同時に 1 本。未送信の選択をステップごとに）
        R->>API: PUT sessions/{id}/answers（{ stepNo, answers }。1〜41 問）
        API->>DB: トランザクション: answers.{n} の部分更新, lastSavedStepNo, tokenExpiresAt 延長
        API-->>R: 200 + Set-Cookie（期限更新）
    end
    R->>API: POST sessions/{id}/submit（確認なし。画面はロード中）
    API->>S: submitSession
    S->>DB: トランザクション開始: assessmentSessions, respondents, usageLogs（usageLogId があれば）、前回の結果と Q-M7-1（前回の候補があれば）を読む
    S->>SC: assertAnswerMap → scoreAnswers
    S->>DB: results 作成（previousResultId）, status=submitted, respondents（resultId・usageLogId）, usageLogs 作成（M7 より前の登録は更新）, 前回の結果の updatedAt（つなぐときだけ）, auditLogs session.submit をコミット
    API-->>R: 200 nextUrl=/exam/{id}/complete
    Note over R: ロード中のまま 2,000 ミリ秒待って完了画面へ（11-1 §2.4.7）
```

## 5. 管理者 API

管理者 API はすべて `requireAdmin`（§2.5.1）を通し、Firestore へのアクセスは Admin SDK（`lib/db/`）で行います。Admin SDK にはセキュリティルールもロールも無いため、**認可はすべて service のコード** です（設計判断 D04-21 改（2.0 版）: 1.x 版の「RLS を第 4 層として常に効かせる」は無くなり、代わりに次の 3 点を全 service で必ず行う）:

1. 組織に属するコレクションへのクエリは `organizationId == ctx.organizationId` の等価条件を必ず含める（00 §2.1）。
2. 単一文書を取得したら、`organizationId` がクレームと一致すること、`deletedAt == null` であることを `assertVisibleToAdmin(ctx, doc)`（`lib/services/visibility.ts`。§8.1）で検証し、満たさなければ 404（D04-07）。
3. 受検者に紐づく文書（`respondents`、`results`、`usageLogs`）は、`kind` / `respondentKind` が `executive` かつ `ctx.canViewExecutives == false` なら 404（一覧系はクエリ条件 `respondentKind == "applicant"` で除外。00 §5）。

### 5.1 アカウント `GET/PATCH /api/v1/admin/me`、`POST /api/v1/admin/me/login-events`

要件定義書 §6.2 A-12 に対応します。

#### `GET /api/v1/admin/me`

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上 |
| 処理 | `AdminContext` + `organizations` 1 文書（`getOrganization(ctx.organizationId)`。`deletedAt != null` なら 403 `ADMIN_SUSPENDED`（組織ごと停止している状態。画面は E-01。2.14 版: 画面は利用停止の表示。11-8 §2.7.2））。受検リンク 2 種をサーバ側の `appBaseUrl()`（01。`NEXT_PUBLIC_APP_BASE_URL`、無ければ `https://${VERCEL_URL}`）から組み立てる。画面は返された文字列を表示するだけ（01 の方針: ブラウザは公開 URL を組み立てない） |
| 監査ログ | なし |

レスポンス（200）:

```json
{
  "adminUserId": "u1AbCdEfGhIjKlMnOpQrStUvWxYz",
  "name": "山田 花子",
  "email": "（Firebase Auth のメールアドレス。セッション Cookie の email クレーム）",
  "role": "owner",
  "canViewExecutives": true,
  "organization": {
    "organizationId": "Org7Kq2mN4pR8sT1vW3x",
    "name": "サンプル歯科医院",
    "code": "SAMPLE-001",
    "customerNumber": "C-0001"
  },
  "links": {
    "applicant": "https://example.invalid/exam?q=Org7Kq2mN4pR8sT1vW3x&p=user",
    "executive": "https://example.invalid/exam?q=Org7Kq2mN4pR8sT1vW3x&p=executives",
    "adminInvite": "https://example.invalid/admin/signup?q=<招待トークン（base64url 43 文字）>"
  },
  "pendingAnnouncements": ["employment_analysis", "ai_training", "ai_recruitment"]
}
```

- 2.15 版（M7 の PR-7.13b。11-8 §3.7、10 K-30）: `links.adminInvite` は管理者を追加するリンクです。`organizations.inviteToken`（平文。02 §3.1）から `inviteLink()`（`lib/auth/invite-token.ts`）で組み立て、役割で出し分けずに全管理者に返します（作り直せるのは責任者（`owner`）と `super_admin` だけ。§5.2）。平文が無い組織（`inviteToken` が `null`。M7 より前に作り、移行をまだ動かしていないもの。01 §3.4）だけ `null` です。発行日時の `adminInviteIssuedAt` は、画面で使わなくなったのでやめました。リンクは秘密の値なので、ログと監査ログには出しません（応答は §2.1 のとおり `Cache-Control: no-store`）。
- （2.14 版までの記録。今は上のとおり）`links.adminInvite` は **常に `null`** です（2.0 版で変更。設計判断 D04-56）。理由: `organizations` には招待トークンの SHA-256 ハッシュ（`inviteTokenHash`）だけを保存し、平文を持たないため（00 §2.2、§2.1「一意にしたい値は乱数由来」）、サーバはリンクを再構成できません。平文は `POST /api/v1/admin/organization/invite-token`（§5.2）の応答で **再発行時に 1 度だけ** 返し、画面はそれを表示・コピーさせます。`adminInviteIssuedAt` は `organizations.inviteTokenIssuedAt`（未発行なら `null`）で、「発行済みのリンクがある」ことだけを画面に示すために返します。1.x 版の D04-22（`admin` にも招待リンクを表示）は、再発行が owner 限定（§5.2）である以上 `admin` には表示できなくなるため取り下げます（要件定義書 §6.2 A-12 の「アカウント画面に管理者追加用リンク」との差異。依頼主確認事項。§11 D04-56）。
- `email` はセッション Cookie の `email` クレームです（§2.5.1 手順 6。2.14 版で手順の番号を送った）。メールアドレスを変更した直後は再ログインを求めるため（下記 `PATCH`）、古い値が表示され続けることはありません。
- `code` / `customerNumber` は未設定のとき `null`。
- 2.17 版（M7 の PR-7.16。11-8 §2.8.1・§3.7、10 K-35）: `pendingAnnouncements` は、ログインしている本人がまだ閉じていない新機能のお知らせのキーを、出す順（`employment_analysis` → `ai_training` → `ai_recruitment`）に並べたものです。`ai_training` は、育成・定着の AI 解説が有効なとき（`isAiKindEnabled("training")`。§8.3）だけ入ります（上の例は、有効で、3 つとも未読のとき）。全部閉じていれば空の配列です。`pendingAnnouncementsFor(ctx)`（`lib/services/announcements.ts`。§8.3）が、`requireAdmin` で読んだ既読（`ctx.dismissedAnnouncements`。§2.5.1）から決めるので、Firestore の読み取りは増えません。既読は管理者ごとで、役割を問いません。ほかの管理者の既読は、この応答にも、管理者一覧（§5.11）にも出しません。`PATCH /api/v1/admin/me` の応答にも同じ項目が入ります。管理画面のページ（`renderAdminPage`）は、同じ `getMe` の値を、新機能のお知らせの部品（06 §2.3・§2.4）に渡します。既読にするのは §5.13 の API です。

エラー（`requireAdmin` 共通。以降の管理者 API でも同じため、各 API の表では省略する）:

| HTTP | code | 条件 |
|---:|---|---|
| 401 | `UNAUTHENTICATED` | セッション Cookie なし（middleware が先に返す。§8.5）・検証失敗・期限切れ・失効 |
| 403 | `ADMIN_NOT_REGISTERED` | クレーム不正、`adminUsers/{uid}` 文書なし、文書の `organizationId` 不一致 |
| 403 | `ADMIN_SUSPENDED` | `adminUsers.isSuspended == true` または `deletedAt` 設定済み、組織が論理削除済み（2.14 版: `GET /me`・`PATCH /me` だけ。下の注記）。2.14 版: 責任者以外で、組織の有効な責任者が 1 人以上いて全員が停止（§2.5.1 の手順 5） |

- 2.14 版（M7 の PR-7.13a。11-8 §2.7.1 の 3）: 組織の論理削除は `requireAdmin` では判定しません（`requireAdmin` は組織の文書を読まない）。403 `ADMIN_SUSPENDED` にするのは、`organizations` を読む `GET /me`・`PATCH /me`（`lib/services/admin-account.ts` の `getMe`・`updateMe`）と、`getMe` を通る管理画面（`renderAdminPage`。利用停止の表示になる）だけです。回答一覧・結果詳細などのほかの管理者 API は組織の論理削除を見ないので、削除した組織の管理者も呼べます（招待のリンクの再発行（§5.2）は、`requireOwner` を通ったあとリポジトリが組織を読むので、404 `ORGANIZATION_NOT_FOUND` になる）。コードは変えていません。依頼主の判断で、コードでは止めず、運用の手順で防ぐと決めました（2026-12-22。10 K-54）。運用では、組織を論理削除するときに、その組織の管理者も `scripts/set-admin-role` で止めます（止める順は 02 §9.9 の 2.16 版）。

#### `PATCH /api/v1/admin/me`

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上 |
| リクエスト | `name`、`email`、`password` のいずれか 1 つ以上。`email` または `password` を変更するときは `reauthIdToken`（ブラウザで現在のパスワードにより再認証して得た ID トークン。下記）必須。2.0 版で `currentPassword` から変更。2.15 版（11-8 §3.8、10 K-39 Q-21）: 受け取るのは `name` と `email` だけ。`password` は知らない項目として取り除く（`password` だけなら、変更する項目が無いので 422）。`reauthIdToken` が要るのは `email` を変えるときだけ |
| 処理 | `name` → `adminUsers.displayName` を `update`（`updateAdminUserDisplayName`。02 参照）。Firebase Auth の `displayName` も `updateUser({ displayName })` で同期する（一覧の `getUsers` では使わないが、コンソールでの識別のため）。`email` → Admin SDK `updateUser(uid, { email })`（即時反映。確認メールは送らない。設計判断 D04-57）。`password` → Admin SDK `updateUser(uid, { password })`。`email` / `password` を変更した場合は続けて `revokeAdminSessions(uid)`（`revokeRefreshTokens`。02 §9.11）で全セッションを失効させ、応答でセッション Cookie を削除して `reloginRequired: true` を返す（他端末に残った古いセッションも無効化するため）。2.15 版（11-8 §3.8）: `password` の分は無くなった。順は、（`email` があれば）再認証の確かめ → Firebase Auth の `updateUser`（重複のメールアドレスはここで 409）→ `adminUsers.displayName` → 監査ログ →（`email` があれば）`revokeAdminSessions`。Cookie の削除と `reloginRequired: true` も `email` を変えたときだけで、氏名だけならログインしたまま |
| 監査ログ | `account.update`（`details: { "fields": ["name", "email"] }`。値は入れない。`fields` は変更した項目名の配列で、§2.6 `AuditDetails` の配列値）。`revokeAdminSessions` の前に書く。2.15 版: `fields` に入るのは `name`・`email` だけ。パスワードの変更は再設定のメールからになり、アプリのサーバを通らないので、監査ログには残らない |

現在のパスワードの検証（設計判断 D04-47 改（2.0 版））: Admin SDK にはパスワードを照合する API が無く（06 §8.2 の指摘）、Firebase Auth の REST API をサーバから呼ぶ方法は Web API キーの利用制限（00 §3.2。HTTP リファラー制限はサーバからの呼び出しを拒否し得る）と衝突します。そのため **ブラウザ側の再認証** に置き換えます:

1. 画面（06 §3.7）は「現在のパスワード」欄の値で `signInWithEmailAndPassword(auth, ctx.email, currentPassword)` を呼ぶ（`lib/firebase/client.ts`）。失敗（`auth/invalid-credential` など。コード名は実装時確認）は画面側で「現在のパスワードが正しくありません」（§2.4 の `CURRENT_PASSWORD_MISMATCH` と同じ文言）を表示し、API は呼ばない。2.15 版: 使うのはアカウント画面の「メールアドレスを変更」だけです（欄の名前は「パスワード」）。試行が多すぎるときと通信の失敗は、別の文にします（11-8 §2.9.7）。
2. 成功したら `getIdToken()` で ID トークンを取り、`signOut(auth)` でクライアント SDK の状態を捨て（ログイン時と同じ。00 §4.2）、`reauthIdToken` として `PATCH` の本文に入れる。
3. サーバは `verifyIdToken(reauthIdToken, true)` を行い、`uid` が `ctx.uid` と一致し、`auth_time` が現在から **5 分以内** であることを確認する。いずれかを満たさなければ 422 `CURRENT_PASSWORD_MISMATCH`（ID トークンの検証失敗もこのコードに寄せる。§2.4）。
4. 検証に使った ID トークンは応答・ログ・Firestore のどこにも保存しない。

- この方式はセッション Cookie を書き換えず（ID トークンをセッション Cookie に交換しない）、1.x 版 D04-47 の「利用者の Cookie を置き換えない」性質を保ちます。
- ブラウザ側のログイン試行のレート制限（`auth/too-many-requests`）は画面で扱い（06）、サーバ側の `verifyIdToken` はレート制限を受けません。

リクエスト:

```json
{
  "name": "山田 花子",
  "email": "（新しいメールアドレス）",
  "reauthIdToken": "（ブラウザで再認証して得た ID トークン）"
}
```

zod スキーマ:

```ts
// lib/services/schemas/admin-account.ts（2.15 版で、コードの今の形に写し直した。password をやめた）
import { z } from "zod";
import { requiredText } from "./common";

export const updateMeInputSchema = z
  .object({
    name: requiredText(100).optional(),
    email: z.email({ message: "メールアドレスの形式が正しくありません" }).max(254).optional(),
    reauthIdToken: z.string().min(1).max(4096).optional(),
  })
  .refine((v) => v.name !== undefined || v.email !== undefined, {
    message: "変更する項目がありません",
  })
  .refine((v) => v.email === undefined || v.reauthIdToken !== undefined, {
    path: ["reauthIdToken"],
    message: "現在のパスワードで再認証してください",
  });
export type UpdateMeInput = z.infer<typeof updateMeInputSchema>;
```

レスポンス（200）: `GET /api/v1/admin/me` と同じ形に `reloginRequired`（boolean）を加えたもの。`email` / `password` を変更した場合は `reloginRequired: true` で、応答の `Set-Cookie` がセッション Cookie を削除しています。画面は `/admin/login?reset=1` 相当の案内（06 T-36 と同じ趣旨。文言は 06）へ遷移します。1.x 版の `pendingEmail` は廃止します（即時反映のため）。2.15 版: `reloginRequired: true` になるのは `email` を変えたときだけです。画面は通知（06 T-37）を 1.5 秒見せてから `/admin/login` へ移ります（`reset=1` は付けません。付けるのは、パスワードの再設定のあとだけ。11-8 §2.9.7・§2.13.3）。2.17 版: `GET` と同じ形なので、`pendingAnnouncements`（上の `GET` の 2.17 版の注記）も入ります。

```json
{ "adminUserId": "…", "name": "山田 花子", "email": "（新しい値）", "role": "owner", "canViewExecutives": true, "organization": {}, "links": {}, "reloginRequired": true }
```

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 422 | `VALIDATION_ERROR` | 項目なし、形式不正、パスワード短い、Firebase のパスワードポリシー違反（`auth/invalid-password`。`issues[0].path = "password"`）。2.15 版: パスワードの分は無くなった |
| 422 | `CURRENT_PASSWORD_MISMATCH` | `reauthIdToken` の検証失敗・`uid` 不一致・`auth_time` が 5 分より前 |
| 409 | `EMAIL_ALREADY_REGISTERED` | Firebase Auth が重複メールを拒否（`auth/email-already-exists`） |

- パスワードの強度規則（8 文字以上、英字と数字を含む。01 の仮置き）は Firebase Auth のパスワードポリシー（Firebase コンソール。01）で強制できることを実装時確認とし、できない場合は zod の `refine` で同じ規則を検証します。2.15 版: この API はパスワードを受け取らなくなりました。この規則（と 72 文字までの上限）をサーバで課すのは、`POST /auth/invite` の入力検証だけです（§6.1）。再設定のメールから決めるパスワードには、今の本番ではコンソールのポリシー（01 §5.3）だけが当たります（Firebase の画面で決めるため。画面の判定が当たるのは、アプリの画面で決めるとき。§6.4、10 K-62）。
- 設計判断 D04-23: 要件定義書 §6.2 A-12 に「現在のパスワード」の入力は記載がありません（未確認）。個人情報を扱う管理画面のため、パスワードとメールアドレスの変更時は現在のパスワードによる再認証を必須にします（2.0 版でメールアドレス変更にも拡大。Firebase Auth のクライアント SDK がメール変更に最近のログインを要求する慣行に合わせる）。06 分冊はフォームに項目を置いています（06 §3.7）。2.15 版: パスワードは再設定のメールで変えるようになった（10 K-39 Q-21）ので、再認証を求めるのはメールアドレスの変更だけです。
- 実装時確認: Admin SDK の `updateUser({ password })` / `updateUser({ email })` が既存の refresh token を自動で失効させるかどうか。自動で失効する場合も `revokeAdminSessions` を明示的に呼ぶ設計は変えません（冪等）。2.15 版: 残っているのは `email` の変更だけです。Auth Emulator は、メールアドレスの変更だけで前のセッションを無効にします（Emulator の実装を読んで確かめた。本番の Firebase では確かめていない）。`revokeAdminSessions` は今のまま呼びます。

#### `POST /api/v1/admin/me/login-events`

`admin.login` を記録するための API です（設計判断 D04-24 改（2.0 版）: 2.0 版では `POST /auth/session`（§6.1）がサーバ側でログイン成功を検知できるため、そこで書く案もある（06 §8.2 の依頼 (5)）。しかし `POST /auth/session` の時点ではクレーム・`adminUsers` の検証（§2.5.1 手順 3〜4）を行わず、`organizationId` を確定できない（D04-54）ため、`requireAdmin` を通るこの API で記録する 1.x 版の方式を **維持** する。00 §4.2（2.0 版）の一覧とも一致する）。

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上 |
| リクエスト | 本文なし |
| 処理 | `auditLogs` に `admin.login` を 1 件作成（`actorUid` = `ctx.uid`、`targetCollection: "adminUsers"`、`targetId` = `ctx.uid`）。**それ以外の読み書きはしない** |
| レスポンス | 204 |

- `admin.signup` は招待受理 `POST /auth/invite`（§6.3）が書きます（D04-36 改）。この API では書きません。
- 呼び忘れやブロックがあっても業務には影響しません（監査記録の欠落として扱い、06 分冊はログイン成功後・パスワード再設定後の自動ログイン後に必ず呼ぶ）。`admin.login` の実行元 IP は `x-forwarded-for` から取得します。2.15 版: 呼ぶのは、ログイン（M-01）と、管理者追加の登録のあとのログイン（M-02）です。パスワード再設定のあとの自動ログインは無くなりました（11-8 §2.13.3）。
- 2.14 版（M7 の PR-7.13a。11-8 §3.6）: 組織の停止（§2.5.1 の手順 5）で止まった管理者もログインはでき（`POST /auth/session` は今のまま）、この API は `requireAdmin` で 403 `ADMIN_SUSPENDED` になります。画面はこの失敗を捨てて移るので、`admin.login` は残りません（今の作りのまま）。

エラー: `requireAdmin` 共通のもののみ（401／403）。

### 5.2 招待トークンの再発行 `POST /api/v1/admin/organization/invite-token`

1.x 版 02 の提案を採用して追加した API です（設計判断 D04-25）。2.0 版では、招待リンクの平文を得られる **唯一の手段** になります（§5.1 D04-56）。2.15 版（M7 の PR-7.13b。11-8 §3.9）: 平文は `GET /api/v1/admin/me` でもいつも返すので（§5.1）、唯一の手段ではなくなりました。画面の名前は「リンクを作り直す」です（11-8 §2.9.4）。この API の要求と応答は変えていません。

| 項目 | 内容 |
|---|---|
| 認可 | owner／super_admin（`requireOwner`）。`admin` は 403 `ROLE_REQUIRED` |
| リクエスト | 本文なし |
| 処理 | `rotateInviteToken({ organizationId: ctx.organizationId, actor: { kind: "admin", uid: ctx.uid, role: ctx.role }, meta: ctx.request })`（`organizations-repository.ts`。02 §8.3）を呼ぶ。リポジトリが `issueInviteToken()`（`lib/auth/invite-token.ts`。32 バイトの乱数 → base64url 43 文字の平文と SHA-256 hex）で生成し、`organizations` の `update`（`inviteTokenHash`・`inviteTokenIssuedAt`）と `auditLogs` の `organization.rotate_invite_token` を 1 バッチで実行して `{ inviteToken, issuedAt }` を返す。service は平文をリンクに組み立てて応答にだけ含め、Firestore・ログに残さない。2.15 版: 平文（`inviteToken`）も、同じ更新で `organizations` に保存する（10 K-30、02 §3.1。書き込みは M7 の PR-7.2 から）。ログと監査ログに残さないことは変わらない |
| レスポンス | 200（下記） |

レスポンス（200）:

```json
{
  "adminInvite": "https://example.invalid/admin/signup?q=<新しい招待トークン（base64url 43 文字）>",
  "rotatedAt": "2026-09-17T03:00:00.000Z"
}
```

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 403 | `ROLE_REQUIRED` | `admin` が呼んだ（`requireOwner`） |

- 再発行すると旧リンクは即時無効になります（ハッシュが置き換わるため）。06 分冊はアカウント画面に「管理者追加用リンクを再発行する」ボタン（オーナーのみ表示）と確認ダイアログを置き、応答の `adminInvite` をその場で表示・コピーさせます。ページを離れると平文は再取得できません（06 への引き渡し。§10）。2.15 版: 画面は「リンクを作り直す」（責任者だけ）と確認のポップアップ（06 P-07）で、応答の `adminInvite` でカードのリンクを置き換えます。リンクはいつも表示しているので、ページを開き直しても同じものが出ます（11-8 §2.9.4）。
- トークンの形式は 02 §9.7 が確定した base64url（43 文字。`^[A-Za-z0-9_-]{43}$`）で、`POST /auth/invite` の入力検証（§6.3）と受検者トークン（§2.5.2）も同じ形式です。

### 5.3 回答一覧 `GET /api/v1/admin/results`

要件定義書 §6.2 A-02（列、回答日時降順）、A-03（チーム）、A-04（除外）、A-13（幹部はオーナーのみ）に対応します。2.5 版（M7 の PR-7.5）で 11-2 §3.5 の形に改めました（同じ人の受験を 1 行にまとめ、閲覧範囲の全行を返す）。詳細は 11-2 §3.5 が正で、本書は要約です。

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上。既存スタッフ（幹部。`executive`）の受験は owner／super_admin にのみ返す（`admin` のときはクエリに `respondentKind == "applicant"` を付ける。00 §5、10 K-29） |
| クエリ | なし（2.4 版までの `q`・`teamCode`・`excluded`・`kind`・`sort`・`order`・`page`・`pageSize` はやめた。付いていても無視する）。検索・絞り込み・並び替え・表示の上限は画面で行う（11-2 §2.7・§2.8） |
| 処理 | `listResultRows(ctx)`（`lib/services/result-list.ts`。下の手順） |
| 監査ログ | `result.list`（`details: { "rowCount": 行数, "examCount": 受験の件数 }`。11-2 §3.10） |

処理手順（`listResultRows`）:

1. `listResults({ viewer })`（`results-repository.ts`。02 §8.5）で閲覧範囲の `results` を **全件** 読む（02 Q3 / Q4: `organizationId == ctx.organizationId`、`deletedAt == null`、`admin` なら `respondentKind == "applicant"`、`submittedAt` 降順）。`select()` の射影は、2.4 版までの 10 項目（`respondentId`、`respondentKind`、`teamCode`、`isExcluded`、`aptitudeType`、`socialStyle`、`reliability`、`aiGenerationStatus`、`scoringVersion`、`submittedAt`）に、前回の結果 `previousResultId`（11-7）、区分・入社日・退職日・役職（`employmentStatus`・`hiredOn`・`leftOn`・`staffRole`。11-2 §3.1）、経年比較の状態（`longitudinalAiStatus`・`longitudinalAiStartedAt`・`latestLongitudinalAiAnalysisId`。11-6 §3.1）の 8 項目を足した（2.5 版）。M7 より前の文書に無い項目は読み取りで補う（02 §5.5）。
2. `buildPersonRows()`（`lib/services/person-chain.ts`。11-2 §2.2）で同じ人の受験を 1 行にまとめる。前回の結果でつながった受験を [代表, 前回, 前々回, …] の 1 行にし、行は代表の `submittedAt` の降順（同じなら `resultId` の昇順）。閲覧範囲の受験だけでまとめるので、`admin` には既存スタッフの受験でつながりが切れる。論理削除した受験も入らないので、前回が削除されるとつながりが切れる（10 K-39 Q-35）。
3. 代表の受験の受検者だけを `getRespondentsByIds({ organizationId, respondentIds })`（`respondents-repository.ts`。02 §8.4。`getAll()` を 100 件ずつ）で読む。受検者が無い・組織が違う・論理削除済みの行は除き、`logger.warn("result_list.respondent_missing", { requestId, resultId })` を出す（整合性の異常。氏名は出さない）。
4. 受験ごとに「経年比較あり」（`hasLongitudinalReport`）を決める: `longitudinalAiStatus == "completed"` で、`previousResultId` が手順 1 の受験の中にあるとき真（11-2 §2.9。前回が閲覧範囲に無い・論理削除済みなら偽。10 K-39 Q-35・K-29）。経年比較の生成（11-6）が入るまでは常に偽。
5. 監査ログ `result.list` を書き（失敗しても応答は変えない。D04-11）、応答する。`generatedAt` はサーバが一覧のデータを読んだ時刻（画面の「受験から1年以上」「今月」の判定の基準時刻。11-2 §0.4）。

レスポンス（200。`ResultListDto`。§8.2。値は見本）:

```json
{
  "generatedAt": "2026-11-05T03:00:00.000Z",
  "rows": [
    {
      "resultId": "ResExampleHead000002",
      "respondentId": "RspExampleHead000002",
      "name": "見本 花子",
      "phoneNumber": "00000000000",
      "occupationCode": 1,
      "teamCode": "A",
      "isExcluded": false,
      "employmentStatus": "employed",
      "hiredOn": "2025-04-01",
      "leftOn": null,
      "staffRole": "leader",
      "aptitudeType": "conductor",
      "submittedAt": "2026-09-07T00:05:00.000Z",
      "exams": [
        { "resultId": "ResExampleHead000002", "respondentId": "RspExampleHead000002", "submittedAt": "2026-09-07T00:05:00.000Z", "hasLongitudinalReport": true },
        { "resultId": "ResExamplePrev000001", "respondentId": "RspExamplePrev000001", "submittedAt": "2025-09-01T01:00:00.000Z", "hasLongitudinalReport": false }
      ]
    }
  ]
}
```

- 行の値は、チーム・除外・区分・入社日・退職日・役職・タイプ・受験日時が代表の受験、氏名・電話番号・職業コードが代表の受検者のもの。`exams` はつながり（[0] が代表）。
- 個人情報は代表の受検者の氏名・電話番号だけを返します。前回以前の受験は `resultId`・`respondentId`・`submittedAt`・`hasLongitudinalReport` だけで、氏名・電話番号を返しません。
- 受検者区分（`kind`）は返しません（既存スタッフの受験も同じ表に混ぜ、区分列・既存スタッフのラベルを出さない。11-2 §2.8・§2.25）。職業名は返さず、画面が `lib/masters/occupations.ts` で引きます（00 §1.10、10 K-19。K-19 より前の旧データの職業コード 9 は「その他」）。
- 設計判断 D04-27（2.5 版で改めた）: 2.4 版まで返していた `socialStyle`・`aiGenerationStatus`（と `kind`）は返しません（新しい一覧で使わない。タイプの点の色は `aptitudeType` からマスタで決める。11-2 §2.8）。
- 設計判断 D04-26（2.5 版で改めた）: 氏名・電話番号の検索（正規化と部分一致）は画面で行います（11-2 §2.7）。
- 設計判断 D04-55（2.0 版。2.5 版で改めた）: 一覧は閲覧範囲の `results` を全件読んで行にまとめ、全行を返します。絞り込み・並び替え・表示の上限は画面で行います。理由: (1) Firestore は `results` と `respondents` を結合できない、(2) 部分一致検索が無い、(3) 同じ人のまとめ方はつながりの全体を見て決まる、(4) 1 組織あたりの結果は数百件規模（00 D-30 の推定）で、全件でも読み取りは数百回、応答は 1 行あたり数百バイトで数百 KB 以内。目安として 1 組織の `results` が **5,000 件** を超える見込みになった時点で、方式を見直します（`respondents` の検索用フィールドを `results` に複製して Firestore 側でクエリする方式など）。1,000 件の一覧と更新の時間は 08 の PF-08 で測ります（§10）。
- 画面（2.6 版。M7 の PR-7.6。06 §3.4、11-2 §2.1・§3.12）: 回答一覧の画面の Server Component（`app/(admin)/admin/page.tsx`）は、この API と同じ `listResultRows(ctx)` を直接呼び、`ResultListDto` を Client Component に渡します。検索・絞り込み・並び替え・表示の上限は画面（`lib/presentation/result-list-view.ts`）で行い、URL のクエリは読みません。2.5 版まで今の画面のために残した旧 `listResults(ctx, query)`・`listResultsQuerySchema`・`ResultListItemDto`・`PagedDto` と、監査ログ `result.list` の `{ count, page }` は消しました（11-2 §4.3）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 401 | `UNAUTHENTICATED` | セッション Cookie なし（`requireAdmin` 共通。§5.1） |
| 403 | `ADMIN_NOT_REGISTERED` / `ADMIN_SUSPENDED` | `requireAdmin` 共通（§5.1） |
| 503 | `SERVICE_UNAVAILABLE` | Firestore の一時的な失敗（§2.4） |

### 5.4 結果詳細 `GET /api/v1/admin/results/{resultId}`

要件定義書 §6.2 A-07、§7 の結果詳細（7 セクション）、§9 性能（1〜2 リクエストで描画）に対応します。**このレスポンス 1 つで、比較を除く全セクションを描画できる** ことを保証します。比較（評価・合致度・立ち位置・比較対象系列）は §5.5 の 2 つ目のリクエストです。

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上（幹部は owner／super_admin） |
| 処理 | `results` 1 文書（`getResult({ resultId, viewer })`。02 §8.5。`organizationId` 一致・`deletedAt == null`・`respondentKind` と役割の判定はリポジトリ内で行い、満たさなければ `null` → 404。service 側の `assertVisibleToAdmin` は二重防御として同じ判定を再実行する）→ `respondents` 1 文書（`getRespondent({ respondentId, viewer })`）→ AI 解説の領域（`buildAiArea({ viewer, result, respondent })`。11-6 §3.7.7。2.9 版）: 出せる種類のうち、生成済みで最新の分析の ID がある採用向けと育成・定着の `aiAnalyses` を最大 2 文書（`getAiAnalysis({ aiAnalysisId, resultId, organizationId, kind })`。経年比較の前回・次の受験は PR-7.11a が足す）。読み取りは最大 4 回、HTTP は 1 リクエスト（要件定義書 §9 性能）。指標は `toScoreResult(doc)`（02 `lib/db/mappers/`。`results` 文書の map をそのまま `ScoreResult` に写す）で変換し、そのまま `scores` に入れる。2.11 版（M7 の PR-7.11a。11-6 §3.5・§3.7.7 の 1.3 版、11-7 §3.5.1・§3.5.4）: `buildAiArea({ viewer, result, respondent }, { now, requestId })` が、経年比較の前回の結果と受検者（最大 2。`getResultForLongitudinal`・`getRespondent`）と次の受験の検索（1。`findNextResult`）を読み、受験回のつながり `links`（`buildLongitudinalLinks`）のたどりの分（古い側は読み取り最大 50 回、新しい側は検索最大 19 回。多くは 0〜2 件）が足される。読み取りは、たどりの分を除いて最大 7 回（経年比較の最新の分析の 1 回は PR-7.11b）。`getResultDetail(ctx, resultId, now?)`（`now` は基準時刻。テストのため）は、経年比較の応答の `next` から 1 年経過の帯の `reexamBadge` を決める（読み取りは増えない）。2.12 版（M7 の PR-7.11b。11-6 §3.5・§3.6 の 1.4 版）: 経年比較が表示制限でなく、前回があり、生成済みのときだけ、経年比較の最新の分析（1。`getAiAnalysis`）を読む（読み取りは、たどりの分を除いて最大 8 回） |
| 監査ログ | `result.view`（`targetCollection: "results"`） |

レスポンス（200）:

```json
{
  "resultId": "Res4Lm6Np8Qr1St3Uv5W",
  "respondent": {
    "respondentId": "Rsp2Xy4Za6Bc8De1Fg3H",
    "name": "山田 太郎",
    "occupationCode": 2,
    "kind": "applicant",
    "diagnosisExperience": "first_time",
    "teamCode": "A",
    "isExcluded": false
  },
  "submittedAt": "2026-09-17T01:40:12.345Z",
  "scoringVersion": "1.0.0",
  "scores": {
    "scoringVersion": "1.0.0",
    "traits": {
      "cooperativeness": 27, "adaptability": 23, "deliberateness": 13, "humility": 7,
      "reflectiveness": 4, "rule_compliance": 22.5, "persistence": 19.5, "emotionality": 18,
      "sensitivity": 22, "self_esteem": 27, "innovativeness": 23.5, "activeness": 28,
      "positiveness": 27, "leadership": 28, "creativity": 22.5, "communication": 30
    },
    "compatibility": {
      "adaptive_environment": 83, "adaptive_work": 95, "thinking_tendency": 28, "decision_making": 78, "stress_tolerance": 90
    },
    "aptitudes": {
      "sensory_open": 122.5, "environment_receptive": 132.5, "self_actualizing": 85, "inquiry_logical": 37.5
    },
    "aptitudeFirst": "environment_receptive",
    "aptitudeSecond": "sensory_open",
    "risks": {
      "misconduct": 12.5, "complaint": 40, "mental_distress": 22.5, "careless_mistake": 35,
      "resignation_trouble": 17.5, "communication_issue": 10, "low_motivation": 27.5
    },
    "aptitudeTypeScores": {
      "attendant": 56, "follower": 41, "specialist": 38, "creator": 30, "professional": 35, "generalist": 49,
      "scientist": 22, "pioneer": 55, "conductor": 47, "controller": 52, "artist": 33, "reviewer": 40,
      "promoter": 55.5, "actor": 54, "receptionist": 55, "freelancer": 53
    },
    "aptitudeType": "attendant",
    "socialStyles": { "driving": 28, "expressive": 28, "analytical": 24.5, "amiable": 29 },
    "socialStyle": "amiable",
    "reliability": 92.65
  },
  "ai": {
    "visibleTabs": ["recruitment", "training", "longitudinal"],
    "recruitment": {
      "status": "completed",
      "startedAt": null,
      "error": null,
      "enabled": true,
      "latest": {
        "aiAnalysisId": "Aia5Hj7Kl9Mn1Pq3Rs5T",
        "provider": "anthropic",
        "model": "（AI_MODEL の値）",
        "promptVersion": "（AI_PROMPT_VERSION の値）",
        "generatedAt": "2026-09-17T02:00:00.000Z",
        "reliability": 92.65,
        "output": { "summary": "…", "verdict": { "sokusenryoku": "高い", "teichaku_risk": "低い", "sougou": "推奨" }, "strengths": [], "cautions": [], "questions": [], "retention": { "levers": [], "sign": "…", "action": "…" } }
      }
    },
    "training": { "status": "not_generated", "startedAt": null, "error": null, "enabled": false, "context": null, "latest": null },
    "longitudinal": {
      "status": "not_generated",
      "startedAt": null,
      "error": null,
      "enabled": false,
      "access": "visible",
      "current": {
        "resultId": "Res4Lm6Np8Qr1St3Uv5W",
        "submittedAt": "2026-09-17T01:40:12.345Z",
        "reliability": 92.65,
        "occupationLabel": "アイリスト（アシスタント・見習い）",
        "respondentName": "（上の respondent.name と同じ）",
        "scores": {
          "traits": { "cooperativeness": 27, "…": "…" },
          "risks": { "misconduct": 12.5, "…": "…" },
          "compatibility": { "adaptive_environment": 83, "…": "…" },
          "socialStyles": { "driving": 28, "…": "…" }
        }
      },
      "previous": null,
      "next": null,
      "links": {
        "exams": [{ "resultId": "Res4Lm6Np8Qr1St3Uv5W", "submittedAt": "2026-09-17T01:40:12.345Z" }],
        "nextResultId": null,
        "reexamLink": "https://example.invalid/exam?q=Org7Kq2mN4pR8sT1vW3x&p=executives&prev=Res4Lm6Np8Qr1St3Uv5W",
        "generatedAt": "2026-10-01T00:00:00.000Z"
      },
      "latest": null
    }
  },
  "reexamBadge": false
}
```

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 404 | `NOT_FOUND` | `resultId` が文書 ID の形式でない |
| 404 | `RESULT_NOT_FOUND` | 他組織・削除済み・`admin` に対する幹部データ（`assertVisibleToAdmin` が投げる。D04-07） |

- 06 §8.2 が依頼した `aiGenerationStatus` / `aiGenerationError` / `latestAiAnalysis` は、2.9 版から `ai`（11-6 §3.6 の `AiAreaDto`）にまとめています: 出すタブ `visibleTabs`（11-6 §2.2。PR-7.9 は採用向けと育成・定着で、表示上の役職が責任者の受験は `[]`。経年比較のタブは PR-7.11a が足す）と、種類ごとの状態・`enabled`（生成できる設定か）・最新の分析（§5.9 の GET と同じ形。画面の型を 1 つにするため）。`visibleTabs` に無い採用向け・育成・定着は `null`。経年比較は PR-7.9 では状態だけ（前回・次の受験・受験回のつながり・レポートは PR-7.11a・PR-7.11b）。2.8 版までの `aiAnalysis`（採用向けだけ）は無くなりました。06 §8.2 の任意項目 `availableTeamCodes`（D06-09）は **採用しません**（設計判断 D04-48: 「チームごとの人数」を閲覧者の可視範囲で数えると `fetchPopulation()` の母集団（幹部を含む。00 D-06）と一致せず、比較の `populationSize` と食い違う値を画面に出すことになる。06 D06-09 は「含まれない場合は全チームを同じ表記で表示」で成立する）。
- 2.11 版（M7 の PR-7.11a。11-6 §3.6 の 1.3 版、11-7 §3.5.1・§3.5.4）: `visibleTabs` は、表示上の役職が責任者の受験が `["longitudinal"]`、ほかは 3 つ（上の例）。経年比較（`ai.longitudinal`）は、状態（保存値のまま）に、表示制限か（`access`）・今回（`current`）・前回（`previous`。前回なしと表示制限は `null`）・次の受験（`next`。無ければ `null`、見てはいけない受験は `submittedAt: null`。表示制限のときも入る）・受験回のつながり（`links`。表示制限のときは空）・レポート（`latest`。PR-7.11b までいつも `null`）を足した。`current`・`previous` の `respondentName` は 11-7 の確認画面（氏名の一致の確かめ）と名字の置き換えだけが使い、AI の入力には入れない。`reexamBadge` は 1 年経過の帯を出すか（受験日に Asia/Tokyo で 1 年を足した日時が基準時刻より前で、次の受験（見えない受験も含む）が無い。`isReexamBandShown(result.submittedAt, ai.longitudinal.next !== null, now)`）で、閲覧者の役割と表示制限は見ない。
- 2.12 版（M7 の PR-7.11b。11-6 §2.6.5・§3.6 の 1.4 版）: 経年比較のレポート（`latest`）は、表示制限でなく、前回があり（前回の結果と受検者がある）、状態が `completed` のときだけ最新の分析を読み、読めたときに入れる（`output` は 11-6 §2.8.3 の `LongitudinalAiOutput` で、保存の形を戻してスキーマで確かめたもの。「{氏名}」は置き換えずに返し、画面が名字に置き換える。`previousResultId`・`usedTrainingAction` は分析の値、`trainingContext` は生成のときの 8 項目の写し）。読めなければ（経年比較の分析の `previousResultId` が文書 ID の形でない・`usedTrainingAction` が真偽でないときを含む）、`status: "failed"`・`error: "internal_error"`・`latest: null`。前回が無いときは分析を読まず、`latest` は `null`、状態は保存値のまま（オーナーでない管理者には、下の生成前の形になることがある）。表示制限（`access: "hidden"`）のときは、状態を生成前の形（`status: "not_generated"`、`startedAt` と `error` が `null`）で返し、分析を読まない（K-29。オーナーでない管理者に、既存スタッフの受験との比較の作成中・完成と、作成を始めた時刻を伝えない）。閲覧者がオーナーでなく、今回に前回の ID があるのに前回が無い（前回の結果が論理削除された・前回の受検者が無いなど）ときも、状態を同じ生成前の形で返す（`access` は `visible` のまま。比べた前回が既存スタッフの受験だったかは分からないので、見せすぎないほうに倒す。オーナーには保存値のまま。11-6 1.4 版 §2.6.5）。
- `scores` は 00 §3.4 の `ScoreResult` と **同じキー名**（指標キーは snake_case の `TraitKey` などをそのまま使う。00 §3.1 の「JSON キーは camelCase」の例外。設計判断 D04-28: `TraitKey` 等は識別子であり、`results` 文書の map のキー・マスタ・画面・テストで同じ文字列を使う方が誤りが少ない。00 §2.1「指標の格納」と一致）。
- 数値は丸めません（03 §9）。表示の丸め・色分け・文言の出し分けは 06 分冊の `lib/presentation/` が行います。上の数値は形式を示す例であり、整合した実データではありません。
- `ai.recruitment.latest.output` は付録D §2 のスキーマそのもの（00 §3.6 `AiAnalysisOutput`）。`latest` は生成が一度も成功していなければ `null`。保存した出力が今のスキーマで読めないときは、その種類を `status: "failed"`・`error: "internal_error"`・`latest: null` として返す（保存はしない。11-6 §2.3.4）。
- 電話番号は結果詳細画面に表示されないため含めません（要件定義書 §7 S-06）。

### 5.5 比較計算 `GET /api/v1/admin/results/{resultId}/comparison`

要件定義書 §6.2 A-08、§11 の 3・6・10 番、付録B §9〜§10 に対応します。**保存せず、呼び出しごとに計算** します（00 §1.11 の 6 番）。

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上（対象結果が見えること） |
| クエリ | `scope=organization` または `scope=team&teamCode=A`（§2.3 `comparisonScopeQuerySchema`） |
| 処理 | (1) 対象 `results` 1 文書を取得し `assertVisibleToAdmin`。(2) `fetchPopulation({ organizationId: ctx.organizationId, scope })`（`results-repository.ts`。00 §1.11 のコピー用クエリ。02 §8.5）で母集団を 1 回取得（組織の論理削除されていない全件を射影して読み、`selectPopulation()` で置き換わった結果・除外・旧版・チーム外を除く。11-5 §3.2。2.4 版。`PopulationRow[]`。`resultId` 付き）。(3) `compareWithPopulation(subject, population, scope)`（03 §7）をメモリ上で実行（00 D-30。集計クエリは使わない）。(4) `EmptyPopulationError` は 409 `POPULATION_EMPTY`。結果は **保存しない**（00 §1.11 の 6 番） |
| 監査ログ | `result.comparison`（`details: { scope, teamCode, populationSize }`） |

レスポンス（200）:

```json
{
  "resultId": "Res4Lm6Np8Qr1St3Uv5W",
  "scope": { "kind": "organization" },
  "scoringVersion": "1.0.0",
  "populationSize": 55,
  "includesSubject": true,
  "traitAverages": {
    "cooperativeness": 18.406666666666666, "adaptability": 18.773333333333333, "deliberateness": 14.96, "humility": 12.613333333333333,
    "reflectiveness": 9.78, "rule_compliance": 16.886666666666667, "persistence": 16.74, "emotionality": 15.44,
    "sensitivity": 15.106666666666667, "self_esteem": 18.533333333333335, "innovativeness": 18.64666666666667, "activeness": 19.626666666666665,
    "positiveness": 16.473333333333333, "leadership": 16.36, "creativity": 16.706666666666667, "communication": 18.453333333333333
  },
  "traitDiffs": {
    "cooperativeness": 8.593333333333334, "adaptability": 4.226666666666667, "deliberateness": 1.96, "humility": 5.613333333333333,
    "reflectiveness": 5.78, "rule_compliance": 5.613333333333333, "persistence": 2.76, "emotionality": 2.56,
    "sensitivity": 6.893333333333333, "self_esteem": 8.466666666666665, "innovativeness": 4.85333333333333, "activeness": 8.373333333333335,
    "positiveness": 10.526666666666667, "leadership": 11.64, "creativity": 5.793333333333333, "communication": 11.546666666666667
  },
  "compatibilityAverages": { "adaptive_environment": 41.69, "adaptive_work": 41.38, "thinking_tendency": 21.61, "decision_making": 33.39, "stress_tolerance": 44.04 },
  "axisDeviations": { "adaptive_environment": 70.655, "adaptive_work": 76.81, "thinking_tendency": 53.195, "decision_making": 72.305, "stress_tolerance": 72.98 },
  "matchScore": 49.84090909090909,
  "deviationScore": 69.189,
  "grade": "E",
  "position": "strong_leader",
  "computedAt": "2026-09-17T02:10:00.000Z"
}
```

- `traitAverages` はレーダーの「比較対象」系列（付録E §1）にそのまま使い、`traitDiffs`・`axisDeviations`・`matchScore`・`deviationScore`・`grade`・`position` と **同じ母集団** から計算されています（要件定義書 §11 の 10 番）。
- `includesSubject` は `fetchPopulation()` が返した文書 ID に対象の `resultId` が含まれるかどうかです（00 D-05。10 K-01 で「本人を含める」が確定したため、画面で説明できるようにする。設計判断 D04-29）。対象受検者が除外（`isExcluded == true`）または別チームなら `false` になります。対象が置き換わった結果（再受験の前の受験。同じ組織の論理削除されていない結果の前回になっている）でも `false` です（11-5 §2.1.2。2.4 版）。`select()` で射影しても文書 ID は返るため、判定に追加の読み取りは要りません。
- `populationSize = 1`（本人のみ）でも 200 で返します（03 D3-09）。画面は人数（`populationSize`）だけを「（N人）」で出し、`includesSubject` は API に残すが画面では使いません（11-4 §2.6、10 K-39 Q-27。2.13 版で直した。2.12 版までの「06 分冊は `populationSize` と `includesSubject` を表示して注記します」は、M7 の PR-7.8a から合わなかった）。
- 上の数値例は検証用データ `sample`（tests/fixtures/README.md。比較組織「組織全体」選択時の観測値）を入力にした 03 §7.7 の期待値（思考の傾向の不具合修正後）です。そのため `scope` は `organization` にしています。`populationSize: 55` は README が示唆する差分の分母（55 件）に合わせた **例示** で、新システムで同じ件数になることを意味しません。母集団の平均そのものは新システムでは再現しません（03 D3-17）。`scope=team` の応答は `"scope": { "kind": "team", "teamCode": "A" }` になる以外は同じ形です。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 404 | `RESULT_NOT_FOUND` | 対象結果が見えない |
| 409 | `POPULATION_EMPTY` | 母集団 0 件（`details: { "scope": "team", "teamCode": "B" }`） |
| 422 | `VALIDATION_ERROR` | `scope` 不正、`teamCode` 欠落 |

処理手順（`lib/services/comparison.ts`）:

```ts
import type { ComparisonScope, ComparisonResult } from "@/lib/scoring/types";

export interface ComparisonDto extends ComparisonResult {
  readonly resultId: string;
  readonly scoringVersion: string;
  readonly includesSubject: boolean;
  readonly computedAt: string;
}

export async function getComparison(ctx: AdminContext, input: { readonly resultId: string; readonly scope: ComparisonScope }): Promise<ComparisonDto>;
```

1. `getResult({ resultId, viewer: ctx })` → `assertVisibleToAdmin(ctx, doc)`。無ければ 404 `RESULT_NOT_FOUND`。
2. `fetchPopulation({ organizationId: ctx.organizationId, scope })`（02 §8.5。00 §1.11。2.4 版）: `organizationId`・`deletedAt == null` の等価条件で組織の全件を `traits`・`compatibility`・`isExcluded`・`scoringVersion`・`teamCode`・`previousResultId` に射影して読み、`selectPopulation()` で、置き換わっていない（同じ組織の論理削除されていない結果のどれの前回にもなっていない。判定は絞る前の全件で行う）・`isExcluded == false`・`scoringVersion == SCORING_VERSION`・チーム選択時は `teamCode` が一致、で絞る（11-5 §2.1.2・§3.2）。戻り値は `PopulationRow[]`（`{ resultId, traits, compatibility }`）。
3. `population = rows`（`PopulationRow` は `PopulationMember` を拡張した型のため、そのまま 03 に渡せる）、`includesSubject = rows.some((r) => r.resultId === resultId)`。
4. `subject = { traits: score.traits, compatibility: score.compatibility }`（対象文書から）。
5. `compareWithPopulation(subject, population, scope)`。`EmptyPopulationError` → 409。
6. 監査ログ `result.comparison`。
7. `ComparisonResult` を丸めずにそのまま返す。

- 対象受検者自身の `scoringVersion` が `SCORING_VERSION` と異なる場合（将来のロジック改版後）も比較は実行します（対象側の条件は付けない）。応答の `scoringVersion` は母集団の条件に使った値です。
- 母集団の条件は 02 の `fetchPopulation()` と `selectPopulation()` の組に置き、本書はそれを再定義しません（00 §1.11、03 §7.1）。`admin` が呼んだ場合も幹部を含めます（00 D-06。10 K-01）。
- 性能: 1 回の比較で組織の論理削除されていない `results` 文書を全件読みます（除外・旧版・ほかのチームを含む。チームを選んでも組織の全件。置き換わったかの判定に全件が要る。11-5 §2.1.5。2.4 版。数百件規模。00 D-30）。読み取りは `select()` により `traits`・`compatibility` の 2 map と 4 項目に絞られ、応答時間は Firestore の 1 クエリ分（数百 ms 以内。実装時確認）に採点エンジンの計算（数 ms）を加えたものです。件数が増えた場合の見直し（集計クエリ・平均のキャッシュ）は §5.3 と同じ 5,000 件を目安にします。

### 5.6 受検者の更新・削除 `PATCH/DELETE /api/v1/admin/respondents/{respondentId}`

要件定義書 §6.2 A-03（チーム）、A-04（除外）、A-05（削除）に対応します。2.5 版で、区分・入社日・退職日・役職の更新（11-2 §2.13〜§2.15）を足しました。

#### `PATCH /api/v1/admin/respondents/{respondentId}`

2.5 版（M7 の PR-7.5）で 11-2 §3.6 の形に改めました（チーム・除外に区分・入社日・退職日・役職を足し、つながった全受験に 1 回のバッチで書く）。詳細は 11-2 §3.6 が正で、本書は要約です。

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上。パスの受検者が閲覧範囲になければ 404 `RESPONDENT_NOT_FOUND`（他組織・削除済み・`admin` に対する既存スタッフ） |
| リクエスト | 次の 1 つ以上: `teamCode`（`A`〜`Z` または `null` = 未設定。10 K-32 ⑦）、`isExcluded`（boolean）、`employment`（区分 `status`・入社日 `hiredOn`・退職日 `leftOn` の 3 つ組）、`staffRole`（`manager`・`leader`・`staff`） |
| 書く範囲 | パスの受検者の受験を含む行（11-2 §2.2。閲覧範囲の中）のつながり全件。受験の無い受検者（送信前）は、その受検者だけ（`teamCode`・`isExcluded` だけを受け付ける） |
| 処理 | `updatePerson(ctx, respondentId, input)`（`lib/services/respondent-management.ts`。下の手順） |
| 監査ログ | 変わった項目ごとに 1 件: `respondent.update_team`・`respondent.update_exclusion`（受検者ごと。`details: { before, after }`）、`result.update_employment`（受験ごと。`details: { before, after, hiredOnBefore, hiredOnAfter, leftOnBefore, leftOnAfter }`）、`result.update_staff_role`（受験ごと。`details: { before, after, kindBefore, kindAfter }`）。11-2 §3.10 |

リクエストの例: `{ "teamCode": null }`、`{ "isExcluded": true }`、`{ "employment": { "status": "left", "hiredOn": "2025-04-01", "leftOn": "2026-10-31" } }`、`{ "staffRole": "manager" }`。

zod スキーマ:

```ts
// lib/services/schemas/admin-respondents.ts（2.5 版。updateRespondentInputSchema を置き換えた）
import { z } from "zod";
import { calendarDateSchema, teamCodeSchema } from "./common";
import { EMPLOYMENT_STATUSES, STAFF_ROLES } from "@/lib/db/types";

export const employmentInputSchema = z
  .object({
    status: z.enum(EMPLOYMENT_STATUSES),
    hiredOn: calendarDateSchema.nullable(),
    leftOn: calendarDateSchema.nullable(),
  })
  .refine((v) => v.leftOn === null || v.status === "left", {
    message: "退職日は区分が退職のときだけ入れられます",
    path: ["leftOn"],
  });
export const updatePersonInputSchema = z
  .object({
    teamCode: teamCodeSchema.nullable().optional(),
    isExcluded: z.boolean().optional(),
    employment: employmentInputSchema.optional(),
    staffRole: z.enum(STAFF_ROLES).optional(),
  })
  .refine(
    (v) => v.teamCode !== undefined || v.isExcluded !== undefined || v.employment !== undefined || v.staffRole !== undefined,
    { message: "変更する項目がありません" },
  );
export type UpdatePersonInput = z.infer<typeof updatePersonInputSchema>;
```

レスポンス（200。`PersonUpdatedDto`。§8.2。値は見本）:

```json
{
  "respondentId": "RspExampleHead000002",
  "resultIds": ["ResExampleHead000002", "ResExamplePrev000001"],
  "teamCode": "A",
  "isExcluded": false,
  "employment": { "status": "employed", "hiredOn": "2025-04-01", "leftOn": null },
  "staffRole": "leader",
  "isVisibleAfterUpdate": true,
  "updatedAt": "2026-11-10T02:15:00.000Z"
}
```

処理手順（`lib/services/respondent-management.ts` の `updatePerson`）:

1. Route Handler が本文を `updatePersonInputSchema` で検証する（422 `VALIDATION_ERROR`）。`respondentId` が文書 ID の形でなければ 404 `NOT_FOUND`（本文の検証が先で、両方が不正なら 422。2.4 版までと同じ順）。`employment` の `hiredOn` と `leftOn` が両方あり `leftOn` < `hiredOn` なら 422 `LEFT_BEFORE_HIRED`。
2. `getRespondent({ respondentId, viewer: ctx })`（02 §8.4）で可視性を確かめる（見えなければ 404 `RESPONDENT_NOT_FOUND`）。
3. 受検者の `resultId` が `null`（送信前）なら、本文に `employment` か `staffRole` があれば 404 `RESULT_NOT_FOUND`。無ければ書く範囲はその受検者だけ。
4. 送信済みなら、`listResults({ viewer })`（§5.3 の手順 1 と同じ）→ `buildPersonRows()` → `findPersonRow(rows, resultId)` の行のつながり（受験 ID と受検者 ID の組）を書く範囲にする。見つからなければ 404 `RESULT_NOT_FOUND`。
5. `updatePersonAttributes({ members, viewer: ctx, patch, meta: ctx.request })`（02 §8.4）で書く。受検者と受験を `getAll()` で読み（無い・組織が違う・論理削除済み・閲覧範囲の外は除く）、変わる項目だけを書く。チーム・除外は `respondents`（正）と `results`（複製）、区分と日付は `results` の 3 項目、役職は `results.staffRole`。役職で受検者区分（責任者・幹部 → `executive`、スタッフ → `applicant`。10 K-39 Q-02）が変われば、`respondents.kind`・`results.respondentKind`・`usageLogs.respondentKind` を同じバッチで書く（00 D-34、02 §10 の I-3）。区分（求職者・在籍・退職）は役職で変えない（10 K-28）。書く文書の `updatedAt` はすべて同じ `Timestamp`。監査ログは同じバッチに積む。
6. 応答する。`teamCode`・`isExcluded`・`employment`・`staffRole` は更新したあとの代表の受験の値（送った項目は送った値、ほかは今の値）。`resultIds` は書いた範囲の受験（つながりの順。値が同じで書かなかった受験も含む）。送信前の受検者は `resultIds` が空で、`employment`・`staffRole` が `null`。`isVisibleAfterUpdate` は、オーナー以外が責任者・幹部にして閲覧範囲から外れたときだけ `false`。`updatedAt` は service が採った現在時刻。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 404 | `NOT_FOUND` | `respondentId` が文書 ID の形式でない |
| 404 | `RESPONDENT_NOT_FOUND` | パスの受検者が閲覧範囲にない（他組織・削除済み・`admin` に対する既存スタッフ） |
| 404 | `RESULT_NOT_FOUND` | 受験の無い受検者に `employment`・`staffRole` を送った、つながりが見つからない |
| 422 | `VALIDATION_ERROR` | 項目なし、`teamCode` が `A`〜`Z`・`null` 以外、`isExcluded` が boolean 以外、日付の形が違う・実在しない日、区分が退職でないのに退職日がある、`staffRole`・`status` が決まった値以外 |
| 422 | `LEFT_BEFORE_HIRED` | 退職日が入社日より前（§2.4） |
| 503 | `SERVICE_UNAVAILABLE` | Firestore の一時的な失敗（§2.4） |

- 変更が無い（同じ値）場合も 200 を返し、書き込みと監査ログはありません（読み取りだけで終わる）。
- 同時に 2 人が同じ行を変えたときは後勝ちです（読み取りとバッチの間にトランザクションを使わない。値は管理者が画面で選んだ最終状態で、実害はない。D04-59）。
- 1 回のバッチの書き込みは、Firestore の上限（500 件）より小さく抑えます。書く文書（受検者・受験・利用履歴・監査ログ）が 450 件を超えるときは、受験ごとの書き込み（その受検者・受験・利用履歴と監査ログ）を分けずに、450 件までのバッチに分けて順に書きます。途中のバッチの失敗は `translateFirebaseError`（§2.4）で変換し（一時的な失敗は 503）、画面は読み直して実際の値を出します（11-2 §2.23）。画面は 1 回に 1 項目だけを送るので受験 1 件あたり最大 4 件で、1 人の受験が 100 件を超えることは実運用では無い想定です。
- 除外・チームの変更は次回の比較計算（§5.5）から反映されます。比較値を保存していないため再計算処理は不要です（要件定義書 §11 の 6 番）。`results` の複製フィールドを同一バッチで更新するため、母集団（`results` の `isExcluded` / `teamCode` を 02 の `selectPopulation()` が見る。2.4 版からクエリの条件ではない。§5.5）と一覧の表示が食い違う時間は生じません。
- 送信前（結果が無い受検者）は回答一覧に出ないため、画面からはこの API の対象になりません。`respondentId` を直接指定すれば、`teamCode`・`isExcluded` だけをその受検者に書けます（害はないため制限しない）。
- 画面（2.6 版。M7 の PR-7.6。11-2 §2.10〜§2.15・§2.23）: 回答一覧の画面は、チーム・除外・区分と入社日・退職日・役職の変更を、この API を `updatePerson()`（`lib/utils/admin-api.ts`。06 §10.4）で行の代表の受検者 ID に送ります（本文は変えた項目 1 つ）。押した直後に表示を変え、成功したら一覧を読み直し（`router.refresh()`）、失敗したら表示を戻します。応答の値は画面の表示には使いません（読み直しで最新にする）。

#### `DELETE /api/v1/admin/respondents/{respondentId}`

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上（見える文書のみ） |
| リクエスト | 本文なし。確認ダイアログは画面側（06）。要件定義書 §12 で未確認のため 00 D-11 の仮置き「確認ダイアログを表示する」に従う |
| 処理 | `softDeleteRespondent({ respondentId, viewer: ctx, meta: ctx.request })`（02 §8.4）: `respondents` を読み → 可視性の判定 → `respondents`・`assessmentSessions`（`sessionId`）・`results`（`resultId` があれば）の `deletedAt` を **同一バッチで** 同じ `Timestamp` に設定（00 §2.2、D-11。02 §8.1）→ `auditLogs` に `respondent.delete`。既に削除済み・見えなければ `RepositoryError("RESPONDENT_NOT_FOUND")` → 404 |
| レスポンス | 204 |
| エラー | 404 `RESPONDENT_NOT_FOUND`（他組織・削除済み・admin に対する幹部を含む） |

- 論理削除後は一覧・詳細・組織内分類・母集団（`results.deletedAt == null` 条件）から消え、利用履歴は残ります（00 §2.2）。物理削除は行いません（10 K-04。00 D-11）。1.x 版の物理削除の SQL 関数は 2.0 版で廃止され、将来必要になった場合は `scripts/` に Admin SDK のスクリプトとして改めて設計します（10 §2）。
- 冪等性: 既に削除済みの文書に対する DELETE は 404 です（設計判断 D04-30: 可視性の判定で `deletedAt != null` は「見えない」扱いになるため。06 分冊は一覧を再取得して整合させる）。
- 2.5 版: 削除は変えません（11-2 §3.7）。削除した受験を前回とする受験の `previousResultId` は書き換えません。削除した受験は閲覧範囲に入らないので、つながりは自然に切れ、前回が行の代表になります（11-7 §2.2.3、10 K-39 Q-35）。画面は行の代表の受検者 ID を送ります（11-2 §2.16）。

### 5.7 組織内分類・在籍・退職 `GET /api/v1/admin/classification`・`GET /api/v1/admin/employment`

要件定義書 §6.2 A-11、付録C §8 に対応します。2.7 版（M7 の PR-7.7a）で 11-3 §3.2 の形に改めました（同じ人の受験を代表の受験で数えた人の一覧を返し、分類ごと・タイプごとの集計と絞り込みは画面で行う）。詳細は 11-3 §3.2 が正で、本書は要約です。在籍・退職の API（`GET /api/v1/admin/employment`。11-3 §3.3）は 2.8 版（M7 の PR-7.7b）で足しました（本節の終わりの「在籍・退職」）。

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上。既存スタッフ（幹部。`executive`）の受験は owner／super_admin にのみ数える（`admin` のときはクエリに `respondentKind == "applicant"` を付ける。§11 D04-31、10 K-29） |
| クエリ | なし。2.6 版までの `includeExcluded` はやめた（付いていても無視し、422 にしない）。除外した受験は数えない（§11 D04-32、10 K-39 Q-24） |
| 処理 | `getClassification(ctx)`（`lib/services/classification.ts`）: `listOrganizationPeople(ctx)`（`lib/services/organization-people.ts`。下の手順。在籍・退職と共用）の人を `ClassificationPersonDto` に写して返す。集計（分類ごと・タイプごとの人数）と絞り込み（チーム・全員／在籍／退職）は画面で行う（11-3 §2.6〜§2.12。参照元どおり） |
| 監査ログ | `classification.view`（`details: { "count": 人数 }`。2.6 版までは受験の件数。11-3 §3.5） |

処理手順（`listOrganizationPeople`。11-3 §2.2）:

1. `listResults({ viewer: ctx })`（`results-repository.ts`。02 §8.5。§5.3 の手順 1 と同じ Q3 / Q4 と射影）で閲覧範囲の `results` を全件読む。論理削除した受験は入らない。
2. `selectCountedHeads(rows)`（`lib/services/person-chain.ts`。11-3 §3.6）: `isExcluded` が真の受験を先に除き（10 K-39 Q-24）、残りを `buildPersonRows()`（§5.3 の手順 2）でまとめ、各行の代表の受験を行の順（代表の `submittedAt` の降順、同じなら `resultId` の昇順）で取り出す。ほかの受験の前回になっている受験は数えない（10 K-39 Q-10）。回答一覧と同じ関数でまとめるので「同じ人」は一致し、違いは除外の扱いだけ（zaiseki-M1）。閲覧範囲の受験だけでまとめるので、`admin` には既存スタッフの受験でつながりが切れる（再受験 R2（既存スタッフ扱い）の前回の求職者の受験 R1 は、`admin` には 1 人として数えられる）。
3. 代表の受験の受検者だけを `getRespondentsByIds({ organizationId, respondentIds })`（02 §8.4。`getAll()` を 100 件ずつ）で読む。受検者が無い・組織が違う・論理削除済みの代表は除き、`logger.warn("classification.respondent_missing", { requestId, resultId })` を出す（氏名などは出さない）。
4. `aptitudeType` が 16 タイプに無い代表は除き、`logger.warn("classification.unknown_type", { requestId, resultId })` を出す。
5. 職業の表示名は `getOccupationLabel(occupationCode)`（`lib/masters/occupations.ts`。00 §1.10）。未知のコードは `null`（画面は「—」）にし、`logger.warn("classification.unknown_occupation", { requestId, resultId })` を出す（K-19 より前の旧データの職業コード 9 は「その他」）。
6. 人を手順 2 の順で返す。タイプ・区分・受験日時は代表の受験、氏名・電話番号・職業・チームは代表の受検者の値（チームは `results.teamCode` の複製と同じ値。02 §10 の I-3）。受験の文書は書かない。
7. `getClassification` が監査ログ `classification.view` を書き（失敗しても応答は変えない。D04-11）、応答する。

レスポンス（200。`ClassificationDto`。§8.2。値は見本）:

```json
{
  "people": [
    {
      "resultId": "ResExampleHead000002",
      "aptitudeType": "conductor",
      "name": "見本 花子",
      "phoneNumber": "00000000000",
      "occupationLabel": "アイリスト",
      "teamCode": "A",
      "submittedAt": "2026-09-07T00:05:00.000Z",
      "employmentStatus": "employed"
    }
  ]
}
```

- 個人情報は代表の受検者の氏名・電話番号だけを返します（前回以前の受験の受検者の氏名などは返さない）。受検者 ID・入社日・退職日は組織内分類で使わないので返しません。
- 2.6 版までの応答（`total`・`styles[].types[].members[]`。16 タイプ × 4 分類の枠を人数 0 でも返す形）はやめました。0 人の枠は画面が 11-3 §2.4 の定義から作ります。人の分類はタイプの所属分類（00 §1.6）で決め、`results.socialStyle` は使いません（設計判断 D04-33。変えない）。
- 設計判断 D04-55 の目安（1 組織の `results` が 5,000 件を超える見込みになったら方式を見直す）は §5.3 と同じです。1,000 件の表示の時間は 08 の PF-09 で測ります。
- 画面（2.7 版。06 §3.6、11-3 §2.1・§3.8）: 組織内分類の画面の Server Component（`app/(admin)/admin/classification/page.tsx`）は、この API と同じ `getClassification(ctx)` を直接呼び、`ClassificationDto` を Client Component に渡します。URL のクエリは読みません。2.6 版までの `listResultsForClassification()`・`ClassificationMember`（02 §8.5）、`classificationQuerySchema`（`lib/services/schemas/admin-results.ts`。定義が残らないのでファイルごと）、`ClassificationMemberDto` と旧形の `ClassificationDto` は消しました（11-3 §4.3）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 401 | `UNAUTHENTICATED` | セッション Cookie なし（`requireAdmin` 共通。§5.1） |
| 403 | `ADMIN_NOT_REGISTERED` / `ADMIN_SUSPENDED` | `requireAdmin` 共通（§5.1） |
| 503 | `SERVICE_UNAVAILABLE` | Firestore の一時的な失敗（§2.4） |

在籍・退職 `GET /api/v1/admin/employment`（2.8 版。M7 の PR-7.7b。詳細は 11-3 §3.3 が正で、本書は要約です）:

| 項目 | 内容 |
|---|---|
| ファイル | `app/api/v1/admin/employment/route.ts`（`runtime = "nodejs"`。組織内分類の `route.ts` と同じ形） |
| 認可 | admin 以上。組織内分類と同じく閲覧範囲で数える（既存スタッフの受験は owner／super_admin だけ。§11 D04-31、10 K-29） |
| クエリ | なし（付いていても無視し、422 にしない） |
| 処理 | `getEmployment(ctx, now?)`（`lib/services/classification.ts`）: (1) `listOrganizationPeople(ctx)`（上の手順 1〜6。組織内分類と同じ人・同じ順）、(2) 基準日 `today` = `todayInTokyo(now)`（`lib/presentation/employment.ts`。サーバの現在時刻の Asia/Tokyo の暦日。実行環境の時間帯に左右されない。`now` は基準日のテスト用で、ルートは渡さない）、(3) 人を `EmploymentPersonDto` に写す（電話番号は写さない）、(4) 監査ログ `employment.view` を書き（失敗しても応答は変えない。D04-11）、(5) `{ today, people }` を返す。受験の文書は書かない。タブの振り分け・勤続・分析は画面で行う（11-3 §2.13〜§2.17。参照元どおり） |
| 監査ログ | `employment.view`（`targetCollection: results`・`targetId: null`、`details: { "count": 人数 }` だけで、氏名・電話番号・入社日・退職日・基準日を入れない。11-3 §3.5） |

レスポンス（200。`EmploymentDto`。§8.2。値は見本）:

```json
{
  "today": "2026-11-05",
  "people": [
    {
      "resultId": "ResExampleHead000002",
      "respondentId": "RspExampleHead000002",
      "aptitudeType": "conductor",
      "name": "見本 花子",
      "occupationLabel": "アイリスト",
      "teamCode": "A",
      "submittedAt": "2026-09-07T00:05:00.000Z",
      "employmentStatus": "left",
      "hiredOn": "2025-04-01",
      "leftOn": "2026-10-31"
    }
  ]
}
```

- 電話番号は在籍・退職の画面に出さないので返しません。`respondentId`（代表の受検者）は区分・入社日・退職日の更新に使います。
- 区分・入社日・退職日の更新は §5.6 の `PATCH /api/v1/admin/respondents/{respondentId}` の `employment` を使い（つながった全受験に 1 回のバッチで書く。監査ログは受験ごとの `result.update_employment`）、本節で API を足しません（11-3 §3.4）。
- エラーは組織内分類と同じです（401 `UNAUTHENTICATED`、403 `ADMIN_NOT_REGISTERED`／`ADMIN_SUSPENDED`、503 `SERVICE_UNAVAILABLE`）。
- 画面（06 §3.8、11-3 §2.1・§3.8）: 在籍・退職の画面の Server Component（`app/(admin)/admin/employment/page.tsx`）は、この API と同じ `getEmployment(ctx)` を直接呼び、`EmploymentDto` を Client Component に渡します。URL のクエリは読みません。
- 設計判断 D04-55 の目安は同じです。1,000 件の表示の時間と、変更ダイアログの保存の後の読み直しの時間は 08 の PF-10 で測ります。

### 5.8 利用履歴 `GET /api/v1/admin/usage-logs`

要件定義書 §6.2 A-06、§8.7 に対応します。2.5 版（M7 の PR-7.5）で 11-2 §3.8 の形に改めました（送信済みの全件を回答日時の新しい順に返す）。詳細は 11-2 §3.3・§3.8 が正で、本書は要約です。

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上。既存スタッフ（幹部）の履歴は owner／super_admin にのみ返す（`admin` のときはクエリ条件 `respondentKind == "applicant"` を付ける。10 K-29。`usageLogs.respondentKind` は 02 §3.7。D04-62） |
| クエリ | なし（2.4 版までの `page`・`pageSize`・`order` はやめた。付いていても無視する） |
| 処理 | `listUsageLogs(ctx)`（`lib/services/usage-log-list.ts`）→ `listUsageLogs({ viewer })`（`usage-logs-repository.ts`。02 §8.6）: `usageLogs` を `organizationId`（`admin` なら + `respondentKind == "applicant"`）の等価条件と `orderBy("submittedAt", "desc")` で全件読み（02 Q5（改）・Q6（改））、`submittedAt` が `null` の文書（M7 より前の登録で作られた、送信されていない履歴）を読んだあとに除く（Firestore の並びでは `null` が最後に来る。`!= null` の条件は付けず、インデックスの形を変えない） |
| 監査ログ | `usage_log.view`（`details: { "count": 件数 }`） |

レスポンス（200。`UsageLogListDto`。§8.2。値は見本）:

```json
{
  "items": [
    {
      "usageLogId": "UsgExample0000000001",
      "respondentId": "RspExampleHead000002",
      "resultId": "ResExampleHead000002",
      "name": "見本 花子",
      "phoneNumber": "00000000000",
      "kind": "applicant",
      "diagnosisExperience": "first_time",
      "registeredAt": "2026-09-07T00:00:00.000Z",
      "submittedAt": "2026-09-07T00:05:00.000Z"
    }
  ],
  "total": 1
}
```

- 応答は `{ items, total }`（`total` = `items` の件数。ページングなし）。`UsageLogItemDto` は 2.4 版のままです（`submittedAt` は送信済みだけを返すので常に値がある）。
- 利用履歴は送信のときに作ります（11-1 §2.7.4、10 K-39 Q-18）。登録しただけで送信していない人は載りません。M7 より前の登録で作られた、送信されていない履歴は文書を残したまま返しません（2.4 版までの「未回答」の行は出なくなった）。
- 論理削除された受検者の履歴も返ります（00 §2.2「利用履歴は残る」）。物理削除は行わないため（10 K-04）、`respondentId` が `null` になることは本フェーズでは無く、Dto の `respondentId: string | null` は将来の物理削除に備えた型です。
- 役職の変更（§5.6）で受検者区分が変わると、`usageLogs.respondentKind` も同じバッチで変わり、`admin` に返す範囲もそれに従います（11-2 §3.2）。
- 06 §8.2 が依頼した項目名 `respondentName` は、本書では `name`（回答一覧 §5.3・組織内分類 §5.7 と同じ項目名）で確定します。06 の読み替えは §10 に列挙します。
- 画面（2.6 版。M7 の PR-7.6。06 §3.4.7、11-2 §2.18）: 利用履歴のポップアップ（回答一覧の見出しの「利用履歴」から開く）は、開くたびに全件を 1 回受け取り（`fetchUsageLogs()`。06 §10.4）、ページ送りなしで 4 列（回答日時・名前・電話番号・過去の受講経験）を出します。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 401 | `UNAUTHENTICATED` | セッション Cookie なし（`requireAdmin` 共通。§5.1） |
| 403 | `ADMIN_NOT_REGISTERED` / `ADMIN_SUSPENDED` | `requireAdmin` 共通（§5.1） |
| 503 | `SERVICE_UNAVAILABLE` | Firestore の一時的な失敗（§2.4） |

### 5.9 AI 解説 `POST/GET /api/v1/admin/results/{resultId}/ai-analysis/{kind}`

要件定義書 §6.2 A-09、§6.6、付録D、00 §3.6、00 §2.2（`aiAnalyses`、`results` の種類ごとの AI の項目）、01（`maxDuration` 300）に対応します。2.9 版（M7 の PR-7.9）で、種類ごとの API に改めました（11-6 §3.4・§3.5 が正。本書はその要約）。種類 `kind` は `recruitment`（採用向け）・`training`（育成・定着）・`longitudinal`（経年比較）の 3 つで、PR-7.9 では採用向けだけが生成でき、育成・定着（PR-7.10）と経年比較（PR-7.11b）は有効でない種類として状態だけを返します。種類なしの `…/ai-analysis` は消しました。生成処理そのもの（プロンプト組み立て、provider 呼び出し、JSON 検証、`aiAnalyses` への保存、状態遷移）は 07 分冊の `lib/ai/` と `lib/services/ai-analysis.ts` の共同責任で、本書は **API の契約と状態の扱い** を定めます。`results` の AI の項目は種類ごとに 4 つ（状態・開始日時・理由・最新の分析の ID。採用向けは今の `aiGenerationStatus`・`aiGenerationStartedAt`・`aiGenerationError`・`latestAiAnalysisId`、育成・定着と経年比較は 11-6 §3.1）で、02 §3.5 で確定済みです。

2.10 版（M7 の PR-7.10。11-6 §3.4・§3.5 の 1.2 版）で、育成・定着を生成できるようにしました。育成・定着は、環境変数 `AI_TRAINING_PROMPT_VERSION`（00 §3.2、01 §4.1）を設定したときだけ有効で、本番と Preview は依頼主の確認（11-6 §2.7.4）まで設定しません（それまでは、正しい本文の POST は今と同じく 503 `AI_KIND_DISABLED`）。育成・定着の POST だけが本文（8 項目のコード）を読みます。経年比較は PR-7.11b まで有効でない種類のままです。

2.11 版（M7 の PR-7.11a。11-6 §3.5・§3.7.7 の 1.3 版、11-7 §3.5.1）で、経年比較の応答（GET と、POST が返す保存済みの応答）に、表示制限か・今回・前回・次の受験・受験回のつながり（`links`）を入れました（§5.4 の `ai.longitudinal` と同じ形。表示制限のときも `next` を返す）。種類の応答は `buildAiKind(source, kind, { requestId })`（11-6 §3.7.7）で作り、前回・次の受験・受験回を読むのは経年比較の応答だけです（採用向け・育成・定着の応答は、その種類の最新の分析だけを読む）。手順 11 の `buildAiArea(…, { onlyKind: kind })` も `buildAiKind` に置き換えました。経年比較の生成（POST）は PR-7.11b まで、状態が `completed` なら保存済みを返し、それ以外は 503 `AI_KIND_DISABLED` のままです。

2.12 版（M7 の PR-7.11b。11-6 §2.6.5・§3.4〜§3.6 の 1.4 版）で、経年比較を生成できるようにしました。経年比較は、環境変数 `AI_LONGITUDINAL_PROMPT_VERSION`（00 §3.2、01 §4.1）を設定したときだけ有効で、本番と Preview は依頼主の確認（11-6 §2.7.4）まで設定しません（それまでは、前提を満たす正しい本文の POST も、生成済みでなければ 503 `AI_KIND_DISABLED`）。開発の CI・E2E・結合テストは `longitudinal-v1` で有効にします。経年比較の POST は本文（画面に出している前回の結果の ID `previousResultId`）を読み、生成の前提（表示制限でない・前回がある・前回が画面に出したものと同じ・前回の受験日が今回より後でない）を確かめます（下の手順の 2.12 版の注記）。表示制限（`access: "hidden"`。11-7 §2.3 の状態 1）のときの経年比較の応答（GET と、生成の間に表示制限になったときの POST の応答。生成の前に表示制限なら POST は 404）は、状態を生成前の形で返します（§5.4 の 2.12 版の注記。前回が無く次の受験が見えない状態 7 は `access` が `visible` で、POST は 409 `LONGITUDINAL_PREVIOUS_REQUIRED`。状態は保存値のまま返すが、オーナーでない管理者には、今回に前回の ID があるのに前回が無いとき（前回が論理削除された後の状態 7 やロック画面を含む）も、状態を同じ生成前の形で返す）。

#### 状態遷移（00 D-10、07 §6.2。種類ごと）

```mermaid
stateDiagram-v2
    [*] --> not_generated
    not_generated --> generating: POST（生成開始）
    failed --> generating: POST（再試行）
    generating --> completed: provider 成功 + JSON 検証成功
    generating --> failed: provider 失敗 / JSON 検証失敗 / タイムアウト
    completed --> completed: POST（再生成しない。保存済みを返す）
    generating --> failed: 滞留（aiGenerationStartedAt から 10 分超）を次の POST/GET が検知
```

- 状態は種類ごとに持ち、ある種類の生成・失敗・滞留は、ほかの種類の項目を変えません（11-6 §3.1 の種類と項目の対応 `AI_KIND_FIELDS`）。生成済み（`completed`）でも、保存した出力が今のスキーマで読めなければ、作り直せます（11-6 §2.3.4）。

#### `POST /api/v1/admin/results/{resultId}/ai-analysis/{kind}`

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上（対象結果が見えること） |
| リクエスト | 採用向け・経年比較: 本文なし（あっても読まない。経年比較の `previousResultId` は PR-7.11b が読み始める）。育成・定着（2.10 版）: `{ "context": { "tenure": "year_2", "evaluation": "meets", "expectedRole": "trainer", "recentState": "low_energy", "relationship": "specific_mismatch", "wish": "skill_up", "changeSinceJoining": "unchanged", "concern": "few_reports" } }`（`Content-Type: application/json`。8 項目すべて必須で、値は 11-6 §2.5.3 のコードだけ。`context` の中の余分なキー・欠け・決まったコードの外は 422、本文の外側の未知のキーは §2.3 のとおり無視）。11-6 §3.4。2.12 版: 経年比較は `{ "previousResultId": "…" }`（`Content-Type: application/json`。画面に出している前回の結果の ID で、文書 ID の形。`longitudinalAiRequestSchema`。無い・文書 ID の形でなければ 422、本文の外側の未知のキーは §2.3 のとおり無視）。採用向けは今のまま本文を読まない |
| 処理 | 下記の手順。**同期方式**（応答まで生成を待つ。`maxDuration = 300`） |
| 監査ログ | `result.ai_generate`（成功は `details: { "status": "completed", "kind", "aiAnalysisId", "inputTokens", "outputTokens" }`、失敗は `{ "status": "failed", "kind", "reason" }`。トークン数は 07 §4.8 の `AiGenerateResult.usage` から（stub は `null`）。開始時には書かず、終了時に成功・失敗の書き込みと同じバッチで 1 件。氏名は入れない）。2.12 版: 経年比較も同じ形（前回の結果の ID は入れない。11-6 §2.16） |

処理手順（`generateAi(ctx, resultId, kind, body)`。2.10 版で `body` を足した。11-6 §3.5）:

1. `kind` が 3 つのどれでもない、または `resultId` が文書 ID の形でなければ 404 `NOT_FOUND`（`kind` はルート、`resultId` の形は手順 2 の `loadVisibleResult` が判定する）。
2. `loadVisibleResult(ctx, resultId)`（`getResult` と `assertVisibleToAdmin`）と `getRespondent`（氏名・職業）。見えなければ 404 `RESULT_NOT_FOUND`。
3. 採用向け・育成・定着: 表示上の役職（`effectiveStaffRole(result.staffRole, respondent.occupationCode)`。11-2 §3.11）が `manager`（責任者）なら 409 `AI_NOT_APPLICABLE`（K-21）。
4. その種類の状態が `completed` で、最新の分析が読める（11-6 §2.8 のスキーマで検証できる）なら、保存済みを返す（200、再生成しない。要件定義書 §6.6）。読めなければ（最新の分析の ID が無い・文書が無い・必須の項目が無い・参照が合わない・スキーマに合わない。11-6 §3.7.7）、手順 7 で作り直す。
5. その種類が有効でなければ 503 `AI_KIND_DISABLED`（`isAiKindEnabled(kind)`。PR-7.9 は育成・定着と経年比較が有効でない。11-6 §2.7.4）。
6. `generating` かつ開始日時から 10 分（`AI_STALE_AFTER_MS`）未満なら 409 `AI_ALREADY_GENERATING`。10 分以上前なら滞留とみなし、手順 7 で再開始する（設計判断 D04-34: Vercel の関数が途中で打ち切られた場合の復旧）。
7. トランザクション（`markAiGenerationStarted({ resultId, viewer: ctx, kind, staleAfterMs: 10 分 })`。02 §8.6）で、結果を読み直して手順 4・6 と同じ判定をし（読めるかの判定のため最新の分析も読む）、その種類の状態を `generating`、開始日時を今、理由を `null` に `update` する。生成済みで読める（ほかの要求が先に終えた）なら `{ alreadyCompleted: true, latestAiAnalysisId }` が返るので、手順 4 と同じく保存済みを返す。条件を満たさなければ `RepositoryError("AI_ALREADY_GENERATING")` → 409 `AI_ALREADY_GENERATING`（二重起動防止。D04-59。同じ結果・同じ種類に対する同時リクエストは楽観ロックにより片方だけがコミットに成功する）。
8. `AiAnalysisInput`（氏名、職業表示名、`ScoreResult`）を組み立て、`AiProvider.generate(kind, input, { model, promptVersion, signal })`（07。`promptVersion` は種類の版、240 秒で打ち切る）を呼ぶ。
9. 成功: `saveAiAnalysis({ resultId, viewer: ctx, kind, generated, reliability, meta: ctx.request })`（`ai-analyses-repository.ts`。02 §8.6）で `aiAnalyses` 文書の作成（`organizationId`・`respondentId` は `results` 文書の値、`resultId`、`provider`、`model`、`promptVersion`、`analysisKind`（`kind`）、`rawText`、`output`、`usage`、`stopReason`、`requestId`、`reliability`、`generatedBy` = `ctx.uid`、監査フィールド）と、その種類の `results` の項目の `update`（`completed`・最新の分析の ID・理由 `null`）と `auditLogs`（`result.ai_generate`）を **1 バッチ** で書く（07 §7.1「同一バッチ」）。保存の失敗は理由 `internal_error` で手順 10 と同じ。
10. 失敗: `markAiGenerationFailed({ resultId, viewer: ctx, kind, reason, meta: ctx.request })`（02 §8.6）でその種類を `failed`・理由に `update` し、`auditLogs` を同じバッチで書く（下記の短い理由コード。個人情報・API キー・生の応答本文を含めない。記録の失敗はログだけ）→ 502 `AI_GENERATION_FAILED`（`details.reason` に同じコードを載せる）。`aiAnalyses` 文書は作らない（07 §4.6）。
11. 結果を読み直し、`buildAiArea(…, { onlyKind: kind })`（11-6 §3.7.7）のその種類の状態と最新の分析に `resultId` と `kind` を付けて返す（200。読み直した結果で、その種類が出せないタブになっていれば（生成の間に役職を責任者にした）409 `AI_NOT_APPLICABLE`）。

2.10 版（育成・定着。11-6 §3.5 の 1.2 版）:

- 育成・定着の POST は、手順 1 の後・手順 2 の前に本文を読む（11-6 §3.5 の 1）。`Content-Type` が JSON でなければ 415 `UNSUPPORTED_MEDIA_TYPE`、JSON として読めなければ 400 `INVALID_JSON`（§2 の共通の `readJson`）、形が違えば 422 `VALIDATION_ERROR`（`trainingAiRequestSchema`。`lib/services/schemas/admin-results.ts`。`details.issues` は項目の道筋と文だけで、送った値は入れない）。手順 2・3 より先なので、見えない結果や責任者の受験でも、本文が不正なら 422 が先に返る。
- 手順 5 の有効かどうかは `promptVersionOf("training")`（`AI_TRAINING_PROMPT_VERSION`。未設定・空なら 503 `AI_KIND_DISABLED`）。手順 8 の育成・定着の入力は `{ ...buildAiAnalysisInput(…), context }`（user に 8 項目の表示名が入る。07 §2.3）。
- 手順 9 の育成・定着は、`saveAiAnalysis` に `trainingContext` を渡し、`aiAnalyses.trainingContext` と、同じバッチで `results.trainingContext` を書く（11-6 の I-ai-2）。手順 7 と手順 10 は 8 項目に触れない（失敗のときは 8 項目を保存しない。作り直しの生成中と失敗のあいだは、前の値と前の分析が対で残る）。ログと監査ログには 8 項目の値を出さない（11-6 §2.16）。

2.12 版（経年比較。11-6 §3.4・§3.5 の 1.4 版）:

- 経年比較の POST も、手順 1 の後・手順 2 の前に本文を読む（`longitudinalAiRequestSchema`。`lib/services/schemas/admin-results.ts`。415・400・422 は育成・定着と同じで、手順 2 からの 404・409・503 より先）。採用向けは今のまま本文を読まない。
- 経年比較は、手順 3 の後・手順 4 の前に、生成の前提を確かめる（`loadLongitudinalPair`（11-6 §3.7.7）の後の `assertLongitudinalPremise(pair, result, requestedPreviousResultId)`。`lib/services/ai-analysis.ts`）。表示制限 → 404 `RESULT_NOT_FOUND`、前回なし（今回の `previousResultId` が `null`、前回の結果が無い・ほかの組織・論理削除済み、前回の受検者が無い）→ 409 `LONGITUDINAL_PREVIOUS_REQUIRED`、要求の `previousResultId` が今の前回と違う → 409 `LONGITUDINAL_PAIR_CHANGED`、前回の送信日時が今回より後（同じ時刻は後としない）→ 409 `LONGITUDINAL_ORDER_INVALID` の順に確かめ、最初に当たったもので拒む。手順 4（保存済みを返す）より先なので、生成済みでも前提が合わなければ拒み、手順 5（有効でない種類）より先なので、前回の無い結果は無効なときも 409 になる。
- 手順 5 の有効かどうかは `promptVersionOf("longitudinal")`（`AI_LONGITUDINAL_PROMPT_VERSION`。未設定・空なら 503 `AI_KIND_DISABLED`）。
- 手順 7 の経年比較は、前提で確かめた前回の ID を `expectedPreviousResultId` で渡す（02 §8.6）。トランザクションの中は、閲覧範囲 → 前回の一致（違えば `RepositoryError("LONGITUDINAL_PAIR_CHANGED")` → 409 `LONGITUDINAL_PAIR_CHANGED`。何も書かない）→ 生成済みで読めるか → 生成中か → 書く、の順に確かめる（前回の一致を先に見るのは、ほかの要求が別の前回で生成を終えていたとき、違う組み合わせのレポートを保存済みとして返さないため）。表示制限はトランザクションで確かめ直さない。
- 手順 8 の経年比較の入力は `{ userText }`（`LongitudinalAiInput`。00 §3.6）で、今回と前回の比べる値・今回の `results.trainingContext`・今回の育成・定着の一手から `buildLongitudinalUserText` で作る（氏名を入れない。11-6 §2.6.3）。一手は、今回の `latestTrainingAiAnalysisId` が指す分析を、育成・定着の状態によらず読んで取り出す（`readTrainingAction`。読めなければ一手なしにして、ログ `ai.output_unreadable`。11-6 §2.6.8）。一手の読み取りは provider の呼び出しと同じ `try` の中なので、読めないことのほかの失敗（Firestore の失敗など）は、手順 10 の理由 `internal_error` になる。
- 手順 9 の経年比較は、`saveAiAnalysis` に `trainingContext`（今回の `results.trainingContext` の写し。無ければ `null`）・`previousResultId`（前提で確かめた前回）・`usedTrainingAction`（一手を入力に入れたか）を渡し、`aiAnalyses` に書く（`results.trainingContext` は書かない）。出力は、配列の中の配列（`readings[].follow`）を `{ items: [...] }` に包んだ保存の形で書く（Firestore が配列の中の配列を持てないため。02 §3.6）。監査ログの `details` は採用向けと同じ 5 つ（前回の結果の ID は入れない）。
- 手順 11 の経年比較の応答は `buildAiKind` で作り直す（前回・次の受験も読み直すので、1 回の生成の要求で前回を 2 回読む）。生成の間に表示制限になれば、表示制限の形で返す。

その種類の理由の項目（採用向けは `aiGenerationError`。11-6 §3.1）に保存する値（07 §4.6 の `AI_FAILURE_REASONS` と同じ語彙。07 の一覧が正で、本書は service 側が付ける `internal_error` だけを追加する）:

```text
provider_error   5xx / 529 overloaded / 接続エラー（再試行で回復し得る）
rate_limited     provider のレート制限（HTTP 429）
invalid_request  400 / 404（モデル名の誤り、パラメータ不備）
auth_error       401 / 403 / 402（API キー・権限・課金）
timeout          タイムアウト・240 秒の AbortSignal（D04-38）
invalid_json     応答本文を付録D §2 のスキーマで検証できなかった
truncated        stop_reason = max_tokens
refusal          stop_reason = refusal
config_error     プロンプト版・provider 名の不整合
internal_error   Firestore の書き込みエラーなど自システム側の失敗（07 §6.2 の依頼どおり service が付ける）。保存した出力が今のスキーマで読めないときも、この理由の failed として返す（保存はしない。11-6 §2.3.4）
```

レスポンス（200。GET と同じ形。11-6 §3.6 の `AiKindResponse`。採用向けの例）:

```json
{
  "resultId": "Res4Lm6Np8Qr1St3Uv5W",
  "kind": "recruitment",
  "status": "completed",
  "startedAt": null,
  "error": null,
  "enabled": true,
  "latest": {
    "aiAnalysisId": "Aia5Hj7Kl9Mn1Pq3Rs5T",
    "provider": "anthropic",
    "model": "（AI_MODEL の値）",
    "promptVersion": "（AI_PROMPT_VERSION の値）",
    "generatedAt": "2026-09-17T02:00:00.000Z",
    "reliability": 92.65,
    "output": {
      "summary": "山田さんは、要するに…",
      "verdict": { "sokusenryoku": "高い", "teichaku_risk": "低い", "sougou": "推奨" },
      "strengths": ["…", "…"],
      "cautions": ["…（意思決定78）", "…"],
      "questions": [{ "q": "…", "intent": "…" }],
      "retention": {
        "levers": [
          { "label": "関わり方", "text": "…" },
          { "label": "任せ方", "text": "…" },
          { "label": "認め方", "text": "…" },
          { "label": "伸ばし方", "text": "…" }
        ],
        "sign": "…",
        "action": "…"
      }
    }
  }
}
```

- 育成・定着の応答は、採用向けの形に `context`（生成のときの 8 項目。PR-7.9 ではいつも `null`）を足したもの（2.10 版: `context` は生成済みで最新の分析が読めたときだけ `results.trainingContext` で、ほかは `null`。`latest.output` は 11-6 §2.8.2 の `TrainingAiOutput`）。経年比較の応答は、PR-7.9 では状態だけ（`status`・`startedAt`・`error`・`enabled`。前回・次の受験・受験回のつながり・レポートは PR-7.11a・PR-7.11b が足す）。2.12 版: 経年比較の応答の `latest` に、生成済みで読めるレポートが入る（表示制限でなく、前回があるときだけ。§5.4 の 2.12 版の注記）。`latest.output` は 11-6 §2.8.3 の `LongitudinalAiOutput`（保存の形の `{ items: [...] }` は戻してから返す。02 §3.6）。
- 保存した出力が今のスキーマで読めないとき（生成済みなのに最新の分析の ID が無い・文書が無い・必須の項目が無い・参照が合わない・スキーマに合わない。11-6 §3.7.7）は、その種類を `status: "failed"`・`error: "internal_error"`・`latest: null` として返す（保存はしない。ログ `ai.output_unreadable`。11-6 §2.16）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 400 | `INVALID_JSON` | 育成・定着の POST で、本文を JSON として読めない（2.10 版。2.12 版: 経年比較の POST も） |
| 404 | `NOT_FOUND` | `kind` が 3 つのどれでもない、`resultId` が文書 ID の形でない |
| 404 | `RESULT_NOT_FOUND` | 対象結果が見えない（2.12 版: 経年比較の POST で、表示制限（11-6 §2.6.5）も） |
| 409 | `AI_NOT_APPLICABLE` | 採用向け・育成・定着で、表示上の役職が責任者 |
| 409 | `AI_ALREADY_GENERATING` | 生成中（10 分以内） |
| 409 | `LONGITUDINAL_PREVIOUS_REQUIRED` | 経年比較の POST で、前回が無い（今回の `previousResultId` が `null`、前回の結果が無い・ほかの組織・論理削除済み、前回の受検者が無い。2.12 版） |
| 409 | `LONGITUDINAL_PAIR_CHANGED` | 経年比較の POST で、要求の `previousResultId` が今の `results.previousResultId` と違う（生成の開始のトランザクションでも確かめる。2.12 版） |
| 409 | `LONGITUDINAL_ORDER_INVALID` | 経年比較の POST で、前回の送信日時が今回より後（同じ時刻は後としない。2.12 版） |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | 育成・定着の POST で、`Content-Type` が JSON でない（本文が無いときを含む。2.10 版。2.12 版: 経年比較の POST も） |
| 422 | `VALIDATION_ERROR` | 育成・定着の POST の本文の形が違う（`context` が無い・8 項目の欠け・決まったコードの外・`context` の中の余分なキー。2.10 版）。2.12 版: 経年比較の POST の本文の形が違う（`previousResultId` が無い・文書 ID の形でない） |
| 502 | `AI_GENERATION_FAILED` | 生成失敗（`details: { "reason": "invalid_json" }`） |
| 503 | `AI_KIND_DISABLED` | その種類が有効でなく、生成済みでない（2.10 版: 育成・定着は `AI_TRAINING_PROMPT_VERSION` を設定していないとき。本番は依頼主の確認まで。2.12 版: 経年比較は `AI_LONGITUDINAL_PROMPT_VERSION` を設定していないとき。本番と Preview は依頼主の確認まで） |

- 2.9 版で 429 `AI_DAILY_LIMIT_EXCEEDED` は無くなりました（日次上限の廃止。K-25。§2.8）。422 `VALIDATION_ERROR`（育成・定着・経年比較の本文）と 409 `LONGITUDINAL_PREVIOUS_REQUIRED`・`LONGITUDINAL_PAIR_CHANGED`・`LONGITUDINAL_ORDER_INVALID` は、本文を読み始める PR-7.10・PR-7.11b で足します（11-6 §3.4）。2.10 版: 育成・定着の本文の 422 と、本文を読むときの 400・415 を PR-7.10 で足しました（経年比較の本文の 422 と `LONGITUDINAL_*` は PR-7.11b）。2.12 版: 経年比較の本文の 422 と、本文を読むときの 400・415、409 `LONGITUDINAL_PREVIOUS_REQUIRED`・`LONGITUDINAL_PAIR_CHANGED`・`LONGITUDINAL_ORDER_INVALID` を PR-7.11b で足しました（11-6 §3.4 の 1.4 版。確かめる順は上の手順の 2.12 版の注記）。

#### `GET /api/v1/admin/results/{resultId}/ai-analysis/{kind}`

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上 |
| 処理 | `getAiState(ctx, resultId, kind)`: POST の手順 1〜3（3 は採用向け・育成・定着だけ）を当て、その種類の状態の項目と最新の分析（`buildAiArea(…, { onlyKind: kind })`）を返す。`generating` の滞留（10 分超）を検知したら `markAiGenerationFailed({ resultId, viewer: ctx, kind, reason: "timeout", meta })` で `failed` に更新してから返す（02 の契約により `result.ai_generate`（`status: "failed"`、`kind`、`reason: "timeout"`）の監査ログも同じバッチで残る。ほかの種類の項目は変えない）。2.11 版: 種類の状態と最新の分析は `buildAiKind(…, kind, { requestId })` で作る（経年比較は前回・次の受験・受験回のつながりも読む。上の 2.11 版の注記）。2.12 版: 経年比較の最新の分析は、表示制限でなく、前回があり、生成済みのときだけ読む（§5.4 の 2.12 版の注記）。経年比較が表示制限のとき（と、オーナーでない管理者が見る、前回の ID があるのに前回が無い受験）も、滞留の書き換えは今のまま行う（応答は生成前の形で、監査ログ `result.ai_generate` の失敗には残る。11-6 §2.6.5 の 1.4 版） |
| 監査ログ | なし（結果詳細の `result.view` に含まれる扱い） |
| レスポンス | POST と同じ形。`latest` は無ければ `null`。有効でない種類も 200 で状態を返す（`enabled: false`） |
| エラー | 404 `NOT_FOUND`・`RESULT_NOT_FOUND`、409 `AI_NOT_APPLICABLE`（表示上の役職が責任者の受験の採用向け・育成・定着）だけ |

- 07 分冊が非同期方式（生成をバックグラウンドで続け、POST が `generating` で即応答）に変更した場合も、この GET をポーリングに使えるよう `status` と `startedAt` を含めています（§7.1）。
- 結果詳細（§5.4）の応答の `ai` に、出せる種類の状態と最新の分析を含めているため、画面の初期表示でこの GET を呼ぶ必要はありません。画面は生成中の読み直し（3 秒ごと。11-6 §2.3.5）にだけ使います。
- 経年比較の組み合わせ（前回の選び直し）の API は §5.14 です（2.11 版）。組み合わせた後の応答は、この GET の経年比較の応答と同じ形です。

### 5.10 PDF 出力 `GET /api/v1/admin/results/{resultId}/pdf`

要件定義書 §6.2 A-10、§9 出力（A4 縦、2 モード）、付録E §7、01（`maxDuration` 120、`puppeteer-core` + `@sparticuz/chromium`）に対応します。生成方式・レイアウト・Cloud Storage for Firebase の利用有無（本フェーズでは保存しない。07 D07-21）は 07 分冊が確定し、本書は API の契約と認可を定めます。2.13 版（M7 の PR-7.12）: 本節を 11-5 §3.4 の要約にしました（画面の状態のクエリ、受検者の氏名を入れたファイル名、0 人の 409 の廃止、印刷トークンの `view`）。PDF の作り方・ダウンロードの画面・印刷用ページは 11-5 §2.4〜§2.6・§3.5・§3.6 が正です（07 §9 はその要約）。

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上（対象結果が見えること） |
| クエリ | `mode`（必須。`full` / `restricted`。§2.3 `pdfModeSchema`。違えば 422）。`restricted` は評価・組織との合致度・リスクと AI 解説を非表示（00 §1.8、11-5 §2.5.5）。`scope` / `teamCode`（任意。§5.5 と同じ形。形が違えば 422）: 画面で選んでいる比較組織（比較の状態が未選択でなければ、読み込み中・失敗・0 人でも付ける。11-5 §2.4.4）。省いたときは比較の未選択の表示で描く（11-5 §2.5.3）。画面の状態（任意。`fold`・`sort`・`help`・`second`・`viewer`・`ai`・`kflat`。11-4 の `decodeResultViewState` で寛容に読み、知らない値は既定にする。422 にしない）。読み方は `readPdfQuery(params)`（`lib/services/schemas/admin-results.ts`。同じキーが 2 つあれば最初の値。2.13 版） |
| 処理 | `exportPdf(ctx, { resultId, mode, scope, view })`: (1) `loadVisibleResult`（見えなければ 404）。(2) 受検者を読む（ファイル名の氏名。無ければ 404 `RESULT_NOT_FOUND`。氏名はログに出さない）。(3) 印刷トークンを発行する（§7.2。`view` は `encodeResultViewState(view).toString()`）。(4) 07 の `renderResultPdf`（全体 90 秒で打ち切り。07 §9.8・§9.10）。(5) 監査ログ。(6) `application/pdf` で返す（同期。保存しない）。比較組織の母集団が 0 人でもエラーにしない（印刷用ページが 0 人の表示で描く）。2.12 版までの `fetchPopulation` による先行確認と 409 `POPULATION_EMPTY`（D04-35）はやめた |
| 応答ヘッダー | `Content-Type: application/pdf`、`Content-Disposition: attachment; filename="result.pdf"; filename*=UTF-8''{ファイル名を RFC 5987 の形で符号化したもの}`（`contentDispositionFor`。ファイル名は「{氏名}様_診断結果.pdf」、非表示の PDF は「{氏名}様_診断結果（評価・リスクなし）.pdf」。`filename="result.pdf"` は UTF-8 の名前を読めない受け手のための ASCII の代わり。11-5 §2.6、10 K-39 Q-30）、`Content-Length`、`Cache-Control: no-store`、`X-Request-Id`。2.12 版までの `filename="result-{resultId 先頭 8 文字}-{mode}.pdf"`（ファイル名に氏名を含めない）はやめた |
| 監査ログ | `result.pdf_export`（`details: { "mode": "restricted", "scope": "team", "teamCode": "A" }`。`scope` は比較の種類か `null`、`teamCode` はチームのときだけで、ほかは `null`。氏名・ファイル名・画面の状態は入れない。02 §11。2.12 版までの例の `teamCode` の書き漏れを直した） |
| ログ | `pdf.export`（結果 ID・組織 ID・`mode`・`scope`（比較の種類か `null`）・状態・ページ数・バイト数・かかった時間。失敗は理由と、URL・トークン・氏名を含まない詳細。`PdfGenerationError` でない失敗の理由は `internal_error`）。氏名・ファイル名・画面の状態・印刷用 URL・トークンは出さない（11-5 §3.4・§3.7 の 1.1 版） |
| エラー | 404 `NOT_FOUND`（文書 ID の形でない）・`RESULT_NOT_FOUND`、422 `VALIDATION_ERROR`、500 `PDF_GENERATION_FAILED`（`details.reason`: `browser_launch_failed`・`print_page_unavailable`・`page_ready_timeout`・`pagination_failed`・`pdf_timeout`・`aborted`・`internal_error`）。2.12 版までの 409 `POPULATION_EMPTY` は無くなった |

- 印刷用ページ（`app/(admin)/admin/results/[resultId]/print/...`。07 分冊）を Chromium から取得する際の認可は、**PDF 生成時に発行する短命トークン** を使います。本書はそのトークンの契約だけを定めます（§7.2）。
- `mode=restricted` でも API のパスとクエリで指定するだけで、非表示処理は印刷用ページ（06・07）が行います。API は `mode` を印刷用ページに渡します。2.13 版: 描かない項目は 11-5 §2.5.5（07 §9.5）。画面の状態も、印刷トークンの `view` で印刷用ページに渡します（クエリに載せない。11-5 §3.5）。
- Cloud Storage for Firebase に保存する場合（07 判断）も API の契約は同じです（署名付き URL を返す方式に変える場合は `302` リダイレクトではなく、`{ "downloadUrl": "…", "expiresAt": "…" }` の JSON を返す `POST …/pdf` を別途追加する。本フェーズは同期ストリーム返却を基本とする）。

### 5.11 管理者一覧 `GET /api/v1/admin/admin-users`

06 §3.7 のアカウント画面（M-07）「管理者一覧（オーナーのみ）」が依頼した API（06 D06-20、06 §8.2）を **採用** します（設計判断 D04-49）。要件定義書 §6.2 A-12 には管理者一覧の記載がありません（未確認）。依頼範囲「アカウント（管理者一覧、招待、役割）」に基づく 06 の判断を受け、読み取り専用の一覧として追加します。

| 項目 | 内容 |
|---|---|
| 認可 | owner／super_admin（`requireOwner`）。`admin` は 403 `ROLE_REQUIRED` |
| クエリ | なし（1 組織あたりの管理者は少数のため、ページングしない） |
| 処理 | `listAdminUsers(organizationId)`（`admin-users-repository.ts`。02 §8.3）で `adminUsers` を `organizationId == 自組織` かつ `deletedAt == null` でクエリし、`createdAt` 昇順（先に登録した管理者＝通常はオーナーが先頭）。メールアドレスは Admin SDK の `getUsers(uids)`（1 回あたり 100 件まで。実装時確認）でまとめて引く（00 §2.2「一覧表示では Admin SDK の `getUser` で引く」） |
| 監査ログ | なし（管理者のメタデータのみ。メールアドレスは含むが閲覧者は owner に限られる） |

レスポンス（200）:

```json
{
  "items": [
    { "adminUserId": "u1AbCdEfGhIjKlMnOpQrStUvWxYz", "name": "山田 花子", "email": "（Firebase Auth のメールアドレス）", "role": "owner", "isSuspended": false, "createdAt": "2026-09-01T00:00:00.000Z" },
    { "adminUserId": "u2BcDeFgHiJkLmNoPqRsTuVwXyZa", "name": "山田 次郎", "email": "（同上）", "role": "admin", "isSuspended": true, "createdAt": "2026-09-10T09:30:00.000Z" }
  ],
  "total": 2
}
```

- **2.0 版で `email` を含めます**（1.x 版は RLS の制約で含められなかった）。Firebase Auth に存在しない uid（運用で削除された直後）は `email: null`。06 は氏名・メールアドレス・役割・状態・登録日を表示できます（06 §3.7 の項目に `email` を追加してよい。§10）。
- `super_admin` の行も返します（00 D-14: owner と同じ扱い。表示上の役割名は 06）。
- 停止中（`isSuspended == true`）の管理者は返しますが、削除済み（`deletedAt` 設定済み）はクエリ条件により返りません。
- 06 §8.2 の依頼項目名 `id` は本書では `adminUserId`（00 §3.1 の「ID は `xxxId`」の規約）で確定します（§10）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 401 | `UNAUTHENTICATED` | セッション Cookie なし（`requireAdmin` 共通。§5.1） |
| 403 | `ADMIN_NOT_REGISTERED` / `ADMIN_SUSPENDED` | `requireAdmin` 共通（§5.1） |
| 403 | `ROLE_REQUIRED` | `admin` が呼んだ（`requireOwner`） |

### 5.12 本フェーズで API を提供しない操作（役割変更・利用停止・管理者削除）

役割変更（`adminUsers.role` とカスタムクレームの `role`）、利用停止（`adminUsers.isSuspended` + Auth の `disabled` + `revokeRefreshTokens`。00 §5）、管理者の論理削除（`adminUsers.deletedAt`）の API は **本フェーズでは提供しません**（設計判断 D04-50 改（2.0 版））。根拠:

- 00 §4.2「役割変更・利用停止・管理者削除の API は本フェーズでは提供しません（運用者が `scripts/set-admin-role` で Admin SDK により行う）」。
- これらの操作はカスタムクレームの更新（`setCustomUserClaims`）と既存セッションの失効（`revokeRefreshTokens`）を伴い、誤操作で組織のオーナー自身を締め出せる。画面からの操作にする場合は、最後のオーナーを停止できない等の保護を設計する必要があり、要件定義書 §6.2 A-12 に役割変更・停止の画面操作は記載がない（未確認）ため本フェーズでは運用者対応とする。

実装者への指示: `app/api/v1/admin/admin-users/[adminUserId]/route.ts` などの PATCH／DELETE は **作らない**。運用者が `scripts/set-admin-role`（00 §3.3。02 が手順を定める）を実行し、監査ログ `admin.role_change` / `admin.suspend` / `admin.unsuspend` / `admin.delete` を `actorKind: "system"` で残します（`AuditAction` にはこれらを含めるが、service からは呼ばない。02 `lib/auth/admin-accounts.ts` が、`adminUsers` 文書を更新したあとに、別の書き込みで書く。2.14 版で、2.13 版までの「同じバッチ」を実物に直した。監査ログだけが失敗したときの出力は 02 §9.9）。将来 API 化する場合は本書に §5.13 として追加します（2.11 版: §5.13 は 11-8 のお知らせの既読の API（PR-7.16）が、§5.14 は経年比較の組み合わせが使う。2.16 版: §5.15 は類似分析が使う。2.17 版: PR-7.16 で、§5.13 にお知らせの既読の API を足した。役割変更などを API にするときは、そのときに空いている番号で足す）。

### 5.13 新機能のお知らせの既読 `POST /api/v1/admin/me/announcements/{key}/dismiss`

2.17 版（M7 の PR-7.16）で足しました。11-8 §2.8.7・§3.3・§3.10 が正で、本書はその要約です。管理画面の新機能のお知らせ（06 §2.3）を「閉じる」で 1 つ閉じるたびに、画面が 1 回呼びます（画面は応答を待たずに次へ進み、失敗しても知らせない。11-8 §2.8.2）。ログインしている本人の既読だけを保存します（10 K-35）。

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上（`requireAdmin`。役割を問わない） |
| パス | `key` は `ANNOUNCEMENT_KEYS`（`employment_analysis`・`ai_training`・`ai_recruitment`。02 §5.3）のどれか。違えば 404 `NOT_FOUND`（`isAnnouncementKey`。認可のあとに確かめる） |
| リクエスト | 本文なし（付いていても読まない。クエリと `Content-Type` も見ない。§2.1） |
| 処理 | `dismissAnnouncement(ctx, key)`（`lib/services/announcements.ts`）→ `markAnnouncementDismissed(ctx.uid, key)`（02 §8.3）。本人の `adminUsers` の文書に、そのキーの既読の日時と `updatedAt`（どちらもサーバの時刻）を書く。すでに既読なら何も書かない（最初の日時のまま。何度送っても同じ） |
| 監査ログ | なし（業務の操作ではないため。11-8 §2.8.7、02 §11） |
| レスポンス | 204（本文なし） |

- 確かめの順は、認可 → キーです。ログインしていない人は、知らないキーを送っても 401、停止中・未登録の人は 403 で、404 にはなりません（運用のスクリプトで止めた本人は、ログインも無効になるので 401 です。403 になるのは、責任者が全員停止した組織の、ほかの管理者などです）。
- 書くのは、ログインしている本人（`ctx.uid`）の文書の、そのキーの既読と `updatedAt` だけです。本文やクエリにほかの管理者の ID を入れても、読みません。ほかの管理者・ほかの組織の文書と、本人のほかのキーの既読（このアプリが知らないキーを含む）は変わりません。
- ログインしていない人（401）と、本人の停止・論理削除、組織単位の停止、未登録の人（403）の要求では、どの文書も変わりません。例外は、クレームと `adminUsers` の文書の役割か組織が合わない人の 403 `ADMIN_NOT_REGISTERED` で、既読は書きませんが、どの API でも同じに、不一致の監査ログ `admin.claims_mismatch` が 1 件残ります（§2.5.1 の手順 4）。
- 育成・定着の AI 解説が無効のあいだに `ai_training` が送られても、既読にします（害が無いため。画面からは送らない）。その人には、有効にしたあとも出ません。
- 同じお知らせを同時に何回送っても、違うお知らせを同時に送っても、どれも 204 で、同じお知らせの日時は 1 回だけ書かれます（トランザクション）。
- 保存に失敗したら 204 にせず、§2.4 の対応表のエラーを返します（Firestore の一時的な失敗は 503 `SERVICE_UNAVAILABLE`）。保存されていないお知らせは、`GET /me` の `pendingAnnouncements` に残り、次にページを読み込んだときにまた出ます。
- 組織の論理削除は見ません（`requireAdmin` は組織の文書を読まない。§5.1 の 2.14 版の注記と同じ扱い。10 K-54）。
- ログは、この API のために足していません。出るのは、どの API にも共通の 1 行（`request.end`・`request.error`。§2.7）だけで、`route` は `[key]` の文字のままなので、送られたキーの値は出ません。
- CSRF の扱いは、ほかの本文の無い POST と同じです（§6.1）。
- 上のうち、組織の論理削除を見ないことと、CSRF の扱いは、コードを読んで確かめたものです。応答・書かれる文書・ログは、結合テスト M7-misc-26（11-8 §5.2）が確かめています。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 401・403 | `UNAUTHENTICATED`・`ADMIN_NOT_REGISTERED`・`ADMIN_SUSPENDED` | `requireAdmin` 共通（§5.1） |
| 404 | `NOT_FOUND` | パスの `key` が 3 つのお知らせのキーのどれでもない（大文字・ハイフン・前後の空白・スラッシュを含む）。`key` が空の URL（`…/announcements//dismiss`）は、Next.js が 308 で別の URL へ移すので、この API には届かない |
| 503 | `SERVICE_UNAVAILABLE` | Firestore の一時的な失敗 |

### 5.14 経年比較の組み合わせ `GET /api/v1/admin/results/{resultId}/longitudinal/candidates`・`POST /api/v1/admin/results/{resultId}/longitudinal/link`

2.11 版（M7 の PR-7.11a）で足しました。11-7 §3.5.2・§3.5.3 が正で、本書はその要約です。専用リンク（再受験リンク）を使わずに受けた受験どうしを、結果詳細の経年比較のタブ（11-7 §2.10 の組み合わせ画面）から手動で組み合わせます（送信日時の新しい方の受験の `previousResultId` を古い方にする）。2 つとも認可は admin 以上で、閲覧範囲（同じ組織・論理削除されていない・オーナー以外は求職者の受験だけ。11-7 §0.4）の受験だけを扱います。パスの `resultId` が文書 ID の形でなければ 404 `NOT_FOUND`、閲覧範囲に無ければ 404 `RESULT_NOT_FOUND`（`loadVisibleResult`。D04-07）。§5.13 は、11-8 のお知らせの既読の API（PR-7.16。11 総論 6.1）のために空けてあります（2.17 版: PR-7.16 で §5.13 を足した）。

#### `GET /api/v1/admin/results/{resultId}/longitudinal/candidates`

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上（今回が見えること） |
| 処理 | `listLongitudinalCandidates(ctx, resultId, now?)`（`lib/services/longitudinal.ts`。`now` は生成中の滞留の判定の基準時刻で、テストのため。ルートは渡さない）。下記の手順 |
| 監査ログ | `result.longitudinal_candidates`（`details: { "count": 3 }`。候補の件数だけ。閲覧系として単独で追記する。§2.6） |
| レスポンス | 200 `LongitudinalCandidatesDto`（§8.2） |
| エラー | 404 `NOT_FOUND`・`RESULT_NOT_FOUND`、401・403（§2.5）、503 `SERVICE_UNAVAILABLE`（Firestore の一時的な失敗） |

処理手順（11-7 §3.5.2 の 1.1 版）:

1. 今回（`loadVisibleResult`）と今回の受検者（`getRespondent`）を読む。
2. `loadLongitudinalPair(ctx, 今回, { requestId })`（11-6 §3.7.7）。表示制限（11-7 §2.3 の状態 1・7）なら候補を空で返す（監査ログは `count: 0` で書く）。
3. 今回の経年比較の状態が、生成中（開始から 10 分未満）か生成済みかを決める（`isLongitudinalBusy`。滞留した生成中は含めない）。
4. 閲覧範囲の受験を全件読む（`listResults({ viewer })`。Q3 / Q4。§5.3 と同じ射影）。
5. 組織の論理削除されていない全受験のつながりを読む（`listResultLinks`。受検者区分で絞らない。2 項目の射影）。受験の ID の集合と、前回として指されている ID の集合を作る。
6. `isLinkCandidate`（純関数）で 11-7 §2.10.2 の条件 1〜5 だけで絞る: 今回でない、今回の有効な前回でない、送信日時が今回と同じでない。今回より新しい候補は、候補に有効な前回が無く、候補が生成中・生成済みでなく、今回に次の受験（見えない受験も含む）が無いこと。今回より古い候補は、候補を前回とする受験が無く、今回が生成中・生成済みでないこと。
7. 絞った候補の受検者だけを `getRespondentsByIds`（100 件ずつ）で読む。受検者が無い・組織が違う・論理削除済みの候補は除き、`logger.warn("longitudinal.respondent_missing", { requestId, resultId })` を出す（`resultId` は今回。候補の ID と氏名は出さない）。
8. `selectCandidates` で並べる（氏名が今回と同じ候補が先、送信日時の差の小さい順、送信日時の新しい順、`resultId` の昇順）。
9. 監査ログを書いて応答する。

レスポンス（200）:

```json
{
  "resultId": "Res4Lm6Np8Qr1St3Uv5W",
  "current": { "name": "（今回の受検者の氏名）", "submittedAt": "2026-09-17T01:40:12.345Z" },
  "candidates": [
    {
      "resultId": "Res8Ab2Cd4Ef6Gh8Ij1K",
      "name": "（候補の受検者の氏名）",
      "submittedAt": "2025-09-10T02:00:00.000Z",
      "later": false,
      "sameName": true
    }
  ]
}
```

- 返す個人情報は、閲覧範囲の受験の氏名と受験日だけです（電話番号と点数は返さない。K-31 ④）。候補が無ければ `candidates` は `[]`。
- 読み取りは、今回と受検者の 2 回、`loadLongitudinalPair` の最大 3 回（前回の結果・前回の受検者・次の受験の検索）、閲覧範囲の受験の全件（N）、組織の受験のつながりの全件（L）、候補の受検者（K）です（02 §12）。

#### `POST /api/v1/admin/results/{resultId}/longitudinal/link`

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上（今回と相手が見えること） |
| リクエスト | `{ "otherResultId": "Res8Ab2Cd4Ef6Gh8Ij1K" }`（`Content-Type: application/json`。`linkLongitudinalInputSchema = z.strictObject({ otherResultId: docIdSchema })`。`lib/services/schemas/admin-longitudinal.ts`。余分なキーも 422。§2.3 の例外） |
| 処理 | `linkLongitudinalPrevious(ctx, resultId, input)`（`lib/services/longitudinal.ts`）。下記の手順 |
| 監査ログ | `result.longitudinal_link`（`previousResultId` を変えたときだけ。リポジトリの `linkPreviousResult()` が同じトランザクションに積む。§2.6） |
| レスポンス | 200 `AiKindResponse`（`kind: "longitudinal"`。今回（パスの結果）の、組み合わせた後の経年比較の応答。§5.9 の GET と同じ形で、`links` を含む） |

処理手順（11-7 §3.5.3 の 1.1 版。確かめる順）:

1. ルートの `readJson`: `Content-Type` が JSON でなければ 415 `UNSUPPORTED_MEDIA_TYPE`、JSON として読めなければ 400 `INVALID_JSON`、形が違えば 422 `VALIDATION_ERROR`（`details.issues` は道筋と文だけで、送った値は入れない）。
2. `otherResultId` がパスの `resultId` と同じなら 422 `VALIDATION_ERROR`。
3. 今回を `loadVisibleResult` で読む（404 `NOT_FOUND`・`RESULT_NOT_FOUND`）。相手も `loadVisibleResult` で読む（`getResult({ resultId: otherResultId, viewer })` の判定に加えて `assertVisibleToAdmin` で確かめ直す。§5 冒頭の 2・3。閲覧範囲に無ければ 404 `RESULT_NOT_FOUND`）。
4. `loadLongitudinalPair` で、今回が表示制限（状態 1・7）なら 409 `LONGITUDINAL_LINK_CONFLICT`（`reason: "hidden"`）。
5. 送信日時の新しい方を新しい側 N、古い方を古い側 O とする。同じなら 409（`reason: "same_time"`）。
6. `linkPreviousResult({ newerResultId, olderResultId, viewedResultId: 今回, viewer, staleAfterMs: AI_STALE_AFTER_MS, meta })`（02 §8.5。1 トランザクション）。読み取り（書く前にすべて）は、N と O、O を前回とする論理削除されていない結果（Q-M7-1。limit 2。文書名だけ）、N の今の前回（`null` でも O でもないとき。判定に使う 3 項目だけ）。判定はこの順: N・O が閲覧範囲に無い → `RESULT_NOT_FOUND`。今回が N で、N の有効な前回が閲覧者に見えない既存スタッフの受験（手順 4 の確かめの後に前回が変わったとき）→ `hidden`。N の送信日時が O より後でない → `same_time`。N の前回がすでに O → 何もしない（監査ログも書かない）。O を前回とする結果が N のほかにある → `already_linked`。今回が O で、N に有効な前回がある → `has_previous`。N の経年比較の状態が生成中（10 分未満）→ `generating`、生成済み → `completed`。書くもの: N の `previousResultId` と `updatedAt`（N の経年比較の状態が `failed` か滞留した `generating` なら、状態・開始日時・理由も生成前に戻す。最新の分析の ID は書かない）、O の `updatedAt`（同じ O を指そうとする送信・組み合わせを直列にする。I-M7-2）、監査ログ `result.longitudinal_link`（対象は N。`details: { "direction": "older", "replaced": false, "resetState": false }`）。
7. 応答: `getAiState(ctx, 今回, "longitudinal")`（§5.9）。`result.view` などは足さない（今回が滞留した生成中なら、`getAiState` が `failed`（`timeout`）に戻して `result.ai_generate` を 1 件書く）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 400 | `INVALID_JSON` | 本文を JSON として読めない |
| 404 | `NOT_FOUND` | パスの `resultId` が文書 ID の形でない |
| 404 | `RESULT_NOT_FOUND` | 今回か相手が閲覧範囲に無い（他組織・論理削除済み・オーナー以外に対する既存スタッフの受験） |
| 409 | `LONGITUDINAL_LINK_CONFLICT` | `details.reason` が `hidden`・`same_time`・`already_linked`・`has_previous`・`generating`・`completed` のどれか（§2.4） |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | `Content-Type` が JSON でない（本文が無いときを含む） |
| 422 | `VALIDATION_ERROR` | 本文の形が違う（`otherResultId` が無い・文書 ID の形でない・余分なキー）、`otherResultId` がパスと同じ |
| 503 | `SERVICE_UNAVAILABLE` | Firestore の一時的な失敗（トランザクションの再試行の上限を含む） |

- `direction` は、今回から見て選んだ候補が古ければ `older`、新しければ `newer`。`replaced` は N に前の値があったか（指す先が論理削除済みでも真）。`resetState` は経年比較の状態を生成前に戻したか。`details` に氏名・電話番号・ほかの受験の ID を入れません（11-7 §3.7）。
- 同じ受験に 2 人が同時に別の組み合わせを決めると、トランザクションの直列化で後の方が `already_linked`（または `has_previous`）になります。
- 画面での扱い（拒まれたときの文と候補の読み直し、時間がかかっているときの文）は 11-7 §2.10.4 です。組み合わせが成功しても、画面は結果詳細を読み直さず、この応答で経年比較のタブを置き換えます。
- 組み合わせで変わった `previousResultId` は、回答一覧のまとめ・組織内分類・比較の母集団にも効きます（つながりで同じ人の受験を数えるため。11 総論 5.4 の 1.12 版）。

### 5.15 類似分析 `GET /api/v1/admin/results/{resultId}/similarity`

2.16 版（M7 の PR-7.14）で足しました。11-5 §2.3.2（比べる相手の選び方）と §3.3 が正で、本書はその要約です。結果詳細の「類似分析」のポップアップ（06 §3.5.12）が、開くたびに 1 回呼びます。閲覧者の閲覧範囲の中から、本人と 16 尺度の値が近い人を最大 10 人返します（10 K-34）。**保存せず、呼び出しごとに計算** します。§5.13 は、11-8 のお知らせの既読の API（PR-7.16）のために空けたままです（2.17 版: PR-7.16 で §5.13 を足した）。

| 項目 | 内容 |
|---|---|
| 認可 | admin 以上（本人の結果が見えること。オーナー以外は既存スタッフの結果を開けない） |
| クエリ | なし（表示する人数や段階の境目は画面だけで使い、変えても API を呼び直さない） |
| 処理 | `getSimilarity(ctx, resultId, now?)`（`lib/services/similarity.ts`。`now` は応答の `computedAt` の時刻で、テストのため。ルートは渡さない）。下記の手順 |
| 監査ログ | `result.similarity`（`targetCollection: "results"`、`targetId` は本人の結果 ID、`details: { "candidateCount": 42, "returnedCount": 10 }`。`candidateCount` は下の手順 4 で残った人数、`returnedCount` は応答の人数。閲覧系として単独で追記し、相手が 0 人のときも書く。§2.6） |
| レスポンス | 200 `SimilarityDto`（§8.2） |

処理手順（11-5 §3.3）:

1. `loadVisibleResult(ctx, resultId)` で本人の受験を読む（ID の形が違えば 404 `NOT_FOUND`、閲覧範囲に無ければ 404 `RESULT_NOT_FOUND`）。
2. `getRespondent` で本人の受検者を読む（無ければ 404 `RESULT_NOT_FOUND`）。
3. `listResultsForSimilarity({ viewer: ctx })`（02 §8.5。Q3 / Q4）で、閲覧範囲の受験を全件、6 項目に射影して読む。「集計から除外」した受験も読む（同じ人の受験をまとめるのに要る）。
4. `rankSimilarCandidates`（`lib/services/similarity-candidates.ts`。純関数）で相手を並べる。同じ人の受験を 1 行にまとめ（`buildPersonRows`）、本人の受験を含む行を除き、残りの行の代表の受験から、「集計から除外」されたもの（10 K-45）・採点の版が今の版でないもの・16 尺度がすべて 0 のものを除いて、本人との距離（03 §7.8）の小さい順に並べる。同じ距離は、送信日時の新しい順、それも同じなら結果 ID の昇順。本人の受験の除外・採点の版は見ない。
5. 近い順に 10 人分の受検者を `getRespondentsByIds` で読んで氏名を入れる。受検者の文書が無い・組織が違う・論理削除済みの人と、オーナー以外のときに受検者の側の区分が既存スタッフの人（§5 冒頭の 3）は飛ばし、10 人になるか相手が尽きるまで次の人を読む。飛ばした 1 人につき `logger.warn("similarity.respondent_missing", { requestId, resultId })` を 1 件出す（`resultId` は本人。相手の ID と氏名は出さない）。通常は起きない。
6. 監査ログを書く。
7. 応答する。

レスポンス（200。値は架空の例。16 尺度の値と距離は、11-5 §3.3 の例と同じ）:

```json
{
  "resultId": "Res4Lm6Np8Qr1St3Uv5W",
  "subject": {
    "name": "（本人の氏名）",
    "traits": {
      "cooperativeness": 11.5, "adaptability": 16.5, "deliberateness": 9.5, "humility": 9,
      "reflectiveness": 11.5, "rule_compliance": 9.5, "persistence": 13, "emotionality": 23.5,
      "sensitivity": 15.5, "self_esteem": 17.5, "innovativeness": 17.5, "activeness": 10,
      "positiveness": 15, "leadership": 17.5, "creativity": 21.5, "communication": 17.5
    }
  },
  "candidates": [
    {
      "resultId": "Res8Ab2Cd4Ef6Gh8Ij1K",
      "name": "（相手の氏名）",
      "traits": {
        "cooperativeness": 6.5, "adaptability": 18.5, "deliberateness": 4.5, "humility": 6,
        "reflectiveness": 8.5, "rule_compliance": 11.5, "persistence": 13, "emotionality": 19,
        "sensitivity": 17.5, "self_esteem": 22, "innovativeness": 21, "activeness": 9,
        "positiveness": 19, "leadership": 17.5, "creativity": 21.5, "communication": 17
      },
      "distance": 12.24744871391589
    }
  ],
  "computedAt": "2026-12-23T02:10:00.000Z"
}
```

- `candidates` は距離の小さい順で最大 10 人です。比べる相手がいなければ `[]` を 200 で返します（エラーにしない）。
- ほかの人について返すのは、この最大 10 人の結果 ID・氏名・16 尺度の値・距離の 4 項目だけです。電話番号・受検者 ID・受験日・除外の値と、11 人目からの人の値は返しません（10 K-31 ④）。
- 距離は丸めずに返します。類似度（%）は返さず、画面が `similarityPercent(distance)`（03 §7.8）で求めます。
- 性能: 閲覧範囲の受験を 1 クエリで全件読み、相手の受検者は 10 人分をまとめて 1 回で読みます（読み取りの回数は 02 §12）。件数が増えた場合の見直しは §5.3 と同じ 5,000 件を目安にします。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 401・403 | `UNAUTHENTICATED`・`ADMIN_NOT_REGISTERED`・`ADMIN_SUSPENDED` | `requireAdmin` 共通（§5.1） |
| 404 | `NOT_FOUND` | パスの `resultId` が文書 ID の形でない |
| 404 | `RESULT_NOT_FOUND` | 本人の結果が閲覧範囲に無い（他組織・論理削除済み・オーナー以外に対する既存スタッフの結果）、本人の受検者が無い |
| 500 | `INTERNAL_ERROR` | 閲覧範囲の受験の中に、16 尺度の値が欠けているか数でない文書がある（mapper の例外が、予期しない例外として 500 になる。比較計算（§5.5）と同じ。通常は起きない） |
| 503 | `SERVICE_UNAVAILABLE` | Firestore の一時的な失敗 |

## 6. 認証系の Route Handler（`/api/v1` の外）

00 §4.1・§4.2・D-31 の方式を実装します。ブラウザは Firebase Auth クライアント SDK でメール＋パスワード認証を行って ID トークンを得るだけで、認証状態はサーバのセッション Cookie に一本化します（ID トークンをブラウザに保存しない。発行後にクライアント SDK は `signOut()` する）。

### 6.1 `POST /auth/session`（ログイン: ID トークン → セッション Cookie）

| 項目 | 内容 |
|---|---|
| 認可 | なし（ID トークンの検証そのものが認証）。レート制限は Vercel Firewall（IP あたり 1 分 10 件を推奨。§2.8） |
| リクエスト | `{ "idToken": "…" }`（`application/json`。ブラウザで `signInWithEmailAndPassword` → `getIdToken()` で得た値） |
| 処理 | (1) `verifyIdToken(idToken, true)`（失効チェックあり。無効化ユーザーはここで拒否されることを期待。実装時確認）。失敗は 401 `ID_TOKEN_INVALID`。(2) `auth_time` が現在から **5 分以内** であることを確認する（古い ID トークンの再利用による Cookie 発行を防ぐ。Firebase の推奨手順。`createSessionCookie` 自体が同じ制約を持つかは実装時確認）。超えていれば 401 `ID_TOKEN_INVALID`。(3) `createSessionCookie(idToken, { expiresIn: SESSION_COOKIE_MAX_AGE_MS })`（7 日。D04-53。(1)〜(3) は `createAdminSessionCookie(idToken)`（02 §9.11）にまとめる）。(4) `Set-Cookie`（`sessionCookieOptions`。HttpOnly、Secure、SameSite=Lax、Path=/、`Max-Age` = 7 日）を付けて 200 |
| クレーム・`adminUsers` の検証 | **行わない**（設計判断 D04-54）。有効な ID トークンであれば Cookie を発行し、停止中・未所属・クレーム不正の判定は遷移先の `requireAdmin()`（§2.5.1）に委ねる。理由: 06 §3.1 の画面が「ID トークンが有効なら 200」を前提にしており（06 §8.2 の依頼 (2)）、E-01（利用不可）の表示を 1 箇所（Server Component）に集約できる。Cookie を持つが管理 API を使えない利用者が生じるが、その Cookie で読める情報は無い（全 API が `requireAdmin` を通る） |
| 監査ログ | なし（`admin.login` は `POST /api/v1/admin/me/login-events`。§5.1 D04-24 改） |

レスポンス（200）:

```json
{ "expiresAt": "2026-09-24T01:23:45.678Z" }
```

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 400 / 415 / 422 | `INVALID_JSON` / `UNSUPPORTED_MEDIA_TYPE` / `VALIDATION_ERROR` | 本文不正、`idToken` 欠落 |
| 401 | `ID_TOKEN_INVALID` | 検証失敗、期限切れ、失効済み、無効化ユーザー、`auth_time` が 5 分より前 |
| 429 | `RATE_LIMITED` | Firebase Auth の `auth/too-many-requests` |

- 設計判断 D04-53: セッション Cookie の有効期間は **7 日** とし、延長（スライディング）は行いません。Firebase のセッション Cookie は ID トークンからしか作れず、サーバだけでは更新できないためです（`createSessionCookie` の `expiresIn` は 5 分〜14 日。00 §4.1。実装時確認）。7 日経過後は再ログインになります。既存システムのログイン保持期間は未確認（要件定義書 §12）のため、依頼主確認事項とします（§11）。14 日に延ばす場合は定数 1 つの変更で済みます。
- CSRF: `SameSite=Lax` の Cookie と、更新系 API の `Content-Type: application/json` 必須（§2.1。フォーム送信では送れない）で防ぎます。追加の CSRF トークンは設けません。2.15 版で書き足した（前からの作り）: 本文の無い POST（リンクの作り直し・`login-events`・採用向けの AI 解説の生成と、受検者の `start`・`submit`）は `Content-Type` を見ないので、`SameSite=Lax` だけで守っています。守りを足すなら、`Sec-Fetch-Site` を見る形です（11 総論 8.5）。2.17 版（M7 の PR-7.16）: お知らせの既読（§5.13）も本文の無い POST で、同じ扱いです（管理画面の 4 つと受検者の 2 つで、合わせて 6 つ）。この API が書くのは、ログインしている本人のお知らせの既読だけです。
- ID トークンは応答・ログ・Firestore のどこにも保存しません。

zod スキーマ:

```ts
// lib/services/schemas/auth.ts（2.15 版で、コードの今の形に写し直した。acceptInviteInputSchema に password を足した）
import { z } from "zod";
import { passwordSchema, requiredText } from "./common";

export const createSessionInputSchema = z.object({
  idToken: z.string().min(1).max(4096),
});
export type CreateSessionInput = z.infer<typeof createSessionInputSchema>;

export const acceptInviteInputSchema = z.object({
  inviteToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/, { message: "リンクが正しくありません" }),
  name: requiredText(100),
  email: z.email({ message: "メールアドレスの形式が正しくありません" }).max(254),
  password: passwordSchema, // 登録する人が決めるパスワード（11-8 §3.11）
});
export type AcceptInviteInput = z.infer<typeof acceptInviteInputSchema>;

// lib/services/schemas/common.ts（2.15 版で足した。招待のリンクから登録する管理者のパスワード）
export const passwordSchema = z
  .string({ message: "パスワードは 8 文字以上で入力してください" })
  .min(8, { message: "パスワードは 8 文字以上で入力してください" })
  .max(72, { message: "パスワードは 72 文字以内で入力してください" })
  .refine((s) => /[A-Za-z]/.test(s) && /[0-9]/.test(s), {
    message: "パスワードには英字と数字を含めてください",
  });
```

- 2.15 版（M7 の PR-7.13b。11-8 §3.11）: `passwordSchema` は 01 D01-10 の規則（8 文字以上、英字と数字）に、72 文字までの上限を足したものです。長さはコードポイントで数え（zod 4）、前後の空白は除きません。文は画面の判定（`lib/presentation/form-errors.ts` の `passwordProblem`）と同じで、無いとき・文字列でない値にも、zod の英語の文でなく 1 つ目の文を返します。

### 6.2 `DELETE /auth/session`（ログアウト）

| 項目 | 内容 |
|---|---|
| 認可 | セッション Cookie があれば使う。無くても 204 |
| リクエスト | 本文なし |
| 処理 | (1) Cookie があれば `verifySessionCookie(cookie)`（失効チェックなし。`lib/auth/session-cookie.ts` 内の補助。期限切れ・不正なら手順 2 を飛ばす）で `uid` を得る。(2) `revokeAdminSessions(uid)`（`revokeRefreshTokens`。02 §9.11）。**同じ利用者の他端末のセッション Cookie もすべて失効する**（Firebase の失効は利用者単位。端末ごとの失効はできない。設計判断 D04-53 の補足として 06 の文言に反映）。(3) Cookie を削除する `Set-Cookie`（`Max-Age=0`）を付けて 204。2.15 版: (1) は `verifyAdminSessionCookie(cookie)`（失効の確かめ付き。02 §9.11）で行い、使えるセッションでなければ (2) を飛ばす（端末に残った失効済みの古い Cookie でのログアウトで、その人の今のログインを切らないため）。(1)・(2) が Firebase の障害などで失敗しても、(3) を行って 204 を返す（2.14 版までは 500 などの失敗になり、Cookie も残った）。その失敗は、ログ `session.revoke_failed`（error。要求 ID と、エラーの名前・コードだけ）に残す |
| 監査ログ | なし（要件定義書 §9 のアクセスログはログインと閲覧を対象とする。ログアウトの記録は要件に無い） |

- 失効チェック（`verifySessionCookie(cookie, true)`）は `tokensValidAfterTime` を Auth に問い合わせるため、`requireAdmin` 側で毎回行う設計です（§2.5.1）。`revokeRefreshTokens` 直後にその利用者の Cookie が全 API で 401 になることを結合テストで確認します（08）。2.15 版: ログアウトの (1) も、同じ確かめを使います。
- 2.15 版で書き足した（前からの作り）: 要求がサーバに届かなかったとき（通信の失敗）は、Cookie が残ります。2.19 版（管理画面の小さな直し。PR #44。10 K-61）: 上の処理が動かなかったとき（関数の打ち切りや、Vercel の Firewall・ゲートウェイの応答。204 でない応答）も同じです。画面の「ログアウト」は、204 のときだけログイン画面へ移り、通信の失敗と、ほかの応答では、移らずに通知で知らせて、もう一度押せるようにします（06 §3.7、11-8 §2.9.9）。もう一度送って届けば、Cookie は消えます。新しいパスワードを決めたあとの `DELETE`（§6.4）だけは、失敗してもログイン画面へ移ります（パスワードは、もう変わっているため。11-8 §2.13.3）。2.18 版までは、応答にかかわらずログイン画面を開いていたので、残った Cookie でサーバが `/admin` へ移し、知らせも出ませんでした。この API の形（要求・応答・処理）は変えていません。

### 6.3 `POST /auth/invite`（管理者追加）

公開サインアップは行いません（00 §4.2「Firebase Auth のクライアント側 `createUserWithEmailAndPassword` は使わず、有効化もしない」。01 がコンソールで自己登録を無効化）。招待トークンを検証したサーバが Admin SDK でユーザーを作ります。

| 項目 | 内容 |
|---|---|
| 認可 | なし（招待トークンの知識のみ）。レート制限は Vercel Firewall（IP あたり 1 分 5 件を推奨。運用文書へ） |
| リクエスト | `{ "inviteToken": "…", "name": "山田 次郎", "email": "…" }`。**2.0 版で `password` を外した**（06 D06-30 に合わせる。パスワードは再設定メールで本人が設定する）。2.15 版（11-8 §3.11、10 K-39 Q-22）: `password`（登録する人が決める。8〜72 文字、英字と数字）を足した: `{ "inviteToken": "…", "name": "山田 次郎", "email": "…", "password": "…" }` |
| 処理 | 下記の手順 |
| 監査ログ | `admin.signup` を **`adminUsers` 文書の作成と同じバッチ** で書く（`organizationId` = 照合した組織、`actorKind: "admin"`、`actorUid` = `createUser` が返した `uid`（= `adminUsers` の文書 ID。00 D-22）、`actorRole: "admin"`、`targetCollection: "adminUsers"`、`targetId` = 同じ uid、`details: {}`、`ipAddress` / `userAgent` はこの登録リクエストのもの）。設計判断 D04-36 改（2.0 版）: 1.x 版の「サービスロールで書く」を「Admin SDK でバッチに積む」に読み替え。`login-events` では書かない。2.15 版で実物に直した: `adminUsers` の文書とは同じバッチではなく、文書を作ったあとに別の書き込みで書く（§2.6）。`details` は `{ "role": "admin" }` |

処理手順（`lib/services/invite-acceptance.ts` の `acceptInvite`）:

1. `hashInviteToken(inviteToken)`（`lib/auth/invite-token.ts`。02 §9.10）を計算し、`findOrganizationByInviteTokenHash(hash)`（`organizations-repository.ts`。02 §8.3。`inviteTokenHash == hash` かつ `deletedAt == null` で 1 件。02 Q9）で組織を得る。無ければ 404 `INVITE_TOKEN_INVALID`。比較は `timingSafeEqual` で行う（クエリの等価条件で引くため実質不要だが、取得後の再照合で徹底する）。
2. `createAdminAccount({ email, displayName: name, organizationId, role: "admin", actorKind: "admin" })`（`lib/auth/admin-accounts.ts`。02 §9.7、§9.9。2.15 版: 入力の `password` も渡す）を呼ぶ。内部で次を順に行う（各手順は冪等）:
   1. Admin SDK `createUser({ email, displayName: name, emailVerified: true, password: <32 バイトの乱数> })`。パスワードは本人に渡さず、応答・ログにも残さない（メール＋パスワードのプロバイダを持たせるための値。02 D02-39。実装時確認: パスワード無しで作成したユーザーに `sendPasswordResetEmail` が使えるなら乱数パスワードは不要）。`auth/invalid-email` は 422。2.15 版（11-8 §3.11）: `password` は入力の値、`emailVerified` は `false`（メールの持ち主を確かめていないため）にした。乱数（必ず英字と数字が入る形。02 §9.6）と `true` で作るのは、パスワードを渡さない運用のスクリプト（`scripts/create-owner`）だけ。
   2. `setCustomUserClaims(uid, { organizationId, role: "admin" })`（00 §5）。
   3. `createAdminUser({ uid, organizationId, role: "admin", displayName: name })`（`admin-users-repository.ts`。02 §8.3。`isSuspended: false`・`deletedAt: null` はリポジトリが書く）。
   4. `auditLogs` に `admin.signup`（`actorKind: "admin"`、`actorUid: uid`。§2.6）。
3. `createUser` が `auth/email-already-exists` を返した場合（02 D02-40）: `getUserByEmail(email)` で `uid` を引き、**クレームが未設定かつ `adminUsers` 文書が無いユーザーに限り** 手順 2 の 2〜4 を再実行して完了させる（前回の途中失敗の回復）。クレームまたは文書が既にあれば 409 `EMAIL_ALREADY_REGISTERED`。2.15 版: 回復のときは、先に Firebase Auth の `displayName` と `password` を今の入力の値にしてから（`updateAdminAuthUser`）、2〜4 を実行する。登録済みの利用者を確かめること（`getUserByEmail`）が、「登録が無い」のほかの理由で失敗したときは、409 にせず、その失敗を返す。
4. 手順 2 の 2〜4 が失敗した場合は 500 `INTERNAL_ERROR` を返し、失敗した `uid` をサーバログに記録する（メールアドレスは出さない）。Auth ユーザーの削除による補償は行わない（2.0 版の `deleteUser` を取り下げ。02 D02-40: 同じメールアドレスでの再要求が手順 3 で回復するため、手作業の修復もロールバックも不要）。2.15 版で実物に直した: 状態は失敗の種類で変わる（混雑は 429、一時的に使えないときは 503、対応表に無いものは 500。§2.4）。ログは、初めの作成の失敗が `invite.create_failed`（組織 ID とエラーの名前・コード。uid は無い）、回復の失敗が `invite.complete_failed`（uid とエラーの名前・コード）。手順 3 の、登録済みの利用者を確かめるときの失敗では、この 2 つは出ず、共通の `request.error` だけ。カスタムクレームだけが付いて止まった人は、再要求しても 409 のままで、回復しない（前からの作り。11 総論 8.5）。
5. 200 を返す。**パスワード再設定メールは送らない**（下記）。ブラウザはその後 `sendPasswordResetEmail(auth, email)` を呼び、案内文（06 T-35）を表示する。2.15 版: 再設定のメールは画面も送らない。画面は、入力のメールアドレスとパスワードで続けてログインし、管理画面へ入る（§6.4、11-8 §2.12.3）。

レスポンス（200）:

```json
{ "email": "（登録したメールアドレス）", "nextUrl": "/admin" }
```

2.15 版: `organizationName` をやめ、`nextUrl` を登録のあとの行き先の `/admin` にしました（2.14 版までは `{ "organizationName", "email", "nextUrl": "/admin/login" }`）。

エラー:

| HTTP | code | 条件 |
|---:|---|---|
| 404 | `INVITE_TOKEN_INVALID` | ハッシュが一致する組織が無い、組織が論理削除済み |
| 409 | `EMAIL_ALREADY_REGISTERED` | 同じメールアドレスの Firebase Auth ユーザーが存在し、クレームまたは `adminUsers` 文書を既に持つ（途中失敗の回復対象でない） |
| 422 | `VALIDATION_ERROR` | 形式不正（トークンは base64url 43 文字、氏名 1〜100 文字、メールアドレス形式）。2.15 版: パスワード（8〜72 文字、英字と数字）も |
| 500 | `INTERNAL_ERROR` | クレーム付与・`adminUsers` 作成の失敗（同じメールアドレスで再要求すれば回復する。02 D02-40）。2.15 版: 利用者の作成の失敗も。カスタムクレームだけが付いて止まったときは、再要求しても 409（手順 4） |
| 429 / 503 | `RATE_LIMITED` / `SERVICE_UNAVAILABLE` | Firebase の混雑・一時的な失敗（§2.4。2.15 版で、実物に合わせて足した） |

- 設計判断 D04-37 改（2.1 版で 02 に統一）: `emailVerified` は `true` で作成します（02 §9.6・§9.7、01 §5.7。2.15 版で節の番号を直した）。メールアドレスの実在確認は、パスワード再設定メールのリンクを開けた人だけがパスワードを持てることで兼ねるため、`emailVerified` の値は認可に使いません（06 D06-30 の (3)）。招待リンクの所持が組織との関係を示す点は 1.x 版と同じです。2.15 版（11-8 §3.11）: 登録する人がパスワードを決め、再設定のメールを通らなくなったので、招待のリンクからの登録は `emailVerified: false` で作ります。`true` で作るのは運用のスクリプトだけです。認可に使わないことは変わりません。
- 設計判断 D04-58: **パスワード再設定メールの送信はブラウザの Firebase Auth クライアント SDK（`sendPasswordResetEmail`）で行い、サーバ API は設けません**（招待受理後の初期設定、および S-01「パスワードを忘れた方」の両方）。理由: (1) サーバから送る方式（Admin SDK `generatePasswordResetLink` + 自前送信）は SMTP やメール配信サービスを構成に追加する必要があり、決定事項 1 の構成に含まれない、(2) Firebase の既定のメール配信（テンプレート・送信元は Firebase コンソールで設定。01）をそのまま使えるのはクライアント SDK 経由だけである、(3) 存在しないメールアドレスへの送信要求は `auth/user-not-found` になるが、画面は成功と同じ表示にすることで存在の有無を漏らさない（06 §3.3）。実装時確認: (a) Admin SDK で作成した直後のユーザーに対して `sendPasswordResetEmail` が成功すること、(b) メールのアクション URL を `/admin/password-reset?mode=resetPassword&oobCode=…` に向けられること（06 §3.3 の実装時確認と同じ）。(a) が成立しない場合の代替は、`POST /auth/invite` の応答前にサーバで `generatePasswordResetLink(email)` を生成し **メール送信だけをブラウザに委ねない別手段**（依頼主が用意するメール配信）で送ることになり、01 の構成変更を伴うため、そのときに改めて設計します。2.15 版: 招待の受理のあとには送らなくなり、画面が送るのは、ログイン画面の「パスワードを忘れた方はこちら」と、アカウント画面の「パスワードを変更」です（どちらも同じポップアップ。11-8 §2.13.1）。(b) は、本番では成立しませんでした（2026-12-29。コンソールに断られて変えられない。01 §5.3、11-8 §2.13.2）。メールのリンクは Firebase の画面で開き、新しいパスワードはそこで決めます（10 K-62）。アプリの画面（`/admin/password-reset`）は残してあり、変えられるようになったら、コードを変えずに使えます。
- 招待経由で作られた管理者の初回ログインは、再設定メールでパスワードを設定 → `confirmPasswordReset` → `signInWithEmailAndPassword` → `POST /auth/session` → `POST /api/v1/admin/me/login-events` の順です（06 §3.3）。2.15 版: 登録のあとは、画面が入力のメールアドレスとパスワードでそのままログインします（`signInWithEmailAndPassword` → `POST /auth/session` → `POST /api/v1/admin/me/login-events` → `/admin`）。このログインだけが失敗したときは `/admin/login` へ移ります（11-8 §2.12.3）。

### 6.4 ブラウザの Firebase Auth クライアント SDK で行う操作（API を置かないもの）

| 操作 | 実装（06 分冊の画面。`lib/firebase/client.ts` の `auth`） | 備考 |
|---|---|---|
| ログイン | `signInWithEmailAndPassword(auth, email, password)` → `getIdToken()` → `POST /auth/session` → `signOut(auth)` → `POST /api/v1/admin/me/login-events` → `/admin` へ | 失敗文言は 06。`auth/user-disabled` も他の失敗と同じ文言（06 §3.1）。2.15 版: 登録のあとのログインも同じ手順（§6.3） |
| ログアウト | `DELETE /auth/session` → `/admin/login` へ | クライアント SDK は呼ばない（ログイン後に状態を残していないため）。2.19 版: 移るのは 204 のときだけ（§6.2） |
| パスワード再設定メール | `sendPasswordResetEmail(auth, email)`（D04-58）。メールのリンク先は Firebase コンソールのテンプレート設定（01）で `/admin/password-reset` に向ける。ブラウザ側で URL を組み立てない（01 の方針）。2.15 版（10 K-62）: `sendPasswordResetEmail(auth, email, { url })`。`url` は戻り先のログイン画面（`/admin/login`。クエリなし）で、ブラウザで `window.location.origin` から作る（01 §4.2）。戻り先を断られたとき（`auth/unauthorized-continue-uri`・`auth/invalid-continue-uri`）だけ、戻り先なしで 1 回だけ送り直す（`lib/utils/admin-auth.ts` の `requestPasswordReset`。11-8 §2.13.2） | Firebase の組み込みレート制限。Preview 環境ではアクション URL を固定できない（06 §3.3 の実装時確認）。2.15 版: ログイン画面とアカウント画面が、同じポップアップから送る（11-8 §2.13.1）。今の本番では、アクション URL を変えられず、リンクは Firebase の画面で開く（01 §5.3） |
| 再設定コードの検証とパスワード設定 | `/admin/password-reset?mode=resetPassword&oobCode=…` で `verifyPasswordResetCode(auth, oobCode)` → `confirmPasswordReset(auth, oobCode, newPassword)` → 上記ログインの手順 | 1.x 版の `/auth/callback` と `updateUser({ password })` を置き換え。2.15 版: 自動ログインはやめた。`confirmPasswordReset` のあと `DELETE /auth/session` でこのブラウザのセッションを終わらせ、`/admin/login?reset=1` へ移る（11-8 §2.13.3）。今の本番のメールからは、この画面は開かれない（残してある。10 K-62）。Firebase の画面で決めたあとは、画面のボタンで、戻り先の `/admin/login` へ戻る見込み（公式の説明による。公開のあとに確かめる。08 §8.2 の PR-7.13b の 6）。2.19 版: アプリの画面で決めたあとの `DELETE` は、どの形で失敗しても、ログイン画面へ移る（§6.2） |
| 現在のパスワードによる再認証 | `signInWithEmailAndPassword(auth, email, currentPassword)` → `getIdToken()` → `signOut(auth)` → `PATCH /api/v1/admin/me` の `reauthIdToken` | §5.1 D04-47 改。2.15 版: メールアドレスを変えるときだけ |

- 00 §4.2「認証は `/api/v1` 配下に置かない」に従います。
- `lib/firebase/client.ts` では Firestore を初期化しません（00 §2.5）。ブラウザから Firestore に触れる経路は存在せず、ルールも全拒否です（00 D-28）。

## 7. 長時間処理の扱い（AI 解説・PDF）

Vercel の Node.js Function は `maxDuration` を超えると打ち切られます（01）。本書は **同期方式** を基本とし、打ち切られても状態が壊れないように設計します。

### 7.1 AI 解説

| 観点 | 設計 |
|---|---|
| 方式 | 同期（POST が生成完了まで待つ）。`maxDuration = 300`。既存も「AI解説を表示」ボタン押下から表示までを 1 操作としていた（要件定義書 §6.2 A-09） |
| 打ち切り対策 | 生成開始時に、その種類の状態を `generating` にして開始日時を保存しておき（採用向けは `aiGenerationStartedAt`）、打ち切られて `generating` のまま残った種類は、次の POST/GET が 10 分経過で `failed` に戻す（§5.9 手順 6）。ブラウザは 502 やタイムアウト（ネットワーク切断）を受けたら GET で状態を確認する（06） |
| provider 側のタイムアウト | `AiProvider.generate()` に 240 秒の AbortSignal を渡す（設計判断 D04-38: `maxDuration` 300 の内側で自前のタイムアウトを先に発火させ、`failed` への遷移と応答を確実に行う）。07 分冊の provider 実装は `signal` を受け取る |
| 二重起動 | Firestore のトランザクション（§5.9 手順 7）の楽観ロックに依存する（D04-59）。Vercel の同時実行では同一結果・同じ種類に対する 2 本目が必ず 409 になる |
| 非同期化への切替 | 07 分冊が非同期（例: `waitUntil` や外部キュー）を選ぶ場合、POST は 202 `{ "status": "generating", "startedAt": "…" }` を返し、GET をポーリングに使う。応答の形は本書のまま。切替の判断基準: 実測の生成時間の中央値が 60 秒を超える場合 |
| コスト上限 | Anthropic Console の利用上限（01 D01-15）。日次上限は 2.9 版で廃止した（K-25。§2.8） |

`AiProvider` への引き渡し（07 との境界）:

```ts
// lib/services/ai-analysis.ts が呼ぶ 07 の関数（契約）
import type { AiAnalysisInput, AiProvider } from "@/lib/ai/types";

export interface GenerateOptions {
  readonly model: string;          // AI_MODEL
  readonly promptVersion: string;  // 種類の版（採用向けは AI_PROMPT_VERSION。11-6 §3.8）
  readonly signal: AbortSignal;    // 240 秒
}
export function getAiProvider(): AiProvider;  // AI_PROVIDER に応じた実装（anthropic / stub。00 §3.2、07 §5.4）
// AiProvider.generate(kind, input, options): Promise<AiGenerateResult<kind>>（2.9 版。種類ごとの入力・出力は 00 §3.6、11-6 §3.7.3）
export function buildAiAnalysisInput(args: { respondentName: string; occupationCode: number; score: ScoreResult }): AiAnalysisInput;
```

- 2.9 版（11-6 §3.7.1・§3.7.3）: `AiProvider.generate` は種類 `kind`（`AiAnalysisKind`）を受け、出力の上限 `max_tokens` は `AI_MAX_TOKENS[kind]`（採用向け 16000・育成・定着 16000・経年比較 32000。K-25）。版の種類が `kind` と違えば `config_error`（API を呼ばない）。PR-7.9 では、provider・スタブとも採用向けだけを生成し、育成・定着（PR-7.10）と経年比較（PR-7.11b）は `config_error`（サービスは有効でない種類を 503 `AI_KIND_DISABLED` で先に止めるので、provider までは来ない）。
- 2.10 版（11-6 §3.7.3 の 1.2 版）: provider・スタブとも育成・定着を生成する（出力は `TrainingAiOutput`。経年比較は PR-7.11b まで `config_error`）。版の種類の確かめ（`training` に `recruitment-v2` など）は今のまま `config_error`。
- 2.12 版（11-6 §3.7.3 の 1.4 版）: provider・スタブとも経年比較を生成する（入力は `LongitudinalAiInput`（`{ userText }`。§5.9 の 2.12 版の注記）、出力は `LongitudinalAiOutput`（11-6 §2.8.3）、`max_tokens` は 32000）。経年比較の版とスキーマが無いための `config_error` は無くなった（版の種類の確かめの `config_error` は今のまま）。経年比較の版は `promptVersionOf("longitudinal")`（`AI_LONGITUDINAL_PROMPT_VERSION`）。応答の `output` の検証は種類のスキーマで行う（経年比較は 11-6 §2.8.3 の `LongitudinalAiOutputSchema`。付録D §7.3）。

- `AiAnalysisInput.occupationLabel` は `lib/masters/occupations.ts` の表示名（例: `アイリスト`、`ネイリスト`）です（00 §1.10、10 K-19）。
- 応答の `output` は `zod` で付録D §2 のスキーマに検証済みのもの（07）。検証に失敗した生テキストは `aiAnalyses` に保存せず（成功時のみ文書を作成。07 §4.6）、`aiGenerationError = "invalid_json"` にします。

### 7.2 PDF

| 観点 | 設計 |
|---|---|
| 方式 | 同期（GET がバイト列を返す）。`maxDuration = 120` |
| 印刷用ページの認可 | 01 の推奨を採用（設計判断 D04-39）。GET の処理中に **PDF 印刷トークン** を発行し、Chromium が `GET /admin/results/{resultId}/print?mode=…&scope=…&teamCode=…&token=…` を取得する（クエリの並びは 07 §9.4 の `buildPrintUrl` が正）。印刷用ページはトークンだけで認可し、管理者のセッション Cookie を要求しない。そのため **`middleware.ts` の未認証遮断から `/admin/results/{resultId}/print` を除外** する（§8.5、設計判断 D04-41。07 §9.4 の除外パスと一致）。除外しないと Chromium のアクセスが `/admin/login` へ 302 され PDF が生成できない。2.13 版: 印刷用ページの URL は今のまま（`mode`・`scope`・`teamCode`・`token`）で、画面の状態は載せない（トークンの `view`。11-5 §3.5） |
| トークンの実体 | HMAC-SHA256 署名付きの短命トークン（Firestore に保存しない）。ペイロード: `resultId`、`organizationId`、`adminUid`（1.x 版の `adminUserId`。値は uid）、`role`（クレームの役割。印刷用ページでの幹部可視性の再検証に使う）、`mode`、`scope`、`exp`（発行から 120 秒）。鍵は Firebase のサービスアカウント鍵から派生させず、専用の環境変数 `PDF_TOKEN_SECRET`（32 バイト以上）を使う（§11 D04-40。00 §3.2 に掲載済み）。2.13 版（M7 の PR-7.12。11-5 §3.5）: ペイロードに画面の状態 `view`（`encodeResultViewState(view).toString()` の文字。既定だけなら空の文字。1024 文字まで。必須）を足した。印刷用ページは画面の状態をトークンの `view` からだけ読む（クエリに載せない。改ざんできない） |
| トークン検証の失敗 | `verifyPdfToken` は署名不一致・期限切れ・ペイロード不正のいずれも 404 `NOT_FOUND` 相当として扱い、印刷用ページは `notFound()` を返す（トークンの有無で結果の存在を推測させない。D04-07 と同じ考え方）。印刷用ページのパスの `{resultId}` とトークンの `resultId` が一致しない場合も同じ。2.13 版: 検証のスキーマは今のまま余分なキーを許さない形で、`view` の無い前の形のトークンと、`view` が文字でないトークンも 404 |
| 印刷用ページのデータ取得 | 印刷用ページ（Server Component）はトークンを検証後、07 の `lib/services/print-data.ts` が **Admin SDK** で `results` / `respondents` / `aiAnalyses` / `fetchPopulation()` を取得する（07 §9.4）。取得前に、トークンの `organizationId` と文書の `organizationId` の一致、トークンの `role` による幹部可視性（`kind == "executive"` なら owner／super_admin のみ）を **コードで再検証** する（管理者 API の `assertVisibleToAdmin` と同じ判定関数を、`AdminContext` の代わりにトークンのペイロードから作った文脈で呼ぶ）。Admin SDK はセキュリティルールの対象外のため、この再検証を省くと他組織の結果も読めてしまう（07 §9.4 の注意と同じ）。2.13 版（M7 の PR-7.12。11-5 §3.6、11-6 §3.7.8 の 1.5 版）: `loadPrintData()` が、トークンの検証と一致の確かめ → `getResult`（トークンの `{ adminUid, organizationId, role }` を `Viewer` にしたリポジトリの可視性判定。上の再検証は、リポジトリの関数が同じ規則で行う。07 §9.4）→ `loadResultDetailBase`（受検者を閲覧範囲で読む、監査ログを書かない結果詳細の取得。§8.3）→ 全画面の PDF なら `loadPrintAiArea(source, viewState, { now, requestId: null })`（表示中のタブの種類だけを `buildAiKind(…, { forPrint: true })` で読む）→ トークンの `scope` があれば `computeComparison`（409 `POPULATION_EMPTY` は 0 人の状態）の順に読む。非表示の PDF は `aiAnalyses` を読まない |
| 監査ログ | `result.pdf_export` は GET 側で 1 件。印刷用ページ側では書かない（同一操作の二重記録を避ける） |
| 生成失敗 | Chromium の起動失敗・タイムアウトは 500 `PDF_GENERATION_FAILED`。再試行は利用者操作に委ねる |

```ts
// lib/auth/pdf-token.ts
export interface PdfTokenPayload {
  readonly resultId: string;
  readonly organizationId: string;
  readonly adminUid: string;               // Firebase Auth の uid（2.0 版で adminUserId から改名）
  readonly role: AdminRole;                // クレームの role（印刷用ページでの幹部可視性の再検証用。2.0 版で追加）
  readonly mode: "full" | "restricted";
  readonly scope: ComparisonScope | null;
  readonly view: string;                   // 2.13 版。画面の状態（encodeResultViewState(view).toString()。既定だけなら ""。1024 文字まで。11-5 §3.5）
  readonly exp: number; // Unix 秒
}
export function issuePdfToken(payload: Omit<PdfTokenPayload, "exp">, now: Date): string;            // base64url(json).base64url(hmac)
export function verifyPdfToken(token: string, now: Date): PdfTokenPayload;                             // 失敗時は ApiError(404, NOT_FOUND)
```

## 8. `lib/services/` の設計

### 8.1 ファイル構成

```text
lib/services/
├── http.ts                      # handle / readJson / json / requestMeta（§2.10）
├── errors.ts                    # ApiError / ApiErrorCode（§2.4）
├── firebase-errors.ts           # translateFirebaseError（§2.4 の対応表。2.0 版で rpc-errors.ts を置き換え）
├── audit.ts                     # writeAuditLog / enqueueAuditLog（§2.6。02 の appendAuditLog / addAuditLogToBatch を呼ぶ）
├── visibility.ts                # assertVisibleToAdmin（認可 3 段階の (3) と幹部可視性。§5 冒頭。2.0 版で追加）
├── rate-limit.ts                # 受検者登録のレート制限（§2.8。count() 集計。AI の日次上限は 2.9 版で消した）
├── schemas/                     # zod スキーマ（§2.3、各 API）
│   ├── common.ts                # 共通スキーマ（§2.3）。2.15 版: passwordSchema（§6.1）
│   ├── respondent.ts
│   ├── admin-account.ts
│   ├── admin-respondents.ts
│   ├── admin-results.ts         # trainingAiRequestSchema（§5.9。2.10 版。経年比較の本文は PR-7.11b）・longitudinalAiRequestSchema（§5.9。2.12 版）・readPdfQuery（PDF の要求のクエリ。§5.10。2.13 版）
│   ├── admin-longitudinal.ts    # linkLongitudinalInputSchema（§5.14。z.strictObject。2.11 版）
│   └── auth.ts                  # createSessionInputSchema / acceptInviteInputSchema（§6）
├── organization-lookup.ts       # getOrganizationForAssessment（§4.1）
├── respondent-registration.ts   # registerRespondent（§4.2）
├── session-progress.ts          # getSessionProgress / startSession（§4.3）
├── answer-saving.ts             # saveAnswers（§4.4）
├── submission.ts                # submitSession（§4.5）
├── admin-session.ts             # createAdminSession / destroyAdminSession（§6.1、§6.2。2.0 版で追加）
├── admin-account.ts             # getMe / updateMe / recordLoginEvent / rotateInviteToken / listAdminUsers（§5.1、§5.2、§5.11）。2.17 版: getMe・updateMe の応答に pendingAnnouncements を入れる（§5.1）
├── announcements.ts             # isAnnouncementKey / pendingAnnouncements / pendingAnnouncementsFor / dismissAnnouncement（新機能のお知らせ。出すお知らせの決め方と既読。§5.1・§5.13、11-8 §3.14。2.17 版）
├── person-chain.ts              # buildPersonRows / findPersonRow（同じ人の受験を 1 行にまとめる純関数。11-2 §2.2。2.5 版）/ selectCountedHeads（除外した受験を除いて代表を取り出す。11-3 §3.6。2.7 版）
├── organization-people.ts       # listOrganizationPeople（組織内分類と在籍・退職の人。11-3 §2.2。2.7 版）
├── result-list.ts               # listResultRows（§5.3。回答一覧の API と画面の Server Component が使う）
├── result-detail.ts             # getResultDetail（§5.4）。2.13 版: loadResultDetailBase / ResultDetailSource（監査ログを書かない結果詳細の取得。印刷用ページと共用。§8.3、11-5 §3.6 の 1.1 版）
├── comparison.ts                # getComparison（§5.5）
├── similarity.ts                # getSimilarity（§5.15。類似分析。2.16 版）
├── similarity-candidates.ts     # rankSimilarCandidates（類似分析の比べる相手を選んで並べる純関数。11-5 §2.3.2・§3.8。2.16 版）
├── respondent-management.ts     # updatePerson / deleteRespondent（§5.6。2.5 版で updateRespondent を置き換えた）
├── classification.ts            # getClassification(ctx)（§5.7。2.7 版でクエリをやめた）・getEmployment(ctx, now?)（§5.7。2.8 版）
├── usage-log-list.ts            # listUsageLogs(ctx)（§5.8。2.5 版でクエリをやめた）
├── ai-analysis.ts               # generateAi / getAiState / isAiKindEnabled / promptVersionOf（§5.9、07 と共同。2.9 版）。2.12 版: assertLongitudinalPremise（経年比較の生成の前提。11-6 §3.5 の 1.4 版）。2.17 版: isAiKindEnabled / promptVersionOf の中身は下の ai-kind-version.ts に移し、ここから同じ名前で出し直す
├── ai-kind-version.ts           # promptVersionOf / isAiKindEnabled（AI 解説の種類の版と、有効かの判定。環境変数だけを読む。お知らせの announcements.ts は、ここから読む。11-6 §3.7.7。2.17 版）
├── ai-area.ts                   # buildAiArea / visibleTabsOf（結果詳細・AI の API・印刷で共用する AI 解説の領域。11-6 §3.7.7。2.9 版）。2.11 版: buildAiKind / loadLongitudinalPair / isInViewerScope（11-6 §3.7.7 の 1.3 版）。2.12 版: toLongitudinalExamDto / readTrainingAction（11-6 §3.7.7 の 1.4 版）。2.13 版: buildAiKind の options に forPrint（印刷。11-6 §3.7.7 の 1.5 版）
├── longitudinal.ts              # listLongitudinalCandidates / linkLongitudinalPrevious / buildLongitudinalLinks / buildReexamLink / isReexamBandShown / isLongitudinalBusy / isLinkCandidate / selectCandidates（§5.4・§5.14、11-7 §3.5・§3.8。2.11 版）
├── pdf-export.ts                # exportPdf（§5.10、07 と共同）。2.13 版: 入力に画面の状態 view、ファイル名は lib/pdf/filename.ts の pdfFilename（11-5 §2.6）
├── invite-acceptance.ts         # acceptInvite（§6.3）。2.15 版で、06 M-02 の事前検証の validateInviteToken を消した（登録の画面は組織を引かない。11-8 §2.12.1）
└── dto/                         # 応答 Dto の型（§8.2）
    ├── respondent.ts
    ├── admin.ts                 # 2.17 版: MeDto に pendingAnnouncements（§5.1）
    ├── result.ts                # 2.16 版: SimilarityDto（類似分析。§5.15）も
    ├── ai.ts                    # AI 解説の領域と種類ごとの応答（11-6 §3.6。2.9 版）
    └── longitudinal.ts          # 受験回のつながりと組み合わせの候補（§5.14、11-7 §3.5.1・§3.5.2。2.11 版）
```

- ファイル名は本書が正です。08（1.2 版）§2.4 PR-3.1・§2.5 PR-4.1 が挙げる `answers.ts`、`results.ts`、`respondents.ts`、`usage-logs.ts` は上表の `answer-saving.ts`、`result-list.ts` + `result-detail.ts`、`respondent-management.ts`、`usage-log-list.ts` に読み替えます（設計判断 D04-52。08 2.0 版で反映済み）。07 が追加する `print-data.ts`（07 §9.4）はこの一覧に含めず、07 が置きます。
- `lib/auth/` の構成（00 §3.3 2.1 版と一致）: `session-cookie.ts`（発行・検証・失効。02 §9.11）、`claims.ts`（クレームの型と取得。02 §9.2）、`respondent-token.ts`（発行・ハッシュ・検証。02 §9.10）、`invite-token.ts`（招待トークン。02 §9.7）、`admin-accounts.ts`（Auth + `adminUsers` の組み合わせ操作。02 §9.9）、`pdf-token.ts`（§7.2）、`admin-context.ts`（§2.5.1。本書）、`respondent-session.ts`（§2.5.2。本書）。1.x 版の `password-check.ts` は廃止（§5.1 D04-47 改）。
- `firebase-admin` を import するのは `lib/firebase/admin.ts`、`lib/db/`、`lib/auth/`、`scripts/` だけです（00 §3.3）。`lib/services/` は `lib/db/` と `lib/auth/` の関数だけを呼び、`Firestore` や `Auth` のインスタンスを直接扱いません。`firebase-errors.ts` は例外オブジェクトの `code` を文字列として見るだけで、`firebase-admin` を import しません。

### 8.2 応答 Dto の型（`lib/services/dto/`）

00 §3.1 の接尾辞 `Dto` を付けます。以下は各 API の応答の型を確定するものです（JSON の例は §4・§5）。

`@/lib/db/types` の `RespondentKind`、`SessionStatus`、`AdminRole`、`TeamCode`、`DiagnosisExperience` は 02 §5.3 が定める列挙の型（00 §1.8 の値の文字列リテラル型）です（2.1 版で 2.0 版の仮置き名 `RespondentKindValue` / `SessionStatusValue` を 02 の名前に統一）。

```ts
// lib/services/dto/respondent.ts
import type { ChoiceCode, QuestionNo } from "@/lib/scoring/types";
import type { RespondentKind, SessionStatus } from "@/lib/db/types";   // 02 §5.3

export interface AssessmentLinkDto {
  readonly organizationId: string;
  readonly organizationName: string;
  readonly kind: RespondentKind;
  /** 同一ブラウザで再開できる draft セッション（§4.1、D04-43）。無ければ null。個人情報は含めない。2.3 版から受験者登録の画面は使わない */
  readonly resumable: { readonly sessionId: string; readonly answeredCount: number } | null;
}

export interface SessionStartedDto {
  readonly sessionId: string;
  readonly startedAt: string;
  readonly tokenExpiresAt: string;   // 延長後（D04-45）
}

export interface SessionCreatedDto {
  readonly sessionId: string;
  readonly organizationId: string;
  readonly kind: RespondentKind;
  readonly status: SessionStatus;
  readonly tokenExpiresAt: string;
  readonly nextUrl: string;
}

export interface SessionProgressDto {
  readonly sessionId: string;
  readonly organizationName: string;
  readonly kind: RespondentKind;
  readonly status: SessionStatus;
  readonly startedAt: string | null;
  readonly lastSavedStepNo: number | null;   // ステップ 1〜4（参考の値。02 D02-37。11-1 §3.4.4）。M7 より前の文書は null
  readonly answeredCount: number;
  readonly totalCount: 144;
  readonly answers: ReadonlyArray<{ readonly questionNo: QuestionNo; readonly choiceCode: ChoiceCode }>;
  readonly tokenExpiresAt: string;
}

export interface AnswersSavedDto {
  readonly sessionId: string;
  readonly stepNo: number;           // 1〜4（入力の stepNo をそのまま返す。11-1 §3.4.2）
  readonly savedCount: number;
  readonly answeredCount: number;
  readonly totalCount: 144;
  readonly lastSavedStepNo: number;
  readonly tokenExpiresAt: string;
}

export interface SessionSubmittedDto {
  readonly sessionId: string;
  readonly status: "submitted";
  readonly submittedAt: string;
  readonly nextUrl: string;
}
```

```ts
// lib/services/dto/admin.ts
import type { AdminRole, AnnouncementKey, DiagnosisExperience, EmploymentStatus, RespondentKind, StaffRole } from "@/lib/db/types";   // AnnouncementKey は 2.17 版
import type { AptitudeTypeKey, TeamCode } from "@/lib/scoring/types";

export interface MeDto {
  readonly adminUserId: string;              // Firebase Auth の uid
  readonly name: string;                     // adminUsers.displayName
  readonly email: string | null;             // セッション Cookie の email クレーム
  readonly role: AdminRole;
  readonly canViewExecutives: boolean;
  readonly organization: {
    readonly organizationId: string;
    readonly name: string;
    readonly code: string | null;
    readonly customerNumber: string | null;
  };
  /** adminInvite は管理者を追加するリンク（招待トークンの平文を含む秘密の値）。役割を問わず全員に返し、平文が無い組織だけ null（§5.1。2.15 版で改めた。2.14 版までは常に null で、adminInviteIssuedAt があった） */
  readonly links: { readonly applicant: string; readonly executive: string; readonly adminInvite: string | null };
  /** 2.17 版: まだ閉じていない新機能のお知らせのキー（出す順。全部閉じていれば空。§5.1、11-8 §3.7）。画面はこの先頭から 1 つずつ開く */
  readonly pendingAnnouncements: readonly AnnouncementKey[];
}

/** PATCH /api/v1/admin/me の応答（§5.1）。2.15 版: メールアドレスを変えたときだけ reloginRequired が true で、セッション Cookie は削除済み */
export interface MeUpdatedDto extends MeDto {
  readonly reloginRequired: boolean;
}

/** POST /auth/invite の応答（§6.3。2.15 版で写しを足した。nextUrl は登録のあとの行き先の /admin） */
export interface InviteAcceptedDto {
  readonly email: string;
  readonly nextUrl: string;
}

/** GET /api/v1/admin/results（§5.3。2.5 版。11-2 §3.5） */
export interface ResultListDto {
  readonly generatedAt: string;                 // 基準時刻（ISO 8601）
  readonly rows: readonly ResultListRowDto[];   // 代表の submittedAt の降順
}
export interface ResultListRowDto {
  readonly resultId: string;          // 代表の受験
  readonly respondentId: string;      // 代表の受検者（更新・削除に使う）
  readonly name: string;
  readonly phoneNumber: string;
  readonly occupationCode: number;
  readonly teamCode: TeamCode | null;
  readonly isExcluded: boolean;
  readonly employmentStatus: EmploymentStatus;
  readonly hiredOn: string | null;
  readonly leftOn: string | null;
  readonly staffRole: StaffRole | null;
  readonly aptitudeType: AptitudeTypeKey;
  readonly submittedAt: string;
  readonly exams: readonly ResultListExamDto[];   // つながり。[0] が代表
}
export interface ResultListExamDto {
  readonly resultId: string;
  readonly respondentId: string;
  readonly submittedAt: string;
  readonly hasLongitudinalReport: boolean;      // 経年比較あり（11-2 §2.9）
}

/** GET /api/v1/admin/admin-users（§5.11）。email は Admin SDK の getUsers で引く（Auth に無ければ null。2.0 版で追加） */
export interface AdminUserItemDto {
  readonly adminUserId: string;
  readonly name: string;
  readonly email: string | null;
  readonly role: AdminRole;
  readonly isSuspended: boolean;
  readonly createdAt: string;
}
export interface AdminUserListDto {
  readonly items: readonly AdminUserItemDto[];
  readonly total: number;
}

/** PATCH /api/v1/admin/respondents/{respondentId}（§5.6。2.5 版で RespondentUpdatedDto を置き換えた。11-2 §3.6） */
export interface PersonUpdatedDto {
  readonly respondentId: string;                 // パスの受検者
  readonly resultIds: readonly string[];          // 書いた範囲の受験（つながりの順。送信前の受検者は空）
  readonly teamCode: TeamCode | null;
  readonly isExcluded: boolean;
  readonly employment: { readonly status: EmploymentStatus; readonly hiredOn: string | null; readonly leftOn: string | null } | null;
  readonly staffRole: StaffRole | null;
  readonly isVisibleAfterUpdate: boolean;         // 更新後も閲覧者に見えるか（オーナー以外が責任者・幹部にしたとき false）
  readonly updatedAt: string;
}

/** GET /api/v1/admin/classification（§5.7、11-3 §3.2。2.7 版で置き換えた）。閲覧範囲の人（同じ人の受験は代表の受験で数え、除外した受験は数えない） */
export interface ClassificationDto {
  readonly people: readonly ClassificationPersonDto[];   // 代表の submittedAt の降順（同じなら resultId の昇順）
}
export interface ClassificationPersonDto {
  readonly resultId: string;                    // 代表の受験（画面の key）
  readonly aptitudeType: AptitudeTypeKey;
  readonly name: string;
  readonly phoneNumber: string;
  readonly occupationLabel: string | null;      // 職業の表示名（00 §1.10。未知のコードは null）
  readonly teamCode: TeamCode | null;
  readonly submittedAt: string;                 // 代表の受験の送信日時（ISO 8601）
  readonly employmentStatus: EmploymentStatus;  // 代表の受験の区分
}

/** GET /api/v1/admin/employment（§5.7、11-3 §3.3。2.8 版）。閲覧範囲の人（組織内分類と同じ人）と基準日 */
export interface EmploymentDto {
  readonly today: string;                       // 基準日 YYYY-MM-DD（Asia/Tokyo。データをサーバで読んだ時刻の日付）
  readonly people: readonly EmploymentPersonDto[];  // 代表の submittedAt の降順（同じなら resultId の昇順）
}
/** 在籍・退職の人 1 人。電話番号は在籍・退職の画面に出さないので返さない */
export interface EmploymentPersonDto {
  readonly resultId: string;                    // 代表の受験
  readonly respondentId: string;                // 代表の受検者（区分・入社日・退職日の更新に使う。11-3 §3.4）
  readonly aptitudeType: AptitudeTypeKey;
  readonly name: string;
  readonly occupationLabel: string | null;      // 職業の表示名（00 §1.10。未知のコードは null）
  readonly teamCode: TeamCode | null;
  readonly submittedAt: string;                 // 代表の受験の送信日時（ISO 8601）
  readonly employmentStatus: EmploymentStatus;  // 代表の受験の区分
  readonly hiredOn: string | null;              // 入社日 YYYY-MM-DD
  readonly leftOn: string | null;               // 退職日 YYYY-MM-DD
}

/** GET /api/v1/admin/usage-logs（§5.8。2.5 版で PagedDto<UsageLogItemDto> を置き換えた。total = items の件数） */
export interface UsageLogListDto {
  readonly items: readonly UsageLogItemDto[];
  readonly total: number;
}
export interface UsageLogItemDto {
  readonly usageLogId: string;
  readonly respondentId: string | null;
  readonly resultId: string | null;
  readonly name: string;
  readonly phoneNumber: string;
  readonly kind: RespondentKind;
  readonly diagnosisExperience: DiagnosisExperience;
  readonly registeredAt: string;
  readonly submittedAt: string | null;   // 2.5 版から送信済みだけを返すので、常に値がある（型は今のまま）
}
```

```ts
// lib/services/dto/result.ts
import type { AiAreaDto } from "./ai";
import type { DiagnosisExperience, RespondentKind } from "@/lib/db/types";
import type { ComparisonResult, ScoreResult, TeamCode, TraitScores } from "@/lib/scoring/types";

export interface ResultDetailDto {
  readonly resultId: string;
  readonly respondent: {
    readonly respondentId: string;
    readonly name: string;
    readonly occupationCode: number;
    readonly kind: RespondentKind;
    readonly diagnosisExperience: DiagnosisExperience;
    readonly teamCode: TeamCode | null;
    readonly isExcluded: boolean;
  };
  readonly submittedAt: string;
  readonly scoringVersion: string;
  readonly scores: ScoreResult;
  readonly ai: AiAreaDto; // 2.9 版。aiAnalysis（AiAnalysisDto）を置き換えた
  readonly reexamBadge: boolean; // 2.11 版。1 年経過の帯を出すか（§5.4、11-7 §3.5.4）
}

// 2.11 版: 結果詳細から ai と reexamBadge を除いた形（印刷用ページのデータと、比較に依存しない画面の値の組み立てが使う。11-6 §3.7.8）。
// 2.13 版: 監査ログを書かない結果詳細の取得 loadResultDetailBase（§8.3）が作り、結果詳細と印刷用ページが共用する（11-5 §3.6 の 1.1 版）
export type ResultDetailBaseDto = Omit<ResultDetailDto, "ai" | "reexamBadge">;

export interface ComparisonDto extends ComparisonResult {
  readonly resultId: string;
  readonly scoringVersion: string;
  readonly includesSubject: boolean;
  readonly computedAt: string;
}

// 2.16 版: 類似分析（§5.15、11-5 §3.3）
export interface SimilarityDto {
  readonly resultId: string;
  readonly subject: { readonly name: string; readonly traits: TraitScores };
  readonly candidates: ReadonlyArray<{   // 距離の小さい順。最大 10 人
    readonly resultId: string;
    readonly name: string;
    readonly traits: TraitScores;
    readonly distance: number;           // 丸めない
  }>;
  readonly computedAt: string;
}
```

```ts
// lib/services/dto/ai.ts（2.9 版。11-6 §3.6 が正。2.10 版で TrainingAiDto、2.11 版で LongitudinalAiDto の形を改めた）
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import type { AiAnalysisOutput, AiGenerationStatus, AiOutputByKind, TrainingAiOutput } from "@/lib/ai/types";
import type { TrainingContext } from "@/lib/masters/training-context";
import type { CompatibilityKey, RiskKey, SocialStyleKey, TraitKey } from "@/lib/scoring/types"; // 2.11 版
import type { LongitudinalLinksDto } from "./longitudinal"; // 2.11 版

export interface AiKindStateDto {
  readonly status: AiGenerationStatus;
  readonly startedAt: string | null;
  readonly error: string | null;
  readonly enabled: boolean; // 生成できる設定か。採用向けは常に true
}
export interface AiLatestDto<O> {
  readonly aiAnalysisId: string;
  readonly provider: string;
  readonly model: string;
  readonly promptVersion: string;
  readonly generatedAt: string; // 画面には出さない
  readonly reliability: number;
  readonly output: O;
}
export interface RecruitmentAiDto extends AiKindStateDto {
  readonly latest: AiLatestDto<AiAnalysisOutput> | null;
}
export interface TrainingAiDto extends AiKindStateDto {
  readonly context: TrainingContext | null; // results.trainingContext（生成済みで最新の分析が読めたときだけ。ほかは null）
  readonly latest: AiLatestDto<TrainingAiOutput> | null; // 2.10 版（11-6 §2.8.2）
}
// 2.11 版（11-6 §3.6 の 1.3 版、11-7 §3.5.1）: 経年比較は、状態（保存値のまま）に、表示制限か・今回・前回・次の受験・受験回のつながりを足した
export interface LongitudinalExamDto {
  readonly resultId: string;
  readonly submittedAt: string;
  readonly reliability: number;
  readonly occupationLabel: string;
  readonly respondentName: string; // 11-7 の確認画面と名字の置き換えが使う。AI の入力には入れない
  readonly scores: {
    readonly traits: Readonly<Record<TraitKey, number>>;
    readonly risks: Readonly<Record<RiskKey, number>>;
    readonly compatibility: Readonly<Record<CompatibilityKey, number>>;
    readonly socialStyles: Readonly<Record<SocialStyleKey, number>>;
  };
}
export interface LongitudinalAiDto extends AiKindStateDto {
  readonly access: "visible" | "hidden";
  readonly current: LongitudinalExamDto;
  readonly previous: LongitudinalExamDto | null; // 前回なし・表示制限なら null
  readonly next: { readonly visible: boolean; readonly submittedAt: string | null } | null; // 次の受験が無ければ null。表示制限のときも入れる
  readonly links: LongitudinalLinksDto; // 表示制限のときは空
  readonly latest:
    | (AiLatestDto<AiOutputByKind["longitudinal"]> & {
        readonly previousResultId: string;
        readonly trainingContext: TrainingContext | null;
        readonly usedTrainingAction: boolean;
      })
    | null; // PR-7.11b までいつも null。2.12 版: 生成済みで読めて、前回があり、表示制限でないときだけ（§5.4）。AiOutputByKind["longitudinal"] は LongitudinalAiOutput（00 §3.6）
}
export interface AiAreaDto {
  readonly visibleTabs: readonly AiAnalysisKind[]; // 2.11 版: 責任者の受験は ["longitudinal"]、ほかは 3 つ
  readonly recruitment: RecruitmentAiDto | null; // visibleTabs に無ければ null
  readonly training: TrainingAiDto | null;
  readonly longitudinal: LongitudinalAiDto;
}
export type AiKindResponse =
  | ({ readonly resultId: string; readonly kind: "recruitment" } & RecruitmentAiDto)
  | ({ readonly resultId: string; readonly kind: "training" } & TrainingAiDto)
  | ({ readonly resultId: string; readonly kind: "longitudinal" } & LongitudinalAiDto);
```

```ts
// lib/services/dto/longitudinal.ts（2.11 版。11-7 §3.5.1・§3.5.2 が正）
export interface LongitudinalExamRefDto {
  readonly resultId: string;
  readonly submittedAt: string; // ISO 8601
}
export interface LongitudinalLinksDto {
  readonly exams: readonly LongitudinalExamRefDto[]; // 受験回の並び（古い順。今回を含む）。表示制限は []
  readonly nextResultId: string | null; // 見える次の受験の ID
  readonly reexamLink: string | null; // 次の受験が無く、表示制限でなく、印刷でないときだけ
  readonly generatedAt: string; // links を作った時刻（基準時刻）
}
export interface LongitudinalCandidateDto {
  readonly resultId: string;
  readonly name: string;
  readonly submittedAt: string;
  readonly later: boolean; // 今回より後の受験
  readonly sameName: boolean; // 氏名が今回と同じ（空白を除いた完全一致）
}
export interface LongitudinalCandidatesDto {
  readonly resultId: string; // 今回
  readonly current: { readonly name: string; readonly submittedAt: string };
  readonly candidates: readonly LongitudinalCandidateDto[]; // 11-7 §2.10.2 の順
}
```

### 8.3 service 関数の一覧

| 関数 | 入力 | 出力 | 呼ぶアクセス層（02 参照。§8.4） | 監査ログ |
|---|---|---|---|---|
| `getOrganizationForAssessment(organizationId, kind, cookieToken)` | 文書 ID、区分（省略時 `applicant`）、Cookie `tk_session` の値（無ければ `null`） | `AssessmentLinkDto`（`resumable` を含む。2.3 版から `GET organizations/{id}` だけが使い、受験者登録の画面は呼ばない。D04-43） | `getOrganization`、`findResumableSession`（内部で `getSessionByTokenHash`、`getRespondentById`） | なし |
| `registerRespondent(input, request)` | `RegisterRespondentInput` | `SessionCreatedDto`（`kind` は保存した値）+ 発行トークン | `getOrganization`、`countRecentAuditLogs`、`canLinkAsPrevious`（前回の候補の判定。2.4 版）、02 の `registerRespondent`（バッチ） | 同バッチ（リポジトリが書く） |
| `getSessionProgress(ctx)` | `RespondentSessionContext` | `SessionProgressDto` | `getSession`、`getOrganization` | なし |
| `startSession(ctx)` | 同 | `SessionStartedDto` + 新しい期限（Cookie 再発行用） | `markSessionStarted`（トランザクション） | `session.start`（初回のみ。同トランザクション） |
| `saveAnswers(ctx, input)` | `SaveAnswersInput`（`stepNo` 1〜4、1〜41 問。2.3 版） | `AnswersSavedDto` + 新しい期限 | `saveAnswers`（トランザクション。フィールドパス更新） | なし |
| `submitSession(ctx)` | — | `SessionSubmittedDto` | 02 の `submitSession`（トランザクション。`deps` で 03 の `scoreAnswers` / `assertAnswerMap` を渡す） | `session.submit`（同トランザクション） |
| `createAdminSession(input, request)` | `CreateSessionInput` | `{ cookie, expiresAt }` | `createAdminSessionCookie`（`lib/auth/session-cookie.ts`） | なし |
| `destroyAdminSession(cookie)` | Cookie の値（無ければ `null`） | void | `verifySessionCookie`（失効チェックなし）、`revokeAdminSessions`。2.15 版: `verifyAdminSessionCookie`（失効の確かめ付き）で、使えるセッションのときだけ `revokeAdminSessions`（§6.2） | なし |
| `getMe(ctx)` | `AdminContext` | `MeDto`（2.17 版: `pendingAnnouncements` を `pendingAnnouncementsFor(ctx)` で入れる。`updateMe` の応答も同じ） | `getOrganization`（2.17 版: お知らせのための読み取りは足していない） | なし |
| `updateMe(ctx, input)` | `UpdateMeInput` | `MeUpdatedDto` | `verifyIdToken`（再認証。`lib/auth/`）、`updateAdminUserDisplayName`、Admin SDK `updateUser`、`revokeAdminSessions`、`appendAuditLog` | `account.update`。2.15 版: 再認証の確かめと `revokeAdminSessions` は、メールアドレスを変えるときだけ（§5.1） |
| `recordLoginEvent(ctx)` | — | void | `appendAuditLog` | `admin.login` のみ（`admin.signup` は書かない。D04-36 改） |
| `rotateInviteToken(ctx)` | — | `{ adminInvite, rotatedAt }` | `rotateInviteToken`（バッチ） | `organization.rotate_invite_token`（同バッチ） |
| `listAdminUsers(ctx)` | `AdminContext`（`requireOwner` 済み） | `AdminUserListDto` | `listAdminUsers`、Admin SDK `getUsers` | なし |
| `pendingAnnouncementsFor(ctx)`・`pendingAnnouncements(dismissed, { trainingEnabled })`・`isAnnouncementKey(value)`（2.17 版。`announcements.ts`。§5.1・§5.13、11-8 §3.14） | `AdminContext`、既読のキーの集まりと育成・定着が有効か、パスの文字 | 出す順に並べた未読のキー（`ai_training` は有効なときだけ）、お知らせのキーかどうか | なし（`ctx.dismissedAnnouncements` と `isAiKindEnabled("training")` だけ。Firestore を読まない） | なし |
| `dismissAnnouncement(ctx, key)`（2.17 版。`announcements.ts`。§5.13） | お知らせのキー | void | `markAnnouncementDismissed`（トランザクション。`ctx.uid` の文書だけ） | なし（既読は監査ログに書かない） |
| `listResultRows(ctx)` | — | `ResultListDto`（2.5 版。§5.3） | `listResults`（Q3 / Q4 の全件。射影に 8 項目を足した）、`buildPersonRows`、`getRespondentsByIds`（代表の受検者） | `result.list`（`{ rowCount, examCount }`） |
| `getResultDetail(ctx, resultId)`（2.11 版: `getResultDetail(ctx, resultId, now?)`。`now` は基準時刻で、テストのため） | 文書 ID | `ResultDetailDto`（2.11 版: `reexamBadge` を足した） | `getResult`、`getRespondent`、`buildAiArea`（内部で `getAiAnalysis`。2.9 版。2.11 版: 経年比較の前回・次の受験・受験回のつながりも読む）、`isReexamBandShown`（2.11 版） | `result.view`。2.13 版: 受検者の読み取りと、AI 解説の領域と 1 年経過の帯を除いた部分の組み立ては `loadResultDetailBase`（下の行） |
| `loadResultDetailBase(viewer, result)`（2.13 版。`result-detail.ts`。11-5 §3.6 の 1.1 版） | 閲覧者（結果詳細は `AdminContext`、印刷用ページは印刷トークンの役割から作った `Viewer`）と、閲覧者に見えることを呼ぶ側が確かめた結果（結果詳細は `loadVisibleResult`、印刷用ページは `getResult`） | `ResultDetailSource`（`{ result, respondent, base: ResultDetailBaseDto }`。受検者が見えなければ `null`） | `getRespondent` | なし（AI 解説の文書も読まない） |
| `getComparison(ctx, { resultId, scope })` | | `ComparisonDto` | `getResult`、`fetchPopulation`（Q1（改）+ `selectPopulation`。2.4 版） | `result.comparison` |
| `getSimilarity(ctx, resultId, now?)`（2.16 版。`similarity.ts`。§5.15。`now` は応答の時刻で、テストのため） | 文書 ID | `SimilarityDto` | `loadVisibleResult`（`getResult`）、`getRespondent`、`listResultsForSimilarity`（Q3 / Q4）、`rankSimilarCandidates`（`buildPersonRows`・`findPersonRow`）、`getRespondentsByIds`（比べる相手の受検者） | `result.similarity`（`{ candidateCount, returnedCount }`） |
| `updatePerson(ctx, respondentId, input)`（2.5 版。`updateRespondent` を置き換えた） | `UpdatePersonInput` | `PersonUpdatedDto` | `getRespondent`、`listResults`（Q3 / Q4）、`buildPersonRows`・`findPersonRow`、`updatePersonAttributes`（バッチ。つながりの `respondents` + `results`、役職のときは `usageLogs` も） | `respondent.update_team` / `respondent.update_exclusion` / `result.update_employment` / `result.update_staff_role`（同バッチ） |
| `deleteRespondent(ctx, respondentId)` | | void | `softDeleteRespondent`（バッチ。3 文書） | `respondent.delete`（同バッチ） |
| `getClassification(ctx)`（2.7 版でクエリをやめた） | — | `ClassificationDto`（§5.7） | `listOrganizationPeople`（下の行） | `classification.view`（`{ count }` は人数） |
| `getEmployment(ctx, now?)`（2.8 版。`now` は基準日のテスト用） | — | `EmploymentDto`（§5.7） | `listOrganizationPeople`（下の行）、`todayInTokyo`（`lib/presentation/employment.ts`） | `employment.view`（`{ count }` は人数） |
| `listOrganizationPeople(ctx)`（2.7 版。`organization-people.ts`。組織内分類と在籍・退職で共用） | — | `OrganizationPerson[]`（代表の `submittedAt` の降順。11-3 §3.6） | `listResults`（Q3 / Q4 の全件）、`selectCountedHeads`、`getRespondentsByIds`（代表の受検者） | なし（呼び出し側が書く） |
| `listUsageLogs(ctx)`（2.5 版でクエリをやめた） | — | `UsageLogListDto` | `listUsageLogs({ viewer })`（Q5（改）/ Q6（改）の全件。送信済みだけ） | `usage_log.view` |
| `generateAi(ctx, resultId, kind, body)`（2.9 版。`generateAiAnalysis` を置き換えた。2.10 版で `body` を足した） | 種類と要求の本文（2.10 版: 育成・定着は `trainingAiRequestSchema` で読む。採用向けと経年比較は `undefined`。経年比較の本文は PR-7.11b。2.12 版: 経年比較は `longitudinalAiRequestSchema` で読む） | `AiKindResponse` | `getResult`、`getRespondent`、`markAiGenerationStarted`（トランザクション。種類の項目）、07 の provider、`saveAiAnalysis` / `markAiGenerationFailed`（バッチ）、`buildAiArea`（応答。2.11 版: `buildAiKind`）。2.12 版: 経年比較は `loadLongitudinalPair`・`assertLongitudinalPremise`（前提）、`readTrainingAction`（一手）、`markAiGenerationStarted` の `expectedPreviousResultId`、`saveAiAnalysis` の `previousResultId`・`usedTrainingAction` | `result.ai_generate`（同バッチ。`details.kind`） |
| `getAiState(ctx, resultId, kind)`（2.9 版。`getAiAnalysisState` を置き換えた） | 種類 | `AiKindResponse` | `getResult`、`getRespondent`、`buildAiArea`（2.11 版: `buildAiKind`）、滞留時 `markAiGenerationFailed` | 滞留時のみ `result.ai_generate`（failed） |
| `isAiKindEnabled(kind)`・`promptVersionOf(kind)`（2.9 版） | 種類 | 真偽・版（無効なら `null`） | なし（環境変数。PR-7.9 は採用向けだけが `AI_PROMPT_VERSION`。2.10 版: 育成・定着は `AI_TRAINING_PROMPT_VERSION`（未設定・空なら `null`）。経年比較は PR-7.11b まで `null`。2.12 版: 経年比較は `AI_LONGITUDINAL_PROMPT_VERSION`（未設定・空なら `null`））。2.17 版（M7 の PR-7.16）: 中身を `ai-kind-version.ts` に移した（`ai-analysis.ts` から同じ名前で出し直すので、動き・型・これまでの読み元は変わらない。お知らせの `announcements.ts` は `ai-kind-version.ts` から読む。`ai-analysis.ts` から読むと、AI の provider までの読み込みの連なりが、`GET /me` と、AI 解説を使わない管理画面のページにも入るため） | なし |
| `buildAiArea({ viewer, result, respondent }, { onlyKind? })`・`visibleTabsOf(result, respondent)`（2.9 版。`ai-area.ts`。2.11 版: 2 つ目の引数に `now`・`requestId`（基準時刻とログ用）を足した） | 結果・受検者 | `AiAreaDto`・出すタブ | `getAiAnalysis`（種類の一致も確かめる。読めなければ `failed`・`internal_error` とログ `ai.output_unreadable`）。2.11 版: 経年比較は `loadLongitudinalPair`・`buildLongitudinalLinks`（下の行） | なし |
| `buildAiKind(source, kind, { now?, requestId? })`（2.11 版。`ai-area.ts`。11-6 §3.7.7） | 結果・受検者・種類 | その種類の DTO（`visibleTabs` に無い種類は `null`） | 採用向け・育成・定着は `getAiAnalysis`（その種類だけ）、経年比較は `loadLongitudinalPair`・`buildLongitudinalLinks` | なし。2.13 版: options に `forPrint?`（既定は偽。真なら経年比較の `links.reexamLink` を `null` にする。印刷の `loadPrintAiArea` が真で呼ぶ。11-6 §3.7.7 の 1.5 版） |
| `loadLongitudinalPair(viewer, result, { requestId })`・`isInViewerScope(viewer, result)`（2.11 版。`ai-area.ts`。11-6 §3.7.7） | 閲覧者・今回 | 表示制限か・前回の結果と受検者・次の受験と見てよいか（`LongitudinalPair`）・閲覧範囲か | `getResultForLongitudinal`、`getRespondent`、`findNextResult` | なし（前回の受検者が無いときは warn `longitudinal.respondent_missing`） |
| `assertLongitudinalPremise(pair, result, requestedPreviousResultId)`（2.12 版。`ai-analysis.ts`。テストのため export。11-6 §3.5 の 1.4 版） | `loadLongitudinalPair` の結果・今回・要求の前回の ID | なし（満たさなければ `ApiError`。表示制限 → 404 `RESULT_NOT_FOUND`、前回なし → 409 `LONGITUDINAL_PREVIOUS_REQUIRED`、前回の ID が違う → 409 `LONGITUDINAL_PAIR_CHANGED`、前回の送信日時が今回より後 → 409 `LONGITUDINAL_ORDER_INVALID` の順） | なし | なし |
| `readTrainingAction(source, aiAnalysisId)`・`toLongitudinalExamDto(result, respondent)`（2.12 版。`ai-area.ts`。11-6 §2.6.8・§3.7.7 の 1.4 版） | 結果・受検者と今回の `latestTrainingAiAnalysisId`、結果・受検者 | 育成・定着の一手（ID が `null`・読めなければ `null`）、`LongitudinalExamDto`（経年比較の入力文の材料にも使う） | `getAiAnalysis`（`readableAiOutput` で読めるかを決める。読めなければログ `ai.output_unreadable`） | なし |
| `buildLongitudinalLinks({ viewer, result, pair, forPrint, now })`・`buildReexamLink(organizationId, resultId, baseUrl?)`（2.11 版。`longitudinal.ts`。11-7 §3.5.1） | 閲覧者・今回・`loadLongitudinalPair` の結果 | `LongitudinalLinksDto`・再受験リンク | `getResultForLongitudinal`（古い側。最大 50 回）、`findNextResult`（新しい側。最大 19 回） | なし |
| `isReexamBandShown(submittedAt, hasNext, now)`・`isLongitudinalBusy(state, now)`・`isLinkCandidate(input)`・`selectCandidates(input)`（2.11 版。`longitudinal.ts`。純関数） | 受験日と次の受験の有無、経年比較の状態、候補の値 | 1 年経過の帯を出すか、生成中（滞留していない）か生成済みか、候補にできるか、並べた候補 | なし | なし |
| `listLongitudinalCandidates(ctx, resultId, now?)`（2.11 版。`longitudinal.ts`。§5.14） | 文書 ID | `LongitudinalCandidatesDto` | `getResult`、`getRespondent`、`loadLongitudinalPair`、`listResults`（Q3 / Q4）、`listResultLinks`、`getRespondentsByIds` | `result.longitudinal_candidates`（`{ count }`） |
| `linkLongitudinalPrevious(ctx, resultId, input)`（2.11 版。`longitudinal.ts`。§5.14） | `LinkLongitudinalInput` | `AiKindResponse`（経年比較） | `getResult`、`loadLongitudinalPair`、`linkPreviousResult`（トランザクション）、`getAiState` | `result.longitudinal_link`（変えたときだけ。同トランザクション。リポジトリが書く） |
| `exportPdf(ctx, { resultId, mode, scope, view }, now?)`（2.13 版で `view` を足した。`now` は印刷トークンの発行の時刻で、テストのため） | `view` は画面の状態（`ResultViewState`。`readPdfQuery` が読んだもの） | `{ bytes: Uint8Array; filename: string }`（`filename` は「{氏名}様_診断結果.pdf」など。`pdfFilename`。応答の見出しだけに載せる） | `loadVisibleResult`（`getResult`）、`getRespondent`（ファイル名の氏名。2.13 版）、`issuePdfToken`、07 の `renderResultPdf`。2.13 版: 母集団の 0 件の判定（`fetchPopulation`）をやめた | `result.pdf_export`（`{ mode, scope, teamCode }`） |
| `validateInviteToken(inviteToken)`（2.15 版で消した。登録の画面は、開いたときに組織を引かない。11-8 §2.12.1） | 平文トークン | `{ organizationName } \| null`（例外を投げない。06 M-02 の事前検証） | `findOrganizationByInviteTokenHash` | なし |
| `acceptInvite(input, request)` | `AcceptInviteInput` | `InviteAcceptedDto`（`{ email, nextUrl }`。2.15 版で `organizationName` をやめた） | `findOrganizationByInviteTokenHash`、`createAdminAccount`（`lib/auth/admin-accounts.ts`。内部で `createUser` / `setCustomUserClaims` / `createAdminUser` / `appendAuditLog`） | `admin.signup`（`createAdminAccount` が書く。§6.3 D04-36 改） |

- すべて Admin SDK（サービスアカウント）で動きます。1.x 版の「user（RLS 有効）」「service_role」の区別は無くなり、代わりに各 service が §5 冒頭の 3 点（`organizationId` の等価条件、取得後の照合、幹部可視性）を行います。
- Server Component から呼ぶとき（管理者側）は `requireAdmin()` を Server Component 側で呼び、`AdminContext` を渡します。`ApiError` はページ側で `notFound()` / `redirect("/admin/login")` / E-01 に変換します（06 §1.3）。2.19 版: 変換しない `ApiError`（503 など）と予期しない例外は、そのまま投げ、画面は、予期しない失敗の画面（06 §1.1 の E-03）になります。回答一覧・組織内分類・在籍・退職のデータの読み取りの失敗だけは、ページが受けて、その画面の中に文を出します（前からの作り。06 §3.4.1・§3.6.1・§3.8）。

`lib/auth/` の認可ヘルパーと呼び出し元（受検者側の Server Component からの呼び方を含む）:

| 関数 | 呼び出し元 | 入力の取り方 | 戻り |
|---|---|---|---|
| `requireAdmin(request)` | 管理者 Route Handler | `Request` の Cookie ヘッダーからセッション Cookie を読む | `AdminContext` |
| `requireAdmin()`（引数なし。2.14 版: コードの名前は `requireAdminFromCookies()`。§2.5.1） | 管理者 Server Component | `cookies()` / `headers()` から Cookie と `RequestMeta` を組み立てる（`requestId` は採番） | 同 |
| `requireRespondentSession(request, sessionId)` | 受検者 Route Handler（§4.3〜§4.5） | `Request` の Cookie ヘッダーから `tk_session` を読む | `RespondentSessionContext` |
| `requireRespondentSessionFromCookies(sessionId)` | 受検者 Server Component（05 §1.3 の判定表: R-02〜R-05 の初期表示で `getSessionProgress` を直接呼ぶ前） | `next/headers` の `cookies().get("tk_session")` | 同。`ApiError` は 05 の判定表どおりページ側が `session_unavailable`（E-04）などに変換する |
| `findResumableSession(cookieToken, organizationId, kind)` | `getOrganizationForAssessment`（Route Handler・Server Component の両方から同じ service を経由） | Route Handler は `Request` の Cookie、Server Component は `cookies()` から `tk_session` を読んで渡す | `{ sessionId, answeredCount } \| null`。例外を投げない |

- 受検者側の Server Component は `Request` を持たないため、`requireRespondentSessionFromCookies` を使います（05 §7.1「Server Component は同じ内容を `lib/services/` から直接取得する」に対応）。Route Handler 版と同じ検証（§2.5.2 手順 2〜5）を共有し、Cookie の読み出し口だけが異なります。
- 受検者側の Server Component は Cookie を **書けない**（期限の延長は `PUT …/answers` と `POST …/start` の応答でのみ行う）ため、初期表示だけを繰り返しても期限は延びません（05 §6.1 の「保存と `start` のたびに延長」と一致）。

### 8.4 `lib/db/` のリポジトリと mappers（02 §8 が正。本書は呼び出す契約の要約）

Firestore のクエリ・バッチ・トランザクションは `lib/db/repositories/` に閉じ込め、service はコレクション名やフィールドパスを知らないようにします（00 §3.1: コレクション名は `COLLECTIONS` 定数）。関数のシグネチャ・戻り値（ドメイン型。02 §5.4）・`RepositoryError` のコード（02 §5.6）は 02 §8.3〜§8.6 が正で、以下は本書が呼ぶものの要約です（2.0 版の仮置き名は 2.1 版で廃止。読み替え表は不要）。

```ts
// 02 §8.3 organizations-repository.ts / admin-users-repository.ts
getOrganization(organizationId): Promise<Organization | null>
findOrganizationByInviteTokenHash(inviteTokenHash): Promise<Organization | null>                       // Q9
rotateInviteToken({ organizationId, actor, meta }): Promise<{ inviteToken, issuedAt }>                  // バッチ + organization.rotate_invite_token
getAdminUser(uid): Promise<AdminUser | null>
listAdminUsers(organizationId): Promise<readonly AdminUser[]>                                            // Q8
updateAdminUserDisplayName({ uid, organizationId, displayName }): Promise<void>
createAdminUser({ uid, organizationId, role, displayName }): Promise<void>                              // createAdminAccount() 経由でのみ呼ぶ
markAnnouncementDismissed(uid, key): Promise<void>                                                       // 2.17 版で書き足した（関数は 02 2.4 版から）。トランザクション。その管理者の文書の、そのキーの既読と updatedAt だけを書く（既読・文書なし・論理削除済みなら書かない）。監査ログなし

// 02 §8.4 respondents-repository.ts / assessment-sessions-repository.ts
registerRespondent(input: RegisterRespondentInput): Promise<RegisteredRespondent>                       // バッチ 3 文書（respondent.register を含む。usageLogs は作らない）。前回の候補（previousResultId）を書く
getRespondent({ respondentId, viewer }): Promise<Respondent | null>                                     // 幹部の可視性を判定
getRespondentById({ respondentId, organizationId }): Promise<Respondent | null>                         // 受検者 API 用（可視性判定なし）
getRespondentsByIds({ organizationId, respondentIds }): Promise<ReadonlyMap<string, Respondent>>        // getAll() 100 件ずつ
updatePersonAttributes({ members, viewer, patch, meta }): Promise<{ writtenResultIds, kindAfter }>      // 2.5 版。つながりの respondents + results（役職では usageLogs も）+ auditLogs を 450 件までのバッチで
softDeleteRespondent({ respondentId, viewer, meta }): Promise<{ deletedAt }>                             // バッチ 3 文書 + respondent.delete
getSession(sessionId): Promise<AssessmentSession | null>
getSessionByTokenHash({ organizationId, sessionTokenHash, now }): Promise<AssessmentSession | null>     // Q10
markSessionStarted({ sessionId, tokenExpiresAt, meta }): Promise<{ startedAt, isFirstStart }>           // トランザクション + session.start（初回）
saveAnswers({ sessionId, answers, lastSavedStepNo, tokenExpiresAt }): Promise<{ answeredCount }>        // トランザクション。answers.{n} をフィールドパスで update（1 ステップ分 1〜41 問）
submitSession({ sessionId, meta }, deps: { scoreAnswers, assertAnswerMap }): Promise<SubmittedSession>  // トランザクション（§4.5）。前回の結果と Q-M7-1 の読み取り、利用履歴の作成か更新、つなぐときは前回の updatedAt + session.submit

// 02 §8.5 results-repository.ts
getResult({ resultId, viewer }): Promise<Result | null>
listResults({ viewer }): Promise<readonly ResultListRow[]>                                              // Q3 / Q4 全件。select() 射影（2.5 版で前回・区分と日付・役職・経年比較の状態の 8 項目を足した）。回答一覧と組織内分類（listOrganizationPeople。2.7 版で listResultsForClassification を消した）が使う
canLinkAsPrevious({ organizationId, resultId }): Promise<boolean>                                     // 前回の候補の判定（results 1（organizationId・deletedAt だけ）+ Q-M7-1（文書名だけ）。2.4 版）
fetchPopulation({ organizationId, scope }): Promise<readonly PopulationRow[]>                           // Q1（改）+ selectPopulation()（2.4 版）。PopulationRow = PopulationMember + resultId
findNextResult({ organizationId, resultId }): Promise<Result | null>                                     // 2.11 版。Q-M7-1（limit 1）。経年比較の次の受験と受験回の新しい側
getResultForLongitudinal({ organizationId, resultId }): Promise<Result | null>                           // 2.11 版。閲覧範囲の判定なし。同じ組織で論理削除されていないものだけ（有効な前回）
listResultLinks({ organizationId }): Promise<readonly ResultLinkRow[]>                                   // 2.11 版。組織の論理削除されていない全件を previousResultId・submittedAt に射影（組み合わせの候補）
listResultsForSimilarity({ viewer }): Promise<readonly SimilaritySourceRow[]>                            // 2.16 版。Q3 / Q4 全件を 6 項目に射影（除外した受験も読む。氏名は読まない）。類似分析の比べる相手の候補

// 02 §8.5 longitudinal-repository.ts（2.11 版）
linkPreviousResult({ newerResultId, olderResultId, viewedResultId, viewer, staleAfterMs, meta }): Promise<{ changed, resetState }>   // トランザクション + result.longitudinal_link（変えたときだけ）。LONGITUDINAL_LINK_CONFLICT（details.reason）

// 02 §8.6 ai-analyses-repository.ts / usage-logs-repository.ts / audit-logs-repository.ts
markAiGenerationStarted({ resultId, viewer, kind, staleAfterMs }): Promise<{ alreadyCompleted, latestAiAnalysisId }>   // トランザクション。AI_ALREADY_GENERATING。種類の項目（2.9 版）。2.12 版: 経年比較は expectedPreviousResultId も渡し、results.previousResultId と違えば LONGITUDINAL_PAIR_CHANGED（何も書かない）
saveAiAnalysis({ resultId, viewer, kind, generated, reliability, meta }): Promise<{ aiAnalysisId }>           // バッチ + result.ai_generate（details.kind）。2.12 版: 経年比較は trainingContext・previousResultId・usedTrainingAction も渡す（results.trainingContext は書かない）
readableAiOutput(analysis, result, kind): AiOutputByKind[kind] | null                                       // 2.12 版。種類の最新の分析の確かめた出力（保存の形を戻してスキーマで確かめる。読めなければ null）。トランザクションと service の読み取りが共用
markAiGenerationFailed({ resultId, viewer, kind, reason, meta }): Promise<void>                               // 更新 + result.ai_generate（details.kind）
getAiAnalysis({ aiAnalysisId, resultId, organizationId, kind }): Promise<AiAnalysis | null>                    // 種類が違えば AI_ANALYSIS_MISMATCH
countAiAnalysesSince({ organizationId, since }): Promise<number>                                        // Q14 count()（日次上限には使わない。verify とインデックスの結合テスト）
listUsageLogs({ viewer }): Promise<readonly UsageLog[]>                                                 // Q5（改）/ Q6（改）全件。送信済みだけ（2.5 版。Q13 count() はやめた）
appendAuditLog(entry: AuditEntry): Promise<{ auditLogId }>
addAuditLogToBatch(batch: AuditWriter, entry: AuditEntry): string
countRecentAuditLogs({ organizationId, action, ipAddress, since }): Promise<number>                    // Q11 count()

// 02 §5.5 lib/db/mappers/
toScoreResult(doc: ResultDoc): ScoreResult              // results 文書の map をそのまま ScoreResult に（キーの存在と number 型を検証）
toResultDocFields(score: ScoreResult): ResultScoreFields // 保存形（map のまま。丸めない。03 §5.9）
toPopulationMember(doc): PopulationMember
toPopulationSourceRow(id, data): PopulationSourceRow    // fetchPopulation() の 6 項目の射影から（2.4 版。11-5 §3.2）
toSimilaritySourceRow(id, data): SimilaritySourceRow    // listResultsForSimilarity() の 6 項目の射影から（2.16 版。11-5 §3.8）
toAnswerMap(answers: AssessmentSessionDoc["answers"]): Record<number, number>   // 文字列キー → 数値キー（03 の assertAnswerMap に渡す）
```

応答 Dto への変換（本書の `lib/db/mappers/dto.ts`。02 のドメイン型から §8.2 の Dto を作る純関数）:

```ts
// lib/db/mappers/dto.ts（本書が定める）
// toAiAnalysisDto は 2.9 版で消した（AI 解説の領域は lib/services/ai-area.ts の buildAiArea が作る）
export function toUsageLogItemDto(log: UsageLog): UsageLogItemDto;
```

- `Timestamp` ↔ `Date` の変換は 02 の mappers だけで行い、service はドメイン型（`Date`）を受け取ります（00 §3.1）。`serverTimestamp()` を書いた直後の応答には、リポジトリが返す `Date`（書き込み前に採った値）を使います（§4.5）。
- トランザクション内の判定で投げる業務例外（`SESSION_ALREADY_SUBMITTED`、`ANSWERS_INCOMPLETE`、`SESSION_NOT_FOUND`、`RESPONDENT_NOT_FOUND`、`AI_ALREADY_GENERATING`）は、リポジトリが `RepositoryError`（02 §5.6）として投げ、`runTransaction` の再試行の対象になりません（Admin SDK は関数が投げた例外で再試行せず中断する。実装時確認）。service は `RepositoryError.code` を §2.4 の `ApiError` に変換します（`ORGANIZATION_NOT_FOUND` → 404、`ADMIN_USER_NOT_FOUND` → 403 `ADMIN_NOT_REGISTERED`、`ADMIN_USER_SUSPENDED` → 403 `ADMIN_SUSPENDED`、`RESPONDENT_NOT_FOUND` / `RESULT_NOT_FOUND` / `SESSION_NOT_FOUND` → 404、`SESSION_ALREADY_SUBMITTED` → 409、`ANSWERS_INCOMPLETE` → 422、`INVITE_TOKEN_INVALID` → 404、`AI_ALREADY_GENERATING` → 409、`AI_ANALYSIS_MISMATCH` → 500、`LONGITUDINAL_LINK_CONFLICT` → 409（2.11 版。`details.reason` を写す）、`LONGITUDINAL_PAIR_CHANGED` → 409（2.12 版。§2.4 と同じ文）、`VALIDATION_ERROR` → 422）。Firestore 由来の例外は `translateFirebaseError`（§2.4）で変換します。1.x 版の `lib/db/rpc-errors.ts` は廃止します。
- 複合インデックスは 02 §7 で定義済みです（本書のクエリは、02 §7.1 の Q1（改）・Q3・Q4・Q5（改）・Q6（改）・Q8〜Q11・Q-M7-1・Q-M7-2。必要なものは全て含まれる。Q14 は API では使わず、`firebase:verify` と結合テストのために残してある（§2.8）。使わなくなったクエリのインデックスは、M7 の PR-7.17 で定義から消した。2.18 版。2.0 版で本書が挙げた絞り込み組み合わせ用のインデックスは、D04-55 のメモリ上処理により不要になった）。クエリを追加するときは 02 §7.1 に行を足してから実装します。

### 8.5 `middleware.ts`

Edge ランタイムで動く `middleware.ts` では Firebase Admin SDK が動作しないため（00 D-31。実装時確認）、**セッション Cookie の有無だけ** を見て未認証を遮断します。Cookie の検証（`verifySessionCookie`）と認可は Node ランタイムの `requireAdmin`（Server Component・Route Handler）が行います（00 §3.3）。

| 項目 | 内容 |
|---|---|
| 適用パス（`matcher`） | `/admin/:path*`、`/api/v1/admin/:path*` |
| 判定 | Cookie `SESSION_COOKIE_NAME`（既定 `admin_session`）が **存在する** か。値の検証はしない（改ざん・期限切れ・失効は `requireAdmin` が 401 にする） |
| 認証不要パス（未認証でも遮断しない） | 下表。`matcher` は静的パターンしか書けないため、除外は関数本体で `PUBLIC_ADMIN_PATHS` に照合する |
| 未認証時 | 画面（`/admin/**`）→ `/admin/login?next=<元のパス>` へ 302。API（`/api/v1/admin/**`）→ 401 `UNAUTHENTICATED`（§2.4 の JSON） |
| 認可 | 行わない（役割・停止は `requireAdmin` で判定） |
| 受検者側、`/auth/**` | 適用しない（Cookie `tk_session` の検証は Route Handler 内。§2.5.2。`/auth/session`・`/auth/invite` は認証前に呼ばれる） |
| Cookie の更新 | 行わない（Firebase のセッション Cookie はサーバ側で更新できない。1.x 版の「Auth Cookie の更新」は廃止。D04-53） |
| セキュリティヘッダー | 01 に従う |

認証不要パス（01 の `PUBLIC_ADMIN_PATHS` と同じ内容。両者を常に一致させる）:

| パス | 理由 | そのページでの認可 |
|---|---|---|
| `/admin/login` | 認証画面自身。除外しないと自分自身へ無限リダイレクトする | なし（有効なセッション Cookie があれば画面側が `/admin` へ。06 §1.3） |
| `/admin/signup` | 招待リンクからの登録画面（`POST /auth/invite` を呼ぶ。§6.3） | Server Component が `validateInviteToken(q)` で事前検証（§8.3）。2.15 版: 事前検証はやめ、`q` の形（43 文字）だけを見る。リンクが使えるかどうかは、登録するときに `POST /auth/invite` が決める（11-8 §2.12.1） |
| `/admin/password-reset` | メールのリンク（`oobCode`）で開く画面。セッションを持たない（06 §3.3）。2.15 版: 今の本番のメールのリンクは Firebase の画面で開くが、画面は残すので、この表に置いたままにする（§6.4） | クライアント SDK の `verifyPasswordResetCode` |
| `/admin/results/[resultId]/print`（07 §9.4 の `print/page.tsx`。`print/layout.tsx` 配下のこのパスのみ） | PDF 生成の Chromium が **管理者 Cookie を持たずに** 開く印刷用ページ（§7.2、設計判断 D04-41） | 認可は `verifyPdfToken`（§7.2）で行う。トークンが無い・不正なら `notFound()` |

```ts
// middleware.ts（抜粋。Edge ランタイム。firebase-admin を import しない）
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_ADMIN_PATHS = [/^\/admin\/login$/, /^\/admin\/signup$/, /^\/admin\/password-reset$/, /^\/admin\/results\/[^/]+\/print$/];
const COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? "admin_session";   // Edge では lib/utils/env.ts を使わず直接読む（01 の起動時検証の対象外）

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_ADMIN_PATHS.some((re) => re.test(pathname))) return NextResponse.next();
  if (request.cookies.has(COOKIE_NAME)) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: { code: "UNAUTHENTICATED", message: "ログインが必要です", details: {} } },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const login = new URL("/admin/login", request.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = { matcher: ["/admin/:path*", "/api/v1/admin/:path*"] };
```

- 印刷用ページの除外は **パス形状だけ** で行い、`{resultId}` の形式検証や `token` の検証は middleware ではしません（トークン検証は印刷用ページ側の責務）。
- `/api/v1/admin/**` に除外パスはありません（PDF 生成 API `GET …/pdf` 自体は管理者 Cookie で認可する。§5.10）。
- middleware は「Cookie が無い利用者をログイン画面へ送る」利便性のためだけにあり、セキュリティ境界ではありません。Cookie を持つだけの偽リクエストは `requireAdmin` が拒否します。

## 9. 受検フロー以外の主要シーケンス

### 9.1 結果詳細の表示と比較

```mermaid
sequenceDiagram
    participant A as 管理者（ブラウザ）
    participant SC as Server Component /admin/results/{resultId}
    participant API as /api/v1/admin/results/{resultId}/comparison
    participant S as lib/services
    participant SCO as lib/scoring
    participant DB as Firestore（Admin SDK）
    A->>SC: ページ表示
    SC->>S: requireAdmin（verifySessionCookie → クレーム → adminUsers）→ getResultDetail
    S->>DB: results（organizationId 照合）+ respondents + aiAnalyses
    S->>DB: auditLogs result.view
    SC-->>A: 結果詳細（比較セクションは「比較組織を選択すると表示されます」）
    A->>API: GET ?scope=team&teamCode=A
    API->>S: getComparison
    S->>DB: results（対象。organizationId 照合）
    S->>DB: fetchPopulation({ organizationId, scope: { kind: "team", teamCode: "A" } })（組織の論理削除されていない全件を 6 項目に select し、selectPopulation で絞る。2.4 版）
    S->>SCO: compareWithPopulation（メモリ上）
    S->>DB: auditLogs result.comparison
    API-->>A: ComparisonDto（保存しない）
```

### 9.2 AI 解説の生成

```mermaid
sequenceDiagram
    participant A as 管理者（ブラウザ）
    participant API as POST …/ai-analysis/{kind}
    participant S as lib/services/ai-analysis
    participant P as lib/ai（AiProvider, 07）
    participant DB as Firestore（Admin SDK）
    A->>API: POST
    API->>S: generateAi(kind)
    S->>DB: results・respondents（可視性、表示上の役職、その種類の status 確認）
    S->>DB: トランザクション: results を読み、その種類が not_generated / failed / 滞留 / 読めない生成済みなら generating に update
    alt 条件不成立（別リクエストが先行）
        S-->>API: 409 AI_ALREADY_GENERATING
    else 遷移成功
        S->>P: generate(kind, input, { model, promptVersion, signal })
        alt 成功
            S->>DB: バッチ: aiAnalyses create + results（その種類）completed + auditLogs result.ai_generate
            S-->>API: 200 AiKindResponse
        else 失敗
            S->>DB: バッチ: results（その種類）failed + 理由 + auditLogs result.ai_generate
            S-->>API: 502 AI_GENERATION_FAILED
        end
    end
```

### 9.3 管理者のログインとログアウト

```mermaid
sequenceDiagram
    participant A as 管理者（ブラウザ）
    participant SDK as Firebase Auth クライアント SDK
    participant AUTH as Firebase Authentication
    participant SES as POST/DELETE /auth/session
    participant API as /api/v1/admin/**
    A->>SDK: signInWithEmailAndPassword(email, password)
    SDK->>AUTH: 認証
    AUTH-->>SDK: ID トークン
    A->>SES: POST { idToken }
    SES->>AUTH: verifyIdToken（失効チェック）、auth_time 5 分以内
    SES->>AUTH: createSessionCookie（7 日）
    SES-->>A: 200 + Set-Cookie admin_session
    A->>SDK: signOut()（ブラウザに認証状態を残さない）
    A->>API: POST /me/login-events（requireAdmin → auditLogs admin.login）
    A->>API: 以後の管理 API（Cookie）
    A->>SES: DELETE
    SES->>AUTH: revokeRefreshTokens(uid)（使えるセッションのとき。2.15 版）
    SES-->>A: 204 + Set-Cookie（削除）
```

## 10. 他分冊への引き渡し事項

| 宛先 | 事項 |
|---|---|
| 00（共通定義） | 2.0 版で確定した契約のうち 00 §4.2 に反映を依頼したもの（**2.1 版: 00 2.1 版に反映済み**）: (1) `GET /api/v1/admin/me` の「3 種のリンクを含む」は「受検リンク 2 種。管理者追加用リンクの平文は再発行の応答でだけ返す」（D04-56）。(2) `PATCH /api/v1/admin/me` の「氏名・メールアドレス・パスワードの変更」に「メール・パスワード変更は再認証 ID トークン必須、変更後は失効して再ログイン」（D04-47 改、D04-57）。(3) `POST /auth/invite` の本文は `{ inviteToken, name, email }`（パスワードなし。D04-58）。(4) §4.2 の認証処理表「パスワード再設定: 方式は 02・04 が確定」→「ブラウザの `sendPasswordResetEmail`。サーバ API なし」（D04-58）。(5) §3.3 `lib/auth/` に `admin-context.ts`・`respondent-session.ts` を追記（§8.1）。(6) セッション Cookie の有効期間は 7 日・延長なし（D04-53）。(7) `auditLogs` に `actorKind` と `details` を持つ（D04-61）。(8) エラーコード `ID_TOKEN_INVALID`・`SERVICE_UNAVAILABLE` の追加（§2.4）。それ以外の API パスは 00 §4.2 の一覧と一致している（本書 §3 が正）。**2.15 版（M7 の PR-7.13b）: 00 2.19 版に反映済み**: (1) は、管理者を追加するリンクをいつも返す形に、(2) は、氏名とメールアドレスだけで再認証と再ログインはメールアドレスの変更だけに、(3) は、本文に `password` を足す形に改めた（11-8 §3.7・§3.8・§3.11）。**2.17 版（M7 の PR-7.16）: 00 2.21 版に反映済み**: §4.2 の一覧に、お知らせの既読の `POST /api/v1/admin/me/announcements/{key}/dismiss` と、`GET /me` の `pendingAnnouncements`（§5.1・§5.13） |
| 01（構成） | **2.1 版: 01 2.1 版に反映済み**。環境変数の追加依頼はない（`SESSION_COOKIE_NAME`・`PDF_TOKEN_SECRET` は 00 §3.2 に掲載済み）。`middleware.ts` は Edge ランタイムで `firebase-admin` を import せず、`SESSION_COOKIE_NAME` を `process.env` から直接読む（§8.5。01 の起動時検証の対象から外す）。Vercel Firewall のルールに `POST /auth/session`（IP あたり 1 分 10 件）と `POST /auth/invite`（IP あたり 1 分 5 件）を追加（§2.8、§6）。Firebase コンソールの設定で本書が前提にするもの: メール＋パスワードのみ有効、自己登録の無効化、パスワードポリシー（8 文字以上・英字と数字。§5.1）、パスワード再設定メールのテンプレートとアクション URL（`/admin/password-reset`。§6.4）、Web API キーの HTTP リファラー制限（サーバからは Auth の REST API を呼ばない前提。D04-47 改）。Preview 環境ではアクション URL を固定できない点の扱い（06 §3.3 の実装時確認と共通）。**2.15 版（2026-12-29。10 K-62）: 01 2.12 版に反映済み**: パスワードポリシーは最小の長さ 8・「数字」を必須にする（01 §5.3）。アクション URL は本番では変えられなかったので、前提にしない（Firebase の画面で決める。§6.4）。承認済みドメインの本番のドメインを、再設定のメールの戻り先に使う（01 §4.2） |
| 02（データモデル） | **2.5 版（M7 の PR-7.5）: 02 2.7 版に反映済み**: `updatePersonAttributes`（`updateRespondentFlags` を置き換えた。02 §8.4）、`listResults` の射影の 8 項目と補い（02 §8.5）、`listUsageLogs({ viewer })`（Q5（改）・Q6（改）の全件。02 §8.6）、監査ログ `result.update_employment`・`result.update_staff_role` と `result.list` の `details`（02 §11）、Q5・Q6（registeredAt 順）と Q13 を使わなくなったこと（02 §7.1。インデックスは M7 の PR-7.17 で定義から消した。02 2.21 版）。**2.1 版: すべて 02 2.1 版に反映済み**（本書側は関数名・型名を 02 に統一）。2.0 版で依頼した内容の反映先: (1) リポジトリ関数 → 02 §8.2〜§8.6（`registerRespondent`、`markSessionStarted`、`saveAnswers`、`submitSession`、`updateRespondentFlags`、`softDeleteRespondent`、`rotateInviteToken`、`createAdminUser`、`saveAiAnalysis`、`markAiGenerationFailed`、`markAiGenerationStarted`、`fetchPopulation`、`listResults`、`getRespondentsByIds`、`getRespondentById`、`countRecentAuditLogs`、`countAiAnalysesSince`、`listUsageLogs`）。(2) `auditLogs.actorKind`・`details` → 02 §3.8。(3) `usageLogs.respondentKind` → 02 §3.7。(4) `results.aiGenerationStartedAt`・`aiGenerationError` → 02 §3.5、`aiAnalyses.generatedBy` → 02 §3.6（本書の `generatedByUid` を取り下げ）。(5) 複合インデックス → 02 §7 Q1〜Q14。(6) 招待トークンの形式 → base64url 43 文字（02 §9.7。本書の 16 進 64 文字を取り下げ）。(7) `lib/auth/session-cookie.ts`・`claims.ts` の関数名 → 02 §9.2・§9.11（`createAdminSessionCookie`、`verifyAdminSessionCookie`、`revokeAdminSessions`、`parseAdminClaims`。本書の仮置き名を取り下げ）。(8) 1.x 版の RPC と `rpc-errors.ts` の廃止 → 02 §14。(9) 実装時確認 → 02 §15.2 D02-38・D02-41・D02-42、09 §6.4。02 からの読み替えで本書が改めたもの: `POST /auth/invite` の途中失敗は `deleteUser` ではなく再要求で回復（D02-40。§6.3）、`emailVerified: true`（D04-37 改）、チーム・除外・削除はバッチ（02 §8.1）、AI 滞留時の `failed` 化でも監査ログが残る（§5.9）。**2.15 版（M7 の PR-7.13b）: 02 2.18 版に反映済み**: 招待のリンクからの登録は、入力のパスワードと `emailVerified: false` で作る（02 §9.7。上の `emailVerified: true` は運用のスクリプトだけになった）、招待トークンの移行の手順（02 §3.1）。**2.17 版（M7 の PR-7.16）: 02 2.20 版に反映済み**: `markAnnouncementDismissed()` を呼ぶ API（02 §3.2・§8.2・§8.3）、既読を監査ログに書かないこと（02 §11）、既読の読み取りと書き込みの回数（02 §12） |
| 03（採点） | **2.1 版: 03 1.4 版で確認済み**。`InvalidAnswerMapError` → 422 `ANSWERS_INCOMPLETE`、`EmptyPopulationError` → 409 `POPULATION_EMPTY` に変換（§4.5、§5.5）。`ComparisonResult` は丸めずに `ComparisonDto` に載せる。`assessmentSessions.answers` の map（文字列キー）は 02 の `submitSession()` が `toAnswerMap()` で数値キーに変換してから `assertAnswerMap` に渡す（03 §2.1 の「そのまま渡してよい」は文字列キーでも動く前提だが、本書は数値キーに揃える）。`lib/masters/exam-pages.ts`（§4.4 D04-46）は 03 の `QUESTION_PAGE_LAYOUT` と `ACTIVE_QUESTIONS` を import する純関数で、03 の `lib/masters/` に置く（05 の `lib/presentation/exam-pages.ts` は再エクスポート）。**2.3 版: 03 1.5 版に合わせ、`lib/masters/exam-steps.ts`（`QUESTION_STEP_SIZES` と `ACTIVE_QUESTIONS` から `EXAM_STEP_COUNT`・`questionNosOfStep`）に置き換えた** |
| 05（受検者画面） | **2.3 版: 05 2.0 版（11-1）に合わせた**: (a) `PUT …/answers` は `{ stepNo, answers }`（1〜41 問。D04-18・D04-19 改）、(b) `SessionProgressDto.lastSavedStepNo`・`AnswersSavedDto.stepNo`、(c) 受験者登録の画面は `GET organizations/{id}` と `resumable` を使わない（D04-43 改）、(d) 送信のあとの 2 秒の待ちは画面（§4.5）、(e) `ANSWERS_INCOMPLETE` は `missing[0]` のステップへ（§4.5）、(f) 電話番号は必須と 30 文字の上限だけ（D04-06 改）。以下は 2.2 版までの記録。**2.1 版: 05 1.4 版で `lastSavedPageNo` を反映済み**。2.0 版で **受検者 API の契約は変更なし**（パス・入出力・エラーコード）。05 1.3 版（D05-38）の読み替え（文書 ID の形式、`sessionTokenHash`、`answers` map の部分更新、`SESSION_NOT_FOUND` の条件）は本書 §2.1・§2.5.2・§4.4・§4.5 と一致していることを確認した。追加: 503 `SERVICE_UNAVAILABLE`（§2.4）は E-03（保存失敗の再試行）と同じ扱いでよい。画面遷移と API の対応、05 §7.1・§9・D05-26 の読み替え（1.1〜1.2 版で確定済み）は変更なし: (1) 401 `RESPONDENT_TOKEN_INVALID` / `RESPONDENT_TOKEN_EXPIRED`（D04-42）、`details.missing`。(2) 404 `SESSION_NOT_FOUND` は送信トランザクション内でのみ。(3) `answers` は昇順配列（D04-44）、`resumePageNo` は含めない。(4) `POST …/start` の応答は `SessionStartedDto`（D04-45）。(5) `PUT …/answers` の `pageNo` とページ所属の検証（D04-18 改）。(6) `SessionCreatedDto`。(7) `SessionSubmittedDto` の `nextUrl`。(8) Server Component は `requireRespondentSessionFromCookies(sessionId)` を呼ぶ |
| 06（管理者画面） | **2.5 版（M7 の PR-7.5）**: 回答一覧 `ResultListDto`（§5.3）・受検者の更新 `PersonUpdatedDto`（§5.6）・利用履歴 `UsageLogListDto`（§5.8）は、M7 の PR-7.6 の新しい回答一覧の画面（11-2 §2）が使う（一覧は Server Component の `listResultRows`、更新は `updatePerson()`、利用履歴は全件の `fetchUsageLogs()`）。**2.6 版（M7 の PR-7.6）: 06 1.8 版に反映済み**（06 §3.4・§3.4.7 を 11-2 の要約と参照に改め、§8.1・§8.2 を新しい画面の使い方にした。旧 `listResults(ctx, query)`・`PagedDto`・`ResultListItemDto` は消した）。**2.7 版（M7 の PR-7.7a）: 06 1.9 版に反映済み**（組織内分類 `ClassificationDto`（§5.7。人の一覧）は、作り直した組織内分類の画面（06 §3.6、11-3 §2）の Server Component が `getClassification(ctx)` で受け取り、集計と絞り込みは画面で行う。1.x 版から継続の読み替えのうち組織内分類の `socialStyle` / `aptitudeType` / `members` は使わなくなった）。**2.8 版（M7 の PR-7.7b）: 06 1.10 版に反映済み**（在籍・退職 `EmploymentDto`（§5.7。人の一覧と基準日）は、新設した在籍・退職の画面（06 §3.8、11-3 §2.13〜§2.17）の Server Component が `getEmployment(ctx)` を直接呼んで使い、変更ダイアログの保存は §5.6 の `updatePerson()` の `employment` を使う）。**2.1 版: 06 1.4 版に反映済み**。06 1.3 版 §8.2 の依頼への回答: (1) `POST /auth/invite` の本文は `{ inviteToken, name, email }` で確定。パスワード再設定メールは **画面（クライアント SDK `sendPasswordResetEmail`）が送る**（06 §3.2 の (1) はそのまま。D04-58）。(2) `POST /auth/session` は有効な ID トークンに対して常に Cookie を発行し、停止中・未所属の判定は `requireAdmin()` に委ねる（D04-54。06 §3.1 の前提どおり。応答は `{ expiresAt }`）。(3) `DELETE /auth/session` は 204。他端末のセッションも失効する（§6.2）。(4) `PATCH /api/v1/admin/me` は **即時反映・`pendingEmail` なし**（D04-57）。現在のパスワードの検証は画面側の再認証（`signInWithEmailAndPassword` → `getIdToken` → `signOut`）で得た `reauthIdToken` を本文に入れる方式（D04-47 改。`currentPassword` は API に送らない）。メール・パスワード変更後は応答の `reloginRequired: true` とともに Cookie が削除されるので、T-36 相当の案内でログイン画面へ遷移する。T-32（確認メール）は不要。(5) `admin.login` は `login-events` のまま（D04-24 改）。**2.0 版の Dto の変更**: `MeDto.links.adminInvite` は常に `null`、`adminInviteIssuedAt` を追加（D04-56。招待リンクは owner が「再発行」した応答の `adminInvite` をその場で表示・コピーさせる。`admin` には表示できない。1.x 版 D04-22 の取り下げ）。`AdminUserItemDto` に `email` を追加（§5.11。管理者一覧に表示してよい）。`MeDto.email` は `string \| null`。`PATCH /me` の応答型は `MeUpdatedDto`。§2.4 に 401 `ID_TOKEN_INVALID`（`POST /auth/session` の失敗。T-24 でよい）と 503 `SERVICE_UNAVAILABLE`（`Toast` で再試行を促す）を追加。**1.x 版から継続の読み替え（変更なし）**: 結果詳細 `aiAnalysis.status` / `error` / `latest`、`availableTeamCodes` 不採用（D04-48）、組織内分類 `socialStyle` / `aptitudeType` / `members`、利用履歴 `name`、管理者一覧 `adminUserId`、回答一覧の `aptitudeType` / `socialStyle` / `aiGenerationStatus`（D04-27）、比較の `populationSize` / `includesSubject`（D04-29）、象限は所属分類（D04-33）、削除の 404 時は一覧再取得（D04-30）。**2.15 版（M7 の PR-7.13b）: 06 1.20 版に反映済み**: `MeDto.links.adminInvite` はいつも表示するリンクになり、`adminInviteIssuedAt` は無くなった（§5.1）。`POST /auth/invite` は `password` を受け取り、画面は続けてログインする（§6.3。上の (1) の、画面が再設定のメールを送る形は無くなった）。`PATCH /me` は氏名とメールアドレスだけ（上の (4) のパスワードの分は無くなった）。**2.17 版（M7 の PR-7.16）: 06 1.23 版に反映済み**: `MeDto.pendingAnnouncements` を、管理画面のページが新機能のお知らせの部品に渡す（06 §2.3・§2.4）。「閉じる」で `dismissAnnouncement(key)`（06 §10.4）を呼び、失敗しても通知しない（§5.13）。**2.19 版（管理画面の小さな直し。PR #44）: 06 1.25 版に反映済み**: 「ログアウト」は、`DELETE /auth/session` の 204 のときだけログイン画面へ移る（§6.2、06 §3.7） |
| 07（AI・PDF） | **2.1 版: 07 1.4 版に反映済み**。`AiProvider.generate()` は `signal`（240 秒）を受け取る（D04-38）。生成の状態遷移・滞留判定は §5.9 のとおり service が担い、provider は生成のみ。`aiGenerationError` は 07 §4.6 の `AiFailureReason` + service 側の `internal_error`（§5.9 手順 7）。`aiAnalyses` の作成と `results` の更新と監査ログは 1 バッチ（07 §7.1 と一致）。`generatedBy` は 07 の名前のまま `aiAnalyses.generatedBy` に保存（02 §3.6。本書の `generatedByUid` は取り下げ）。PDF は `issuePdfToken` / `verifyPdfToken`（§7.2。ペイロードの `adminUserId` → `adminUid`、`role` を追加）を使い、印刷用ページ（`lib/services/print-data.ts`）は Admin SDK でデータ取得し、`assertVisibleToAdmin` と同じ判定関数でトークンの `organizationId`・`role` に対する可視性を再検証する（07 §9.4 と一致）。`middleware.ts` からの `/admin/results/[resultId]/print` の除外は §8.5 で維持（D04-41）。非同期化する場合は POST を 202 に変える（§7.1）。日次上限は `aiAnalyses` の `count()` 集計（成功件数。07 §6.4 の「失敗は上限を消費しない」と一致）。**2.9 版（M7 の PR-7.9）: 07 1.8 版に反映済み**: 種類ごとの API（§5.9）、`AiProvider.generate(kind, …)` と種類ごとの `max_tokens`（`AI_MAX_TOKENS`。§7.1）、ログ `ai.generate` の `kind`・`maxTokens`、日次上限の廃止（K-25。§2.8）。PR-7.12 までの PDF の AI 解説は採用向けの表示だけ（11-6 §2.12）。**2.13 版（M7 の PR-7.12）: 07 1.12 版に反映済み**: PDF の API（§5.10。画面の状態のクエリ・氏名を入れたファイル名・0 人の 409 の廃止）と印刷トークンの `view`（§7.2）。PDF の作り方と印刷用ページは 11-5 が正で、07 §9 はその要約と参照（全画面の PDF の AI 解説は表示中のタブの 1 種類。11-5 §2.5.6） |
| 08（テスト） | **2.5 版（M7 の PR-7.5）: 08 2.7 版に反映済み**: 結合テスト M7-list-21〜30・32・33（11-2 §5.2）と I-20〜I-22・I-31・I-32・I-36・I-50 の改め、PF-08（1,000 件の一覧と更新の時間。D04-55 の目安の検証）。**2.7 版（M7 の PR-7.7a）: 08 2.9 版に反映済み**: 結合テスト M7-zaiseki-24・25・27〜30（11-3 §5.2。27〜29 は組織内分類の分）と I-22 の改め（`includeExcluded` は「付けても同じ応答」）、PF-09（1,000 件の組織内分類の時間。M7-zaiseki-46 の組織内分類の分）。**2.8 版（M7 の PR-7.7b）: 08 2.10 版に反映済み**: 結合テスト M7-zaiseki-26 と 27〜29 の在籍・退職の分（11-3 §5.2）と I-31 の改め（`employment.view`）、PF-10（1,000 件の在籍・退職と、変更ダイアログの保存の後の読み直しの時間。M7-zaiseki-46 の在籍・退職の分）。**2.1 版: 08 2.1 版に反映済み**（観点 (1)〜(15) は 08 §5・§8 の I-xx / PF-xx に対応）。結合テスト（Firebase Emulator Suite。00 D-33）の観点: (1) `admin` で幹部の結果が一覧・詳細・分類・履歴・比較対象の詳細のいずれでも 404／非表示になり、母集団には含まれる（`fetchPopulation`）。(2) 二重送信で片方が 409（トランザクションの競合）。(3) 比較 API を 2 回呼んでも Firestore に比較値のフィールド・文書が増えない。(4) `POPULATION_EMPTY`。(5) 期限切れ Cookie で 401 `RESPONDENT_TOKEN_EXPIRED`、Cookie なしで 401 `RESPONDENT_TOKEN_INVALID`。(6) `AI_ALREADY_GENERATING` の同時実行。(7) 監査ログの action ごとの記録有無（§2.6 の表。`admin.signup` は `POST /auth/invite` 直後に 1 件、`login-events` を複数回呼んでも増えない、`session.submit` / `respondent.delete` / `organization.rotate_invite_token` が本処理と同じバッチで残る）。(8) `PUT …/answers` でページに属さない設問番号が 422、`answers` map がページ外のキーを保持したまま部分更新される。(9) `GET /api/v1/admin/admin-users` が `admin` で 403 `ROLE_REQUIRED`、owner で削除済みを除く全員を `email` 付きで返す。(10) `PATCH /api/v1/admin/me` のパスワード変更後に旧 Cookie が 401 になり（`revokeRefreshTokens`）、`reauthIdToken` の `uid` 不一致・`auth_time` 超過で 422。(11) 印刷用ページが管理者 Cookie なし + 有効トークンで 200、トークンなしで 404、他組織の `resultId` を含むトークンで 404。(12) `POST /auth/session` が `auth_time` の古い ID トークンを 401 にし、発行された Cookie で `requireAdmin` が通る。`DELETE /auth/session` 後に同じ Cookie が 401。(13) `PATCH /respondents/{id}` 後に `respondents` と `results` の `teamCode` / `isExcluded` が一致（00 D-34）。(14) `admin` の一覧・分類・履歴で `respondentKind == "applicant"` 条件が効く（`usageLogs.respondentKind`）。(15) 未定義の複合インデックスが Emulator の警告で検出されない（§8.4 の一覧）。性能: 1 組織 1,000 件の `results` で一覧・比較・分類の応答時間を測る（D04-55 の目安の検証）。**08 §2.4 PR-3.1・§2.5 PR-4.1 の service ファイル名は本書 §8.1 に合わせて改版済み**（`answers.ts` → `answer-saving.ts`、`results.ts` → `result-list.ts` + `result-detail.ts`、`respondents.ts` → `respondent-management.ts`、`usage-logs.ts` → `usage-log-list.ts`。`organization-lookup.ts`、`session-progress.ts`、`invite-acceptance.ts`、`admin-session.ts`、`visibility.ts`、`firebase-errors.ts` を追加。D04-52）。08 PR-2.2 の `lib/db/{server-client,service-client,browser-client}.ts` は 00 §3.3 の `lib/firebase/{admin,client}.ts` + `lib/db/{collections,repositories,mappers}` に読み替える。**2.9 版（M7 の PR-7.9）: 08 2.14 版に反映済み**: 結合テスト M7-ai-24・25・27・28・32〜34・36（11-6 §5.2。I-40〜I-44・I-48 の観点は新しい API のパスと種類で残した。I-42 の周辺に 429 のテストは無かったので M7-ai-25 を足した）と I-47 の改め。**2.15 版（M7 の PR-7.13b）**: 結合テスト M7-misc-21・22・24（11-8 §5.2）。上の (10) は、メールアドレスを変えたあとの観点に改めた。**2.17 版（M7 の PR-7.16）**: 結合テスト M7-misc-26（既読の API と、`GET /me` の `pendingAnnouncements`。11-8 §5.2）と、単体 M7-misc-04（出すお知らせの決め方） |

## 11. 未確認事項・設計判断一覧

00 §8 の ID（D-xx）と 01〜03 の ID を踏襲したものに加え、本書で行った判断を `D04-xx` として列挙します。

| ID | 区分 | 内容 | 本書での仮置き・判断 | 影響分冊 |
|---|---|---|---|---|
| D-11 | 決定済み（10 K-04）・未確認（要件定義書 §12: 確認ダイアログ） | 削除の論理／物理、確認ダイアログ | 論理削除（3 文書を同一トランザクション。§5.6）。物理削除は行わない。画面で確認後に DELETE（API は本文なし） | 06 |
| D-12 | 設計判断 | `q` / `p` パラメータの踏襲 | 受検リンクは `GET /api/v1/admin/me` の `links` で組み立てる（`q` は `organizations` の文書 ID） | 05、06 |
| D-16 | 未確認（要件定義書 §12） | 中断・再開 | Cookie `tk_session` + `GET …/sessions/{id}` で再開。同一ブラウザのみ | 05 |
| D-05／D-06 | 決定済み（10 K-01） | 母集団に本人・幹部を含める | `fetchPopulation()` の結果をそのまま使い、`includesSubject` を応答に含める | 06 |
| D04-01 | 設計判断 | Server Component から service を直接呼ぶ場合も閲覧系の監査ログを service 内で書く | API 経由と同じ記録が残る | 06 |
| D04-02 | 設計判断（2.0 版で補足） | 全 Route Handler を Node.js ランタイムに固定 | `export const runtime = "nodejs"`。Admin SDK は Edge で動かないため `middleware.ts` では使わない | — |
| D04-03 | 設計判断（2.0 版で改） | 文書 ID の形式（`^[A-Za-z0-9]{1,128}$`）でないパスパラメータは 404 | 400 にしない。1.x 版の UUID から変更（00 §4.1） | 05、06 |
| D04-04 | 未確認（要件定義書 §6.2 A-02 にページングの記載なし）。2.5 版で改めた | 一覧のページング | 2.5 版から、回答一覧・利用履歴の API はページングせず全件を返す（表示の上限は画面。11-2 §2.8・§3.5・§3.8）。2.4 版までは `pageSize` 既定 50、上限 200 | 06、11-2 |
| D04-05 | 設計判断 | zod スキーマの置き場所 | `lib/services/schemas/` に集約。02 の文書スキーマと値の制約を共有する | 02、08 |
| D04-06 | 決定済み（10 K-39 Q-17・K-42。2.3 版で改めた） | 電話番号の形式 | 必須と、前後の空白を除いて 30 文字の上限だけ。書式・桁数を検査せず、正規化しない（11-1 §2.2.5）。2.2 版までは全角→半角正規化のうえ `^[0-9+()\-]{8,20}$` | 05 |
| D04-07 | 設計判断（2.0 版で補足） | 他組織・削除済み・admin に対する幹部データは 404 | 403 と区別しない。判定は `assertVisibleToAdmin`（service のコード。RLS の代替） | 06、08 |
| D04-08 | 設計判断 | AI 生成失敗は 502 | 自システム障害（500）と区別 | 07 |
| D04-09 | 設計判断（2.0 版で改） | 停止・未登録の判定 | `requireAdmin` が毎回 `adminUsers/{uid}` を 1 件読み、`isSuspended` / `deletedAt` / `organizationId`・`role` の一致を見る。クレーム不正・不一致は 403 `ADMIN_NOT_REGISTERED`（02 §9.5 も 2.1 版で 403 に統一）。1.x 版の「サービスロールを使う」は不要になった | 02、06 |
| D04-10 | 設計判断 | 受検者トークンの有効期限 | 7 日・保存と `start` のたびに延長（00 D-32、10 K-04「再開できる期間」）。Cookie の `Expires` を `tokenExpiresAt` に一致させる | 01、05 |
| D04-11 | 設計判断（2.0 版で補足） | 監査ログの追記失敗で本処理を失敗させない | 閲覧系のみ（単独追記）。更新系は本処理と同じバッチ／トランザクションのため分離しない。`logger.warn` で記録し監視対象 | 01、08 |
| D04-12 | 設計判断（1.2 版で改） | `POST …/start` と action `session.start` を追加 | `startedAt` の記録。設問ページへの遷移は 05 D05-32 に従い **成功時のみ** | 02、05 |
| D04-13 | 設計判断（2.0 版で補足） | 受検者登録のレート制限に使う IP の保存先 | `auditLogs.ipAddress` を `count()` 集計（`countRecentAuditLogs`）。複合インデックスは 02 Q11 で定義済み | 01、02 |
| D04-14 | 設計判断 | Route Handler の共通ラッパー `handle()` | 採番・ログ・エラー変換（Firebase 由来を含む）を一元化 | 08 |
| D04-15 | 設計判断 | 受付停止のためのフィールドは設けない | `deletedAt == null` のみで判定（受付停止は組織の論理削除） | 02 |
| D04-16 | 設計判断（推定を含む） | 同一人物の重複登録を抑止しない | 要件に無い。「既存では登録のたびに User レコードが作られる（要件定義書 §8.1）ため再登録は別レコードになる」は推定（要件定義書・付録に再登録時の扱いの記載なし）。同一ブラウザからの再訪は `resumable`（§4.1）で再開を促す | 05 |
| D04-17 | 設計判断（2.0 版で改。2.1 版で関数名を 02 に統一。2.3 版で 3 文書に） | 受検者登録の 3 文書（受検者・セッション・監査ログ）を 1 バッチで作る 02 の `registerRespondent()`（§4.2.2）。利用履歴は送信の確定で作る | 1.x 版の RPC `register_respondent()` を Admin SDK の WriteBatch に置き換え。関数の実体は 02 §8.4 | 02 |
| D04-18 | 設計判断（1.1 版で改。2.3 版で改） | 回答保存の入力はステップ番号 `stepNo`（1〜4。11-1 §3.4.2）。設問番号が `stepNo` のステップに属することをサーバで検証する（422） | 対応は `lib/masters/exam-steps.ts`（D04-46）。`lastSavedStepNo`（02 D02-37）は参考値。2.2 版までは通しページ番号 `pageNo`（1〜20）と `lastSavedPageNo` | 03、05 |
| D04-19 | 設計判断（2.3 版で改） | ステップ内の部分保存を許可（1 回 1〜41 問） | 画面は選んだ時点で未送信の選択を送る（11-1 §2.4.5）。未回答チェックは画面と送信 API | 05 |
| D04-20 | 設計判断 | 送信 API は回答を受け取らない | 最終ページも `PUT …/answers` で保存してから `POST …/submit` | 05 |
| D04-21 | 設計判断（2.0 版で改） | 管理者 API の認可はすべて service のコードで行う（§5 冒頭の 3 点） | 1.x 版の「RLS を第 4 層として効かせる」は Firebase に無い。`organizationId` の等価条件・取得後の照合・幹部可視性を全 service で必ず行い、08 で検証する | 02、08 |
| D04-22 | 取り下げ（2.0 版。D04-56 に置き換え） | 管理者追加用リンクを `admin` にも表示 | ハッシュしか保存しないため `GET /me` で平文を返せず、再発行は owner 限定のため `admin` には表示できない。2.15 版: 10 K-30 で、平文も保存して全管理者にいつも表示することになった（§5.1） | 06、11-8 |
| D04-23 | 未確認（要件定義書 §6.2 A-12。2.0 版で拡大） | パスワード変更時の現在のパスワード入力 | パスワードとメールアドレスの変更時に、現在のパスワードによる再認証を必須にする。依頼主確認事項。2.15 版: パスワードは再設定のメールで変えることになり（10 K-39 Q-21）、再認証はメールアドレスの変更だけになった | 06、11-8 |
| D04-24 | 設計判断（2.0 版で改） | `admin.login` の記録方法 | ログイン成功直後にブラウザが `POST /api/v1/admin/me/login-events` を呼ぶ方式を維持。`POST /auth/session` ではクレームと `adminUsers` を検証しない（D04-54）ため `organizationId` を確定できない | 06 |
| D04-25 | 設計判断（2.0 版で補足） | 招待トークン再発行 API を追加 | `POST /api/v1/admin/organization/invite-token`（owner のみ）。2.0 版では平文を得る唯一の手段。2.15 版: 平文は `GET /me` でもいつも返す（§5.1・§5.2） | 06、11-8 |
| D04-26 | 設計判断（2.5 版で改めた） | 一覧の検索は氏名と電話番号の部分一致 | 2.5 版から画面で正規化して判定する（11-2 §2.7）。API はクエリを受け取らない。2.4 版までは API の `q` でメモリ上で判定（2.5 版まで今の画面の旧 `listResults` が同じ判定を使い、2.6 版で消した） | 06、11-2 |
| D04-27 | 設計判断（2.5 版で改めた） | 一覧の行の項目 | 2.5 版から `aptitudeType` を返し、`socialStyle`・`aiGenerationStatus`・`kind` は返さない（新しい一覧で使わない。11-2 §3.5）。2.4 版までは `results` 文書にあり追加の読み取りが無いため 3 つを含めていた | 06、11-2 |
| D04-28 | 設計判断（00 §3.1 の例外） | `scores` と比較応答の指標キーは `TraitKey` 等の snake_case 識別子をそのまま使う | `results` 文書の map のキー・マスタ・画面で同じ文字列（00 §2.1） | 06、07、08 |
| D04-29 | 設計判断 | 比較応答に `includesSubject` を含める | D-05（K-01 で決定）を画面で説明可能にする。2.13 版: 画面は M7 の PR-7.8a から人数だけを出し、`includesSubject` を使わない（API には残す。11-4 §2.6、10 K-39 Q-27。§5.5） | 06、11-4 |
| D04-30 | 設計判断 | 削除済みへの DELETE は 404 | 冪等な 204 にしない | 06 |
| D04-31 | 設計判断（00 §5。2.0 版で改。2.7 版で K-29 を引いた） | 組織内分類の人数は閲覧者の可視範囲で数える（admin は幹部（既存スタッフ）を含まない。10 K-29） | クエリ条件 `respondentKind == "applicant"` で除外して数える。owner と admin で人数が異なり得る。2.7 版から同じ人の受験は代表の受験で数えるので、`admin` には既存スタッフの受験でつながりが切れる（§5.7 の手順 2）。2.8 版: 在籍・退職（`GET /api/v1/admin/employment`。11-3 §3.3）も同じ人を同じ閲覧範囲で数える | 06、11-3 |
| D04-32 | 決定済み（10 K-39 Q-24。2.7 版で改めた） | 組織内分類の集計に除外者を含めるか | 含めない。除外した受験は数えず、一覧にも出さない。クエリ `includeExcluded` は廃止した（付いていても無視し、422 にしない）。2.6 版までは含めていた（`includeExcluded` 既定 true の仮置き） | 06、11-3 |
| D04-33 | 設計判断（付録C §8） | 組織内分類の象限は適性タイプの所属分類で決める | `results.socialStyle` は使わない | 06 |
| D04-34 | 設計判断 | `generating` の滞留は 10 分で `failed` に戻す | 関数打ち切りからの復旧 | 07 |
| D04-35 | 設計判断（2.13 版で取り下げた） | PDF で `scope` 指定かつ母集団 0 件は 409 | 画面側で `scope` を外して再要求。2.13 版（M7 の PR-7.12。11-5 §1.3・§2.4.4・§3.4。10 K-26）で取り下げた: 0 人の比較組織も `scope` を付けて要求し、PDF は 0 人の表示のまま写す（409 にしない。§5.10。11 総論 2.5 の表） | 06、07、11-5 |
| D04-36 | 設計判断（2.0 版で改。2.1 版で 02 に統一） | `admin.signup` は招待受理 `POST /auth/invite` が呼ぶ 02 の `createAdminAccount()` が `adminUsers` 作成に続けて書く（§6.3） | `actorUid` には `createUser` の戻りの `uid` を入れる。`login-events` では書かない。同一バッチではないが各手順は冪等（D02-40） | 02、06、08 |
| D04-37 | 設計判断（2.0 版で改。2.1 版で 02 に統一） | 招待経由の管理者は `emailVerified: true` で作成し（02 §9.7）、メールアドレスの実在確認はパスワード再設定メールで兼ねる（`emailVerified` を認可に使わない） | 招待リンクの所持を組織との関係の証明とみなす点は同じ。依頼主確認事項。2.15 版: 登録する人がパスワードを決める形になり（10 K-39 Q-22）、招待のリンクからの登録は `emailVerified: false` で作る（§6.3） | 02、06、11-8 |
| D04-38 | 設計判断 | AI provider 呼び出しに 240 秒の AbortSignal | `maxDuration` 300 の内側で確実に `failed` へ | 07 |
| D04-39 | 設計判断 | 印刷用ページの認可は HMAC 署名付き短命トークン | Firestore に保存しない。120 秒。ペイロードに `adminUid`・`role`。2.13 版: ペイロードに画面の状態 `view`（必須。1024 文字まで）を足した。印刷用ページは画面の状態をトークンからだけ読む（§7.2、11-5 §3.5） | 07、11-5 |
| D04-40 | 設計判断 | 環境変数 `PDF_TOKEN_SECRET`（PDF 印刷トークンの HMAC 鍵。サーバ専用・秘匿） | 32 バイト以上の乱数。00 §3.2 に掲載済み。Firebase のサービスアカウント鍵から派生させない | 00、01 |
| D04-41 | 設計判断（07 §9.4 との整合） | `middleware.ts` の未認証遮断から `/admin/results/[resultId]/print` を除外する（§8.5） | 印刷用ページは管理者 Cookie を持たない Chromium が開くため。認可は `verifyPdfToken`（§7.2）。除外はパス形状のみで判定し、01 の `PUBLIC_ADMIN_PATHS` と一致させる | 01、07、08 |
| D04-42 | 設計判断（05 D05-26 の確定） | 受検者 API の 401 は `RESPONDENT_TOKEN_INVALID` と `RESPONDENT_TOKEN_EXPIRED` の 2 つ | 期限切れだけ「登録し直し」の案内に分けられるようにする。`SESSION_NOT_FOUND` は送信トランザクション内のみ（§2.4） | 05、08 |
| D04-43 | 設計判断（05 §6.3 の要求） | 受検リンク再訪時の再開判定 `findResumableSession`（§2.5.2）を追加し、`GET organizations/{organizationId}` の応答 `resumable` で返す | Cookie のトークンハッシュだけで `draft` セッションを 1 件引く（`sessionTokenHash` の等価クエリ）。組織・区分・期限・状態が合わないときは `null`。個人情報は返さない。2.3 版から受験者登録の画面はこの API と `resumable` を使わない（画面を開いた時点では組織を確かめず、再開の案内も出さない。11-1 §2.2.1・§3.4.4）。API と `findResumableSession` は残す | 02、05 |
| D04-44 | 設計判断（05 §7.1 との差） | `SessionProgressDto.answers` は `{ questionNo, choiceCode }` の昇順配列（`Record` ではない）。`resumePageNo` は応答に含めない | `answers` map（00 D-29）は API 境界で配列に変換する。再開位置は 05 D05-08 のとおり画面側が導出 | 05 |
| D04-45 | 設計判断（05 §6.1・§7.1 との整合） | `POST …/start` は `tokenExpiresAt` を 7 日延長して Cookie を再発行し、応答は `SessionStartedDto` | 直後の設問ページは Server Component が `getSessionProgress` で初期表示するため、回答を応答に含める必要がない | 01、05 |
| D04-46 | 設計判断（2.3 版で改） | `stepNo` と設問番号の対応（`EXAM_STEP_COUNT`・`questionNosOfStep`）は `lib/masters/exam-steps.ts`（03 側）に置き、画面のステップの定義は 05 の `lib/presentation/exam-steps.ts` が作る | service は `lib/presentation/` を import しない（層の依存方向）。例外: 入力の上限の定数（`NAME_MAX_LENGTH`・`PHONE_MAX_LENGTH`。I/O の無い定数だけ）は、画面の検査と同じ値を 1 か所に置くため、`lib/services/schemas/respondent.ts` が `lib/presentation/registration-rules.ts` から読む（§4.2、11-1 §3.4.1・§3.5。`lib/db/schemas/values.ts` が `lib/presentation/employment.ts` の `isValidCalendarDate` を読むのと同じ扱い。11 総論 8.3 の 4）。2.2 版までは `lib/masters/exam-pages.ts`（`pageNo` ⇄ `step` / `page` と `questionNosOfPage`） | 03、05 |
| D04-47 | 設計判断（2.0 版で改） | 現在のパスワードの検証はブラウザの再認証で得た ID トークン（`reauthIdToken`）をサーバで `verifyIdToken` し、`uid` 一致と `auth_time` 5 分以内を確認する（§5.1） | Admin SDK にパスワード照合が無く、Auth の REST API をサーバから呼ぶ方式は Web API キーの利用制限と衝突する。セッション Cookie は書き換えない。`currentPassword` は API に送らない。2.15 版: 使うのはメールアドレスの変更だけ | 06、08 |
| D04-48 | 設計判断（06 D06-09 の任意項目） | 結果詳細の `availableTeamCodes` は採用しない | 閲覧者の可視範囲で数えたチーム人数は `fetchPopulation()` の母集団（幹部を含む）と食い違い、比較の `populationSize` と異なる値を画面に出すことになる。06 は全チームを同じ表記で表示 | 06 |
| D04-49 | 設計判断（06 D06-20 の依頼を採用。要件定義書 §6.2 A-12 に管理者一覧の記載なし。未確認。2.0 版で改） | `GET /api/v1/admin/admin-users`（§5.11）を追加 | owner／super_admin 限定、読み取り専用。2.0 版でメールアドレスを含める（Admin SDK `getUsers` で引ける。00 §2.2） | 06、08 |
| D04-50 | 設計判断（00 §4.2。2.0 版で改） | 役割変更・利用停止・管理者削除の API は本フェーズでは提供しない（§5.12） | クレーム更新とセッション失効を伴い、オーナー自身の締め出しの保護が要る。運用者が `scripts/set-admin-role` で実施し監査ログを残す | 02、06 |
| D04-51 | 設計判断（2.0 版で改。2.1 版で 02 に統一） | 管理者追加は公開サインアップ無効 + `POST /auth/invite` が 02 の `createAdminAccount()`（`createUser` + `setCustomUserClaims` + `adminUsers` 作成 + `admin.signup`）を呼ぶ（§6.3） | 1.x 版の DB トリガー `handle_new_auth_user()` は廃止。クレーム付与・文書作成に失敗した場合は同じメールアドレスでの再要求で回復（02 D02-40。2.0 版の `deleteUser` 補償は取り下げ）。2.15 版: 登録する人が決めたパスワードを渡す。カスタムクレームだけが付いて止まった人は、再要求では回復しない（§6.3 の手順 4） | 01、02、06 |
| D04-52 | 設計判断（2.0 版で補足） | `lib/services/` のファイル名は本書 §8.1 が正 | 08 PR-3.1・PR-4.1 の読み替え（§10）。2.0 版で `admin-session.ts`、`visibility.ts`、`firebase-errors.ts` を追加 | 08 |
| D04-53 | 設計判断（2.0 版）・未確認（要件定義書 §12: ログイン保持期間） | 管理者セッション Cookie の有効期間 | 7 日・延長なし（Firebase のセッション Cookie はサーバ側で更新できない。`expiresIn` の上限 14 日は実装時確認）。`middleware.ts` は Cookie の更新を行わない。ログアウト・パスワード変更の失効は利用者単位（他端末も失効）。依頼主確認事項。2.15 版: パスワードは再設定のメールで変えるようになった。ほかの端末のセッションは、サーバでなく Firebase が失効させる（E2E で、前のセッションの API が 401 になることを確かめた。Auth Emulator。本番では確かめていない） | 01、02、06 |
| D04-54 | 設計判断（2.0 版。06 §8.2 の依頼 (2) への回答） | `POST /auth/session` はクレーム・`adminUsers` を検証せず、有効な ID トークン（`auth_time` 5 分以内）に対して常に Cookie を発行する | 停止中・未所属の判定は `requireAdmin` に集約し、E-01 の表示を Server Component の 1 箇所にする。Cookie を持つだけでは何も読めない | 06 |
| D04-55 | 設計判断（2.0 版。2.5 版・2.7 版で改めた） | 回答一覧・組織内分類は組織内の `results` を全件読み、`respondents` を `getAll()` で突き合わせる。2.5 版から回答一覧は同じ人の受験を行にまとめて全行を返し、絞り込み・並び替え・表示の上限は画面で行う（11-2 §3.5）。2.7 版から組織内分類も同じ人を代表の受験で数えた人を全件返し、集計と絞り込みは画面で行う（11-3 §3.2）。2.8 版から在籍・退職も同じ人を全件返し、タブの振り分け・勤続・分析は画面で行う（11-3 §3.3） | Firestore に結合・部分一致が無い。同じ人のまとめ方はつながりの全体で決まる。数百件規模（00 D-30）では許容。1 組織 5,000 件を目安に検索用フィールドの複製などを検討。08 の PF-08 で 1,000 件の一覧と更新の時間を、PF-09 で 1,000 件の組織内分類の時間を、PF-10 で 1,000 件の在籍・退職と変更の保存の後の読み直しの時間を測る | 02、06、08、11-2、11-3 |
| D04-56 | 設計判断（2.0 版）・依頼主確認事項 | 管理者追加用リンクの平文は再発行の応答でだけ返し、`GET /me` の `links.adminInvite` は `null` | `organizations.inviteTokenHash` しか保存しないため（00 §2.2）。要件定義書 §6.2 A-12「アカウント画面に管理者追加用リンク」との差異: owner が再発行したときにだけ表示され、`admin` には表示されない。平文を保存する案（ハッシュ化をやめる）は Firestore 漏えい時に管理者を追加できるため採らない。2.15 版: 10 K-30（依頼主の決定）で改めた。平文も保存し、全管理者のアカウント画面にいつも表示する（保存は PR-7.2、表示は PR-7.13b。§5.1、02 §3.1） | 00、06、11-8 |
| D04-57 | 設計判断（2.0 版。06 §8.2 の依頼 (4) への回答） | メールアドレスの変更は Admin SDK `updateUser({ email })` で即時反映し、確認メール・`pendingEmail` は設けない。メール・パスワード変更後は `revokeRefreshTokens` で全セッションを失効させ、`reloginRequired: true` を返して再ログインさせる | 確認メール方式は Firebase の `verifyBeforeUpdateEmail`（クライアント SDK）を要し、ログイン状態をブラウザに残さない方針（00 D-31）と合わない。失効はセッション Cookie の `email` クレームを最新にし、他端末の古いセッションを無効化するため。2.15 版: パスワードの分は無くなった（再設定のメールで変える。10 K-39 Q-21） | 06、08、11-8 |
| D04-58 | 設計判断（2.0 版） | パスワード再設定メールはブラウザの Firebase Auth クライアント SDK（`sendPasswordResetEmail`）で送り、サーバ API は設けない（招待受理後の初期設定と「パスワードを忘れた方」の両方） | サーバ送信（`generatePasswordResetLink` + 自前送信）はメール配信サービスの追加を要し、決定事項 1 の構成に無い。実装時確認: Admin SDK で作成した直後のユーザーへの送信、アクション URL の設定。`createUser` にはランダムパスワードを与える（パスワード無しで作成したユーザーに再設定メールが使えるなら不要）。2.15 版: 招待受理後の初期設定には使わなくなった（登録する人がパスワードを決める。§6.3）。ランダムパスワードは運用のスクリプトだけ。送るときに、戻り先のログイン画面を渡す。アクション URL は、本番では変えられなかった（2026-12-29。新しいパスワードは Firebase の画面で決める。§6.4、10 K-62） | 01、06、11-8 |
| D04-59 | 設計判断（2.0 版。2.1 版で 02 §8.1 に合わせて範囲を限定） | 状態を条件にする更新（保存・開始・送信の `draft` 検査、AI 生成開始の `not_generated` / `failed` 検査）は Firestore のトランザクション（`runTransaction`）で「読み取り → 判定 → 書き込み」を行う。チーム・除外・削除は可視性を `get` で確認したうえでバッチ（02 §8.4）。2.5 版から受検者の更新（チーム・除外・区分と日付・役職）は、つながった全件を `getAll()` で読んだうえで 1 回のバッチ（450 件を超えるときは分けて順に。11-2 §3.6） | Firestore にフィールド値を条件にする更新が無く、楽観ロックが同時リクエストの片方だけを成功させる唯一の手段。チーム・除外・区分と日付・役職・削除は同時更新が後勝ちでも実害が無いため 02 の規約どおりバッチにする | 02、08 |
| D04-60 | 設計判断（2.0 版） | Firebase 由来の例外は `translateFirebaseError`（§2.4 の対応表）で §2.4 のコードに変換し、元のコードは応答に含めない | `ID_TOKEN_INVALID`（401）と `SERVICE_UNAVAILABLE`（503）を追加。1.x 版の `translateRpcError` を置き換え。コード名は実装時確認 | 05、06、08 |
| D04-61 | 設計判断（2.0 版。02 §3.8 に反映済み） | `auditLogs` に `actorKind`（`admin` / `respondent` / `system`）と `details`（map）を持つ | 00 §2.2 の `actorUid`・`actorRole` だけでは受検者とシステムの操作を区別できない。`details` は 1.x 版から継続（07 のトークン数など） | 02 |
| D04-62 | 設計判断（2.0 版。02 §3.7 に反映済み） | `usageLogs.respondentKind` を持つ | `admin` の利用履歴から幹部を除くクエリ条件に使う（結合ができないため `respondents.kind` を参照できない）。登録時に 02 の `registerRespondent()` が書く。M7 では利用履歴を作る送信のときに `respondents.kind` を写す（11-1 §2.7.4。2.3 版）。役職の変更で受検者区分が変わると、`updatePersonAttributes()` が同じバッチで書き換える（11-2 §3.2。2.5 版） | 02、06 |

## 12. 改版履歴

| 版 | 日付 | 内容 |
|---|---|---|
| 1.0 | 2026-09-17 | 初版 |
| 2.1 | 2026-09-21 | Firebase 化後の分冊間整合（00 §6 の優先順位）。**02 2.1 版に統一**: リポジトリ関数名（`createRegistration` → `registerRespondent`、`startSession` → `markSessionStarted`、`finalizeSubmission` → `submitSession`、`updateRespondentAttributes` → `updateRespondentFlags`、`beginAiGeneration` → `markAiGenerationStarted`、`failAiGeneration` → `markAiGenerationFailed`、`getRespondents` → `getRespondentsByIds`、`findSessionByTokenHash` → `getSessionByTokenHash`、`countRecentRegistrations` → `countRecentAuditLogs`、`countUsageLogs` → `listUsageLogs` の `total`、`enqueueAuditLog`（02 側）→ `addAuditLogToBatch`、`toResultDoc` → `toResultDocFields`）、`lib/auth/` の関数名（`readAdminClaims` → `parseAdminClaims`、`issueSessionCookie` → `createAdminSessionCookie`、`verifySession` → `verifyAdminSessionCookie`、`revokeSessions` → `revokeAdminSessions`、`SESSION_COOKIE_EXPIRES_IN_MS` → `SESSION_COOKIE_MAX_AGE_MS`）、型名（`RespondentKindValue` → `RespondentKind`、`SessionStatusValue` → `SessionStatus`）、フィールド名（`lastSavedStep` / `lastSavedPage` → `lastSavedPageNo`、`generatedByUid` → `generatedBy`）、招待トークンの形式（16 進 64 文字 → base64url 43 文字）、`POST /auth/invite` の処理を `createAdminAccount()` に置き換え（`emailVerified: true`、途中失敗は D02-40 の再要求で回復。`deleteUser` 補償を取り下げ。D04-37 改・D04-51 改）、チーム・除外・削除をバッチに（D04-59 改）、`listResults` を全件取得に（§5.3）、AI 滞留時の `failed` 化で監査ログを残す（§5.9）、`AuditAction` に 02 §11 の全 action を追加、§8.4 を 02 の契約の要約に書き換え。§10 の各行に反映状況を追記。API のパス・入出力・エラーコードは変更なし |
| 2.0 | 2026-09-21 | 技術構成の変更（10 K-06。Supabase → Firebase）に伴う全面改版。00 2.0 版を正とし、API のパス・入出力・エラーコードは原則維持したうえで、Supabase Auth・RLS・SQL 関数（RPC）に依存する記述を置き換えた。**追加**: `POST /auth/session`（ID トークン → セッション Cookie。§6.1 D04-53・D04-54）、`DELETE /auth/session`（§6.2）、エラーコード `ID_TOKEN_INVALID`・`SERVICE_UNAVAILABLE` と Firebase 由来のエラー対応表（§2.4 D04-60）、`lib/services/visibility.ts`・`firebase-errors.ts`・`admin-session.ts`（§8.1）、監査 action `session.submit`・`respondent.delete`・`organization.rotate_invite_token`（§2.6）、シーケンス §9.3。**廃止**: `GET /auth/callback`、`lib/auth/password-check.ts`、`lib/db/rpc-errors.ts`、§4.2.2 の RPC の写し、1.x 版の RPC 一式。**変更**: パスパラメータを Firestore の文書 ID に（§2.1 D04-03）、`requireAdmin` を `verifySessionCookie` → クレーム → `adminUsers` の 3 段階に（§2.5.1 D04-09 改）、受検者セッションを `sessionTokenHash` の照合に（§2.5.2）、監査ログを `actorUid` / `actorRole` / `actorKind` / `targetCollection` に（§2.6 D04-61）、レート制限を `count()` 集計に（§2.8）、受検者登録をバッチ・保存／開始／送信をトランザクションに（§4 D04-17 改・D04-59）、`POST /auth/invite` の本文からパスワードを外し Admin SDK `createUser` + クレーム + `adminUsers` に（§6.3 D04-36 改・D04-37 改・D04-51 改・D04-58）、`GET /me` の `links.adminInvite` を `null` に（§5.1 D04-56。D04-22 取り下げ）、`PATCH /me` の `currentPassword` を `reauthIdToken` に・`pendingEmail` 廃止・変更後は再ログイン（§5.1 D04-47 改・D04-57）、`GET /admin-users` に `email` を追加（§5.11 D04-49 改）、一覧・分類をメモリ上で処理（§5.3 D04-55）、チーム・除外・削除で `results` の複製フィールドを同一トランザクションで更新（§5.6）、AI 生成の開始をトランザクション・保存をバッチに（§5.9）、PDF トークンのペイロードに `adminUid`・`role`（§7.2）、`middleware.ts` を Cookie の有無だけの判定に（§8.5）、`lib/db/` の関数名を 00 §3.3 の範囲で仮置き（§8.4）。§10 の引き渡し事項と §11 の D04-xx を更新し D04-53〜D04-62 を追加 |
| 1.2 | 2026-09-21 | 最終点検（09）。01 D01-35 に従い §6.3 の `resetPasswordForEmail` の `redirectTo` を `window.location.origin` に改版。§5.1 `GET /me` のリンク生成を `appBaseUrl()` に明記。05 D05-16 に従い `normalizePhoneNumber`／`PHONE_PATTERN` の実体を `lib/utils/phone-number.ts` に移し §4.2 のスキーマはそこから import。05 D05-32 に従い §4.3・D04-12 の「失敗しても画面は進める」を取り下げ（成功時のみ遷移）。05 D05-34 に従い §4.1・§4.6 の「組織名を表示」を改版。02 D02-27 に従い §4.1・D04-15 の `is_active` の保留を解消。§4.2.2 を「02 §11.16 が正」に改め D04-17 を採用済みに。§5.9 の監査ログ `details` に `inputTokens`／`outputTokens`（07 §4.8）を追加。§7.2・D04-40・§10 の「00 §3.2 未掲載」を掲載済みに更新 |
| 1.1 | 2026-09-19 | レビュー指摘への対応。must: (1) `middleware.ts` の認証不要パスに `/admin/results/[resultId]/print` を追加（§7.2、§8.5、D04-41）。(2) `login-events` の `admin.signup` 補完を取り下げ、招待受理がサービスロールで書く（§2.6、§5.1、§6.2、§8.3、D04-36 改）。(3) 回答保存の入力を `pageNo`（1〜20）に変更し、ページ所属をサーバで検証（§4.4、§8.2、D04-18 改、D04-46）。(4) `GET /api/v1/admin/admin-users` を追加（§3.2、§5.11、§8.1〜§8.3、D04-49）。should: 管理者追加方式の整合確認（§6.2、D04-51）、エラー表の追加と表内 JSON のコードブロック化（§4.1、§4.3、§5.1、§5.2、§5.6〜§5.9）、05・06・08 への読み替えを §10 に列挙（D04-42、D04-44、D04-45、D04-48、D04-52）、再開判定 `findResumableSession` と Server Component からの認可ヘルパーの呼び方（§2.5.2、§4.1、§8.3、D04-43）、`PDF_TOKEN_SECRET` の 00 §3.2 追記依頼（§7.2、§10、D04-40）、役割変更 API の不提供（§3.3、§5.12、D04-50）、パスワード検証の一時クライアント（§5.1、D04-47）、`AuditDetails` に配列を許容（§2.6）、比較応答例の `scope` を `organization` に・結果詳細例に `reliability` を追加（§5.4、§5.5）、D04-16 の既存挙動を推定に改める（§4.2.1）。あわせて `ai_generation_error` の語彙を 07 §4.6 に合わせ（§5.9）、§0.2 の節番号を訂正 |
| 2.2 | 2026-09-24 | 本番デプロイで判明した事項の反映（職業コードを 1〜8 に。旧コード 9 は保存済み文書の検証だけが読む。§4.2 の `occupationCode`、§5.3・§7.1 の職業名の例。10 K-19、PR #13・#14） |
| 2.3 | 2026-11-09 | M7 の PR-7.3（受検者画面。11 総論 5.4・6.1、11-1 §3.4・§4.1。冒頭の版の欄を 2.3 にそろえた。2.2 版の改版の記録は冒頭の版の欄に入っていなかった）。§0.2 の決定事項 6 と §3.1 の回答保存の用途をステップ単位（選んだ時点）に改めた。§2.3 の電話番号を必須と 30 文字の上限だけに（書式・正規化をやめた。D04-06）、氏名を前後の空白を除いて 1〜100 文字に。§4 の冒頭に受検者 API が書く文書（登録は 3 文書、送信で利用履歴を作るか M7 より前の文書を更新）を足した。§4.1 を受験者登録の画面から使わないことに（D04-43）。§4.2 の処理を 3 文書のバッチに、監査ログの `details` に `previousCandidate` を足し、リクエストの例を見本の値に、`lib/utils/phone-number.ts` のコードを消して `name`・`phoneNumber` を `requiredText(NAME_MAX_LENGTH)`・`requiredText(PHONE_MAX_LENGTH)` に、`occupationCodeSchema` のコメントを 1〜8・10 に、§4.2.1・§4.2.2 から `usageLogId` と利用履歴の文書を外した（前回の候補は PR-7.4）。§4.3 の応答を `lastSavedStepNo` に。§4.4 を 1 ステップ分の保存（`{ stepNo, answers }`、1〜41 問、`questionNosOfStep`、`lib/masters/exam-steps.ts`。`pageNo` の古い形は 422）に改めた。§4.5 に利用履歴の作成か更新、`linkedPrevious`、区分の作成時の値、2 秒の待ちは画面で行うことを足した（つながりは PR-7.4）。§4.6 のシーケンス、§8.2 の Dto（`SessionProgressDto.lastSavedStepNo`、`AnswersSavedDto.stepNo`・`lastSavedStepNo`）、§8.3・§8.4 の表、§10 の 03・05 宛て、§11 の D04-06・D04-18・D04-19・D04-43・D04-46（入力の上限の定数の例外を含む）・D04-62 を改めた |
| 2.4 | 2026-11-10 | M7 の PR-7.4（再受験のつながりと母集団。11 総論 5.4・6.1、11-1 §3.4.1・§3.4.3・§4.1、11-5 §2.1.2・§2.1.5・§4.1）。§4 の冒頭に、登録のとき同じ組織の `results` を前回の候補の判定のためだけに読むことと、送信で前回の結果の `updatedAt` を書くことを足した。§4.2 の処理・監査ログ（`kind` は保存した受検者区分）・リクエストの例と zod（`previousResultId: z.string().max(200).optional()`）・応答の `kind`（保存した値。候補の有無を受験者に知らせない）・422 の条件を改め、「PR-7.4 が足します」の注記を消した。§4.2.1 に手順 3（前回の候補の判定。`canLinkAsPrevious`）を足して番号を送り、§4.2.2 の入力と `respondents.previousResultId`・監査ログの `details` を確定の形にした。§4.5 の処理・監査ログ（`linkedPrevious`）と手順（前回の結果と Q-M7-1 の読み取り、`previousResultId`、つなぐときの前回の `updatedAt`。書き込みは 5〜6 件）、§4.6 のシーケンス。§5.5 の処理（`fetchPopulation` は組織の論理削除されていない全件を射影して読み、`selectPopulation` で置き換わった結果・除外・旧版・チーム外を除く）、`includesSubject`（置き換わった結果なら `false`）、処理手順 2、母集団の条件の置き場所、読み取りの性能（チームを選んでも組織の全件。11-5 §2.1.5）。応答の形・エラーは変えない。§8.3 の `registerRespondent`・`getComparison`、§8.4 の `canLinkAsPrevious`・`fetchPopulation`・`registerRespondent`・`submitSession`・`toPopulationSourceRow`、§9.1 のシーケンス。§4.2 のリクエストとレスポンスの例を再受験リンクの形（`kind: "executive"`。11-1 §3.4.1 の例と同じ）にし、読み取りの注記を「形の違う値は `results` を読まない、ほかの組織の結果・存在しない ID・論理削除済みは読み取り 1 回で止まる」に分けた。§4 の冒頭と §4.5 の手順 2 に、前回の結果は判定に使う `organizationId`・`deletedAt` だけを射影して読む（指標・氏名は読まない）ことと、文書 ID の形でない候補は送信で読まずにつながないことを足した。§5.6 の母集団の条件（`isExcluded`・`teamCode` は `selectPopulation()` が見る）と §5.10 の `count()` の注記（置き換わった結果の判定に全件が要るので数えられない）を改めた。§4 の冒頭・§4.5 の手順 2・§8.4 に、Q-M7-1 は有無だけを見るので登録と送信のどちらでも文書名だけを読む（`select()`。次の受験の指標・氏名を読まない）ことを足した |
| 2.5 | 2026-11-10 | M7 の PR-7.5（回答一覧の API。11 総論 5.4・6.1、11-2 §3.5〜§3.11・§4.1）。§2.1 の一覧応答と §2.2 を、一覧 API がクエリを受け取らず全件を返す形に改め（D04-04）、`pagingSchema` は PR-7.6 まで今の画面の URL の解釈だけが使うと書いた。§2.3 に `calendarDateSchema` の再 export、§2.4 に 422 `LEFT_BEFORE_HIRED`、§2.6 に `result.update_employment`・`result.update_staff_role` と更新系のタイミングの区分と日付・役職を足した。§3.2 の 3 行の用途。§5.3 を 11-2 §3.5 の要約（クエリなし、`listResultRows` の手順 1〜5、`ResultListDto` と見本の値、監査 `{ rowCount, examCount }`、個人情報は代表の受検者だけ）にし、D04-26・D04-27・D04-55 を改め、PR-7.6 まで今の画面は Server Component から旧 `listResults(ctx, query)` を呼ぶ注記を足した。§5.6 の PATCH を 11-2 §3.6 の要約（4 項目、`updatePersonInputSchema`、`updatePerson` の手順 1〜6、`PersonUpdatedDto`、エラー表、変わらない値は書かない、後勝ち、450 件までのバッチ、送信前の受検者は `teamCode`・`isExcluded` だけ）にし、PR-7.6 までの今の画面の扱い（つながった全受験に書き、操作した行は送った項目だけを応答の値で更新する）の注記と、DELETE に削除した受験を前回とする受験の `previousResultId` を書き換えないことを足した。§5.8 を 11-2 §3.8 の要約（クエリなし、`listUsageLogs({ viewer })` で送信済みの全件を `submittedAt` の降順、`UsageLogListDto`、「未回答」と `offset()` の段落を消した）にし、PR-7.6 までの今の利用履歴の画面は全件を受け取り 50 件ずつ画面でページを切り替える注記を足した。§8.1 のファイル（`person-chain.ts`）、§8.2 の Dto（`ResultListDto`・`ResultListRowDto`・`ResultListExamDto`・`PersonUpdatedDto`・`UsageLogListDto` を足し、`RespondentUpdatedDto` を消し、`ResultListItemDto`・`PagedDto` に PR-7.6 まで今の画面が使う注記）、§8.3・§8.4 の関数（`listResultRows`・`updatePerson`・`listUsageLogs(ctx)`・`updatePersonAttributes`・`listResults` の射影・`listUsageLogs({ viewer })`）、§10 の 02・06・08 宛て、§11 の D04-59・D04-62 を改めた |
| 2.6 | 2026-11-10 | M7 の PR-7.6（回答一覧の画面。11 総論 5.4・6.1、11-2 §4.1・§4.3）。API の形は変えていない（2.5 版のまま）。今の画面（旧レイアウト）のために残した注記と型・関数の記述を消した: §2.2 の `pagingSchema` の注記、§2.3 の `pagingSchema` のコード、§8.2 の `ResultListItemDto`・`PagedDto`、§8.3 の旧 `listResults(ctx, query)` の行と `toResultListItemDto`（実装に無い）。§5.3・§5.6・§5.8 の「PR-7.6 まで」の注記を、新しい画面が `listResultRows`（Server Component）・`updatePerson()`・`fetchUsageLogs()` を使う形に改めた。§8.1 の `result-list.ts` のコメント、§10 の 06 の行、D04-26 |
| 2.7 | 2026-11-10 | M7 の PR-7.7a（組織内分類。11 総論 5.4・6.1、11-3 §3.2・§3.5・§3.6・§4.1・§4.3）。§3.2 の組織内分類の行（人の一覧）。§5.7 を 11-3 §3.2 の要約（クエリなし・`includeExcluded` の廃止（付いていても無視し 422 にしない）、`getClassification(ctx)` → `listOrganizationPeople` の手順 1〜7、`ClassificationDto { people }` と見本の値、監査 `classification.view` の `count` は人数、個人情報は代表の受検者の氏名・電話番号だけ、16 タイプの枠は返さない、エラー表から 422 の行を消して 503 を足した）に置き換え、在籍・退職（11-3 §3.3）は PR-7.7b が足すと書いた。§8.1 のファイル（`organization-people.ts`、`person-chain.ts` の `selectCountedHeads`、`schemas/admin-results.ts` を消した）、§8.2 の Dto（`ClassificationMemberDto` と旧形の `ClassificationDto` を `ClassificationDto { people }`・`ClassificationPersonDto` に置き換えた）、§8.3 の関数（`getClassification(ctx)`・`listOrganizationPeople`）、§8.4（`listResultsForClassification` を消し、`listResults` の用途に組織内分類）、§10 の 06・08 宛て、§11 の D04-31（K-29 を引く）・D04-32（除外者を数えない。`includeExcluded` は廃止。K-39 Q-24）・D04-55 を改めた |
| 2.8 | 2026-11-11 | M7 の PR-7.7b（在籍・退職。11 総論 5.4・6.1、11-3 §3.3〜§3.6・§4.1）。§2.6 の `AuditAction` の型の写しとタイミングの閲覧系に `employment.view`。§3.2 に `GET /api/v1/admin/employment` の行。§5.7 の見出しを「組織内分類・在籍・退職」にし、前置きの「在籍・退職の API は PR-7.7b が足します」を改め、在籍・退職の小節（11-3 §3.3 の要約: 認可・クエリなし・`getEmployment(ctx)` の手順・基準日 `today`（Asia/Tokyo）・監査ログ `employment.view` の `{ count }`・`EmploymentDto` と見本の値・電話番号を返さない・エラー・区分などの更新は §5.6 の `PATCH`（API を足さない）・画面の Server Component も `getEmployment` を直接呼ぶ）を足した。§8.1（`classification.ts` の `getEmployment`）、§8.2（`EmploymentDto`・`EmploymentPersonDto`）、§8.3（`getEmployment(ctx, now?)` の行）、§10 の 06・08 宛て、§11 の D04-31（在籍・退職も閲覧範囲で数える）・D04-55（在籍・退職も同じ目安。PF-10）を改めた |
| 2.9 | 2026-11-14 | M7 の PR-7.9（AI 解説の 3 つのタブと採用向け。11 総論 5.4・6.1、11-6 §3.4〜§3.7・§4.1）。§2.4 のエラーコードの型の写しと表から 429 `AI_DAILY_LIMIT_EXCEEDED` を消し、409 `AI_NOT_APPLICABLE`・503 `AI_KIND_DISABLED` を足した（経年比較の `LONGITUDINAL_*` は PR-7.11b）。§2.8 から AI 生成の日次上限を消した（K-25。`countAiAnalysesSince` と Q14 は残す）。§2.9 の `maxDuration` を種類ごとのルートに。§3.2 の AI 解説の 2 行を `…/ai-analysis/{kind}` に。§5.4 の読み取り（`buildAiArea`）と応答の `aiAnalysis` を `ai`（`AiAreaDto`。PR-7.9 の形）に。§5.9 を種類ごとの API に書き直した（状態遷移は種類ごと、POST の手順 1〜11（責任者の受験の 409、有効でない種類の 503、読めない出力の作り直し、`buildAiArea` で応答）、監査ログの `details.kind`、応答の `kind`・`enabled`、エラー表、GET の返し得るエラー。本文は PR-7.10・PR-7.11b から読む）。§7.1 の打ち切り対策・二重起動の手順の番号、コスト上限、`AiProvider.generate(kind, …)` と `AI_MAX_TOKENS`。§8.1 のファイル（`rate-limit.ts`・`ai-analysis.ts`・`ai-area.ts`・`dto/ai.ts`）、§8.2 の `ResultDetailDto.ai` と `dto/ai.ts` の型の写し（`AiAnalysisDto` を消した）、§8.3 の service 関数（`generateAi`・`getAiState`・`isAiKindEnabled`・`promptVersionOf`・`buildAiArea`・`visibleTabsOf`。`generateAiAnalysis`・`getAiAnalysis` の行を置き換えた）、§8.4 のリポジトリの契約の `kind` と `toAiAnalysisDto` の削除、§9.2 のシーケンス、§10 の 07・08 の行。検証のあと: §5.9 の手順 1 の判定の場所（`kind` はルート、`resultId` の形は `loadVisibleResult`）、手順 4 と GET の読めない出力の形（最新の分析の ID が無い・必須の項目が無いを足した） |
| 2.10 | 2026-11-19 | M7 の PR-7.10（育成・定着の AI 解説。11 総論 5.4・6.1、11-6 §3.4〜§3.8・§4.1）。§2.3 の未知のキーの行（育成・定着の `context` の例外への参照）。§5.9 の冒頭の 2.10 版の注記（育成・定着の有効化と `AI_TRAINING_PROMPT_VERSION`）、POST の要求（育成・定着の本文 `context` の 8 項目。`context` の中の余分なキーは 422、外側の未知のキーは無視）、処理の手順の 2.10 版の注記（本文の検証の順・415・400・422、有効かどうか、入力と `trainingContext` の保存）、応答の `context`、エラーの表（400・415・422 を足し、503 に注記）、表の後の注記。§7.1 の provider の注記。§8.1 の `schemas/` に `admin-results.ts`（`trainingAiRequestSchema`）。§8.2 の DTO の写し（`TrainingAiDto`）。§8.3 の `generateAi` の `body` と `promptVersionOf` |
| 2.11 | 2026-12-04 | M7 の PR-7.11a（経年比較のタブ・組み合わせ・1 年経過の帯。11 総論 5.4・6.1、11-6 §3.6・§3.7・§4.1 の 1.3 版、11-7 §3.5〜§3.8・§4.1 の 1.1 版）。§2.3 の未知のキーの行に、組み合わせの要求（`z.strictObject`）の例外。§2.4 のエラーコードの型の写しと表に 409 `LONGITUDINAL_LINK_CONFLICT`（`details.reason` の 6 値）と注記（経年比較の生成の 3 つは PR-7.11b のまま）。§2.6 の `AuditAction` の写しに `result.longitudinal_candidates`・`result.longitudinal_link` と、タイミングの行の注記。§3.2 に組み合わせの API の 2 行。§5.4 の処理の行（経年比較の前回・次の受験・受験回のつながりの読み取りと `reexamBadge`）、応答の例（`visibleTabs` の 3 つ、経年比較の新しい項目、`reexamBadge`）、2.11 版の注記。§5.9 の 2.11 版の注記（経年比較の応答の項目と `buildAiKind`。経年比較の生成は PR-7.11b まで 503 のまま）、GET の処理の行、末尾の §5.14 への参照。§5.14 を新設（組み合わせの候補と手動の組み合わせ。11-7 §3.5.2・§3.5.3 の要約。相手の受験も `loadVisibleResult` で確かめ直す。§5.13 は 11-8 のお知らせの既読の API（PR-7.16）のために空けたので、§5.12 の次が §5.14 になる。§5.12 の「将来 API 化する場合は §5.13」に、§5.13・§5.14 の行き先の注記を足した）。§8.1 のファイル構成（`longitudinal.ts`・`schemas/admin-longitudinal.ts`・`dto/longitudinal.ts`、`ai-area.ts` の関数）。§8.2 の Dto（`ResultDetailDto.reexamBadge`・`ResultDetailBaseDto`、`LongitudinalExamDto`・`LongitudinalAiDto`、`dto/longitudinal.ts`）。§8.3 の service 関数（`getResultDetail` の `now`、`buildAiKind`・`loadLongitudinalPair`・`buildLongitudinalLinks`・`listLongitudinalCandidates`・`linkLongitudinalPrevious` ほか）。§8.4 のリポジトリ（`findNextResult`・`getResultForLongitudinal`・`listResultLinks`・`linkPreviousResult`）と `LONGITUDINAL_LINK_CONFLICT` の写し |
| 2.12 | 2026-12-09 | M7 の PR-7.11b（経年比較の AI とレポート。11 総論 5.4・6.1、11-6 §2.6.5・§3.4〜§3.7・§4.1 の 1.4 版）。§2.4 のエラーコードの型の写しと表に 409 `LONGITUDINAL_PREVIOUS_REQUIRED`・`LONGITUDINAL_PAIR_CHANGED`・`LONGITUDINAL_ORDER_INVALID`（11-6 §3.4 の文のまま）と注記。§5.4 の処理の行（経年比較の最新の分析の読み取り）と 2.12 版の注記（経年比較の `latest` を入れる条件と、表示制限の応答と、オーナーでない管理者が見る、前回の ID があるのに前回が無い受験の応答の生成前の形）。§5.9 の 2.12 版の冒頭の段落、要求の行（経年比較の本文 `previousResultId`）と監査ログの行、手順の 2.12 版の注記（本文・生成の前提の順・`expectedPreviousResultId`・入力・保存・応答）、応答の注記、エラーの表（`LONGITUDINAL_*` の 3 行と、400・404・415・422・503 の経年比較の分）と注記、GET の処理の行（表示制限のときの滞留の書き換え）。§7.1 の 2.12 版の注記（provider・スタブの経年比較）。§8.1 のファイル構成（`longitudinalAiRequestSchema`・`assertLongitudinalPremise`・`toLongitudinalExamDto`・`readTrainingAction`）。§8.2 の `LongitudinalAiDto.latest` のコメント。§8.3 の `generateAi`・`promptVersionOf` の行と、`assertLongitudinalPremise`・`readTrainingAction` の行。§8.4 の `markAiGenerationStarted`・`saveAiAnalysis` のコメント、`readableAiOutput`、`LONGITUDINAL_PAIR_CHANGED` の写し |
| 2.13 | 2026-12-10 | M7 の PR-7.12（PDF。11 総論 5.4・6.1・8.5、11-5 §3.4〜§3.6・§4.1 の 1.1 版、11-6 §3.7.7・§3.7.8 の 1.5 版）。§5.10 を 11-5 §3.4 の要約にした（クエリの画面の状態は `readPdfQuery` で寛容に読む、受検者を読んで（無ければ 404）ファイル名に氏名を入れる、`Content-Disposition` は `filename="result.pdf"` と `filename*`、母集団の 0 件の先行確認と 409 `POPULATION_EMPTY` をやめた、監査ログの例を `{ mode, scope, teamCode }` に、ログ `pdf.export` の項目と `internal_error`、500 の `details.reason`（6 種と `internal_error`））。§7.2 の印刷トークンの `view`（必須。画面の状態はトークンからだけ読む）と型の写し、印刷用ページのデータ取得（`loadPrintData`・`loadResultDetailBase`・`loadPrintAiArea`）。§8.1 の `readPdfQuery`・`loadResultDetailBase`・`buildAiKind` の `forPrint`・`exportPdf` の注記、§8.2 の `ResultDetailBaseDto` の注記、§8.3 の `exportPdf` の入力（`view`）と読む文書、`loadResultDetailBase` の行、`getResultDetail`・`buildAiKind` の注記。§10 の 07 の行。§11 の D04-35 を取り下げ、D04-39 に `view`、D04-29 に画面で使わないことを足した。§5.5 の `includesSubject` の箇条を「画面は人数だけを出し、`includesSubject` は API に残すが画面では使わない」に直した（11 総論 8.5 の「04・11-4」の行） |
| 2.14 | 2026-12-21 | M7 の PR-7.13a（管理画面の枠と利用停止。11 総論 5.4・6.1、11-8 §2.7.1・§3.6・§4.1 の 1.2 版）。§2.4 の `ADMIN_SUSPENDED` の発生箇所に、組織単位の停止（責任者以外）と、`GET /me`・`PATCH /me` の組織の論理削除を足した。§2.5.1 の `AdminContext` に `dismissedAnnouncements` を足し、`requireAdmin` の説明と処理手順に組織の停止（手順 5。Q-M7-2 を責任者以外の要求ごとに読み、保存しない）を入れて、後ろの手順を 6・7 に送った（§5.1 の手順の参照も直した）。Server Component 用の関数の名前をコードの `requireAdminFromCookies` に直した（§8.3 の表にも注記した）。1 リクエストあたりの往復に Q-M7-2 を足した。§5.1 の `requireAdmin` 共通のエラーの表に組織単位の停止を足し、組織の論理削除は `GET /me`・`PATCH /me` と画面だけで判定し、ほかの管理者 API は見ないという今の作りの事実を注記した（コードは変えていない。依頼主の判断で、運用の手順（02 §9.9）で防ぐと決めた（2026-12-22。10 K-54））。`GET /me` の処理の行に、画面は利用停止の表示になることを、`POST /api/v1/admin/me/login-events` に組織の停止で止まった管理者のログインの記録が残らないことを書いた。§5.12 の監査ログの書き方（2.13 版までの「同じバッチ」）を、実物（`adminUsers` 文書を更新したあとの、別の書き込み）に直した |
| 2.15 | 2026-12-22 | M7 の PR-7.13b（アカウント画面と認証の画面。11 総論 5.4・6.1、11-8 §3.7〜§3.9・§3.11・§4.1 の 1.3 版）。§5.1 の `GET /api/v1/admin/me` の `links.adminInvite` を、全管理者にいつも返す管理者を追加するリンクに改め、`adminInviteIssuedAt` をやめた。`PATCH /api/v1/admin/me` を氏名とメールアドレスだけにし（`password` をやめた）、再認証・全セッションの失効・再ログインはメールアドレスを変えるときだけにした（zod の写しをコードの今の形にし、書く順を足した）。§5.2 に、平文を得る唯一の手段ではなくなったことを書いた。§6.1 の zod の写しに `password` と `passwordSchema` を足し、CSRF の守りのうち Content-Type の確かめが、本文の無い POST には効かないこと（前からの作り）を §2.1 と §6.1 に書いた。§6.2 のログアウトを、失効の確かめ付きで Cookie を見て、使えるセッションのときだけ失効させ、失効に失敗しても Cookie を消す形にした（ログ `session.revoke_failed`。§8.3・§9.3 も）。§6.3 の `POST /auth/invite` を、登録する人が決めたパスワードを受け取る形に改め（`emailVerified: false`、応答は `email` と `nextUrl: "/admin"`、再設定のメールは送らない）、回復のときの順・失敗の状態・ログ・エラーの表を足した。§6.4 の、登録のあとのログイン、再設定のあとの自動ログインをやめたこと、再認証を使う所。§8.1〜§8.3・§8.5 の `validateInviteToken` を消したことと、応答の型の写し。§2.4・§3.2・§3.3・§10・§11（D04-22・23・25・37・47・51・53・56〜58）の注記。§2.4 の `ROLE_REQUIRED` の文を「この操作には責任者の権限が必要です」に改めた（10 K-19）。コードの実物に直した所: §2.6 の、`account.update` と `admin.signup` は本処理と同じバッチでなく別の書き込みであること、`admin.signup` の `details`、途中で失敗したときの状態とログ、D04-37 の 01 への参照の節の番号。2026-12-29 に、§6.4 の再設定のメールに戻り先と送り直しを足し、本番ではアクション URL を変えられず、メールのリンクが Firebase の画面で開くことを、§3.3・§5.1・§6.3・§6.4・§8.5・§10・D04-58 に書いた。§2.4 に、コンソールのパスワード ポリシーの値と、運用の乱数のパスワードの形を書いた（10 K-62） |
| 2.16 | 2026-12-23 | M7 の PR-7.14（類似分析。11 総論 5.4・6.1、11-5 §3.3・§3.7・§3.8・§4.1 の 1.3 版）。§5.15「類似分析 `GET …/similarity`」を新設した（認可、比べる相手を選ぶ手順、応答の例、返す項目を最大 10 人の 4 項目に限ること、エラー、監査ログ、相手を飛ばしたときのログ）。§2.6 の `AuditAction` とタイミングの行に `result.similarity`、§2.9 の全件を読む API と §3.2 の一覧に `GET …/similarity`、§8.1〜§8.4 に `getSimilarity`・`rankSimilarCandidates`・`SimilarityDto`・`listResultsForSimilarity`・`toSimilaritySourceRow` を足した。§5.13 はお知らせの既読の API のために空けたまま |
| 2.17 | 2026-12-27 | M7 の PR-7.16（新機能のお知らせ。11 総論 5.4・6.1、11-8 §3.7・§3.10・§3.12・§3.14・§4.1 の 1.5 版）。§5.13「新機能のお知らせの既読 `POST …/me/announcements/{key}/dismiss`」を新設した（認可のあとにキーを確かめること、本文を読まないこと、本人の既読だけを書くこと、何度送っても 204 で最初の日時のままであること、エラー、監査ログなし、ログ）。§5.1 の `GET /api/v1/admin/me` の応答に `pendingAnnouncements`（出す順の未読のキー。`PATCH` の応答にも入る。読み取りは増えない）を足した。§2.1・§6.1 の本文の無い POST の列挙に、お知らせの既読を足した（合わせて 6 つ）。§2.5.1 に、`AdminContext.dismissedAnnouncements` を使い始めたことを書き、§3.2 の一覧と、§8.1〜§8.4 に、`announcements.ts` の関数・`ai-kind-version.ts`（`isAiKindEnabled`・`promptVersionOf` の中身を移した。`ai-analysis.ts` から同じ名前で出し直す）・`MeDto` の写し・`markAnnouncementDismissed` を足した。§5.12・§5.14・§5.15 の「§5.13 は空けてある」に、足したことを注記した。§2.7 に、共通のログの 1 行の実物の項目を書き足した（前からの作り）。§10 の 00・02・06・08 の行に、PR-7.16 の分を足した |
| 2.18 | 2026-12-28 | M7 の PR-7.17（受入の手順の書き直しと片付け。11 総論 5.4）。片付け: §4.2 で「ファイルは残す」としていた `lib/utils/phone-number.ts` を、消したことにした。§8.4 の複合インデックスの行と §10 の 02 の行を、使わなくなったインデックスを定義から消した形（02 2.21 版）に合わせた。§2.4 の、未定義の複合インデックスの見つけ方を、いまの結合テスト（08 の I-50。Emulator は警告を出さない）に合わせた。§8.2 の `dto/admin.ts`・`dto/result.ts` の写しの import を実物に合わせた（使っていない `SocialStyleKey`・`AiGenerationStatus` を外し、`DiagnosisExperience` を足した。型の中身は同じ）。API・エラー・応答の形は変えていない |
| 2.19 | 2026-12-29 | 管理画面の小さな直し（PR #44。11 総論 5.4、10 K-61）。§6.2 に、処理が動かなかったとき（204 でない応答）も Cookie が残ることと、画面の「ログアウト」が 204 のときだけログイン画面へ移り、ほかは知らせてもう一度押せるようにすること（2.18 版までは、応答にかかわらず移っていた）を書いた（§6.4・§10 も）。新しいパスワードを決めたあとだけは、失敗しても移る。§2.4 の `NOT_FOUND` を実物に合わせた（どの API にも当たらない URL には、JSON でなく HTML の 404 が返る。AI 解説の `kind` とお知らせの `key` の誤りも、このコード）。§8.3 に、変換しない例外が予期しない失敗の画面になることを書いた。API の要求・応答・エラーの形は変えていない |

以上。
