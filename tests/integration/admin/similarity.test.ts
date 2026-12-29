// M7-compare-25〜28（11-5 §5.2）類似分析の API（GET …/similarity。11-5 §2.3.2・§3.3・§3.7。10 K-34・K-29・K-45）。
// 人は受検者 API（登録→保存→送信）で作り、つながりは再受験リンク（previousResultId。再受験は既存スタッフ扱い。K-39 Q-33）、「集計から
// 除外」と論理削除は受検者の API（PATCH・DELETE）で作る。API では作れない次のものは、08 D08-18 の例外として直接の書き込みで作り、
// テスト名に書く: 採点の版が前の版の受験、受検者の文書が無い人、受検者だけが論理削除された人、受検者の側の区分だけが既存スタッフに
// なった人（どれも後片付けで戻すか、そのテストだけの組織で作る）。
// 氏名は 1 人ずつ（再受験は 1 回ごとに）変えて、誰が漏れたか分かるようにする。本人の回答は全問 1 で、全問 n の人との距離は 2 ×（n − 1）
// ちょうどになる。どちらの管理者にも出てはいけない人（除外・論理削除・他組織）は、本人と同じ回答（距離 0）にする。除外の人は、漏れると先頭に
// 出る。論理削除と他組織の人は、受験のクエリから漏れても、受検者を読む所で止まって応答には出ないので、読んだ受検者の一覧（M7-compare-25・26）と
// 監査ログの人数（M7-compare-28）で見分ける。
// ログは console を見張る（logger は JSON の 1 行を console に出す。01 §8.6）
import { Query, Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  DELETE as deleteRespondentRoute,
  PATCH as patchRespondentRoute,
} from "@/app/api/v1/admin/respondents/[respondentId]/route";
import { GET as getSimilarityRoute } from "@/app/api/v1/admin/results/[resultId]/similarity/route";
import { COLLECTIONS } from "@/lib/db/collections";
import * as respondentsRepository from "@/lib/db/repositories/respondents-repository";
import { listResultsForSimilarity } from "@/lib/db/repositories/results-repository";
import { adminFirestore } from "@/lib/firebase/admin";
import { TRAIT_KEYS, type AnswerMap } from "@/lib/scoring/types";
import { SCORING_VERSION } from "@/lib/scoring/version";
import type { SimilarityDto } from "@/lib/services/dto/result";
import { randomAnswers } from "@/scripts/lib/synthetic-answers";

import {
  createAdmin,
  createOrganizationWithOwner,
  cyclicAnswers,
  meta,
  submitAnswerSet,
  uniformAnswers,
  type TestAdmin,
  type TestOrganization,
} from "../helpers/fixtures";
import { getDocForTest, listDocs, writeDocForTest } from "../helpers/firestore";
import { callRoute, errorCode } from "../helpers/routes";

// 相手の受検者を読む回数と人を数える（中身は元のまま）
vi.mock("@/lib/db/repositories/respondents-repository", async (importOriginal) => {
  const mod = await importOriginal<typeof respondentsRepository>();
  return { ...mod, getRespondentsByIds: vi.fn(mod.getRespondentsByIds) };
});

type Doc = Record<string, unknown>;
type Submitted = Awaited<ReturnType<typeof submitAnswerSet>>;

/** 受検者 API の既定の電話番号（registrationBody）。応答に無いことを見る */
const PHONE_NUMBER = "090-0000-0000";

const getSimilarity = (who: TestAdmin | null, resultId: string) =>
  callRoute(getSimilarityRoute, {
    method: "GET",
    url: `/api/v1/admin/results/${resultId}/similarity`,
    params: { resultId },
    headers: { "x-forwarded-for": meta.ipAddress, "user-agent": meta.userAgent },
    ...(who === null ? {} : { cookieHeader: who.cookieHeader }),
  });

async function similarityOf(who: TestAdmin, resultId: string): Promise<SimilarityDto> {
  const res = await getSimilarity(who, resultId);
  expect(res.status).toBe(200);
  return (await res.json()) as SimilarityDto;
}

async function patchRespondent(who: TestAdmin, target: Submitted, body: unknown): Promise<void> {
  const res = await callRoute(patchRespondentRoute, {
    method: "PATCH",
    url: `/api/v1/admin/respondents/${target.respondentId}`,
    params: { respondentId: target.respondentId },
    body,
    cookieHeader: who.cookieHeader,
  });
  expect(res.status).toBe(200);
}

