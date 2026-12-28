// 管理画面（ブラウザ）から API を呼ぶ口（06 §10.4）。応答型は 04 §8.2 の Dto を import type で参照する。
// /api/v1/admin/** は adminFetch() を通し、401 はログイン画面へ、403（停止・未登録）は再読み込みで利用停止の表示（11-8 §2.7）を描画させる。
// 類似分析の fetchSimilarity（11-5 §3.3・§3.8）、経年比較の組み合わせの候補 fetchLongitudinalCandidates と手動の組み合わせ
// linkLongitudinal（11-7 §3.5.2・§3.5.3・§3.9）、PDF の downloadPdf と応答の見出しのファイル名 filenameFromDisposition（11-5 §3.8）も
// ここから呼ぶ
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import type { PdfMode } from "@/lib/pdf/visibility";
import type { ComparisonScope } from "@/lib/scoring/types";
import type { AnnouncementKey, EmploymentStatus, StaffRole } from "@/lib/db/types";
import { ADMIN_TEXTS } from "@/lib/presentation/admin-texts";
import { encodeResultViewState, type ResultViewState } from "@/lib/presentation/result-view-state";
import type {
  InviteAcceptedDto,
  InviteRotatedDto,
  MeDto,
  MeUpdatedDto,
  PersonUpdatedDto,
  UsageLogListDto,
} from "@/lib/services/dto/admin";
import type { AiKindResponse } from "@/lib/services/dto/ai";
import type { LongitudinalCandidatesDto } from "@/lib/services/dto/longitudinal";
import type { ComparisonDto, SimilarityDto } from "@/lib/services/dto/result";

/** 04 §2.4 のエラー応答。未知のコードも落とさないよう code は string で受ける */
export class AdminApiError extends Error {
  override readonly name = "AdminApiError";
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(message);
  }
}

/**
 * adminFetch の失敗のうち、サーバで済んだかどうかが分からないもの: 通信の失敗（status 0。応答だけが届かなかったときも同じ）、途中で切れた
 * 応答（AdminApiError でない例外）、5xx（関数の打ち切りを含む）。4xx は、サーバが断っているので済んでいない
 */
export const isUnknownOutcome = (error: unknown): boolean =>
  !(error instanceof AdminApiError) || error.status === 0 || error.status >= 500;

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

interface AdminFetchOptions {
  readonly method: "GET" | "POST" | "PATCH" | "DELETE";
  readonly body?: unknown;
  readonly signal?: AbortSignal | undefined;
  /** false なら 401・403 の画面遷移を行わない（認証系 API。06 §10.4） */
  readonly handleSession?: boolean;
  /** テスト用 */
  readonly fetchImpl?: FetchLike;
  readonly navigate?: SessionNavigator;
}

/** 401・403 の画面遷移（テストで差し替える） */
export interface SessionNavigator {
  readonly toLogin: (next: string) => void;
  readonly reload: () => void;
}

const browserNavigator: SessionNavigator = {
  toLogin: (next) => window.location.assign(`/admin/login?next=${encodeURIComponent(next)}`),
  reload: () => window.location.reload(),
};

function currentPath(): string {
  return typeof window === "undefined"
    ? "/admin"
    : window.location.pathname + window.location.search;
}

/** アプリの API の message か（04 §2.4。画面にそのまま表示できる日本語。ゲートウェイの英語の文と分ける） */
const isAppMessage = (message: unknown): message is string =>
  typeof message === "string" &&
  /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(message);

/**
 * 2xx 以外の応答。アプリの API の応答（04 §2.4）は code・message・details をそのまま渡す。そうでない応答（Vercel の Firewall の 429、
 * ゲートウェイの 502 など。本文は文字・HTML・別の形の JSON・空）は、429 を RATE_LIMITED、ほかを INTERNAL_ERROR の文にする
 * （「HTTP 429」や英語の文を通知に出さない）
 */
async function errorFrom(res: Response): Promise<AdminApiError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // 本文が JSON でない
  }
  const error = (body as { error?: { code?: unknown; message?: unknown; details?: unknown } })
    ?.error;
  if (typeof error?.code !== "string" || !isAppMessage(error.message)) {
    return res.status === 429
      ? new AdminApiError(res.status, "RATE_LIMITED", ADMIN_TEXTS.rateLimited)
      : new AdminApiError(res.status, "INTERNAL_ERROR", ADMIN_TEXTS.internalError);
  }
  return new AdminApiError(
    res.status,
    error.code,
    error.message,
    error.details && typeof error.details === "object"
      ? (error.details as Record<string, unknown>)
      : {},
  );
}

