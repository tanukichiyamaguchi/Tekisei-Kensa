"use client";
// ログインと管理者追加の登録の入力欄（11-8 §2.11.2 の入力欄の形。見た目は別表D の 2）。見えるラベルは無く、名前は aria-label で付ける。
// 左のアイコンは飾り（shell-icons.tsx の aria-hidden のアイコン。線の太さは CSS が決める）。誤りの枠の色は aria-invalid から CSS が
// 決める（焦点があるうちは焦点の色）。パスワードの欄は、右に表示の切り替えのボタンを置く（§2.11.4）: 隠している間は EyeIcon と
// 「パスワードを表示」、表示している間は EyeOffIcon と「パスワードを隠す」（aria-pressed）。表示している間は type が text になるので、先頭の
// 大文字への変換・語の自動修正・スペルチェック（ブラウザによっては外のサービスへ送る）をさせない属性を付ける。
// どの欄も必須（required。form は novalidate なので、読み上げだけに効く）。JS が動き出す前に入った値は、動き出したときに呼ぶ側の状態に
// 渡す（useEnteredValue）。切り替えの状態は AuthIconInput が持ち、HTML は AuthIconInputView が描く
import { useState, type ReactNode, type RefObject } from "react";

import { EyeIcon, EyeOffIcon } from "@/components/admin/shell/shell-icons";
import { useEnteredValue } from "@/components/ui/useEnteredValue";
import { AUTH_TEXTS } from "@/lib/presentation/auth-texts";

export interface AuthIconInputProps {
  readonly icon: ReactNode;
  /** 読み上げの名前 */
  readonly label: string;
  readonly placeholder: string;
  readonly type: "text" | "email" | "password";
  readonly autoComplete: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** 誤りの色にするか */
  readonly invalid?: boolean;
  /** 表示の切り替えを置くか（パスワードの欄） */
  readonly reveal?: boolean;
}

export function AuthIconInput(props: AuthIconInputProps) {
  const [revealed, setRevealed] = useState(false);
  const inputRef = useEnteredValue(props.value, props.onChange);
  return (
    <AuthIconInputView
      {...props}
      inputRef={inputRef}
      revealed={revealed}
      onToggleReveal={() => setRevealed((current) => !current)}
    />
  );
}

export function AuthIconInputView({
  icon,
  label,
  placeholder,
  type,
  autoComplete,
  value,
  onChange,
  invalid = false,
  reveal = false,
  inputRef,
  revealed,
  onToggleReveal,
}: AuthIconInputProps & {
  readonly inputRef?: RefObject<HTMLInputElement | null>;
  /** パスワードを表示しているか（reveal のときだけ使う） */
  readonly revealed: boolean;
  readonly onToggleReveal: () => void;
}) {
  return (
    <div className="auth-input-wrap">
      <span className="auth-input__icon">{icon}</span>
      <input
        ref={inputRef}
        className={reveal ? "auth-input auth-input--reveal" : "auth-input"}
        type={reveal && revealed ? "text" : type}
        autoComplete={autoComplete}
        {...(reveal ? { spellCheck: false, autoCapitalize: "none", autoCorrect: "off" } : {})}
        required
        placeholder={placeholder}
        aria-label={label}
        aria-invalid={invalid ? "true" : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {reveal ? (
        <button
          type="button"
          className="auth-reveal"
          aria-label={revealed ? AUTH_TEXTS.hidePassword : AUTH_TEXTS.showPassword}
          aria-pressed={revealed}
          onClick={onToggleReveal}
        >
          {revealed ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      ) : null}
    </div>
  );
}
