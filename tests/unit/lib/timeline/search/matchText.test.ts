/** 検索語の追加・一致の判定・強調する範囲の計算を検証する。 */
import { describe, expect, it } from "vitest"
import {
    addSearchWords,
    splitCompletedWords,
    findMatchRanges,
    matchesWords,
    normalizeForSearch,
} from "@/lib/timeline/search/matchText"

const slices = (text: string, words: string[]) =>
    findMatchRanges(text, words).map(({ start, end }) => text.slice(start, end))

describe("normalizeForSearch", () => {
    it.each([
        ["ＡＢＣ", "abc"],
        ["ﾊﾞｽ", "バス"],
        ["か\u3099", "が"],
    ])("%s を %s にする", (input, expected) => {
        expect(normalizeForSearch(input)).toBe(expected)
    })
})

describe("addSearchWords", () => {
    it("空白（全角を含む）で区切り、表記だけが違う語は足さない", () => {
        expect(addSearchWords(["ABC"], " 新刊　通販 ａｂｃ ")).toEqual([
            "ABC",
            "新刊",
            "通販",
        ])
    })
})

describe("splitCompletedWords", () => {
    it.each([
        ["新刊", "", "新刊"],
        ["新刊　", "新刊　", ""],
        ["新刊 通販 古", "新刊 通販 ", "古"],
        [" 新刊", " ", "新刊"],
    ])(
        "「%s」を区切り終えた部分と入力中の語に分ける",
        (input, completed, rest) => {
            expect(splitCompletedWords(input)).toEqual({ completed, rest })
        },
    )
})

describe("matchesWords", () => {
    it("any はどれか、all はすべてを含むときに一致する", () => {
        expect(matchesWords("新刊のお知らせ", ["新刊", "通販"], "any")).toBe(
            true,
        )
        expect(matchesWords("新刊のお知らせ", ["新刊", "通販"], "all")).toBe(
            false,
        )
        expect(matchesWords("新刊の通販", ["新刊", "通販"], "all")).toBe(true)
    })
    it("語が無ければどちらも一致しない", () => {
        expect(matchesWords("本文", [], "any")).toBe(false)
        expect(matchesWords("本文", [], "all")).toBe(false)
    })
})

describe("findMatchRanges", () => {
    it("変換で文字数が変わっても、元の本文の位置を返す", () => {
        expect(slices("㍿とﾊﾞｽとＡb", ["バス", "ab"])).toEqual(["ﾊﾞｽ", "Ａb"])
        expect(slices("絵文字🎉の後の新刊", ["新刊"])).toEqual(["新刊"])
    })
    it("重なる範囲は1つにまとめ、空の語は無視する", () => {
        expect(slices("新刊通販", ["新刊通", "通販", ""])).toEqual(["新刊通販"])
    })
})
