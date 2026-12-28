/**
 * ホーム画面から起動したアプリ（PWA）でだけ、左右に払って隣のタブへ移れることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

/** 指で横に払う */
const swipe = async (
    page: Page,
    from: { x: number; y: number },
    dx: number,
    dy = 0,
) => {
    const client = await page.context().newCDPSession(page)
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", rate = 0) =>
        client.send("Input.dispatchTouchEvent", {
            type,
            touchPoints:
                type === "touchEnd"
                    ? []
                    : [{ x: from.x + dx * rate, y: from.y + dy * rate }],
        })
    await touch("touchStart")
    for (let i = 1; i <= 8; i++) {
        await touch("touchMove", i / 8)
        await page.waitForTimeout(15)
    }
    await touch("touchEnd")
}

const open = async (page: Page, path: string, app = true) => {
    if (app)
        await page.addInitScript(() =>
            Object.defineProperty(navigator, "standalone", { value: true }),
        )
    await page.goto(path)
    await page.waitForLoadState("networkidle")
}
const MIDDLE = { x: 200, y: 560 }

test("左へ払うと右隣、右へ払うと左隣のタブへ移る。端の先へは移らない", async ({
    page,
}) => {
    await open(page, "/?guest=1")
    await swipe(page, MIDDLE, -170)
    await expect(page).toHaveURL(/\/settings\/\?guest=1$/)
    await page.waitForLoadState("networkidle")
    await swipe(page, MIDDLE, 170)
    await expect(page).toHaveURL(/:4321\/\?guest=1$/)
    await page.waitForLoadState("networkidle")

    // 画面の左端から払っても、同じように移る
    await swipe(page, { x: 6, y: 560 }, 200)
    await expect(page).toHaveURL(/\/entries\//)
    await page.waitForLoadState("networkidle")
    await swipe(page, MIDDLE, 170)
    await page.waitForTimeout(600)
    await expect(page).toHaveURL(/\/entries\//)
})

test("縦に送る動きと、重ねて開いた画面の上では移らない", async ({ page }) => {
    await open(page, "/?guest=1")
    await swipe(page, MIDDLE, -120, -160)
    await page.waitForTimeout(500)
    await expect(page).toHaveURL(/:4321\/\?guest=1$/)

    await page.evaluate(() => window.scrollTo(0, 0))
    await page.getByRole("button", { name: /誰でも反応可能/ }).click()
    await expect(page.getByRole("dialog")).toBeVisible()
    await swipe(page, { x: 300, y: 500 }, -200)
    await page.waitForTimeout(500)
    await expect(page.getByRole("dialog")).toBeVisible()
    await expect(page).toHaveURL(/:4321\/\?guest=1$/)
})

test("書きかけがあるときは、移る前に確認する", async ({ page }) => {
    await open(page, "/?guest=1")
    await page.locator("[data-post-body-editor]").click()
    await page.keyboard.type("書きかけ")
    await swipe(page, MIDDLE, -170)
    await expect(
        page.getByRole("group", {
            name: "書きかけの投稿を下書きに保存しますか？",
        }),
    ).toBeVisible()
    await expect(page).toHaveURL(/:4321\/\?guest=1$/)
})

test("ブラウザで開いているときは移らない", async ({ page }) => {
    await open(page, "/?guest=1", false)
    await swipe(page, MIDDLE, -170)
    await page.waitForTimeout(600)
    await expect(page).toHaveURL(/:4321\/\?guest=1$/)
})
