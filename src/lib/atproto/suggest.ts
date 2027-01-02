/**
 * 公開 AppView から、メンションとハッシュタグの候補を取得する。
 *
 * - 失敗時は例外を投げず空配列を返す。`AbortError` だけは例外のまま投げ直す。
 * - ハッシュタグの候補は、投稿の検索で見つかった投稿のタグから集める。トレンド（`getTrendingTopics`）は、
 *   タグではなく見出しの文を返すため使わない。
 */
import { AppBskyFeedPost, AppBskyRichtextFacet } from "@atproto/api"
import { publicAtpAgent } from "./publicAgent"

export type MentionSuggestion = {
    did: string
    handle: string
    displayName?: string
    avatarUrl?: string
}

const MENTION_SUGGEST_LIMIT = 5
const SUGGEST_TIMEOUT_MS = 5000

/** 呼び出し元の中断信号（あれば）とタイムアウトのどちらか早い方で中断する信号を作る。 */
const withTimeout = (signal?: AbortSignal): AbortSignal => {
    const timeout = AbortSignal.timeout(SUGGEST_TIMEOUT_MS)
    return signal ? AbortSignal.any([signal, timeout]) : timeout
}

/**
 * `app.bsky.actor.searchActorsTypeahead` で、プレフィックスに一致するアカウントを取得する。
 *
 * Input:
 * - `query`: 検索プレフィックス（"@"は含まない）。空文字なら通信せず空配列を返す
 * - `opts.signal`: 呼び出し元の中断信号。5 秒（`SUGGEST_TIMEOUT_MS`）のタイムアウトも常に適用する
 *
 * Output:
 * - 一致したアカウントの配列（最大 `MENTION_SUGGEST_LIMIT` 件）。失敗時は空配列
 *
 * 例:
 * - 入力: `("alice")`
 * - 出力: `[{ did: "did:plc:...", handle: "alice.bsky.social", displayName: "Alice", avatarUrl: "https://..." }]`
 */
export const searchMentionSuggestions = async (
    query: string,
    opts?: { signal?: AbortSignal },
): Promise<MentionSuggestion[]> => {
    if (!query) return []

    try {
        const res = await publicAtpAgent.app.bsky.actor.searchActorsTypeahead(
            { q: query, limit: MENTION_SUGGEST_LIMIT },
            { signal: withTimeout(opts?.signal) },
        )
        return res.data.actors.map(actor => ({
            did: actor.did,
            handle: actor.handle,
            displayName: actor.displayName,
            avatarUrl: actor.avatar,
        }))
    } catch (err) {
        if ((err as Error)?.name === "AbortError") throw err
        console.warn("suggest.ts: failed to search mention suggestions", err)
        return []
    }
}

export type TagSuggestion = { tag: string }

const TAG_SEARCH_POST_LIMIT = 50

/**
 * 投稿の検索（`app.bsky.feed.searchPosts`）で、入力中のタグが付いた投稿に使われているタグを集める。
 *
 * - Bluesky にはタグを前方一致で探す API が無いため、投稿に付いたタグのうち前方が一致するものを使う。
 *   言葉の途中までの入力では、その文字どおりのタグが付いた投稿しか見つからず、候補は少なくなる。
 * - 大文字と小文字だけが違うタグは 1 つにまとめ、最も多く使われている書き方を残す。
 *
 * Input:
 * - `prefix`: 入力中のタグ（"#"は含まない）。空文字なら通信せず空配列を返す
 * - `opts.signal`: 呼び出し元の中断信号。5 秒（`SUGGEST_TIMEOUT_MS`）のタイムアウトも常に適用する
 *
 * Output:
 * - 前方が一致するタグ。入力と同じタグを先頭に置き、残りは多く使われている順。失敗時は空配列
 *
 * 例:
 * - 入力: `("猫")`
 * - 出力: `[{ tag: "猫" }, { tag: "猫のいる暮らし" }]`
 */
export const searchTagSuggestions = async (
    prefix: string,
    opts?: { signal?: AbortSignal },
): Promise<TagSuggestion[]> => {
    if (!prefix) return []

    try {
        const res = await publicAtpAgent.app.bsky.feed.searchPosts(
            { q: `#${prefix}`, limit: TAG_SEARCH_POST_LIMIT },
            { signal: withTimeout(opts?.signal) },
        )
        const lowerPrefix = prefix.toLowerCase()
        const counts = new Map<string, number>()
        for (const post of res.data.posts)
            for (const tag of extractPostTags(post.record))
                if (tag.toLowerCase().startsWith(lowerPrefix))
                    counts.set(tag, (counts.get(tag) ?? 0) + 1)

        const seen = new Set<string>()
        const tags = [...counts]
            .sort(([, a], [, b]) => b - a)
            .map(([tag]) => tag)
            .filter(tag => {
                const key = tag.toLowerCase()
                if (seen.has(key)) return false
                seen.add(key)
                return true
            })
        const isExact = (tag: string) => tag.toLowerCase() === lowerPrefix
        return [
            ...tags.filter(isExact),
            ...tags.filter(tag => !isExact(tag)),
        ].map(tag => ({ tag }))
    } catch (err) {
        if ((err as Error)?.name === "AbortError") throw err
        console.warn("suggest.ts: failed to search tag suggestions", err)
        return []
    }
}

/** 投稿 1 件に付いたタグ（本文中のタグと、本文の外のタグ）を重複なく取り出す。投稿として読めなければ空配列。 */
const extractPostTags = (record: unknown): string[] => {
    if (!AppBskyFeedPost.isRecord(record)) return []
    const { facets, tags } = record as AppBskyFeedPost.Record
    const inText = (facets ?? [])
        .flatMap(facet => facet.features)
        .filter(feature => AppBskyRichtextFacet.isTag(feature))
        .map(feature => (feature as AppBskyRichtextFacet.Tag).tag)
    return [...new Set([...inText, ...(tags ?? [])])]
}