/** 管理者 API への要求。通信断は NETWORK_ERROR、2xx 以外は AdminApiError（401・403 の画面遷移を含む） */
async function adminRequest(path: string, options: AdminFetchOptions): Promise<Response> {
  let res: Response;
  try {
    res = await (options.fetchImpl ?? fetch)(path, {
      method: options.method,
      credentials: "same-origin",
      cache: "no-store",
      ...(options.signal ? { signal: options.signal } : {}),
      ...(options.body === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(options.body),
          }),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new AdminApiError(0, "NETWORK_ERROR", ADMIN_TEXTS.networkError);
  }
  if (!res.ok) {
    const error = await errorFrom(res);
    if (options.handleSession !== false) {
      const navigate = options.navigate ?? browserNavigator;
      if (error.status === 401 && error.code === "UNAUTHENTICATED") navigate.toLogin(currentPath());
      if (
        error.status === 403 &&
        (error.code === "ADMIN_SUSPENDED" || error.code === "ADMIN_NOT_REGISTERED")
      ) {
        navigate.reload();
      }
    }
    throw error;
  }
  return res;
}

export async function adminFetch<T>(path: string, options: AdminFetchOptions): Promise<T> {
  const res = await adminRequest(path, options);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const admin = "/api/v1/admin";

// ---- 認証系（401・403 でも画面を移さない。/auth/** と、ログインの直後の記録）

/** POST /auth/invite（11-8 §3.11）。招待トークンと、登録する人のお名前・メールアドレス・パスワードを送る */
export function acceptInvite(input: {
  readonly inviteToken: string;
  readonly name: string;
  readonly email: string;
  readonly password: string;
}): Promise<InviteAcceptedDto> {
  return adminFetch("/auth/invite", { method: "POST", body: input, handleSession: false });
}

/** POST /api/v1/admin/me/login-events（04 §5.1）。失敗は呼び出し側が握りつぶす（11-8 §2.11.3） */
export function recordLoginEvent(): Promise<void> {
  return adminFetch(`${admin}/me/login-events`, { method: "POST", handleSession: false });
}

/**
 * DELETE /auth/session（04 §6.2）。サーバから応答が返れば true（呼び出し側がログイン画面へ遷移する）。サーバは、失効に失敗しても Cookie を消して
 * 204 を返す。失敗の応答は、サーバの処理が動かなかったとき（関数の打ち切りなど）だけで、Cookie は残るが、遷移は変えていない。
 * 通信の失敗なら false。Cookie が残っていて、ログイン画面を開いてもサーバが /admin へ移すので、呼び出し側は遷移せずに知らせる（応答だけが
 * 届かなかったときも false。もう一度送れば Cookie が消える）
 */
export async function logout(): Promise<boolean> {
  try {
    await adminFetch("/auth/session", { method: "DELETE", handleSession: false });
  } catch (error) {
    if (error instanceof AdminApiError && error.code === "NETWORK_ERROR") return false;
  }
  return true;
}

// ---- 結果詳細・比較・類似分析

/** GET …/comparison（04 §5.5）。409 POPULATION_EMPTY は AdminApiError のまま投げる */
export function fetchComparison(
  resultId: string,
  scope: ComparisonScope,
  signal?: AbortSignal,
): Promise<ComparisonDto> {
  const query =
    scope.kind === "organization" ? "scope=organization" : `scope=team&teamCode=${scope.teamCode}`;
  return adminFetch(`${admin}/results/${encodeURIComponent(resultId)}/comparison?${query}`, {
    method: "GET",
    signal,
  });
}

/**
 * GET …/similarity（11-5 §3.3）。類似分析のポップアップを開くたびに 1 回呼ぶ（ほかの人の値をブラウザに残さない。11-5 §2.3.10）。
 * 比べる相手が 0 人でも 200（candidates が空）。通信の失敗と 2xx 以外は AdminApiError（401・403 の画面遷移は adminFetch）。signal で
 * 取り消したときも失敗として投げる（取り消しの例外 AbortError のまま）ので、呼ぶ側は signal.aborted を先に見る
 */
export function fetchSimilarity(resultId: string, signal?: AbortSignal): Promise<SimilarityDto> {
  return adminFetch(`${admin}/results/${encodeURIComponent(resultId)}/similarity`, {
    method: "GET",
    signal,
  });
}

// ---- AI 解説（11-6 §3.4。04 §5.9）

/** 種類の応答（AiKindResponse のうち kind がその種類のもの） */
type AiKindResponseOf<K extends AiAnalysisKind> = Extract<AiKindResponse, { readonly kind: K }>;

function aiKindPath(resultId: string, kind: AiAnalysisKind): string {
  return `${admin}/results/${encodeURIComponent(resultId)}/ai-analysis/${kind}`;
}

/**
 * POST …/ai-analysis/{kind}（生成）。body は種類の要求の本文（11-6 §3.4。育成・定着は { context: 8 項目のコード }、経年比較は
 * { previousResultId: 確認画面に出している前回の結果の ID }）で、JSON で送る（Content-Type は adminFetch が付ける）。body が無ければ
 * 本文なしで送る（採用向け）。経年比較の前提の 409 LONGITUDINAL_*（前回なし・前回が変わった・受験日の前後）は、ほかの失敗と同じく
 * AdminApiError（status・code・message）で返す。同期方式のためブラウザ側のタイムアウトは設けない（04 の maxDuration に委ねる）
 */
export function requestAiKind<K extends AiAnalysisKind>(
  resultId: string,
  kind: K,
  body?: unknown,
): Promise<AiKindResponseOf<K>> {
  return adminFetch(aiKindPath(resultId, kind), { method: "POST", body });
}

/** GET …/ai-analysis/{kind}（生成中の読み直し・通信の失敗の後の状態の確かめ） */
export function fetchAiKind<K extends AiAnalysisKind>(
  resultId: string,
  kind: K,
  signal?: AbortSignal,
): Promise<AiKindResponseOf<K>> {
  return adminFetch(aiKindPath(resultId, kind), { method: "GET", signal });
}

// ---- 経年比較の組み合わせ（11-7 §3.5.2・§3.5.3）

function longitudinalPath(resultId: string, name: "candidates" | "link"): string {
  return `${admin}/results/${encodeURIComponent(resultId)}/longitudinal/${name}`;
}

/** GET …/longitudinal/candidates（組み合わせ画面を開いたとき。表示制限のときは空の一覧） */
export function fetchLongitudinalCandidates(
  resultId: string,
  options: { readonly signal?: AbortSignal } = {},
): Promise<LongitudinalCandidatesDto> {
  return adminFetch(longitudinalPath(resultId, "candidates"), {
    method: "GET",
    signal: options.signal,
  });
}

/**
 * POST …/longitudinal/link（「この組み合わせで決定する」）。本文は { otherResultId } を JSON で送る（Content-Type は adminFetch が
 * 付ける）。応答はパスの受験の、組み合わせた後の経年比較の応答。拒まれたとき（409 LONGITUDINAL_LINK_CONFLICT の details.reason・
 * 404・422）と通信の失敗（status 0・NETWORK_ERROR）は AdminApiError で返す
 */
export function linkLongitudinal(
  resultId: string,
  otherResultId: string,
): Promise<AiKindResponseOf<"longitudinal">> {
  return adminFetch(longitudinalPath(resultId, "link"), {
    method: "POST",
    body: { otherResultId },
  });
}

// ---- PDF（11-5 §3.4・§3.8）

/**
 * 応答の見出し Content-Disposition のファイル名（11-5 §2.6・§3.8）。次の順に読む: (1) filename*=UTF-8''…（値の前後の空白を除いて
 * %xx を戻す。戻せない・空なら次へ）、(2) filename="…"（空でなければ）、(3) fallback（ブラウザで作った同じ規則の名前）
 */
export function filenameFromDisposition(header: string | null, fallback: string): string {
  if (header === null) return fallback;
  const encoded = /filename\*=UTF-8''([^;]*)/.exec(header)?.[1]?.trim();
  if (encoded) {
    try {
      const decoded = decodeURIComponent(encoded);
      if (decoded) return decoded;
    } catch {
      // %xx が壊れている（URIError）。filename="…" を読む
    }
  }
  return /filename="([^"]+)"/.exec(header)?.[1] ?? fallback;
}

