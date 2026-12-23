// 類似分析のポップアップの文言（11-5 §2.7 が正。場所と文は §2.3.4 の表で、参照元の HTML J の文言）。JSX に直書きせず、この定数を
// 使う（06 §10.5）。差し込みのある文言は関数にし、数の入力や氏名をはさむ文は、はさむものの前と後ろの文字に分けて持つ。太字を含む
// 説明の枠の 4 行は、太字かどうかで分けた文字の並びで持つ。
// 値は参照元の文字のままで、「〜」は波ダッシュ（U+301C）、「％」「：」「（）」は全角、「類似 高」などの間・「差 」の後ろ・「{氏名} さん」の
// 間は半角の空白（§2.3.4）。参照元から変えた文（小見出しと説明）は、参照元の原文をコメントに残す。参照元のバッジ「例のデータ」は
// 出さない（K-34）。
// 類似の段階の名前と大きい文（zones）・「高」「中」「低」（levels）は、similarity-view.ts の similarityZone・matchLevel・similarityGauge
// もここから返す（文言を 2 か所に置かない）。「類似分析」のボタンの文字は result-detail-texts.ts の RESULT_DETAIL_TEXTS にある。
// 依頼主の確認が要る文言（11-5 7 章の 1〜3。11 総論 7.2 の 12〜14）は、確認まで仕様書の案のまま: 説明（lead）・読み込み中（loading）・
// 失敗（failed）。画面の部品（Client Component）と similarity-view.ts が読む純粋なモジュール
import type { SimilarityZoneKey } from "./similarity-view";

/** 説明の枠の 1 行を、太字かどうかで分けた文字（前から順につなぐと 1 行の文になる） */
export interface SimilarityHowtoPart {
  readonly text: string;
  readonly strong: boolean;
}

const plain = (text: string): SimilarityHowtoPart => Object.freeze({ text, strong: false });
const strong = (text: string): SimilarityHowtoPart => Object.freeze({ text, strong: true });
const howtoItem = (...parts: readonly SimilarityHowtoPart[]) => Object.freeze(parts);

/** 類似の段階の文言（段階の名前と、類似度のカードの大きい文） */
interface SimilarityZoneTexts {
  readonly label: string;
  readonly heading: string;
}

/** 「高」「中」「低」（スキルの段階の札と件数、ゲージの帯の名前） */
const LEVELS = Object.freeze({
  ok: "高",
  yel: "中",
  red: "低",
} as const satisfies Readonly<Record<SimilarityZoneKey, string>>);

/** 「類似度」（類似度のカードの輪の中と、一覧の「{類似度}%」の下） */
const SIMILARITY = "類似度";

/** 「{類似度}%」（ゲージのピンと一覧。「%」は半角。n は 0〜100 の整数） */
const percent = (n: number) => `${n}%`;

/** 氏名が空のときに出す名前（参照元どおり。アプリの受検者は氏名が必須で、通常は起きない） */
const NO_NAME = "（名前なし）";