async function deleteRespondent(who: TestAdmin, target: Submitted): Promise<void> {
  const res = await callRoute(deleteRespondentRoute, {
    method: "DELETE",
    url: `/api/v1/admin/respondents/${target.respondentId}`,
    params: { respondentId: target.respondentId },
    cookieHeader: who.cookieHeader,
  });
  expect(res.status).toBe(204);
}

const idsOf = (dto: SimilarityDto) => dto.candidates.map((candidate) => candidate.resultId);
const resultIds = (people: readonly Submitted[]) => people.map((person) => person.resultId);

/** 受検者の氏名と、受験の 16 の値（保存した文書の値） */
async function personOf({ resultId, respondentId }: Submitted) {
  const result = await getDocForTest<{ traits: Record<string, number> }>(
    COLLECTIONS.results,
    resultId,
  );
  const respondent = await getDocForTest<{ name: string }>(COLLECTIONS.respondents, respondentId);
  return { name: respondent!.name, traits: result!.traits };
}

/** 応答の相手 1 人（11-5 §3.3 の 4 項目）を、保存した文書と決めた距離から作る */
const candidateOf = async (person: Submitted, distance: number) => ({
  resultId: person.resultId,
  ...(await personOf(person)),
  distance,
});

/** fn の前後の差で、その間に増えた組織の監査ログを見る（準備やほかのテストの分を数えない） */
async function auditDuring<T>(
  organizationId: string,
  fn: () => Promise<T>,
): Promise<{ readonly value: T; readonly added: readonly Doc[] }> {
  const logs = async () =>
    (await listDocs(COLLECTIONS.auditLogs)).filter((d) => d.data.organizationId === organizationId);
  const before = new Set((await logs()).map((d) => d.id));
  const value = await fn();
  const added = (await logs()).filter((d) => !before.has(d.id)).map((d) => d.data);
  return { value, added };
}

/** console に出たログの行を集める（logger は JSON の 1 行を console に出す。01 §8.6） */
function captureConsole(): string[] {
  const lines: string[] = [];
  const capture = (...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  };
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation(capture);
  }
  return lines;
}

/** ログの 1 行を、レベル・message と、logger が付ける項目（level・message・time）を除いた中身に分ける */
function fieldsOf(line: string): {
  readonly level: unknown;
  readonly message: unknown;
  readonly fields: Doc;
} {
  const { level, message, time, ...fields } = JSON.parse(line) as Doc;
  expect(time).toEqual(expect.any(String));
  return { level, message, fields };
}

/** warn similarity.respondent_missing の項目（出た順）。ほかのレベルで出ていれば落ちる */
const missingWarnings = (lines: readonly string[]) =>
  lines
    .map(fieldsOf)
    .filter(({ message }) => message === "similarity.respondent_missing")
    .map(({ level, fields }) => {
      expect(level).toBe("warn");
      return fields;
    });

/** 相手の受検者を読んだ呼び出しごとの、受検者 ID */
const respondentReads = () =>
  vi
    .mocked(respondentsRepository.getRespondentsByIds)
    .mock.calls.map(([input]) => input.respondentIds);

/** 主な確かめの組織（読むだけ。書き換えるテストは後片付けで戻す） */
let org: TestOrganization;
let owner: TestAdmin;
let admin: TestAdmin;
let subject: Submitted; // 本人（求職者。全問 1）
let second: Submitted; // 求職者 2（全問 2。距離 2）
let third: Submitted; // 求職者 3（全問 4。距離 6）
let first: Submitted; // 再受験の組の 1 回目（求職者。全問 3。距離 4）
let retake: Submitted; // 再受験の組の再受験（既存スタッフ扱い。周期回答。距離 √60.75）
let staff: Submitted; // 既存スタッフ（全問 5。距離 8）
let excluded: Submitted; // 「集計から除外」した求職者（全問 1）
let deleted: Submitted; // 論理削除した求職者（全問 1）
let elsewhere: Submitted; // 他組織の求職者（全問 1）

/** 上限と欠けの確かめの組織: 本人（全問 1）と、ほかの 12 人（近い順） */
let crowdOrg: TestOrganization;
let crowdOwner: TestAdmin;
let crowdSubject: Submitted;
let crowd: readonly Submitted[];

