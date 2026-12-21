// M7-misc-05 組織単位の停止の判定 isSuspendedByOwners（11-8 §2.7.1・§3.6・§3.14）。Firestore には接続しない
import { describe, expect, it } from "vitest";

import { isSuspendedByOwners } from "@/lib/auth/organization-stop";

const suspended = { isSuspended: true } as const;
const active = { isSuspended: false } as const;

describe("M7-misc-05 isSuspendedByOwners（有効な責任者が 1 人以上いて、その全員が停止なら真）", () => {
  it.each<[string, boolean, readonly { readonly isSuspended: boolean }[]]>([
    ["空（有効な責任者が 0 人の組織は止めない）", false, []],
    ["停止 1 人", true, [suspended]],
    ["停止と有効", false, [suspended, active]],
    ["有効 1 人", false, [active]],
    ["停止 2 人", true, [suspended, suspended]],
  ])("%s → %s", (_, expected, owners) => {
    expect(isSuspendedByOwners(owners)).toBe(expected);
  });
});
