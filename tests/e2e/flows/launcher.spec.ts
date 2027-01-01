/**
 * 新規投稿の画面の開き方と、スマホ幅の新規投稿ボタンの出し方を確かめる。
 */
import { expect, test, type Page } from "@playwright/test"
import { loginWithAppPassword } from "./support"

const dialogOf = (page: Page) =>
    page.getByRole("dialog", { name: "投稿フォーム" })
const buttonOf = (page: Page) =>
    page.getByRole("button", { name: "新規投稿", exact: true })

const openTimeline = async (page: Page) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
}

test.describe("post launcher", () => {
    test.describe("スマホ幅", () => {
        test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

        const sheetOf = (page: Page) => page.locator("[data-overlay-content]")
        const open = async (page: Page) => {
            await openTimeline(page)
            await buttonOf(page).click()
            await expect(sheetOf(page)).toBeVisible()
            // 開いた直後の、高さの測り直しが終わるのを待つ
            await page.waitForTimeout(1200)
            return dialogOf(page)
        }
        const topOf = async (page: Page) =>
            Math.round((await sheetOf(page).boundingBox())!.y)
        /** 指で縦に動かす */
        const swipe = async (page: Page, x: number, y: number, dy: number) => {
            const client = await page.context().newCDPSession(page)
            const touch = (
                type: "touchStart" | "touchMove" | "touchEnd",
                at?: number,
            ) =>
                client.send("Input.dispatchTouchEvent", {
                    type,
                    touchPoints: at === undefined ? [] : [{ x, y: at }],
                })
            await touch("touchStart", y)
            for (let i = 1; i <= 10; i++) {
                await touch("touchMove", y + (dy * i) / 10)
                await page.waitForTimeout(20)
            }
            await touch("touchEnd")
            await page.waitForTimeout(400)
        }

        test("画面の下半分に開き、文章が増えると上へ広がり、×で閉じる", async ({
            page,
        }) => {
            const dialog = await open(page)
            expect(await topOf(page)).toBeGreaterThan(844 * 0.4)
            const submit = dialog.getByTestId("composer-submit")
            const bottom = async () => {
                const box = (await submit.boundingBox())!
                return Math.round(box.y + box.height)
            }
            const before = await bottom()
            expect(before).toBeLessThanOrEqual(844)

            await page.keyboard.insertText("長い本文です。\n".repeat(25))
            expect(await topOf(page)).toBeLessThan(844 * 0.4)
            // 下端のボタンは動かない
            expect(await bottom()).toBe(before)

            await page.keyboard.insertText("長い本文です。\n".repeat(10))
            expect(await topOf(page)).toBeGreaterThanOrEqual(0)
            expect(await bottom()).toBe(before)

            await dialog.getByRole("button", { name: "閉じる" }).click()
            await expect(dialog).toHaveCount(0)
        })

        test("キーボードが出て文章が長くても、はみ出さずに欄の中を送れる", async ({
            page,
        }) => {
            const dialog = await open(page)
            // iPhone でキーボードを出したときの、見えている高さ
            await page.evaluate(() => {
                const viewport = window.visualViewport!
                Object.defineProperty(viewport, "height", {
                    configurable: true,
                    get: () => 364,
                })
                viewport.dispatchEvent(new Event("resize"))
            })
            await page.keyboard.insertText("長い本文です。\n".repeat(30))
            const box = (await dialog
                .getByTestId("composer-submit")
                .boundingBox())!
            expect(await topOf(page)).toBeGreaterThanOrEqual(0)
            expect(box.y + box.height).toBeLessThanOrEqual(364)
            await expect(
                dialog.getByRole("heading", { name: "新規投稿" }),
            ).toBeInViewport()
            const editor = dialog.locator("[data-post-body-editor]")
            const scrolled = await editor.evaluate(
                element => element.scrollHeight - element.clientHeight,
            )
            expect(scrolled).toBeGreaterThan(200)
        })

        test("本文の上からでも、下に引くと閉じて前の画面に戻る", async ({
            page,
        }) => {
            const dialog = await open(page)
            const box = (await dialog
                .locator("[data-post-body-editor]")
                .boundingBox())!
            const x = box.x + box.width / 2
            const y = box.y + box.height / 2
            await swipe(page, x, y, 50)
            await expect(dialog).toBeVisible()
            await swipe(page, x, y, 200)
            await expect(dialog).toHaveCount(0)
        })

        test("フォームと重なる間だけ、新規投稿のボタンを隠す", async ({
            page,
        }) => {
            await openTimeline(page)
            await expect(buttonOf(page)).toBeVisible()

            // フォームがボタンの高さまで届く、背の低い画面にする
            await page.setViewportSize({ width: 390, height: 400 })
            await expect(buttonOf(page)).toBeHidden()
            await page.evaluate(() => window.scrollTo(0, 600))
            await expect(buttonOf(page)).toBeVisible()

            // 上へ戻ると、また隠れる
            await page.evaluate(() => window.scrollTo(0, 0))
            await expect(buttonOf(page)).toBeHidden()
        })
    })

    test("広い画面では、中央に開く", async ({ page }) => {
        await page.setViewportSize({ width: 1200, height: 844 })
        await openTimeline(page)
        await buttonOf(page).click()
        await expect(dialogOf(page)).toBeVisible()
        const box = (await page
            .locator("[data-overlay-content]")
            .boundingBox())!
        // 中身の幅 640px に、余白と枠が付く
        expect(box.width).toBeLessThan(680)
        expect(box.y).toBeGreaterThan(0)
        expect(Math.round(box.x + box.width / 2)).toBe(600)
    })

    for (const [path, heading] of [
        ["/entries/", "Skyshare Entry一覧"],
        ["/accounts/", "アカウントを切り替え"],
    ])
        test(`${path} でも、新規投稿をその場で開ける`, async ({ page }) => {
            await page.setViewportSize({ width: 390, height: 844 })
            // アカウントの画面は、ログインしていないと開けない
            if (path === "/accounts/") await loginWithAppPassword(page)
            await page.goto(path === "/accounts/" ? path : `${path}?guest=1`)
            await expect(
                page.getByRole("heading", { name: heading }),
            ).toBeVisible()
            await buttonOf(page).click()
            await page.keyboard.type("書きかけ")
            // 固定したフォームが無いため、閉じる前に確認する
            await page.keyboard.press("Escape")
            await page
                .getByRole("group", {
                    name: "書きかけの投稿を下書きに保存しますか？",
                })
                .getByRole("button", { name: "破棄" })
                .click()
            await expect(dialogOf(page)).toHaveCount(0)
            await expect(page).toHaveURL(new RegExp(path))
        })
})

test("新規投稿の幅は最初から画面いっぱいで、文字を入れても変わらない。後ろにはフォームの写しが残る", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    const fields = page.getByTestId("media-input")
    await expect(fields).toHaveCount(1)
    await page
        .getByRole("button", { name: "新規投稿" })
        .filter({ visible: true })
        .click()
    const sheet = page.locator("[data-overlay-content]")
    const width = async () => (await sheet.boundingBox())!.width
    expect(await width()).toBe(390)
    await page.keyboard.type("あ".repeat(60))
    expect(await width()).toBe(390)
    // 写しは見せるだけで、入力欄やボタンとして数えられない
    await expect(page.locator("[inert] img").first()).toBeVisible()
    await expect(fields).toHaveCount(1)
    await expect(
        page.getByRole("button", { name: "投稿", exact: true }),
    ).toHaveCount(1)
})
