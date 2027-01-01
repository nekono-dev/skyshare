/**
 * Entry のページで、複数の画像に気付けて送れること、拡大した画面を払って切り替えられることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
})

/** 色と比率の違う画像を作る */
const picture = async (page: Page, color: string, w: number, h: number) => ({
    name: `${color}.png`,
    mimeType: "image/png",
    buffer: Buffer.from(
        await page.evaluate(
            ([fill, width, height]) => {
                const canvas = document.createElement("canvas")
                canvas.width = width as number
                canvas.height = height as number
                const context = canvas.getContext("2d")!
                context.fillStyle = fill as string
                context.fillRect(0, 0, canvas.width, canvas.height)
                return canvas.toDataURL("image/png").split(",")[1]
            },
            [color, w, h],
        ),
        "base64",
    ),
})

/** お試しで 3 枚の画像と続きを投稿し、その Entry のページを開く */
const openEntry = async (page: Page) => {
    await page.context().route(
        url => url.hostname !== "localhost",
        route => route.abort(),
    )
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await page
        .getByTestId("media-input")
        .first()
        .setInputFiles([
            await picture(page, "purple", 600, 400),
            await picture(page, "teal", 400, 600),
            await picture(page, "orange", 600, 400),
        ])
    const editor = page
        .locator("[data-post-body-editor]")
        .filter({ visible: true })
    await editor.click()
    await page.keyboard.type("三枚の画像")
    await page
        .getByRole("button", { name: "スレッドに追加" })
        .filter({ visible: true })
        .click()
    await editor.click()
    await page.keyboard.type("続きの投稿")
    // 投稿すると X の画面も開く。後で開く Entry のページと取り違えないよう、先に受け取って閉じる
    const sharePopup = page.waitForEvent("popup")
    await page.getByTestId("composer-submit").filter({ visible: true }).click()
    await (await sharePopup).close()
    const card = page.locator("article").filter({ hasText: "三枚の画像" })
    const close = card.getByRole("button", { name: "共有を閉じる" })
    const link = card.getByRole("link", { name: "Entryを開く" })
    await expect(close.or(link).first()).toBeVisible()
    if (await close.isVisible()) await close.click()
    const popup = page.waitForEvent("popup")
    await link.click()
    const entry = await popup
    await expect(entry.getByTestId("entry-media")).toBeVisible()
    return entry
}

/** 指 1 本で横に払う */
const swipe = async (page: Page, dx: number) => {
    const client = await page.context().newCDPSession(page)
    const x = 195 - dx / 2
    await client.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y: 400 }],
    })
    for (let i = 1; i <= 8; i++) {
        await client.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: x + (dx * i) / 8, y: 400 }],
        })
        await page.waitForTimeout(15)
    }
    await client.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
    })
    await page.waitForTimeout(400)
}

test("スマホでは次の画像の端が見え、送ると枚数の表示が変わる", async ({
    page,
}) => {
    const entry = await openEntry(page)
    const slides = entry.getByTestId("entry-media-track").getByRole("button")
    await expect(slides).toHaveCount(3)
    const box = (await slides.nth(1).boundingBox())!
    expect(box.x).toBeLessThan(390 - 30)
    await expect(entry.getByTestId("entry-count")).toHaveText("1 / 3")
    // 横に送れるのは画像だけで、ページは横にずれない
    expect(
        await entry.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390)
    await entry
        .getByTestId("entry-media-track")
        .evaluate(track => track.scrollTo({ left: track.scrollWidth }))
    await expect(entry.getByTestId("entry-count")).toHaveText("3 / 3")
    await expect(entry.getByText("続きの投稿")).toBeVisible()
})

test("拡大した画面は払うと前後へ移り、ピンチで拡大している間は移らない", async ({
    page,
}) => {
    const entry = await openEntry(page)
    await entry
        .getByTestId("entry-media-track")
        .getByRole("button")
        .first()
        .tap()
    const dialog = entry.getByRole("dialog")
    await expect(dialog).toContainText("1/3")
    await swipe(entry, -200)
    await expect(dialog).toContainText("2/3")
    await swipe(entry, 200)
    await expect(dialog).toContainText("1/3")

    const client = await entry.context().newCDPSession(entry)
    const scale = () => entry.evaluate(() => window.visualViewport!.scale)
    await client.send("Input.synthesizePinchGesture", {
        x: 195,
        y: 400,
        scaleFactor: 2,
    })
    await expect.poll(scale).toBeGreaterThan(1.5)
    await expect(dialog).toContainText("1/3")
    await swipe(entry, -200)
    await expect(dialog).toContainText("1/3")

    // 元の大きさに戻すと、また払って移れる
    // （縮めるピンチは、指の位置が画面の外とみなされて送れないことがあるため、倍率を直接戻す）
    await client.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 })
    await expect.poll(scale).toBeLessThan(1.01)
    await swipe(entry, -200)
    await expect(dialog).toContainText("2/3")
    await dialog.getByRole("button", { name: "閉じる" }).tap()
    // 拡大中に見ていた画像へ送られている
    await expect(entry.getByTestId("entry-count")).toHaveText("2 / 3")
})

test.describe("広い画面", () => {
    test.use({
        viewport: { width: 1200, height: 844 },
        hasTouch: false,
        isMobile: false,
    })
    test("画像を縦に並べ、送っても右の説明が残る", async ({ page }) => {
        const entry = await openEntry(page)
        const media = (await entry.getByTestId("entry-media").boundingBox())!
        const side = entry.getByTestId("entry-side")
        const box = (await side.boundingBox())!
        expect(box.x).toBeGreaterThanOrEqual(media.x + media.width)
        await expect(side).toContainText("続きの投稿")
        await expect(entry.getByTestId("entry-count")).toBeHidden()

        await entry
            .getByTestId("entry-media-track")
            .getByRole("button")
            .last()
            .scrollIntoViewIfNeeded()
        await expect(side.getByText("三枚の画像")).toBeInViewport()
        expect(
            await entry.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(1200)
    })
})
