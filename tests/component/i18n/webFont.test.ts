/**
 * Web フォントの適用の時機（既定言語はすぐ、それ以外は翻訳の後）を確かめる。
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, expect, test, vi } from "vitest"

const locale = vi.hoisted(() => ({ value: "ja" }))
vi.mock("@/lib/i18n/store", () => ({ getLocale: () => locale.value }))

import { activateWebFont } from "@/lib/i18n/webFont"

const setup = (islands: number): HTMLLinkElement => {
    const link = document.createElement("link")
    link.setAttribute("data-web-font", "")
    link.media = "print"
    // 読み込みが済んだ状態にする
    Object.defineProperty(link, "sheet", { value: {} })
    document.head.replaceChildren(link)
    document.body.innerHTML = "<astro-island ssr></astro-island>".repeat(
        islands,
    )
    return link
}

/** Astro と同じく、`ssr` 属性を外してから、親へ伝わらない通知を出す。 */
const hydrateNext = (): void => {
    const island = document.querySelector("astro-island[ssr]")!
    island.removeAttribute("ssr")
    island.dispatchEvent(new CustomEvent("astro:hydrate"))
}

beforeEach(() => {
    vi.useFakeTimers()
})
afterEach(() => {
    vi.useRealTimers()
})

test("日本語の表示では、部品の起動を待たずに適用する", async () => {
    locale.value = "ja"
    const link = setup(1)
    await activateWebFont()
    expect(link.media).toBe("all")
})

test("英語の表示では、すべての部品が起動した後に適用する", async () => {
    locale.value = "en"
    const link = setup(2)
    const done = activateWebFont()
    hydrateNext()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(link.media).toBe("print")
    hydrateNext()
    await vi.advanceTimersByTimeAsync(1_000)
    await done
    expect(link.media).toBe("all")
})

test("部品が起動しないままでも、時間が過ぎれば適用する", async () => {
    locale.value = "en"
    const link = setup(1)
    const done = activateWebFont()
    await vi.advanceTimersByTimeAsync(5_000)
    await done
    expect(link.media).toBe("all")
})
