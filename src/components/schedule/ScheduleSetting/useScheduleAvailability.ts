/**
 * 予約投稿の設定と、Chronosky との接続の状態を取得する React フック。
 *
 * - 予約投稿を有効にしていない利用者とゲスト表示では、通信しない。
 * - 取得の失敗は接続なし（`connection` が null）として扱う。
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { getScheduleConnection } from "@/client/openapi/client"
import type { GetScheduleConnection200 } from "@/client/openapi/model"
import { readScheduleEnabledSetting } from "@/lib/settings/scheduleSettings"

export const SCHEDULE_CHANGE_EVENT = "skyshare:schedule-change"

/** 予約投稿の設定や権限が変わったことを、同じページの部品へ知らせる。 */
export const notifyScheduleChange = (): void => {
    if (typeof window === "undefined") return
    window.dispatchEvent(new CustomEvent(SCHEDULE_CHANGE_EVENT))
}

/** Chronosky が受け付ける、現在から予約日時までの最短の秒数 */
const MIN_LEAD_SECONDS = 5 * 60

export type ScheduleLimits = {
    minLeadSeconds: number
    maxLeadSeconds: number
    maxPending: number
    maxMonthly: number
    maxThreadPosts: number
}

/**
 * Input: `active`（偽（ゲスト表示）のときは何もしない）
 *
 * Output:
 * - `enabled`: 設定で有効にしているか
 * - `connection`: 接続の状態。取得前と取得の失敗は null
 * - `limits`: 予約できるときの制限値。予約できなければ null
 * - `reload`: 設定と接続の状態を取り直す（予約の UI を開くときに呼ぶ）
 */
export const useScheduleAvailability = (
    active: boolean,
): {
    enabled: boolean
    connection: GetScheduleConnection200 | null
    limits: ScheduleLimits | null
    reload: () => void
} => {
    const [enabled, setEnabled] = useState(false)
    const [connection, setConnection] =
        useState<GetScheduleConnection200 | null>(null)
    // 古い応答で新しい結果を上書きしないための通し番号
    const requestRef = useRef(0)

    const reload = useCallback(() => {
        const id = ++requestRef.current
        const next = active && readScheduleEnabledSetting()
        setEnabled(next)
        if (!next) {
            setConnection(null)
            return
        }
        void (async () => {
            let result: GetScheduleConnection200 | null = null
            try {
                const res = await getScheduleConnection()
                if (res.status === 200) result = res.data
            } catch {
                // 接続なしとして扱う
            }
            if (id === requestRef.current) setConnection(result)
        })()
    }, [active])

    useEffect(() => {
        reload()
        window.addEventListener(SCHEDULE_CHANGE_EVENT, reload)
        return () => {
            requestRef.current += 1
            window.removeEventListener(SCHEDULE_CHANGE_EVENT, reload)
        }
    }, [reload])

    const plan = connection?.state === "ready" ? connection.limits : undefined
    return {
        enabled,
        connection,
        limits: plan
            ? {
                  minLeadSeconds: MIN_LEAD_SECONDS,
                  maxLeadSeconds: plan.maxScheduleDays * 24 * 60 * 60,
                  maxPending: plan.maxPending,
                  maxMonthly: plan.maxMonthly,
                  maxThreadPosts: plan.maxThreadPosts,
              }
            : null,
        reload,
    }
}
