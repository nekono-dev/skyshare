/**
 * Pixel calculations behind the thumbnail blur styles.
 */
import { describe, expect, it } from "vitest"
import { blurWithDisc, desaturate, fillGrain } from "@/lib/image/maskPixels"

const solid = (count: number, rgb: [number, number, number]) =>
    new Uint8ClampedArray(
        Array.from({ length: count }, () => [...rgb, 255]).flat(),
    )

describe("desaturate", () => {
    it("removes all color at 1 and keeps the image at 0", () => {
        const data = solid(1, [200, 40, 90])
        desaturate(data, 0)
        expect([...data]).toEqual([200, 40, 90, 255])
        desaturate(data, 1)
        expect(data[0]).toBe(data[1])
        expect(data[1]).toBe(data[2])
        expect(data[3]).toBe(255)
    })
})

describe("fillGrain", () => {
    it("draws the same grain every time within the opacity limit", () => {
        const first = new Uint8ClampedArray(400)
        const second = new Uint8ClampedArray(400)
        fillGrain(first, 0.2)
        fillGrain(second, 0.2)
        expect(first).toEqual(second)
        const alphas = first.filter((_, i) => i % 4 === 3)
        expect(Math.max(...alphas)).toBeLessThanOrEqual(51)
        expect(new Set(alphas).size).toBeGreaterThan(1)
    })
})

describe("blurWithDisc", () => {
    it("keeps a flat image unchanged, including the edges", () => {
        const data = solid(8 * 5, [120, 60, 30])
        blurWithDisc(data, 8, 5, 3)
        expect(data).toEqual(solid(8 * 5, [120, 60, 30]))
    })

    it("spreads a bright point into a disc of the given radius", () => {
        const size = 13
        const data = solid(size * size, [0, 0, 0])
        const at = (x: number, y: number) => (y * size + x) * 4
        data.set([255, 255, 255], at(6, 6))
        blurWithDisc(data, size, size, 3)
        expect(data[at(6, 6)]).toBeGreaterThan(0)
        expect(data[at(9, 6)]).toBe(data[at(6, 6)])
        expect(data[at(6, 3)]).toBe(data[at(6, 6)])
        // 正方形の角と、半径の外には広がらない
        expect(data[at(9, 9)]).toBe(0)
        expect(data[at(10, 6)]).toBe(0)
    })
})
