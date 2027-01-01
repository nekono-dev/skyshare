/** 予約投稿の API の結果の型と、失敗の応答。 */

import { errorResponseFromStatus, jsonResponse } from "@/util/http"

/** 失敗の識別子。応答の `error` に入り、画面が文言を選ぶのに使う */
export type ScheduleErrorCode =
    /** 投稿の処理が始まっている */
    | "ScheduleRunning"
    | "ChronoskyPermissionRequired"
    | "ChronoskySignupRequired"
    | "ChronoskyUnavailable"
    /** ほかの予約との間隔が足りない */
    | "ScheduleSlotTaken"
    | "ScheduleTooSoon"
    | "ScheduleTooLate"
    | "SchedulePendingLimit"
    | "ScheduleMonthlyLimit"
    | "ScheduleThreadTooLong"
    | "ScheduleImagesTooLarge"
    /** Skyshare のフォームで表せない内容を含む */
    | "ScheduleUnsupportedContent"
    /** 編集で元の予約を取り消した後、作り直しに失敗した */
    | "ScheduleNotRecreated"

export type ScheduleOutcome<T> =
    | { ok: true; value: T }
    | {
          ok: false
          status: 400 | 401 | 404 | 409 | 429 | 500 | 503
          code?: ScheduleErrorCode
      }

/** 失敗の結果を応答にする。識別子が無ければ状態に応じた既定の本文を返す */
export const scheduleErrorResponse = (
    failure: Extract<ScheduleOutcome<unknown>, { ok: false }>,
): Response =>
    failure.code
        ? jsonResponse(
              { error: failure.code },
              {
                  status: failure.status,
                  headers: { "cache-control": "no-store" },
              },
          )
        : errorResponseFromStatus(failure.status)
