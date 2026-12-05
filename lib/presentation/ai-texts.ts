// AI 解説の領域（結果詳細の #ai。11-6）の画面の文言（11-6 §2.15 が正。領域とタブの行の読み上げの名前は §2.1）。JSX に直書きせず、
// この定数を使う（06 §10.5）。T-09（採用向けの末尾）・T-18・T-29・T-30 群（AI_FAILURE_TEXTS・aiFailureText）は admin-texts.ts から
// 移した文言で、文は今のまま。T-17 は生成中の文（generating）に置き換わる（§2.3.3）。K-19 で置き換えた文言は、参照元の原文を
// コメントに残す（11-6 §0.5。育成・定着の表示と 8 項目の文言には、置き換えた文言が無い）。「~」は半角（§2.3.3）、「…」は U+2026 で、
// 「◎」「△」「⚠」「＆」「！」「○」「×」は文字のまま書く（アイコンにしない。§2.14）。育成・定着の 8 項目のラベルと選択肢は
// lib/masters/training-context.ts にある。経年比較の文言（longitudinal）は、PR-7.11a が表示制限（hidden）・11-7 の確認画面の補足
// （readyNote）・読み上げ（live。「〜」は U+301C）を、PR-7.11b が作成中（generating）・確認画面の失敗の文（errors）・レポート（report。
// §2.6.7・§2.6.8）を足した。レポートの値の入る文は関数、太字を含む文は [前, 太字, 後]（11-7 の KhEmphasis と同じ形）で、記号は
// 仕様書の文字のまま（「〜」U+301C・「＝」U+FF1D・「／」U+FF0F・「：」U+FF1A・「→」U+2192）。11-7 の画面だけの文言は
// longitudinal-texts.ts（11-7 §2.18）。画面の部品（Client Component）が読む純粋なモジュール。
// 依頼主の確認が要る文言（11-6 7 章の 5。11 総論 7 章の 21）は、確認まで仕様書の案のまま: 準備中の注記（AI_TEXTS.notReady と、
// 経年比較の確認画面の 503 の文 AI_TEXTS.longitudinal.errors.disabled。同じ文）
import type { AiStartKind, RecruitmentChipKind, TrainingChipKind } from "./ai-area";
import type { LongitudinalGroup } from "./longitudinal-calc";
import type { KhEmphasis } from "./longitudinal-texts";
import type { AiFailureReason } from "@/lib/ai/errors";
import type { AiAnalysisKind } from "@/lib/ai/kinds";

