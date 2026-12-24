// 新機能のお知らせ 3 つ（在籍・退職の分析、AI 育成・定着アドバイザー、AI 採用・育成アドバイザー）の文言（11-8 §2.8.3〜§2.8.5 が正。型は §3.14、
// 「閉じる」と下の注記は §2.8.2・§2.15）。JSX に直書きせず、この定数を使う（06 §10.5）。次の 3 つのほかは参照元の文言のままで、K-19 で
// 置き換えた語は無い（11-8 §0.5）。参照元から変えた 3 つは、どれも依頼主の確認が要り（11-8 7 章の 1〜3。11 総論 7.2 の 26〜28）、確認まで
// 仕様書の案のまま:
//   26. お知らせ A の使い方の太字を、今の画面のボタンの名前にする（K-20 (3)）
//   27. お知らせ E の番号 4（マニュアルの更新）を出さない（K-38）
//   28. お知らせ E の注記を、区分の規則（K-28）の事実の文にする（K-35）
// 太字のある文（リードと使い方の文）は、太字かどうかで分けた部分の並びで持ち、前から順につなぐと 1 つの文になる。参照元の文字の「✦」は、
// アプリでは SVG（SparkIcon）で描く（§2.8.6。K-05）ので、文字には入れず、すぐ後ろの部分に spark の印を付ける（「✦」の前のかぎかっこは、
// 同じ太字でも別の部分になる）。「✦」の後ろと太字の前後の半角の空白は、文言のまま残す。
// 出すお知らせと順（E → D → A）はサーバが決める（lib/services/announcements.ts。§2.8.1）。画面の部品（Client Component）とサーバの両方から
// 読めるように、実行時には何も読まない
import type { AnnouncementKey } from "@/lib/db/types";

// 部品（components/**）は lib/db を型でも import できない（01 §3.5 第 2 群）ので、お知らせのキーの型はここから使う
export type { AnnouncementKey };

/** 項目のアイコン（§2.8.6）。人・吹き出し・芽は 11-6 の ai-icons.tsx、的・握手は announcement-icons.tsx の部品 */
export type AnnouncementIcon = "user" | "chat" | "sprout" | "target" | "handshake";

/** 文の部分。bold は太字（b 要素）、spark は文字の前に置く星（SparkIcon。参照元の「✦」の場所） */
export interface TextPart {
  readonly text: string;
  readonly bold?: true;
  readonly spark?: true;
}

/** お知らせ 1 つの中身（§3.14） */
export interface AnnouncementContent {
  readonly key: AnnouncementKey;
  /** 見た目（11-8 別表B。本文のクラス .ann-a・.ann-d・.ann-e と、箱のクラス .ann-box--a・--d・--e） */
  readonly variant: "a" | "d" | "e";
  readonly badge: string;
  /** 見出し 2 の 2 行（間で改行する） */
  readonly titleLines: readonly [string, string];
  readonly lead: readonly TextPart[];
  /** A・D はアイコン・見出し・説明。E は番号の付いた文で、アイコンと見出しは無い（番号は並びの順の 1〜3） */
  readonly items: readonly {
    readonly icon: AnnouncementIcon | null;
    readonly title: string | null;
    readonly text: string;
  }[];
  /** 使い方の文（左に札 ANNOUNCEMENT_HOWTO）。E には無い */
  readonly howto: readonly TextPart[] | null;
  /** 本文の終わりの注記。E だけ */
  readonly note: string | null;
}

const BADGE = "NEW FEATURE"; // 3 つとも同じ

