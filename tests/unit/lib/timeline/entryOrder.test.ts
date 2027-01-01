/**
 * 一方の一覧での Entry の変更を、もう一方に反映する規則を検証する。
 */
import { describe, expect, it } from "vitest"
import { insertEntry, replaceEntryInThreads } from "@/lib/timeline/entryOrder"
import type { ThreadGroup, TimelineSkyshareEntry } from "@/lib/timeline/posts"

const entry = (rkey: string) =>
    ({ uri: `at://did/entry/${rkey}` }) as TimelineSkyshareEntry
const rkeys = (entries: TimelineSkyshareEntry[]) =>
    entries.map(({ uri }) => uri.split("/").at(-1)).join("")

describe("insertEntry", () => {
    it.each([
        ["ca", "b", true, "cba"],
        ["ca", "d", true, "dca"],
        ["ca", "c", true, "ca"],
        ["cb", "a", true, "cb"],
        ["cb", "a", false, "cba"],
    ])("%s に %s を加える（続き: %s）と %s", (list, added, more, expected) => {
        expect(
            rkeys(insertEntry([...list].map(entry), entry(added), more)),
        ).toBe(expected)
    })
})

describe("replaceEntryInThreads", () => {
    const threads = [
        { rootPost: { uri: "1", skyshareEntry: entry("a") }, replies: [] },
        { rootPost: { uri: "2" }, replies: [] },
    ] as unknown as ThreadGroup[]

    it("削除した Entry だけを外す", () => {
        const [first, second] = replaceEntryInThreads(
            threads,
            entry("a").uri,
            null,
            false,
        )
        expect(first.rootPost.skyshareEntry).toBeUndefined()
        expect(second).toBe(threads[1])
    })

    it("投稿ごと削除したら、そのスレッドを除く", () => {
        expect(
            replaceEntryInThreads(threads, entry("a").uri, null, true),
        ).toEqual([threads[1]])
    })
})
