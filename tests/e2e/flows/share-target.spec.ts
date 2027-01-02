/**
 * 投稿後に開く共有先を、投稿フォームと設定画面のどちらでも選べることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

const groupOf = (page: Page) =>
    page.getByRole("radiogroup", { name: "投稿後に開く共有先" })
const open = async (page: Page, path: string) => {
    await page.goto(`${path}?guest=1`)
    await page.waitForLoadState("networkidle")
}

test("投稿フォームで選んだ共有先が、設定画面と次に開いたときに引き継がれる", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, "/")
    const group = groupOf(page)
    await expect(group.getByRole("radio")).toHaveCount(6)
    await expect(
        group.getByRole("radio", { name: "共有メニュー" }),
    ).toBeChecked()
    await expect(page.getByText("投稿後に共有メニューを開く")).toBeVisible()

    // 狭い画面ではアイコンだけ。押せる大きさは保つ
    await expect(group.getByText("タイッツー")).toBeHidden()
    await group.locator("label").nth(3).click()
    await expect(page.getByText("投稿後にタイッツーを開く")).toBeVisible()

    await open(page, "/settings/")
    await expect(
        groupOf(page).getByRole("radio", { name: "タイッツー" }),
    ).toBeChecked()
    await groupOf(page).locator("label").nth(0).click()

    await open(page, "/")
    await expect(
        group.getByRole("radio", { name: "共有メニュー" }),
    ).toBeChecked()
})

test("広い画面では、名前も並べて 1 列に収まる", async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 844 })
    for (const path of ["/", "/settings/"]) {
        await open(page, path)
        const group = groupOf(page)
        await expect(group.getByText("Misskey")).toBeVisible()
        const overflow = await group.evaluate(
            element => element.scrollWidth - element.clientWidth,
        )
        expect(overflow).toBeLessThanOrEqual(0)
    }
})
