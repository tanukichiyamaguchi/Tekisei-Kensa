// 新機能のお知らせの service（lib/services/announcements.ts。11-8 §2.8.1・§3.10・§3.14）: M7-misc-04（11-8 §5.1）出すお知らせのキーの
// 決め方（pendingAnnouncements）。あわせて ID の無い 4 つ: 育成・定着の版（AI_TRAINING_PROMPT_VERSION）で ai_training を出すかが決まり、
// 役割では変わらないこと（pendingAnnouncementsFor。K-35・K-39 Q-08）、キーの確かめ（isAnnouncementKey）、既読の保存の呼び方
// （dismissAnnouncement）、AI の生成の連なりを読み込まないこと。既読の保存（markAnnouncementDismissed）は差し替える（Firestore には
// 接続しない。保存・API・GET /me は tests/integration/admin/announcements.test.ts）
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminContext } from "@/lib/auth/admin-context";
import * as adminUsersRepository from "@/lib/db/repositories/admin-users-repository";
import { ADMIN_ROLES, type AdminRole, type AnnouncementKey } from "@/lib/db/types";
import {
  dismissAnnouncement,
  isAnnouncementKey,
  pendingAnnouncements,
  pendingAnnouncementsFor,
} from "@/lib/services/announcements";
import { resetEnvCacheForTest } from "@/lib/utils/env";

vi.mock("@/lib/db/repositories/admin-users-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof adminUsersRepository>();
  return { ...mod, markAnnouncementDismissed: vi.fn() };
});
const markAnnouncementDismissed = vi.mocked(adminUsersRepository.markAnnouncementDismissed);

// 11-8 §2.8.1 の表のキー（E: 在籍・退職の分析、D: AI 育成・定着アドバイザー、A: AI 採用・育成アドバイザー）
const E = "employment_analysis";
const D = "ai_training";
const A = "ai_recruitment";

/** ログインしている管理者（架空の値） */
const contextOf = (role: AdminRole, dismissed: readonly AnnouncementKey[] = []): AdminContext => ({
  uid: `uid-${role}`,
  organizationId: "org1",
  role,
  canViewExecutives: role !== "admin",
  email: `${role}@example.com`,
  displayName: "見本 花子",
  dismissedAnnouncements: new Set(dismissed),
  request: { requestId: "req-1", ipAddress: null, userAgent: null },
});

/** サーバの環境変数（Emulator 用のダミー値）。育成・定着と経年比較の版を決めた値にする（undefined は未設定） */
function useEnv(trainingVersion: string | undefined, longitudinalVersion?: string): void {
  const env = {
    NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "localhost",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-tekisei",
    NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app-id",
    FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
    FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
    NEXT_PUBLIC_APP_BASE_URL: "https://example.invalid",
    AI_PROVIDER: "stub",
    AI_MODEL: "claude-opus-5",
    AI_PROMPT_VERSION: "recruitment-v2",
    PDF_TOKEN_SECRET: "x".repeat(32),
    AI_TRAINING_PROMPT_VERSION: trainingVersion,
    AI_LONGITUDINAL_PROMPT_VERSION: longitudinalVersion,
    VERCEL: "",
    VERCEL_ENV: "",
  };
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  resetEnvCacheForTest();
}

beforeEach(() => {
  markAnnouncementDismissed.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCacheForTest();
});

describe("M7-misc-04 pendingAnnouncements（11-8 §2.8.1）", () => {
  /** 既読の組と、残りの出すキー（育成・定着の AI 解説が有効のとき・無効のとき）。1 つも閉じていない・3 つとも閉じた、のほかの 6 通り */
  const PARTLY_DISMISSED: ReadonlyArray<
    readonly [
      dismissed: readonly AnnouncementKey[],
      enabled: readonly AnnouncementKey[],
      disabled: readonly AnnouncementKey[],
    ]
  > = [
    [[E], [D, A], [A]],
    [[D], [E, A], [E, A]],
    [[A], [E, D], [E]],
    [[D, E], [A], [A]],
    [[A, E], [D], []],
    [[A, D], [E], [E]],
  ];

  it("1 つも閉じていなければ、在籍・退職の分析 → AI 育成・定着アドバイザー → AI 採用・育成アドバイザーの順に 3 つ", () => {
    expect(pendingAnnouncements(new Set(), { trainingEnabled: true })).toEqual([E, D, A]);
  });

  it("閉じたキーを除き、残りは同じ順（1 つ・2 つ閉じた 6 通り。閉じた順によらない）。3 つとも閉じたら空。渡した既読は書き換えない", () => {
    for (const [dismissed, enabled] of PARTLY_DISMISSED) {
      for (const order of [dismissed, [...dismissed].reverse()]) {
        const read = new Set(order);
        const pending = pendingAnnouncements(read, { trainingEnabled: true });
        expect(pending, order.join("・")).toEqual(enabled);
        expect([...read]).toEqual(order);
      }
    }
    expect(pendingAnnouncements(new Set([A, D, E]), { trainingEnabled: true })).toEqual([]);
  });

  it("育成・定着の AI 解説が無効なら、閉じていなくても ai_training を除く。残りは同じ順（1 つも閉じていなければ、在籍・退職の分析 → AI 採用・育成アドバイザーの 2 つ）", () => {
    expect(pendingAnnouncements(new Set(), { trainingEnabled: false })).toEqual([E, A]);
    for (const [dismissed, , disabled] of PARTLY_DISMISSED) {
      const pending = pendingAnnouncements(new Set(dismissed), { trainingEnabled: false });
      expect(pending, dismissed.join("・")).toEqual(disabled);
    }
    expect(pendingAnnouncements(new Set([A, D, E]), { trainingEnabled: false })).toEqual([]);
  });
});

