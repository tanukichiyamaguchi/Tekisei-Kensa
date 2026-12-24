// E2E から Admin SDK（Emulator）を使う処理。Playwright のローダーは firebase-admin を読み込めないため、
// tsx の子プロセスで実行し、結果を JSON で標準出力に返す（support/admin.ts から呼ぶ）
import { Timestamp } from "firebase-admin/firestore";

import { assertEmulator, registerAndSave, seedLocal } from "../../../scripts/seed-local";
import { randomAnswers, uniformAnswers } from "../../../scripts/lib/synthetic-answers";
import { isAiAnalysisKind } from "@/lib/ai/kinds";
import { createAdminAccount, setAdminSuspended } from "@/lib/auth/admin-accounts";
import { issuePdfToken } from "@/lib/auth/pdf-token";
import { COLLECTIONS } from "@/lib/db/collections";
import { markAnnouncementDismissed } from "@/lib/db/repositories/admin-users-repository";
import {
  markAiGenerationFailed,
  markAiGenerationStarted,
} from "@/lib/db/repositories/ai-analyses-repository";
import { submitSession } from "@/lib/db/repositories/assessment-sessions-repository";
import { linkPreviousResult } from "@/lib/db/repositories/longitudinal-repository";
import { createOrganization } from "@/lib/db/repositories/organizations-repository";
import { announcementKeySchema } from "@/lib/db/schemas/admin-user";
import { ANNOUNCEMENT_KEYS } from "@/lib/db/types";
import { adminAuth, adminFirestore } from "@/lib/firebase/admin";
import { buildPrintUrl } from "@/lib/pdf/print-url";
import { scoreAnswers } from "@/lib/scoring/score";
import type { AnswerMap } from "@/lib/scoring/types";
import { AI_STALE_AFTER_MS } from "@/lib/services/ai-analysis";
import { pdfModeSchema } from "@/lib/services/schemas/common";

const meta = { ipAddress: "127.0.0.1", userAgent: "e2e" } as const;
/** 経年比較の性格特性の並び（11-6 §2.6.2）の先頭 3 項目（add-reexam-changed） */
const FIRST_TRAITS = ["communication", "cooperativeness", "adaptability"] as const;
let emailSeq = 0;
const uniqueEmail = (prefix: string) =>
  `${prefix}-${Date.now()}-${process.pid}-${++emailSeq}@example.com`;

async function submitAnswers(
  organizationId: string,
  index: number,
  answers: AnswerMap,
): Promise<{ resultId: string; respondentId: string }> {
  const registered = await registerAndSave(organizationId, index, "applicant", answers, 4);
  const { resultId } = await submitSession({ sessionId: registered.sessionId, meta });
  return { resultId, respondentId: registered.respondentId };
}

/**
 * 新機能のお知らせを 3 つとも既読にする（11-8 §5.5。未読だと、管理画面を開くたびにポップアップが出て、お知らせのほかの E2E の操作を
 * 塞ぐ）。ログインできる管理者を作るタスクが、どれも呼ぶ。アプリと同じ markAnnouncementDismissed を呼び、直接は書かない
 */
async function dismissAllAnnouncements(uid: string): Promise<void> {
  for (const key of ANNOUNCEMENT_KEYS) await markAnnouncementDismissed(uid, key);
}

/**
 * オーナー（と指定があれば管理者 admin）のアカウントを作り、ログイン用のパスワードを設定する（ローカル専用。02 §13.2）。お知らせは
 * 3 つとも既読にしておく
 */
async function createLoginAccounts(
  organizationId: string,
  password: string,
  roles: ReadonlyArray<"owner" | "admin">,
): Promise<Record<"owner" | "admin", string>> {
  const emails: Record<"owner" | "admin", string> = { owner: "", admin: "" };
  for (const role of roles) {
    const email = uniqueEmail(`e2e-${role}`);
    const { uid } = await createAdminAccount({
      email,
      displayName: role === "owner" ? "テストテスト 院長" : "テストテスト 管理者",
      organizationId,
      role,
      actorKind: "system",
    });
    await adminAuth().updateUser(uid, { password });
    await dismissAllAnnouncements(uid);
    emails[role] = email;
  }
  return emails;
}