export const AI_TEXTS = {
  // 領域とタブの行の読み上げの名前（§2.1。section と role="tablist" の aria-label）
  area: {
    label: "AI解説",
    tabsLabel: "AI解説の種類",
  },
  // タブ（§2.2）
  tabs: {
    recruitment: "採用向けAI解説",
    training: "育成・定着AI解説",
    longitudinal: "経年比較AI解説",
  } satisfies Readonly<Record<AiAnalysisKind, string>>,
  // 生成ボタン（§2.3.2）。失敗のあとも同じ文言で作り直す（参照元に「再試行」のボタンは無い。§2.15）
  generate: {
    recruitment: "採用向けAI解説を生成",
    training: "育成・定着AI解説を生成",
  } satisfies Readonly<Record<AiStartKind, string>>,
  notReady: "この AI 解説は準備中です。", // 有効でない種類の押せない生成ボタンの下（§2.3.2。アプリだけの文）
  // 生成前の案内（§2.3.1）。見出し（.ih-t）・副題（.ih-s）・特徴 3 行（太字 .fi-t と説明 .fi-d）
  intro: {
    // 採用向け（§2.4.2）。見出しは「AI 採用アドバイザー」で、表示の見出し帯の「AI 採用・育成アドバイザー」と語が違う（参照元どおり）
    recruitment: {
      title: "AI 採用アドバイザー",
      subtitle: "診断結果を、面接と採用判断で使える形に変換します",
      features: [
        {
          title: "即戦力性・離職リスク・総合判定",
          description: "採用すべきかの判断材料を、3つの指標で提示します",
        },
        {
          title: "この人物の要約と、強み・注意点",
          description: "スコアから人物像を一言で。面接前に見極めたい点も具体的に",
        },
        {
          title: "面接で深掘りすべき質問",
          description: "その方に合わせた質問と、何を見極めるかまで提示します",
        },
      ],
    },
    // 育成・定着（§2.5.2）。枠（.need）と警告（.warn）は太字（b）の部分を strong に分けて持つ
    training: {
      title: "AI 育成・定着アドバイザー",
      subtitle: "すでに働いているスタッフを、どう育て、どう定着させるか",
      features: [
        {
          title: "すぐに手を打つべき理由と、その一手",
          description: "いま何が起きているか、今週まず何をするかを提示します",
        },
        {
          title: "期待する役割に向けて、どう育てるか",
          description: "何が足りず、どう埋めるかを順番に沿って提示します",
        },
        {
          title: "日常の接し方と、1on1で聞くこと",
          description: "そのまま使える言い方つき。○と×の形で提示します",
        },
      ],
      need: {
        before: "下の8項目にご記入いただくことで、",
        strong: "その方の今の状況に合わせた内容",
        after: "を生成します。すべて選択式で、20秒ほどで完了します。",
      },
      // mark は左の「！」の丸（.warn-i。記号だけの印で、読み上げない）
      warn: {
        mark: "！",
        before: "一度生成した内容は、",
        strong: "あとから修正できません",
        after: "。生成前に入力内容をご確認ください。",
      },
    },
  },
  // 生成中（§2.3.3。採用向けと育成・定着で同じ。T-17 を置き換える）。lines は説明の 2 行（間で改行する）
  generating: {
    title: "AIが解説を作成しています",
    lines: [
      "スコアを読み込み、人物の要約・面接のアドバイスを生成中…",
      "完了まで30~90秒ほどお待ちください",
    ],
  },
  failed: "AI解説の生成に失敗しました。", // T-18。失敗の枠では、続けて理由の文（aiFailureText）を出す（§2.3.4）
  pollingTimeout: "時間内に完了しませんでした。ページを再読み込みしてください", // T-29（読み直しが 10 分たっても終わらない。§2.3.4）
  // 採用向けの表示（§2.4.3。行末のコメントの括弧の数字は §2.4.3 の表の順）
  recruitmentView: {
    band: "AI 採用・育成アドバイザー", // 見出し帯
    // 注意書き（ai-10・compare-M1。参照元は CSS の ::before。アプリは文字の要素。K-31 ⑤）
    caution:
      "ご注意：この解説は「個人」だけを見た結果です。採用の判断では、「概要」で比較組織を選んだときに出る「組織との合致度」が高い人ほど、採用しやすい目安になります。",
    // 判定チップのラベル（並びは ai-area.ts の RECRUITMENT_CHIP_ORDER）
    chips: {
      sokusenryoku: "即戦力性",
      teichaku_risk: "離職リスク",
      sougou: "総合判定",
    } satisfies Readonly<Record<RecruitmentChipKind, string>>,
    summary: "この人物の要約", // 節の見出し（6）
    strengths: "◎ このサロンで活きる強み", // 強みの箱の見出し（7）。参照元: ◎ このクリニックで活きる強み。K-19
    cautions: "△ 採用前に見極めたい注意点", // 注意点の箱の見出し（7）
    questions: "面接で深掘りすべき質問", // 節の見出し（8）
    intentLabel: "見極め：", // 質問の intent の前（8）
    retention: "長く働いてもらうための接し方・育て方", // 節の見出し（9）
    retainAlert: "⚠ 辞めそうなサイン ＆ 引き止めの一手", // 辞めそうなサインの箱の見出し（10）
    sign: "サイン", // 札（10）
    action: "一手", // 札（10）
    // 末尾（11。T-09）。参照元: …生成結果は院長が内容をご確認のうえご活用ください。K-19
    footer:
      "※ 診断スコア（16特性・ソーシャルスタイル・リスク指標）をもとにAIが自動生成しています。生成結果は責任者が内容をご確認のうえご活用ください。",
    empty: "-", // 値が空の文字のとき（判定チップの値を含む。§2.4.3・§2.4.4）
  },
  // 育成・定着の表示（§2.5.5。行末のコメントの括弧の数字は §2.5.5 の表の順）。判定チップの値が空の文字のときの「-」は
  // recruitmentView.empty を使う（採用向けと同じ。§2.5.5）
  trainingView: {
    band: "AI 育成・定着アドバイザー", // 見出し帯（1）
    tag: "在籍スタッフ向け", // 見出し帯の札（1）
    // 判定チップのラベル（2。並びは ai-area.ts の TRAINING_CHIP_ORDER）
    chips: {
      match: "期待役割へのマッチ度",
      risk: "離職リスク",
      support: "サポートの必要度",
    } satisfies Readonly<Record<TrainingChipKind, string>>,
    urgent: "1. すぐに手を打つべき理由と、その一手", // 節の見出し（3）
    hypotheses: "考えられる原因と、その確からしさ", // 原因の枠の見出し（3）
    possibility: "可能性 ", // 原因の札の前置き（3。札は「可能性 」+ level。ai-area.ts の hypothesisBadge）
    outOfDiagnosis: "診断外", // 原因の札（3。level が「診断外」のときは前置きを付けない）
    role: "2. 期待役割に向けて", // 節の見出し（4）
    have: "◎ 足りている", // 箱の見出し（4。role.have）
    lack: "△ 欠けている", // 箱の見出し（4。role.lack）
    steps: "このように進めてください", // ステップの見出し（4。role.steps）
    daily: "3. 日常の接し方（○と×）", // 節の見出し（5）
    okMark: "○ ", // すべき行動（ok）の前（5。「○ 」+ ok。記号と本文の全体を太字にする）
    ngMark: "× ", // 避けるべき行動（ng）の前（5。「× 」+ ng。同上）
    oneonone: "4. 次回の1on1で聞くこと", // 節の見出し（6。採用向けの「見極め：」の前置きは無い）
    // 末尾（7）
    footer:
      "※ 診断スコア（16特性・ソーシャルスタイル・資質タイプ）と、ご入力いただいた勤務状況をもとにAIが自動生成しています。",
  },
  // 育成・定着の 8 項目の入力欄（§2.5.3）。8 項目のラベルと選択肢は lib/masters/training-context.ts を使う（ここには写さない）
  trainingContext: {
    heading: "現場の状況を入力（8項目）", // 入力欄の見出し
    placeholder: "選択してください", // 先頭の選択肢（値は空。未選択の表示）
  },
  // 経年比較（§2.15 の longitudinal.*）
  longitudinal: {
    // 表示制限の見出しと本文（§2.6.6 の LongitudinalHiddenNotice。11-7 の状態 7 も同じ部品）。参照元: このスタッフの経年比較は、
    // 院長のアカウントでのみ表示されます／必要な場合は、院長にご確認ください。K-19
    hidden: {
      title: "このスタッフの経年比較は、責任者のアカウントでのみ表示されます",
      body: "必要な場合は、責任者にご確認ください。",
    },
    // 11-7 の確認画面の補足（11-7 §2.11 の 5）。参照元: …院長・幹部向けの参考情報で、…。K-19
    readyNote:
      "先に「育成・定着AI解説」を作成しておくと、その内容も反映されます（任意）。責任者・幹部向けの参考情報で、本人への共有や人事評価の根拠にはお使いになれません。",
    // 読み上げ（§2.6.4。入れる要素は 11-7 のパネルの見えない通知の領域。11-7 §2.14）: 押したとき（started）、レポートが出たとき
    // （done）、この画面で始めていない作成中の表示を出したとき（開いたときに状態が generating だったときを含む。elsewhere）
    live: {
      started: "経年比較レポートを作成しています。1〜2分ほどかかります",
      done: "経年比較レポートができました",
      elsewhere: "別の画面でレポートを作成中です",
    },
    // 作成中（§2.6.6 の LongitudinalGenerating）。見出し（h2）と本文（p）。本文は、この画面で作成を始めたなら here、それ以外（別の
    // 画面で始まった、または作成中に再読み込みした）なら elsewhere
    generating: {
      title: "経年比較レポートを作成しています",
      here: "1〜2分ほどかかります。画面を閉じずに、このままお待ちください。",
      elsewhere: "別の画面から作成が始まっています。終わると、ここに表示されます。",
    },
    // 確認画面のエラーの枠（11-7 §2.11 の .err）の失敗の文（§2.6.4 の表の 4 つの文。出し分けは ai-area.ts の longitudinalErrorText）:
    // 502 で理由が invalid_json・truncated・refusal（retry）、読み直しが 10 分たっても generating のまま（slow）、開いたときに状態が
    // failed か保存した出力が読めない（previousFailed）、503 AI_KIND_DISABLED（disabled。notReady と同じ文）。502 のほかの理由は
    // aiFailureText の文、409 LONGITUDINAL_* は応答の message、404 は今の採用向けと同じ通知（Toast）
    errors: {
      retry: "レポートをうまく作成できませんでした。お手数ですが、もう一度作成してください。",
      slow: "作成に時間がかかっています。作成済みなら、ページを再読み込みすると表示されます。表示されない場合は、もう一度作成してください。",
      previousFailed: "さきほどの作成に失敗しました。もう一度お試しください。",
      disabled: "この AI 解説は準備中です。",
    },
    // レポート（§2.6.7 の表の順。反映の帯は §2.6.8）。見出し帯の期間・段階の名前・変化の大きさの値・引用の「」・差の書き方は
    // longitudinal-calc.ts の関数（spanText・RISK_LEVEL_LABELS・changeSize・quoteSay・signedText）
    report: {
      // 2. 注意書き。参照元: 院長・幹部向けの参考情報です。本人への共有や、人事評価の根拠にはお使いにならないでください。K-19
      disc: "責任者・幹部向けの参考情報です。本人への共有や、人事評価の根拠にはお使いにならないでください。",
      // 3. 警告（当てはまるものだけ）: 信頼係数の低い回（t は lowTrustText）、算出されていないまとまり（b は blankNoteText）
      warnTrust: (t: string): KhEmphasis => [
        `信頼係数が40%未満の回があります（${t}）。落ち着いて答えられなかった可能性があり、`,
        "その回のスコアは参考値",
        "です。",
      ],
      warnBlank: (b: string): KhEmphasis => [
        `算出されていない項目があります（${b}）。`,
        "その項目は比較から外しています",
        "。",
      ],
      // 4. カード 3 つ。比べられないとき（変化の大きさ・離職リスク）の値
      na: "比較できません",
      // 変化の大きさのカード（値は changeSize の label）。説明は、回答のぶれの可能性（isShaky）があれば shaky、変化した項目が 6 以上
      // review、3 以上 partly、それ以外 keep
      size: {
        title: "変化の大きさ",
        naNote: "性格特性が算出されていない回があります",
        movedOf16: (n: number) => `16項目中 ${n}項目が変化`,
        shaky: "回答のぶれの可能性があるため、参考として見てください",
        review: "接し方を見直す時期です",
        partly: "接し方の一部を見直す時期です",
        keep: "今の接し方を続けられます",
      },
      // 離職リスクのカード（longitudinal-calc.ts の riskChip）。前回の言い方は fromKind が same・near・arrow。上げ（bump）のときの説明の
      // 前置きは scoreOnly（from は same・near の文か prevWas）。差の大きい 4 項目が無ければ calm。最下段は average
      risk: {
        title: "離職リスク",
        naNote: "リスクが算出されていない回があります",
        bumped: "最近の様子を加味",
        same: "前回と変わらず",
        near: "前回とほぼ同じ",
        arrow: (prev: string) => `${prev} →`,
        scoreOnly: (level: string, from: string) => `スコアだけでは「${level}」（${from}）`,
        prevWas: (prev: string) => `前回は「${prev}」`,
        // 差の大きい 4 項目の 1 つ（「{項目名} 」に続けて太字の差の書き方。折り返さないまとまり）
        moveLabel: (label: string) => `${label} `,
        calm: "関わる4項目に大きな変化なし",
        average: (prev: number, now: number) =>
          `就業辞退・退職トラブル・メンタル不服・コミュ起因の支障の平均 ${prev} → ${now}`,
      },
      // これからの重点のカード（値は focus。小見出しの下に top.action）
      focus: {
        title: "これからの重点",
        top: "最優先の一手",
      },
      // 5. 良い変化（readings の種類 a）・注意したい変化（種類 b）。行は項目名・「{前回} → {今回}」・差の書き方の丸札
      panels: {
        good: { title: "良い変化", note: "プラスに働く変化と、下がったリスク" },
        watch: { title: "注意したい変化", note: "マイナス面が出やすい変化と、上がったリスク" },
        count: (n: number) => `${n}項目`,
        risk: "リスク", // リスクの項目の札
        fromTo: (prev: string, now: string) => `${prev} → ${now}`,
        none: "当てはまる変化はありません",
      },
      // 6. 育成・定着の反映（§2.6.8 の .used）。札と、写しの 4 項目の「{ラベル}：」（続けて太字の表示名）
      used: {
        tag: "今回の育成・定着AIの内容を反映しています",
        item: (label: string) => `${label}：`,
      },
      // 7. 最優先の一手（top）。場面・理由の行の見出し
      today: {
        title: "最優先の一手",
        scene: "場面",
        why: "理由",
      },
      // 8. 前回からの変化（readings）。sign の札と、ev の前置き
      readings: {
        title: "前回からの変化",
        note: "数字の変化が、現場で何を意味するか",
        sign: "出やすいサイン",
        ev: "根拠：",
      },
      // 9. そのほかの接し方（levers）。mode の札の文字は mode で、空なら defaultMode
      levers: {
        title: "そのほかの接し方",
        note: "変えるところと、続けるところ",
        defaultMode: "変える",
      },
      // 10. 次の面談（1対1）の進め方（ask が空でない readings）。tag の札、小見出し、答えの表の「→」（記号だけの印）、理由の札
      interview: {
        title: "次の面談（1対1）の進め方",
        note: "最初の質問と、答えごとの「次の一言」。それぞれの理由を、スコアの変化で示しています",
        check: (tag: string) => `${tag}を確かめる`,
        ask: "最初の質問",
        follow: "返ってきた答えと、次の一言",
        arrow: "→",
        ng: "避けたい聞き方",
        goal: "ここまで聞ければ十分",
        why: "理由",
      },
      // 11. 前回と今回のスコア比較（longitudinal-calc.ts の buildScoreComparison）。まとまりの名前・目盛りの説明・数え方の札（リスクは
      // 悪化・改善）は §2.6.7 の表。行の数値は、見えない「前回 」「今回 」（.sr）を前に置いた「{前回} → {今回}」
      compare: {
        title: "前回と今回のスコア比較",
        noteAll: "すべての項目を表示しています",
        noteChanged: "変化のあった項目だけを表示しています",
        legendPrev: "前回",
        legendNow: "今回（上昇・低下で色が変わります）",
        showFlat: (n: number) => `変化の小さい${n}項目も表示する`,
        hideFlat: "変化のあった項目だけに戻す",
        groups: {
          traits: {
            name: "性格特性",
            scale: "0〜30（中央の線＝平均15）",
            up: (n: number) => `上昇 ${n}`,
            down: (n: number) => `低下 ${n}`,
          },
          risks: {
            name: "リスク",
            scale: "0〜100（高いほど危険・中央の線＝50）",
            up: (n: number) => `悪化 ${n}`,
            down: (n: number) => `改善 ${n}`,
          },
          compatibility: {
            name: "組織との相性",
            scale: "0〜100（中央の線＝50）",
            up: (n: number) => `上昇 ${n}`,
            down: (n: number) => `低下 ${n}`,
          },
          socialStyles: {
            name: "ソーシャルスタイル",
            scale: "0〜30（中央の線＝15）",
            up: (n: number) => `上昇 ${n}`,
            down: (n: number) => `低下 ${n}`,
          },
        } satisfies Readonly<Record<LongitudinalGroup, object>>,
        flat: (n: number) => `変化なし ${n}`,
        allNa: "算出されていない回があるため、比較できません",
        none: "変化のあった項目はありません",
        srPrev: "前回 ",
        srNow: "今回 ",
        arrow: " → ",
      },
      // 12. 次回の受験で確かめること（checks。longitudinal-calc.ts の nextCheckView の heading・body の種類ごと。n は checks の数）
      next: {
        plain: "次回の受験で確かめること",
        withYm: (ym: string) => `次回の受験（${ym}ごろ）で確かめること`,
        nextVisible: (ymd: string, n: number) =>
          `この後の受験（${ymd}）の結果で、この${n}つを確かめてください。`,
        nextHidden: (n: number) => `次回の受験結果で、この${n}つを確かめてください。`,
        passed: (ym: string, n: number) =>
          `再受験の時期になりました（目安：${ym}ごろ）。再受験の結果で、この${n}つを確かめてください。`,
        notYet: (n: number) =>
          `受験から1年たつと、この結果のページにお知らせが出ます。次回の受験結果で、この${n}つを確かめてください。`,
      },
      // 13. 末尾。trust（pct の値）に続けて、8 項目の写しがあれば withContext、無ければ scoreOnly、続けて tail
      foot: {
        trust: (prev: string, now: string) => `信頼係数：前回 ${prev} ／ 今回 ${now}。`,
        withContext: "診断スコアと、育成・定着AIの入力内容をもとにAIが作成した参考情報です。",
        scoreOnly: "診断スコアをもとにAIが作成した参考情報です。",
        tail: "人事評価の根拠ではなく、関わり方の参考としてお使いください。",
      },
    },
  },
} as const;

