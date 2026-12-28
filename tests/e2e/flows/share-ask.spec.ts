/**
 * 「投稿時に選択」にすると、一覧に出た新しい投稿で共有先が開くことを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

let opened: string[] = []

const open = async (page: Page) => {
    opened = []
    await page.context().route(
        url => url.hostname !== "localhost",
        route => {
            opened.push(decodeURIComponent(route.request().url()))
            return route.abort()
        },
    )
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
}
const post = async (page: Page, text: string) => {
    // 押せるのは、ラジオボタンを包む見た目のほう
    await page
        .locator("label")
        .filter({ has: page.getByRole("radio", { name: "投稿時に選択" }) })
        .click()
    await page.locator("[data-post-body-editor]").first().click()
    await page.keyboard.type(text)
    await page.getByTestId("composer-submit").click()
}
const dialogTarget = (page: Page) =>
    page.getByRole("dialog").getByRole("button", { name: "X に投稿" })

for (const width of [390, 1200])
    test(`投稿すると、新しい投稿で共有先が開き、画面の中に入る（幅${width}px）`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 844 })
        await open(page)
        await post(page, "その場で選ぶ投稿")
        const card = page
            .locator("article")
            .filter({ hasText: "その場で選ぶ投稿" })
        const target = card.getByRole("button", { name: "X に投稿" })
        await expect(target).toBeInViewport({ ratio: 1 })
        await expect(page.getByRole("dialog")).toHaveCount(0)
        const popup = page.waitForEvent("popup")
        await target.click()
        await (await popup).close()
        await expect
            .poll(() =>
                opened.some(
                    url =>
                        url.includes("x.com") &&
                        url.includes("その場で選ぶ投稿"),
                ),
            )
            .toBe(true)

        // 閉じると普段の行に戻り、もう一度開ける
        await card.getByRole("button", { name: "共有を閉じる" }).click()
        await expect(target).toHaveCount(0)
        await card.getByRole("button", { name: "共有", exact: true }).click()
        await expect(target).toBeVisible()
    })

test("検索中に投稿したときは、ダイアログで選ぶ", async ({ page }) => {
    await open(page)
    await page.getByRole("button", { name: "検索", exact: true }).click()
    const input = page.getByRole("textbox", { name: "検索する語" })
    await input.fill("港町")
    await input.press("Enter")
    await expect(page.getByText(/1件一致/)).toBeVisible()
    await post(page, "検索中の投稿")
    await expect(dialogTarget(page)).toBeVisible()
})

test("一覧を隠しているときは、ダイアログで選ぶ", async ({ page }) => {
    await page.addInitScript(() =>
        localStorage.setItem("timelineHidden", "true"),
    )
    await open(page)
    await post(page, "一覧を隠した投稿")
    await expect(dialogTarget(page)).toBeVisible()
})
