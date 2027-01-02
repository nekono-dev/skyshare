/**
 * クリエイターモードで、選んだ文字と本文全体の書体を変え、元に戻せることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

const editor = (page: Page) => page.locator("[data-post-body-editor]").first()
const opener = (page: Page) =>
    page
        .getByRole("button", { name: "特殊文字", exact: true })
        .filter({ visible: true })
const panel = (page: Page) => page.getByRole("group", { name: "特殊文字" })
const style = (page: Page, name: string) =>
    panel(page).getByRole("button", { name, exact: true })

test("ふだんは出ず、モードをオンにすると選んだ文字の書体を変えられる", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1100, height: 844 })
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await expect(opener(page)).toHaveCount(0)
    await page.evaluate(() => localStorage.setItem("creatorMode", "true"))
    await page.reload()
    await page.waitForLoadState("networkidle")

    await opener(page).click()
    await expect(style(page, "太字")).toBeDisabled()
    await editor(page).click()
    await page.keyboard.type("New art 夏 #tag")
    await expect(panel(page)).toContainText("本文全体")

    // 先頭の New だけを選ぶ
    await page.keyboard.press("Home")
    for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight")
    await expect(panel(page)).toContainText("選んだ文字")
    await expect(style(page, "太字")).toContainText("𝗡𝗲𝘄")
    // 短い文字では書体の名前も出し、入りきらない長さでは省く
    const name = style(page, "太字").getByText("太字", { exact: true })
    await expect(name).toBeVisible()
    await style(page, "太字").click()
    await expect(editor(page)).toHaveText("𝗡𝗲𝘄 art 夏 #tag")
    // 選んだままなので、続けて別の書体を試せる
    await style(page, "筆記体").click()
    await expect(editor(page)).toHaveText("𝓝𝓮𝔀 art 夏 #tag")
    await expect(editor(page)).toBeFocused()

    // 選択をやめると本文全体に効く。ハッシュタグは変わらない
    await page.keyboard.press("End")
    await page.keyboard.type(" and some more words")
    await expect(name).toBeHidden()
    for (let i = 0; i < 20; i++) await page.keyboard.press("Backspace")
    await style(page, "等幅").click()
    await expect(editor(page)).toHaveText("𝙽𝚎𝚠 𝚊𝚛𝚝 夏 #tag")
    await panel(page).getByRole("button", { name: "元に戻す" }).click()
    await expect(editor(page)).toHaveText("New art 夏 #tag")
    await expect(
        panel(page).getByRole("button", { name: "元に戻す" }),
    ).toBeDisabled()

    await style(page, "袋文字").click()
    await panel(page).getByRole("button", { name: "閉じる" }).click()
    await expect(panel(page)).toHaveCount(0)
    await page.getByTestId("composer-submit").first().click()
    await expect(
        page.locator("article").filter({ hasText: "ℕ𝕖𝕨 𝕒𝕣𝕥 夏" }),
    ).toBeVisible()
})

test("スマホでは下から出る画面で開き、選んだ文字を変えた後、選択したまま入力に戻る", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/?guest=1")
    await page.evaluate(() => localStorage.setItem("creatorMode", "true"))
    await page.reload()
    await page.waitForLoadState("networkidle")
    await editor(page).click()
    await page.keyboard.type("New art")
    await page.keyboard.press("Home")
    for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight")
    await opener(page).click()

    const sheet = page.getByRole("dialog", { name: "特殊文字" })
    await expect(sheet).toContainText("選んだ文字")
    // キーボードを閉じて、下から出る画面が隠れないようにする
    await expect(editor(page)).not.toBeFocused()
    await sheet.getByRole("button", { name: "太字", exact: true }).click()
    await expect(editor(page)).toHaveText("𝗡𝗲𝘄 art")
    await sheet.getByRole("button", { name: "筆記体", exact: true }).click()
    await expect(editor(page)).toHaveText("𝓝𝓮𝔀 art")
    await sheet.getByRole("button", { name: "閉じる" }).click()
    await expect(sheet).toHaveCount(0)
    await expect(editor(page)).toBeFocused()
    await page.keyboard.type("Old")
    await expect(editor(page)).toHaveText("Old art")
})
