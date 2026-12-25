/**
 * Verifies that the legacy frontend builds requests the v2 entry API accepts.
 * The server drops unknown form fields silently, so a contract mismatch is only visible here.
 */
import { describe, expect, it } from "vitest"
import {
    buildEntryFormData,
    isEntryResponse,
    readSkyshareEntry,
    type EntryFormInput,
} from "../../../_legacy/frontend/src/lib/v2BackendAPI/buildEntryFormData"
import { buildEntryText } from "../../../_legacy/frontend/src/lib/v2BackendAPI/entryText"
import * as PostSchema from "@/lib/api/schema/v2/entry/post"
import { formDataToObject } from "@/util/formData"

/** v2 の API と同じ手順で、送信内容を復元して検証する */
const parse = (input: EntryFormInput) => {
    const form = buildEntryFormData(input)
    // サーバーは知らない項目を捨てるため、全項目が宣言済みであることも確かめる
    const itemFields = Object.keys(PostSchema.PostItemFieldKinds)
    const topFields = Object.keys(PostSchema.RequestBodyFieldKinds)
    for (const key of form.keys()) {
        const item = /^posts\[0\]\[(.+)\]$/.exec(key)?.[1]
        expect(item ? itemFields : topFields).toContain(item ?? key)
    }
    return PostSchema.RequestBodySchema.parse(
        formDataToObject(form, PostSchema.RequestBodyFieldKinds),
    ) as Extract<PostSchema.RequestBodyType, { posts: unknown }>
}

const image = (alt: string) => ({
    blob: new Blob(["image"], { type: "image/jpeg" }),
    width: 800,
    height: 600,
    alt,
})

const facets = [
    {
        index: { byteStart: 0, byteEnd: 4 },
        features: [{ $type: "app.bsky.richtext.facet#tag", tag: "tag" }],
    },
]

describe("legacy entry form data", () => {
    it("sends images with an entry at the top level", () => {
        const body = parse({
            text: "#tag\n二行目",
            langs: ["ja"],
            facets,
            selfLabel: "nudity",
            images: [image("一枚目"), image("")],
            entry: {
                visual: new Blob(["visual"], { type: "image/png" }),
                heading: "Alice | Skyshare",
                caption: "#tag",
            },
        })
        expect(body).toMatchObject({
            version: "v1",
            createEntry: true,
            heading: "Alice | Skyshare",
            caption: "#tag",
        })
        expect(body.visual).toBeInstanceOf(Blob)
        expect(body.posts[0]).toMatchObject({
            text: "#tag\n二行目",
            langs: ["ja"],
            facets,
            selfLabels: "nudity",
            imagesMeta: [
                { width: 800, height: 600, alt: "一枚目" },
                { width: 800, height: 600, alt: "" },
            ],
        })
        expect(body.posts[0]).toHaveProperty("images.length", 2)
    })

    it("sends images without text or an entry", () => {
        const body = parse({ text: "", langs: ["ja"], images: [image("")] })
        expect(body.createEntry).toBeUndefined()
        expect(body.visual).toBeUndefined()
        expect(body.posts[0]).not.toHaveProperty("text")
        expect(body.posts[0]).toHaveProperty("images.length", 1)
    })

    it.each([
        ["with", new Blob(["thumb"], { type: "image/jpeg" })],
        ["without", undefined],
    ])("sends a link card %s a thumbnail", (_, thumbnail) => {
        const linkCard = {
            url: "https://example.com/article",
            title: "記事",
            description: "",
        }
        const body = parse({
            text: "",
            langs: ["ja"],
            linkCard: { ...linkCard, thumbnail },
        })
        expect(body.posts[0]).toMatchObject({ ogMeta: linkCard })
        expect("ogImage" in body.posts[0] && !!body.posts[0].ogImage).toBe(
            thumbnail !== undefined,
        )
    })

    it("sends a text-only post", () => {
        const body = parse({ text: "本文", langs: ["en"], facets: [] })
        expect(body.version).toBe("v1")
        expect(body.posts).toEqual([{ text: "本文", langs: ["en"] }])
    })

    it("keeps generated headings and captions within the v2 limits", () => {
        const entryText = buildEntryText({
            userName: "👨‍👩‍👧‍👦".repeat(20),
            postText: "あ".repeat(300),
        })
        const body = parse({
            text: "本文",
            langs: ["ja"],
            images: [image("")],
            entry: { visual: new Blob(["visual"]), ...entryText },
        })
        expect(body.heading).toMatch(/👦 \| Skyshare$/)
        expect(body.caption).toBe("あ".repeat(100))
    })

    it("omits the caption when the text is blank", () => {
        expect(buildEntryText({ userName: "Alice", postText: " \n" })).toEqual({
            heading: "Alice | Skyshare",
        })
    })
})

describe("legacy entry response", () => {
    const posts = [{ url: "https://bsky.app/x", uri: "at://x", cid: "cid" }]

    it("reads the entry page from the shape v2 returns", () => {
        const response = PostSchema.ResponseBody200Schema.parse({
            posts,
            skyshareEntry: {
                uri: "https://skyshare.test/entry/1",
                atUri: "at://entry",
                cid: "cid",
                createdAt: "2026-01-01T00:00:00.000Z",
                sourceUri: "at://x",
                sourceCid: "cid",
                visualUrl: "https://cdn.test/visual",
            },
        })
        expect(isEntryResponse(response)).toBe(true)
        expect(readSkyshareEntry(response)).toEqual({
            url: "https://skyshare.test/entry/1",
            visualUrl: "https://cdn.test/visual",
        })
    })

    it("returns undefined when no entry was created", () => {
        expect(readSkyshareEntry({ posts })).toBeUndefined()
        expect(isEntryResponse({ error: "Bad Request" })).toBe(false)
    })
})
