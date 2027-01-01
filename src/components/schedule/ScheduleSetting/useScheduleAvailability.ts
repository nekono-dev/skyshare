/**
 * Chronosky との接続の状態を取得する React フック。
 *
 * - 予約投稿を使わない間（`active` が偽）は、通信しない。
 * - 取得の失敗は接続なし（`connection` が null）として扱う。
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { getScheduleConnection } from "@/client/openapi/client"
import type { GetScheduleConnection200 } from "@/client/openapi/model"

export const SCHEDULE_CHANGE_EVENT = "skyshare:schedule-change"

/** Chronosky を使う権限が変わったことを、同じページの部品へ知らせる。 */
export const notifyScheduleChange = (): void => {
    if (typeof window === "undefined") return
    window.dispatchEvent(new CustomEvent(SCHEDULE_CHANGE_EVENT))
}

/** Chronosky が受け付ける、現在から予約日時までの最短の秒数 */
const MIN_LEAD_SECONDS = 5 * 60

export type ScheduleLimits = {
    minLeadSeconds: number
    maxLeadSeconds: number
    /** 無制限なら Infinity */
    maxThreadPosts: number
    /** 予約の実行に要る認可の状態。分からなければ undefined */
    authorization: GetScheduleConnection200["authorization"]
}

/**
 * Input: `active`: 予約投稿を使うか
 *
 * Output:
 * - `limits`: 予約できるときの制限値。予約できなければ null
 * - `slots`: 待機中と 30 日間の件数と上限。分からなければ null
 * - `needsSetup`: Chronosky の登録や権限が足りず、案内が要るか
 * - `reload`: 接続の状態を取り直す（予約の UI を開くときに呼ぶ）
 */
export const useScheduleAvailability = (
    active: boolean,
): {
    limits: ScheduleLimits | null
    slots: Record<
        "pending" | "monthly",
        { used: number; max: number | null }
    > | null
    needsSetup: boolean
    reload: () => void
} => {
    const [connection, setConnection] =
        useState<GetScheduleConnection200 | null>(null)
    // 古い応答で新しい結果を上書きしないための通し番号
    const requestRef = useRef(0)

    const reload = useCallback(() => {
        const id = ++requestRef.current
        if (!active) {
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
    const usage = connection?.usage
    return {
        slots:
            plan && usage
                ? {
                      pending: { used: usage.pending, max: plan.maxPending },
                      monthly: { used: usage.monthly, max: plan.maxMonthly },
                  }
                : null,
        needsSetup: connection !== null && connection.state !== "ready",
        limits: plan
            ? {
                  minLeadSeconds: MIN_LEAD_SECONDS,
                  maxLeadSeconds: plan.maxScheduleDays * 24 * 60 * 60,
                  maxThreadPosts: plan.maxThreadPosts ?? Infinity,
                  authorization: connection?.authorization,
              }
            : null,
        reload,
    }
}
