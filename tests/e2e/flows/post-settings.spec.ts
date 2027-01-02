/**
 * 返信・引用・ラベル・言語を 1 つの画面で変え、押すたびに反映されることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

const openTimeline = async (page: Page) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
}
const dialogOf = (page: Page) =>
    page.getByRole("dialog", { name: "投稿の設定" })

test.describe("post settings", () => {
    test("押すたびに反映され、閉じた後のボタンと、開き直した画面に残る", async ({
        page,
    }) => {
        await openTimeline(page)
        await page.getByRole("button", { name: "誰でも反応可能" }).click()
        const dialog = dialogOf(page)
        await dialog.getByRole("button", { name: "フォロワー" }).click()
        await expect(
            dialog.getByRole("radio", { name: "誰でも返信可能" }),
        ).not.toBeChecked()

        await dialog.getByRole("combobox", { name: "コンテンツラベル" }).click()
        await page.getByRole("option", { name: "ネタバレ" }).click()
        await dialog.getByRole("button", { name: "閉じる" }).click()
        await expect(dialog).toHaveCount(0)

        await page
            .getByRole("button", {
                name: /反応を制限しています・ネタバレ/,
            })
            .click()
        await expect(
            dialog.getByRole("button", { name: "フォロワー" }),
        ).toHaveAttribute("aria-pressed", "true")
        // アプリ全体の設定は、ここには出さない
        await expect(dialog.getByRole("switch")).toHaveCount(1)

        // 条件をすべて外すと「誰でも」に戻る
        await dialog.getByRole("button", { name: "フォロワー" }).click()
        await expect(
            dialog.getByRole("radio", { name: "誰でも返信可能" }),
        ).toBeChecked()
    })

    test("投稿の言語を、フォームの上でそのまま選べる", async ({ page }) => {
        await page.setViewportSize({ width: 1100, height: 800 })
        await openTimeline(page)
        const language = page.getByRole("combobox", { name: "投稿言語" })
        await expect(language).toHaveValue("日本語")
        await language.click()
        await language.fill("English")
        await page.getByRole("option", { name: "English" }).click()
        await expect(language).toHaveValue("English")
    })

    test("設定画面で選んだ既定の返信設定が、投稿フォームの初期値になる", async ({
        page,
    }) => {
        await page.goto("/settings/?guest=1")
        await page.waitForLoadState("networkidle")
        await page
            .getByRole("button", { name: "返信・引用のデフォルト設定を編集" })
            .click()
        const dialog = page.getByRole("dialog", {
            name: "返信・引用のデフォルト設定",
        })
        await dialog.getByText("返信不可").click()
        await page.keyboard.press("Escape")
        await expect(dialog).toHaveCount(0)

        await openTimeline(page)
        await expect(
            page.getByRole("button", { name: "反応を制限しています" }),
        ).toBeVisible()
    })
})
