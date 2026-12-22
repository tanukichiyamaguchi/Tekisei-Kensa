// アカウント画面の部品の動き: リンクのコピー（M7-misc-10 の動きの分。11-8 §2.9.3・§2.9.4）、お名前のその場の保存とメールアドレスの変更
// （M7-misc-17 の動きの分。§2.9.6・§2.9.7）。部品が使う関数（components/admin/account/ の copy-link.ts・name-saver.ts・
// change-email.ts）に偽の env を渡し、呼ぶ順・呼ばないこと・通知の文・誤りの色を確かめる（DOM のライブラリを足さない。M7-list-19 と同じ
// 書き方）。API と再認証の誤りは、実物の AdminApiError・AdminAuthError を使う。実際のクリップボード・焦点・画面の移動は E2E
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  changeEmail,
  type ChangeEmailEnv,
  type ChangeEmailResult,
} from "@/components/admin/account/change-email";
import {
  COPIED_MS,
  copyLink,
  createCopiedFlag,
  type CopyLinkEnv,
} from "@/components/admin/account/copy-link";
import { createNameSaver } from "@/components/admin/account/name-saver";
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { AdminApiError } from "@/lib/utils/admin-api";
import { AdminAuthError } from "@/lib/utils/admin-auth";

/** 422 VALIDATION_ERROR の応答（04 §2.4）。issues は [path, message] */
const validationError = (...issues: ReadonlyArray<readonly [path: string, message: string]>) =>
  new AdminApiError(422, "VALIDATION_ERROR", "入力内容に誤りがあります", {
    issues: issues.map(([path, message]) => ({ path, message })),
  });
/** adminFetch が通信の失敗で投げる誤り（T-33） */
const NETWORK_TEXT = "通信に失敗しました。ネットワーク接続を確認して再度お試しください";
const networkError = () => new AdminApiError(0, "NETWORK_ERROR", NETWORK_TEXT);

describe("M7-misc-10 copyLink（3 枚のカードのコピー）", () => {
  const LINK = "http://localhost:3000/exam?q=org-example&p=user";
  const TITLE = ACCOUNT_TEXTS.links.applicant.title;

  /** 呼ばれた順の記録と env。writeText に失敗させるときは denied */
  function setup(overrides: Partial<CopyLinkEnv> = {}, denied = false) {
    const log: string[] = [];
    const env: CopyLinkEnv = {
      clipboard: {
        writeText: async (text) => {
          log.push(`write ${text}`);
          if (denied) throw new Error("denied");
        },
      },
      isSecureContext: true,
      selectField: () => log.push("select"),
      notify: (message) => log.push(message),
      ...overrides,
    };
    return { env, log };
  }

  it("書き込めたら、通知「{カードの見出し}をコピーしました」（3 枚とも。札の文字は入らない）。欄は選ばない", async () => {
    const { applicant, executive, adminInvite } = ACCOUNT_TEXTS.links;
    for (const [title, toast] of [
      [applicant.title, "求職者用の回答リンクをコピーしました"],
      [executive.title, "既存スタッフ用の回答リンクをコピーしました"],
      [adminInvite.title, "管理者を追加するリンクをコピーしました"],
    ] as const) {
      const { env, log } = setup();
      await expect(copyLink(title, LINK, env)).resolves.toBe("copied");
      expect(log).toEqual([`write ${LINK}`, toast]);
    }
  });

  it("リンクが空（null・空文字）なら、書き込まず欄も選ばずに「リンクを用意できませんでした」", async () => {
    for (const link of [null, ""]) {
      const { env, log } = setup();
      await expect(copyLink(TITLE, link, env)).resolves.toBe("unavailable");
      expect(log).toEqual(["リンクを用意できませんでした"]);
    }
  });

  it("書き込みに失敗したら、欄を選んでから「選択しました。コピーしてください」。「コピーしました」は出さない", async () => {
    const { env, log } = setup({}, true);
    await expect(copyLink(TITLE, LINK, env)).resolves.toBe("selected");
    expect(log).toEqual([`write ${LINK}`, "select", "選択しました。コピーしてください"]);
  });

  it("クリップボードが無い・安全でない接続のときは、書き込まずに欄を選ぶ", async () => {
    for (const overrides of [{ clipboard: undefined }, { isSecureContext: false }]) {
      const { env, log } = setup(overrides);
      await expect(copyLink(TITLE, LINK, env)).resolves.toBe("selected");
      expect(log).toEqual(["select", "選択しました。コピーしてください"]);
    }
  });
});

