/**
 * リンクカードの調整で、OK だけが変更を残し、閉じる操作では開く前に戻ることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

/** 左右で色の違う 1600×900 の画像を付けて、調整の画面を開く */
const open = async (page: Page, count: number) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    const base64 = await page.evaluate(() => {
        const canvas = document.createElement("canvas")
        canvas.width = 1600
        canvas.height = 900
        const context = canvas.getContext("2d")!
        const gradient = context.createLinearGradient(0, 0, 1600, 900)
        gradient.addColorStop(0, "orange")
        gradient.addColorStop(1, "teal")
        context.fillStyle = gradient
        context.fillRect(0, 0, 1600, 900)
        return canvas.toDataURL("image/png").split(",")[1]
    })
    await page.getByTestId("media-input").setInputFiles(
        Array.from({ length: count }, (_, i) => ({
            name: `${i}.png`,
            mimeType: "image/png",
            buffer: Buffer.from(base64, "base64"),
        })),
    )
    await expect(page.getByTestId("image-thumb")).toHaveCount(count)
    await reopen(page)
}
const reopen = async (page: Page) => {
    await page.getByRole("button", { name: "リンクカードを調整" }).click()
    await expect(page.getByRole("button", { name: "OK" })).toBeEnabled()
    await page.waitForTimeout(500)
}
const slot = (page: Page, index = 0) => page.getByTestId("crop-slot").nth(index)
const dialog = (page: Page) =>
    page.getByRole("dialog", { name: "リンクカードの調整" })
const mask = (page: Page, name: string) =>
    page.getByTestId("mask-picker").getByRole("button", { name, exact: true })

/** 枠の大きさに対する、絵の左上の位置と幅。枠の大きさが変わっても、見える範囲が同じなら変わらない */
const view = (page: Page, index = 0) =>
    slot(page, index).evaluate(element => {
        const frame = element.getBoundingClientRect()
        const image = element.querySelector("img")!.getBoundingClientRect()
        return [
            (image.x - frame.x) / frame.width,
            (image.y - frame.y) / frame.height,
            image.width / frame.width,
        ]
    })
const expectView = async (page: Page, expected: number[], index = 0) => {
    const actual = await view(page, index)
    actual.forEach((value, i) =>
        expect(Math.abs(value - expected[i])).toBeLessThan(0.02),
    )
}
/** 拡大率の下限は画像で決まり、刻みに合う値が決まらないため、値を直接入れる */
const zoomTo = (page: Page, value: number) =>
    page.getByRole("slider", { name: "拡大率" }).evaluate((element, next) => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )!.set!.call(element, String(next))
        element.dispatchEvent(new Event("input", { bubbles: true }))
    }, value)
/** 拡大してから、左上へずらす */
const move = async (page: Page) => {
    await zoomTo(page, 3)
    const box = (await slot(page).boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 60, y - 30, { steps: 5 })
    await page.mouse.up()
    await page.waitForTimeout(300)
}

test("OK で残し、開き直しても同じ範囲が見える。閉じると開く前に戻る", async ({
    page,
}) => {
    await open(page, 1)
    const initial = await view(page)
    for (const close of ["キャンセル", "閉じる"]) {
        await move(page)
        await mask(page, "モザイク").click()
        await dialog(page).getByRole("button", { name: close }).click()
        await expect(dialog(page)).toHaveCount(0)
        await reopen(page)
        await expectView(page, initial)
        await expect(mask(page, "なし")).toHaveAttribute("aria-pressed", "true")
    }

    await move(page)
    const moved = await view(page)
    expect(Math.abs(moved[0] - initial[0])).toBeGreaterThan(0.1)
    await mask(page, "モザイク").click()
    await page.getByRole("button", { name: "OK" }).click()
    await expect(dialog(page)).toHaveCount(0)
    await reopen(page)
    await expectView(page, moved)
    await expect(mask(page, "モザイク")).toHaveAttribute("aria-pressed", "true")
})

test("PC では操作をたたむとカードが広がり、見える範囲は変わらない", async ({
    page,
}) => {
    await open(page, 1)
    await move(page)
    const before = await view(page)
    const width = (await slot(page).boundingBox())!.width
    await page.getByRole("button", { name: "操作をたたむ" }).click()
    await expect(mask(page, "なし")).toBeHidden()
    await page.waitForTimeout(300)
    expect((await slot(page).boundingBox())!.width).toBeGreaterThan(width * 1.2)
    await expectView(page, before)
    await page.getByRole("button", { name: "操作を出す" }).click()
    await expect(mask(page, "なし")).toBeVisible()
})

test("複数枚では、さわった画像か選んだ画像だけの大きさが変わる", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 667 })
    await open(page, 3)
    await expect(page.getByRole("button", { name: "OK" })).toBeInViewport({
        ratio: 1,
    })
    await expect(
        page.getByRole("button", { name: "操作をたたむ" }),
    ).toBeHidden()
    const first = await view(page, 0)
    const second = await view(page, 1)
    await slot(page, 1).click()
    await zoomTo(page, 5)
    await page.waitForTimeout(300)
    await expectView(page, first, 0)
    expect((await view(page, 1))[2]).toBeGreaterThan(second[2] * 1.2)
})
