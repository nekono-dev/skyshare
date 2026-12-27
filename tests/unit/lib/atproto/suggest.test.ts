/**
 * Verifies cancellation and timeout behavior for mention suggestions,
 * and how tag suggestions are collected from searched posts.
 */
import { afterEach, describe, expect, it, vi } from "vitest"

const searchActorsTypeahead = vi.hoisted(() => vi.fn())
const searchPosts = vi.hoisted(() => vi.fn())
vi.mock("@/lib/atproto/publicAgent", () => ({
    publicAtpAgent: {
        app: {
            bsky: {
                actor: { searchActorsTypeahead },
                feed: { searchPosts },
            },
        },
    },
}))

import {
    searchMentionSuggestions,
    searchTagSuggestions,
} from "@/lib/atproto/suggest"

describe("searchMentionSuggestions", () => {
    afterEach(() => vi.restoreAllMocks())

    it("aborts when the caller signal is aborted", async () => {
        const timeoutController = new AbortController()
        vi.spyOn(AbortSignal, "timeout").mockReturnValue(
            timeoutController.signal,
        )
        searchActorsTypeahead.mockImplementationOnce(
            (_params: unknown, options: { signal: AbortSignal }) =>
                new Promise((_resolve, reject) => {
                    options.signal.addEventListener("abort", () => {
                        reject(new DOMException("Aborted", "AbortError"))
                    })
                }),
        )
        const caller = new AbortController()
        const result = searchMentionSuggestions("alice", {
            signal: caller.signal,
        })
        caller.abort()
        await expect(result).rejects.toMatchObject({ name: "AbortError" })
    })

    it("keeps the timeout active when a caller signal is supplied", async () => {
        const timeoutController = new AbortController()
        vi.spyOn(AbortSignal, "timeout").mockReturnValue(
            timeoutController.signal,
        )
        searchActorsTypeahead.mockImplementationOnce(
            (_params: unknown, options: { signal: AbortSignal }) =>
                new Promise((_resolve, reject) => {
                    options.signal.addEventListener("abort", () => {
                        reject(new DOMException("Timed out", "AbortError"))
                    })
                }),
        )
        const result = searchMentionSuggestions("alice", {
            signal: new AbortController().signal,
        })
        timeoutController.abort()
        await expect(result).rejects.toMatchObject({ name: "AbortError" })
    })
})

/** 本文中のタグ（facet）と、本文の外のタグ（tags）を持つ投稿 */
const postWith = (inText: string[], outside: string[] = []) => ({
    record: {
        $type: "app.bsky.feed.post",
        text: "",
        createdAt: "2026-01-01T00:00:00Z",
        tags: outside,
        facets: inText.map(tag => ({
            index: { byteStart: 0, byteEnd: 1 },
            features: [{ $type: "app.bsky.richtext.facet#tag", tag }],
        })),
    },
})

describe("searchTagSuggestions", () => {
    afterEach(() => vi.restoreAllMocks())

    it("入力と同じタグを先頭に、残りを多い順に並べ、書き方の違いをまとめる", async () => {
        searchPosts.mockResolvedValueOnce({
            data: {
                posts: [
                    postWith(["neko", "nekomimi", "art"]),
                    postWith(["Neko", "nekomimi"]),
                    postWith(["neko", "nekomimi"], ["nekopara"]),
                    postWith(["nekomimi"]),
                    { record: { $type: "example.other", tags: ["neko9"] } },
                ],
            },
        })
        expect(await searchTagSuggestions("NEKO")).toEqual([
            { tag: "neko" },
            { tag: "nekomimi" },
            { tag: "nekopara" },
        ])
        expect(searchPosts.mock.calls[0][0]).toMatchObject({ q: "#NEKO" })
    })

    it("空の入力では通信せず、失敗したときは候補なしにする", async () => {
        searchPosts.mockClear()
        expect(await searchTagSuggestions("")).toEqual([])
        expect(searchPosts).not.toHaveBeenCalled()

        vi.spyOn(console, "warn").mockImplementation(() => {})
        searchPosts.mockRejectedValueOnce(new Error("503"))
        expect(await searchTagSuggestions("neko")).toEqual([])
    })
})