/** ほかの 12 人の回答（送信の順）。本人に近い順は CROWD_ORDER */
const CROWD_ANSWERS = {
  random104: randomAnswers(104),
  random101: randomAnswers(101),
  uniform5: uniformAnswers(5),
  uniform3: uniformAnswers(3),
  random201: randomAnswers(201),
  cyclic: cyclicAnswers(),
  random105: randomAnswers(105),
  uniform2: uniformAnswers(2),
  random103: randomAnswers(103),
  uniform4: uniformAnswers(4),
  random202: randomAnswers(202),
  random102: randomAnswers(102),
} satisfies Record<string, AnswerMap>;
/** 本人（全問 1）に近い順。距離は 2・4・6・7.79…・8・8.17…・8.44…・10.58…・11.46…・12.53…・12.86…・17.49… */
const CROWD_ORDER: ReadonlyArray<keyof typeof CROWD_ANSWERS> = [
  "uniform2",
  "uniform3",
  "uniform4",
  "cyclic",
  "uniform5",
  "random103",
  "random202",
  "random201",
  "random101",
  "random102",
  "random105",
  "random104",
];

beforeAll(async () => {
  ({ org, owner } = await createOrganizationWithOwner("類似分析サロン"));
  admin = await createAdmin(org, "admin");
  // 送信の順は、本人に近い順と変える
  staff = await submitAnswerSet(org, uniformAnswers(5), {
    kind: "executive",
    name: "見本 既存スタッフ",
  });
  third = await submitAnswerSet(org, uniformAnswers(4), { name: "見本 求職者三" });
  first = await submitAnswerSet(org, uniformAnswers(3), { name: "見本 再受験前" });
  subject = await submitAnswerSet(org, uniformAnswers(1), { name: "見本 本人" });
  excluded = await submitAnswerSet(org, uniformAnswers(1), { name: "見本 除外" });
  deleted = await submitAnswerSet(org, uniformAnswers(1), { name: "見本 論理削除" });
  second = await submitAnswerSet(org, uniformAnswers(2), { name: "見本 求職者二" });
  retake = await submitAnswerSet(org, cyclicAnswers(), {
    name: "見本 再受験後",
    previousResultId: first.resultId,
  });
  await patchRespondent(owner, excluded, { isExcluded: true });
  await deleteRespondent(owner, deleted);
  const other = await createOrganizationWithOwner("類似分析の別組織サロン");
  elsewhere = await submitAnswerSet(other.org, uniformAnswers(1), { name: "見本 他組織" });
  // 前提: 再受験は既存スタッフ扱いで、1 回目とつながっている
  expect(await getDocForTest<Doc>(COLLECTIONS.results, retake.resultId)).toMatchObject({
    respondentKind: "executive",
    previousResultId: first.resultId,
  });
});

beforeAll(async () => {
  ({ org: crowdOrg, owner: crowdOwner } =
    await createOrganizationWithOwner("類似分析の多人数サロン"));
  crowdSubject = await submitAnswerSet(crowdOrg, uniformAnswers(1), { name: "多数 本人" });
  const byKey: Partial<Record<keyof typeof CROWD_ANSWERS, Submitted>> = {};
  for (const key of Object.keys(CROWD_ANSWERS) as (keyof typeof CROWD_ANSWERS)[]) {
    byKey[key] = await submitAnswerSet(crowdOrg, CROWD_ANSWERS[key], { name: `多数 ${key}` });
  }
  crowd = CROWD_ORDER.map((key) => byKey[key]!);
  expect(crowd).toHaveLength(12);
});

beforeEach(() => {
  vi.mocked(respondentsRepository.getRespondentsByIds).mockClear();
});

afterEach(() => {
  // console の見張り（vi.spyOn）だけを戻す（vi.mock の vi.fn は restoreAllMocks の対象外）
  vi.restoreAllMocks();
});

