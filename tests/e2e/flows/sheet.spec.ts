/**
 * スマホで下側に開く画面を、下に引いて閉じられることを確かめる。
 */
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"

const IMAGE = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../fixtures/images/sample.png",
)

/** 指で縦に動かす。`stepMs` が大きいほど、ゆっくり動かす */
const swipe = async (
    page: Page,
    from: { x: number; y: number },
    dy: number,
    stepMs = 25,
) => {
    const client = await page.context().newCDPSession(page)
    const touch = (type: string, y?: number) =>
        client.send("Input.dispatchTouchEvent", {
            type: type as "touchStart",
            touchPoints: y === undefined ? [] : [{ x: from.x, y }],
        })
    await touch("touchStart", from.y)
    for (let i = 1; i <= 12; i++) {
        await touch("touchMove", from.y + (dy * i) / 12)
        await page.waitForTimeout(stepMs)
    }
    await touch("touchEnd")
    await page.waitForTimeout(400)
}

const open = async (page: Page, button: string) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await page.getByRole("button", { name: button }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog).toBeVisible()
    await page.waitForTimeout(400)
    return dialog
}

/** 要素の中の、割合で決めた位置 */
const pointIn = async (
    locator: ReturnType<Page["locator"]>,
    fx = 0.5,
    fy = 0.5,
) => {
    const box = (await locator.boundingBox())!
    return { x: box.x + box.width * fx, y: box.y + box.height * fy }
}

test.describe("bottom sheet", () => {
    test.describe("スマホ幅", () => {
        test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

        test("画面の下側に開き、中身を下に引くと閉じる", async ({ page }) => {
            const dialog = await open(page, "下書き・予約")
            const box = (await dialog.boundingBox())!
            expect(box.y + box.height).toBeGreaterThan(800)

            await swipe(page, await pointIn(dialog, 0.5, 0.6), 60)
            await expect(dialog).toBeVisible()
            await swipe(page, await pointIn(dialog, 0.5, 0.6), 200)
            await expect(page.getByRole("dialog")).toHaveCount(0)
        })

        test("ボタンの上から引いて閉じても、そのボタンは押されない", async ({
            page,
        }) => {
            const dialog = await open(page, "誰でも反応可能")
            await swipe(page, await pointIn(dialog.getByText("返信不可")), 220)
            await expect(page.getByRole("dialog")).toHaveCount(0)
            await page.getByRole("button", { name: "誰でも反応可能" }).click()
            await expect(
                page.getByRole("radio", { name: "誰でも返信可能" }),
            ).toBeChecked()
        })

        test("画像をずらす枠からは引けない", async ({ page }) => {
            await page.goto("/?guest=1")
            await page.waitForLoadState("networkidle")
            await page
                .locator('input[data-testid="media-input"]')
                .first()
                .setInputFiles(IMAGE)
            await page
                .getByRole("button", { name: "リンクカードを調整" })
                .click()
            const slot = page.getByTestId("crop-slot")
            await expect(slot).toBeVisible()
            await page.waitForTimeout(400)
            await swipe(page, await pointIn(slot, 0.5, 0.2), 200)
            await expect(slot).toBeVisible()
        })
    })

    test.describe("低い画面", () => {
        test.use({ viewport: { width: 390, height: 380 }, hasTouch: true })

        test("途中まで送っているときは、中身が先に戻り、閉じない", async ({
            page,
        }) => {
            const dialog = await open(page, "誰でも反応可能")
            const scroller = dialog.locator("xpath=..")
            await scroller.evaluate(element => {
                element.scrollTop = 120
            })
            await swipe(page, { x: 195, y: 200 }, 80)
            await expect(dialog).toBeVisible()
            expect(
                await scroller.evaluate(element => element.scrollTop),
            ).toBeLessThan(120)
        })
    })

    test("PC では中央に開く", async ({ page }) => {
        const dialog = await open(page, "下書き・予約")
        const box = (await dialog.boundingBox())!
        const { width, height } = page.viewportSize()!
        expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(12)
        expect(Math.abs(box.y + box.height / 2 - height / 2)).toBeLessThan(12)
    })
})
