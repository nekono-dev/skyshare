/**
 * ハッシュタグの候補の並び・絞り込み・重複の除き方・件数の上限を確かめる。
 * 履歴の読み取りは差し替える。
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

const history = vi.hoisted(() => ({
    readHashtagHistory: vi.fn(),
}))
vi.mock("@/lib/settings/hashtagHistorySettings", () => history)

import {
    appendTagCandidates,
    getHistoryTagCandidates,
} from "@/components/composer/ThreadComposer/rules/suggestHashtags"

beforeEach(() => history.readHashtagHistory.mockReset())

describe("getHistoryTagCandidates", () => {
    it("前方が一致する履歴だけを、大文字と小文字を区別せず順番どおりに返す", () => {
        history.readHashtagHistory.mockReturnValue([
            { tag: "SkyShare" },
            { tag: "bluesky" },
            { tag: "sky" },
        ])
        expect(getHistoryTagCandidates("sk", "did:example:1")).toEqual([
            { tag: "SkyShare", source: "history" },
            { tag: "sky", source: "history" },
        ])
        expect(history.readHashtagHistory).toHaveBeenCalledWith("did:example:1")
    })

    it("5 件までに収める", () => {
        history.readHashtagHistory.mockReturnValue(
            Array.from({ length: 7 }, (_, i) => ({ tag: `h${i}` })),
        )
        expect(getHistoryTagCandidates("")).toHaveLength(5)
    })
})

describe("appendTagCandidates", () => {
    const own = { tag: "Neko", source: "history" as const }

    it("先に出した候補を残し、重複と前方が一致しないものを除いて下に足す", () => {
        expect(
            appendTagCandidates(
                "neko",
                [own],
                [{ tag: "neko" }, { tag: "nekomimi" }, { tag: "inu" }],
            ),
        ).toEqual([own, { tag: "nekomimi", source: "search" }])
    })

    it("合わせて 5 件までに収める", () => {
        const found = Array.from({ length: 9 }, (_, i) => ({ tag: `neko${i}` }))
        const result = appendTagCandidates("neko", [own], found)
        expect(result).toHaveLength(5)
        expect(result[0]).toEqual(own)
    })
})
