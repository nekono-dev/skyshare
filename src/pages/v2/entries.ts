/**
 * Skyshare v2 entries API。自分の Bluesky 投稿一覧（`app.bsky.feed.getAuthorFeed`）を、紐づく `dev.nekono.skyshare.entry` と embed し、バックエンドでスレッド構造化（`buildTimelineThreads`）した post 中心のタイムライン一覧を返す。Timeline コンポーネントが利用する。
 *
 * - entry は `source.uri` で突き合わせ、表示する投稿の日時の範囲だけを新しい順に取得する。
 * - skyshare entry 自体の一覧・作成・削除は `/v2/entry`・`/v2/entries/skyshare` を参照。
 * - Cloudflare Workers 環境で動作するため、Node.js 固有 API は使用しない。
 */
import type { APIRoute } from "astro"

import { Agent, AppBskyFeedDefs } from "@atproto/api"
import { resolveXrpcStatus } from "@/lib/api/response"
import { errorResponseFromStatus } from "@/util/http"
import { parseLimit } from "@/util/http"
import { ENTRY_COLLECTION } from "@/lib/atproto/nsid"
import { groupTimelineEntriesBySourceUri } from "@/lib/timeline/posts"
import {
    attachSkyshareEntries,
    buildTimelineThreads,
    resolveEntryRangeStartMs,
} from "@/lib/timeline/timelineThreads"
import { listRecordsSince } from "@/lib/atproto/repo"
import { MAX_RKEYS } from "@/lib/api/schema/v2/entries/get"

/**
 * 1 リクエストあたりに getAuthorFeed をページングして良い最大回数。
 *
 * 趣旨:
 * - リポストなど自分以外が author の投稿を除外すると 1 ページあたりの件数が
 *   目減りするため、limit 分を満たすまで複数ページ取得する必要がある。
 * - 上限を設けないと、自分の投稿が少ないアカウントで無限にページング
 *   し続けてしまうため、上限に達した時点で取得できた分のみ返す。
 */
const MAX_AUTHOR_FEED_PAGES = 5

/**
 * `getAuthorFeed` を自分の投稿のみに絞り込んだ上で limit 件以上になるまで取得する。
 *
 * 処理の趣旨:
 * - `getAuthorFeed` はリポストを含みうるが、リポストの `post.author` は
 *   リポスト元の投稿者であり session の DID とは一致しない。
 * - atproto の `app.bsky.feed.defs#postView.author.did` を正とみなし、
 *   これが session の DID と一致する投稿のみを「自分の投稿」として残す。
 * - フィルタにより 1 ページの件数が limit を下回った場合は、cursor を
 *   辿って追加ページを取得し、limit 件以上（または取得可能な全件）になるまで補充する。
 * - 補充で limit を超えた分も返す。
 *
 * Input:
 * - `agent`: 認証済み Agent
 * - `did`: session の DID（自分自身）
 * - `limit`: 呼び出し元が要求する件数
 * - `cursor`: ページング開始位置（未指定可）
 *
 * Output:
 * - `feed`: 自分の投稿のみで構成された FeedViewPost 配列（limit 件を超えることがある）
 * - `cursor`: 次ページ用 cursor（存在する場合のみ）
 */
const fetchOwnAuthorFeed = async (
    agent: Agent,
    did: string,
    limit: number,
    cursor: string | undefined,
): Promise<{ feed: AppBskyFeedDefs.FeedViewPost[]; cursor?: string }> => {
    const collected: AppBskyFeedDefs.FeedViewPost[] = []
    let nextCursor = cursor

    for (let page = 0; page < MAX_AUTHOR_FEED_PAGES; page++) {
        const res = await agent
            .getAuthorFeed({
                actor: did,
                limit,
                cursor: nextCursor,
            })
            .then(res => res.data)

        collected.push(
            ...(res.feed ?? []).filter(item => item.post.author.did === did),
        )
        nextCursor = res.cursor

        if (collected.length >= limit || !nextCursor) {
            break
        }
    }

    return {
        // cursor は最後に読んだページの続きを指すため、limit を超えた分を切り捨てると二度と返せない
        feed: collected,
        cursor: nextCursor,
    }
}

