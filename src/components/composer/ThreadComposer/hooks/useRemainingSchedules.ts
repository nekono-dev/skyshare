/**
 * 予約投稿を切っていても、待機中の予約が残っているかを調べる。残っている間は、一覧と取り消しを出す。
 *
 * - 予約投稿を一度も使っていない人は、以前の方式の予約だけを調べ、Chronosky には問い合わせない。
 */
import { useEffect, useState } from "react"
import { listSchedules } from "@/client/openapi/client"
import { hasCreatorSetting } from "@/lib/settings/creatorModeSettings"

/**
 * Input:
 * - `active`: 調べるか（予約投稿がオンのときとゲスト表示では偽）
 * - `listOpen`: 下書きの画面が開いているか。開くたびに調べ直す
 *
 * Output:
 * - `remaining`: 待機中か投稿中の予約が残っているか
 * - `legacyOnly`: 以前の方式の予約だけを調べるか
 */
export const useRemainingSchedules = (
    active: boolean,
    listOpen: boolean,
): { remaining: boolean; legacyOnly: boolean } => {
    const [state, setState] = useState({ remaining: false, legacyOnly: true })
    useEffect(() => {
        if (!active) return
        const legacyOnly = !hasCreatorSetting("scheduleEnabled")
        // 一度も使っていない人には、投稿フォームを開くだけでは問い合わせない
        if (legacyOnly && !listOpen) return
        let cancelled = false
        void (async () => {
            try {
                const res = await listSchedules(
                    legacyOnly ? { source: "legacy" } : undefined,
                )
                if (cancelled || res.status !== 200) return
                setState({
                    // Chronosky に接続できず確かめられないときは、残っているものとして扱う
                    remaining:
                        res.data.connection === "unavailable" ||
                        res.data.items.some(item => item.status !== "failed"),
                    legacyOnly,
                })
            } catch {
                // 分からないときは、前の結果のままにする
            }
        })()
        return () => {
            cancelled = true
        }
    }, [active, listOpen])
    return { ...state, remaining: active && state.remaining }
}
