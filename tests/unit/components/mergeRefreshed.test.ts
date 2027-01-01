/**
 * 取り直した先頭を、読み込み済みの一覧に重ねる規則を検証する。
 */
import { describe, expect, it } from "vitest"
import { mergeRefreshed } from "@/components/common/list/ComponentList/mergeRefreshed"

const merge = (fetched: string, current: string) =>
    mergeRefreshed([...fetched], [...current], item => item)?.join("") ?? null

describe("mergeRefreshed", () => {
    it.each([
        ["新しい項目を上に加え、続きを残す", "XYab", "abcd", "XYabcd"],
        ["新しい項目がなければ変わらない", "ab", "abcd", "abcd"],
        ["取り直した範囲から消えた項目を除く", "acd", "abcde", "acde"],
        [
            "上へ移った古い項目のために、間の項目を消さない",
            "zXa",
            "abcdz",
            "zXabcd",
        ],
        [
            "末尾が上へ移った項目でも、間の項目を消さない",
            "Xaz",
            "abcdefz",
            "Xazbcdef",
        ],
        ["読み込み済みの一覧に届かなければ null", "XYZ", "abcd", null],
    ])("%s", (_name, fetched, current, expected) => {
        expect(merge(fetched, current)).toBe(expected)
    })
})
