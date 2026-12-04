"use client";
// ロック画面（11-7 §2.7。11-6 §2.6.1 の状態 8: 前回も次の受験も無い。参照元定義の HTML kh-app。見た目は別表A の .lock-wrap など）。
// 受験回の切り替えはパネルが上に置く。ロックの枠 .lock-wrap の中に、兄弟の 2 つの要素を置く。
// 1. ぼかした見本 .lock-prev（読み上げない aria-hidden。押せない・選べないのは CSS）: 11-6 のレポートの部品のクラス（11-6 別表C の
//    C.6 の .rp-head・.rp-span・.chips・.chip.n・.chip.k・.today・.read.c。§2.12）で、見出し帯（札「前回 → 今回」・見出し・本文）、
//    カード 3 つ（「変化の大きさ」「離職リスク」と紫系の「これからの重点」。値は「―」）、最優先の一手（「最優先の一手」「―」）、前回からの
//    変化の 1 件（札「変わらない点」・見出し「―」・本文「―」）を描く。見本のための色の上書きはしない（C.6 の K-49 の規則もそのまま
//    当たる。§2.5）。見本の見出しは tabIndex を付けない（焦点を移す先は中央の箱の見出し）。
// 2. 中央の箱 .lock-cover > .lock-box: 見出し h2「前回の受験から、{名字}さんは」（改行）「どう変わったでしょうか？」（shortName。氏名が
//    空なら「この方」。tabIndex -1: 画面が切り替わったときにパネルが焦点を移す。§2.14）、本文（lockBody: 受験日から基準時刻までの月数が
//    11 未満なら再受験の目安、それ以外は受験の年月。基準時刻は応答の links.generatedAt で、ブラウザの時計を使わないのでサーバの描画と
//    食い違わない）、✓ の箇条（ul.lock-list。行頭の記号を CSS で消すので role="list"。「✓」は CSS の content）、琥珀のボタン「再受験を
//    依頼する」（onRequest: 専用リンク画面）、補足（.sub-note。p にすると .lock-box p の指定が勝って大きさと余白が変わるので div）、文字の
//    リンク「{名字}さんの過去の受験結果があれば、前回として選ぶ」（onPick: 組み合わせ画面）。
// 文字は React の文字としてだけ描く（K-31 ⑤。§2.13）
import { lockBody, shortName } from "@/lib/presentation/longitudinal-view";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";

export function LongitudinalLock(props: {
  /** 今回の受検者の氏名（応答の current.respondentName） */
  readonly respondentName: string;
  /** 今回の受験日（current.submittedAt） */
  readonly submittedAt: string;
  /** 基準時刻（links.generatedAt） */
  readonly generatedAt: string;
  /** 「再受験を依頼する」（専用リンク画面を開く） */
  readonly onRequest: () => void;
  /** 「…前回として選ぶ」（組み合わせ画面を開く） */
  readonly onPick: () => void;
}) {
  const who = shortName(props.respondentName);
  const body = lockBody(new Date(props.submittedAt), new Date(props.generatedAt));
  const [card1, card2, card3] = KH_TEXTS.lockPreviewCards;
  const dash = KH_TEXTS.lockPreviewDash;
  return (
    <div className="lock-wrap">
      <div className="lock-prev" aria-hidden="true">
        <div className="rp-head">
          <span className="rp-span">{KH_TEXTS.lockPreviewSpan}</span>
          <h2>{KH_TEXTS.lockPreviewTitle}</h2>
          <p>{KH_TEXTS.lockPreviewBody}</p>
        </div>
        <div className="chips">
          <div className="chip n">
            <div className="c-k">{card1}</div>
            <div className="c-v">{dash}</div>
          </div>
          <div className="chip n">
            <div className="c-k">{card2}</div>
            <div className="c-v">{dash}</div>
          </div>
          <div className="chip k">
            <div className="c-k">{card3}</div>
            <div className="c-v">{dash}</div>
          </div>
        </div>
        <div className="today">
          <div className="t-k">{KH_TEXTS.lockPreviewTop}</div>
          <div className="t-t">{dash}</div>
        </div>
        <div className="read c">
          <span className="tg">{KH_TEXTS.lockPreviewTag}</span>
          <h4>{dash}</h4>
          <p>{dash}</p>
        </div>
      </div>
      <div className="lock-cover">
        <div className="lock-box">
          <h2 tabIndex={-1}>
            {KH_TEXTS.lockTitle1(who)}
            <br />
            {KH_TEXTS.lockTitle2}
          </h2>
          <p>{body.young ? KH_TEXTS.lockYoung(body.ym) : KH_TEXTS.lockOld(body.ym)}</p>
          <ul className="lock-list" role="list">
            {KH_TEXTS.lockMerits.map((merit) => (
              <li key={merit}>{merit}</li>
            ))}
          </ul>
          <button type="button" className="cta amber" onClick={props.onRequest}>
            {KH_TEXTS.requestButton}
          </button>
          <div className="sub-note">{KH_TEXTS.requestNote}</div>
          <button type="button" className="lk" onClick={props.onPick}>
            {KH_TEXTS.pickLink(who)}
          </button>
        </div>
      </div>
    </div>
  );
}
