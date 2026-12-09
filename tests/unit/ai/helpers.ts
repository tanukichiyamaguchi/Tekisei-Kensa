// lib/ai の単体テストの共通部品
import { readFileSync } from "node:fs";
import path from "node:path";

import { buildAiAnalysisInput } from "@/lib/ai/input";
import { buildLongitudinalUserText } from "@/lib/ai/prompts/longitudinal-v1";
import type {
  AiAnalysisInput,
  AiAnalysisOutput,
  LongitudinalAiInput,
  LongitudinalAiOutput,
  TrainingAiInput,
  TrainingAiOutput,
} from "@/lib/ai/types";
import { scoreAnswers } from "@/lib/scoring/score";

import { longitudinalExample } from "../presentation/longitudinal-example";
import { cyclicAnswers } from "../scoring/helpers";

/** 付録D §3 のリクエスト本文から system 指示とユーザー入力テンプレートを取り出す（本文は JSON 文字列のエスケープのまま） */
export function readAppendixDPrompt(): { readonly system: string; readonly user: string } {
  const md = readFileSync(path.join(process.cwd(), "docs", "付録D_AI解説仕様.md"), "utf8");
  const sysAt = md.indexOf('"text": "# あなたの役割');
  const sysStart = md.indexOf('"', md.indexOf(":", sysAt)) + 1;
  const sysEnd = md.indexOf('"\n      }\n    ]\n  },\n  "contents"', sysStart);
  const userAt = md.indexOf('"text": "【氏名】');
  const userStart = md.indexOf('"', md.indexOf(":", userAt)) + 1;
  const userEnd = md.indexOf('"\n        }\n      ]\n    }\n  ],', userStart);
  if (sysAt < 0 || sysEnd < 0 || userAt < 0 || userEnd < 0) {
    throw new Error("付録D §3 のプロンプトが見つかりません");
  }
  return { system: md.slice(sysStart, sysEnd), user: md.slice(userStart, userEnd) };
}

/**
 * 文書（docs からの相対の道筋）の節（sectionStart の見出しから sectionEnd の見出しの前まで。sectionEnd が null なら文書の終わりまで）に
 * ある「~~~~text」の囲みの中身を、出てくる順に返す（中身はそのまま。閉じる「~~~~」の前の改行を含む）
 */
export function readFencedTextBlocks(
  docPath: readonly string[],
  sectionStart: string,
  sectionEnd: string | null,
): string[] {
  const md = readFileSync(path.join(process.cwd(), "docs", ...docPath), "utf8");
  const start = md.indexOf(sectionStart);
  const end = sectionEnd === null ? md.length : md.indexOf(sectionEnd, start);
  if (start < 0 || end < 0) throw new Error(`${sectionStart} の節が見つかりません`);
  return [...md.slice(start, end).matchAll(/^~~~~text\n([\s\S]*?)^~~~~$/gm)].map((m) => m[1]!);
}

/**
 * 11-6 別表A（training-v1 の全文）の 2 つの囲みの中身。system は §A.1、user は §A.2 の囲みの中身そのまま（どちらも末尾に改行が
 * 1 つある。コードの user テンプレートはそれを除いたもの）
 */
export function readTrainingV1Appendix(): { readonly system: string; readonly user: string } {
  const blocks = readFencedTextBlocks(
    ["基本設計", "11_参照元の更新", "11-6_AI解説.md"],
    "## 別表A training-v1 の全文",
    "## 別表B longitudinal-v1 の全文",
  );
  if (blocks.length !== 2) throw new Error(`11-6 別表A の囲みが ${blocks.length} 個です`);
  return { system: blocks[0]!, user: blocks[1]! };
}

/** 11-6 別表B（longitudinal-v1 の全文）の囲みの中身。§B.1 の system そのまま（末尾に改行が 1 つある。§B.2 の user は囲みが無い） */
export function readLongitudinalV1Appendix(): { readonly system: string } {
  const blocks = readFencedTextBlocks(
    ["基本設計", "11_参照元の更新", "11-6_AI解説.md"],
    "## 別表B longitudinal-v1 の全文",
    "## 別表C ",
  );
  if (blocks.length !== 1) throw new Error(`11-6 別表B の囲みが ${blocks.length} 個です`);
  return { system: blocks[0]! };
}

