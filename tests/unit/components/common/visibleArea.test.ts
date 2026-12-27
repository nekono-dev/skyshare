/**
 * キーボードを除いた見えている範囲を、要素に渡すことを確かめる。
 */
import { afterEach, describe, expect, it, vi } from "vitest"
import { attachVisibleArea } from "@/components/common/dialog/Overlay/rules/visibleArea"

const fakeElement = () => {
    const values = new Map<string, string>()
    return {
        values,
        element: {
            style: {
                setProperty: (k: string, v: string) => values.set(k, v),
                removeProperty: (k: string) => values.delete(k),
            },
        } as unknown as HTMLElement,
    }
}

afterEach(() => vi.unstubAllGlobals())

describe("attachVisibleArea", () => {
    it("キーボードで狭くなった範囲を渡し、外すと元に戻す", () => {
        const viewport = Object.assign(new EventTarget(), {
            offsetTop: 0,
            height: 844,
            scale: 1,
        })
        vi.stubGlobal("window", { visualViewport: viewport })
        const { values, element } = fakeElement()
        const detach = attachVisibleArea(element)
        expect(values.get("--visible-height")).toBe("844px")

        Object.assign(viewport, { offsetTop: 40, height: 500 })
        viewport.dispatchEvent(new Event("resize"))
        expect(Object.fromEntries(values)).toEqual({
            "--visible-top": "40px",
            "--visible-height": "500px",
        })

        // 指で拡大している間は変えない
        Object.assign(viewport, { height: 250, scale: 2 })
        viewport.dispatchEvent(new Event("resize"))
        expect(values.get("--visible-height")).toBe("500px")

        detach()
        expect(values.size).toBe(0)
        Object.assign(viewport, { height: 300, scale: 1 })
        viewport.dispatchEvent(new Event("resize"))
        expect(values.size).toBe(0)
    })

    it("visualViewport がなければ何もしない", () => {
        vi.stubGlobal("window", {})
        const { values, element } = fakeElement()
        attachVisibleArea(element)()
        expect(values.size).toBe(0)
    })
})
