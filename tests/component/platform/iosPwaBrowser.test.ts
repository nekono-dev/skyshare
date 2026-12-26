/**
 * iOS の PWA で、別ウィンドウで開くページが Safari 本体に渡ることを確かめる。
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import {
    openIntentPopup,
    preOpenPopupWindow,
} from "@/components/share/IntentShareDialog/openIntentPopup"
import {
    installSafariLinks,
    openInSafari,
    toSafariUrl,
} from "@/lib/platform/iosPwaBrowser"

const setNavigator = (standalone: boolean, maxTouchPoints: number): void => {
    Object.defineProperty(navigator, "standalone", {
        value: standalone,
        configurable: true,
    })
    Object.defineProperty(navigator, "maxTouchPoints", {
        value: maxTouchPoints,
        configurable: true,
    })
}

const setVisibility = (value: DocumentVisibilityState): void => {
    Object.defineProperty(document, "visibilityState", {
        value,
        configurable: true,
    })
}

let assign: ReturnType<typeof vi.fn>
let open: ReturnType<typeof vi.fn>

beforeEach(() => {
    vi.useFakeTimers()
    setVisibility("visible")
    assign = vi.fn()
    open = vi.fn(() => ({ opener: window }))
    vi.spyOn(window.location, "assign").mockImplementation(assign as never)
    vi.spyOn(window, "open").mockImplementation(open as never)
})
afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.replaceChildren()
})

test("http・https の URL だけを Safari 用に変える", () => {
    expect(toSafariUrl("https://x.com/a?b=1#c")).toBe(
        "x-safari-https://x.com/a?b=1#c",
    )
    expect(toSafariUrl("http://localhost/a")).toBe(
        "x-safari-http://localhost/a",
    )
    expect(toSafariUrl("mailto:a@example.com")).toBeNull()
    expect(toSafariUrl("javascript:alert(1)")).toBeNull()
})

test("画面が裏へ回れば成功、表に残れば失敗とする", async () => {
    const success = openInSafari("https://x.com/")
    setVisibility("hidden")
    document.dispatchEvent(new Event("visibilitychange"))
    await expect(success).resolves.toBe(true)

    setVisibility("visible")
    const failure = openInSafari("https://x.com/")
    await vi.advanceTimersByTimeAsync(2_000)
    await expect(failure).resolves.toBe(false)
})

test("iOS の PWA では待機画面を開かず、共有先を Safari に渡す", async () => {
    setNavigator(true, 5)
    expect(preOpenPopupWindow()).toBeNull()
    const result = openIntentPopup("https://x.com/intent/tweet?text=a")
    await vi.advanceTimersByTimeAsync(2_000)
    await result
    expect(open).not.toHaveBeenCalled()
    expect(assign).toHaveBeenCalledWith(
        "x-safari-https://x.com/intent/tweet?text=a",
    )
})

test.each([
    ["通常のブラウザ", false, 5],
    ["Mac のアプリ", true, 0],
])("%s では従来どおり window.open を使う", (_, standalone, touch) => {
    setNavigator(standalone, touch)
    preOpenPopupWindow()
    expect(open).toHaveBeenCalledWith("/jump/", "_blank")
    expect(openIntentPopup("https://x.com/")).toBe(true)
    expect(open).toHaveBeenCalledWith("https://x.com/", "_blank")
    expect(assign).not.toHaveBeenCalled()
})

/** リンクを押し、既定の動作が止められたかを返す */
const click = (html: string): boolean => {
    document.body.innerHTML = html
    // 部品が伝播を止めても効くことを合わせて確かめる
    document.body.firstElementChild!.addEventListener("click", event =>
        event.stopPropagation(),
    )
    const event = new MouseEvent("click", { bubbles: true, cancelable: true })
    document.body.querySelector("span")!.dispatchEvent(event)
    return event.defaultPrevented
}

test("別ウィンドウのリンクだけを Safari に渡す", () => {
    const add = vi.spyOn(document, "addEventListener")
    setNavigator(false, 5)
    installSafariLinks()
    expect(add).not.toHaveBeenCalled()

    setNavigator(true, 5)
    installSafariLinks()
    expect(
        click(
            '<a href="https://example.com/entries/a/" target="_blank"><span>a</span></a>',
        ),
    ).toBe(true)
    expect(assign).toHaveBeenCalledWith(
        "x-safari-https://example.com/entries/a/",
    )

    assign.mockClear()
    expect(
        click('<a href="https://example.com/settings/"><span>a</span></a>'),
    ).toBe(false)
    expect(assign).not.toHaveBeenCalled()
})