export interface PdfDownload {
  readonly blob: Blob;
  readonly filename: string;
}

/**
 * GET …/pdf（11-5 §2.4.4・§3.4）。クエリは mode・scope・teamCode の後に、画面の状態を encodeResultViewState(view) の項目の順で足す。
 * 応答（application/pdf）を Blob で返し、ファイル名は filenameFromDisposition(見出し, fallbackFilename)。fallbackFilename は
 * pdfFilename(氏名, mode)（11-5 §2.6）。401・403 の扱いは adminRequest。ブラウザ側のタイムアウトは設けない（maxDuration 120 秒）
 */
export async function downloadPdf(
  resultId: string,
  params: {
    readonly mode: PdfMode;
    readonly scope: ComparisonScope | null;
    readonly view: ResultViewState;
    readonly fallbackFilename: string;
  },
  testHooks: Pick<AdminFetchOptions, "fetchImpl" | "navigate"> = {},
): Promise<PdfDownload> {
  const query = new URLSearchParams({ mode: params.mode });
  if (params.scope) {
    query.set("scope", params.scope.kind);
    if (params.scope.kind === "team") query.set("teamCode", params.scope.teamCode);
  }
  for (const [key, value] of encodeResultViewState(params.view)) query.append(key, value);
  const res = await adminRequest(
    `${admin}/results/${encodeURIComponent(resultId)}/pdf?${query.toString()}`,
    { method: "GET", ...testHooks },
  );
  return {
    blob: await res.blob(),
    filename: filenameFromDisposition(
      res.headers.get("Content-Disposition"),
      params.fallbackFilename,
    ),
  };
}

