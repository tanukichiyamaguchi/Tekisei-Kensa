// アカウント画面のお名前のその場の保存（11-8 §2.9.6）。欄からフォーカスが外れたとき・Enter を押したとき（commit）に、前後の空白を除いた
// 値が今の値と違えば PATCH /api/v1/admin/me（{ name }）を送る。状態だけを持ち、画面（下線の色・通知・読み直し）は呼ぶ側が env で渡す
// （DOM・React に依存しない。M7-misc-17 の単体テストで差し替える）。
//   - 重ねて送らない: Enter のあとにフォーカスが外れても 1 回だけ。送信中に変えた値は、前の送信が終わってから最後の値だけを送る
//   - 空は送らず、誤りの色と「お名前を入力してください」。送信中に空にして外したときは、前の送信の結果（成功も失敗も）を知らせず、
//     あとから出たこの誤りを残す（保存できた値は今の値にし、onSaved も呼ぶ）
//   - 失敗は誤りの色と通知。422（100 文字超えなど）で断られた値は、書き換えるまで送り直さない（ほかの失敗は、もう一度外せば送り直す）。
//     応答を待つ間に欄を書き換えたときは覚えない（同じ値に戻して外せば送り直し、誤りの色と通知をもう一度出す）
//   - 画面を読み直して今のお名前が変わったら（synced）、それを今の値にする
//   - 部品が外れたあと（dispose）は、送信中の値と待っている最後の値を送り切り、画面には何も出さない（書き換えてすぐ別の画面へ移った
//     とき。401 でログイン画面へ移るのは adminFetch の動きのまま）
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { fieldErrorsFrom } from "@/lib/presentation/form-errors";
import { AdminApiError } from "@/lib/utils/admin-api";

export interface NameSaverEnv {
  /** lib/utils/admin-api.ts の updateMe */
  readonly updateMe: (patch: { readonly name: string }) => Promise<{ readonly name: string }>;
  /** 欄の下線を誤りの色にするか（aria-invalid） */
  readonly onInvalid: (invalid: boolean) => void;
  /** 通知（Toast の show） */
  readonly notify: (message: string, kind: "info" | "error") => void;
  /**
   * 保存できた。saved は保存した値（応答の name）、untouched は、送った値を外したあとに欄を書き換えていないか。呼ぶ側は、untouched のときだけ
   * saved を欄に入れ（前後の空白が除かれる。書き換えた欄に入れると、続けて打った空白が消える）、どちらのときも画面を読み直す
   */
  readonly onSaved: (saved: string, untouched: boolean) => void;
}

export interface NameSaver {
  /** フォーカスが外れた・Enter を押した（form の submit）。value は欄の値 */
  readonly commit: (value: string) => void;
  /** 欄を書き換えた（誤りの色を消す） */
  readonly edited: () => void;
  /**
   * 画面を読み直して、今の値が name になった。戻り値は、呼ぶ側が欄も name にしてよいか（欄が前の今の値のままのとき。書き換えてまだ
   * 外していない・送信中・送れなかった値が残っているときは、欄を変えない）
   */
  readonly synced: (name: string) => boolean;
  /** 部品が外れた。終わっていない送信（待っている値を含む）があれば、送り切ったあとに済む Promise を返す（無ければ null） */
  readonly dispose: () => Promise<void> | null;
}

/** 422 の入力の誤り（同じ値を送り直しても断られる） */
const isRejected = (error: unknown): boolean =>
  error instanceof AdminApiError && error.code === "VALIDATION_ERROR";

/** 失敗の通知の文。422 は欄の文、なければ応答の文。通信の失敗は T-33 */
function failureText(error: unknown): string {
  if (!(error instanceof AdminApiError)) return ADMIN_TEXTS.networkError;
  return (isRejected(error) ? fieldErrorsFrom(error.details).name : undefined) ?? error.message;
}

/**
 * お名前の保存の状態を持つ。initial は今のお名前。部品（ProfileCard）は、マウントの effect の中で作り、片付けで dispose する
 * （開発の StrictMode は effect を 2 回動かすので、useRef の初めの値で作ると、1 回目の片付けで画面に何も出さなくなる）
 */
export function createNameSaver(initial: string, env: NameSaverEnv): NameSaver {
  /** 今の値（保存できている値） */
  let saved = initial;
  /** 送信中の値 */
  let sending: string | null = null;
  /** 前の送信が終わってから送る、最後の値 */
  let pending: string | null = null;
  /** 欄にある、最後に外したときの値（前後の空白を除いた値。空は ""。まだ外していなければ、初めの値）。そのあとに書き換えたら null */
  let committed: string | null = initial;
  /** 422 で断られた、欄にある値 */
  let rejected: string | null = null;
  let disposed = false;
  /** 部品が外れたあと、送り切ったことを知らせる */
  let finish: (() => void) | null = null;

  const setInvalid = (invalid: boolean) => {
    if (!disposed) env.onInvalid(invalid);
  };
  const notify = (message: string, kind: "info" | "error") => {
    if (!disposed) env.notify(message, kind);
  };

  async function send(name: string): Promise<void> {
    sending = name;
    let failure: string | null = null;
    try {
      saved = (await env.updateMe({ name })).name;
    } catch (error) {
      failure = failureText(error);
      if (isRejected(error) && committed === name) rejected = name;
    }
    const emptied = committed === ""; // 空にして外した。あとから出たその誤りを残す
    if (!emptied) setInvalid(failure !== null);
    if (failure === null && !disposed) env.onSaved(saved, committed === name);
    if (!emptied) notify(failure ?? ACCOUNT_TEXTS.nameSaved, failure === null ? "info" : "error");
    sending = null;
    const next = pending;
    pending = null;
    if (next !== null) submit(next);
    if (sending === null) finish?.();
  }

  /** 空でない値を、今の値と違えば送る。送信中なら、終わってから送る値にする */
  function submit(name: string): void {
    if (sending !== null) {
      pending = name === sending ? null : name;
      return;
    }
    if (name === saved) {
      setInvalid(false);
      return;
    }
    if (name !== rejected) void send(name);
  }

  return {
    commit: (value) => {
      const name = value.trim();
      committed = name;
      if (name !== "") {
        submit(name);
        return;
      }
      pending = null;
      setInvalid(true);
      notify(ACCOUNT_TEXTS.nameRequired, "error");
    },
    edited: () => {
      committed = null;
      rejected = null;
      setInvalid(false);
    },
    synced: (name) => {
      const unchanged = sending === null && committed === saved;
      saved = name;
      if (unchanged) committed = name;
      return unchanged;
    },
    dispose: () => {
      disposed = true;
      if (sending === null) return null;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  };
}
