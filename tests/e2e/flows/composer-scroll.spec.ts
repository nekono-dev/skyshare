/**
 * 投稿一覧の上部にある投稿フォームで、本文が最大行数を超えても入力位置が見え続けることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"
import { loginWithAppPassword } from "./support"

/** 本文欄のスクロール位置と、カーソルが欄の表示範囲に入っているかを読み取る。 */
const readEditorState = (page: Page) =>
    page
        .locator("[data-post-body-editor]")
        .first()
        .evaluate(el => {
            const selection = window.getSelection()!
            // 閉じた範囲は矩形を持たないことがあるため、直前の1文字の矩形で測る
            const range = selection.getRangeAt(0).cloneRange()
            const node = range.startContainer
            if (node.nodeType === Node.TEXT_NODE && range.startOffset > 0)
                range.setStart(node, range.startOffset - 1)
            const rects = range.getClientRects()
            const caret = rects[rects.length - 1]
            const box = el.getBoundingClientRect()
            return {
                scrollTop: el.scrollTop,
                maxScrollTop: el.scrollHeight - el.clientHeight,
                caretVisible:
                    caret !== undefined &&
                    caret.top >= box.top - 1 &&
                    caret.bottom <= box.bottom + 1,
            }
        })

const openComposer = async (page: Page) => {
    await loginWithAppPassword(page)
    await page.waitForLoadState("networkidle")
    const editor = page.locator("[data-post-body-editor]").first()
    await expect(editor).toBeVisible()
    // 高さは、画面のプログラムが動き出したときに改行の処理と一緒に付く。その前に打つと、本文として受け取られない
    await expect(editor).toHaveAttribute("style", /height/)
    await editor.click()
    return editor
}

test.describe("composer scroll position", () => {
    test("改行を重ねて最大行数を超えても、入力中の行が見え続ける", async ({
        page,
    }) => {
        await openComposer(page)
        for (let i = 1; i <= 14; i++) {
            await page.keyboard.type(`line${i}`)
            const state = await readEditorState(page)
            expect(
                state.caretVisible,
                `${i} 行目: ${JSON.stringify(state)}`,
            ).toBe(true)
            await page.keyboard.press("Enter")
        }
        const state = await readEditorState(page)
        // 最後の改行で増えた空行まで表示されている
        expect(state.scrollTop).toBeGreaterThan(0)
        expect(state.maxScrollTop - state.scrollTop).toBeLessThanOrEqual(1)
    })

    test("折り返しで最大行数を超えても、入力中の行が見え続ける", async ({
        page,
    }) => {
        await openComposer(page)
        await page.keyboard.insertText("あ".repeat(500))
        await page.keyboard.type("abc")
        const state = await readEditorState(page)
        expect(state.scrollTop).toBeGreaterThan(0)
        expect(state.caretVisible, JSON.stringify(state)).toBe(true)
    })

    test("途中の行を編集しても、スクロール位置が動かない", async ({ page }) => {
        const editor = await openComposer(page)
        for (let i = 1; i <= 20; i++) {
            await page.keyboard.type(`line${i}`)
            if (i < 20) await page.keyboard.press("Enter")
        }
        for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowUp")
        // カーソルが欄の中ほどに来る位置へ寄せる
        await editor.evaluate(el => {
            el.scrollTop = Math.round((el.scrollHeight - el.clientHeight) * 0.6)
        })
        const before = await readEditorState(page)
        expect(before.caretVisible, JSON.stringify(before)).toBe(true)
        await page.keyboard.type("x")
        const after = await readEditorState(page)
        expect(after.scrollTop).toBe(before.scrollTop)
    })
})
