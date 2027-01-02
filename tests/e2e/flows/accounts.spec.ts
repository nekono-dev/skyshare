/**
 * ログアウトの前にその場で確認することと、表示テーマの切り替えボタンを確かめる。
 */
import { expect, test } from "@playwright/test"
import { hasSessionCookie, loginWithAppPassword } from "./support"

test.describe("accounts", () => {
    test("ログアウトは、その場で確認してから行う", async ({
        page,
        context,
    }) => {
        await loginWithAppPassword(page)
        await page.goto("/accounts/")
        const logout = page.getByRole("button", { name: "ログアウト" })
        await logout.click()
        const panel = page.getByRole("group", { name: "ログアウト" })
        await expect(panel).toContainText(
            "@alice.test からログアウトしますか？",
        )
        await expect(logout.first()).toHaveAttribute("aria-expanded", "true")

        // やめれば、ログインしたまま
        await panel.getByRole("button", { name: "キャンセル" }).click()
        await expect(panel).toHaveCount(0)
        expect(await hasSessionCookie(context)).toBe(true)

        await logout.click()
        await panel.getByRole("button", { name: "ログアウト" }).click()
        await expect(page).toHaveURL(/\/login\/$/)
        expect(await hasSessionCookie(context)).toBe(false)
    })
})

test.describe("theme", () => {
    test("切り替えボタンで選んだテーマが反映され、読み込み直しても残る", async ({
        page,
    }) => {
        await page.goto("/settings/?guest=1")
        await page.waitForLoadState("networkidle")
        const theme = page.getByRole("radiogroup", { name: "表示テーマ" })
        await expect(
            theme.getByRole("radio", { name: "システム" }),
        ).toBeChecked()
        await theme.getByText("ダーク").click()
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")

        await page.reload()
        await expect(theme.getByRole("radio", { name: "ダーク" })).toBeChecked()

        // 矢印キーでも選べる
        await theme.getByRole("radio", { name: "ダーク" }).focus()
        await page.keyboard.press("ArrowLeft")
        await expect(page.locator("html")).toHaveAttribute(
            "data-theme",
            "light",
        )
    })
})
