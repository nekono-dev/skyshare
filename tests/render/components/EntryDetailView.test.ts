/**
 * Entry のページで、元の投稿が消えているときだけ、保存したカードと知らせが出ることを検証する。
 */
import { getContainerRenderer } from "@astrojs/react"
import { experimental_AstroContainer as AstroContainer } from "astro/container"
import { loadRenderers } from "astro:container"
import { describe, expect, it } from "vitest"
import EntryDetailView from "@/components/entry/EntryDetailView/index.astro"

const post = {
    webUrl: "https://bsky.app/profile/a.example/post/1",
    author: { handle: "a.example" },
    createdAt: "2026-01-01T00:00:00.000Z",
    text: "投稿の本文",
    images: [{ url: "/a.png", alt: "一枚目", cid: "a" }],
    engagement: { likeCount: 0, repostCount: 0, replyCount: 0, quoteCount: 0 },
}

const render = async (available: boolean) => {
    const container = await AstroContainer.create({
        renderers: await loadRenderers([getContainerRenderer()]),
    })
    return container.renderToString(EntryDetailView, {
        locals: { locale: "ja" } as never,
        props: {
            statusCode: 200,
            heading: "見出し",
            caption: "保存した本文",
            createdAt: "2026-01-01T00:00:00.000Z",
            sourcePostAvailable: available,
            visualUrl: "/visual.png",
            posts: available ? [post] : [],
        },
    })
}

describe("EntryDetailView", () => {
    it("元の投稿があれば、投稿だけを出す", async () => {
        const html = await render(true)
        expect(html).toContain('data-testid="entry-media"')
        expect(html).not.toContain('data-testid="entry-visual"')
        expect(html).not.toContain("entry.detail.sourceDeleted")
    })

    it("元の投稿が消えていれば、カードの下に知らせを出す", async () => {
        const html = await render(false)
        expect(html).not.toContain('data-testid="entry-media"')
        const visual = html.indexOf('data-testid="entry-visual"')
        const notice = html.indexOf("entry.detail.sourceDeleted")
        expect(html).toContain("保存した本文")
        expect(visual).toBeGreaterThan(-1)
        expect(notice).toBeGreaterThan(visual)
    })
})