export const SIMILARITY_TEXTS = Object.freeze({
  // ヘッダー
  eyebrow: "適性検査", // 小見出し。参照元: FIRST（K-37）
  title: "類似分析", // 題（ポップアップの読み上げの名前にもなる。§2.3.13）
  // 説明。範囲の言い方は確認まで案。参照元: …が似ている人を、テストを受けた人全員の中から、似ている順に表示します。（K-34）
  lead: "この人と「検査結果の波形（16の特性のかたち）」が似ている人を、同じ組織で結果が出ている人の中から、似ている順に表示します。",
  // 説明の枠（見出しと箇条書き 4 行）。2 行目の「80％以上」「65〜79％」は、境目を画面で変えても変えない（§2.3.4）
  howto: Object.freeze({
    heading: "類似分析とは",
    items: Object.freeze([
      howtoItem(
        strong("波形が近いほど、タイプが似ていて、相性も良い傾向があります。"),
        plain("類似度（％）が高いほど、2人の16の特性のかたちが重なります。"),
      ),
      howtoItem(
        strong("類似 高（80％以上）"),
        plain("はとても近いタイプ、"),
        strong("中（65〜79％）"),
        plain("はやや近いタイプ、"),
        strong("低"),
        plain("はタイプが異なります。"),
      ),
      howtoItem(
        plain(
          "「スキル別の一致」では、どの特性が近く（一致）、どの特性が離れているかが分かります。",
        ),
      ),
      howtoItem(
        plain("採用や配置では、"),
        strong("似ている人は気が合いやすく、似ていない人は補い合える"),
        plain("関係になりやすい、という見方に使えます。"),
      ),
    ]),
  }),
  // 操作の帯
  controls: Object.freeze({
    topN: "表示する人数", // 数の入力のラベル
    showAll: "一覧の人を全員うすく重ねる", // チェックボックスのラベル
  }),
  // 類似の段階（§2.3.3）。label は類似度のカードの帯と一覧の札（札の文字は §2.3.9 に書かれていないので、帯と同じ段階の名前と読んだ）、
  // heading はカードの大きい文
  zones: Object.freeze({
    ok: Object.freeze({ label: "類似 高", heading: "とても近いタイプです" } as const),
    yel: Object.freeze({ label: "類似 中", heading: "やや近いタイプです" } as const),
    red: Object.freeze({ label: "類似 低", heading: "タイプが異なります" } as const),
  } satisfies Readonly<Record<SimilarityZoneKey, SimilarityZoneTexts>>),
  levels: LEVELS,
  // 左の枠の見出し・2 人の行・類似度のカード（§2.3.7）
  pair: Object.freeze({
    heading: "波形の重ね合わせ",
    versus: "VS", // 2 人の氏名の間
    similarity: SIMILARITY,
    percentSign: "%", // 輪の中の数字のすぐ後の小さい「%」（半角）
    // カードの説明「{本人の氏名} さんと {相手の氏名} さんの、16の特性のかたちの近さです。」。氏名は太字にするので、その間と後ろの文字を持つ
    between: " さんと ",
    after: " さんの、16の特性のかたちの近さです。",
  }),
  // 類似度ゲージ（§2.3.7）。境目の入力は、high・［数］・unit と、mid・［数］・unit の順に並べる
  gauge: Object.freeze({
    heading: "類似度ゲージ",
    percent, // ピンの上
    high: "類似 高：",
    mid: "類似 中：",
    unit: "％以上",
  }),
  // スキル別の一致（§2.3.8）。境目の入力の並べ方はゲージと同じ
  skills: Object.freeze({
    heading: "スキル別の一致",
    // 見出しの右の件数（level は LEVELS の文字）
    count: (level: (typeof LEVELS)[SimilarityZoneKey], n: number) => `${level} ${n}`,
    high: "一致 高：差 ",
    mid: "一致 中：差 ",
    unit: "点以内",
    diff: (d: string) => `差 ${d}`, // チップの差（d は小数第 1 位の表示。rounding.ts の formatOneDecimal）
  }),
  // 右の枠（§2.3.9）
  list: Object.freeze({
    heading: "類似が高い順",
    people: (n: number) => `${n}人`, // 一覧に出している人の数
    rank: (n: number) => `${n}位`,
    percent,
    similarity: SIMILARITY,
  }),
  note: "類似度は、16の特性すべての得点の差から計算しています。", // 本体の下
  // 比べる相手がいないとき（§2.3.11）
  empty: Object.freeze({
    heading: "比べられる人がまだいません",
    body: "同じ組織で、結果が出ている人が増えると、ここに表示されます。",
  }),
  // 読み込み中と失敗（§2.3.11。参照元に無い。確認まで案）。失敗の文は理由によらず同じ
  loading: "データを読み込んでいます",
  failed: Object.freeze({
    heading: "データを読み込めませんでした",
    body: "通信状況をご確認のうえ、もう一度お試しください。",
  }),
  // 読み上げの名前（§2.3.1・§2.3.6・§2.3.13）
  labels: Object.freeze({
    close: "閉じる", // ヘッダーの右上の「×」
    pairPanel: "波形の重ね合わせ", // 左の枠
    listPanel: "類似が高い順の一覧", // 右の枠
    radar: "2人の検査結果をレーダーチャートで重ねた図", // 大きいレーダー
  }),
  noName: NO_NAME,
  displayName: (name: string) => (name === "" ? NO_NAME : name), // 画面に出す氏名（本人・相手・一覧の人）
});
