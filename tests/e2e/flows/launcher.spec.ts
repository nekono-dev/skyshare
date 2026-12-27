/**
 * 新規投稿の画面の開き方と、スマホ幅の新規投稿ボタンの出し方を確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

const dialogOf = (page: Page) =>
    page.getByRole("dialog", { name: "投稿フォーム" })
const buttonOf = (page: Page) =>
    page.getByRole("button", { name: "新規投稿", exact: true })

const openTimeline = async (page: Page) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
}

test.describe("post launcher", () => {
    test.describe("スマホ幅", () => {
        test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

        test("画面いっぱいに開き、中身が増えても上端が動かず、×で閉じる", async ({
            page,
        }) => {
            await openTimeline(page)
            await buttonOf(page).click()
            const dialog = dialogOf(page)
            const heading = dialog.getByRole("heading", { name: "新規投稿" })
            await expect(heading).toBeVisible()

            const content = page.locator("[data-overlay-content]")
            await expect
                .poll(() => content.boundingBox())
                .toEqual({ x: 0, y: 0, width: 390, height: 844 })
            const top = (await heading.boundingBox())!.y
            await dialog.getByRole("button", { name: "詳細オプション" }).click()
            await page.keyboard.type("本文")
            expect((await heading.boundingBox())!.y).toBe(top)

            await dialog.getByRole("button", { name: "閉じる" }).click()
            await expect(dialog).toHaveCount(0)
        })

        test("フォームと重なる間だけ、新規投稿のボタンを隠す", async ({
            page,
        }) => {
            await openTimeline(page)
            await expect(buttonOf(page)).toBeVisible()

            // フォームがボタンの高さまで届く、背の低い画面にする
            await page.setViewportSize({ width: 390, height: 480 })
            await expect(buttonOf(page)).toBeHidden()
            await page.evaluate(() => window.scrollTo(0, 600))
            await expect(buttonOf(page)).toBeVisible()

            // 上へ戻ると、また隠れる
            await page.evaluate(() => window.scrollTo(0, 0))
            await expect(buttonOf(page)).toBeHidden()
        })
    })

    test("広い画面では、中央に開く", async ({ page }) => {
        await page.setViewportSize({ width: 1200, height: 844 })
        await openTimeline(page)
        await buttonOf(page).click()
        await expect(dialogOf(page)).toBeVisible()
        const box = (await page
            .locator("[data-overlay-content]")
            .boundingBox())!
        // 中身の幅 640px に、余白と枠が付く
        expect(box.width).toBeLessThan(680)
        expect(box.y).toBeGreaterThan(0)
        expect(Math.round(box.x + box.width / 2)).toBe(600)
    })
})
