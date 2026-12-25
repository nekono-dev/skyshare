/**
 * 投稿一覧 API の `rkeys` 指定が、自分の投稿だけを引き、不正な値を拒むことを検証する。
 */
import { describe, expect, it, vi } from "vitest"
import { GET } from "@/pages/v2/entries"
import { TEST_DID, TEST_HANDLE } from "../../fixtures/identities"

const getPosts = vi.fn(async ({ uris }: { uris: string[] }) => ({
    data: {
        // 2 件目は削除済みとして返さない
        posts: uris.slice(0, 1).map(uri => ({
            uri,
            cid: "cid",
            indexedAt: "2026-01-01T00:00:00.000Z",
            author: { did: TEST_DID, handle: TEST_HANDLE },
            replyCount: 0,
            record: { text: "本文" },
        })),
    },
}))
const agent = {
    getPosts,
    com: {
        atproto: {
            repo: { listRecords: async () => ({ data: { records: [] } }) },
        },
    },
}
const get = (rkeys: string) =>
    GET({
        request: new Request(
            `https://skyshare.test/v2/entries/?${new URLSearchParams({ rkeys })}`,
        ),
        locals: { agent, session: { did: TEST_DID } },
    } as never)

describe("GET /v2/entries の rkeys", () => {
    it("自分のリポジトリの投稿を引き、取得できたスレッドだけを返す", async () => {
        const res = await get("aaa,bbb")
        expect(res.status).toBe(200)
        const body = (await res.json()) as {
            threads: { rootPost: { uri: string } }[]
        }
        expect(getPosts).toHaveBeenCalledWith({
            uris: ["aaa", "bbb"].map(
                rkey => `at://${TEST_DID}/app.bsky.feed.post/${rkey}`,
            ),
        })
        expect(body.threads.map(thread => thread.rootPost.uri)).toEqual([
            `at://${TEST_DID}/app.bsky.feed.post/aaa`,
        ])
    })

    it.each([
        ["空", ""],
        ["不正な文字", "aaa,b/c"],
        ["26件", Array.from({ length: 26 }, (_, i) => `r${i}`).join(",")],
    ])("%s は 400 にする", async (_name, rkeys) => {
        expect((await get(rkeys)).status).toBe(400)
    })
})
