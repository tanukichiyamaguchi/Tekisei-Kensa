// PDF のダウンロードのポップアップ「PDFでダウンロード」・作成中と失敗の表示の文言と、PDF のファイル名の固定の文字（11-5 §2.7 が正。
// 場所は §2.4.2・§2.4.5・§2.4.6・§2.6）。JSX に直書きせず、この定数を使う（06 §10.5）。値は参照元の文字のままで、「…」は 3 点
// リーダー 1 字（U+2026。§2.7）。画面の部品（Client Component）と、ファイル名の関数（lib/pdf/filename.ts。ブラウザとサーバの両方）が
// 読む純粋なモジュール。
// 依頼主の確認が要る文言（11-5 7 章の 4・5。11 総論 7 章の 15・16）は、確認まで仕様書の案のまま: 作成中の進み具合（progress の
// preparing・saving。参照元の途中の 2 つの文を出さない）と、失敗の表示（failure の title・detail。失敗の理由によらず同じ文）
import type { PdfMode } from "@/lib/pdf/visibility";

/** 選択肢のカード 1 枚の文言（題と説明） */
interface PdfOptionTexts {
  readonly title: string;
  readonly description: string;
}

export const PDF_TEXTS = Object.freeze({
  // ダウンロードのポップアップ（§2.4.2）
  dialog: Object.freeze({
    title: "PDFでダウンロード", // 見出し（アイコンの後ろ）
    lead: "ダウンロード設定をご選択ください。", // 見出しの下の説明
    optionsLabel: "出力する内容", // 選択肢のカード 2 枚（ラジオ）の読み上げの名前
    // 選択肢のカード。full は全画面の PDF（初めの選択）、restricted は評価・組織との合致度・リスクを非表示にした PDF
    options: Object.freeze({
      full: Object.freeze({
        title: "全画面ダウンロード",
        description: "表示されている内容をすべて出力します。",
      }),
      restricted: Object.freeze({
        title: "評価・組織との合致度・リスクを非表示にしてダウンロード",
        description: "この3つを外して出力します。",
      }),
    } satisfies Readonly<Record<PdfMode, PdfOptionTexts>>),
    submit: "ダウンロードする", // ボタン
    note: "A4サイズのPDFで保存されます。", // ボタンの下の注記
    closeLabel: "閉じる", // 右上の「×」の読み上げの名前
  }),
  // 作成中の表示（§2.4.5）。応答を待つ間は preparing と棒 0%、応答が届いたら saving と棒 100%
  progress: Object.freeze({
    title: "PDFを作成しています", // 見出し（作成中の表示の dialog の名前）
    preparing: "準備しています…",
    saving: "保存しています",
  }),
  // 失敗の表示（§2.4.6）。文は失敗の理由によらず同じ
  failure: Object.freeze({
    title: "PDFの作成に失敗しました",
    detail: "通信状況をご確認のうえ、もう一度お試しください。",
    close: "閉じる", // ボタン
  }),
  // ファイル名の固定の文字（§2.6）。「{本人の名前}様_診断結果」と、非表示の PDF だけ後ろに「（評価・リスクなし）」
  filename: Object.freeze({
    suffix: "様_診断結果",
    restricted: "（評価・リスクなし）",
    fallback: "診断結果", // 本人の名前が空のときの名前（§2.6 の「空なら」）
  }),
});
