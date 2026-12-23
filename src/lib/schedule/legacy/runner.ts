/**
 * Cron Trigger 1 回分の予約投稿実行と、日次の後片付けを管理する。
 *
 * - Cron の経路は `@atproto/*` を読み込まず WebCrypto と fetch を使い、Workers Free の CPU 上限 10 ms に収める。
 * - 1 件の失敗で実行全体を止めず、通信予算の枯渇または rate limit 後は残りを進捗付きで待機へ戻す。
 * - D1 の行読み取り枠を守るため、毎分は読み取りだけの1文で対象の有無を調べて対象があるときだけ UPDATE を流し、全件を見る後片付けは日次で行う。
 */
import type { ScheduleEnv } from "@/lib/platform/cfTypes"
import { executeSchedule } from "./executor"
import { removeImages } from "./imageStaging"
import { revokeCredential } from "./oauth/flow"
import { parseCredential } from "./oauth/storedCredential"
import {
    FINISHED_RETENTION_SECONDS,
    STALE_SECONDS,
    claimDueSchedules,
    claimSchedulesByIds,
    deleteCredential,
    findRunnable,
    listUnneededCredentials,
    loadCredential,
    parseKeys,
    purgeFinished,
    purgeOAuthStates,
    releaseSchedule,
    requeueStale,
} from "./store"
import { CLAIM_LIMIT } from "./types"
import { createBudget } from "./xrpcClient"

/** 1回の実行で行う外部への通信の上限（Workers 無料枠の上限の内側に収める） */
export const MAX_EXTERNAL_CALLS = 40

export const runScheduledPosts = async (
    env: ScheduleEnv,
    now: number,
    fetchImpl: typeof fetch = fetch,
): Promise<void> => {
    if (!env.SCHEDULE_ENC_KEY) {
        console.error("runScheduledPosts: SCHEDULE_ENC_KEY is not set")
        return
    }

    let claimed
    try {
        // 予約が無い回は、読み取りだけのこの1文で終える（何も変えない UPDATE でも D1 は数行読んだと数えるため）
        const { dueIds, hasStale } = await findRunnable(
            env.DB,
            now,
            STALE_SECONDS,
            CLAIM_LIMIT,
        )
        if (hasStale) {
            // 回収した予約も実行時刻が来ていれば同じ回に取り出せるよう、回収してから取り出し直す
            await requeueStale(env.DB, now, STALE_SECONDS)
            claimed = await claimDueSchedules(env.DB, now, CLAIM_LIMIT)
        } else {
            claimed = await claimSchedulesByIds(env.DB, dueIds, now)
        }
    } catch {
        console.error("runScheduledPosts: claim failed")
        return
    }

    const budget = createBudget(MAX_EXTERNAL_CALLS)
    let stopped = false
    for (const row of claimed) {
        try {
            if (stopped) {
                await releaseSchedule(env.DB, row.id, false, now)
                continue
            }
            await executeSchedule(env, budget, row, now, fetchImpl)
            if (budget.remaining <= 0 || budget.rateLimited) stopped = true
        } catch {
            // 分類できない例外は一時的な失敗として扱い、次の定期実行で再試行する
            console.error(`runScheduledPosts: unexpected error id=${row.id}`)
            await releaseSchedule(env.DB, row.id, true, now).catch(() => {})
        }
    }
}

/** 後片付けを行う時刻（UTC の 0 時からの分）。日本時間の午前 3 時 */
export const HOUSEKEEPING_MINUTE_OF_DAY_UTC = 18 * 60

/**
 * 後片付けを行う定期実行か。1日のうち、この分に起動された1回だけが真になる。
 * 状態を持たないため、その分の起動が失敗しても翌日の同じ分に回収される（削除はすべて期限での絞り込み）。
 *
 * Input: `now`（UNIX 秒。定期実行の予定時刻）
 * Output: 後片付けの分なら true
 * Example: 18:00:20 UTC → true、18:01:00 UTC → false
 */
export const isHousekeepingTime = (now: number): boolean =>
    Math.floor(now / 60) % (24 * 60) === HOUSEKEEPING_MINUTE_OF_DAY_UTC

/** 1 回の後片付けで許可を取り消すアカウントの最大の件数。残りは翌日以降に回す */
export const MAX_REVOCATIONS = 10

/**
 * 旧方式の予約がなくなったアカウントから順に、Bluesky の許可を取り消して認証情報を削除する。
 * 取り消しの通信に失敗しても、保管した認証情報は削除する。
 */
const removeUnneededCredentials = async (
    env: ScheduleEnv,
    now: number,
    fetchImpl: typeof fetch,
): Promise<void> => {
    for (const did of await listUnneededCredentials(env.DB, MAX_REVOCATIONS)) {
        try {
            const stored = await loadCredential(
                env.DB,
                env.SCHEDULE_ENC_KEY,
                did,
            )
            const credential = stored && parseCredential(stored.token)
            if (credential) {
                await revokeCredential(env, credential, now, fetchImpl)
            }
        } catch {
            console.error("runHousekeeping: revoke failed")
        }
        await deleteCredential(env.DB, did)
    }
}

/**
 * 終了した予約と不要になった認証情報を削除する（1日1回）。
 * 1件の失敗で止めず、失敗は記録だけする。
 */
export const runHousekeeping = async (
    env: ScheduleEnv,
    now: number,
    fetchImpl: typeof fetch = fetch,
): Promise<void> => {
    try {
        const purged = await purgeFinished(
            env.DB,
            now,
            FINISHED_RETENTION_SECONDS,
        )
        for (const row of purged) {
            await removeImages(
                env.SCHEDULE_IMAGES,
                parseKeys(row.imageKeys),
            ).catch(() => {})
        }
        await removeUnneededCredentials(env, now, fetchImpl)
        await purgeOAuthStates(env.DB, now)
    } catch {
        console.error("runHousekeeping: purge failed")
    }
}
