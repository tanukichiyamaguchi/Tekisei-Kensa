// 受験者側の部品のうち、サーバで描いた画面が出てから JS が動き出すまでに人がした操作の扱い（ID なし。11-1 §2.1.7・§2.2.3・§2.2.6・§2.4.5）。
// live-component.ts（フックの小さな代わり）で部品を描き、先に入っていた欄の値・先に選んであった丸・焦点は、描いた木の ref に入れる偽の要素と
// document の代わりで表す（DOM のライブラリは足さない）。
//   - 受験者登録（RegistrationForm）: 4 つの欄に先に入っていた値を受け取ること、受け取っただけでは検査しないこと、受け取った値が「診断に
//     進む」で登録の API に渡ること、JS が動き出した瞬間に欄を離れる・押すときも同じこと、form の method="dialog" と novalidate、前に
//     開いていたときの値をブラウザに戻させないこと（autocomplete）
//   - 先に入っていた値を受け取るフック（useEnteredValue）: 受け取る時（eager と既定）と、1 度だけ渡すこと
//   - 見出し（PageHeading）: 入力の部品に焦点があるときだけ、焦点を移さないこと
//   - 受験画面（QuestionForm・ChoiceRadioGroup）: 先に選んであった丸を未送信に足して保存すること、サーバの回答と同じ丸は送らないこと、退避
//     より優先すること、Step 2 を開いたときのステップの分け方、保存が断られたとき、JS が動き出した瞬間に「次へ」を押しても答えたものに
//     数えること、前に開いていたときの丸をブラウザに戻させないこと（autocomplete）
// 実際のブラウザの動き（ページを読み込み直さないこと・焦点・続けて打った字・読み込み直したあと・「戻る」で戻ったあと）は E2E
// （e02-registration.spec.ts と e03-navigation.spec.ts の ID なし）。入力の規則は registration-rules.test.ts、自動保存の順番は
// answer-queue.test.ts、失敗の扱いの分け方は exam-errors.test.ts、退避の読み書きは respondent-client.test.ts
import type * as NextNavigationModule from "next/navigation";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { replace, createSession, saveAnswers } = vi.hoisted(() => ({
  replace: vi.fn<(url: string) => void>(),
  createSession:
    vi.fn<(input: RegisterRespondentInput) => Promise<{ sessionId: string; nextUrl: string }>>(),
  saveAnswers: vi.fn<(sessionId: string, batch: AnswerBatch) => Promise<unknown>>(),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof NextNavigationModule>()),
  useRouter: () => ({ replace }),
}));
vi.mock("@/lib/utils/respondent-api", async (importOriginal) => ({
  ...(await importOriginal<typeof RespondentApiModule>()),
  createSession,
  saveAnswers,
}));

import { ChoiceRadioGroup } from "@/components/respondent/ChoiceRadioGroup";
import type { AnswerBatch } from "@/lib/presentation/answer-queue";
import { EXAM_STEPS, type ExamStepNo } from "@/lib/presentation/exam-steps";
import type { RegistrationField } from "@/lib/presentation/registration-rules";
import type { ChoiceCode } from "@/lib/scoring/types";
import type { ApiErrorCode } from "@/lib/services/errors";
import type { RegisterRespondentInput } from "@/lib/services/schemas/respondent";
import type * as RespondentApiModule from "@/lib/utils/respondent-api";

import {
  click,
  elementsIn,
  heldRequest,
  onlyElement,
  propsWith,
  settle,
  submitForm,
  withLiveComponents,
  type LiveComponent,
  type Mount,
  type TreeElement,
} from "./live-component";