describe("pendingAnnouncementsFor（11-8 §2.8.1・§3.7。K-35・K-39 Q-08）", () => {
  it.each<[name: string, version: string | undefined, pending: readonly AnnouncementKey[]]>([
    ["training-v1: 3 つ", "training-v1", [E, D, A]],
    ["空（未設定と同じ）: ai_training を除いた 2 つ", "", [E, A]],
    ["未設定: ai_training を除いた 2 つ", undefined, [E, A]],
  ])(
    "AI_TRAINING_PROMPT_VERSION が %s。経年比較の版（未設定は本番の今の設定）にも、役割（責任者・admin・super_admin）にもよらず、本人の既読のキーを除く",
    (_, version, pending) => {
      expect(ADMIN_ROLES).toHaveLength(3);
      for (const longitudinalVersion of [undefined, "longitudinal-v1"]) {
        useEnv(version, longitudinalVersion);
        for (const role of ADMIN_ROLES) {
          const label = `${role}・経年比較 ${longitudinalVersion}`;
          expect(pendingAnnouncementsFor(contextOf(role)), label).toEqual(pending);
          expect(pendingAnnouncementsFor(contextOf(role, [E])), label).toEqual(pending.slice(1));
          expect(pendingAnnouncementsFor(contextOf(role, [A, D, E])), label).toEqual([]);
        }
      }
    },
  );
});

describe("isAnnouncementKey（既読の API のパスの key。11-8 §3.10）", () => {
  it("3 つのキーだけを受け取る。大文字・別の記号・空・前後の空白と、オブジェクトが初めから持つ名前（constructor など）は受け取らない", () => {
    for (const key of [E, D, A]) expect(isAnnouncementKey(key), key).toBe(true);
    for (const value of [
      "",
      "foo",
      "AI_TRAINING",
      "ai-training",
      "ai_training ",
      " ai_training",
      "ai_training,ai_recruitment",
      "dismissedAnnouncements.ai_training",
      "0",
      "length",
      "constructor",
      "__proto__",
      "toString",
    ]) {
      expect(isAnnouncementKey(value), value).toBe(false);
    }
  });
});

describe("dismissAnnouncement（11-8 §3.10）", () => {
  it("ログインしている本人の uid とそのキーで、既読の保存を 1 回だけ呼ぶ。育成・定着が無効のときの ai_training も保存する", async () => {
    markAnnouncementDismissed.mockResolvedValue(undefined);
    useEnv("");
    for (const role of ADMIN_ROLES) {
      for (const key of [E, D, A] as const) {
        markAnnouncementDismissed.mockClear();
        await expect(dismissAnnouncement(contextOf(role), key)).resolves.toBeUndefined();
        expect(markAnnouncementDismissed.mock.calls).toEqual([[`uid-${role}`, key]]);
      }
    }
  });

  it("保存の失敗は、そのまま投げる（保存できたことにしない）", async () => {
    const failure = new Error("書けない");
    markAnnouncementDismissed.mockRejectedValue(failure);
    await expect(dismissAnnouncement(contextOf("admin"), E)).rejects.toBe(failure);
  });
});

describe("読み込むもの（AI の生成の連なりを入れない）", () => {
  it("announcements.ts と、それを読む admin-account.ts（GET /me と管理画面のすべてのページが使う）は、AI の provider と Anthropic の SDK を読み込まない", async () => {
    const watched = ["@/lib/ai/provider", "@anthropic-ai/sdk"];
    const loaded: string[] = [];
    vi.resetModules();
    for (const id of watched) {
      vi.doMock(id, async (importOriginal) => {
        loaded.push(id);
        return importOriginal<object>();
      });
    }
    try {
      await import("@/lib/services/announcements");
      await import("@/lib/services/admin-account");
      expect(loaded).toEqual([]);
      // 見張りが効いている: isAiKindEnabled を ai-analysis.ts から読むと、2 つとも入る
      await import("@/lib/services/ai-analysis");
      expect([...loaded].sort()).toEqual([...watched].sort());
    } finally {
      for (const id of watched) vi.doUnmock(id);
      vi.resetModules();
    }
  }, 30_000);
});
