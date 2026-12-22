// アカウント画面の 3 枚のカードのリンクのコピー（11-8 §2.9.3・§2.9.4。3 枚とも同じ動き。参照元どおり）と、ボタンの「コピーしました」の
// 時間。書き込めないときは、欄を選んで手でコピーしてもらう（回答一覧のコピー（components/admin/results/copy-link.ts。11-2 §2.17）は
// window.prompt で見せるので、別の関数にする）。クリップボード・安全な接続かどうか・欄を選ぶ・通知は呼ぶ側が env で渡す
// （M7-misc-10 の単体テストで差し替える）
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";

export interface CopyLinkEnv {
  /** navigator.clipboard（使えない環境では undefined） */
  readonly clipboard: { readonly writeText: (text: string) => Promise<void> } | undefined;
  /** window.isSecureContext */
  readonly isSecureContext: boolean;
  /** 欄に焦点を移して全体を選ぶ */
  readonly selectField: () => void;
  /** 通知（Toast の情報の通知。どの文も情報） */
  readonly notify: (message: string) => void;
}

/** copied: 書き込んだ（呼ぶ側がボタンを「コピーしました」にする）、selected: 欄を選んだ、unavailable: リンクが無い */
export type CopyLinkResult = "copied" | "selected" | "unavailable";

/** クリップボードに書けたら true。使えない・安全でない接続・書き込みの失敗（権限が無いなど）は false */
async function writeLink(link: string, env: CopyLinkEnv): Promise<boolean> {
  if (env.clipboard === undefined || !env.isSecureContext) return false;
  try {
    await env.clipboard.writeText(link);
    return true;
  } catch {
    return false;
  }
}

/**
 * リンクをコピーする。リンクが空なら通知「リンクを用意できませんでした」。書けたら通知「{title}をコピーしました」、書けなければ
 * 欄を選んで通知「選択しました。コピーしてください」。title はカードの見出し（札の文字は含めない）
 */
export async function copyLink(
  title: string,
  link: string | null,
  env: CopyLinkEnv,
): Promise<CopyLinkResult> {
  if (link === null || link === "") {
    env.notify(ACCOUNT_TEXTS.linkUnavailable);
    return "unavailable";
  }
  if (await writeLink(link, env)) {
    env.notify(ACCOUNT_TEXTS.copiedToast(title));
    return "copied";
  }
  env.selectField();
  env.notify(ACCOUNT_TEXTS.copySelected);
  return "selected";
}

/** ボタンを「コピーしました」にしておく時間 */
export const COPIED_MS = 1800;

export interface CopiedFlag {
  /** 「コピーしました」にする。COPIED_MS たったら戻す。その間にもう一度呼んだら数え直す */
  readonly mark: () => void;
  /** 部品が外れるときに呼ぶ（時間を止める） */
  readonly dispose: () => void;
}

/** ボタンの「コピーしました」の時間（setTimeout）を持つ。カードの部品が 1 つずつ作る */
export function createCopiedFlag(
  onChange: (copied: boolean) => void,
  ms: number = COPIED_MS,
): CopiedFlag {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  return {
    mark: () => {
      clear();
      onChange(true);
      timer = setTimeout(() => {
        timer = null;
        onChange(false);
      }, ms);
    },
    dispose: clear,
  };
}
