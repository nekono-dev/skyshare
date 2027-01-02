/**
 * キーボードを除いた見えている範囲を、要素に渡すことを確かめる。
 */
import { afterEach, describe, expect, it, vi } from "vitest"
import { attachVisibleArea } from "@/components/common/dialog/Overlay/rules/visibleArea"

/** 入力欄の代わり。`matches` が真なら入力欄とみなされる */
class FakeTarget extends EventTarget {
    matches = () => true
}

const stubBrowser = (viewport: object, storage: string | null = null) => {
    vi.stubGlobal("Element", FakeTarget)
    vi.stubGlobal("requestAnimationFrame", () => 0)
    vi.stubGlobal("cancelAnimationFrame", () => {})
    vi.stubGlobal("document", { activeElement: new FakeTarget() })
    vi.stubGlobal("window", {
        visualViewport: viewport,
        screen: { height: 844 },
        innerWidth: 390,
        matchMedia: () => ({ matches: true }),
        localStorage: { getItem: () => storage, setItem: () => {} },
    })
}

/** `containsFocus`: 開いた時点で、中の入力欄がフォーカスされているか */
const fakeElement = (containsFocus = false) => {
    const values = new Map<string, string>()
    const attributes = new Set<string>()
    return {
        values,
        attributes,
        element: Object.assign(new FakeTarget(), {
            toggleAttribute: (name: string, on: boolean) =>
                on ? attributes.add(name) : attributes.delete(name),
            removeAttribute: (name: string) => attributes.delete(name),
            hasAttribute: (name: string) => attributes.has(name),
            contains: () => containsFocus,
            style: {
                getPropertyValue: (k: string) => values.get(k) ?? "",
                setProperty: (k: string, v: string) => values.set(k, v),
                removeProperty: (k: string) => values.delete(k),
            },
        }) as unknown as HTMLElement,
    }
}

afterEach(() => vi.unstubAllGlobals())

describe("attachVisibleArea", () => {
    it("開いたときに入力欄がフォーカスされていれば、キーボードが出る前に収める", () => {
        const viewport = Object.assign(new EventTarget(), {
            offsetTop: 0,
            height: 844,
            scale: 1,
        })
        stubBrowser(viewport, "390:500")
        const { values, attributes, element } = fakeElement(true)
        const detach = attachVisibleArea(element)
        expect(values.get("--visible-height")).toBe("500px")
        expect(attributes.has("data-keyboard-open")).toBe(true)
        detach()
    })

    it("キーボードで狭くなった範囲を渡し、外すと元に戻す", () => {
        const viewport = Object.assign(new EventTarget(), {
            offsetTop: 0,
            height: 844,
            scale: 1,
        })
        stubBrowser(viewport)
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

    it("通知が来なくても、入力欄に入った後に何度か測り直す", () => {
        vi.useFakeTimers()
        const viewport = Object.assign(new EventTarget(), {
            offsetTop: 0,
            height: 844,
            scale: 1,
        })
        stubBrowser(viewport)
        const { values, element } = fakeElement()
        const detach = attachVisibleArea(element)
        element.dispatchEvent(new Event("focusin"))
        Object.assign(viewport, { height: 364 })
        vi.advanceTimersByTime(300)
        expect(values.get("--visible-height")).toBe("364px")

        detach()
        Object.assign(viewport, { height: 700 })
        vi.advanceTimersByTime(2000)
        expect(values.size).toBe(0)
        vi.useRealTimers()
    })

    it("前に測った高さがあれば、入力欄に入った時点で合わせ、動く前の大きさに戻さない", () => {
        vi.useFakeTimers()
        const viewport = Object.assign(new EventTarget(), {
            offsetTop: 0,
            height: 844,
            scale: 1,
        })
        stubBrowser(viewport, "390:400")
        const { values, attributes, element } = fakeElement()
        const detach = attachVisibleArea(element)
        expect(attributes.size).toBe(0)
        element.dispatchEvent(new Event("focusin"))
        expect(values.get("--visible-height")).toBe("400px")
        expect(attributes.has("data-keyboard-open")).toBe(true)
        vi.advanceTimersByTime(600)
        expect(values.get("--visible-height")).toBe("400px")

        // キーボードが出てこなければ、測った大きさに戻す
        vi.advanceTimersByTime(400)
        expect(values.get("--visible-height")).toBe("844px")
        expect(attributes.size).toBe(0)
        detach()
        vi.useRealTimers()
    })

    it("ファイルを選ぶ画面を開いている間は、見た目の位置を保ち、取り消したら合わせ直す", () => {
        vi.useFakeTimers()
        const viewport = Object.assign(new EventTarget(), {
            offsetTop: 40,
            height: 400,
            scale: 1,
        })
        stubBrowser(viewport)
        const { values, attributes, element } = fakeElement()
        const detach = attachVisibleArea(element)
        // この要素は matches が常に真なので、ファイルの入力欄が押されたのと同じになる
        element.dispatchEvent(new Event("focusout"))
        element.dispatchEvent(new Event("click"))
        Object.assign(viewport, { offsetTop: 0, height: 844 })
        viewport.dispatchEvent(new Event("resize"))
        vi.advanceTimersByTime(2000)
        expect(Object.fromEntries(values)).toEqual({
            "--visible-top": "0px",
            "--visible-height": "400px",
        })
        expect(attributes.has("data-keyboard-open")).toBe(true)

        element.dispatchEvent(new Event("cancel"))
        expect(values.get("--visible-height")).toBe("844px")
        expect(attributes.size).toBe(0)
        detach()
        vi.useRealTimers()
    })

    it("visualViewport がなければ何もしない", () => {
        vi.stubGlobal("window", {})
        const { values, element } = fakeElement()
        attachVisibleArea(element)()
        expect(values.size).toBe(0)
    })
})