async function run(task: string | undefined, args: string[]): Promise<unknown> {
  // どのタスクも Firebase Emulator 専用（seed:local と同じ確かめ）。Emulator の 2 つの環境変数が無ければ、何も書かずに止まる（本番の鍵の
  // 入ったシェルで動かしても、本番の管理者を止めたり、本番の結果の印刷用トークンを作ったりしない。E2E は emulators:exec の中で回す）
  assertEmulator();
  const db = adminFirestore();
  switch (task) {
    case "create-organization": {
      const org = await createOrganization({
        name: args[0] ?? "E2E 歯科医院",
        code: null,
        customerNumber: null,
      });
      return { organizationId: org.organizationId };
    }
    case "expire-session": {
      // 期限切れの再現（08 §3.4.3 E-04）。E2E に限った直接書き込み
      await db
        .collection(COLLECTIONS.assessmentSessions)
        .doc(args[0] ?? "")
        .update({ tokenExpiresAt: Timestamp.fromMillis(Date.now() - 60_000) });
      return { ok: true };
    }
    case "respondent-of-session": {
      const session = await db
        .collection(COLLECTIONS.assessmentSessions)
        .doc(args[0] ?? "")
        .get();
      const respondentId = session.get("respondentId") as string;
      const respondent = await db.collection(COLLECTIONS.respondents).doc(respondentId).get();
      return {
        name: respondent.get("name") as string,
        phoneNumber: respondent.get("phoneNumber") as string,
        occupationCode: respondent.get("occupationCode") as number,
        kind: respondent.get("kind") as string,
      };
    }
    case "result-of-session": {
      // 受験のデータ（11-1 §2.7.2〜§2.7.4）: 結果の ID、前回の結果、受検者区分の複製と区分、利用履歴の件数
      // （M7-exam-41・49 ほか。読むだけ）
      const sessionId = args[0] ?? "";
      const results = await db
        .collection(COLLECTIONS.results)
        .where("sessionId", "==", sessionId)
        .get();
      const result = results.docs[0];
      if (!result) return { resultCount: 0 };
      const respondentId = result.get("respondentId") as string;
      const usageLogs = await db
        .collection(COLLECTIONS.usageLogs)
        .where("respondentId", "==", respondentId)
        .get();
      return {
        resultCount: results.size,
        resultId: result.id,
        previousResultId: (result.get("previousResultId") as string | null | undefined) ?? null,
        respondentKind: result.get("respondentKind") as string,
        employmentStatus: result.get("employmentStatus") as string,
        usageLogCount: usageLogs.size,
        usageLogRespondentKind: (usageLogs.docs[0]?.get("respondentKind") as string) ?? null,
      };
    }
    case "count-results-of-session": {
      const snap = await db
        .collection(COLLECTIONS.results)
        .where("sessionId", "==", args[0] ?? "")
        .count()
        .get();
      return { count: snap.data().count };
    }
    case "seed-admin-org": {
      // 管理画面の E2E 用の組織（02 §13.2 の seed:local と同じ構成）。メールアドレスはテストごとに変える。seed:local（お知らせは未読の
      // まま）と違い、オーナーと管理者のお知らせを 3 つとも既読にする
      const ownerEmail = uniqueEmail("e2e-owner");
      const adminEmail = uniqueEmail("e2e-admin");
      const summary = await seedLocal(
        { ownerEmail, adminEmail, password: args[0] ?? "" },
        {
          baseUrl: process.env.NEXT_PUBLIC_APP_BASE_URL ?? "http://localhost:3000",
          print: () => {},
        },
      );
      await Promise.all([summary.ownerUid, summary.adminUid].map(dismissAllAnnouncements));
      return { ...summary, ownerEmail, adminEmail };
    }
    case "seed-grade-a-org": {
      // E-14 の色確認用: 全問 1 と全問 3 の 2 人（03 T-12: 全問 1 の比較で評価 A）。
      // 信頼係数・リスクを 90 にするのは E2E に限った直接書き込み
      const org = await createOrganization({
        name: "E2E 色確認歯科",
        code: null,
        customerNumber: null,
      });
      const ownerEmail = uniqueEmail("e2e-color-owner");
      const { uid } = await createAdminAccount({
        email: ownerEmail,
        displayName: "テストテスト 色確認",
        organizationId: org.organizationId,
        role: "owner",
        actorKind: "system",
      });
      await adminAuth().updateUser(uid, { password: args[0] ?? "" });
      await dismissAllAnnouncements(uid);
      const subject = await submitAnswers(org.organizationId, 1, uniformAnswers(1));
      await submitAnswers(org.organizationId, 2, uniformAnswers(3));
      await db
        .collection(COLLECTIONS.results)
        .doc(subject.resultId)
        .update({ reliability: 90, "risks.misconduct": 90 });
      return { ownerEmail, resultId: subject.resultId };
    }
    case "add-reexam": {
      // 再受験（11-2 §5 の前置き: つながりは再受験リンクの prev で登録して作る）。前回の候補を付けて登録し、送信のときに前回と
      // つながる（11-7 §3.4）。再受験は既存スタッフ扱い（Q-33）。番号を前回と同じにすると氏名・電話番号も同じになる。直接は書かない
      const [organizationId = "", previousResultId = "", index = "1"] = args;
      const n = Number(index);
      const registered = await registerAndSave(
        organizationId,
        n,
        "executive",
        randomAnswers(700 + n),
        4,
        previousResultId,
      );
      const { resultId } = await submitSession({ sessionId: registered.sessionId, meta });
      return { resultId, respondentId: registered.respondentId };
    }
    case "add-reexam-changed": {
      // 再受験（add-reexam と同じく、前回の候補を付けて登録・送信し、前回とつながる。既存スタッフ扱い）で、性格特性の先頭 3 項目
      // （経年比較の項目の並びのコミュニケーション力・協力性・適応力。11-6 §2.6.2）の差（小数第 1 位に丸めた今回 − 前回）が、どれも
      // 閾値の 3 以上になる回答を固定シードの乱数回答から探して送信する（11-6 の M7-ai-41。スタブの根拠は入力文のスコアの最初の 3 行
      // なので、良い変化・注意したい変化に行が出る。11-6 §3.7.3・§2.6.7。M7-ai-42・44・50 も、同じ氏名の 2 回の受験に使う）。氏名は
      // name（前回と同じ氏名にする）、番号 51 で職業コード 7「事務スタッフ」（責任者でない）。前回の結果は読むだけで、直接は書かない
      const [organizationId = "", previousResultId = "", name = ""] = args;
      const previous = await db.collection(COLLECTIONS.results).doc(previousResultId).get();
      const before = previous.get("traits") as Record<(typeof FIRST_TRAITS)[number], number>;
      for (let seed = 1; seed <= 20_000; seed += 1) {
        const answers = randomAnswers(seed);
        const { traits } = scoreAnswers(answers);
        const changed = FIRST_TRAITS.every(
          (key) => Math.abs(Math.round((traits[key] - before[key]) * 10) / 10) >= 3,
        );
        if (!changed) continue;
        const registered = await registerAndSave(
          organizationId,
          51,
          "executive",
          answers,
          4,
          previousResultId,
          name,
        );
        const { resultId } = await submitSession({ sessionId: registered.sessionId, meta });
        return { resultId, respondentId: registered.respondentId, seed };
      }
      throw new Error("性格特性の先頭 3 項目がどれも 3 以上変わる回答が見つかりませんでした");
    }
    case "link-previous": {
      // 経年比較の手動の組み合わせ（11-7 §3.5.3 の 4。M7-keinen-43・47 の状態 1: 前回が既存スタッフの求職者の受験）。2 つの受験の送信
      // 日時から新しい側と古い側を決め、アプリと同じリポジトリの関数（組み合わせのトランザクション）でオーナーとして、新しい側の前回を
      // 古い側にする（viewedResultId は結果詳細で開いている側）。2 つの送信日時を読むだけで、直接は書かない
      const [organizationId = "", ownerUid = "", viewedResultId = "", otherResultId = ""] = args;
      const submittedAt = async (resultId: string): Promise<number> => {
        const snap = await db.collection(COLLECTIONS.results).doc(resultId).get();
        return (snap.get("submittedAt") as Timestamp).toMillis();
      };
      const viewedIsNewer =
        (await submittedAt(viewedResultId)) > (await submittedAt(otherResultId));
      return linkPreviousResult({
        newerResultId: viewedIsNewer ? viewedResultId : otherResultId,
        olderResultId: viewedIsNewer ? otherResultId : viewedResultId,
        viewedResultId,
        viewer: { uid: ownerUid, organizationId, role: "owner" },
        staleAfterMs: AI_STALE_AFTER_MS,
        meta,
      });
    }
    case "backdate-result": {
      // 受験日を過去にする（M7-list-37 の「受験から1年以上」、11-7 の M7-keinen-44・46・47 の 1 年経過の帯。API では受験日を変えられ
      // ない）。E2E に限った直接書き込み
      const [resultId = "", days = "400"] = args;
      await db
        .collection(COLLECTIONS.results)
        .doc(resultId)
        .update({ submittedAt: Timestamp.fromMillis(Date.now() - Number(days) * 86_400_000) });
      return { ok: true };
    }
    case "seed-many-rows": {
      // 101 行以上の組織（M7-list-38・46・50）。オーナーと求職者 count 人（テストテスト 101〜）を、seed:local と同じリポジトリの
      // 関数で登録・保存・送信する（直接は書かない。受検者登録のレート制限は service にあり、リポジトリには無い）
      const [password = "", count = "105"] = args;
      const org = await createOrganization({
        name: "E2E 多人数サロン",
        code: null,
        customerNumber: null,
      });
      const { owner } = await createLoginAccounts(org.organizationId, password, ["owner"]);
      const resultIds: string[] = [];
      for (let i = 0; i < Number(count); i += 1) {
        const { resultId } = await submitAnswers(
          org.organizationId,
          101 + i,
          randomAnswers(1000 + i),
        );
        resultIds.push(resultId);
      }
      return { organizationId: org.organizationId, ownerEmail: owner, resultIds };
    }
    case "seed-empty-org": {
      // 受験が 0 件の組織（M7-list-47）。組織・オーナー・管理者（admin）だけ
      const org = await createOrganization({
        name: "E2E 受験なしサロン",
        code: null,
        customerNumber: null,
      });
      const emails = await createLoginAccounts(org.organizationId, args[0] ?? "", [
        "owner",
        "admin",
      ]);
      return {
        organizationId: org.organizationId,
        ownerEmail: emails.owner,
        adminEmail: emails.admin,
      };
    }
    case "submit-named": {
      // 指定の氏名の受験を 1 件送信する（求職者・チームなし・番号 51 で職業コード 7「事務スタッフ」。責任者でない）。11-6 の M7-ai-42 は
      // 氏名を __INVALID_JSON__ にして、スタブの不正な JSON（07 §5.4、D07-24）で採用向けの生成を失敗させる。直接は書かない
      const [organizationId = "", name = ""] = args;
      const registered = await registerAndSave(
        organizationId,
        51,
        "applicant",
        randomAnswers(51),
        4,
        null,
        name,
      );
      const { resultId } = await submitSession({ sessionId: registered.sessionId, meta });
      return { resultId, respondentId: registered.respondentId };
    }
    case "ai-generation": {
      // AI 解説（args の 6 つ目の種類。既定は採用向け）を、別の画面で生成を始めた状態（start）と、その生成が失敗した状態（fail。
      // 理由は args の 5 つ目）にする（11-6 §2.3.5 の「開いたときに generating」。M7-ai-38・39、11-7 の M7-keinen-43）。アプリと同じ
      // リポジトリの関数（生成の開始のトランザクションと失敗の記録）でオーナーとして書く。直接は書かない
      const [
        step = "",
        organizationId = "",
        ownerUid = "",
        resultId = "",
        reason = "",
        kind = "recruitment",
      ] = args;
      if (!isAiAnalysisKind(kind)) throw new Error(`未知の種類です: ${kind}`);
      const viewer = { uid: ownerUid, organizationId, role: "owner" } as const;
      if (step === "start") {
        await markAiGenerationStarted({
          resultId,
          viewer,
          kind,
          staleAfterMs: AI_STALE_AFTER_MS,
        });
      } else if (step === "fail") {
        await markAiGenerationFailed({ resultId, viewer, kind, reason, meta });
      } else {
        throw new Error(`未知の段階です: ${step}`);
      }
      return { ok: true };
    }
    case "submit-type": {
      // 指定の適性タイプになる回答を固定シードの乱数回答から探して送信する（E-12 のコンダクタータイプ例）
      const [organizationId = "", aptitudeType = ""] = args;
      for (let seed = 1; seed <= 20_000; seed += 1) {
        const answers = randomAnswers(seed);
        if (scoreAnswers(answers).aptitudeType !== aptitudeType) continue;
        return { ...(await submitAnswers(organizationId, 50, answers)), seed };
      }
      throw new Error(`${aptitudeType} になる回答が見つかりませんでした`);
    }
    case "admin-user-doc": {
      const snap = await db
        .collection(COLLECTIONS.adminUsers)
        .doc(args[0] ?? "")
        .get();
      const updatedAt = snap.get("updatedAt") as Timestamp;
      return { displayName: snap.get("displayName") as string, updatedAt: updatedAt.toMillis() };
    }
    case "user-claims": {
      const user = await adminAuth().getUserByEmail(args[0] ?? "");
      return { uid: user.uid, claims: user.customClaims ?? null };
    }
    case "set-admin-suspended": {
      // 管理者（uid）を利用停止にする（"true"）か、停止を解く（"false"）。運用のスクリプトの --suspend と同じ setAdminSuspended（Auth の
      // 無効化・ログインの失効・adminUsers の文書・監査ログ。02 §9.9）を呼ぶ。直接は書かない。責任者を止めると、組織の有効な責任者が
      // 全員停止のとき、ほかの管理者は利用停止の表示になる（11-8 §2.7.1・§5.5。M7-misc-32）
      const [uid = "", isSuspended = ""] = args;
      if (isSuspended !== "true" && isSuspended !== "false") {
        throw new Error(`停止の指定は true か false です: ${isSuspended}`);
      }
      await setAdminSuspended({ uid, isSuspended: isSuspended === "true" });
      return { ok: true };
    }
    case "reset-announcements": {
      // 管理者（メールアドレス）のお知らせを 3 つとも未読に戻す（11-8 §5.5。M7-misc-33・40）。空の map は、作ったばかりの管理者と同じ形で、
      // E2E に限った直接書き込み。2 つ目からの引数は、既読のまま残すお知らせのキー（ai_training を残すと、育成・定着の AI 解説が無効の
      // ときと同じ 2 つになる）で、アプリと同じ markAnnouncementDismissed で書く
      const [email = "", ...dismissed] = args;
      const keys = dismissed.map((key) => announcementKeySchema.parse(key));
      const { uid } = await adminAuth().getUserByEmail(email);
      await db.collection(COLLECTIONS.adminUsers).doc(uid).update({ dismissedAnnouncements: {} });
      for (const key of keys) await markAnnouncementDismissed(uid, key);
      return { ok: true };
    }
    case "issue-pdf-token": {
      // 印刷用ページの path（クエリを含む。07 §9.4、11-5 §3.5）。アプリと同じ issuePdfToken で、管理者 adminUid を責任者とし、比較組織
      // なし・画面の状態は既定のトークン（有効は 120 秒）を作り、buildPrintUrl の path とクエリを返す。鍵は印刷用ページを描くアプリと同じ
      // PDF_TOKEN_SECRET（e2e.yml がジョブの中で作る）。トークンを含むので、URL はログに出さない
      const [organizationId = "", resultId = "", adminUid = "", mode = ""] = args;
      const secret = process.env.PDF_TOKEN_SECRET;
      if (!secret) {
        throw new Error("PDF_TOKEN_SECRET がありません（アプリと同じ値を入れてください）");
      }
      const pdfMode = pdfModeSchema.safeParse(mode);
      if (!pdfMode.success) throw new Error(`未知の PDF のモードです: ${mode}`);
      const token = issuePdfToken(
        {
          resultId,
          organizationId,
          adminUid,
          role: "owner",
          mode: pdfMode.data,
          scope: null,
          view: "",
        },
        new Date(),
        secret,
      );
      const url = new URL(buildPrintUrl("http://localhost", resultId, pdfMode.data, null, token));
      return { path: `${url.pathname}${url.search}` };
    }
    default:
      throw new Error(`未知のタスクです: ${task}`);
  }
}

const [task, ...args] = process.argv.slice(2);
run(task, args).then(
  (result) => {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exit(0);
  },
  (error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exit(1);
  },
);