describe("M7-compare-25 類似分析 API（オーナー）", () => {
  it("相手は求職者 2 人・再受験の組の新しい回・既存スタッフの 4 人で、距離の小さい順（丸めない）。氏名と 16 の値は文書の値。「集計から除外」した人（K-45）・論理削除・他組織（どれも距離 0）と、再受験の前の回は入らず、その受検者の文書を読みもしない。スーパーアドミンも同じ", async () => {
    const before = Date.now();
    const res = await getSimilarity(owner, subject.resultId);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as SimilarityDto;
    const candidates = [
      await candidateOf(second, 2),
      await candidateOf(third, 6),
      await candidateOf(retake, Math.sqrt(60.75)),
      await candidateOf(staff, 8),
    ];
    // 応答の全体を比べる（決めた項目のほかがあれば落ちる）
    expect(body).toEqual({
      resultId: subject.resultId,
      subject: await personOf(subject),
      candidates,
      computedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
    });
    expect(body.subject.name).toBe("見本 本人");
    expect(body.candidates.map((candidate) => candidate.name)).toEqual([
      "見本 求職者二",
      "見本 求職者三",
      "見本 再受験後",
      "見本 既存スタッフ",
    ]);
    expect(Date.parse(body.computedAt)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(body.computedAt)).toBeLessThanOrEqual(Date.now());
    expect(respondentReads()).toEqual([
      [second, third, retake, staff].map((person) => person.respondentId),
    ]);

    const superAdmin = await createAdmin(org, "super_admin");
    expect((await similarityOf(superAdmin, subject.resultId)).candidates).toEqual(candidates);
  });

  it("応答のキーは決めた項目だけ（相手は resultId・name・traits・distance の 4 つ、16 の値は 16 キーだけ）。誰の受検者 ID も電話番号も無い", async () => {
    const body = await similarityOf(owner, subject.resultId);
    expect(Object.keys(body)).toEqual(["resultId", "subject", "candidates", "computedAt"]);
    expect(Object.keys(body.subject)).toEqual(["name", "traits"]);
    expect(Object.keys(body.subject.traits)).toEqual([...TRAIT_KEYS]);
    expect(body.candidates).toHaveLength(4);
    for (const candidate of body.candidates) {
      expect(Object.keys(candidate)).toEqual(["resultId", "name", "traits", "distance"]);
      expect(Object.keys(candidate.traits)).toEqual([...TRAIT_KEYS]);
    }
    const text = JSON.stringify(body);
    for (const { respondentId } of [subject, second, third, first, retake, staff]) {
      expect(text).not.toContain(respondentId);
    }
    expect(text).not.toContain(PHONE_NUMBER);
  });

  it("本人を「集計から除外」にしても 200 で、相手は除外にする前と同じ（後片付けで除外を戻す）", async () => {
    const before = await similarityOf(owner, subject.resultId);
    await patchRespondent(owner, subject, { isExcluded: true });
    try {
      expect(await getDocForTest<Doc>(COLLECTIONS.results, subject.resultId)).toMatchObject({
        isExcluded: true,
      });
      const after = await similarityOf(owner, subject.resultId);
      expect(after.candidates).toHaveLength(4);
      expect({ ...after, computedAt: before.computedAt }).toEqual(before);
    } finally {
      await patchRespondent(owner, subject, { isExcluded: false });
    }
  });

  it("例外（直接の書き込み: 本人と求職者 2 の受験の採点の版を前の版にする。I-27 と同じ作り。後片付けで戻す）: 今の採点の版でない求職者 2 は出ない。本人の採点の版は見ないので、ほかの 3 人は出る", async () => {
    const old = [subject, second];
    const writeVersion = (scoringVersion: string) =>
      Promise.all(
        old.map(({ resultId }) =>
          writeDocForTest(COLLECTIONS.results, resultId, { scoringVersion }),
        ),
      );
    await writeVersion("0.9.9");
    try {
      expect(idsOf(await similarityOf(owner, subject.resultId))).toEqual(
        resultIds([third, retake, staff]),
      );
    } finally {
      await writeVersion(SCORING_VERSION);
    }
    expect(idsOf(await similarityOf(owner, subject.resultId))).toEqual(
      resultIds([second, third, retake, staff]),
    );
  });
});

