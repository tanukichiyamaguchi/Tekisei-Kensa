// M7-compare-15（visibilityForMode。11-5 §2.5.5・§3.8、K-15・K-16・K-24。U-14 の改め）と lib/pdf の小さな部品（印刷 URL、
// Preview の保護の回避の見出し）。PDF にはヘッダー・フッターを付けない（11-5 §2.5.2）ので、そのテストは PR-7.12 で消した（11-5 §5.5）
import { describe, expect, it } from "vitest";

import { buildPrintUrl } from "@/lib/pdf/print-url";
import { protectionBypassHeaders } from "@/lib/pdf/protection-bypass";
import { FULL_VISIBILITY, visibilityForMode } from "@/lib/pdf/visibility";

describe("M7-compare-15 visibilityForMode（U-14 の改め）", () => {
  it("full: すべて表示（FULL_VISIBILITY と等しい。AI 解説の領域は生成済みかどうかを問わず描く: 11-5 §2.5.6）", () => {
    expect(visibilityForMode("full")).toEqual(FULL_VISIBILITY);
    expect(FULL_VISIBILITY).toEqual({
      showGrade: true,
      showMatchScore: true,
      showRisks: true,
      showPosition: true,
      showAiAnalysis: true,
    });
  });

  it("restricted: 評価・合致度・リスク・AI 解説を非表示、組織内のポジションは表示（K-15・K-16・K-24）", () => {
    expect(visibilityForMode("restricted")).toEqual({
      showGrade: false,
      showMatchScore: false,
      showRisks: false,
      showPosition: true,
      showAiAnalysis: false,
    });
  });
});

describe("buildPrintUrl", () => {
  it("mode・scope・teamCode・token をクエリにする", () => {
    const url = new URL(
      buildPrintUrl("https://example.com/", "Res1", "full", { kind: "team", teamCode: "C" }, "a.b"),
    );
    expect(url.origin).toBe("https://example.com");
    expect(url.pathname).toBe("/admin/results/Res1/print");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      mode: "full",
      scope: "team",
      teamCode: "C",
      token: "a.b",
    });
  });

  it("scope なしは mode と token だけ。組織全体は teamCode を付けない", () => {
    const none = new URL(buildPrintUrl("http://localhost:3000", "R", "restricted", null, "t"));
    expect(Object.fromEntries(none.searchParams)).toEqual({ mode: "restricted", token: "t" });
    const org = new URL(
      buildPrintUrl("http://localhost:3000", "R", "full", { kind: "organization" }, "t"),
    );
    expect(Object.fromEntries(org.searchParams)).toEqual({
      mode: "full",
      scope: "organization",
      token: "t",
    });
  });
});

describe("protectionBypassHeaders（07 §9.13）", () => {
  it("値があるときだけヘッダーを付ける", () => {
    expect(protectionBypassHeaders({ VERCEL_AUTOMATION_BYPASS_SECRET: "secret" })).toEqual({
      "x-vercel-protection-bypass": "secret",
    });
    expect(protectionBypassHeaders({ VERCEL_AUTOMATION_BYPASS_SECRET: undefined })).toEqual({});
  });
});
