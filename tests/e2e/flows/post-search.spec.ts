/**
 * Verifies searching own posts from the home timeline.
 */
import { expect, test } from "@playwright/test"
import { loginWithAppPassword } from "./support"

test.describe("post search", () => {
    test("finds a post by part of its text and returns to the timeline", async ({
        page,
    }) => {
        // 他の実行で作られた投稿と区別できる本文にする
        const text = `E2E 検索の対象 ${Date.now()}`
        await loginWithAppPassword(page)
        await page.goto("/post/")
        await page.waitForLoadState("networkidle")
        const body = page.locator('[contenteditable="true"]').first()
        await body.click()
        await page.keyboard.type(text)
        const created = page.waitForResponse(
            res =>
                res.url().endsWith("/v2/entry/") &&
                res.request().method() === "POST",
        )
        await page.getByTestId("composer-submit").click()
        expect((await created).status()).toBe(200)

        await page.goto("/")
        await page.waitForLoadState("networkidle")
        await page.getByRole("button", { name: "検索", exact: true }).click()
        const input = page.getByRole("textbox", { name: "検索する語" })
        await input.fill("索の対 存在しない語")
        await input.press("Enter")

        const card = page.getByRole("article").filter({ hasText: text })
        await expect(card).toBeVisible()
        await expect(card.locator("mark").first()).toHaveText("索の対")

        await page.getByRole("combobox", { name: "複数の語の扱い" }).click()
        await page.getByRole("option", { name: "すべて含む" }).click()
        await expect(page.getByText("一致する投稿はありません。")).toBeVisible()

        await page.getByRole("button", { name: "閉じる", exact: true }).click()
        await expect(input).toBeHidden()
        await expect(page.getByText("一致する投稿はありません。")).toBeHidden()
    })
})
