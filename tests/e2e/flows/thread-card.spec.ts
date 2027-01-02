/**
 * スレッドでリンクカードの見た目になる投稿が 1 つだけで、投稿や画像を抜くと次の投稿へ移ることを確かめる。
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../..",
)
const image = (name: string) => ({
    name,
    mimeType: "image/png",
    buffer: readFileSync(path.join(ROOT, "tests/fixtures/images/sample.png")),
})
const attach = (page: Page, count = 1) =>
    page
        .getByTestId("media-input")
        .last()
        .setInputFiles(
            Array.from({ length: count }, (_, i) => image(`${i}.png`)),
        )
const visible = (page: Page, testId: string) =>
    page.getByTestId(testId).filter({ visible: true })
const summary = (page: Page, text: string) =>
    visible(page, "segment-summary").filter({ hasText: text })
/** 編集中の投稿に文字を入れる */
const type = async (page: Page, text: string) => {
    await visible(page, "composer-submit").waitFor()
    await page
        .locator("[data-post-body-editor]")
        .filter({ visible: true })
        .click()
    await page.keyboard.type(text)
}
const addPost = (page: Page) =>
    page
        .getByRole("button", { name: "スレッドに追加" })
        .filter({ visible: true })
        .click()

test("カードになるのは、画像のある最も上の投稿だけ。抜くと次の投稿へ移る", async ({
    page,
}) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await type(page, "文字だけ")
    await addPost(page)
    await type(page, "二件目")
    await attach(page, 2)
    // 1 件目に画像がなければ、2 件目がカードになる
    await expect(visible(page, "image-card")).toBeVisible()
    await addPost(page)
    await type(page, "三件目")
    await attach(page, 3)
    await expect(visible(page, "image-plain")).toContainText(
        "リンクカードは2件目の投稿から作ります",
    )
    await expect(visible(page, "image-card")).toHaveCount(0)
    await expect(visible(page, "card-tag")).toHaveCount(1)
    await expect(summary(page, "二件目").getByTestId("card-tag")).toBeVisible()

    // さらに下の投稿も、普通の画像のまま並べる
    await addPost(page)
    await type(page, "四件目")
    await attach(page)
    await expect(visible(page, "image-plain")).toBeVisible()
    await expect(
        page
            .getByRole("button", { name: "リンクカードを調整" })
            .filter({ visible: true }),
    ).toHaveCount(0)

    // カードの投稿を抜くと、次に近い三件目がカードになる
    await summary(page, "二件目")
        .getByRole("button", { name: "このセグメントを削除" })
        .click()
    await expect(summary(page, "三件目").getByTestId("card-tag")).toBeVisible()
    await expect(visible(page, "image-plain")).toContainText(
        "リンクカードは2件目の投稿から作ります",
    )
    await summary(page, "三件目").click()
    await expect(visible(page, "image-card")).toContainText("3枚で作ります")
    await expect(visible(page, "image-thumb")).toHaveCount(3)

    // 1 件目に画像を付けると、カードは 1 件目へ移る
    await summary(page, "文字だけ").click()
    await page
        .getByTestId("media-input")
        .first()
        .setInputFiles(image("first.png"))
    await expect(visible(page, "image-card")).toBeVisible()
    await expect(visible(page, "card-tag")).toHaveCount(0)
    await summary(page, "三件目").click()
    await expect(visible(page, "image-plain")).toContainText("1件目")

    // その画像を外すと、三件目に戻る
    await summary(page, "文字だけ").click()
    await page
        .getByRole("button", { name: /^画像1を編集/ })
        .filter({ visible: true })
        .click()
    await page
        .getByRole("group", { name: "画像1", exact: true })
        .getByRole("button", { name: "削除" })
        .click()
    await expect(summary(page, "三件目").getByTestId("card-tag")).toBeVisible()
})
