/** 投稿フォームの内容と Chronosky の予約の形の変換を確認する。 */
import { describe, expect, it } from "vitest"
import {
    imagesOf,
    toChronoskyGate,
    toChronoskyPost,
    toListItem,
    toScheduleDetail,
} from "@/lib/schedule/chronoskyPost"
import type { ChronoskyBlob, ChronoskyPost } from "@/lib/chronosky/types"
import { TEST_DID } from "../../../fixtures/identities"

const blob = (link: string): ChronoskyBlob => ({
    $type: "blob",
    ref: { $link: link },
    mimeType: "image/png",
    size: 4,
})
const proxied = (url: string) =>
    `/v2/schedules/images/?url=${encodeURIComponent(url)}`
const RUN_AT = "2026-12-01T00:00:00.000Z"
const post = (extra: Partial<ChronoskyPost> = {}): ChronoskyPost => ({
    id: "post_1",
    text: "本文",
    scheduledAt: RUN_AT,
    status: "PENDING",
    ...extra,
})
const imageEmbed = (...cids: string[]): ChronoskyPost["embed"] => ({
    $type: "app.chronosky.schedule.listPosts#imageView",
    images: cids.map(cid => ({
        alt: `${cid} の説明`,
        thumb: `https://cdn.test/${cid}`,
        fullsize: `https://cdn.test/${cid}`,
    })),
})
const GATE = {
    replyAudience: "everyone" as const,
    allowMentioned: false,
    allowFollower: false,
    allowFollowing: false,
    listUris: [] as string[],
    allowQuote: true,
}

describe("toChronoskyPost", () => {
    it("sends only the text when there is nothing else", () => {
        expect(toChronoskyPost({ text: "a" }, [])).toEqual({ text: "a" })
        expect(toChronoskyPost({} as never, [])).toEqual({ text: "" })
    })

    it("keeps the language, facets and self label", () => {
        const facets = [
            {
                index: { byteStart: 0, byteEnd: 1 },
                features: [{ $type: "app.bsky.richtext.facet#tag", tag: "a" }],
            },
        ]
        expect(
            toChronoskyPost(
                {
                    text: "a",
                    langs: ["ja"],
                    facets,
                    selfLabels: "sexual",
                } as never,
                [],
            ),
        ).toEqual({
            text: "a",
            langs: ["ja"],
            facets,
            labels: {
                $type: "com.atproto.label.defs#selfLabels",
                values: [{ val: "sexual" }],
            },
        })
    })

    it("attaches images with their alt text and size", () => {
        const image = new Blob(["x"], { type: "image/png" })
        const input = {
            images: [image],
            imagesMeta: [{ width: 2, height: 1, alt: "猫" }],
        }
        expect(imagesOf(input as never)).toEqual([image])
        expect(toChronoskyPost(input as never, [blob("a")]).embed).toEqual({
            $type: "app.bsky.embed.images",
            images: [
                {
                    image: blob("a"),
                    alt: "猫",
                    aspectRatio: { width: 2, height: 1 },
                },
            ],
        })
    })

    it("attaches a link card with its image", () => {
        const ogImage = new Blob(["x"], { type: "image/png" })
        const input = {
            text: "a",
            ogMeta: {
                url: "https://example.test/",
                title: "t",
                description: "d",
            },
            ogImage,
        }
        expect(imagesOf(input as never)).toEqual([ogImage])
        expect(
            toChronoskyPost(input as never, [blob("card")]).embed,
        ).toMatchObject({
            $type: "app.bsky.embed.external",
            external: {
                uri: "https://example.test/",
                title: "t",
                description: "d",
                thumb: blob("card"),
            },
        })
    })
})

describe("toChronoskyGate", () => {
    it("omits the rules when anyone can reply", () => {
        expect(toChronoskyGate()).toEqual({ disableQuotePosts: false })
    })

    it("sends an empty rule list when nobody can reply", () => {
        expect(
            toChronoskyGate({
                ...GATE,
                replyAudience: "nobody",
                allowQuote: false,
            }),
        ).toEqual({ threadgateRules: [], disableQuotePosts: true })
    })

    it("is restored to the same choice from the stored schedule", () => {
        const gate = {
            ...GATE,
            replyAudience: "custom" as const,
            allowFollowing: true,
            listUris: ["at://did:plc:a/app.bsky.graph.list/1"],
            allowQuote: false,
        }
        const { threadgateRules, disableQuotePosts } = toChronoskyGate(gate)
        const stored = post({
            threadgateRules,
            postgateDisableEmbedding: disableQuotePosts,
        })
        expect(
            toScheduleDetail(stored, "pending", TEST_DID)?.posts[0]?.gate,
        ).toEqual(gate)
        expect(
            toScheduleDetail(post({ threadgateRules: [] }), "pending", TEST_DID)
                ?.posts[0]?.gate?.replyAudience,
        ).toBe("nobody")
    })
})