/** お知らせのキーから中身を引く（出す順に並べた） */
export const ANNOUNCEMENTS: Readonly<Record<AnnouncementKey, AnnouncementContent>> = {
  // お知らせ E（在籍・退職の分析。§2.8.5）
  employment_analysis: {
    key: "employment_analysis",
    variant: "e",
    badge: BADGE,
    titleLines: ["在籍・退職の分析が", "使えるようになりました"],
    lead: [
      {
        text: "在籍しているスタッフと退職したスタッフを登録すると、「辞めやすいタイプ」や「勤続年数」が見えるようになります。",
      },
    ],
    items: [
      {
        icon: null,
        title: null,
        text: "「在籍・退職」画面で、入社日・退職日を登録できます（各行の右端の「変更」から）。",
      },
      {
        icon: null,
        title: null,
        text: "「組織内分類」で、「全員／在籍／退職」を切り替えて見られます。",
      },
      {
        icon: null,
        title: null,
        text: "キャラクターのタイプごとに、退職の割合と平均の勤続年数が分かります。人数が少ないうちは参考値としてご覧ください。",
      },
      // 参照元の番号 4「マニュアルを、最新の画面に合わせて更新しました。」は出さない（K-38）
    ],
    howto: null,
    // 参照元: ※ これまでに受験された方は、「求職者」ではなく、いったん「在籍」にしております。退職された方や応募者の方は、各行の区分から変更してください。（K-35・K-28）
    note: "※ 区分は、求職者用の回答リンクから受験された方を「求職者」、既存スタッフ用の回答リンクと再受験のリンクから受験された方を「在籍」にしております（これまでに受験された方も同じです）。退職された方や、区分が違う方は、各行の区分から変更してください。",
  },
  // お知らせ D（AI 育成・定着アドバイザー。§2.8.4）
  ai_training: {
    key: "ai_training",
    variant: "d",
    badge: BADGE,
    titleLines: ["AI 育成・定着アドバイザー", "が使えるようになりました"],
    lead: [
      { text: "在籍スタッフの診断結果を、現場の状況と掛け合わせて" },
      { text: "育成と定着の打ち手", bold: true },
      { text: "に変換します。" },
    ],
    items: [
      {
        icon: "target",
        title: "「今、何をすべきか」の一手",
        text: "期待役割へのマッチ度・離職リスク・サポートの必要度を判定し、考えられる原因とすぐ打てる一手を提示します。",
      },
      {
        icon: "sprout",
        title: "期待役割までの進め方",
        text: "足りている力・欠けている力を整理し、STEP形式の進め方を「そのまま使える声かけ例」つきで提示します。",
      },
      {
        icon: "chat",
        title: "日常の接し方（○と×）",
        text: "教える・任せる・認める・直すの場面ごとに、効く接し方とNGを声かけ例つきで提示します。",
      },
      {
        icon: "handshake",
        title: "次回の1on1で聞くこと",
        text: "そのまま聞ける質問と「何を見極めるか」をセットで提示。面談が雑談で終わりません。",
      },
    ],
    howto: [
      { text: "診断結果ページで " },
      { text: "「", bold: true },
      { text: " 育成・定着AI解説」", bold: true, spark: true },
      { text: " に切り替えて、現場の状況（8項目）を選ぶだけ。数十秒でレポートが生成されます。" },
    ],
    note: null,
  },
  // お知らせ A（AI 採用・育成アドバイザー。§2.8.3）
  ai_recruitment: {
    key: "ai_recruitment",
    variant: "a",
    badge: BADGE,
    titleLines: ["AI 採用・育成アドバイザー", "が使えるようになりました"],
    lead: [
      { text: "診断結果を、そのまま使える" },
      { text: "採用と定着のアドバイス", bold: true },
      { text: "に変換します。" },
    ],
    items: [
      {
        icon: "user",
        title: "この人物の要約と判定",
        text: "スコアから人物像を一言で。即戦力性・離職リスク・総合判定まで自動で提示します。",
      },
      {
        icon: "chat",
        title: "面接で深掘りすべき質問",
        text: "その人に合わせた質問と「何を見極めるか」を提示。面接でそのまま使えます。",
      },
      {
        icon: "sprout",
        title: "長く働いてもらうための接し方",
        text: "関わり方・任せ方・認め方・伸ばし方に加え、辞めそうなサインと引き止め方まで。",
      },
    ],
    // 参照元の太字: 「✦ AI解説を表示」（今の画面に無いボタン。K-20 (3)）
    howto: [
      { text: "診断結果ページの " },
      { text: "「", bold: true },
      { text: " 採用向けAI解説を生成」", bold: true, spark: true },
      { text: " ボタンを押すだけ。数十秒でレポートが生成されます。" },
    ],
    note: null,
  },
};

/** 使い方の文の左の札（A・D。§2.8.3・§2.8.4） */
export const ANNOUNCEMENT_HOWTO = "使い方";

/** 閉じるボタンと、その下の注記（3 つとも同じ。§2.8.2） */
export const ANNOUNCEMENT_CLOSE = "閉じる";
export const ANNOUNCEMENT_FOOTNOTE = "※ このお知らせは一度閉じると表示されません";

/**
 * 「閉じる」の操作を受けないでおく時間（ミリ秒。アプリ）。お知らせが開いた時刻と、前に押した時刻（閉じなかった分も数える）から測る。前のお知らせの
 * 「閉じる」を続けて押した分を、開いたばかりの次のお知らせや、最後のお知らせの下の画面が受けないための値（読まないうちに既読にせず、下の一覧の行なども
 * 開かない）。0.5 秒は、ブラウザが続けて押したと数える間（クリックの detail が増える間）と同じくらいで、見てから 1 回ずつ押す操作は変わらない長さと
 * して決めた（推定）
 */
export const ANNOUNCEMENT_OPEN_GUARD_MS = 500;