describe("M7-compare-26 類似分析 API（オーナー以外。K-29）", () => {
  it("相手は求職者 2 人と、再受験（既存スタッフ扱い）の前の求職者の受験（1 人として入る）の 3 人。既存スタッフの氏名・結果 ID・受検者 ID は応答のどこにも無く、既存スタッフの受検者の文書は読みもしない", async () => {
    const body = await similarityOf(admin, subject.resultId);
    expect(body).toEqual({
      resultId: subject.resultId,
      subject: await personOf(subject),
      candidates: [
        await candidateOf(second, 2),
        await candidateOf(first, 4),
        await candidateOf(third, 6),
      ],
      computedAt: body.computedAt,
    });
    const text = JSON.stringify(body);
    for (const hidden of [staff, retake]) {
      expect(text).not.toContain((await personOf(hidden)).name);
      expect(text).not.toContain(hidden.resultId);
      expect(text).not.toContain(hidden.respondentId);
    }
    expect(respondentReads()).toEqual([
      [second.respondentId, first.respondentId, third.respondentId],
    ]);
  });

  it("本人が、再受験（既存スタッフ扱い）のある 1 回目のときも、再受験は応答のどこにも無く、ほかの求職者の 3 人だけが出る", async () => {
    const body = await similarityOf(admin, first.resultId);
    expect(idsOf(body)).toEqual(resultIds([second, third, subject]));
    const text = JSON.stringify(body);
    for (const hidden of [staff, retake]) {
      expect(text).not.toContain((await personOf(hidden)).name);
      expect(text).not.toContain(hidden.resultId);
    }
  });

  it("既存スタッフの結果（再受験を含む）は 404 RESULT_NOT_FOUND で、無い結果と同じ応答。論理削除・他組織の結果も同じ（オーナーでも）。ID の形が違うと 404 NOT_FOUND、Cookie なしは 401 UNAUTHENTICATED。どれも相手の受検者を読まず、監査ログも書かず、ログ（request.error）にも受験の ID を出さない", async () => {
    const lines = captureConsole();
    const { added } = await auditDuring(org.organizationId, async () => {
      const missing = await getSimilarity(admin, "NoSuchResult00000000");
      expect(missing.status).toBe(404);
      expect(await errorCode(missing)).toBe("RESULT_NOT_FOUND");
      const notFound = (await missing.json()) as unknown;
      for (const [who, target] of [
        [admin, staff],
        [admin, retake],
        [admin, deleted],
        [admin, elsewhere],
        [owner, deleted],
        [owner, elsewhere],
      ] as const) {
        const res = await getSimilarity(who, target.resultId);
        expect(res.status, target.resultId).toBe(404);
        expect(await res.json(), target.resultId).toEqual(notFound);
      }
      const malformed = await getSimilarity(owner, "bad id!");
      expect(malformed.status).toBe(404);
      expect(await errorCode(malformed)).toBe("NOT_FOUND");
      const signedOut = await getSimilarity(null, subject.resultId);
      expect(signedOut.status).toBe(401);
      expect(await errorCode(signedOut)).toBe("UNAUTHENTICATED");
    });
    vi.restoreAllMocks();
    expect(respondentReads()).toEqual([]);
    expect(added).toEqual([]);
    expect(lines.map((line) => fieldsOf(line).message)).toEqual(Array(9).fill("request.error"));
    for (const { resultId } of [subject, staff, retake, deleted, elsewhere]) {
      expect(lines.join("\n")).not.toContain(resultId);
    }
  });

  it("例外（直接の書き込み: 求職者 2 の受検者の側の区分だけを既存スタッフにする。後片付けで戻す）: 受験を読んだ後に既存スタッフに変わった人のように、受検者が見えなければ、オーナー以外の応答に氏名も値も出さず、warn は requestId と本人の結果 ID だけ。その人の結果を開いても 404。オーナーには今のとおり出る", async () => {
    const { name } = await personOf(second);
    const byOwner = await similarityOf(owner, subject.resultId);
    await writeDocForTest(COLLECTIONS.respondents, second.respondentId, { kind: "executive" });
    try {
      const lines = captureConsole();
      const res = await getSimilarity(admin, subject.resultId);
      vi.restoreAllMocks();
      const body = (await res.json()) as SimilarityDto;
      expect(idsOf(body)).toEqual(resultIds([first, third]));
      const text = JSON.stringify(body);
      expect(text).not.toContain(name);
      expect(text).not.toContain(second.resultId);
      expect(missingWarnings(lines)).toEqual([
        { requestId: res.headers.get("X-Request-Id"), resultId: subject.resultId },
      ]);
      expect((await similarityOf(owner, subject.resultId)).candidates).toEqual(byOwner.candidates);
      // その人の結果を開いても、オーナー以外には 404（氏名も値も出さない）。オーナーは開ける
      const opened = await getSimilarity(admin, second.resultId);
      expect(opened.status).toBe(404);
      expect(await errorCode(opened)).toBe("RESULT_NOT_FOUND");
      expect((await similarityOf(owner, second.resultId)).subject.name).toBe(name);
    } finally {
      await writeDocForTest(COLLECTIONS.respondents, second.respondentId, { kind: "applicant" });
    }
    expect(idsOf(await similarityOf(admin, subject.resultId))).toEqual(
      resultIds([second, first, third]),
    );
  });
});

