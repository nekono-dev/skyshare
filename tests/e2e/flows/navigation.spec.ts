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

test.describe("tab speed", () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test("行き先のページを先に取ってあり、通信を待たずに移る", async ({
        page,
    }) => {
        const prefetched = page.waitForResponse(
            res => new URL(res.url()).pathname === "/settings/",
        )
        await page.goto("/?guest=1")
        await (await prefetched).finished()
        await page.waitForLoadState("networkidle")

        // ここから先は、行き先の HTML を取りに行っても返さない
        await page.route(/\/settings\/(\?.*)?$/, () => {})
        const settings = nav(page, "footer").getByRole("link", {
            name: "設定",
        })
        await settings.click()
        await expect(page).toHaveURL(/\/settings\//)
        await expect(settings).toHaveAttribute("aria-current", "page")
        // 移った先でも、部品が動く
        await page.getByText("ダーク", { exact: true }).click()
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
    })

    test("行き先がまだ手元に無くても、押した時点で現在地の色が変わる", async ({
        page,
    }) => {
        let release = () => {}
        const held = new Promise<void>(resolve => {
            release = resolve
        })
        await page.route(/\/entries\/(\?.*)?$/, async route => {
            await held
            await route.continue()
        })
        await page.goto("/?guest=1")
        const entries = nav(page, "footer").getByRole("link", {
            name: "Entry一覧",
        })
        await entries.click()
        await expect(entries).toHaveAttribute("aria-current", "page")
        await expect(page).toHaveURL(/:4321\/\?guest=1$/)
        release()
        await expect(page).toHaveURL(/\/entries\//)
    })
})
