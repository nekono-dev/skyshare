/**
 * クリエイターモードで、スレッドのどの投稿の画像からリンクカードを作るかを選べることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

const picture = async (page: Page, color: string) => ({
    name: `${color}.png`,
    mimeType: "image/png",
    buffer: Buffer.from(
        await page.evaluate(fill => {
            const canvas = document.createElement("canvas")
            canvas.width = 1200
            canvas.height = 630
            const context = canvas.getContext("2d")!
            context.fillStyle = fill
            context.fillRect(0, 0, 1200, 630)
            return canvas.toDataURL("image/png").split(",")[1]
        }, color),
        "base64",
    ),
})
const visible = (page: Page, testId: string) =>
    page.getByTestId(testId).filter({ visible: true })
const chooseButton = (page: Page) =>
    page
        .getByRole("button", { name: "この投稿の画像をリンクカードにする" })
        .filter({ visible: true })
const summary = (page: Page, text: string) =>
    visible(page, "segment-summary").filter({ hasText: text })

/** 赤い画像の一件目と、青い画像の二件目を書く */
const compose = async (page: Page) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    for (const [index, [text, color]] of [
        ["一件目", "rgb(255, 0, 0)"],
        ["二件目", "rgb(0, 0, 255)"],
    ].entries()) {
        if (index > 0)
            await page
                .getByRole("button", { name: "スレッドに追加" })
                .filter({ visible: true })
                .click()
        await page
            .locator("[data-post-body-editor]")
            .filter({ visible: true })
            .click()
        await page.keyboard.type(text)
        await page
            .getByTestId("media-input")
            .last()
            .setInputFiles(await picture(page, color))
        await expect(
            page
                .getByTestId(index === 0 ? "image-card" : "image-plain")
                .filter({ visible: true }),
        ).toBeVisible()
    }
}

test("二件目を選ぶと、その画像でカードができる", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("creatorMode", "true"))
    await page.setViewportSize({ width: 1100, height: 900 })
    await compose(page)
    // 画像の欄のすぐ下に出る
    const plain = (await visible(page, "image-plain").boundingBox())!
    const button = (await chooseButton(page).boundingBox())!
    expect(button.y - (plain.y + plain.height)).toBeLessThan(80)
    await chooseButton(page).click()
    await expect(visible(page, "image-card")).toBeVisible()
    await expect(chooseButton(page)).toHaveCount(0)
    await expect(summary(page, "一件目").getByTestId("card-tag")).toHaveCount(0)

    await visible(page, "composer-submit").click()
    const card = page.locator("article").filter({ hasText: "一件目" })
    await expect(card.getByTestId("image-overlay-title")).toBeVisible()
    const color = await card
        .locator("img[loading=lazy]")
        .first()
        .evaluate(async (image: HTMLImageElement) => {
            await image.decode()
            const canvas = document.createElement("canvas")
            canvas.width = canvas.height = 1
            const context = canvas.getContext("2d")!
            context.drawImage(image, 0, 0, 1, 1)
            return Array.from(context.getImageData(0, 0, 1, 1).data)
        })
    expect(color[2]).toBeGreaterThan(200)
    expect(color[0]).toBeLessThan(60)
})

test("選んだ投稿の画像を外すか、モードを切ると、自動に戻る", async ({
    page,
}) => {
    await page.addInitScript(() => {
        if (localStorage.getItem("creatorMode") === null)
            localStorage.setItem("creatorMode", "true")
    })
    await compose(page)
    await chooseButton(page).click()
    await page
        .getByRole("button", { name: "クリエイターモード（オン）" })
        .filter({ visible: true })
        .click()
    const toggle = page
        .getByRole("group", { name: "クリエイターモード", exact: true })
        .locator('label[for="setting-creatorMode"]')
        .last()
    await toggle.click()
    // ふだんは選べず、一件目からカードを作る
    await expect(visible(page, "image-plain")).toContainText("1件目")
    await expect(chooseButton(page)).toHaveCount(0)
    await expect(summary(page, "一件目").getByTestId("card-tag")).toBeVisible()
    await toggle.click()
    await expect(visible(page, "image-plain")).toContainText("1件目")

    await chooseButton(page).click()
    await page
        .getByRole("button", { name: /^画像1を編集/ })
        .filter({ visible: true })
        .click()
    await page
        .getByRole("group", { name: "画像1", exact: true })
        .getByRole("button", { name: "削除" })
        .click()
    await expect(summary(page, "一件目").getByTestId("card-tag")).toBeVisible()
})
