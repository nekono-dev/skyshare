/**
 * スマホで本文を入力している間だけ、入力に使わない部品を隠すことを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

const openSheet = async (page: Page) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await page.getByRole("button", { name: "新規投稿", exact: true }).tap()
    const dialog = page.getByRole("dialog", { name: "投稿フォーム" })
    await expect(dialog.locator("[data-post-body-editor]")).toBeFocused()
    return {
        dialog,
        editor: dialog.locator("[data-post-body-editor]"),
        settings: dialog.getByTestId("composer-settings-row"),
        targets: dialog.getByRole("radiogroup", { name: "投稿後に開く共有先" }),
    }
}

test("入力中は設定と共有先を隠し、離れると戻す。画像・文字数・投稿は残す", async ({
    page,
}) => {
    const { dialog, editor, settings, targets } = await openSheet(page)
    await expect(settings).toBeHidden()
    await expect(targets).toBeHidden()
    await expect(
        dialog.getByRole("button", { name: "写真・動画を追加" }),
    ).toBeVisible()
    await expect(dialog.getByText("Bluesky")).toBeVisible()
    await expect(dialog.getByTestId("composer-submit")).toBeInViewport({
        ratio: 1,
    })

    // 開いた直後の、高さの測り直しが終わるのを待つ
    await page.waitForTimeout(1200)
    // キーボードを出したときの高さで、文章が何行も見える
    await page
        .locator("[data-overlay-content]")
        .evaluate(element =>
            element.parentElement!.style.setProperty(
                "--visible-height",
                "453px",
            ),
        )
    await page.keyboard.insertText("長い文章です。\n".repeat(20))
    expect((await editor.boundingBox())!.height).toBeGreaterThan(130)
    const submit = (await dialog.getByTestId("composer-submit").boundingBox())!
    expect(submit.y + submit.height).toBeLessThanOrEqual(453)

    await dialog.getByRole("heading", { name: "新規投稿" }).tap()
    await editor.evaluate((element: HTMLElement) => element.blur())
    await expect(settings).toBeVisible()
    await expect(targets).toBeVisible()
    // 共有先は「投稿」の下に置き、「投稿」を画面の隅から離す
    const submitBox = (await dialog
        .getByTestId("composer-submit")
        .boundingBox())!
    expect((await targets.boundingBox())!.y).toBeGreaterThanOrEqual(
        submitBox.y + submitBox.height,
    )
    await editor.tap()
    await expect(settings).toBeHidden()
})

test("入力中に、そのまま「投稿」を押せる", async ({ page }) => {
    const { dialog } = await openSheet(page)
    await page.keyboard.insertText("そのまま投稿")
    await dialog.getByTestId("composer-submit").tap()
    await expect(
        page.locator("article").filter({ hasText: "そのまま投稿" }),
    ).toBeVisible()
})

test("一覧の上に固定したフォームと、広い画面では、入力中も隠さない", async ({
    page,
}) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    for (const width of [390, 1200]) {
        await page.setViewportSize({ width, height: 844 })
        await page.locator("[data-post-body-editor]").first().click()
        await page.waitForTimeout(400)
        await expect(page.getByTestId("composer-settings-row")).toBeVisible()
    }
})