describe("M7-misc-10 createCopiedFlag（ボタンの「コピーしました」の 1.8 秒。偽のタイマー）", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    const log: boolean[] = [];
    return { flag: createCopiedFlag((copied) => log.push(copied)), log };
  }

  it("1.8 秒で元に戻る", () => {
    expect(COPIED_MS).toBe(1800);
    const { flag, log } = setup();
    flag.mark();
    expect(log).toEqual([true]);
    vi.advanceTimersByTime(1799);
    expect(log).toEqual([true]);
    vi.advanceTimersByTime(1);
    expect(log).toEqual([true, false]);
  });

  it("その間にもう一度コピーしたら、数え直す（前の時間では戻らない）", () => {
    const { flag, log } = setup();
    flag.mark();
    vi.advanceTimersByTime(1000);
    flag.mark();
    vi.advanceTimersByTime(1799);
    expect(log).toEqual([true, true]);
    vi.advanceTimersByTime(1);
    expect(log).toEqual([true, true, false]);
    vi.advanceTimersByTime(10_000);
    expect(log).toHaveLength(3);
  });

  it("部品が外れたら（dispose）、時間がたっても知らせない", () => {
    const { flag, log } = setup();
    flag.mark();
    flag.dispose();
    vi.advanceTimersByTime(10_000);
    expect(log).toEqual([true]);
  });
});

