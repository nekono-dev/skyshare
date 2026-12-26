/**
 * 投稿の embed から、リンクカードの素材になる画像を取り出せることを検証する。
 */
import { describe, expect, it } from "vitest"
import { extractEmbedImages, extractEmbedVideo } from "@/lib/entry/entry"
import { hasEntryMedia, normalizeTimelinePost } from "@/lib/timeline/posts"

const DID = "did:plc:alice"
const CID = "bafkreiaocls5vzoyou3nn6wgweg5uxpxelbfjgejgcnnj4bqi3jkbdipm"
const image = {
    image: { $type: "blob", ref: { $link: CID }, mimeType: "image/png" },
    alt: "猫",
}
const record = {
    $type: "app.bsky.embed.record",
    record: { uri: "at://did:plc:bob/app.bsky.feed.post/q", cid: CID },
}
const quoteWith = (media: unknown) =>
    ({ $type: "app.bsky.embed.recordWithMedia", record, media }) as never

const images = { $type: "app.bsky.embed.images", images: [image] }
const gallery = {
    $type: "app.bsky.embed.gallery",
    items: Array.from({ length: 5 }, () => ({
        $type: "app.bsky.embed.gallery#image",
        ...image,
    })),
}
const video = { $type: "app.bsky.embed.video", video: image.image }

describe("extractEmbedImages", () => {
    it.each([
        ["画像だけ", images as never, 1],
        ["画像つき引用", quoteWith(images), 1],
        ["5枚以上の画像つき引用", quoteWith(gallery), 5],
        ["引用だけ", record as never, 0],
        ["動画つき引用", quoteWith(video), 0],
        ["media が無い引用", quoteWith(undefined), 0],
    ])("%s", (_name, embed, count) => {
        const result = extractEmbedImages(embed, DID)
        expect(result).toHaveLength(count)
        for (const item of result) {
            expect(item).toMatchObject({ cid: CID, alt: "猫" })
        }
    })

    it("画像つき引用の投稿は、リンクカードを作れる投稿とみなす", () => {
        const post = normalizeTimelinePost({
            post: {
                uri: `at://${DID}/app.bsky.feed.post/p`,
                cid: CID,
                indexedAt: "2026-12-25T00:00:00.000Z",
                author: { did: DID, handle: "alice.test" },
                record: { text: "引用", embed: quoteWith(images) },
            },
        })
        expect(post && hasEntryMedia(post)).toBe(true)
    })

    it("動画つき引用は、引き続き対象外にする", () => {
        expect(extractEmbedVideo(quoteWith(video), DID)).toBeUndefined()
    })
})
