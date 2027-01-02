/**
 * 指の動きから、移るタブの向きを決める条件を確かめる。
 */
import { describe, expect, it } from "vitest"
import { swipeDirection } from "@/components/layout/nav/swipeDirection"

const of = (dx: number, dy: number, elapsedMs: number) =>
    swipeDirection({ dx, dy, elapsedMs, width: 390 })

describe("swipeDirection", () => {
    it("画面の 3 割まで払えば、ゆっくりでも移る", () => {
        expect(of(-120, 10, 900)).toBe(1)
        expect(of(120, 10, 900)).toBe(-1)
        expect(of(-100, 10, 900)).toBe(0)
    })

    it("短くても、速く払えば移る", () => {
        expect(of(60, 5, 100)).toBe(-1)
        expect(of(30, 5, 20)).toBe(0)
    })

    it("縦に送る動きでは移らない", () => {
        expect(of(-150, 120, 200)).toBe(0)
    })
})