// ---- 回答一覧

/**
 * PATCH /api/v1/admin/respondents/{respondentId}（04 §5.6、11-2 §3.6）。チーム・除外・区分と日付・役職を、その受験を含む行の
 * つながった全受験に書く。本文は渡された patch だけ（送らない項目は変わらない）
 */
export function updatePerson(
  respondentId: string,
  patch: {
    readonly teamCode?: string | null;
    readonly isExcluded?: boolean;
    readonly employment?: {
      readonly status: EmploymentStatus;
      readonly hiredOn: string | null;
      readonly leftOn: string | null;
    };
    readonly staffRole?: StaffRole;
  },
): Promise<PersonUpdatedDto> {
  return adminFetch(`${admin}/respondents/${encodeURIComponent(respondentId)}`, {
    method: "PATCH",
    body: patch,
  });
}

/** 404 RESPONDENT_NOT_FOUND は AdminApiError のまま投げる（06 §3.4.5） */
export function deleteRespondent(respondentId: string): Promise<void> {
  return adminFetch(`${admin}/respondents/${encodeURIComponent(respondentId)}`, {
    method: "DELETE",
  });
}

/** GET /api/v1/admin/usage-logs（04 §5.8、11-2 §3.8）。送信済みの全件（ページングなし。クエリは付けない） */
export function fetchUsageLogs(): Promise<UsageLogListDto> {
  return adminFetch(`${admin}/usage-logs`, { method: "GET" });
}

// ---- アカウント

/** GET /api/v1/admin/me（04 §5.1、11-8 §3.7・§3.12） */
export function fetchMe(): Promise<MeDto> {
  return adminFetch(`${admin}/me`, { method: "GET" });
}

/**
 * PATCH /api/v1/admin/me（04 §5.1、11-8 §3.8・§3.12）。メールアドレスを変えるときは reauthIdToken（admin-auth.ts の reauthenticate の
 * 戻り値）も送る。そのときは reloginRequired が true で、Cookie は削除済み。パスワードは送れない（再設定のメールで変える。K-39 Q-21）
 */
export function updateMe(patch: {
  readonly name?: string;
  readonly email?: string;
  readonly reauthIdToken?: string;
}): Promise<MeUpdatedDto> {
  return adminFetch(`${admin}/me`, { method: "PATCH", body: patch });
}

/** POST /api/v1/admin/organization/invite-token（管理者を追加するリンクの作り直し。04 §5.2、11-8 §3.9） */
export function rotateInviteToken(): Promise<InviteRotatedDto> {
  return adminFetch(`${admin}/organization/invite-token`, { method: "POST" });
}

/**
 * POST /api/v1/admin/me/announcements/{key}/dismiss（新機能のお知らせの既読。11-8 §3.10・§3.12）。204 を待つだけ。失敗は投げる（呼ぶ側が
 * 捨てる。保存されていなければ、次に画面を開いたとき同じお知らせが出る）。401・403（停止・未登録）の画面の移動は adminFetch の既定のまま
 */
export function dismissAnnouncement(key: AnnouncementKey): Promise<void> {
  return adminFetch(`${admin}/me/announcements/${key}/dismiss`, { method: "POST" });
}
