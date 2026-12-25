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
})
