/**
 * 引用元の投稿に画像があるとき、引用の枠に添える画像を取り出せることを検証する。
 */
import { describe, expect, it } from "vitest"
import { extractPostEmbedView } from "@/lib/entry/postEmbedView"

const imagesView = {
    $type: "app.bsky.embed.images#view",
    images: [{ thumb: "https://cdn.example/1", alt: "元1" }],
}
const galleryView = {
    $type: "app.bsky.embed.gallery#view",
    items: [
        ...[1, 2, 3, 4, 5].map(n => ({
            $type: "app.bsky.embed.gallery#viewImage",
            thumbnail: `https://cdn.example/${n}`,
            alt: `元${n}`,
            aspectRatio: { width: 3, height: 2 },
        })),
        { $type: "app.bsky.embed.gallery#viewUnknown" },
    ],
}
const withMedia = (media: unknown) => ({
    $type: "app.bsky.embed.recordWithMedia#view",
    media,
})
const recordView = (embeds: unknown[]) => ({
    $type: "app.bsky.embed.record#view",
    record: {
        $type: "app.bsky.embed.record#viewRecord",
        uri: "at://did:plc:bob/app.bsky.feed.post/q",
        author: { handle: "bob.test" },
        value: { $type: "app.bsky.feed.post", text: "引用元" },
        embeds,
    },
})

describe("extractPostEmbedView: 引用元の画像", () => {
    it.each([
        ["画像なし", [], 0],
        ["4枚以下", [imagesView], 1],
        ["5枚以上", [galleryView], 5],
        ["引用元自体が画像つき引用", [withMedia(imagesView)], 1],
        ["引用元自体が5枚以上の画像つき引用", [withMedia(galleryView)], 5],
    ])("%s", (_name, embeds, count) => {
        const view = recordView(embeds)
        for (const embed of [
            view,
            // 引用する側にも画像があるとき。引用する側の画像は引用の枠に混ぜない
            {
                ...withMedia({
                    $type: "app.bsky.embed.images#view",
                    images: [{ thumb: "https://cdn.example/own", alt: "自分" }],
                }),
                record: view,
            },
        ]) {
            const { quote } = extractPostEmbedView(embed)
            if (quote?.kind !== "post") throw new Error("引用が取り出せない")
            expect(quote.images.map(i => i.alt)).toEqual(
                Array.from({ length: count }, (_, i) => `元${i + 1}`),
            )
        }
    })
})
