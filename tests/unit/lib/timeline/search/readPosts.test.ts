/** PDS から投稿を読み進める処理と、読み込みを止める条件を検証する。 */
import { afterEach, describe, expect, it, vi } from "vitest"
import {
    EMPTY_PROGRESS,
    READ_ALL,
    SEARCH_STEP_MAX_READ,
    SEARCH_STEP_POSTS,
    isGoalReached,
    nextGoal,
    readNextPosts,
} from "@/lib/timeline/search/readPosts"

const DID = "did:plc:me"
const uri = (rkey: string, did = DID) =>
    `at://${did}/app.bsky.feed.post/${rkey}`
const progress = (searchable: number, readCount: number) => ({
    ...EMPTY_PROGRESS,
    posts: Array.from({ length: searchable }, () => ({
        rootRkey: "r",
        normalizedText: "",
    })),
    readCount,
})

describe("readNextPosts", () => {
    afterEach(() => vi.unstubAllGlobals())

    it("他の人への返信を検索対象から除き、自分の返信は起点に結び付ける", async () => {
        const fetchMock = vi.fn(async (_url: URL) =>
            Response.json({
                cursor: "next",
                records: [
                    {
                        uri: uri("c"),
                        value: {
                            text: "他の人へ",
                            reply: { root: { uri: uri("x", "did:plc:other") } },
                        },
                    },
                    {
                        uri: uri("b"),
                        value: {
                            text: "続きＡ",
                            reply: { root: { uri: uri("a") } },
                        },
                    },
                    {
                        uri: uri("a"),
                        value: {
                            text: "起点",
                            createdAt: "2026-01-01T00:00:00Z",
                        },
                    },
                ],
            }),
        )
        vi.stubGlobal("fetch", fetchMock)

        const next = await readNextPosts(
            { pdsUrl: "https://pds.test", did: DID },
            { ...EMPTY_PROGRESS, cursor: "now" },
        )

        expect(next).toEqual({
            posts: [
                { rootRkey: "a", normalizedText: "続きa" },
                { rootRkey: "a", normalizedText: "起点" },
            ],
            readCount: 3,
            oldestCreatedAt: "2026-01-01T00:00:00Z",
            cursor: "next",
            exhausted: false,
        })
        expect(fetchMock.mock.calls[0][0].searchParams.get("cursor")).toBe(
            "now",
        )
    })

    it("取得に失敗したら例外を投げる", async () => {
        vi.stubGlobal("fetch", async () => new Response(null, { status: 500 }))
        await expect(
            readNextPosts(
                { pdsUrl: "https://pds.test", did: DID },
                EMPTY_PROGRESS,
            ),
        ).rejects.toThrow()
    })
})

describe("isGoalReached", () => {
    const goal = nextGoal(EMPTY_PROGRESS)

    it("読んだ件数ではなく、検索対象が既定の件数に届くまで続ける", () => {
        expect(isGoalReached(progress(0, SEARCH_STEP_POSTS), goal)).toBe(false)
        expect(isGoalReached(progress(SEARCH_STEP_POSTS, 700), goal)).toBe(true)
    })
    it("検索対象が届かなくても、読み込みの上限で止める", () => {
        expect(isGoalReached(progress(3, SEARCH_STEP_MAX_READ), goal)).toBe(
            true,
        )
    })
    it("全件では、最後まで読んだときだけ止める", () => {
        const many = progress(9999, 9999)
        expect(isGoalReached(many, READ_ALL)).toBe(false)
        expect(isGoalReached({ ...many, exhausted: true }, READ_ALL)).toBe(true)
    })
})
