// 経年比較のタブの 11-7 の画面（ロック画面・専用リンク画面・組み合わせ画面・新しい受験の案内・確認画面・受験回の切り替え・この後の
// 帯）と 1 年経過の帯の文言（11-7 §2.18 が正。値は参照元の原文で、キーと値は §2.18 の塊のまま。キーを足さない）。JSX に直書きせず、
// この定数を使う（06 §10.5）。差し込みのある文言は関数で、警告などの太字を含む文言は [前, 太字, 後] の 3 つ（KhEmphasis）。表示制限・
// 作成中・レポート・確認画面の補足・準備中・生成の失敗の文言は 11-6 の ai-texts.ts（AI_TEXTS.longitudinal・AI_TEXTS.notReady）。
// §2.18 に無い固定の文字（受験回のボタンの「{n}回目｜{受験日}」、いま開いている結果の「{氏名}｜{受験日} 受験」、「{n}回目の」
// 「新しい」、「{名字}さん」「この方」）は longitudinal-view.ts の関数に置く。「―」は U+2015、「…」は U+2026（参照元の文字のまま。
// 11-7 §2.5）。画面の部品（Client Component）が読む純粋なモジュール。
// 依頼主の確認が要る文言（11-7 7 章の 1〜3。11 総論 7 章の 23〜25）は、確認まで仕様書の案のまま: 組み合わせの候補の読み込み中と
// 失敗（loading・loadFailed）、組み合わせを拒まれたとき（linkConflict。409 の理由を問わず、同じ受験日のときも。候補が見えなくなった
// 404 と、本文が正しくない 422 にも使う）、組み合わせの通信の失敗（linkSlow。通信の失敗・応答なし・503 のほか、500 とほかの 5xx にも
// 使う）

/** 太字を含む文言（[前, 太字の部分, 後]。11-7 §2.18） */
export type KhEmphasis = readonly [before: string, strong: string, after: string];

export const KH_TEXTS = {
  switcherLabel: "受験回",
  switcherAria: "受験回の切り替え",
  latest: "最新",
  newerTitle: "新しい受験結果があります",
  newerBody: (ymd: string) =>
    `経年比較レポートは、新しい受験（${ymd}）のページで作成・確認できます。`,
  openNth: (nth: string) => `${nth}結果を開く`, // nth は「2回目の」または「新しい」
  noteBar: (ymd: string) => `この後に、新しい受験（${ymd}）があります。`,
  lockPreviewSpan: "前回 → 今回",
  lockPreviewTitle: "前回から伸びた力と、注意したい変化をまとめます。",
  lockPreviewBody: "前回と今回のスコアを比べて、次の一手を示します。",
  lockPreviewCards: ["変化の大きさ", "離職リスク", "これからの重点"],
  lockPreviewTop: "最優先の一手",
  lockPreviewTag: "変わらない点",
  lockPreviewDash: "―",
  lockTitle1: (who: string) => `前回の受験から、${who}は`, // who は「{名字}さん」か「この方」
  lockTitle2: "どう変わったでしょうか？",
  lockYoung: (ym: string) =>
    `再受験の目安は${ym}です。役割が変わった時などは、今すぐ依頼できます。`,
  lockOld: (ym: string) => `再受験すると、この結果（${ym}受験）とAIが比較します。`,
  lockMerits: [
    "伸びた力と、下がった力がひと目でわかる",
    "離職につながる変化を、早めに見つけられる",
    "その人に合った、次の一手が出る",
  ],
  requestButton: "再受験を依頼する",
  requestNote: "ご本人に送るリンクを発行します。この結果はそのまま残ります。",
  pickLink: (who: string) => `${who}の過去の受験結果があれば、前回として選ぶ`,
  reqTitle: (who: string) => `${who}に再受験を依頼する`,
  reqPill: "受験待ち",
  reqLead: "このリンクから受験すると、この結果が自動で「前回」になります",
  reqLinkHeading: (who: string) => `${who}専用のリンク`,
  reqLinkAria: "再受験用リンク",
  copy: "リンクをコピー",
  copied: "コピーしました",
  copyFailed: "コピーできませんでした",
  reqSend: "このリンクをご本人に送ってください。",
  reqNoLink: "リンクを作成できませんでした。ページを再読み込みしてください。",
  reqFacts: ["受験が終わると、新しい受験結果のページで経年比較レポートを作成できます"], // K-36
  back: "← 戻る",
  reqAltNote: "専用リンクを使わずに受けた場合に使います。",
  pickTitle: (who: string) => `${who}の別の受験と組み合わせる`,
  pickLead: "同じ人の受験を選ぶと、日付の古いほうを前回として比較します",
  pickHere: "いま開いている結果：",
  pickFind: "氏名で探す",
  pickAria: "組み合わせる受験",
  loading: "読み込んでいます…",
  loadFailed: "表示できませんでした。ページを再読み込みしてください。",
  noName: "（氏名なし）",
  later: "この結果より後",
  earlier: "この結果より前",
  nameDiffers: "氏名が違います",
  examOn: (ymd: string) => `${ymd} 受験`,
  pickNone: "組み合わせられる受験が見つかりません",
  confirmHead: "この組み合わせで比較します",
  prev: "前回",
  now: "今回",
  here: "いま開いている結果",
  confirmNewer: (ymd: string) => `レポートは、新しいほうの受験（${ymd}）のページで作成します。`,
  nameMismatch: ["氏名が一致していません。", "同じ人の受験か", "ご確認ください。"], // 2 つ目を太字
  decide: "この組み合わせで決定する",
  deciding: "決定しています…",
  decideNote: "レポートを作成するまでは、選び直せます。",
  linkConflict: "この受験は、すでに別の受験と組み合わされています。選び直してください。",
  linkSlow: "反映に時間がかかっています。ページを再読み込みしてください。",
  readyTitle: "AI 経年比較アドバイザー",
  readyLead: "前回と今回の受験結果を比べて、成長と変化を読み解きます",
  exam: "受験",
  examSince: (span: string) => `受験（前回から${span}）`,
  warnOrder: ["前回の受験日が、今回より後になっています。", "組み合わせを選び直して", "ください。"],
  warnName: (prevName: string): KhEmphasis => [
    `前回と今回で氏名が一致していません（前回：${prevName}）。`,
    "同じ人の受験か",
    "ご確認ください。",
  ],
  warnTrust: (t: string): KhEmphasis => [
    `信頼係数が40%未満の回があります（${t}）。落ち着いて答えられなかった可能性があり、`,
    "その回の数値は参考値",
    "になります。正確に比べたい場合は、再受験をご検討ください。",
  ],
  warnBlank: (b: string): KhEmphasis => [
    `算出されていない項目があります（${b}）。`,
    "その項目は比較から外します",
    "。",
  ],
  warnFinal: [
    "レポートは一度作成すると、",
    "作り直しや前回・今回の変更はできません",
    "。前回・今回の日付と氏名を確認してから作成してください。",
  ],
  generate: "経年比較レポートを作成する", // 前に読み上げない「✦ 」（✦ は 11-6 §2.14 の SparkIcon で描く）
  repick: "比較する受験が違う場合は、選び直す",
  bandTitle: "前回の回答から1年が経過",
  bandLead: "再受験で、1年間の変化をAIが比較します",
  live: {
    pick: "別の受験を選ぶ画面です",
    req: "再受験のリンクを発行する画面です",
    ready: "レポートを作成できる状態です",
    linked: "組み合わせを決定しました",
  },
} as const;
