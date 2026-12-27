/**
 * 一覧の上に固定した投稿フォームと、新規投稿の画面が、同じ書きかけの内容を扱うことを確かめる。
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../..",
)
const IMAGE = path.join(ROOT, "tests/fixtures/images/sample.png")

/** 見本の動画の分割ファイルをつなぎ、1 つの動画ファイルにする */
const videoFile = () => ({
    name: "clip.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.concat(
        ["init.mp4", "segment0.m4s", "segment1.m4s", "segment2.m4s"].map(name =>
            readFileSync(
                path.join(ROOT, "public/materials/sample-video", name),
            ),
        ),
    ),
})

const dialogOf = (page: Page) =>
    page.getByRole("dialog", { name: "投稿フォーム" })
const editorOf = (page: Page) => page.locator("[data-post-body-editor]")
const openLauncher = (page: Page) =>
    page
        .getByRole("button", { name: "新規投稿" })
        .filter({ visible: true })
        .click()

/** お試し表示の一覧を開き、描画の失敗を記録する */
const openTimeline = async (page: Page): Promise<string[]> => {
    const errors: string[] = []
    page.on("pageerror", error => errors.push(error.message))
    page.on("console", message => {
        if (/hydrat/i.test(message.text())) errors.push(message.text())
    })
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    return errors
}

test.describe("shared composer", () => {
    test("書きかけの本文と画像を引き継ぎ、画面を閉じても固定したフォームに残る", async ({
        page,
    }) => {
        const errors = await openTimeline(page)
        await expect(editorOf(page)).toHaveCount(1)
        await editorOf(page).click()
        await page.keyboard.type("書きかけ")
        await page
            .locator('input[type="file"][accept="image/*"]')
            .setInputFiles(IMAGE)
        const thumb = page.getByTestId("image-thumb").locator("img")
        await expect(thumb.first()).toBeVisible()
        const imageUrl = await thumb.first().getAttribute("src")

        await openLauncher(page)
        const dialog = dialogOf(page)
        await expect(dialog.locator("[data-post-body-editor]")).toHaveText(
            "書きかけ",
        )
        // 同じ画像の URL のままなら、画像は作り直されていない
        await expect(
            dialog.getByTestId("image-thumb").locator("img").first(),
        ).toHaveAttribute("src", imageUrl!)

        // 開いた直後から続きを書ける
        await page.keyboard.press("End")
        await page.keyboard.type("の続き")
        await page.keyboard.press("Escape")

        // 固定したフォームに残るため、確認は出さない
        await expect(page.getByRole("dialog")).toHaveCount(0)
        await expect(editorOf(page)).toHaveCount(1)
        await expect(editorOf(page)).toHaveText("書きかけの続き")
        await expect(thumb.first()).toHaveAttribute("src", imageUrl!)
        expect(errors).toEqual([])
    })

    test("新規投稿の画面から投稿すると、1 件だけ加わり、フォームが空に戻る", async ({
        page,
    }) => {
        await page.context().route(
            url => url.hostname !== "localhost",
            route => route.abort(),
        )
        await openTimeline(page)
        await editorOf(page).click()
        await page.keyboard.type("引き継いで投稿します")
        await openLauncher(page)
        const popup = page.waitForEvent("popup")
        await dialogOf(page).getByTestId("composer-submit").click()
        await (await popup).close()

        await expect(dialogOf(page)).toHaveCount(0)
        await expect(
            page.locator("article").filter({ hasText: "引き継いで投稿します" }),
        ).toHaveCount(1)
        await expect(editorOf(page)).toHaveText("")
    })

    test("動画の送信とスレッドを、画面を移しても続ける", async ({ page }) => {
        await openTimeline(page)
        await editorOf(page).click()
        await page.keyboard.type("1 件目")
        await page.getByRole("button", { name: "スレッドに追加" }).click()
        await editorOf(page).filter({ visible: true }).click()
        await page.keyboard.type("2 件目")
        await page
            .locator('input[type="file"][accept*="video/mp4"]')
            .last()
            .setInputFiles(videoFile())
        await expect(
            page.getByRole("button", { name: "動画を取り外す" }),
        ).toBeVisible()

        // 送信の途中で移しても、送信が終わって投稿できるようになる
        await openLauncher(page)
        const dialog = dialogOf(page)
        await expect(
            dialog.getByRole("button", { name: "動画を取り外す" }),
        ).toBeVisible()
        await expect(dialog.getByTestId("composer-submit")).toBeEnabled({
            timeout: 15_000,
        })
        await expect(
            dialog.getByTestId("segment-summary").filter({ visible: true }),
        ).toContainText("1 件目")

        await page.keyboard.press("Escape")
        await expect(dialog).toHaveCount(0)
        await expect(page.getByTestId("composer-submit")).toBeEnabled()
        await expect(
            page.getByRole("button", { name: "動画を取り外す" }),
        ).toBeVisible()
    })

    test("キャンセルは確認してから内容を消し、画面を閉じる", async ({
        page,
    }) => {
        await openTimeline(page)
        await openLauncher(page)
        await page.keyboard.type("やめる文章")
        await dialogOf(page).getByRole("button", { name: "キャンセル" }).click()
        await page.getByRole("button", { name: "破棄" }).click()

        await expect(dialogOf(page)).toHaveCount(0)
        await expect(editorOf(page)).toHaveText("")
    })

    test("フォームを固定していないときは、閉じる前に確認する", async ({
        page,
    }) => {
        await page.addInitScript(() =>
            localStorage.setItem("pinnedFormDisabled", "true"),
        )
        await openTimeline(page)
        await expect(editorOf(page)).toHaveCount(0)
        await openLauncher(page)
        await page.keyboard.type("失いたくない文章")
        await page.keyboard.press("Escape")

        await expect(
            page.getByRole("button", { name: "下書きを保存" }),
        ).toBeVisible()
        await page.getByRole("button", { name: "編集を続ける" }).click()
        await expect(editorOf(page)).toHaveText("失いたくない文章")
    })

    for (const width of [390, 1200])
        test(`新規投稿の画面を開いて閉じても、後ろの一覧の位置が動かない（幅 ${width}px）`, async ({
            page,
        }) => {
            await page.setViewportSize({ width, height: 844 })
            await openTimeline(page)
            const heading = page.getByRole("heading", { name: "投稿一覧" })
            const top = async () => Math.round((await heading.boundingBox())!.y)
            const before = await top()
            // スマホ幅のボタンは名前を持たないため、開閉の状態を持つボタンとして探す
            await page
                .locator("button[aria-expanded=false]:has(img)")
                .filter({ visible: true })
                .first()
                .click()
            await expect(dialogOf(page)).toBeVisible()
            expect(await top()).toBe(before)
            await page.keyboard.press("Escape")
            await expect(dialogOf(page)).toHaveCount(0)
            expect(await top()).toBe(before)
        })

    test.describe("JavaScript が動く前", () => {
        test.use({ javaScriptEnabled: false })
        test("固定したフォームが表示されている", async ({ page }) => {
            await page.goto("/?guest=1")
            await expect(editorOf(page)).toBeVisible()
        })
    })
})
