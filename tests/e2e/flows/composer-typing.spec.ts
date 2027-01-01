/**
 * スマホの新規投稿で、キーボードが出ている間の見え方を確かめる。
 * キーボードの実物は出せないため、見えている範囲（visualViewport）の高さを変えて、その代わりにする。
 */
import { expect, test, type Page } from "@playwright/test"

test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
})

const KEYBOARD_HEIGHT = 420

/** キーボードを出し入れしたときと同じく、見えている高さを変えて知らせる */
const setVisibleHeight = (page: Page, height: number) =>
    page.evaluate(value => {
        const viewport = window.visualViewport!
        Object.defineProperty(viewport, "height", {
            configurable: true,
            get: () => value,
        })
        viewport.dispatchEvent(new Event("resize"))
    }, height)

const openSheet = async (page: Page) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await page.getByRole("button", { name: "新規投稿", exact: true }).tap()
    const dialog = page.getByRole("dialog", { name: "投稿フォーム" })
    const editor = dialog.locator("[data-post-body-editor]")
    await expect(editor).toBeFocused()
    // 開いた直後の、高さの測り直しが終わるのを待つ
    await page.waitForTimeout(1200)
    return {
        dialog,
        editor,
        submit: dialog.getByTestId("composer-submit"),
        settings: dialog.getByTestId("composer-settings-row"),
        targets: dialog.getByRole("radiogroup", { name: "投稿後に開く共有先" }),
        bottomOf: async () => {
            const box = (await dialog
                .getByTestId("composer-submit")
                .boundingBox())!
            return Math.round(box.y + box.height)
        },
    }
}

/** カーソルが、本文の欄の見えている範囲にあるか */
const isCaretVisible = (page: Page) =>
    page.evaluate(() => {
        const root = document.activeElement as HTMLElement
        const range = getSelection()!.getRangeAt(0).cloneRange()
        const mark = document.createElement("span")
        mark.textContent = "|"
        range.insertNode(mark)
        const caret = mark.getBoundingClientRect()
        mark.remove()
        const box = root.getBoundingClientRect()
        return caret.top >= box.top - 2 && caret.bottom <= box.bottom + 2
    })

test("キーボードが出ている間だけ設定と共有先を隠す。画像・文字数・投稿は残す", async ({
    page,
}) => {
    const { dialog, editor, submit, settings, targets, bottomOf } =
        await openSheet(page)
    await expect(settings).toBeVisible()
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    await expect(settings).toBeHidden()
    await expect(targets).toBeHidden()
    await expect(
        dialog.getByRole("button", { name: "写真・動画を追加" }),
    ).toBeVisible()
    await expect(dialog.getByText("Bluesky")).toBeVisible()
    await page.keyboard.insertText("長い文章です。\n".repeat(20))
    expect((await editor.boundingBox())!.height).toBeGreaterThan(130)
    expect(await bottomOf()).toBeLessThanOrEqual(KEYBOARD_HEIGHT)

    // 閉じる途中では動かさず、閉じきったときに 1 回で戻す
    const before = await bottomOf()
    await editor.evaluate((element: HTMLElement) => element.blur())
    await page.waitForTimeout(350)
    expect(await bottomOf()).toBe(before)
    await expect(settings).toBeHidden()
    await setVisibleHeight(page, 844)
    await expect(settings).toBeVisible()
    // 共有先は「投稿」の下に置き、「投稿」を画面の隅から離す
    const submitBox = (await submit.boundingBox())!
    expect((await targets.boundingBox())!.y).toBeGreaterThanOrEqual(
        submitBox.y + submitBox.height,
    )
})

test("2 回目からは、入力欄に移った時点でキーボードの上に収め、途中で動かさない", async ({
    page,
}) => {
    const { editor, settings, bottomOf } = await openSheet(page)
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    await editor.evaluate((element: HTMLElement) => element.blur())
    await setVisibleHeight(page, 844)
    await expect(settings).toBeVisible()
    await page.waitForTimeout(1000)

    await editor.tap()
    await expect(settings).toBeHidden()
    const predicted = await bottomOf()
    expect(predicted).toBeLessThanOrEqual(KEYBOARD_HEIGHT)
    await page.waitForTimeout(300)
    expect(await bottomOf()).toBe(predicted)
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    expect(await bottomOf()).toBe(predicted)

    // 外付けのキーボードなどで出てこなければ、元の大きさに戻す
    await editor.evaluate((element: HTMLElement) => element.blur())
    await setVisibleHeight(page, 844)
    await page.waitForTimeout(1000)
    await editor.tap()
    await expect(settings).toBeHidden()
    await expect(settings).toBeVisible()
})

test("改行を重ねても、文章の途中でキーボードが出ても、カーソルが見える", async ({
    page,
}) => {
    const { editor } = await openSheet(page)
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    await page.keyboard.type("aaaa")
    for (let i = 0; i < 14; i++) {
        await page.keyboard.press("Enter")
        expect(await isCaretVisible(page), `${i + 1} 回目の改行`).toBe(true)
    }
    await page.keyboard.type("bbbb")
    await page.keyboard.press("Enter")
    expect(await isCaretVisible(page)).toBe(true)

    await editor.evaluate((element: HTMLElement) => element.blur())
    await setVisibleHeight(page, 844)
    await page.waitForTimeout(1000)
    await editor.focus()
    await page.keyboard.press("ControlOrMeta+End")
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    await expect.poll(() => isCaretVisible(page)).toBe(true)
})

test("キーボードが出ていても、そのまま「投稿」を押せる", async ({ page }) => {
    const { submit } = await openSheet(page)
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    await page.keyboard.insertText("そのまま投稿")
    await submit.tap()
    await expect(
        page.locator("article").filter({ hasText: "そのまま投稿" }),
    ).toBeVisible()
})
