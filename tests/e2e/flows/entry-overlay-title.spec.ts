/**
 * 投稿一覧で、Entry がある投稿の画像の左下に、Entry の題名が重なることを確かめる。
 */
import { expect, test } from "@playwright/test"

test("Entry がある投稿だけ、画像の左下に題名を重ねる。作成すると出る", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    const titles = page.getByTestId("image-overlay-title")
    await expect(titles).toHaveCount(1)
    await expect(titles).toHaveText("夕焼けの山を描きました！")

    // 画像の左下の角の内側に収まる
    const card = page.locator("article").filter({ has: titles })
    const image = (await card.locator("img[loading=lazy]").boundingBox())!
    const title = (await titles.boundingBox())!
    expect(title.x - image.x).toBeGreaterThan(0)
    expect(title.x - image.x).toBeLessThan(20)
    const below = image.y + image.height - (title.y + title.height)
    expect(below).toBeGreaterThan(0)
    expect(below).toBeLessThan(20)

    await page
        .getByRole("button", { name: /Skyshare Entryを作成/ })
        .first()
        .click()
    await expect(titles).toHaveCount(2)
})