describe("toListItem", () => {
    it("summarizes a thread, using the first image found in posting order", () => {
        const item = toListItem(
            post({
                text: "あ".repeat(150),
                children: [
                    post({ threadPosition: 2, embed: imageEmbed("later") }),
                    post({ threadPosition: 1, embed: imageEmbed("first") }),
                ],
            }),
        )
        expect(item).toMatchObject({
            id: "post_1",
            source: "chronosky",
            status: "pending",
            runAt: RUN_AT,
            postCount: 3,
            lastError: null,
            thumbnailUrl: "https://cdn.test/first",
        })
        expect(item?.preview).toHaveLength(100)
    })

    it("reports a failure by its kind, and hides finished schedules", () => {
        expect(toListItem(post({ status: "FAILED" }))).toMatchObject({
            status: "failed",
            lastError: "ChronoskyFailed",
            thumbnailUrl: null,
        })
        expect(toListItem(post({ status: "COMPLETED" }))).toBeNull()
        expect(toListItem(post({ status: "CANCELLED" }))).toBeNull()
    })
})

describe("toScheduleDetail", () => {
    it("restores a thread in posting order and numbers the images across it", () => {
        const reply = {
            root: { uri: "at://a/b/c", cid: "c" },
            parent: { uri: "at://a/b/c", cid: "c" },
        }
        const detail = toScheduleDetail(
            post({
                langs: ["ja"],
                replyTo: reply,
                labels: {
                    $type: "com.atproto.label.defs#selfLabels",
                    values: [{ val: "nudity" }],
                },
                embed: imageEmbed("a", "b"),
                children: [
                    post({ text: "3", threadPosition: 2 }),
                    post({
                        text: "2",
                        threadPosition: 1,
                        embed: {
                            $type: "app.bsky.embed.external",
                            external: {
                                uri: "https://example.test/",
                                title: "t",
                                description: "d",
                                thumb: blob("card"),
                            },
                        },
                    }),
                ],
            }),
            "failed",
            TEST_DID,
        )
        expect(detail).toEqual({
            id: "post_1",
            source: "chronosky",
            status: "failed",
            runAt: RUN_AT,
            reply,
            imageUrls: [
                proxied("https://cdn.test/a"),
                proxied("https://cdn.test/b"),
                proxied(
                    `https://cdn.chronosky.app/temp/uploads/${TEST_DID}/card`,
                ),
            ],
            posts: [
                {
                    text: "本文",
                    langs: ["ja"],
                    selfLabels: "nudity",
                    gate: GATE,
                    images: [0, 1],
                    imagesMeta: [{ alt: "a の説明" }, { alt: "b の説明" }],
                },
                {
                    text: "2",
                    gate: GATE,
                    ogMeta: {
                        url: "https://example.test/",
                        title: "t",
                        description: "d",
                    },
                    ogImage: 2,
                },
                { text: "3", gate: GATE },
            ],
        })
    })

    it("treats an emptied image list as no image", () => {
        expect(
            toScheduleDetail(post({ embed: imageEmbed() }), "pending", TEST_DID)
                ?.posts[0],
        ).toEqual({ text: "本文", gate: GATE })
    })

    it.each<[string, Partial<ChronoskyPost>]>([
        ["a quoted post", { embed: { $type: "app.bsky.embed.record" } }],
        [
            "a link card without an image",
            {
                embed: {
                    $type: "app.bsky.embed.external",
                    external: {
                        uri: "https://a.test/",
                        title: "",
                        description: "",
                    },
                },
            },
        ],
        [
            "several labels",
            {
                labels: {
                    $type: "com.atproto.label.defs#selfLabels",
                    values: [{ val: "nudity" }, { val: "sexual" }],
                },
            },
        ],
    ])(
        "returns null for %s, because saving the form would lose it",
        (_label, extra) => {
            expect(
                toScheduleDetail(post(extra), "pending", TEST_DID),
            ).toBeNull()
            expect(
                toScheduleDetail(
                    post({ children: [post(extra)] }),
                    "pending",
                    TEST_DID,
                ),
            ).toBeNull()
        },
    )
})