/** AI 解説の失敗理由コード → 表示文言（06 §3.5.9 の T-30 群。語彙は 07 §4.6 の AiFailureReason + 04 §5.9 の internal_error） */
export const AI_FAILURE_TEXTS: Readonly<Record<AiFailureReason | "internal_error", string>> = {
  provider_error: "AI サービスとの通信に失敗しました。時間をおいて再試行してください",
  rate_limited: "AI サービスが混み合っています。時間をおいて再試行してください",
  invalid_request: "AI 連携の設定に問題があります。運用担当者にお問い合わせください",
  auth_error: "AI 連携の設定に問題があります。運用担当者にお問い合わせください",
  config_error: "AI 連携の設定に問題があります。運用担当者にお問い合わせください",
  timeout: "生成に時間がかかりすぎたため中断しました。再試行してください",
  invalid_json: "AI の応答を解釈できませんでした。再試行してください",
  truncated: "AI の応答を解釈できませんでした。再試行してください",
  refusal: "AI が解説の生成を行いませんでした。再試行してください",
  internal_error: "生成処理でエラーが発生しました。再試行してください",
};

/** X-12: 未知の値・null は internal_error と同じ既定文言（理由コードをそのまま見せない） */
export function aiFailureText(code: string | null): string {
  if (code !== null && Object.hasOwn(AI_FAILURE_TEXTS, code)) {
    return AI_FAILURE_TEXTS[code as keyof typeof AI_FAILURE_TEXTS];
  }
  return AI_FAILURE_TEXTS.internal_error;
}
