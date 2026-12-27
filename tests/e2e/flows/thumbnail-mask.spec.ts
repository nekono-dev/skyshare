/**
 * サムネ調整のスライダーを素早く動かしても、画面が壊れず、原寸画像を読み込み直し続けないことを確認する。
 */
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { loginWithAppPassword } from "./support"

const IMAGE = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../fixtures/images/sample.png",
)
/** 1回のドラッグ（約20ステップ）で許す画像の読み込み回数。毎ステップ読むと超える */
const MAX_IMAGE_LOADS = 15

test.describe("thumbnail mask flow", () => {
    test("スライダーを動かしてもクラッシュせず、画像を読み込み直し続けない", async ({
        page,
    }) => {
        const pageErrors: string[] = []
        page.on("pageerror", error => pageErrors.push(String(error)))
        // 画像要素への src 設定（= 画像の読み込み）を数える
        await page.addInitScript(() => {
            const counter = { loads: 0 }
            ;(
                window as unknown as { __imageLoads: typeof counter }
            ).__imageLoads = counter
            const desc = Object.getOwnPropertyDescriptor(
                HTMLImageElement.prototype,
                "src",
            )!
            Object.defineProperty(HTMLImageElement.prototype, "src", {
                ...desc,
                set(value: string) {
                    counter.loads++
                    desc.set!.call(this, value)
                },
            })
        })
        await loginWithAppPassword(page)
        await page.goto("/post/")
        await page.waitForLoadState("networkidle")
        await page
            .locator('input[type="file"][accept="image/*"]')
            .first()
            .setInputFiles(IMAGE)
        await page.getByRole("combobox", { name: "コンテンツラベル" }).click()
        await page.getByRole("option").nth(1).click()

        const slider = page.getByRole("slider").first()
        await expect(slider).toBeVisible()
        await expect(page.getByTestId("image-thumb").first()).toBeVisible()
        const loadsBefore = await page.evaluate(
            () =>
                (window as unknown as { __imageLoads: { loads: number } })
                    .__imageLoads.loads,
        )

        const box = (await slider.boundingBox())!
        const y = box.y + box.height / 2
        await page.mouse.move(box.x + 5, y)
        await page.mouse.down()
        for (let i = 0; i <= 20; i++) {
            await page.mouse.move(box.x + (box.width * i) / 20, y)
        }
        await page.mouse.up()
        await page.waitForTimeout(1500)

        const loads =
            (await page.evaluate(
                () =>
                    (window as unknown as { __imageLoads: { loads: number } })
                        .__imageLoads.loads,
            )) - loadsBefore
        expect(loads).toBeLessThanOrEqual(MAX_IMAGE_LOADS)
        expect(pageErrors).toEqual([])
        await expect(page.getByTestId("thumbnail-mask-control")).toBeVisible()
    })

    test("ラベルなしで種類を選ぶと合成サムネが変わり、次の投稿に引き継がれる", async ({
        page,
    }) => {
        const pageErrors: string[] = []
        page.on("pageerror", error => pageErrors.push(String(error)))
        await loginWithAppPassword(page)

        const attach = async () => {
            await page.goto("/post/")
            await page.waitForLoadState("networkidle")
            await page
                .locator('input[type="file"][accept="image/*"]')
                .first()
                .setInputFiles(IMAGE)
            await expect(page.getByTestId("image-thumb").first()).toBeVisible()
        }
        const kind = page.getByRole("combobox", {
            name: "サムネのぼかしの種類",
        })
        const thumbnail = page.getByTestId("segment-thumbnail").first()

        await attach()
        await expect(kind).toHaveText("ぼかしなし")
        for (const name of [
            "ぼかし",
            "モザイク",
            "すりガラス",
            "玉ぼけ",
            "モノクロ",
            "周辺を暗く",
        ]) {
            const before = await thumbnail.getAttribute("src")
            await kind.click()
            await page.getByRole("option", { name, exact: true }).click()
            await expect(kind).toHaveText(name)
            await expect(page.getByTestId("masked-slot-preview")).toBeVisible()
            // 合成サムネが作り直されると、参照先の URL が変わる
            await expect(thumbnail).not.toHaveAttribute("src", before!)
        }

        await attach()
        await expect(kind).toHaveText("周辺を暗く")
        expect(pageErrors).toEqual([])
    })
})
