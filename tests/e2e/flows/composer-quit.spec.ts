/**
 * 残りの文字数の表示と、書きかけをやめる前の確認が、その場で開くことを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

const editorOf = (page: Page) => page.locator("[data-post-body-editor]")
const panelOf = (page: Page) =>
    page.getByRole("group", {
        name: "書きかけの投稿を下書きに保存しますか？",
    })

/** 文字数。置き場所は幅で変わるため、見えているほうを調べる */
const counter = (page: Page, text: string) =>
    page.getByText(text).filter({ visible: true })

const write = async (page: Page, text: string) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await editorOf(page).click()
    await page.keyboard.type(text)
}

test.describe("composer quit", () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test("残りの文字数を出し、上限を超えると負の数で知らせる", async ({
        page,
    }) => {
        await write(page, "あいう")
        await expect(counter(page, "Bluesky 297")).toBeVisible()
        await expect(counter(page, "X 137")).toBeVisible()
        await page.keyboard.insertText("え".repeat(300))
        const over = counter(page, "Bluesky -3")
        await expect(over).toHaveAttribute("data-state", "error")

        // 超えている間は、理由を出して投稿を止める
        const submit = page.getByTestId("composer-submit")
        const reason = page.getByText("300文字を超えているため、投稿できません")
        await expect(submit).toBeDisabled()
        await expect(reason).toBeVisible()
        for (let i = 0; i < 3; i++) await page.keyboard.press("Backspace")
        await expect(submit).toBeEnabled()
        await expect(reason).toHaveCount(0)
    })

    test("キャンセルのすぐ下に確認が開き、続けることも、破棄することもできる", async ({
        page,
    }) => {
        await write(page, "やめるかもしれない")
        const cancel = page.getByRole("button", { name: "キャンセル" })
        await cancel.click()
        await expect(page.getByRole("dialog")).toHaveCount(0)
        const gap =
            (await panelOf(page).boundingBox())!.y -
            (await cancel.boundingBox())!.y
        expect(gap).toBeGreaterThan(0)
        expect(gap).toBeLessThan(80)

        await page.getByRole("button", { name: "編集を続ける" }).click()
        await expect(panelOf(page)).toHaveCount(0)
        await expect(editorOf(page)).toHaveText("やめるかもしれない")

        await cancel.click()
        await panelOf(page).getByRole("button", { name: "破棄" }).click()
        await expect(editorOf(page)).toHaveText("")
        await expect(cancel).toHaveCount(0)
    })

    test("一覧を送った後に別のページへ移ろうとしても、確認が見える所に出る", async ({
        page,
    }) => {
        await write(page, "まだ残しておきたい")
        await page.evaluate(() => window.scrollTo(0, 1200))
        await page
            .locator('[data-nav="footer"]')
            .getByRole("link", { name: "設定" })
            .click()
        await expect(panelOf(page)).toBeInViewport()
        await expect(page).toHaveURL(/:4321\/\?guest=1$/)

        await panelOf(page).getByRole("button", { name: "破棄" }).click()
        await expect(page).toHaveURL(/\/settings\//)
    })
})
