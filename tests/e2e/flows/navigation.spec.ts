/**
 * フッターとサイドバーが、現在地を示し、スクロールしても使えることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

const nav = (page: Page, kind: "footer" | "sidebar") =>
    page.locator(`[data-nav="${kind}"]`)

test.describe("navigation", () => {
    test.describe("スマホ幅", () => {
        test.use({ viewport: { width: 390, height: 844 } })

        test("フッターは、移動した先のアイコンだけを青くする", async ({
            page,
        }) => {
            await page.goto("/?guest=1")
            await page.waitForLoadState("networkidle")
            const footer = nav(page, "footer")
            const current = footer.locator('[aria-current="page"]')
            await expect(current).toHaveCount(1)
            await expect(current).toHaveAccessibleName("Post一覧")

            await footer.getByRole("link", { name: "設定" }).click()
            await expect(page).toHaveURL(/\/settings\//)
            await expect(current).toHaveAccessibleName("設定")
            await expect(current.locator('[data-nav-icon="active"]')).toHaveCSS(
                "opacity",
                "1",
            )
            await expect(current).toHaveCSS(
                "background-color",
                "rgba(0, 0, 0, 0)",
            )
        })
    })

    test("サイドバーは、一覧を送っても残り、そこから投稿と移動ができる", async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1200, height: 700 })
        await page.goto("/?guest=1")
        await page.waitForLoadState("networkidle")
        const sidebar = nav(page, "sidebar")
        await page.evaluate(() => window.scrollTo(0, 900))
        await expect
            .poll(() => page.evaluate(() => scrollY))
            .toBeGreaterThan(300)
        for (const name of ["Post一覧", "Entry一覧", "設定"])
            await expect(sidebar.getByRole("link", { name })).toBeInViewport({
                ratio: 1,
            })

        await sidebar.getByRole("button", { name: "新規投稿" }).click()
        const dialog = page.getByRole("dialog", { name: "投稿フォーム" })
        await expect(dialog).toBeInViewport()
        await page.keyboard.press("Escape")
        await sidebar.getByRole("link", { name: "設定" }).click()
        await expect(page).toHaveURL(/\/settings\//)
    })

    test("画面が低くても、サイドバーのすべての項目に届く", async ({ page }) => {
        await page.setViewportSize({ width: 1200, height: 260 })
        await page.goto("/?guest=1")
        await page.waitForLoadState("networkidle")
        const button = nav(page, "sidebar").getByRole("button", {
            name: "新規投稿",
        })
        await button.scrollIntoViewIfNeeded()
        await expect(button).toBeInViewport({ ratio: 1 })
    })
})
