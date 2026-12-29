// 管理者 API の応答 Dto（04 §8.2）。AI 解説・結果詳細・比較は dto/result.ts
import type {
  AdminRole,
  AnnouncementKey,
  DiagnosisExperience,
  EmploymentStatus,
  RespondentKind,
  StaffRole,
} from "@/lib/db/types";
import type { AptitudeTypeKey, TeamCode } from "@/lib/scoring/types";

export interface MeDto {
  readonly adminUserId: string;
  readonly name: string;
  readonly email: string | null;
  readonly role: AdminRole;
  readonly canViewExecutives: boolean;
  readonly organization: {
    readonly organizationId: string;
    readonly name: string;
    readonly code: string | null;
    readonly customerNumber: string | null;
  };
  /**
   * adminInvite は管理者を追加するリンク（招待トークンの平文を含む秘密の値）。役割を問わず全員に返す（K-30。11-8 §3.7）。
   * 組織に招待トークンの平文が無ければ（M7 より前の文書）null
   */
  readonly links: {
    readonly applicant: string;
    readonly executive: string;
    readonly adminInvite: string | null;
  };
  /** まだ閉じていない新機能のお知らせのキー（出す順。11-8 §2.8.1・§3.7）。画面はこの先頭から 1 つずつ開く */
  readonly pendingAnnouncements: readonly AnnouncementKey[];
}

export interface SessionCreatedDto {
  readonly expiresAt: string;
}

/** POST /auth/invite（04 §6.3、11-8 §3.11）。nextUrl は登録のあとの行き先（/admin） */
export interface InviteAcceptedDto {
  readonly email: string;
  readonly nextUrl: string;
}

/** PATCH /api/v1/admin/me（04 §5.1、11-8 §3.8）。メールアドレスを変えたときは reloginRequired が true でセッション Cookie は削除済み */
export interface MeUpdatedDto extends MeDto {
  readonly reloginRequired: boolean;
}

/** POST /api/v1/admin/organization/invite-token（04 §5.2、11-8 §3.9）。adminInvite は作り直したリンク（以後の GET /me と同じ） */
export interface InviteRotatedDto {
  readonly adminInvite: string;
  readonly rotatedAt: string;
}

/** GET /api/v1/admin/results（04 §5.3、11-2 §3.5）。クエリを受け取らず、閲覧範囲の全行を返す */
export interface ResultListDto {
  readonly generatedAt: string; // 基準時刻（ISO 8601。一覧のデータをサーバで読んだ時刻）
  readonly rows: readonly ResultListRowDto[]; // 代表の submittedAt の降順
}

/**
 * 回答一覧の 1 行（同じ人の受験をまとめた行。11-2 §2.2）。値は代表の受験とその受検者のもの。
 * 個人情報は代表の受検者の氏名・電話番号だけ（前回以前の受験の氏名・電話番号は返さない）。職業名は画面が引く
 */
export interface ResultListRowDto {
  readonly resultId: string; // 代表の受験
  readonly respondentId: string; // 代表の受検者（更新・削除に使う）
  readonly name: string;
  readonly phoneNumber: string;
  readonly occupationCode: number;
  readonly teamCode: TeamCode | null;
  readonly isExcluded: boolean;
  readonly employmentStatus: EmploymentStatus;
  readonly hiredOn: string | null;
  readonly leftOn: string | null;
  readonly staffRole: StaffRole | null;
  readonly aptitudeType: AptitudeTypeKey;
  readonly submittedAt: string;
  readonly exams: readonly ResultListExamDto[]; // つながり。[0] が代表
}

/** 行のつながりの受験 1 件（11-2 §3.5）。hasLongitudinalReport は「経年比較あり」（11-2 §2.9） */
export interface ResultListExamDto {
  readonly resultId: string;
  readonly respondentId: string;
  readonly submittedAt: string;
  readonly hasLongitudinalReport: boolean;
}

/** GET /api/v1/admin/admin-users（04 §5.11）。Auth に無い uid の email は null */
export interface AdminUserItemDto {
  readonly adminUserId: string;
  readonly name: string;
  readonly email: string | null;
  readonly role: AdminRole;
  readonly isSuspended: boolean;
  readonly createdAt: string;
}
export interface AdminUserListDto {
  readonly items: readonly AdminUserItemDto[];
  readonly total: number;
}

