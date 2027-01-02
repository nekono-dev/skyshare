/**
 * 投稿した後に、投稿を bluefeed のフィードへ加え、結果を画面へ知らせる。
 *
 * - 投稿すると画面が閉じることがあるため、投稿フォームの外（このモジュール）で続ける。
 * - 投稿の直後は bluefeed が投稿を見つけられないことがあるため、間を空けて試し直す。
 * - 失敗しても投稿は成功のまま。利用者が試し直すか閉じるまで、失敗の知らせを残す。
 */
import { addPostToBluefeed } from "@/client/openapi/client"
import type { Feed } from "./client"

export type FeedAddFailure =
    "permissionRequired" | "feedNotFound" | "postNotFound" | "unavailable"

export type FeedAdd = {
    /** 加える投稿の AT URI */
    postUri: string
    feed: Feed
    status: "adding" | "added" | "failed"
    /** `failed` の理由 */
    reason?: FeedAddFailure
}

/** 投稿が見つからないときに、試し直すまでの間（ミリ秒） */
const RETRY_DELAYS_MS = [2_000, 4_000, 8_000]
/** 成功の知らせを出しておく長さ（ミリ秒） */
const ADDED_SHOWN_MS = 5_000

let adds: readonly FeedAdd[] = []
const listeners = new Set<() => void>()

const publish = (next: readonly FeedAdd[]): void => {
    adds = next
    listeners.forEach(listener => listener())
}

export const getFeedAdds = (): readonly FeedAdd[] => adds

export const subscribeFeedAdds = (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

/** 知らせを消す */
export const dismissFeedAdd = (postUri: string): void =>
    publish(adds.filter(add => add.postUri !== postUri))

const request = async (
    feed: Feed,
    postUri: string,
): Promise<"added" | FeedAddFailure> => {
    try {
        const res = await addPostToBluefeed({ rkey: feed.rkey, postUri })
        if (res.status === 200) return res.data.result
        return res.status === 401 ? "permissionRequired" : "unavailable"
    } catch {
        return "unavailable"
    }
}

/** 投稿をフィードへ加える。失敗した後に試し直すときも、同じ関数を呼ぶ */
export const addToFeed = async (feed: Feed, postUri: string): Promise<void> => {
    const show = (state: Pick<FeedAdd, "status" | "reason">) =>
        publish([
            ...adds.filter(add => add.postUri !== postUri),
            { postUri, feed, ...state },
        ])
    show({ status: "adding" })
    let result = await request(feed, postUri)
    for (const delay of RETRY_DELAYS_MS) {
        if (result !== "postNotFound") break
        await new Promise(resolve => setTimeout(resolve, delay))
        result = await request(feed, postUri)
    }
    if (result !== "added") return show({ status: "failed", reason: result })
    show({ status: "added" })
    setTimeout(() => dismissFeedAdd(postUri), ADDED_SHOWN_MS)
}
