/** 予約投稿の API エラーを、表示言語の文言キーへ変換する。 */
import type { MessageKey, PlainMessageKey } from "@/lib/i18n/translate"
import type { ScheduleErrorCode } from "./scheduleResponse"

const CODE_KEYS = {
    ScheduleRunning: "schedule.error.running",
    ChronoskyPermissionRequired: "schedule.error.permissionRequired",
    ChronoskySignupRequired: "schedule.error.signupRequired",
    ChronoskyUnavailable: "schedule.error.unavailable",
    ScheduleSlotTaken: "schedule.error.slotTaken",
    ScheduleTooSoon: "schedule.error.tooSoon",
    ScheduleTooLate: "schedule.error.tooLate",
    SchedulePendingLimit: "schedule.error.tooMany",
    ScheduleMonthlyLimit: "schedule.error.monthlyLimit",
    ScheduleThreadTooLong: "schedule.error.threadTooLong",
    ScheduleImagesTooLarge: "schedule.error.imagesTooLarge",
    ScheduleUnsupportedContent: "schedule.error.unsupported",
    ScheduleNotRecreated: "schedule.error.notRecreated",
} as const satisfies Record<ScheduleErrorCode, PlainMessageKey>

export const scheduleErrorKey = (
    status: number,
    code?: string,
): PlainMessageKey => {
    if (code && Object.hasOwn(CODE_KEYS, code)) {
        return CODE_KEYS[code as ScheduleErrorCode]
    }
    switch (status) {
        case 400:
            return "schedule.error.invalid"
        case 401:
            return "error.unauthorized"
        case 409:
            return "error.conflict"
        case 429:
            return "schedule.error.tooMany"
        case 503:
            return "schedule.error.unavailable"
        case 404:
            return "schedule.error.notFound"
        default:
            return "schedule.error.server"
    }
}

const FAILURE_KEYS = {
    ChronoskyFailed: "schedule.failure.ChronoskyFailed",
    CredentialMissing: "schedule.failure.CredentialMissing",
    CredentialInvalid: "schedule.failure.CredentialInvalid",
    CredentialExpired: "schedule.failure.CredentialExpired",
    InvalidRecord: "schedule.failure.InvalidRecord",
    ImageMissing: "schedule.failure.ImageMissing",
    RetryExceeded: "schedule.failure.RetryExceeded",
} as const satisfies Record<string, MessageKey>

/** 失敗の分類コードに対応する文言キー。文言は `{link}`（Chronosky へのリンク）を含むことがある。未知のコードは汎用の文言になる。 */
export const failureMessageKey = (code: string | null): MessageKey =>
    (FAILURE_KEYS as Record<string, MessageKey>)[code ?? ""] ??
    "schedule.failure.unknown"
