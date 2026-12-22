"use client";
// アカウント画面の回答リンクのカード 3 枚（11-8 §2.9.3・§2.9.4。misc-10・11。見た目は別表C の 1・2）: 求職者用・既存スタッフ用・管理者を
// 追加するリンク（横幅いっぱい・警告の色。K-30）。3 枚とも役割を問わず出し、「リンクを作り直す」だけを責任者の権限に出す（canRotate）。
// カードは上から、見出し（3 枚目は右に札）・説明・リンクの行（読み取り専用の欄とコピーのボタン）と、「結果を見られる人」のチップ（1・2 枚目）か
// 「リンクを作り直す」（3 枚目）。欄の読み上げの名前は、見えないラベル（カードの見出し。札の文字は入れない）。1・2 枚目のボタンはどちらも
// 名前が「コピー」なので、カードの見出しを説明（aria-describedby）として結ぶ。
// コピーの動きは copy-link.ts（3 枚とも同じ）。成功のあと 1.8 秒の間、ボタンの文字を「コピーしました」・地を .acc-done にする（同じボタンの
// ままなので、焦点は動かない）。書き込めないときは、欄に焦点を移して全体を選ぶ
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { copyLink, createCopiedFlag, type CopiedFlag } from "./copy-link";
import { useToast } from "@/components/ui/Toast";
import { openFromButton } from "@/components/ui/useModalDialog";
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";

export function AccountLinkCards({
  links,
  canRotate,
  onRotate,
}: {
  /** MeDto.links の 3 つ。adminInvite は、組織に招待トークンが無ければ null（欄は空） */
  readonly links: {
    readonly applicant: string;
    readonly executive: string;
    readonly adminInvite: string | null;
  };
  /** 「リンクを作り直す」を出すか（責任者の権限） */
  readonly canRotate: boolean;
  /** 「リンクを作り直す」を押した（呼ぶ側が確認のポップアップを開く） */
  readonly onRotate: () => void;
}) {
  const { applicant, executive, adminInvite } = ACCOUNT_TEXTS.links;
  return (
    <div className="acc-grid">
      <LinkCard
        title={applicant.title}
        lead={applicant.lead}
        link={links.applicant}
        copyLabel={ACCOUNT_TEXTS.copy}
      >
        <Viewers names={applicant.viewers} />
      </LinkCard>
      <LinkCard
        title={executive.title}
        lead={executive.lead}
        link={links.executive}
        copyLabel={ACCOUNT_TEXTS.copy}
      >
        <Viewers names={executive.viewers} />
      </LinkCard>
      <LinkCard
        title={adminInvite.title}
        tag={adminInvite.tag}
        lead={
          <>
            <b>{adminInvite.warning}</b>
            {adminInvite.lead}
          </>
        }
        link={links.adminInvite}
        copyLabel={adminInvite.copy}
        warning
      >
        {canRotate ? (
          <div className="acc-rotate-row">
            <button type="button" className="acc-rotate" onClick={openFromButton(onRotate)}>
              {ACCOUNT_TEXTS.rotate}
            </button>
          </div>
        ) : null}
      </LinkCard>
    </div>
  );
}

function LinkCard(props: {
  readonly title: string;
  /** 見出しの右の札 */
  readonly tag?: string;
  readonly lead: ReactNode;
  readonly link: string | null;
  readonly copyLabel: string;
  /** 横幅いっぱいの警告の色のカードにするか */
  readonly warning?: boolean;
  /** リンクの行の下 */
  readonly children: ReactNode;
}) {
  const toast = useToast();
  const titleId = useId();
  const fieldId = useId();
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const flag = useRef<CopiedFlag | null>(null);

  useEffect(() => {
    const created = createCopiedFlag(setCopied);
    flag.current = created;
    return () => {
      created.dispose();
      flag.current = null;
    };
  }, []);

  async function copy() {
    const result = await copyLink(props.title, props.link, {
      clipboard: "clipboard" in navigator ? navigator.clipboard : undefined,
      isSecureContext: window.isSecureContext,
      selectField: () => {
        field.current?.focus();
        field.current?.select();
      },
      notify: toast.show,
    });
    if (result === "copied") flag.current?.mark();
  }

  return (
    <div className={props.warning ? "acc-card acc-full acc-warn" : "acc-card"}>
      <h2 id={titleId}>
        {props.title}
        {props.tag === undefined ? null : <span className="acc-tag">{props.tag}</span>}
      </h2>
      <p className="acc-d">{props.lead}</p>
      <div className="acc-lk">
        <label className="adm-visually-hidden" htmlFor={fieldId}>
          {props.title}
        </label>
        <input ref={field} id={fieldId} type="text" readOnly value={props.link ?? ""} />
        <button
          type="button"
          className={["acc-btn", props.warning ? "acc-amber" : null, copied ? "acc-done" : null]
            .filter((name) => name !== null)
            .join(" ")}
          aria-describedby={titleId}
          onClick={() => void copy()}
        >
          {copied ? ACCOUNT_TEXTS.copied : props.copyLabel}
        </button>
      </div>
      {props.children}
    </div>
  );
}

/** 「結果を見られる人：」とチップ */
function Viewers({ names }: { readonly names: readonly string[] }) {
  return (
    <div className="acc-who">
      {ACCOUNT_TEXTS.viewersLabel}
      {names.map((name) => (
        <span key={name} className="acc-chip">
          {name}
        </span>
      ))}
    </div>
  );
}