/**
 * 付録D §6（育成・定着の版 training-v1）の 2 つの囲みの中身。§6.1 の system と §6.2 の user テンプレート（11-6 別表A と同じく、どちらも
 * 末尾に改行が 1 つある）。§6 は経年比較の §7 の見出しの前まで
 */
export function readAppendixDTrainingPrompt(): { readonly system: string; readonly user: string } {
  const blocks = readFencedTextBlocks(
    ["付録D_AI解説仕様.md"],
    "## 6. 育成・定着の版（training-v1",
    "## 7. 経年比較の版（longitudinal-v1",
  );
  if (blocks.length !== 2) throw new Error(`付録D §6 の囲みが ${blocks.length} 個です`);
  return { system: blocks[0]!, user: blocks[1]! };
}

/**
 * 付録D §7（経年比較の版 longitudinal-v1）の囲みの中身。§7.1 の system そのまま（11-6 別表B §B.1 と同じく、末尾に改行が 1 つある）。
 * §7 は文書の終わりまで。user テンプレートは {{prompt}} で囲みが無く、§7.2 の入力文の例と §7.3 のスキーマは「~~~~text」でない囲み
 */
export function readAppendixDLongitudinalPrompt(): { readonly system: string } {
  const blocks = readFencedTextBlocks(
    ["付録D_AI解説仕様.md"],
    "## 7. 経年比較の版（longitudinal-v1",
    null,
  );
  if (blocks.length !== 1) throw new Error(`付録D §7 の囲みが ${blocks.length} 個です`);
  return { system: blocks[0]! };
}

/** 03 §10.5 の T-06（周期回答）に、07 §2.4 の仮の氏名・職種を付けた入力 */
export function t06Input(overrides: Partial<AiAnalysisInput> = {}): AiAnalysisInput {
  return {
    ...buildAiAnalysisInput({
      respondentName: "山田 太郎",
      occupationCode: 2,
      score: scoreAnswers(cyclicAnswers()),
    }),
    ...overrides,
  };
}

/** 育成・定着の入力（T-06 に 11-6 §3.4 の要求の例の 8 項目を足したもの） */
export function t06TrainingInput(): TrainingAiInput {
  return {
    ...t06Input(),
    context: {
      tenure: "year_2",
      evaluation: "meets",
      expectedRole: "trainer",
      recentState: "low_energy",
      relationship: "specific_mismatch",
      wish: "skill_up",
      changeSinceJoining: "unchanged",
      concern: "few_reports",
    },
  };
}

/**
 * 経年比較の入力（11-6 §2.6.3 の入力文の例。例の値の前回・今回の受験から buildLongitudinalUserText で組み立てたもの。8 項目と
 * 育成・定着の一手は無い。氏名を含まない）
 */
export function longitudinalInput(): LongitudinalAiInput {
  const { previous, current } = longitudinalExample();
  return {
    userText: buildLongitudinalUserText({ previous, current, context: null, trainingAction: null }),
  };
}

/** 付録D §2 の形に沿った妥当な出力 */
export function validOutput(): AiAnalysisOutput {
  return {
    summary: "山田 太郎さんは、要するに現場の潤滑油になる人です。",
    verdict: { sokusenryoku: "高い", teichaku_risk: "低い", sougou: "推奨" },
    strengths: ["受付対応で丁寧さが活きる。", "滅菌作業を手順どおりに進められる。"],
    cautions: [
      "不注意からのミスに注意（不注意ミスリスク57.5）。",
      "意思決定を人に委ねがち（意思決定0）。",
    ],
    questions: [
      { q: "最近決まりを守って助かった経験は？", intent: "規則遵守の実感" },
      { q: "忙しい時の優先順位の付け方は？", intent: "段取り力" },
      { q: "ミスをした後どうしますか？", intent: "反省力" },
    ],
    retention: {
      levers: [
        { label: "関わり方", text: "週 1 回の短い面談をする。" },
        { label: "任せ方", text: "手順が明確な業務から任せる。" },
        { label: "認め方", text: "具体的な行動を褒める。" },
        { label: "伸ばし方", text: "得意な業務を広げる。" },
      ],
      sign: "報告の回数が減る。",
      action: "業務量を一緒に見直す。",
    },
  };
}

