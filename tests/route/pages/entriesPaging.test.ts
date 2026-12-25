/**
 * 投稿一覧 API のページ送りが、リポストの混ざる一覧で自分の投稿を欠落させないことを検証する。
 */
import { describe, expect, it } from "vitest"
import { GET } from "@/pages/v2/entries"
import { TEST_DID, TEST_HANDLE } from "../../fixtures/identities"

const PAGE = 50
const OWN_PER_PAGE = 30
const TOTAL = 200

/** 50 件ごとに自分の投稿が 30 件、残りがリポストの一覧 */
const feed = Array.from({ length: TOTAL }, (_, i) => {
    const did =
        i % PAGE < OWN_PER_PAGE ? TEST_DID : "did:plc:testfixturebob00000000000"
    return {
        post: {
            uri: `at://${did}/app.bsky.feed.post/p${i}`,
            cid: `cid${i}`,
            indexedAt: new Date(1_700_000_000_000 - i * 1000).toISOString(),
            author: { did, handle: TEST_HANDLE },
            replyCount: 0,
            record: { text: `本文${i}` },
        },
    }
})

const agent = {
    getAuthorFeed: async (params: { limit: number; cursor?: string }) => {
        const start = Number(params.cursor ?? 0)
        const end = start + params.limit
        return {
            data: {
                feed: feed.slice(start, end),
                cursor: end < TOTAL ? String(end) : undefined,
            },
        }
    },
    com: {
        atproto: {
            repo: { listRecords: async () => ({ data: { records: [] } }) },
        },
    },
}

describe("GET /v2/entries のページ送り", () => {
    it("最後まで読むと、自分の投稿がすべて 1 回ずつ返る", async () => {
        const uris: string[] = []
        let cursor: string | undefined
        do {
            const query = new URLSearchParams({ limit: String(PAGE) })
            if (cursor) query.set("cursor", cursor)
            const res = await GET({
                request: new Request(
                    `https://skyshare.test/v2/entries/?${query}`,
                ),
                locals: { agent, session: { did: TEST_DID } },
            } as never)
            expect(res.status).toBe(200)
            const body = (await res.json()) as {
                cursor?: string
                threads: { rootPost: { uri: string } }[]
            }
            uris.push(...body.threads.map(thread => thread.rootPost.uri))
            cursor = body.cursor
        } while (cursor)

        expect(uris).toEqual(
            feed
                .filter(item => item.post.author.did === TEST_DID)
                .map(item => item.post.uri),
        )
    })
})
