/**
 * 投稿一覧の投稿に、外部リンクのカードが入ることを確かめる。
 */
import { describe, expect, it } from "vitest"
import { normalizeTimelinePost } from "@/lib/timeline/posts"

const feedItem = (embed?: unknown) => ({
    post: {
        uri: "at://did:plc:abc/app.bsky.feed.post/3k",
        cid: "bafy",
        indexedAt: "2026-01-01T00:00:00.000Z",
        author: { did: "did:plc:abc", handle: "a.example.com" },
        record: { text: "" },
        embed,
    },
})

describe("normalizeTimelinePost のリンクカード", () => {
    it("本文のない投稿でも、リンクカードを取り出す", () => {
        const post = normalizeTimelinePost(
            feedItem({
                $type: "app.bsky.embed.external#view",
                external: {
                    uri: "https://blog.example.com/a",
                    title: "題名",
                    description: "説明",
                    thumb: "https://cdn.example.com/a.jpg",
                },
            }),
        )
        expect(post?.text).toBe("")
        expect(post?.linkCard).toEqual({
            uri: "https://blog.example.com/a",
            title: "題名",
            description: "説明",
            domain: "blog.example.com",
            thumb: "https://cdn.example.com/a.jpg",
        })
    })

    it("リンクカードのない投稿には付けない", () => {
        expect(normalizeTimelinePost(feedItem())).not.toHaveProperty("linkCard")
    })
})
