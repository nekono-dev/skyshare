/**
 * 添付した画像がリンクカードの形で並び、その場で説明文・並べ替え・取り外しができることを確かめる。
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"

const buffer = readFileSync(
    path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        "../../fixtures/images/sample.png",
    ),
)
const images = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
        name: `${i + 1}.png`,
        mimeType: "image/png",
        buffer,
    }))

const attach = async (page: Page, count: number) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await page.getByTestId("media-input").setInputFiles(images(count))
    await expect(page.getByTestId("image-thumb")).toHaveCount(count)
}
const thumb = (page: Page, index: number) =>
    page.getByRole("button", { name: new RegExp(`^画像${index}を編集`) })
const panel = (page: Page, index: number) =>
    page.getByRole("group", { name: `画像${index}`, exact: true })
const describeImage = async (page: Page, index: number, text: string) => {
    await thumb(page, index).click()
    await panel(page, index).getByRole("button", { name: "説明文" }).click()
    await panel(page, index).getByRole("textbox").fill(text)
    await panel(page, index).getByRole("button", { name: "適用" }).click()
    await panel(page, index).getByRole("button", { name: "閉じる" }).click()
}

test("押すと操作が開き、もう一度押すと閉じる。普段は閉じている", async ({
    page,
}) => {
    await attach(page, 2)
    await expect(panel(page, 1)).toHaveCount(0)
    await expect(page.getByText("2枚で作ります")).toBeVisible()
    // カードを左右に半分ずつ分ける
    const [left, right, card] = await Promise.all(
        [thumb(page, 1), thumb(page, 2), page.getByTestId("image-card")].map(
            async locator => (await locator.boundingBox())!,
        ),
    )
    expect(Math.abs(left.width - right.width)).toBeLessThan(2)
    expect(left.width + right.width).toBeGreaterThan(card.width - 6)
    expect(right.x).toBeGreaterThan(left.x + left.width - 2)
    await thumb(page, 1).click()
    await expect(panel(page, 1).getByText("カードの中")).toBeVisible()
    await expect(
        panel(page, 1).getByRole("button", { name: "前へ" }),
    ).toBeDisabled()
    await thumb(page, 1).click()
    await expect(panel(page, 1)).toHaveCount(0)

    // 「リンクカード」と書かれた帯を押しても、1 枚目が選ばれる
    await page
        .getByRole("button", { name: /^リンクカード 2\/10枚・2枚で作ります/ })
        .click()
    await panel(page, 1).getByRole("button", { name: "削除" }).click()
    await expect(page.getByTestId("image-thumb")).toHaveCount(1)
    await expect(panel(page, 1)).toHaveCount(0)
})

test("並べ替えた順番と説明文のまま投稿される", async ({ page }) => {
    await page.context().route(
        url => url.hostname !== "localhost",
        route => route.abort(),
    )
    // 共有リンクを作ると一覧はカード画像だけになるため、作らせずに個別の画像を見る
    await page.addInitScript(() =>
        localStorage.setItem("manualImageAttach", "true"),
    )
    await attach(page, 3)
    await describeImage(page, 1, "一枚目の説明")
    await describeImage(page, 3, "三枚目の説明")

    // 1 枚目を後ろへ 2 回動かす。操作の欄は、動かした画像についていく
    await thumb(page, 1).click()
    await panel(page, 1).getByRole("button", { name: "後ろへ" }).click()
    await panel(page, 2).getByRole("button", { name: "後ろへ" }).click()
    await expect(
        panel(page, 3).getByRole("button", { name: "後ろへ" }),
    ).toBeDisabled()
    await expect(
        page.getByRole("button", { name: "画像3を編集（説明文あり）" }),
    ).toBeVisible()

    await page.locator("[data-post-body-editor]").click()
    await page.keyboard.type("並べ替えの確認")
    const submit = page.getByTestId("composer-submit")
    await expect(submit).toBeEnabled()
    const popup = page.waitForEvent("popup")
    await submit.click()
    await (await popup).close()
    const alts = page
        .locator("article")
        .filter({ hasText: "並べ替えの確認" })
        .locator("img[alt$='の説明']")
    await expect(alts).toHaveCount(2)
    expect(
        await alts.evaluateAll(list => list.map(e => e.getAttribute("alt"))),
    ).toEqual(["三枚目の説明", "一枚目の説明"])
})

test("5 枚目からはカードの外に並び、前へ動かすとカードに入る", async ({
    page,
}) => {
    await attach(page, 6)
    const card = page.getByTestId("image-card")
    await expect(card.getByTestId("image-thumb")).toHaveCount(4)
    await expect(page.getByText("先頭の4枚で作ります")).toBeVisible()
    await expect(page.getByText(/^カードに入らない画像/)).toBeVisible()
    await thumb(page, 5).click()
    await expect(panel(page, 5).getByText("カードの外")).toBeVisible()
    await panel(page, 5).getByRole("button", { name: "前へ" }).click()
    await expect(panel(page, 4).getByText("カードの中")).toBeVisible()
})

test("「画像を自分で添付する」がオンなら、カードを作らないと示す", async ({
    page,
}) => {
    await page.addInitScript(() =>
        localStorage.setItem("manualImageAttach", "true"),
    )
    await attach(page, 1)
    await expect(page.getByText("リンクカードは作りません")).toBeVisible()
    await expect(
        page.getByRole("button", { name: "リンクカードを調整" }),
    ).toHaveCount(0)
})