/** レコードキーとして使える文字列（atproto の record-key の規則） */
const RKEY_PATTERN = /^[A-Za-z0-9._~:-]{1,512}$/

/**
 * `rkeys` クエリを検証する。
 *
 * Input:
 * - `value`: カンマ区切りの rkey
 *
 * Output:
 * - rkey の配列。空・件数超過・不正な文字を含む場合は `null`
 */
const parseRkeys = (value: string): string[] | null => {
    const rkeys = [...new Set(value.split(","))]
    return rkeys.length <= MAX_RKEYS &&
        rkeys.every(rkey => RKEY_PATTERN.test(rkey))
        ? rkeys
        : null
}

/**
 * 指定した自分の投稿を、`buildTimelineThreads` に渡せる一覧の形で取得する。
 * 削除済みなどで取得できない投稿は、結果に含まれない。
 */
const fetchOwnPosts = async (
    agent: Agent,
    did: string,
    rkeys: string[],
): Promise<{ feed: AppBskyFeedDefs.FeedViewPost[]; cursor?: string }> => {
    const res = await agent.getPosts({
        uris: rkeys.map(rkey => `at://${did}/app.bsky.feed.post/${rkey}`),
    })
    return { feed: res.data.posts.map(post => ({ post })) }
}

/**
 * GET /v2/entries — 自分の Bluesky 投稿一覧を、スレッド構造化して取得する。
 *
 * Input:
 * - Cookie に `atp_session`
 * - Query に `limit` / `cursor`（任意）、または `rkeys`（スレッドの起点を指定して取得する）
 *
 * Output:
 * - `threads`: スレッドグループ一覧（`buildTimelineThreads`が確定させる、
 *   `{ rootPost, replies }`の配列）。該当する`rootPost`には `skyshareEntry` を付与する。
 * - `cursor`: 次ページ用 cursor（存在する場合のみ）
 */
export const GET: APIRoute = async ({ request, locals }) => {
    try {
        const url = new URL(request.url)
        const rawLimit = parseLimit(url.searchParams.get("limit"))
        if (rawLimit === null) {
            return errorResponseFromStatus(400)
        }

        const limit = rawLimit ?? 20
        const cursor = url.searchParams.get("cursor") ?? undefined

        const rawRkeys = url.searchParams.get("rkeys")
        const rkeys = rawRkeys === null ? undefined : parseRkeys(rawRkeys)
        if (rkeys === null) {
            return errorResponseFromStatus(400)
        }

        const { agent, session } = locals
        if (!agent || !session) {
            return errorResponseFromStatus(401)
        }

        const feedRes = rkeys
            ? await fetchOwnPosts(agent, session.did, rkeys)
            : await fetchOwnAuthorFeed(agent, session.did, limit, cursor)
        const builtThreads = await buildTimelineThreads(
            agent,
            session.did,
            feedRes.feed,
        )

        // entryは表示する投稿の日時の範囲だけ取得する（保存済みの総数に依存させない）
        const entryRangeStartMs = resolveEntryRangeStartMs(builtThreads)
        const rawEntries =
            entryRangeStartMs === undefined
                ? []
                : await listRecordsSince(
                      agent,
                      { repo: session.did, collection: ENTRY_COLLECTION },
                      entryRangeStartMs,
                  )
        const threads = attachSkyshareEntries(
            builtThreads,
            groupTimelineEntriesBySourceUri(rawEntries),
        )

        return new Response(
            JSON.stringify({
                cursor: feedRes.cursor,
                threads,
            }),
            {
                status: 200,
                headers: { "Content-Type": "application/json" },
            },
        )
    } catch (error) {
        console.error("entries.ts GET failed", error)
        return errorResponseFromStatus(resolveXrpcStatus(error))
    }
}
