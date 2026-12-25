/**
 * Verifies the path from the login page through the introduction to the guest demo.
 */
import { expect, test } from "@playwright/test"

test.describe("guest demo", () => {
    test("goes from the login page to the demo and back to login", async ({
        page,
    }) => {
        await page.goto("/login/")
        await page.getByRole("link", { name: "Skyshareでできること" }).click()
        await expect(page).toHaveURL(/\/guest\/$/)
        await expect(
            page.getByRole("heading", { level: 1, name: /Blueskyへの投稿を/ }),
        ).toBeVisible()

        await page.getByRole("link", { name: "画面を試す" }).click()
        await expect(page).toHaveURL(/\/\?guest=1$/)
        await expect(page.getByText(/^お試し表示です/)).toBeVisible()
        for (const text of [
            /夕焼けの山を描きました/,
            /海へ行ってきました/,
            /星空を撮影しました/,
            /週末の旅行記です/,
        ]) {
            await expect(page.getByText(text).first()).toBeVisible()
        }

        await page.locator('[data-nav] a[href^="/entries/"]:visible').click()
        await expect(page).toHaveURL(/\/entries\/\?guest=1$/)
        await expect(page.getByText(/共有リンク（Entry）/)).toBeVisible()
        await expect(
            page.getByRole("link", { name: "Entryを開く" }),
        ).toHaveCount(2)

        await page.getByRole("link", { name: "ログイン", exact: true }).click()
        await expect(page).toHaveURL(/\/login\/$/)
    })

    for (const path of ["/?guest=1", "/entries/?guest=1"]) {
        test(`opens the demo page of the selected entry from ${path}`, async ({
            page,
            context,
        }) => {
            await page.goto(path)
            const links = page.getByRole("link", { name: "Entryを開く" })
            for (const [index, rkey, text] of [
                [0, "guestlinked", /夕焼けの山を描きました/],
                [1, "guestthread", /2日目は港町を散歩/],
            ] as const) {
                const opened = context.waitForEvent("page")
                await links.nth(index).click()
                const entryPage = await opened
                await expect(entryPage).toHaveURL(
                    `https://localhost:4321/entries/sample/${rkey}/`,
                )
                await expect(entryPage.getByText(text).first()).toBeVisible()
                await expect(
                    entryPage.getByTestId("entry-visual"),
                ).toBeVisible()
                await entryPage.close()
            }
        })
    }

    test("shows the demo entry in the browser language and 404 for unknown ones", async ({
        browser,
    }) => {
        const context = await browser.newContext({
            locale: "en-US",
            ignoreHTTPSErrors: true,
        })
        const page = await context.newPage()
        await page.goto("/entries/sample/guestlinked/")
        await expect(
            page.getByText(/I drew mountains at sunset/).first(),
        ).toBeVisible()
        const response = await page.goto("/entries/sample/missing/")
        expect(response?.status()).toBe(404)
        await context.close()
    })
})
