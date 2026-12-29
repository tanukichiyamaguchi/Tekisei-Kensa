// 回答一覧の「入社日・退職日を入れる」の「保存する」（ID なし。components/admin/results/EmploymentDatesDialog.tsx。11-2 §2.14）。保存する前に
// 止める日付と、その順を、部品を動かして見る（DOM のライブラリは足さない。live-component.ts）: 途中までの入力（validity.badInput）と、1900〜2100 年の
// 外の日は「日付が正しくありません」、そのあとに、退職日が入社日より前なら「退職日が入社日より前になっています」（在籍・退職の「変更」と同じ順。
// 11-3 §2.15 の 3・4）。欄の min・max は、「変更」の欄と一緒に見る。区分の決め方は employment.test.ts（M7-list-13）、実際の欄とサーバへの要求は
// E2E（M7-list-40 と、ID なしの「キーで続けて打ったとき」）
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Employment } from "@/lib/presentation/employment";

import {
  click,
  elementsIn,
  typeInto,
  withLiveComponents,
  type TreeElement,
} from "./live-component";

afterEach(() => {
  vi.unstubAllGlobals();
});

const INVALID = "日付が正しくありません";
const REVERSED = "退職日が入社日より前になっています";
const CANDIDATE: Employment = { status: "candidate", hiredOn: null, leftOn: null };

/** 木の中の、条件に合う最初の要素 */
function find(node: ReactNode, matches: (element: TreeElement) => boolean): TreeElement {
  const found = elementsIn(node).find(matches);
  if (found === undefined) throw new Error("要素が見つからない");
  return found;
}
const FIELDS = { hiredOn: "入社日", leftOn: "退職日（退職した人だけ）" } as const;
type Field = keyof typeof FIELDS;
/** ラベル（FIELDS）の指す欄 */
const inputOf = (node: ReactNode, field: Field): TreeElement => {
  const { htmlFor } = find(node, ({ props }) => props.children === FIELDS[field]).props;
  return find(node, ({ type, props }) => type === "input" && props.id === htmlFor);
};

/** 2 つの欄に入れて「保存する」を押し、出した通知と、保存した値を返す。badInput は、途中までの入力にする欄（ブラウザは値を空にする） */
async function save(dates: Readonly<Record<Field, string>>, badInput?: Field) {
  const show = vi.fn<(message: string) => void>();
  const onSave = vi.fn<(value: Employment) => void>();
  const listener = { addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal("document", listener); // 開いている間は Esc を止める
  await withLiveComponents(
    () => import("@/components/admin/results/EmploymentDatesDialog"),
    ({ EmploymentDatesDialog }, mount) => {
      const dialog = mount(EmploymentDatesDialog, {
        target: { name: "テストテスト", employment: CANDIDATE },
        openKey: 1,
        onClose: () => undefined,
        onSave,
      });
      // 中身（欄とボタン）は、dialog 要素の中の 1 つの部品
      const { type, props } = find(dialog.tree(), (element) => typeof element.type === "function");
      const form = mount(type as (props: object) => ReactNode, props, {
        attach: (tree) => {
          for (const field of ["hiredOn", "leftOn"] as const) {
            const ref = inputOf(tree, field).props.ref as { current: unknown };
            ref.current = { validity: { badInput: field === badInput } };
          }
        },
      });
      for (const field of ["hiredOn", "leftOn"] as const) {
        typeInto(inputOf(form.tree(), field), field === badInput ? "" : dates[field]);
      }
      click(find(form.tree(), (element) => element.props.children === "保存する"));
    },
    { "@/components/ui/Toast": () => ({ useToast: () => ({ show }) }) },
  );
  return {
    notices: show.mock.calls.map(([message]) => message),
    saved: onSave.mock.calls.map(([value]) => value),
  };
}

describe("（ID なし）回答一覧の入社日・退職日の「保存する」（11-2 §2.14）", () => {
  it.each([
    ["1899-12-31", ""],
    ["2101-01-01", ""],
    ["", "1899-12-31"],
    ["", "2101-01-01"],
    ["2025-04-01", "12025-04-01"],
    // 前後の逆と重なっても、範囲の外の知らせが先
    ["2101-01-01", "2025-03-31"],
    ["2025-04-01", "1899-12-31"],
  ])(
    "範囲の外の日（入社日「%s」・退職日「%s」）は、「日付が正しくありません」を出し、保存しない",
    async (hiredOn, leftOn) => {
      expect(await save({ hiredOn, leftOn })).toEqual({ notices: [INVALID], saved: [] });
    },
  );

  it.each(["hiredOn", "leftOn"] as const)(
    "途中までの入力（%s）は、「日付が正しくありません」を出し、保存しない",
    async (field) => {
      const dates = { hiredOn: "2025-04-01", leftOn: "2025-03-31" };
      expect(await save(dates, field)).toEqual({ notices: [INVALID], saved: [] });
    },
  );

  it("範囲の中で、退職日が入社日より前なら、「退職日が入社日より前になっています」を出し、保存しない", async () => {
    const dates = { hiredOn: "2025-04-01", leftOn: "2025-03-31" };
    expect(await save(dates)).toEqual({ notices: [REVERSED], saved: [] });
  });

  it.each<[string, string, Employment]>([
    ["1900-01-01", "2100-12-31", { status: "left", hiredOn: "1900-01-01", leftOn: "2100-12-31" }],
    ["2025-04-01", "", { status: "employed", hiredOn: "2025-04-01", leftOn: null }],
    ["", "", CANDIDATE],
  ])(
    "範囲の両端の日と、空の欄は止めない（入社日「%s」・退職日「%s」）。通知は出さずに保存する",
    async (hiredOn, leftOn, value) => {
      expect(await save({ hiredOn, leftOn })).toEqual({ notices: [], saved: [value] });
    },
  );
});

it("（ID なし）入社日・退職日の欄の min・max は、回答一覧の「入社日・退職日を入れる」も、在籍・退職の「変更」も、保存できる範囲の両端（1900-01-01・2100-12-31）", async () => {
  const noop = () => undefined;
  const common = {
    target: { name: "テストテスト", employment: { ...CANDIDATE, status: "left" } },
    openKey: 1,
    onClose: noop,
    onSave: noop,
  } as const;
  vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop });
  await withLiveComponents(
    async () => ({
      ...(await import("@/components/admin/results/EmploymentDatesDialog")),
      ...(await import("@/components/admin/employment/EmploymentEditDialog")),
    }),
    ({ EmploymentDatesDialog, EmploymentEditDialog }, mount) => {
      const fallbackFocusRef = { current: null };
      for (const dialog of [
        mount(EmploymentDatesDialog, common),
        mount(EmploymentEditDialog, { ...common, opener: null, fallbackFocusRef }),
      ]) {
        const { type, props } = find(dialog.tree(), ({ type }) => typeof type === "function");
        const form = mount(type as (props: object) => ReactNode, props);
        const dates = elementsIn(form.tree()).filter(({ props }) => props.type === "date");
        expect(dates.map(({ props: { min, max } }) => [min, max])).toEqual([
          ["1900-01-01", "2100-12-31"],
          ["1900-01-01", "2100-12-31"],
        ]);
      }
    },
    { "@/components/ui/Toast": () => ({ useToast: () => ({ show: noop }) }) },
  );
});
