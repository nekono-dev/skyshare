/**
 * ダイアログを閉じたあと、画面上端の固定要素がページの背景色を持つ帯に戻ることを確認する。
 * iOS の Safari はこの色をステータスバーに使う（Safari 自体の表示は自動テストでは確かめられない）。
 */
import { expect, test, type Page } from "@playwright/test"
import { loginWithAppPassword } from "./support"

/** Safari と同じ位置（上端の中央から 4px 内側）で、一番上にある要素を調べる。Safari は pointer-events を無視する */
const topEdge = (page: Page) =>
    page.evaluate(() => {
        const strip = document.querySelector<HTMLElement>(
            '[data-testid="status-bar-tint"]',
        )!
        strip.style.pointerEvents = "auto"
        const hit = document.elementFromPoint(window.innerWidth / 2, 4)
        strip.style.pointerEvents = ""
        return hit === strip ? "strip" : (hit?.getAttribute("role") ?? "other")
    })

test("ダイアログを閉じると、上端はページの背景色の帯に戻る", async ({
    page,
}) => {
    test.setTimeout(90_000)
    await loginWithAppPassword(page)
    await page.goto("/post/")
    await page.waitForLoadState("networkidle")

    const strip = page.getByTestId("status-bar-tint")
    await expect(strip).toHaveCSS("background-color", "rgb(255, 255, 255)")
    // 画面には何も描かず、操作も妨げない
    await expect(strip).toHaveCSS("background-clip", "text")
    await expect(strip).toHaveCSS("pointer-events", "none")
    // Safari が判定から外す大きさ（高さ 10px 以下・幅 90% 未満）にならない
    const box = (await strip.boundingBox())!
    expect(box.height).toBeGreaterThan(10)
    expect(box.width).toBeGreaterThan(page.viewportSize()!.width * 0.9)
    expect(await topEdge(page)).toBe("strip")

    await page.getByRole("button", { name: "誰でも反応可能" }).click()
    await expect.poll(() => topEdge(page)).toBe("presentation")
    await page.keyboard.press("Escape")
    await expect.poll(() => topEdge(page)).toBe("strip")
})
