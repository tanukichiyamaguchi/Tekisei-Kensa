"use client";
// ログイン情報のお名前とメールアドレスのカード（11-8 §2.9.6。misc-12。見た目は別表C の 3）。
// お名前は、欄からフォーカスが外れたとき・Enter を押したときにその場で保存する（保存のボタンは無い）。動きは name-saver.ts の
// createNameSaver: 変わっていれば 1 回だけ送り、結果を下線の色（aria-invalid）と通知で知らせる。
//   - Enter で送れるように、お名前の欄だけの form にする（欄が 2 つある form は、送信のボタンが無いと Enter で送られない）。読み取り専用の
//     メールアドレスの欄は form の外に置く。form の method="dialog" は、JS が動き出す前に Enter を押されたときの備え（dialog の外の form では
//     何も起きない。既定の GET では、ページを読み込み直して、入れた値が消える）
//   - JS が動き出す前に打ったお名前は、動き出したときに受け取る（useEnteredValue）。もう欄から外れていれば、その場で保存する
//   - 文字の数の上限（100 文字）は欄に付けない（超えたら 422 の文を通知に出し、入力した値は残す）
//   - 保存できた値（前後の空白を除いた値）を欄に入れるのは、外したあとに欄を書き換えていないときだけ（続けて打った文字を消さない）
//   - 書き換えてすぐ別の画面へ移っても、送信は最後まで行う（画面には何も出さない）。次に開いた画面は、保存の前のお名前で描かれることがある
//     （ブラウザの「戻る」は、前の描画を使い回す）ので、残った送信が終わったら読み直し、欄が前のお名前のままなら新しいお名前にする
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { createNameSaver, type NameSaver } from "./name-saver";
import { useToast } from "@/components/ui/Toast";
import { useEnteredValue } from "@/components/ui/useEnteredValue";
import { ACCOUNT_TEXTS } from "@/lib/presentation/account-texts";
import { updateMe } from "@/lib/utils/admin-api";

/**
 * 前に開いた画面を離れたときに残っていた送信（無ければ null。次の画面が読み直したら null に戻す）。effect とその片付けだけが書く（サーバの
 * 描画では書かない）
 */
let leftBehind: Promise<void> | null = null;

export function ProfileCard(props: {
  /** 今のお名前（欄の初めの値） */
  readonly name: string;
  /** 今のメールアドレス（変えられない欄に出す。無ければ空） */
  readonly email: string | null;
  /** お名前を保存できた・前に離れた画面で残っていた送信が終わった（画面を読み直す） */
  readonly onSaved: () => void;
}) {
  const toast = useToast();
  const nameId = useId();
  const emailId = useId();
  const [name, setName] = useState(props.name);
  const [invalid, setInvalid] = useState(false);
  const saver = useRef<NameSaver | null>(null);
  const onSavedRef = useRef(props.onSaved);

  useEffect(() => {
    onSavedRef.current = props.onSaved;
  }, [props.onSaved]);

  // 開いたときに 1 回だけ作る（props.name は保存のあとの読み直しで変わる。そのたびに作り直すと、送信中の結果が画面に出なくなる）
  useEffect(() => {
    const earlier = leftBehind;
    const created = createNameSaver(props.name, {
      updateMe: async (patch) => {
        await earlier; // 前の画面で残っていた送信とも重ねない（順が入れ替わると、前の値に戻る）
        return updateMe(patch);
      },
      onInvalid: setInvalid,
      notify: toast.show,
      onSaved: (saved, untouched) => {
        if (untouched) setName(saved);
        onSavedRef.current();
      },
    });
    saver.current = created;
    void earlier?.then(() => {
      if (saver.current !== created) return; // 待つ間にまた離れた。次に開いた画面が読み直す
      leftBehind = null;
      onSavedRef.current();
    });
    return () => {
      saver.current = null;
      const rest = created.dispose();
      if (rest !== null) leftBehind = rest; // 前の画面の残りが済んでから送るので、これが済めば前の残りも済んでいる
    };
  }, []);

  // 読み直しで今のお名前が変わったら、欄が前のお名前のままのときだけ、新しいお名前にする（打ちかけの文字を消さない）
  useEffect(() => {
    if (saver.current?.synced(props.name)) setName(props.name);
  }, [props.name]);

  const inputRef = useEnteredValue(name, (entered, focused) => {
    setName(entered);
    saver.current?.edited();
    if (!focused) saver.current?.commit(entered);
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    saver.current?.commit(name);
  }

  return (
    <div className="acc-pcard acc-pcard--profile">
      <form className="acc-field" method="dialog" noValidate onSubmit={onSubmit}>
        <label className="acc-label" htmlFor={nameId}>
          {ACCOUNT_TEXTS.name}
        </label>
        <input
          ref={inputRef}
          id={nameId}
          className="acc-input"
          type="text"
          autoComplete="name"
          required
          placeholder={ACCOUNT_TEXTS.namePlaceholder}
          value={name}
          aria-invalid={invalid ? "true" : undefined}
          onChange={(event) => {
            setName(event.target.value);
            saver.current?.edited();
          }}
          onBlur={() => saver.current?.commit(name)}
        />
      </form>
      <div className="acc-field">
        <label className="acc-label" htmlFor={emailId}>
          {ACCOUNT_TEXTS.email}
        </label>
        <input id={emailId} className="acc-input" type="email" readOnly value={props.email ?? ""} />
      </div>
    </div>
  );
}
