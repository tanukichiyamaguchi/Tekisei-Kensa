"use client";
// 専用リンク画面（11-7 §2.8。11-6 §2.6.1 の状態 3 のうち req。参照元定義の HTML kh-app。見た目は別表A の .ih・.copy-row など）。
// 経年比較のパネルが、ロック画面と 1 年経過の帯の「再受験を依頼する」で開く（次の受験があるときは開かない。§2.4）。
// カード .card に、見出し行（左の四角に「✦」。11-6 §2.14 の SparkIcon で、読み上げない。見出し h2「{名字}さんに再受験を依頼する」の
// 後ろ（見出しの中）に札「受験待ち」。tabIndex -1: 画面が切り替わったときにパネルが焦点を移す。§2.14。説明「このリンクから受験すると…」）、
// 小見出し「{名字}さん専用のリンク」、リンクの行（読み取り専用の入力欄 #kh-url（読み上げ名「再受験用リンク」、値は応答の
// links.reexamLink）と「リンクをコピー」）と補足「このリンクをご本人に送ってください。」、箇条（ul.facts。role="list"。1 行だけ。
// 参照元の 2 行目の費用の文は出さない: K-36）、文字のリンク「← 戻る」（onBack）。再受験リンクが無いとき（null。通常は起きない）は、
// リンクの行と補足の代わりに .err（role="alert"）「リンクを作成できませんでした。ページを再読み込みしてください。」。
// カードの外の点線の枠 .alt に、文字のリンク「{名字}さんの過去の受験結果があれば、前回として選ぶ」（onPick: 組み合わせ画面）と
// 「専用リンクを使わずに受けた場合に使います。」。
// コピー（§2.8）: navigator.clipboard.writeText で書く。使えない・失敗したら、画面の外に置いた読み取り専用の textarea を選んで
// document.execCommand("copy") で書き、その戻り値で成否を決める（選ぶときに textarea へ移った焦点は、押したボタンに戻す。body に
// 落とさない）。成功はボタンの文字を「コピーしました」・見た目を .copy.done にし、失敗は文字を「コピーできませんでした」にして、
// どちらも通知の領域（パネルの .sr。announce）に同じ文を入れ、1.6 秒後に「リンクをコピー」と元の見た目に戻す（押し直すと 1.6 秒を
// 数え直す。画面を閉じるとタイマーを消し、閉じた後に終わったコピーの結果は出さない）。通知（Toast）と components/ui/CopyButton は
// 使わない（参照元どおり）。
// 文字は React の文字としてだけ描く（K-31 ⑤。§2.13）
import { useEffect, useRef, useState } from "react";

import { SparkIcon } from "@/components/admin/result/ai/ai-icons";
import { shortName } from "@/lib/presentation/longitudinal-view";
import { KH_TEXTS } from "@/lib/presentation/longitudinal-texts";

/** コピーの結果を出しておく時間（§2.8 の 1.6 秒） */
const COPY_RESULT_MS = 1600;

/** 代わりの方法: 画面の外の読み取り専用の textarea を選んで execCommand("copy")。成否は戻り値 */
function copyWithTextarea(text: string): boolean {
  const active = document.activeElement;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "-9999px";
  area.style.fontSize = "12pt"; // iOS で選んだときに拡大しない大きさ
  document.body.appendChild(area);
  try {
    area.select();
    area.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
    if (active instanceof HTMLElement && active.isConnected) active.focus({ preventScroll: true });
  }
}

/** クリップボードに書く（navigator.clipboard、使えない・失敗したら textarea と execCommand）。成否を返す */
async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard !== undefined) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 代わりの方法で書く
  }
  return copyWithTextarea(text);
}

type CopyResult = "done" | "failed" | null;

export function LongitudinalRequest(props: {
  /** 今回の受検者の氏名（応答の current.respondentName） */
  readonly respondentName: string;
  /** 再受験リンク（links.reexamLink。無ければ null） */
  readonly reexamLink: string | null;
  /** 「← 戻る」（操作の画面を閉じて基本の状態に戻る） */
  readonly onBack: () => void;
  /** 「…前回として選ぶ」（組み合わせ画面を開く） */
  readonly onPick: () => void;
  /** 通知の領域に文を入れる（パネルの .sr。§2.14） */
  readonly announce: (text: string) => void;
}) {
  const who = shortName(props.respondentName);
  const [copyResult, setCopyResult] = useState<CopyResult>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current !== undefined) clearTimeout(timer.current);
    };
  }, []);

  const onCopy = async (link: string) => {
    const copied = await writeClipboard(link);
    if (!mounted.current) return;
    setCopyResult(copied ? "done" : "failed");
    props.announce(copied ? KH_TEXTS.copied : KH_TEXTS.copyFailed);
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      setCopyResult(null);
    }, COPY_RESULT_MS);
  };

  const link = props.reexamLink;
  return (
    <>
      <div className="card">
        <div className="ih">
          <span className="ih-sp" aria-hidden="true">
            <SparkIcon />
          </span>
          <div>
            <h2 className="ih-t" tabIndex={-1}>
              {KH_TEXTS.reqTitle(who)}
              <span className="st-pill">{KH_TEXTS.reqPill}</span>
            </h2>
            <p className="ih-s">{KH_TEXTS.reqLead}</p>
          </div>
        </div>
        <div className="req-h">{KH_TEXTS.reqLinkHeading(who)}</div>
        {link !== null ? (
          <>
            <div className="copy-row">
              <input
                id="kh-url"
                className="url"
                type="text"
                readOnly
                aria-label={KH_TEXTS.reqLinkAria}
                value={link}
              />
              <button
                type="button"
                className={copyResult === "done" ? "copy done" : "copy"}
                onClick={() => void onCopy(link)}
              >
                {copyResult === "done"
                  ? KH_TEXTS.copied
                  : copyResult === "failed"
                    ? KH_TEXTS.copyFailed
                    : KH_TEXTS.copy}
              </button>
            </div>
            <p className="sub-note">{KH_TEXTS.reqSend}</p>
          </>
        ) : (
          <div className="err" role="alert">
            {KH_TEXTS.reqNoLink}
          </div>
        )}
        <ul className="facts" role="list">
          {KH_TEXTS.reqFacts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
        <button type="button" className="lk" onClick={props.onBack}>
          {KH_TEXTS.back}
        </button>
      </div>
      <div className="alt">
        <button type="button" className="lk" onClick={props.onPick}>
          {KH_TEXTS.pickLink(who)}
        </button>
        <p>{KH_TEXTS.reqAltNote}</p>
      </div>
    </>
  );
}
