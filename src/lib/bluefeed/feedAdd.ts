/**
 * 投稿した後に、投稿を bluefeed のフィードへ加え、結果をトーストで知らせる。
 *
 * - 投稿の直後は bluefeed が投稿を見つけられないことがあるため、間を空けて試し直す。
 * - 失敗しても投稿は成功のまま。利用者が試し直すか閉じるまで、失敗の知らせを残す。
 */
import { addPostToBluefeed } from "@/client/openapi/client"
import { showToast } from "@/lib/platform/toast"
import type { BluefeedFailure, Feed } from "./client"

/** 投稿が見つからないときに、試し直すまでの間（ミリ秒） */
const RETRY_DELAYS_MS = [2_000, 4_000, 8_000]

const request = async (
    feed: Feed,
    postUri: string,
): Promise<"added" | BluefeedFailure> => {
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
    let result = await request(feed, postUri)
    for (const delay of RETRY_DELAYS_MS) {
        if (result !== "postNotFound") break
        await new Promise(resolve => setTimeout(resolve, delay))
        result = await request(feed, postUri)
    }
    const { name } = feed
    if (result === "added") {
        showToast("success", {
            format: ({ t }) => t("bluefeed.added", { name }),
        })
        return
    }
    const permission = result === "permissionRequired"
    showToast(
        "error",
        {
            format: ({ t }) =>
                permission
                    ? t("bluefeed.addFailed.permission")
                    : t("bluefeed.addFailed", { name }),
        },
        permission
            ? {
                  label: "bluefeed.reauthorize.link",
                  run: () => window.location.assign("/accounts/"),
              }
            : {
                  label: "bluefeed.retry",
                  run: () => void addToFeed(feed, postUri),
              },
    )
}
