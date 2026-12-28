/**
 * 画面の上端の余白と、背景の無いボタンの余白・反応を確かめる。
 */
import { expect, test } from "@playwright/test"

for (const [name, width, top] of [
    ["スマホ幅", 360, 16],
    ["PC幅", 985, 24],
] as const) {
    test.describe(name, () => {
        test.use({ viewport: { width, height: 800 } })

        test("上端に余白があり、設定の要約は省略されない", async ({ page }) => {
            await page.goto("/?guest=1")
            const form = page.locator("form").first()
            // 読み込みの直後はフォームが置き直されるため、落ち着くまで測り直す
            await expect
                .poll(async () => (await form.boundingBox())?.y ?? -1)
                .toBeGreaterThanOrEqual(top)
            const summary = page.getByText("誰でも反応可能・日本語").first()
            await expect(summary).toBeVisible()
            expect(
                await summary.evaluate(el => el.scrollWidth <= el.clientWidth),
            ).toBe(true)
        })

        test("「共有」は余白を持ち、触れても面を出さない", async ({ page }) => {
            await page.goto("/?guest=1")
            const share = page
                .getByRole("button", { name: "共有", exact: true })
                .first()
            await share.hover()
            const style = await share.evaluate(el => {
                const { paddingLeft, backgroundColor } = getComputedStyle(el)
                return { padding: parseFloat(paddingLeft), backgroundColor }
            })
            expect(style.padding).toBeGreaterThanOrEqual(16)
            expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)")
        })
    })
}
