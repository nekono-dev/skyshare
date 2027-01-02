/**
 * 投稿一覧のリンクカードで、題名が画像に重なり、リンクカードだけの投稿も共有できることを確かめる。
 */
import { expect, test } from "@playwright/test"

test("本文のないリンクカードだけの投稿が一覧に出て、共有文に URL が入る", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route(/\/v1\/extract\?/, route =>
        route.fulfill({
            headers: { "access-control-allow-origin": "*" },
            json: {
                title: "記事の題名",
                description: "説明",
                image: "/materials/sample-og.png",
            },
        }),
    )
    const opened: string[] = []
    await page.context().route(
        url => url.hostname === "x.com",
        route => {
            opened.push(decodeURIComponent(route.request().url()))
            return route.abort()
        },
    )
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    const editor = page.locator("[data-post-body-editor]").first()
    await editor.click()
    await page.keyboard.type("https://example.com/article ")
    await page.getByRole("button", { name: "リンクカードを取得" }).click()
    await expect(page.getByTestId("ogp-preview")).toBeVisible()
    await editor.click()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.press("Backspace")
    // 投稿した直後に開く X の画面は、後で「共有」から開くものと取り違えないよう、先に閉じる
    const autoPopup = page.waitForEvent("popup")
    await page.getByTestId("composer-submit").first().click()
    await (await autoPopup).close()
    opened.length = 0

    const card = page
        .locator("article")
        .filter({ has: page.getByTestId("post-link-card") })
    const link = card.getByTestId("post-link-card")
    await expect(link).toHaveAttribute("href", "https://example.com/article")
    await expect(link.getByTestId("image-overlay-title")).toHaveText(
        "記事の題名",
    )
    await expect(link).toContainText("example.com")
    await expect(card).toHaveCSS("opacity", "1")

    // 投稿の直後に共有先が開いていれば閉じ、一覧の「共有」から開き直す
    const close = card.getByRole("button", { name: "共有を閉じる" })
    if (await close.isVisible()) await close.click()
    await card.getByRole("button", { name: "共有", exact: true }).click()
    const popup = page.waitForEvent("popup")
    await card.getByRole("button", { name: "X に投稿" }).click()
    await (await popup).close()
    await expect
        .poll(() => opened.at(-1) ?? "")
        .toContain("https://example.com/article")
})