describe("M7-compare-27 類似分析 API（本人のつながり・上限・0 人）", () => {
  it("本人の別の回は相手に入らない: 再受験の組の 1 回目と再受験のどちらを開いても、もう片方が出ず、ほかの 4 人が、開いている回の値との距離の小さい順（同じ距離は送信日時の新しい順）に出る", async () => {
    // 1 回目（全問 3）からの距離は、全問 2・4 が 2、全問 1・5 が 4
    for (const [opened, others] of [
      [first, [second, third, subject, staff]],
      [retake, [third, second, staff, subject]],
    ] as const) {
      const body = await similarityOf(owner, opened.resultId);
      expect(body.resultId).toBe(opened.resultId);
      expect(body.subject).toEqual(await personOf(opened));
      expect(idsOf(body)).toEqual(resultIds(others));
    }
  });

  it("12 人いると近い順の 10 人だけを返し、受検者もその 10 人だけを 1 回で読む（11 位・12 位の人の氏名は読まず、応答のどこにも出さない）", async () => {
    const body = await similarityOf(crowdOwner, crowdSubject.resultId);
    expect(idsOf(body)).toEqual(resultIds(crowd.slice(0, 10)));
    const distances = body.candidates.map((candidate) => candidate.distance);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(respondentReads()).toEqual([crowd.slice(0, 10).map((person) => person.respondentId)]);
    const text = JSON.stringify(body);
    for (const beyond of crowd.slice(10)) {
      expect(text).not.toContain((await personOf(beyond)).name);
      expect(text).not.toContain(beyond.resultId);
    }
  });

  it("例外（直接の書き込み: 1 位の受検者の文書を消す。次に 11 位の受検者の文書、3 位の受検者の deletedAt、10 位の受検者の文書。後片付けで戻す）: その人を飛ばして次の人で埋め、足りない人数の分だけ読み足す（読み足した人も欠けていれば、さらに次の人を読む）。warn は飛ばした 1 人につき 1 件で、requestId と本人の結果 ID だけ。埋める人がいなくなれば 10 人より少ないまま 200", async () => {
    const respondentDoc = (person: Submitted) =>
      adminFirestore().collection(COLLECTIONS.respondents).doc(person.respondentId);
    const targets = [crowd[0]!, crowd[10]!, crowd[2]!, crowd[9]!];
    const saved = await Promise.all(targets.map((person) => respondentDoc(person).get()));

    /** 飛ばした人数ごとに、返す人・読んだ人数・ログ・監査ログを確かめる */
    async function expectSkipped(skipped: readonly Submitted[], reads: readonly number[]) {
      vi.mocked(respondentsRepository.getRespondentsByIds).mockClear();
      const { value, added } = await auditDuring(crowdOrg.organizationId, async () => {
        const lines = captureConsole();
        const res = await getSimilarity(crowdOwner, crowdSubject.resultId);
        vi.restoreAllMocks();
        return { res, lines };
      });
      expect(value.res.status).toBe(200);
      const body = (await value.res.json()) as SimilarityDto;
      const expected = crowd.filter((person) => !skipped.includes(person)).slice(0, 10);
      expect(idsOf(body)).toEqual(resultIds(expected));
      expect(respondentReads().map((ids) => ids.length)).toEqual(reads);
      expect(missingWarnings(value.lines)).toEqual(
        skipped.map(() => ({
          requestId: value.res.headers.get("X-Request-Id"),
          resultId: crowdSubject.resultId,
        })),
      );
      expect(added.map((log) => [log.action, log.details])).toEqual([
        ["result.similarity", { candidateCount: 12, returnedCount: expected.length }],
      ]);
      return body;
    }

    try {
      await respondentDoc(targets[0]!).delete();
      // 近い順の 2 位から 11 位まで（12 位は入らない）
      expect(idsOf(await expectSkipped(targets.slice(0, 1), [10, 1]))).toEqual(
        resultIds(crowd.slice(1, 11)),
      );
      await respondentDoc(targets[1]!).delete();
      // 読み足した 11 位も欠けているので、もう 1 人読む（2 位から 10 位までと 12 位の 10 人）
      expect(idsOf(await expectSkipped(targets.slice(0, 2), [10, 1, 1]))).toEqual(
        resultIds([...crowd.slice(1, 10), crowd[11]!]),
      );
      await writeDocForTest(COLLECTIONS.respondents, targets[2]!.respondentId, {
        deletedAt: Timestamp.now(),
      });
      // 残りの 2 人を読んで尽きる
      expect((await expectSkipped(targets.slice(0, 3), [10, 2])).candidates).toHaveLength(9);
      await respondentDoc(targets[3]!).delete();
      expect((await expectSkipped(targets, [10, 2])).candidates).toHaveLength(8);
    } finally {
      await Promise.all(saved.map((snapshot) => snapshot.ref.set(snapshot.data()!)));
    }
    expect(idsOf(await similarityOf(crowdOwner, crowdSubject.resultId))).toEqual(
      resultIds(crowd.slice(0, 10)),
    );
  });

  it("本人だけの組織と、ほかの人がみな「集計から除外」されている組織では、エラーにせず 200 と空の candidates（受検者は読まない）", async () => {
    const lonely = await createOrganizationWithOwner("類似分析の一人サロン");
    const alone = await submitAnswerSet(lonely.org, uniformAnswers(2), { name: "見本 一人" });
    const expectNobody = async () => {
      const body = await similarityOf(lonely.owner, alone.resultId);
      expect(body).toEqual({
        resultId: alone.resultId,
        subject: await personOf(alone),
        candidates: [],
        computedAt: body.computedAt,
      });
    };
    await expectNobody();
    for (const [name, kind] of [
      ["見本 除外一", "applicant"],
      ["見本 除外二", "executive"],
    ] as const) {
      const other = await submitAnswerSet(lonely.org, uniformAnswers(2), { name, kind });
      expect(idsOf(await similarityOf(lonely.owner, alone.resultId))).toEqual([other.resultId]);
      await patchRespondent(lonely.owner, other, { isExcluded: true });
      vi.mocked(respondentsRepository.getRespondentsByIds).mockClear();
      await expectNobody();
      expect(respondentReads()).toEqual([]);
    }
  });

  it("例外（直接の書き込み: 本人の受検者だけの deletedAt）: 結果が見えても受検者が見えなければ 404 RESULT_NOT_FOUND で、監査ログは増えない（11-5 §3.3 の処理 (2)）", async () => {
    const lost = await createOrganizationWithOwner("類似分析の受検者なしサロン");
    const person = await submitAnswerSet(lost.org, uniformAnswers(3), { name: "見本 受検者なし" });
    await writeDocForTest(COLLECTIONS.respondents, person.respondentId, {
      deletedAt: Timestamp.now(),
    });
    const { value: res, added } = await auditDuring(lost.org.organizationId, () =>
      getSimilarity(lost.owner, person.resultId),
    );
    expect(res.status).toBe(404);
    expect(await errorCode(res)).toBe("RESULT_NOT_FOUND");
    expect(added).toEqual([]);
  });
});