beforeEach(() => {
  for (const mock of [replace, createSession, saveAnswers]) mock.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** 描いた木の ref に、偽の要素を入れる */
function attachTo(element: TreeElement, fake: object): void {
  (element.props.ref as { current: unknown }).current = fake;
}

/**
 * 部品を描き、JS が動き出した瞬間に人がする操作 act を 1 回だけする。先に入っていた値を受け取って描き直すまでに、ブラウザがほかの操作を処理する
 * ところがあれば、そこで（受け取る前の木で）する。無ければ、描き直した木でする
 */
function mountAndAct<P extends object>(
  mount: Mount,
  component: (props: P) => ReactNode,
  props: P,
  act: (tree: ReactNode) => void,
  attach?: (tree: ReactNode) => void,
): LiveComponent<P> {
  let acted = false;
  const once = (tree: ReactNode) => {
    if (!acted) act(tree);
    acted = true;
  };
  const live = mount(component, props, { ...(attach ? { attach } : {}), beforePassive: once });
  once(live.tree());
  return live;
}
const doNothing = (): void => undefined;

// ---- 受験者登録（R-01）

const FIELD_IDS: Readonly<Record<RegistrationField, string>> = {
  name: "reg-name",
  phoneNumber: "reg-phone",
  occupationCode: "reg-occupation",
  diagnosisExperience: "reg-experience",
};
const FIELDS = Object.keys(FIELD_IDS) as RegistrationField[];
/** 欄に入っている値（プルダウンは option の value。未選択は空） */
type FieldValues = Readonly<Record<RegistrationField, string>>;
const EMPTY: FieldValues = {
  name: "",
  phoneNumber: "",
  occupationCode: "",
  diagnosisExperience: "",
};
const FILLED: FieldValues = {
  name: "\u3000見本 花子 ",
  phoneNumber: " ０００－００００ ",
  occupationCode: "10",
  diagnosisExperience: "experienced",
};
/** FILLED を登録の API に送る本文（お名前と電話番号は前後の空白を除き、職業は数） */
const REGISTERED = {
  organizationId: "org-example",
  kind: "executive",
  name: "見本 花子",
  phoneNumber: "０００－００００",
  occupationCode: 10,
  diagnosisExperience: "experienced",
  previousResultId: "result-example",
};

const fieldIn = (tree: ReactNode, name: RegistrationField): TreeElement => {
  const hits = elementsIn(tree).filter((element) => element.props.id === FIELD_IDS[name]);
  expect(hits, name).toHaveLength(1);
  return hits[0]!;
};
/** 欄からフォーカスが外れる */
const leaveField = (tree: ReactNode, name: RegistrationField): void =>
  (fieldIn(tree, name).props.onBlur as () => void)();

interface Registration {
  readonly tree: () => ReactNode;
  /** 欄に出ている値 */
  readonly values: () => FieldValues;
  /** 赤い枠の欄 */
  readonly invalid: () => readonly RegistrationField[];
  /** 「診断に進む」が押せない形か（aria-disabled） */
  readonly submitDisabled: () => boolean;
}

/** 受験者登録を、JS が動き出す前に entered の値が入っていた形で描く。act は、動き出した瞬間にする操作 */
async function withRegistration(
  run: (
    open: (entered: FieldValues, act?: (tree: ReactNode) => void) => Registration,
  ) => Promise<void> | void,
): Promise<void> {
  vi.stubGlobal("document", { activeElement: null, getElementById: () => null });
  vi.stubGlobal("window", { setTimeout: doNothing });
  await withLiveComponents(
    () => import("@/components/respondent/RegistrationForm"),
    ({ RegistrationForm: Form }, mount) =>
      run((entered, act = doNothing) => {
        const { tree } = mountAndAct(
          mount,
          Form,
          { organizationId: "org-example", kind: "executive", previousResultId: "result-example" },
          act,
          (first) => {
            for (const name of FIELDS) attachTo(fieldIn(first, name), { value: entered[name] });
          },
        );
        return {
          tree,
          values: () =>
            Object.fromEntries(
              FIELDS.map((name) => [name, fieldIn(tree(), name).props.value]),
            ) as unknown as FieldValues,
          invalid: () => FIELDS.filter((name) => fieldIn(tree(), name).props["aria-invalid"]),
          submitDisabled: () => onlyElement(tree(), "button").props["aria-disabled"] === true,
        };
      }),
  );
}

describe("ID なし 受験者登録で、JS が動き出す前に入れた値（RegistrationForm。11-1 §2.2.3）", () => {
  beforeEach(() => {
    createSession.mockResolvedValue({
      sessionId: "session-example",
      nextUrl: "/exam/session-example",
    });
  });

  it("4 つの欄に入っていた値を、どれも受け取り（打ったままの形で欄に残る）、「診断に進む」が押せる形になる。プルダウンは、未選択の色でなくなる", async () => {
    await withRegistration((open) => {
      const { tree, values, invalid, submitDisabled } = open(FILLED);
      expect(values()).toEqual(FILLED);
      expect(fieldIn(tree(), "occupationCode").props["data-empty"]).toBeUndefined();
      expect(fieldIn(tree(), "diagnosisExperience").props["data-empty"]).toBeUndefined();
      expect(submitDisabled()).toBe(false);
      expect(invalid()).toEqual([]);
    });
  });

  it("1 つの欄だけに入っていたときは、その欄だけを受け取る。何も入っていないとき（プルダウンは「選択」のまま）は、何も変えない。どちらも「診断に進む」は押せない形のまま", async () => {
    await withRegistration((open) => {
      for (const only of [...FIELDS, null]) {
        const entered = only === null ? EMPTY : { ...EMPTY, [only]: FILLED[only] };
        const { tree, values, invalid, submitDisabled } = open(entered);
        expect(values(), String(only)).toEqual(entered);
        for (const select of ["occupationCode", "diagnosisExperience"] as const) {
          expect(fieldIn(tree(), select).props["data-empty"], `${only} ${select}`).toBe(
            select === only ? undefined : "true",
          );
        }
        expect(submitDisabled(), String(only)).toBe(true);
        expect(invalid(), String(only)).toEqual([]);
      }
    });
  });

  it("受け取っただけでは検査しない（空白だけ・上限を超えた値も、そのまま欄に残し、赤い枠を出さない）。欄からフォーカスが外れたら、受け取った値で検査する", async () => {
    await withRegistration((open) => {
      const entered = {
        ...EMPTY,
        name: "\u3000",
        phoneNumber: "0".repeat(31),
        occupationCode: "6",
      };
      const { tree, values, invalid } = open(entered);
      expect(values()).toEqual(entered);
      expect(invalid()).toEqual([]);
      const wrong: RegistrationField[] = [];
      for (const name of FIELDS) {
        leaveField(tree(), name);
        if (name !== "occupationCode") wrong.push(name); // 職業は、受け取った値が正しい
        expect(invalid(), name).toEqual(wrong);
      }
    });
  });

  it("form は novalidate と method=dialog（JS が動き出す前に押してもページを読み込み直さない）。受け取っただけでは送らず、「診断に進む」で、受け取った値を登録の API に送る", async () => {
    await withRegistration(async (open) => {
      const { tree, invalid, submitDisabled } = open(FILLED);
      const form = onlyElement(tree(), "form");
      expect(form.props).toMatchObject({ method: "dialog", noValidate: true });
      await settle();
      expect(createSession).not.toHaveBeenCalled();
      submitForm(form);
      expect(submitDisabled()).toBe(true); // 送信中
      await settle();
      expect(createSession.mock.calls).toEqual([[REGISTERED]]);
      expect(replace.mock.calls).toEqual([["/exam/session-example"]]);
      expect(invalid()).toEqual([]);
    });
  });

  it("form は autocomplete=off（前にこの画面を開いていたときの値を、ブラウザに戻させない）。お名前と電話番号の欄は name と tel のまま（自動入力を止めない）", async () => {
    await withRegistration((open) => {
      const { tree } = open(EMPTY);
      expect(onlyElement(tree(), "form").props.autoComplete).toBe("off");
      expect(fieldIn(tree(), "name").props.autoComplete).toBe("name");
      expect(fieldIn(tree(), "phoneNumber").props.autoComplete).toBe("tel");
    });
  });

  it("JS が動き出した瞬間に、欄を離れても、入っている欄を赤い枠にしない（4 つとも入っているときも、その欄だけに入っているときも）。「診断に進む」を押したら、入っている値でそのまま登録する", async () => {
    await withRegistration(async (open) => {
      const left = open(FILLED, (tree) => FIELDS.forEach((name) => leaveField(tree, name)));
      expect(left.invalid()).toEqual([]);
      expect(left.values()).toEqual(FILLED);
      for (const only of FIELDS) {
        const entered = { ...EMPTY, [only]: FILLED[only] };
        const alone = open(entered, (tree) => leaveField(tree, only));
        expect(alone.invalid(), only).toEqual([]);
        expect(alone.values(), only).toEqual(entered);
      }
      const pressed = open(FILLED, (tree) => submitForm(onlyElement(tree, "form")));
      await settle();
      expect(pressed.invalid()).toEqual([]);
      expect(createSession.mock.calls).toEqual([[REGISTERED]]);
    });
  });
});

// ---- 先に入っていた値を受け取るフック

describe("ID なし 先に入っていた値を受け取る時（useEnteredValue。11-1 §2.2.3）", () => {
  it("eager は、ブラウザがほかの操作を処理する前（useLayoutEffect）に、既定はそのあと（useEffect）に、どちらも初めの描画で 1 度だけ渡す（描き直したときに欄の値が状態と違っていても、もう渡さない）。状態と同じ値は渡さない", async () => {
    vi.stubGlobal("document", { activeElement: null });
    await withLiveComponents(
      () => import("@/components/ui/useEnteredValue"),
      ({ useEnteredValue }, mount) => {
        const onEntered = vi.fn();
        const Field = ({ eager }: { readonly eager: boolean }) => {
          const ref = useEnteredValue("状態の値", onEntered, eager ? { eager } : undefined);
          return createElement("input", { ref });
        };
        for (const eager of [true, false]) {
          for (const entered of ["先に入れた値", "状態の値"]) {
            const passed = entered === "状態の値" ? [] : [[entered, false]];
            const beforePassive = vi.fn(() =>
              expect(onEntered.mock.calls).toEqual(eager ? passed : []),
            );
            const field = { value: entered };
            const attach = (tree: ReactNode) => attachTo(onlyElement(tree, "input"), field);
            onEntered.mockClear();
            const live = mount(Field, { eager }, { attach, beforePassive });
            expect(beforePassive).toHaveBeenCalledTimes(1);
            expect(onEntered.mock.calls).toEqual(passed);
            field.value = "あとで変わった値";
            live.update({ eager });
            expect(onEntered.mock.calls).toEqual(passed);
          }
        }
      },
    );
  });
});

// ---- 見出し

describe("ID なし 見出しの焦点（PageHeading。11-1 §2.1.7）", () => {
  it("描いたら、画面を動かさずに見出しへ焦点を移す。入力の部品（input・select・textarea）に焦点があるときだけ、移さない", async () => {
    await withLiveComponents(
      () => import("@/components/respondent/PageHeading"),
      ({ PageHeading: Heading }, mount) => {
        /** 名前が name の要素に焦点がある（null は無い）ときに描いて、見出しの focus() の呼び出し */
        const focusCalls = (name: string | null): unknown[][] => {
          const active = {
            matches: (selector: string) => selector.split(",").some((s) => s.trim() === name),
          };
          vi.stubGlobal("document", { activeElement: name === null ? null : active });
          const focus = vi.fn();
          mount(
            Heading,
            { children: "見出し" },
            { attach: (tree) => attachTo(onlyElement(tree, "h1"), { focus }) },
          );
          return focus.mock.calls;
        };
        for (const name of ["input", "select", "textarea"]) {
          expect(focusCalls(name), name).toEqual([]);
        }
        for (const name of ["body", "button", "a", null]) {
          expect(focusCalls(name), String(name)).toEqual([[{ preventScroll: true }]]);
        }
      },
    );
  });
});

// ---- 受験画面（R-03）

/** 設問番号 → 選択 */
type Choices = Readonly<Record<number, ChoiceCode>>;
/** ステップの番号 → 退避の選択 */
type Drafts = Readonly<Record<number, Choices>>;
const SESSION_ID = "session-example";
const DRAFT_PREFIX = `tk_exam_step:${SESSION_ID}:`;

interface Exam {
  /** 設問の丸に出ている値（選んでいない設問は入らない） */
  readonly choices: () => Choices;
  /** 今ある退避（退避の無いステップは入らない） */
  readonly drafts: () => Drafts;
  /** 設問の選択肢を選ぶ */
  readonly choose: (questionNo: number, code: ChoiceCode) => void;
  /** 出ているステップ */
  readonly stepNo: () => unknown;
  /** 未回答の印が付いた設問 */
  readonly marked: () => readonly unknown[];
  /** 「回答を続けられません」（R-06）に替わったか */
  readonly unavailable: () => boolean;
}

/**
 * 受験画面の stepNo（既定は 1）を、サーバの回答が saved、退避が drafts で、JS が動き出す前に画面の丸が checked になっていた形で描く（checked
 * は、付いている丸の全部。先に触っていない設問は、サーバの回答と同じ）。act は、動き出した瞬間にする操作。refused は、初めの保存を断る応答
 */
async function withExam(
  given: {
    readonly stepNo?: ExamStepNo;
    readonly saved?: Choices;
    readonly drafts?: Drafts;
    readonly checked: Choices;
    readonly act?: (tree: ReactNode) => void;
    readonly refused?: { readonly status: number; readonly code: ApiErrorCode };
  },
  run: (exam: Exam) => Promise<void> | void,
): Promise<void> {
  const { stepNo = 1, saved = {}, drafts = {}, checked, act = doNothing, refused } = given;
  const storage = new Map(
    Object.entries(drafts).map(([no, draft]) => [`${DRAFT_PREFIX}${no}`, JSON.stringify(draft)]),
  );
  vi.stubGlobal("window", {
    sessionStorage: {
      get length() {
        return storage.size;
      },
      key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    addEventListener: doNothing,
    removeEventListener: doNothing,
  });
  vi.stubGlobal("document", {
    getElementById: (id: string) => {
      const radio = /^q(\d+)-c(\d)$/.exec(id);
      if (radio === null) return null;
      return { checked: checked[Number(radio[1])] === Number(radio[2]), focus: doNothing };
    },
  });
  await withLiveComponents(
    () => import("@/components/respondent/QuestionForm"),
    async ({ QuestionForm: Form }, mount) => {
      if (refused) {
        // 読み込み直した部品が見分ける、同じ読み込みのエラー
        const { RespondentApiError } = await import("@/lib/utils/respondent-api");
        saveAnswers.mockRejectedValueOnce(
          new RespondentApiError(refused.status, refused.code, "見本のエラー"),
        );
      }
      const { tree } = mountAndAct(
        mount,
        Form,
        {
          sessionId: SESSION_ID,
          steps: EXAM_STEPS,
          initialStepNo: stepNo,
          savedAnswers: Object.entries(saved).map(([questionNo, choiceCode]) => ({
            questionNo: Number(questionNo),
            choiceCode,
          })),
        },
        act,
      );
      /** 設問 1 問の部品（QuestionCard）の props */
      const cards = () =>
        elementsIn(tree())
          .map((element) => element.props)
          .filter((props) => "questionNo" in props);
      return run({
        choices: () =>
          Object.fromEntries(
            cards()
              .filter((props) => props.value !== null)
              .map((props) => [props.questionNo, props.value]),
          ) as Choices,
        drafts: () =>
          Object.fromEntries(
            [...storage].map(([key, value]) => [key.replace(DRAFT_PREFIX, ""), JSON.parse(value)]),
          ) as Drafts,
        choose: (questionNo, code) => {
          const card = cards().find((props) => props.questionNo === questionNo);
          (card?.onChange as (code: ChoiceCode) => void)(code);
        },
        stepNo: () => propsWith(tree(), "data-step-no")["data-step-no"],
        marked: () =>
          cards()
            .filter((props) => props.showUnanswered === true)
            .map((props) => props.questionNo),
        unavailable: () =>
          elementsIn(tree()).some(
            ({ type }) => (type as { name?: string }).name === "SessionUnavailableView",
          ),
      });
    },
  );
}

/** PUT …/answers の本文（送った順に、ステップの番号と、設問番号 → 選択） */
const savedBatches = (): (readonly [stepNo: number, answers: Choices])[] =>
  saveAnswers.mock.calls.map(([sessionId, batch]) => {
    expect(sessionId).toBe(SESSION_ID);
    return [
      batch.stepNo,
      Object.fromEntries(batch.answers.map((a) => [a.questionNo, a.choiceCode])),
    ];
  });

describe("ID なし 受験画面で、JS が動き出す前に選んだ丸（QuestionForm。11-1 §2.4.5）", () => {
  it("サーバの回答と違う丸だけを（未回答だった設問と、選び直した設問）、退避に書いて 1 本で保存する。丸は残り、続けてほかの設問を選んでも消えない。保存できたら退避を消す", async () => {
    const held = heldRequest<object>();
    saveAnswers.mockReturnValueOnce(held.answered).mockResolvedValue({});
    const checked = { 1: 4, 2: 2, 5: 3, 6: 1 } as const;
    await withExam({ saved: { 5: 3, 6: 5 }, checked }, async (exam) => {
      expect(exam.choices()).toEqual(checked);
      expect(savedBatches()).toEqual([[1, { 1: 4, 2: 2, 6: 1 }]]); // Q5 は、サーバの回答と同じ
      expect(exam.drafts()).toEqual({ 1: { 1: 4, 2: 2, 6: 1 } });

      // 応答を待つ間に選んだ設問は、応答のあとに続けて送る（今までと同じ）
      exam.choose(7, 5);
      expect(exam.choices()).toEqual({ ...checked, 7: 5 });
      expect(exam.drafts()).toEqual({ 1: { 1: 4, 2: 2, 6: 1, 7: 5 } });
      await held.succeed({});
      expect(savedBatches()).toEqual([
        [1, { 1: 4, 2: 2, 6: 1 }],
        [1, { 7: 5 }],
      ]);
      expect(exam.choices()).toEqual({ ...checked, 7: 5 });
      expect(exam.drafts()).toEqual({});
    });
  });

  it("Step 2 を開いたときは、Step 2 の丸を受け取り、Step 2 の退避に書く。ほかのステップの退避は、そのステップのまま取り込む。保存はステップごとに 1 本ずつで、保存できたら、どの退避も消す", async () => {
    const held = heldRequest<object>();
    saveAnswers.mockReturnValueOnce(held.answered).mockResolvedValue({});
    const given = {
      stepNo: 2,
      saved: { 1: 4 },
      drafts: { 1: { 1: 5 }, 2: { 42: 1, 43: 2 }, 3: { 90: 2 } },
      checked: { 42: 4, 50: 3 },
    } as const;
    await withExam(given, async (exam) => {
      const step2 = { 42: 4, 43: 2, 50: 3 };
      expect(exam.stepNo()).toBe(2);
      expect(exam.choices()).toEqual(step2);
      expect(exam.drafts()).toEqual({ ...given.drafts, 2: step2 });
      await held.succeed({});
      expect(savedBatches()).toEqual([
        [1, { 1: 5 }],
        [2, step2],
        [3, { 90: 2 }],
      ]);
      expect(exam.drafts()).toEqual({});
    });
  });

  it("前に開いたときの退避が残っている設問でも、先に選んだ丸のほうを使う（退避より後に選んだもの）。ほかの設問の退避は、今までと同じく取り込む", async () => {
    saveAnswers.mockReturnValue(heldRequest<object>().answered);
    const given = {
      saved: { 3: 1 },
      drafts: { 1: { 1: 5, 3: 2 } },
      checked: { 1: 4, 3: 1 },
    } as const;
    await withExam(given, (exam) => {
      // Q3 の丸は、サーバの回答のまま（触っていない）なので、退避を使う
      expect(exam.choices()).toEqual({ 1: 4, 3: 2 });
      expect(savedBatches()).toEqual([[1, { 1: 4, 3: 2 }]]);
      expect(exam.drafts()).toEqual({ 1: { 1: 4, 3: 2 } });
    });
  });

  it("先に選んだ丸の保存が断られたときは、選んだときの保存と同じ: 401 は「回答を続けられません」に替え、409 は完了画面へ移る。そのほか（500）は、画面を変えずに退避に残し、次に選んだときにまとめて送る", async () => {
    const checked = { 1: 4, 2: 2 } as const;
    await withExam(
      { checked, refused: { status: 401, code: "RESPONDENT_TOKEN_EXPIRED" } },
      async (exam) => {
        expect(exam.unavailable()).toBe(false);
        await settle();
        expect(exam.unavailable()).toBe(true);
        expect(replace).not.toHaveBeenCalled();
      },
    );
    await withExam(
      { checked, refused: { status: 409, code: "SESSION_ALREADY_SUBMITTED" } },
      async (exam) => {
        await settle();
        expect(replace.mock.calls).toEqual([[`/exam/${SESSION_ID}/complete`]]);
        expect(exam.unavailable()).toBe(false);
        expect(exam.drafts()).toEqual({});
      },
    );
    replace.mockReset();
    saveAnswers.mockReset();
    await withExam({ checked, refused: { status: 500, code: "INTERNAL_ERROR" } }, async (exam) => {
      await settle();
      expect(exam.choices()).toEqual(checked);
      expect(exam.drafts()).toEqual({ 1: checked });
      saveAnswers.mockResolvedValue({});
      exam.choose(3, 5);
      await settle();
      expect(savedBatches()).toEqual([
        [1, checked],
        [1, { ...checked, 3: 5 }],
      ]);
      expect(exam.drafts()).toEqual({});
      expect(exam.unavailable()).toBe(false);
      expect(replace).not.toHaveBeenCalled();
    });
  });

  it("JS が動き出した瞬間に「次へ」を押しても、先に選んだ丸を、答えたものに数える。全部答えてあれば、保存を待って次のステップを出す。ほかに未回答があれば、進まずに、その設問だけに印を付ける", async () => {
    const early = { 1: 4, 2: 2 } as const;
    /** Step 1 の from 以降の設問の回答 */
    const answered = (from: number): Choices => {
      const questionNos = EXAM_STEPS[0]?.questions.map((q) => q.questionNo) ?? [];
      return Object.fromEntries(questionNos.filter((q) => q >= from).map((q) => [q, 3]));
    };
    const act = (tree: ReactNode) => click(onlyElement(tree, "button"));
    for (const { saved, unanswered } of [
      { saved: answered(3), unanswered: [] },
      { saved: answered(5), unanswered: [3, 4] },
    ]) {
      const held = heldRequest<object>();
      saveAnswers.mockReset().mockReturnValueOnce(held.answered);
      await withExam({ saved, checked: { ...saved, ...early }, act }, async (exam) => {
        expect(exam.stepNo()).toBe(1);
        expect(exam.marked()).toEqual(unanswered);
        await held.succeed({});
        expect(exam.stepNo()).toBe(unanswered.length === 0 ? 2 : 1);
        expect(savedBatches()).toEqual([[1, early]]);
      });
    }
  });

  it("何も選んでいなければ（丸はサーバの回答のまま）、何も送らず、退避も書かない", async () => {
    await withExam({ saved: { 5: 3 }, checked: { 5: 3 } }, async (exam) => {
      await settle();
      expect(exam.choices()).toEqual({ 5: 3 });
      expect(saveAnswers).not.toHaveBeenCalled();
      expect(exam.drafts()).toEqual({});
    });
  });

  it("どの選択肢の丸も autocomplete=off（前にこの画面を開いていたときの丸を、ブラウザに戻させない。戻した丸は、先に選んだ丸と見分けられない）", () => {
    const group = ChoiceRadioGroup({ questionNo: 1, value: 3, onChange: doNothing });
    const radios = elementsIn(group).filter((element) => element.type === "input");
    expect(radios.map((radio) => [radio.props.type, radio.props.autoComplete])).toEqual(
      Array.from({ length: 5 }, () => ["radio", "off"]),
    );
  });
});