/** 11-6 §2.8.2 の形に沿った育成・定着の妥当な出力（氏名を含めない。数は各上限の内側） */
export function validTrainingOutput(): TrainingAiOutput {
  return {
    verdict: { match: "高い", risk: "中", support: "低い" },
    urgent: {
      why: "報告が少ないことと、退職トラブルのリスク（42.5）から、まず今の状況を確かめることが最優先です。",
      hypotheses: [
        { level: "高", text: "任される業務が増え、報告の時間を取れていない。" },
        { level: "中", text: "相談しにくいと感じている。" },
        { level: "診断外", text: "体調や私生活の変化。" },
      ],
      actions: [
        { label: "今週", text: "10 分の面談で最近の様子を聞く。" },
        { label: "聞き方", text: "責めずに、困っていることから聞く。" },
        { label: "", text: "報告の型を一緒に決める。" },
      ],
    },
    role: {
      why: "新人教育・指導担当に要る力 3 つのうち、2 つが備わっています。",
      have: ["正確に伝える力（規則遵守力18.5）。", "つまずきに気づく力（敏感さ16）。"],
      lack: ["間違いを正す力（謙虚さ13）。", "その場で判断する力（意思決定0。仕組みで回避）。"],
      steps: [
        {
          badge: "STEP 1",
          target: "土台づくり",
          title: "教える手順を一緒に書き出す。",
          body: "規則遵守力が高いので、手順があると力を出せます。",
          say: "「教える手順を一緒に整理しよう」",
          note: "書き出せたら次へ進みます。",
        },
        {
          badge: "STEP 2",
          target: "",
          title: "最初は責任者が横で見る。",
          body: "判断の場面は責任者が引き取ります。",
          say: "",
          note: "",
        },
      ],
      cond: "施術の技術の習得の状況は、診断では判別できません。",
    },
    daily: [
      {
        scene: "教える",
        ok: "手順を 1 つずつ示す。",
        ng: "一度に多くを伝える（覚えきれない）。",
        say: "「まずここまでやってみよう」",
      },
      { scene: "認める", ok: "具体的な行動を褒める。", ng: "曖昧に褒める。", say: "" },
    ],
    oneonone: [
      { q: "最近、困っていることはありますか。", intent: "業務量の話が出たら配分を見直す。" },
      { q: "教える役割をどう感じていますか。", intent: "負担と答えたら範囲を絞る。" },
      { q: "これから伸ばしたいことは何ですか。", intent: "答えに合わせて次の役割を相談する。" },
    ],
  };
}

/**
 * 11-6 §2.8.3 の形に沿った経年比較の妥当な出力（別表B の各項目の書き方に沿う。数は §2.6.3 の入力文の例の値を引く。氏名を含めず、
 * 本人は「{氏名}さん」。readings は a・b・c の 3 つ、sign は b だけ、levers は 2 つ、checks は 3 つ、top.ref は一手なしの空の文字）
 */
