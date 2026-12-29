"use client";
// 5 択のラジオボタン（11-1 §2.4.4）。縦 1 列（そう思う〜そう思わない。choice_code 1〜5 の順）。行の幅いっぱいを押せる label。
// input type="radio" を appearance: none にして円を描く（exam.css）。矢印キーで選べる。value は choice_code。
// autoComplete="off" は、前にこの画面を開いていたときの丸を、「戻る」やタブの復元のときに、ブラウザに戻させないため（11-1 §2.4.5）。戻した
// 丸は、JS が動き出す前に人が選んだ丸（checkedChoice で読む）と見分けられず、あとで選び直した回答を、古い丸で上書きしてしまう
import { CHOICE_OPTIONS } from "@/lib/presentation/exam-choices";
import type { ChoiceCode, QuestionNo } from "@/lib/scoring/types";

export interface ChoiceRadioGroupProps {
  readonly questionNo: QuestionNo;
  readonly value: ChoiceCode | null;
  /** 未回答の印（Q-02）の要素の id。印が出ていないときは undefined */
  readonly describedBy?: string | undefined;
  readonly onChange: (code: ChoiceCode) => void;
}

export const choiceInputId = (questionNo: number, code: number) => `q${questionNo}-c${code}`;

/**
 * 画面の丸が付いている選択肢（付いていない・その設問が画面に無いときは null）。部品の状態ではなく、ブラウザの丸を読む。JS が動き出す前に
 * 選んだ丸は、状態に入っていない
 */
export function checkedChoice(questionNo: QuestionNo): ChoiceCode | null {
  const inputOf = (code: ChoiceCode) =>
    document.getElementById(choiceInputId(questionNo, code)) as HTMLInputElement | null;
  return CHOICE_OPTIONS.find((option) => inputOf(option.code)?.checked)?.code ?? null;
}

export function ChoiceRadioGroup({
  questionNo,
  value,
  describedBy,
  onChange,
}: ChoiceRadioGroupProps) {
  return (
    <div className="exam-choices">
      {CHOICE_OPTIONS.map((option) => (
        <label
          key={option.code}
          className="exam-choice"
          htmlFor={choiceInputId(questionNo, option.code)}
        >
          <input
            id={choiceInputId(questionNo, option.code)}
            className="exam-choice__input"
            type="radio"
            name={`q${questionNo}`}
            value={option.code}
            checked={value === option.code}
            autoComplete="off"
            aria-describedby={describedBy}
            onChange={() => onChange(option.code)}
            data-testid={`choice-${questionNo}-${option.code}`}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
