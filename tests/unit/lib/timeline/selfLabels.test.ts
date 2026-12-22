/**
 * Carries the self labels of a Bluesky post into the timeline post.
 */
import { describe, expect, it } from "vitest"
import { normalizeTimelinePost } from "@/lib/timeline/posts"

const feedItem = (labels?: unknown) => ({
    post: {
        uri: "at://did:plc:abc/app.bsky.feed.post/3k",
        cid: "bafy",
        indexedAt: "2026-01-01T00:00:00.000Z",
        author: { did: "did:plc:abc", handle: "a.example.com" },
        record: { text: "hi", labels },
    },
})

describe("normalizeTimelinePost selfLabels", () => {
    it("reads self label values", () => {
        const post = normalizeTimelinePost(
            feedItem({
                $type: "com.atproto.label.defs#selfLabels",
                values: [{ val: "porn" }, { val: "sexual" }],
            }),
        )
        expect(post?.selfLabels).toEqual(["porn", "sexual"])
    })

    it("omits the field without self labels or with another label type", () => {
        expect(normalizeTimelinePost(feedItem())?.selfLabels).toBeUndefined()
        expect(
            normalizeTimelinePost(
                feedItem({ $type: "other", values: [{ val: "porn" }] }),
            )?.selfLabels,
        ).toBeUndefined()
    })
})
