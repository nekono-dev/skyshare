/**
 * 動画と URL のカードが画像と同じ見た目で出て、その場で編集・取り外しができることを確かめる。
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"
import { loginWithAppPassword } from "./support"

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../..",
)
/** 見本の動画の分割ファイルをつなぎ、1 つの動画ファイルにする */
const video = (name: string) => ({
    name,
    mimeType: "video/mp4",
    buffer: Buffer.concat(
        ["init.mp4", "segment0.m4s", "segment1.m4s", "segment2.m4s"].map(part =>
            readFileSync(
                path.join(ROOT, "public/materials/sample-video", part),
            ),
        ),
    ),
})
const open = async (page: Page) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
}
const attachVideo = async (page: Page) => {
    await page.getByTestId("media-input").setInputFiles(video("a.mp4"))
    await expect(card(page)).toBeVisible()
}
const card = (page: Page) => page.getByTestId("video-preview")
const panel = (page: Page) =>
    page.getByRole("group", { name: "動画", exact: true })

test("動画を押すと操作が開き、説明文は選び直しても残る。外すとカードごと消える", async ({
    page,
}) => {
    await open(page)
    await attachVideo(page)
    await expect(card(page)).toContainText("動画の1コマで作ります")
    await expect(panel(page)).toHaveCount(0)
    await page.getByRole("button", { name: "動画を編集" }).click()
    await expect(panel(page).getByRole("button", { name: "前へ" })).toHaveCount(
        0,
    )
    await panel(page).getByRole("button", { name: "説明文" }).click()
    await panel(page).getByRole("textbox").fill("星空の説明")
    await panel(page).getByRole("button", { name: "適用" }).click()
    const described = page.getByRole("button", {
        name: "動画を編集（説明文あり）",
    })
    await expect(described).toBeVisible()

    const picture = card(page).locator("img[src^='blob:']")
    const before = await picture.getAttribute("src")
    await page.getByTestId("video-reselect-input").setInputFiles(video("b.mp4"))
    await expect(picture).not.toHaveAttribute("src", before!)
    await expect(described).toBeVisible()

    await panel(page).getByRole("button", { name: "削除" }).click()
    await expect(card(page)).toHaveCount(0)
    await attachVideo(page)
    await expect(panel(page)).toHaveCount(0)
})

test("送信中は進み具合と、投稿できない理由を出す", async ({ page }) => {
    await loginWithAppPassword(page)
    // 送信の準備を止めたままにして、送信中の表示を見る
    await page.route(/\/video\/upload-token/, () => {})
    await page.goto("/post/")
    await page.waitForLoadState("networkidle")
    await attachVideo(page)
    await expect(
        card(page).getByRole("progressbar", {
            name: "動画のアップロード進捗",
        }),
    ).toBeVisible()
    await page.waitForTimeout(1000)
    await expect(page.getByText("アップロード中… 0%")).toBeVisible()
    await expect(page.getByTestId("composer-submit")).toBeDisabled()
    await expect(page.getByTestId("video-submit-reason")).toBeVisible()
})

test("動画のカードも、画像と同じ画面で加工できる", async ({ page }) => {
    await open(page)
    await attachVideo(page)
    const picture = card(page).locator("img[src^='blob:']")
    const before = await picture.getAttribute("src")
    await page.getByRole("button", { name: "リンクカードを調整" }).click()
    await page
        .getByTestId("mask-picker")
        .getByRole("button", { name: "モザイク" })
        .click()
    await page.getByRole("button", { name: "OK" }).click()
    await expect(picture).not.toHaveAttribute("src", before!)
})

test("URL のカードは、外すと取得のボタンに戻り、画像を付けると置き換わる", async ({
    page,
}) => {
    await page.route(/\/v1\/extract\?/, route =>
        route.fulfill({
            headers: { "access-control-allow-origin": "*" },
            json: {
                title: "記事",
                description: "説明",
                image: "/materials/sample-og.png",
            },
        }),
    )
    await open(page)
    await page.locator("[data-post-body-editor]").first().click()
    await page.keyboard.type("https://example.com/article ")
    const fetchButton = page.getByRole("button", { name: "リンクカードを取得" })
    const preview = page.getByTestId("ogp-preview")
    await fetchButton.click()
    await expect(preview).toContainText("example.comのリンクカード")
    await expect(fetchButton).toHaveCount(0)
    await page.getByRole("button", { name: "リンクカードを取り外す" }).click()
    await expect(preview).toHaveCount(0)

    await fetchButton.click()
    await expect(preview).toBeVisible()
    await page.getByTestId("media-input").setInputFiles({
        name: "a.png",
        mimeType: "image/png",
        buffer: readFileSync(
            path.join(ROOT, "tests/fixtures/images/sample.png"),
        ),
    })
    await expect(page.getByTestId("image-card")).toBeVisible()
    await expect(preview).toHaveCount(0)
    await expect(fetchButton).toHaveCount(0)
})
