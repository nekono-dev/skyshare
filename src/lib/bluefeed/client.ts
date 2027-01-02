/**
 * bluefeed の API を、利用者本人の証明を付けて呼ぶ。
 *
 * - 証明は、利用者の PDS に呼び出しごとに発行してもらい、保持しない。渡すのは証明だけで、ログインの情報は渡さない。
 * - 失敗は例外にせず、分類と識別子で返す。
 * - 証明と応答の本文はログに出さない。
 */
import type { Agent } from "@atproto/api"
import { BLUEFEED_DID, BLUEFEED_ORIGIN } from "./service"

/** 証明の発行に使うエージェント（OAuth とアプリパスワードのどちらでもよい） */
export type BluefeedAgent = Pick<Agent, "com">

export type Feed = {
    /** フィードを指す識別子 */
    rkey: string
    name: string
}

/**
 * - `permissionRequired`: 証明を発行する権限がなく、ログインし直しが要る
 * - `feedNotFound`: 自分のフィードに見つからない（削除した・ほかのアカウントのもの）
 * - `postNotFound`: 投稿が見つからない（投稿の直後は、まだ見つからないことがある）
 * - `unavailable`: 上のどれとも判断できない失敗
 */
export type BluefeedFailure =
    "permissionRequired" | "feedNotFound" | "postNotFound" | "unavailable"

export type BluefeedResult<T> =
    | { ok: true; value: T }
    /** `code` は失敗の識別子（問い合わせの手がかり） */
    | { ok: false; reason: BluefeedFailure; code: string }

const TIMEOUT_MS = 10_000

/** 識別子として返してよい、短い英数字だけを残す */
const codeOf = (value: unknown): string =>
    typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : "Unknown"

const reasonOf = (code: string): BluefeedFailure => {
    switch (code) {
        case "FeedNotFound":
            return "feedNotFound"
        case "PostsNotFound":
            return "postNotFound"
        default:
            return "unavailable"
    }
}

/** 発行の失敗が、権限の不足によるものか */
const isPermissionError = (error: unknown): boolean => {
    const { status, error: code } = error as {
        status?: unknown
        error?: unknown
    }
    return (
        status === 403 ||
        code === "ScopeMissingError" ||
        code === "InsufficientScope"
    )
}

const call = async (
    agent: BluefeedAgent,
    name: string,
    body?: unknown,
): Promise<BluefeedResult<unknown>> => {
    const lxm = `app.bluefeed.feed.${name}`
    let token: string
    try {
        const proof = await agent.com.atproto.server.getServiceAuth({
            aud: BLUEFEED_DID,
            lxm,
        })
        token = proof.data.token
    } catch (error) {
        const code = codeOf((error as { error?: unknown }).error)
        console.warn(`bluefeed ${name}: proof ${code}`)
        return {
            ok: false,
            reason: isPermissionError(error)
                ? "permissionRequired"
                : "unavailable",
            code,
        }
    }
    try {
        const res = await fetch(`${BLUEFEED_ORIGIN}/xrpc/${lxm}`, {
            method: body === undefined ? "GET" : "POST",
            headers: {
                authorization: `Bearer ${token}`,
                ...(body === undefined
                    ? {}
                    : { "content-type": "application/json" }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        const json = (await res.json().catch(() => null)) as {
            error?: unknown
        } | null
        if (res.ok && json) return { ok: true, value: json }
        const code = codeOf(json?.error)
        console.warn(`bluefeed ${name}: ${res.status} ${code}`)
        return { ok: false, reason: reasonOf(code), code }
    } catch {
        console.warn(`bluefeed ${name}: no response`)
        return { ok: false, reason: "unavailable", code: "Unreachable" }
    }
}

/**
 * 自分が作者のフィードを、更新の新しい順に取得する。
 *
 * 例: → `{ ok: true, value: [{ rkey: "1a2d1ac8d8afcfa", name: "風景の絵" }] }`
 */
export const listFeeds = async (
    agent: BluefeedAgent,
): Promise<BluefeedResult<Feed[]>> => {
    const result = await call(agent, "listFeeds")
    if (!result.ok) return result
    const { feeds } = result.value as { feeds?: unknown }
    if (!Array.isArray(feeds))
        return { ok: false, reason: "unavailable", code: "InvalidResponse" }
    return {
        ok: true,
        value: feeds.flatMap((feed: Partial<Feed> | null) =>
            typeof feed?.rkey === "string" && typeof feed.name === "string"
                ? [{ rkey: feed.rkey, name: feed.name }]
                : [],
        ),
    }
}

/**
 * 投稿を、自分のフィードの先頭に加える。すでに入っている投稿は、加えたものとして扱う。
 *
 * Input: `rkey` フィードの識別子 / `postUri` 投稿の AT URI（DID を使う形）
 */
export const addPostToFeed = async (
    agent: BluefeedAgent,
    rkey: string,
    postUri: string,
): Promise<BluefeedResult<null>> => {
    const result = await call(agent, "addPosts", { rkey, postURIs: [postUri] })
    if (!result.ok) return result
    const { added, duplicates } = result.value as Record<string, unknown>
    const included = [added, duplicates].some(
        list => Array.isArray(list) && list.length > 0,
    )
    return included
        ? { ok: true, value: null }
        : { ok: false, reason: "postNotFound", code: "NotAdded" }
}
