/**
 * 背面を固定している間、iOS がキーボードで画面を押し上げても、背面が止まって見えることを確かめる。
 */
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import {
    acquireScrollLock,
    releaseScrollLock,
} from "@/components/common/dialog/Overlay/rules/scrollLock"

afterEach(() => vi.unstubAllGlobals())

describe("scrollLock", () => {
    it("画面が押し上げられた分だけ背面を戻し、閉じると元の指定に戻す", () => {
        const viewport = Object.assign(new EventTarget(), {
            offsetTop: 0,
            scale: 1,
        })
        vi.stubGlobal("visualViewport", viewport)
        vi.stubGlobal("scrollY", 300)
        vi.stubGlobal("scrollTo", vi.fn())
        acquireScrollLock()
        expect(document.body.style.top).toBe("-300px")

        viewport.offsetTop = 250
        viewport.dispatchEvent(new Event("scroll"))
        expect(document.body.style.top).toBe("-50px")
        viewport.offsetTop = 0
        viewport.dispatchEvent(new Event("resize"))
        expect(document.body.style.top).toBe("-300px")

        // 指で拡大して見ている場所は変えない
        Object.assign(viewport, { offsetTop: 120, scale: 2 })
        viewport.dispatchEvent(new Event("scroll"))
        expect(document.body.style.top).toBe("-300px")

        releaseScrollLock()
        expect(document.body.style.top).toBe("")
        expect(window.scrollTo).toHaveBeenCalledWith(0, 300)
    })
})
