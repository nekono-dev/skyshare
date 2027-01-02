/**
 * Stores the thumbnail blur settings per self label (or unlabeled) and falls back to the default.
 */
import { afterEach, describe, expect, it, vi } from "vitest"
import {
    defaultThumbnailMask,
    readThumbnailMaskSetting,
    writeThumbnailMaskSetting,
} from "@/lib/settings/thumbnailMaskSettings"
import { isMaskActive, maskKey } from "@/lib/image/thumbnailMask"

const createFakeStorage = (initial: Record<string, string> = {}) => {
    const data = new Map(Object.entries(initial))
    return {
        data,
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => {
            data.set(key, value)
        },
    }
}

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("thumbnail mask settings", () => {
    it("defaults to a light blur (strength 20)", () => {
        vi.stubGlobal("window", { localStorage: createFakeStorage() })
        expect(readThumbnailMaskSetting("porn")).toEqual({
            mode: "blur",
            strength: 20,
        })
    })

    it("stores settings separately for each label", () => {
        vi.stubGlobal("window", { localStorage: createFakeStorage() })
        writeThumbnailMaskSetting("porn", { mode: "mosaic", strength: 70 })
        writeThumbnailMaskSetting("sexual", { mode: "blur", strength: 5 })
        expect(readThumbnailMaskSetting("porn")).toEqual({
            mode: "mosaic",
            strength: 70,
        })
        expect(readThumbnailMaskSetting("sexual")).toEqual({
            mode: "blur",
            strength: 5,
        })
        expect(readThumbnailMaskSetting("nudity")).toEqual(
            defaultThumbnailMask("porn"),
        )
    })

    it("starts without blur when unlabeled and carries over the last choice", () => {
        vi.stubGlobal("window", { localStorage: createFakeStorage() })
        expect(isMaskActive(readThumbnailMaskSetting(undefined))).toBe(false)
        writeThumbnailMaskSetting(undefined, { mode: "bokeh", strength: 50 })
        expect(readThumbnailMaskSetting(undefined)).toEqual({
            mode: "bokeh",
            strength: 50,
        })
        expect(readThumbnailMaskSetting("porn")).toEqual(
            defaultThumbnailMask("porn"),
        )
    })

    it.each([
        "not json",
        JSON.stringify({ mode: "other", strength: 10 }),
        JSON.stringify({ mode: "blur", strength: 101 }),
        JSON.stringify({ mode: "blur", strength: "20" }),
    ])("falls back to the default for broken value %s", raw => {
        vi.stubGlobal("window", {
            localStorage: createFakeStorage({ "thumbnailMask:porn": raw }),
        })
        expect(readThumbnailMaskSetting("porn")).toEqual(
            defaultThumbnailMask("porn"),
        )
    })

    it("falls back to the default when storage throws", () => {
        vi.stubGlobal("window", {
            localStorage: {
                getItem: () => {
                    throw new Error("denied")
                },
                setItem: () => {
                    throw new Error("denied")
                },
            },
        })
        expect(readThumbnailMaskSetting("porn")).toEqual(
            defaultThumbnailMask("porn"),
        )
        expect(() =>
            writeThumbnailMaskSetting("porn", defaultThumbnailMask("porn")),
        ).not.toThrow()
    })
})

describe("mask activity", () => {
    it("treats strength 0 and a missing mask as off", () => {
        expect(isMaskActive({ mode: "blur", strength: 0 })).toBe(false)
        expect(isMaskActive(null)).toBe(false)
        expect(isMaskActive({ mode: "mosaic", strength: 1 })).toBe(true)
        expect(maskKey({ mode: "blur", strength: 0 })).toBe("none")
        expect(maskKey({ mode: "mosaic", strength: 40 })).toBe("mosaic:40")
    })
})