export function validLongitudinalOutput(): LongitudinalAiOutput {
  return {
    headline:
      "{氏名}さんは、お客様と話しながら自分で決める力が伸びた一方、気持ちの負担を抱えやすくなっています。",
    summary:
      "コミュニケーション力 12→15.5 と意思決定 35→47 が伸び、カウンセリングで自分から提案しやすくなっています。一方でメンタル不服 37.5→50 が上がりました。離職リスクは前回とほぼ変わらずです。",
    focus: "負担を早めに聞く",
    top: {
      label: "任せる",
      action: "デザイン提案を任せ、施術の後に 5 分だけ一緒に振り返る。",
      scene: "予約の少ない平日の午後、施術の後に。",
      why: "コミュニケーション力 12→15.5 と意思決定 35→47 から、お客様と話しながら自分で決める場面を任せられる時期です。メンタル不服 37.5→50 も上がっているので、任せた後に短く振り返り、負担を一人で抱えないようにします。",
      say: "「次のデザイン提案は{氏名}さんに任せたい。終わったら少し話そう」",
      ref: "",
    },
    levers: [
      {
        label: "認める",
        mode: "変える",
        after: "お客様への提案を、具体的な場面で認める。",
        why: "コミュニケーション力 12→15.5 の伸びを、続けやすくするため。",
        say: "「さっきの提案、お客様がとても喜んでいたね」",
      },
      {
        label: "教える",
        mode: "続ける",
        after: "衛生管理の手順は、今の確かめ方を続ける。",
        why: "規則遵守力 22→21 は変わらず高く、今の進め方が合っているため。",
        say: "",
      },
    ],
    readings: [
      {
        type: "a",
        tag: "良い変化",
        title: "お客様と話しながら決められる",
        text: "お客様との会話を自分から広げ、提案の内容も自分で決めやすくなっています。カウンセリングやデザイン提案を任せると力を出しやすい状態です。",
        sign: "",
        ev: "コミュニケーション力 12→15.5／意思決定 35→47",
        ask: "最近のカウンセリングで、うまくいったと感じた場面はありますか",
        intent:
          "任せられる場面を本人の言葉で確かめます。具体的な場面が出たら、その場面から任せます。",
        follow: [
          ["具体的な場面が出る", "「その進め方、ほかのお客様にも使えそうだね」"],
          ["思いつかない", "「この前のデザイン提案、よかったよ」"],
        ],
        ng: "もっと提案を増やせないかと迫る",
        goal: "任せたい場面が 1 つ分かる",
        qwhy: "コミュニケーション力 12→15.5 から、話しながら振り返りやすいため。",
        fwhy: [
          "意思決定 35→47 から、自分で決めた場面を広げやすいため。",
          "コミュニケーション力 12→15.5 の伸びを、具体的に伝えるため。",
        ],
        ngwhy: "意思決定 35→47 の伸びを、急かすと負担に変えてしまうため。",
        goalwhy: "コミュニケーション力 12→15.5 を活かす場面が 1 つ決まれば十分なため。",
      },
      {
        type: "b",
        tag: "注意したい変化",
        title: "気持ちの負担を抱えやすい",
        text: "仕上がりへのこだわりが強まり、うまくいかないときに一人で抱え込みやすくなっています。負担が表に出る前に、話せる場を作ることが大切です。",
        sign: "施術の後に、表情が硬いままのことが増える。休憩中の口数が減る。",
        ev: "メンタル不服 37.5→50／こだわり 19→22",
        ask: "最近、施術の後に気になって残ることはありますか",
        intent: "負担になっている場面を確かめます。あれば、振り返りの時間を一緒に決めます。",
        follow: [
          ["特にない", "「何かあったら、いつでも声をかけてね」"],
          ["仕上がりが気になる", "「どこが気になったか、一緒に見てみよう」"],
        ],
        ng: "気にしすぎだと言う",
        goal: "負担になる場面が 1 つ分かる",
        qwhy: "メンタル不服 37.5→50 が上がり、負担を抱えやすいため。",
        fwhy: [
          "メンタル不服 37.5→50 から、話しやすい場を残しておくため。",
          "こだわり 19→22 から、気になる点を一緒に確かめると安心するため。",
        ],
        ngwhy: "こだわり 19→22 の人に否定から入ると、抱え込みやすくなるため。",
        goalwhy: "メンタル不服 37.5→50 を踏まえ、まず場面が分かれば十分なため。",
      },
      {
        type: "c",
        tag: "変わらない強み",
        title: "決まりを守って丁寧に進める",
        text: "衛生管理や手順を守る力は、前回から変わらず高いままです。新しいことを任せるときも、手順を決めておくと安心して進められます。",
        sign: "",
        ev: "規則遵守力 22→21",
        ask: "今の衛生管理の手順で、やりにくいところはありますか",
        intent: "手順の中で負担になっているところを確かめます。あれば一緒に手順を見直します。",
        follow: [
          ["特にない", "「今の進め方で大丈夫。いつも助かっているよ」"],
          ["やりにくい所がある", "「どこを変えるといいか、一緒に考えよう」"],
        ],
        ng: "手順を守れているかだけを確かめる",
        goal: "手順の負担の有無が分かる",
        qwhy: "規則遵守力 22→21 は変わらず高く、手順の話から入りやすいため。",
        fwhy: [
          "規則遵守力 22→21 から、今の進め方を認めると続けやすいため。",
          "規則遵守力 22→21 から、手順を一緒に決めると安心するため。",
        ],
        ngwhy: "規則遵守力 22→21 が高い人に確認だけを重ねると、負担になるため。",
        goalwhy: "規則遵守力 22→21 を活かすには、負担の有無が分かれば十分なため。",
      },
    ],
    checks: [
      "メンタル不服のリスクが 40 以下に下がっているか（今回50）",
      "意思決定が 40 以上を保っているか（今回47）",
      "こだわりが 20 以下に落ち着いているか（今回22）",
    ],
  };
}