describe("M7-misc-17 createNameSaver（お名前のその場の保存）", () => {
  /** 応答を待っている要求。succeed・fail は、そのあとの処理まで終わるのを待つ */
  interface Call {
    readonly name: string;
    readonly succeed: (saved?: string) => Promise<void>;
    readonly fail: (error: unknown) => Promise<void>;
  }
  const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  /**
   * 今のお名前が「見本 花子」の欄。log は、送信・下線の色・通知・保存できたことを、起きた順に記録する（保存できた値を欄に入れない
   * とき（外したあとに書き換えている）は、値の後ろに印を付ける）
   */
  function setup() {
    const log: string[] = [];
    const calls: Call[] = [];
    const saver = createNameSaver("見本 花子", {
      updateMe: ({ name }) =>
        new Promise((resolve, reject) => {
          log.push(`送信 ${name}`);
          calls.push({
            name,
            succeed: (saved = name) => {
              resolve({ name: saved });
              return settled();
            },
            fail: (error) => {
              reject(error as Error);
              return settled();
            },
          });
        }),
      onInvalid: (invalid) => log.push(invalid ? "誤りの色" : "ふつうの色"),
      notify: (message, kind) => log.push(`${kind} ${message}`),
      onSaved: (saved, untouched) =>
        log.push(`保存 ${saved}${untouched ? "" : "（欄はそのまま）"}`),
    });
    /** 欄を書き換えて外す（Enter も同じ） */
    const change = (value: string) => {
      saver.edited();
      saver.commit(value);
    };
    /** 記録を取り出して空にする */
    const take = () => log.splice(0);
    return { saver, calls, change, take };
  }
  const names = (calls: readonly Call[]) => calls.map((call) => call.name);

  it("前後の空白（全角を含む）を除いた値を 1 回送り、成功で誤りの色を消して「保存しました」。Enter のあとにフォーカスが外れても送り直さない", async () => {
    const { saver, calls, take } = setup();
    saver.commit("　見本 太郎 "); // Enter
    saver.commit("　見本 太郎 "); // 送信中にフォーカスが外れた
    expect(take()).toEqual(["送信 見本 太郎"]);
    await calls[0]!.succeed();
    expect(take()).toEqual(["ふつうの色", "保存 見本 太郎", "info 保存しました"]);
    saver.commit("見本 太郎"); // 応答のあとにフォーカスが外れた
    await settled();
    expect(calls).toHaveLength(1);
  });

  it("変わっていなければ（前後の空白だけの違いを含む）送らず、通知も出さない", async () => {
    const { saver, calls, take } = setup();
    saver.commit("見本 花子");
    saver.commit("　見本 花子 ");
    await settled();
    expect(calls).toHaveLength(0);
    expect(take()).toEqual(["ふつうの色", "ふつうの色"]);
  });

  it("今の値は応答の name（送った値と違っても、応答の値と比べる）", async () => {
    const { calls, change, take } = setup();
    change("見本 太郎");
    await calls[0]!.succeed("見本 太郎（保存の形）");
    expect(take()).toContain("保存 見本 太郎（保存の形）");
    change("見本 太郎（保存の形）");
    expect(calls).toHaveLength(1);
    change("見本 太郎");
    expect(calls).toHaveLength(2);
  });

  it("空（空白だけを含む）は送らず、誤りの色と「お名前を入力してください」。書き換えると色が消え、元の値に戻して外しても送らない", () => {
    for (const value of ["", " 　"]) {
      const { saver, calls, take } = setup();
      saver.commit(value);
      expect(take()).toEqual(["誤りの色", "error お名前を入力してください"]);
      saver.edited();
      expect(take()).toEqual(["ふつうの色"]);
      saver.commit("見本 花子"); // 元の値に戻して外した
      expect(take()).toEqual(["ふつうの色"]);
      expect(calls).toHaveLength(0);
    }
  });

  it("空のあとに書き換えたら（外す前でも、外して送っても）、前の送信の結果も、その送信の結果も、ふつうに知らせる", async () => {
    const typing = setup();
    typing.change("見本 一");
    typing.change("");
    typing.saver.edited(); // 書き換え始めた（まだ外していない）
    typing.take();
    await typing.calls[0]!.succeed();
    expect(typing.take()).toEqual([
      "ふつうの色",
      "保存 見本 一（欄はそのまま）",
      "info 保存しました",
    ]);

    const direct = setup();
    direct.saver.commit("");
    direct.saver.commit("見本 一");
    direct.take();
    await direct.calls[0]!.succeed();
    expect(direct.take()).toEqual(["ふつうの色", "保存 見本 一", "info 保存しました"]);
  });

  it("保存できた値を欄に入れてよいのは、外したあとに書き換えていないときだけ（応答を待つ間に打った空白を、前後の空白を除いた値で消さない）", async () => {
    const typing = setup();
    typing.change("見本 "); // Enter で送って、続きを打つ
    typing.saver.edited();
    typing.take();
    await typing.calls[0]!.succeed();
    expect(typing.take()).toContain("保存 見本（欄はそのまま）");

    // 別の値で外したときも入れない。その値が保存できたら入れる
    const other = setup();
    other.change("見本 一");
    other.change("見本 二");
    other.take();
    await other.calls[0]!.succeed();
    expect(other.take()).toContain("保存 見本 一（欄はそのまま）");
    await other.calls[1]!.succeed();
    expect(other.take()).toContain("保存 見本 二");
  });

  it("送信中に変えた値は、前の送信が終わってから最後の値だけを送る（重ねて送らない）", async () => {
    const { calls, change } = setup();
    change("見本 一");
    change("見本 二");
    change("見本 三");
    await settled();
    expect(names(calls)).toEqual(["見本 一"]);
    await calls[0]!.succeed();
    expect(names(calls)).toEqual(["見本 一", "見本 三"]);
    await calls[1]!.succeed();
    expect(calls).toHaveLength(2);
  });

  it("前の送信が失敗しても、待っていた最後の値を送る", async () => {
    const { calls, change, take } = setup();
    change("見本 一");
    change("見本 二");
    await calls[0]!.fail(networkError());
    expect(names(calls)).toEqual(["見本 一", "見本 二"]);
    take();
    await calls[1]!.succeed();
    expect(take()).toEqual(["ふつうの色", "保存 見本 二", "info 保存しました"]);
  });

  it("送信中に、送っている値へ戻したら 1 回だけ。元の値へ戻したら、成功のあとに元の値を送る（もう今の値ではないため）", async () => {
    const same = setup();
    for (const value of ["見本 一", "見本 二", "見本 一"]) same.change(value);
    await same.calls[0]!.succeed();
    expect(names(same.calls)).toEqual(["見本 一"]);

    const back = setup();
    for (const value of ["見本 一", "見本 花子"]) back.change(value);
    await back.calls[0]!.succeed();
    expect(names(back.calls)).toEqual(["見本 一", "見本 花子"]);
  });

  it("送信中に元の値へ戻し、その送信が失敗したら、送らずに誤りの色を消す（欄は今の値のまま）", async () => {
    const { calls, change, take } = setup();
    change("見本 一");
    change("見本 花子");
    take();
    await calls[0]!.fail(networkError());
    expect(take()).toEqual(["誤りの色", `error ${NETWORK_TEXT}`, "ふつうの色"]);
    expect(calls).toHaveLength(1);
  });

  it("422 は誤りの色と、欄の文の通知（欄の文が無ければ応答の文）。断られた値は、書き換えるまで送り直さない", async () => {
    const { saver, calls, change, take } = setup();
    const long = "あ".repeat(101);
    change(long);
    take();
    await calls[0]!.fail(
      validationError(["email", "ほかの欄の文"], ["name", "100 文字以内で入力してください"]),
    );
    expect(take()).toEqual(["誤りの色", "error 100 文字以内で入力してください"]);
    saver.commit(long); // もう一度外す・Enter
    expect(calls).toHaveLength(1);
    expect(take()).toEqual([]);
    change(long); // 書き換えて同じ値にした
    expect(calls).toHaveLength(2);
    take();
    await calls[1]!.fail(validationError());
    expect(take()).toEqual(["誤りの色", "error 入力内容に誤りがあります"]);
  });

  it("422 の応答を待つ間に書き換えて、同じ値に戻したときは、もう一度外せば送り直し、誤りの色と通知を出す（保存できていない値を、ふつうの色のまま残さない）", async () => {
    const long = "あ".repeat(101);
    const rejection = () => validationError(["name", "100 文字以内で入力してください"]);
    const rejected = ["誤りの色", "error 100 文字以内で入力してください"];

    // 元の値に戻して外したので、断られたあとに色が消える。欄には断られた値を打ち直してある
    const back = setup();
    back.change(long);
    back.change("見本 花子");
    back.saver.edited();
    back.take();
    await back.calls[0]!.fail(rejection());
    expect(back.take()).toEqual([...rejected, "ふつうの色"]);
    back.saver.commit(long);
    expect(names(back.calls)).toEqual([long, long]);
    back.take();
    await back.calls[1]!.fail(rejection());
    expect(back.take()).toEqual(rejected);

    // 別の値を外したので、断られたあとにその値を送る。打ち直した値は、その送信が成功したあとに送る
    const other = setup();
    other.change(long);
    other.change("見本 一");
    other.saver.edited();
    await other.calls[0]!.fail(rejection());
    other.saver.commit(long);
    await other.calls[1]!.succeed();
    expect(names(other.calls)).toEqual([long, "見本 一", long]);
    other.take();
    await other.calls[2]!.fail(rejection());
    expect(other.take()).toEqual(rejected);
  });

  it("422 のほかの失敗は、誤りの色と応答の文（通信の失敗と、API の誤りでない失敗は T-33）。もう一度外せば同じ値を送り直す", async () => {
    const unavailable = "一時的にご利用いただけません。しばらくしてから再度お試しください";
    for (const [error, message] of [
      [networkError(), NETWORK_TEXT],
      [new Error("boom"), NETWORK_TEXT],
      [new AdminApiError(503, "SERVICE_UNAVAILABLE", unavailable), unavailable],
    ] as const) {
      const { saver, calls, change, take } = setup();
      change("見本 一");
      take();
      await calls[0]!.fail(error);
      expect(take()).toEqual(["誤りの色", `error ${message}`]);
      saver.commit("見本 一");
      expect(calls).toHaveLength(2);
    }
  });

  it("送信中に空にして外したら、前の送信が成功しても、誤りの色と「お名前を入力してください」を残す（「保存しました」を出さない）。保存できた値は今の値になる", async () => {
    const { calls, change, take } = setup();
    change("見本 一");
    change("");
    expect(take().slice(-2)).toEqual(["誤りの色", "error お名前を入力してください"]);
    await calls[0]!.succeed();
    expect(take()).toEqual(["保存 見本 一（欄はそのまま）"]); // 画面の読み直しのために知らせる。色と通知は変えない
    change("見本 一");
    expect(take()).toEqual(["ふつうの色", "ふつうの色"]);
    expect(calls).toHaveLength(1);
    change("見本 二");
    await calls[1]!.succeed();
    expect(take()).toContain("info 保存しました");
  });

  it("送信中に空にして外したら、前の送信の失敗も知らせず、待っていた値も送らない", async () => {
    const { calls, change, take } = setup();
    change("見本 一");
    change("見本 二");
    change("");
    take();
    await calls[0]!.fail(networkError());
    expect(take()).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it("画面を読み直して今のお名前が変わったら（synced）、それを今の値にする。欄が前の今の値のまま（初めのまま・保存したあと）なら、欄も変えてよいと返す", async () => {
    const { saver, calls, change, take } = setup();
    expect(saver.synced("見本 太郎")).toBe(true);
    saver.commit("見本 太郎"); // 欄も変えて、そのまま外した
    expect(calls).toHaveLength(0);
    change("見本 花子"); // もう今の値ではないので送る
    expect(names(calls)).toEqual(["見本 花子"]);
    await calls[0]!.succeed();
    expect(saver.synced("見本 花子")).toBe(true); // 保存のあとの読み直し
    expect(saver.synced("見本 次郎")).toBe(true); // 続けて変わっても同じ
    expect(saver.synced("見本 三郎")).toBe(true);
    expect(take().filter((line) => line.startsWith("info"))).toEqual(["info 保存しました"]);
  });

  it("synced のとき、書き換えてまだ外していない・送信中・送れなかった値や空が残っているなら、欄を変えないよう返す。今の値は新しくなる", async () => {
    // 書き換えている途中。前の今の値に打ち直して外しても、もう今の値ではないので送る
    const typing = setup();
    typing.saver.edited();
    expect(typing.saver.synced("見本 太郎")).toBe(false);
    typing.saver.commit("見本 花子");
    expect(names(typing.calls)).toEqual(["見本 花子"]);

    // 送信中（前の今の値に戻して外したときも）と、その送信が失敗したあと
    const sending = setup();
    sending.change("見本 一");
    sending.change("見本 花子");
    expect(sending.saver.synced("見本 太郎")).toBe(false);
    sending.change("見本 一");
    await sending.calls[0]!.fail(networkError());
    expect(sending.saver.synced("見本 次郎")).toBe(false);
    sending.change("見本 次郎"); // 今の値に合わせた
    expect(sending.calls).toHaveLength(1);

    const emptied = setup();
    emptied.saver.commit("");
    expect(emptied.saver.synced("見本 太郎")).toBe(false);
  });

  it("部品が外れたあと（dispose）は、送信中の値と待っていた最後の値を送り切り、色・通知・保存できたことを知らせない。送り切ったら、dispose の返した Promise が済む（送信中でなければ null）", async () => {
    const { saver, calls, change, take } = setup();
    change("見本 一");
    change("見本 二");
    const finished = vi.fn();
    void saver.dispose()?.then(finished);
    take();
    await calls[0]!.succeed();
    expect(take()).toEqual(["送信 見本 二"]);
    expect(finished).not.toHaveBeenCalled();
    await calls[1]!.fail(networkError());
    expect(finished).toHaveBeenCalledTimes(1);
    saver.edited();
    saver.commit("");
    expect(take()).toEqual([]);
    expect(calls).toHaveLength(2);

    const idle = setup();
    idle.change("見本 一");
    await idle.calls[0]!.succeed();
    expect(idle.saver.dispose()).toBeNull();
  });
});

describe("M7-misc-17 changeEmail（メールアドレスの変更）", () => {
  const INPUT = {
    currentEmail: "hanako@example.com",
    newEmail: "taro@example.com",
    password: "sample-pass-1",
  };

  /** 呼ばれた順の記録と env。failures の誤りを投げる（newEmail は、新しいメールアドレスでの再認証の誤り） */
  function setup(failures: {
    readonly reauthenticate?: unknown;
    readonly updateMe?: unknown;
    readonly newEmail?: unknown;
  }) {
    const log: unknown[] = [];
    const env: ChangeEmailEnv = {
      reauthenticate: async (email, password) => {
        log.push(["reauthenticate", email, password]);
        const failure = failures[email === INPUT.newEmail ? "newEmail" : "reauthenticate"];
        if (failure) throw failure;
        return "id-token";
      },
      updateMe: async (patch) => {
        log.push(["updateMe", patch]);
        if (failures.updateMe) throw failures.updateMe;
      },
    };
    return { env, log };
  }
  const failed = (message: string, field: "newEmail" | "password" | null): ChangeEmailResult => ({
    kind: "failed",
    message,
    field,
  });

  it("今のメールアドレスとパスワードで再認証してから、新しいメールアドレスと ID トークンを送る", async () => {
    const { env, log } = setup({});
    await expect(changeEmail(INPUT, env)).resolves.toEqual({ kind: "changed" });
    expect(log).toEqual([
      ["reauthenticate", "hanako@example.com", "sample-pass-1"],
      ["updateMe", { email: "taro@example.com", reauthIdToken: "id-token" }],
    ]);
  });

  it("再認証の失敗: 誤りは T-38 とパスワードの欄、試行が多すぎる・通信の失敗は色なし。どれも API を呼ばない", async () => {
    const mismatch = failed("現在のパスワードが正しくありません", "password");
    for (const [error, result] of [
      [new AdminAuthError("invalid_credential"), mismatch],
      [
        new AdminAuthError("too_many_requests"),
        failed("試行回数が多すぎます。しばらくしてから再度お試しください", null),
      ],
      [new AdminAuthError("network"), failed(NETWORK_TEXT, null)],
      [new Error("boom"), mismatch],
    ] as const) {
      const { env, log } = setup({ reauthenticate: error });
      await expect(changeEmail(INPUT, env)).resolves.toEqual(result);
      expect(log).toEqual([["reauthenticate", "hanako@example.com", "sample-pass-1"]]);
    }
  });

  it("API の失敗: 同じ 422 でも、パスワードの誤りはパスワードの欄、形の誤りは新しいメールアドレスの欄（欄の文、無ければ応答の文）。409 も新しいメールアドレスの欄。ほかは色なし", async () => {
    const invalidEmail = "メールアドレスの形式が正しくありません";
    const limited = "アクセスが集中しています。しばらくしてから再度お試しください";
    for (const [error, result] of [
      [
        new AdminApiError(422, "CURRENT_PASSWORD_MISMATCH", "現在のパスワードが正しくありません"),
        failed("現在のパスワードが正しくありません", "password"),
      ],
      [validationError(["email", invalidEmail]), failed(invalidEmail, "newEmail")],
      [validationError(), failed("入力内容に誤りがあります", "newEmail")],
      [
        new AdminApiError(
          409,
          "EMAIL_ALREADY_REGISTERED",
          "このメールアドレスはすでに登録されています",
        ),
        failed("このメールアドレスはすでに登録されています", "newEmail"),
      ],
      [new AdminApiError(429, "RATE_LIMITED", limited), failed(limited, null)],
    ] as const) {
      const { env, log } = setup({ updateMe: error });
      await expect(changeEmail(INPUT, env)).resolves.toEqual(result);
      expect(log).toHaveLength(2);
    }
  });

  it("済んだか分からない失敗（通信の失敗・5xx・途中で切れた応答）: 応答だけが届かなかったことがあるので、新しいメールアドレスと同じパスワードで再認証して確かめる。できれば変わっている。できなければ、その失敗の文で色なし", async () => {
    const internal = "サーバ内部でエラーが発生しました";
    for (const [error, message] of [
      [networkError(), NETWORK_TEXT],
      [new AdminApiError(500, "INTERNAL_ERROR", internal), internal],
      [new SyntaxError("Unexpected end of JSON input"), NETWORK_TEXT],
    ] as const) {
      const lost = setup({ updateMe: error });
      await expect(changeEmail(INPUT, lost.env)).resolves.toEqual({ kind: "changed" });
      expect(lost.log).toEqual([
        ["reauthenticate", "hanako@example.com", "sample-pass-1"],
        ["updateMe", { email: "taro@example.com", reauthIdToken: "id-token" }],
        ["reauthenticate", "taro@example.com", "sample-pass-1"],
      ]);
      const unchanged = setup({
        updateMe: error,
        newEmail: new AdminAuthError("invalid_credential"),
      });
      await expect(changeEmail(INPUT, unchanged.env)).resolves.toEqual(failed(message, null));
    }
  });
});
