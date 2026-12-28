/**
 * クロップ画面のズームを素早く動かしても画面が消えず、2本指の拡大と位置の復元が働くことを確認する。
 */
import { expect, test, type Page } from "@playwright/test"
import { loginWithAppPassword } from "./support"

test.use({ hasTouch: true })

const zoomSlider = (page: Page) =>
    page.locator('input[type="range"][max="8"]').first()
const zoomValue = async (page: Page) =>
    Number(await zoomSlider(page).inputValue())

/** 1000×1000 の PNG を作る（小さすぎる画像は最小ズームが上限を超え、ズームを試せない） */
const createImage = async (page: Page) => {
    const base64 = await page.evaluate(() => {
        const canvas = document.createElement("canvas")
        canvas.width = 1000
        canvas.height = 1000
        const context = canvas.getContext("2d")!
        context.fillStyle = "teal"
        context.fillRect(0, 0, 1000, 1000)
        return canvas.toDataURL("image/png").split(",")[1]
    })
    return {
        name: "photo.png",
        mimeType: "image/png",
        buffer: Buffer.from(base64, "base64"),
    }
}

/** 画像を添付してクロップ画面を開く。初期のズーム値が決まるまで待つ */
const openCropDialog = async (page: Page) => {
    await loginWithAppPassword(page)
    await page.goto("/post/")
    await page.waitForLoadState("networkidle")
    await page
        .locator('input[data-testid="media-input"]')
        .first()
        .setInputFiles(await createImage(page))
    await page.getByRole("button", { name: "リンクカードを調整" }).click()
    await expect(page.getByRole("button", { name: "OK" })).toBeEnabled()
    await page.waitForTimeout(500)
}

test.describe("crop zoom flow", () => {
    // ファイル名順で最初に走るため、開発サーバーの初回コンパイルを待つ分だけ延ばす
    test.setTimeout(90_000)

    test("前の値の反映が終わる前に次の値が届いても、画面が消えない", async ({
        page,
    }) => {
        const errors: string[] = []
        page.on("pageerror", error => errors.push(String(error)))
        await openCropDialog(page)
        await zoomSlider(page).evaluate(async element => {
            const el = element as HTMLInputElement
            const setValue = Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value",
            )!.set!
            for (let i = 0; i < 100; i++) {
                setValue.call(el, String(2 + i * 0.03))
                el.dispatchEvent(new Event("input", { bubbles: true }))
                // 2回続けて送ってから間を空ける（続く2回目は、1回目の反映が終わる前に届く）
                if (i % 2 === 1) await new Promise(r => setTimeout(r, 20))
                else await Promise.resolve()
            }
        })
        await expect(page.getByTestId("crop-slot")).toBeVisible()
        await expect(page.getByTestId("error-boundary")).toHaveCount(0)
        expect(errors).toEqual([])
        expect(Math.abs((await zoomValue(page)) - 4.97)).toBeLessThan(0.02)
    })

    test("2本指で拡大でき、確定後に開き直すと拡大率が戻る", async ({
        page,
    }) => {
        await openCropDialog(page)
        const before = await zoomValue(page)
        const box = (await page.getByTestId("crop-slot").boundingBox())!
        const x = box.x + box.width / 2
        const y = box.y + box.height / 2
        const cdp = await page.context().newCDPSession(page)
        const touch = (type: "touchStart" | "touchMove", gap: number) =>
            cdp.send("Input.dispatchTouchEvent", {
                type,
                touchPoints: [
                    { x: x - gap, y, id: 0 },
                    { x: x + gap, y, id: 1 },
                ],
            })
        await touch("touchStart", 30)
        for (let gap = 32; gap <= 60; gap += 2) {
            await touch("touchMove", gap)
            await page.waitForTimeout(20)
        }
        await cdp.send("Input.dispatchTouchEvent", {
            type: "touchEnd",
            touchPoints: [],
        })
        await expect.poll(() => zoomValue(page)).toBeGreaterThan(before + 0.3)
        await page.waitForTimeout(300)
        const zoomed = await zoomValue(page)

        await page.getByRole("button", { name: "OK" }).click()
        await expect(page.getByTestId("crop-slot")).toHaveCount(0)
        await page.getByRole("button", { name: "リンクカードを調整" }).click()
        await expect
            .poll(async () => Math.abs((await zoomValue(page)) - zoomed))
            .toBeLessThan(0.05)
    })
})