describe("M7-compare-28 類似分析の監査ログとログ（11-5 §3.7）", () => {
  it("1 回開くごとに result.similarity が 1 件だけ増え、details は candidateCount と returnedCount だけ。candidateCount に「集計から除外」した人・論理削除・他組織・本人の別の回が入らず、オーナー以外では閲覧範囲の中の人数だけ（オーナー 4・オーナー以外 3。再受験の組はどちらの回を開いても 4）。ログは request.end の 1 行だけで、監査ログにもログにも、氏名・16 の値・ほかの人の ID が無い", async () => {
    const everyone = [
      subject,
      second,
      third,
      first,
      retake,
      staff,
      excluded,
      deleted,
      elsewhere,
    ] as const;
    for (const [who, role, opened, count] of [
      [owner, "owner", subject, 4],
      [admin, "admin", subject, 3],
      [owner, "owner", first, 4],
      [owner, "owner", retake, 4],
      [admin, "admin", first, 3],
    ] as const) {
      const { value, added } = await auditDuring(org.organizationId, async () => {
        const lines = captureConsole();
        const res = await getSimilarity(who, opened.resultId);
        vi.restoreAllMocks();
        return { res, lines };
      });
      expect(value.res.status).toBe(200);
      expect(((await value.res.json()) as SimilarityDto).candidates).toHaveLength(count);

      expect(added).toHaveLength(1);
      expect(added[0]).toMatchObject({
        actorKind: "admin",
        actorUid: who.uid,
        actorRole: role,
        action: "result.similarity",
        targetCollection: COLLECTIONS.results,
        targetId: opened.resultId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      expect(added[0]!.details).toEqual({ candidateCount: count, returnedCount: count });

      expect(value.lines).toHaveLength(1);
      expect(fieldsOf(value.lines[0]!)).toEqual({
        level: "info",
        message: "request.end",
        fields: {
          requestId: value.res.headers.get("X-Request-Id"),
          route: "/api/v1/admin/results/[resultId]/similarity",
          method: "GET",
          status: 200,
          durationMs: expect.any(Number),
        },
      });

      const written = [JSON.stringify(added[0]), ...value.lines].join("\n");
      expect(written).not.toContain("見本");
      for (const key of TRAIT_KEYS) expect(written).not.toContain(key);
      for (const person of everyone) {
        if (person !== opened) expect(written).not.toContain(person.resultId);
        expect(written).not.toContain(person.respondentId);
      }
    }
  });

  it("12 人の組織では candidateCount 12・returnedCount 10。0 人のときも 1 件書いて 0・0。求職者の本人と既存スタッフだけの組織を開いても、オーナー以外の件数は 0（既存スタッフの人数が入らない）", async () => {
    const crowded = await auditDuring(crowdOrg.organizationId, () =>
      similarityOf(crowdOwner, crowdSubject.resultId),
    );
    expect(crowded.added.map((log) => log.details)).toEqual([
      { candidateCount: 12, returnedCount: 10 },
    ]);

    const small = await createOrganizationWithOwner("類似分析の既存スタッフだけサロン");
    const smallAdmin = await createAdmin(small.org, "admin");
    const alone = await submitAnswerSet(small.org, uniformAnswers(1), { name: "見本 求職者一人" });
    const detailsBy = async (who: TestAdmin) => {
      const { value, added } = await auditDuring(small.org.organizationId, () =>
        similarityOf(who, alone.resultId),
      );
      expect(added.map((log) => [log.action, log.targetId])).toEqual([
        ["result.similarity", alone.resultId],
      ]);
      return { ids: idsOf(value), details: added[0]!.details };
    };
    const nobody = { ids: [], details: { candidateCount: 0, returnedCount: 0 } };
    expect(await detailsBy(small.owner)).toEqual(nobody);
    const colleagues = [
      await submitAnswerSet(small.org, uniformAnswers(2), {
        kind: "executive",
        name: "見本 同僚一",
      }),
      await submitAnswerSet(small.org, uniformAnswers(3), {
        kind: "executive",
        name: "見本 同僚二",
      }),
    ];
    expect(await detailsBy(smallAdmin)).toEqual(nobody);
    expect(await detailsBy(small.owner)).toEqual({
      ids: resultIds(colleagues),
      details: { candidateCount: 2, returnedCount: 2 },
    });
  });
});

describe("listResultsForSimilarity（11-5 §3.1・§3.8。相手を選ぶ前の受験の読み方）", () => {
  it("閲覧範囲の受験の全件を送信日時の新しい順に返す。「集計から除外」した受験も入り、論理削除と他組織は入らない。オーナー以外には既存スタッフの受験（再受験を含む）が入らない。読むのは 6 項目の射影だけ", async () => {
    const get = vi.spyOn(Query.prototype, "get");
    const rowsBy = (who: TestAdmin, role: "owner" | "admin") =>
      listResultsForSimilarity({
        viewer: { uid: who.uid, organizationId: org.organizationId, role },
      });
    const byOwner = await rowsBy(owner, "owner");
    const byAdmin = await rowsBy(admin, "admin");
    const queries = get.mock.contexts as unknown as ReadonlyArray<{
      toStructuredQuery(): {
        limit?: unknown;
        select?: { fields: ReadonlyArray<{ fieldPath: string }> };
      };
    }>;
    // 全件: 件数の上限を付けない
    expect(queries.map((query) => query.toStructuredQuery().limit ?? null)).toEqual([null, null]);
    expect(
      queries.map((query) =>
        query
          .toStructuredQuery()
          .select?.fields.map((field) => field.fieldPath)
          .sort(),
      ),
    ).toEqual(
      Array(2).fill([
        "isExcluded",
        "previousResultId",
        "respondentId",
        "scoringVersion",
        "submittedAt",
        "traits",
      ]),
    );

    // 送信の新しい順（beforeAll の送信の逆）
    const rowOf = async ({ resultId, respondentId }: Submitted) => {
      const doc = await getDocForTest<Doc>(COLLECTIONS.results, resultId);
      return {
        resultId,
        respondentId,
        previousResultId: resultId === retake.resultId ? first.resultId : null,
        submittedAt: (doc!.submittedAt as Timestamp).toDate(),
        scoringVersion: SCORING_VERSION,
        isExcluded: resultId === excluded.resultId,
        traits: doc!.traits,
      };
    };
    const newestFirst = [retake, second, excluded, subject, first, third, staff];
    expect(byOwner).toEqual(await Promise.all(newestFirst.map(rowOf)));
    expect(byAdmin).toEqual(
      await Promise.all(
        newestFirst.filter((person) => person !== retake && person !== staff).map(rowOf),
      ),
    );
  });
});
