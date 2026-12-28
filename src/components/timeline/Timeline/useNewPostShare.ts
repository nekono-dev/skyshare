/**
 * 投稿の直後に選ぶ共有先を、一覧に出た新しい投稿で開くか、ダイアログで開くかを決める。
 *
 * - 一覧の取り直しが終わるのを待ち、新しい投稿が載っていればそこで開く。
 * - 一覧を使えない・まだ載っていない・取り直しが終わらないときは、共有できないまま終わらないようダイアログにする。
 */
import { useEffect, useRef, useState } from "react"
import type { IntentShareRequest } from "@/components/share/IntentShareDialog"
import type { ThreadGroup } from "@/lib/timeline/posts"

/** 一覧の取り直しを待つ上限（ミリ秒） */
const WAIT_LIMIT_MS = 10_000

type Share = { request: IntentShareRequest; postUri: string }

type Params = {
    items: ThreadGroup[]
    loading: boolean
    /** 一覧が見えているか（隠す設定・検索中は偽） */
    isListVisible: boolean
}

export const useNewPostShare = ({ items, loading, isListVisible }: Params) => {
    const [dialogRequest, setDialogRequest] =
        useState<IntentShareRequest | null>(null)
    const [waiting, setWaiting] = useState<Share | null>(null)
    const [inList, setInList] = useState<Share | null>(null)
    // 投稿の時点では、取り直しがまだ始まっていない。始まったのを見てから終わりを待つ
    const hasStartedRef = useRef(false)

    useEffect(() => {
        if (!waiting) return
        if (loading) {
            hasStartedRef.current = true
            return
        }
        if (!hasStartedRef.current) return
        setWaiting(null)
        const isListed = items.some(
            group => group.rootPost.uri === waiting.postUri,
        )
        if (isListVisible && isListed) setInList(waiting)
        else setDialogRequest(waiting.request)
    }, [waiting, loading, items, isListVisible])

    useEffect(() => {
        if (!waiting) return
        const timer = window.setTimeout(() => {
            setWaiting(null)
            setDialogRequest(waiting.request)
        }, WAIT_LIMIT_MS)
        return () => window.clearTimeout(timer)
    }, [waiting])

    return {
        dialogRequest,
        closeDialog: () => setDialogRequest(null),
        /** 一覧の中で共有先を開いている投稿 */
        inList,
        closeInList: () => setInList(null),
        requestShare: (request: IntentShareRequest, postUri: string) => {
            setInList(null)
            if (!isListVisible) {
                setDialogRequest(request)
                return
            }
            hasStartedRef.current = false
            setWaiting({ request, postUri })
        },
    }
}
