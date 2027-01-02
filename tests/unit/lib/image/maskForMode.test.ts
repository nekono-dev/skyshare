/**
 * クリエイターモードでないときの加工の置き換えを検証する。
 */
import { describe, expect, it } from "vitest"
import { maskForMode } from "@/lib/image/thumbnailMask"

describe("maskForMode", () => {
    it.each([
        [
            { mode: "mono", strength: 100 },
            { mode: "blur", strength: 20 },
        ],
        [
            { mode: "mono", strength: 0 },
            { mode: "blur", strength: 0 },
        ],
        [
            { mode: "mosaic", strength: 70 },
            { mode: "mosaic", strength: 70 },
        ],
    ] as const)("オフのとき %o は %o になる", (mask, expected) => {
        expect(maskForMode(mask, false)).toEqual(expected)
    })

    it("オンのときは変えない", () => {
        const mask = { mode: "mono", strength: 100 } as const
        expect(maskForMode(mask, true)).toBe(mask)
    })
})
