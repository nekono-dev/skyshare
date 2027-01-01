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
            const summary = page.getByText("誰でも反応可能").first()
            await expect(summary).toBeVisible()
            expect(
                await summary.evaluate(el => el.scrollWidth <= el.clientWidth),
            ).toBe(true)
        })

        test("文字数は、1 文字目を打っても場所が変わらない", async ({
            page,
        }) => {
            await page.goto("/?guest=1")
            await page.waitForLoadState("networkidle")
            const form = page.locator("form").first()
            const submit = form.getByTestId("composer-submit")
            const before = (await submit.boundingBox())!
            await form.locator("[data-post-body-editor]").click()
            await page.keyboard.type("a")
            await expect(
                form.getByRole("button", { name: "キャンセル" }),
            ).toBeVisible()
            expect((await submit.boundingBox())!.y).toBeCloseTo(before.y, 0)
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

test("スマホでは本文を 4 行分空け、書きかけの間は「下書き」を「キャンセル」に替える", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 800 })
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    const form = page.locator("form").first()
    const editor = form.locator("[data-post-body-editor]")
    const lines = await editor.evaluate(
        el => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
    )
    expect(lines).toBeCloseTo(4, 1)
    const drafts = form.getByRole("button", { name: "下書き", exact: true })
    const cancel = form.getByRole("button", { name: "キャンセル" })
    await expect(drafts).toBeVisible()
    await expect(cancel).toHaveCount(0)
    const before = (await form.boundingBox())!.height
    await editor.click()
    await page.keyboard.type("a")
    await expect(cancel).toBeVisible()
    await expect(drafts).toHaveCount(0)
    const text = await cancel.evaluate(el => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return range.getBoundingClientRect().right
    })
    const submit = (await form.getByTestId("composer-submit").boundingBox())!
    expect(text).toBeLessThanOrEqual(submit.x + submit.width + 1)
    expect((await form.boundingBox())!.height).toBeCloseTo(before, 0)
})

test("狭い幅でも、付けたラベルの名前が見える", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    const settings = page.getByRole("button", { name: /^誰でも反応可能/ })
    await settings.click()
    await page.getByRole("combobox", { name: "コンテンツラベル" }).click()
    await page.getByRole("option", { name: "ネタバレ" }).click()
    await page.getByRole("button", { name: "閉じる" }).last().click()
    const shown = settings.getByText("ネタバレ").filter({ visible: true })
    await expect(shown).toBeVisible()
    expect(
        await shown.evaluate(el => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(0)
})

test("共有先は、どの幅でも右端が切れない", async ({ page }) => {
    await page.goto("/settings/?guest=1")
    await page.waitForLoadState("networkidle")
    const group = page.getByRole("radiogroup", { name: /共有先/ })
    for (let width = 320; width <= 760; width += 20) {
        await page.setViewportSize({ width, height: 800 })
        await expect
            .poll(() => group.evaluate(el => el.scrollWidth - el.clientWidth), {
                message: `幅 ${width}px`,
            })
            .toBeLessThanOrEqual(0)
        // スマホの幅では絵だけ、少し広ければ選んだものに名前を添える
        const room = await group.evaluate(el => el.clientWidth)
        await expect(group.getByText("共有メニュー")).toBeVisible({
            visible: room >= 420,
        })
    }
})