/**
 * PATCH /api/v1/admin/respondents/{respondentId}（04 §5.6、11-2 §3.6）。teamCode・isExcluded・employment・staffRole は
 * 更新したあとの代表の受験（行の代表）の値。送信前の受検者は resultIds が空で、employment・staffRole が null
 */
export interface PersonUpdatedDto {
  readonly respondentId: string; // パスの受検者
  readonly resultIds: readonly string[]; // 書いた範囲の受験（つながりの順）
  readonly teamCode: TeamCode | null;
  readonly isExcluded: boolean;
  readonly employment: {
    readonly status: EmploymentStatus;
    readonly hiredOn: string | null;
    readonly leftOn: string | null;
  } | null;
  readonly staffRole: StaffRole | null;
  readonly isVisibleAfterUpdate: boolean; // 更新後も閲覧者に見えるか（オーナー以外が責任者・幹部にしたとき false）
  readonly updatedAt: string;
}

/**
 * GET /api/v1/admin/classification（04 §5.7、11-3 §3.2）。クエリを受け取らず、閲覧範囲の人（同じ人の受験は代表の受験で数え、
 * 除外した受験は数えない。11-3 §2.2）を返す。集計・絞り込みは画面で行い、16 タイプの枠は返さない
 */
export interface ClassificationDto {
  readonly people: readonly ClassificationPersonDto[]; // 代表の submittedAt の降順（同じなら resultId の昇順）
}

/** 組織内分類の人 1 人（11-3 §3.2）。個人情報は代表の受検者の氏名・電話番号だけ（入社日・退職日・受検者 ID は返さない） */
export interface ClassificationPersonDto {
  readonly resultId: string; // 代表の受験（画面の key）
  readonly aptitudeType: AptitudeTypeKey;
  readonly name: string;
  readonly phoneNumber: string;
  readonly occupationLabel: string | null; // 職業の表示名（00 §1.10。未知のコードは null）
  readonly teamCode: TeamCode | null;
  readonly submittedAt: string; // 代表の受験の送信日時（ISO 8601）
  readonly employmentStatus: EmploymentStatus; // 代表の受験の区分
}

/**
 * GET /api/v1/admin/employment（11-3 §3.3）。クエリを受け取らず、閲覧範囲の人（組織内分類と同じ人。11-3 §2.2）と基準日を返す。
 * タブの振り分け・勤続・分析は画面で行う（lib/presentation/retention.ts）
 */
export interface EmploymentDto {
  readonly today: string; // 基準日 YYYY-MM-DD（Asia/Tokyo。データをサーバで読んだ時刻の日付）
  readonly people: readonly EmploymentPersonDto[]; // 代表の submittedAt の降順（同じなら resultId の昇順）
}

/** 在籍・退職の人 1 人（11-3 §3.3）。電話番号は在籍・退職の画面に出さないので返さない */
export interface EmploymentPersonDto {
  readonly resultId: string; // 代表の受験
  readonly respondentId: string; // 代表の受検者（区分・入社日・退職日の更新に使う。11-3 §3.4）
  readonly aptitudeType: AptitudeTypeKey;
  readonly name: string;
  readonly occupationLabel: string | null; // 職業の表示名（00 §1.10。未知のコードは null）
  readonly teamCode: TeamCode | null;
  readonly submittedAt: string; // 代表の受験の送信日時（ISO 8601）
  readonly employmentStatus: EmploymentStatus; // 代表の受験の区分
  readonly hiredOn: string | null; // 入社日 YYYY-MM-DD
  readonly leftOn: string | null; // 退職日 YYYY-MM-DD
}

/** GET /api/v1/admin/usage-logs（04 §5.8、11-2 §3.8）。送信済みの全件（ページングなし）。total は items の件数 */
export interface UsageLogListDto {
  readonly items: readonly UsageLogItemDto[];
  readonly total: number;
}

/**
 * GET /api/v1/admin/usage-logs の 1 行（04 §5.8）。respondentId の null は将来の物理削除に備えた型。
 * submittedAt は送信済みだけを返すので常に値がある（型は今のまま）
 */
export interface UsageLogItemDto {
  readonly usageLogId: string;
  readonly respondentId: string | null;
  readonly resultId: string | null;
  readonly name: string;
  readonly phoneNumber: string;
  readonly kind: RespondentKind;
  readonly diagnosisExperience: DiagnosisExperience;
  readonly registeredAt: string;
  readonly submittedAt: string | null;
}
