/**
 * 特殊文字への変換と、変えない部分（リンク・日本語）を検証する。
 */
import { describe, expect, it } from "vitest"
import {
    applySpecialText,
    SPECIAL_TEXT_STYLES,
} from "@/components/composer/ThreadComposer/rules/specialText"

const ALL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"

describe("applySpecialText", () => {
    it.each([
        ["bold", "𝗔𝘇𝟬"],
        ["italic", "𝘈𝘻0"],
        ["script", "𝓐𝔃0"],
        ["mono", "𝙰𝚣𝟶"],
        ["outline", "𝔸𝕫𝟘"],
    ] as const)("%s に変える", (style, expected) => {
        expect(applySpecialText("Az0", null, style).text).toBe(expected)
    })

    it.each(SPECIAL_TEXT_STYLES)(
        "%s は、すべての文字を別々の文字に変え、元に戻せる",
        style => {
            const { text } = applySpecialText(ALL, null, style)
            expect(new Set([...text]).size).toBe(ALL.length)
            expect(applySpecialText(text, null, null).text).toBe(ALL)
        },
    )

    it("別の書体に変えてある文字も、新しい書体に置き換える", () => {
        const bold = applySpecialText("CHNPQRZ x", null, "bold").text
        expect(applySpecialText(bold, null, "outline").text).toBe("ℂℍℕℙℚℝℤ 𝕩")
    })

    it("日本語・ハッシュタグ・メンション・URL は変えない", () => {
        expect(
            applySpecialText(
                "New 夏 #tag @a.example https://example.com/Ab end",
                null,
                "bold",
            ).text,
        ).toBe("𝗡𝗲𝘄 夏 #tag @a.example https://example.com/Ab 𝗲𝗻𝗱")
    })

    it("選んだ範囲だけを変え、変えた後の範囲を返す", () => {
        const first = applySpecialText(
            "ab cd #ef",
            { start: 1, end: 8 },
            "bold",
        )
        expect(first.text).toBe("a𝗯 𝗰𝗱 #ef")
        expect(first.text.slice(first.range.start, first.range.end)).toBe(
            "𝗯 𝗰𝗱 #e",
        )
        expect(applySpecialText(first.text, first.range, null)).toEqual({
            text: "ab cd #ef",
            range: { start: 1, end: 8 },
        })
    })
})
