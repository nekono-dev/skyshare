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

test("キーボードが出ている間だけ共有先を隠す。返信できる人・言語・画像・文字数・投稿は残す", async ({
    page,
}) => {
    const { dialog, editor, submit, settings, targets, bottomOf } =
        await openSheet(page)
    await expect(targets).toBeVisible()
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    await expect(targets).toBeHidden()
    const row = (await settings.boundingBox())!
    expect(row.y + row.height).toBeLessThanOrEqual(KEYBOARD_HEIGHT)
    await expect(
        settings.getByRole("button", { name: "誰でも反応可能" }),
    ).toBeVisible()
    await expect(
        settings.getByRole("button", { name: /^投稿言語/ }),
    ).toBeVisible()
    await expect(
        dialog.getByRole("button", { name: "写真・動画を追加" }),
    ).toBeVisible()
    await expect(
        dialog.getByText("Bluesky").filter({ visible: true }),
    ).toBeVisible()
    await expect(
        dialog.getByRole("button", { name: "キャンセル" }),
    ).toBeVisible()
    await page.keyboard.insertText("長い文章です。\n".repeat(20))
    expect((await editor.boundingBox())!.height).toBeGreaterThan(130)
    expect(await bottomOf()).toBeLessThanOrEqual(KEYBOARD_HEIGHT)

    // 閉じる途中では動かさず、閉じきったときに 1 回で戻す
    const before = await bottomOf()
    await editor.evaluate((element: HTMLElement) => element.blur())
    await page.waitForTimeout(350)
    expect(await bottomOf()).toBe(before)
    await expect(targets).toBeHidden()
    await setVisibleHeight(page, 844)
    await expect(targets).toBeVisible()
    // 共有先は「投稿」の下に置き、「投稿」を画面の隅から離す
    const submitBox = (await submit.boundingBox())!
    expect((await targets.boundingBox())!.y).toBeGreaterThanOrEqual(
        submitBox.y + submitBox.height,
    )
})

test("2 回目からは、入力欄に移った時点でキーボードの上に収め、途中で動かさない", async ({
    page,
}) => {
    const { editor, targets, bottomOf } = await openSheet(page)
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    await editor.evaluate((element: HTMLElement) => element.blur())
    await setVisibleHeight(page, 844)
    await expect(targets).toBeVisible()
    await page.waitForTimeout(1000)

    await editor.tap()
    await expect(targets).toBeHidden()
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
    await expect(targets).toBeHidden()
    await expect(targets).toBeVisible()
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

const attachImage = async (page: Page) => {
    await page
        .getByRole("dialog")
        .getByTestId("media-input")
        .setInputFiles("public/materials/sample-photo.png")
    await expect(page.getByTestId("media-count")).toHaveText("1")
}

test("画像を付けても、入力中は本文を広く見せ、画像は上の方だけを残す", async ({
    page,
}) => {
    const { dialog, editor, bottomOf } = await openSheet(page)
    await attachImage(page)
    await editor.tap()
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    await page.keyboard.insertText("長い文章です。\n".repeat(20))
    expect((await editor.boundingBox())!.height).toBeGreaterThan(110)
    expect(await bottomOf()).toBeLessThanOrEqual(KEYBOARD_HEIGHT)
    expect(await isCaretVisible(page)).toBe(true)
    const cover = dialog.getByRole("button", { name: "画像をすべて表示" })
    const picture = (await dialog.getByTestId("image-card").boundingBox())!
    const shown = (await cover.boundingBox())!
    const ratio = (shown.y + shown.height - picture.y) / (picture.width / 1.905)
    expect(ratio).toBeGreaterThan(0.25)
    expect(ratio).toBeLessThan(0.5)

    // 押すとキーボードを閉じ、画像の全体を出す
    await cover.tap()
    await expect(editor).not.toBeFocused()
    await setVisibleHeight(page, 844)
    await expect(cover).toBeHidden()

    // 説明文を入力している間は、その欄が隠れないよう切らない
    await dialog.getByRole("button", { name: /^画像1を編集/ }).click()
    const panel = dialog.getByRole("group", { name: "画像1", exact: true })
    // 開いた欄は、固定した道具の下に隠れない
    const isPanelVisible = async () => {
        const box = (await panel.boundingBox())!
        const footer = (await dialog
            .locator("[data-composer-footer]")
            .filter({ visible: true })
            .boundingBox())!
        return box.y + box.height <= footer.y + 1
    }
    await expect.poll(isPanelVisible).toBe(true)
    await panel.getByRole("button", { name: "説明文" }).click()
    await expect.poll(isPanelVisible).toBe(true)
    await panel.getByRole("textbox").tap()
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    await expect(cover).toBeHidden()
})

for (const [width, height, keyboard] of [
    [390, 844, 420],
    [375, 667, 360],
])
    test(`画像を付けると上端まで広がり、入力中も本文が 4 行見える（${width}×${height}）`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height })
        const { dialog, editor, bottomOf } = await openSheet(page)
        const sheet = page.locator("[data-overlay-content]")
        const topOf = async () => Math.round((await sheet.boundingBox())!.y)
        expect(await topOf()).toBeGreaterThan(0)
        await attachImage(page)
        await expect.poll(topOf).toBe(0)
        await editor.tap()
        await setVisibleHeight(page, keyboard)
        await page.keyboard.insertText("長い文章です。\n".repeat(20))
        await expect.poll(topOf).toBe(0)
        const lines = () =>
            editor.evaluate(
                element =>
                    element.clientHeight /
                    parseFloat(getComputedStyle(element).lineHeight),
            )
        await expect.poll(lines).toBeGreaterThanOrEqual(4)
        expect(await bottomOf()).toBeLessThanOrEqual(keyboard)
        expect(await isCaretVisible(page)).toBe(true)

        // 画像を外すと、元の高さに戻る
        await editor.fill("")
        await editor.evaluate((element: HTMLElement) => element.blur())
        await setVisibleHeight(page, height)
        await dialog.getByRole("button", { name: /^画像1を編集/ }).click()
        await dialog
            .getByRole("group", { name: "画像1", exact: true })
            .getByRole("button", { name: "削除" })
            .click()
        await expect.poll(topOf).toBeGreaterThan(0)
    })

test("入力をやめた後は本文を全部出し、見出しと「投稿」と共有先を画面に固定する", async ({
    page,
}) => {
    const { dialog, editor, submit, targets, settings } = await openSheet(page)
    await attachImage(page)
    await editor.tap()
    await page.keyboard.insertText("長い文章です。\n".repeat(20))
    await editor.evaluate((element: HTMLElement) => element.blur())
    await page.waitForTimeout(1000)
    expect(
        await editor.evaluate(
            element => element.scrollHeight - element.clientHeight,
        ),
    ).toBeLessThanOrEqual(1)
    const sheet = page.locator("[data-overlay-content]")
    for (const top of [0, 200, 9999]) {
        await sheet.evaluate((element, y) => element.scrollTo(0, y), top)
        await expect(
            dialog.getByRole("heading", { name: "新規投稿" }),
        ).toBeInViewport({ ratio: 1 })
        await expect(
            dialog.getByRole("button", { name: "下書き", exact: true }),
        ).toBeInViewport({ ratio: 1 })
        await expect(submit).toBeInViewport({ ratio: 1 })
        await expect(targets).toBeInViewport({ ratio: 1 })
    }
    await expect(settings).toBeInViewport({ ratio: 1 })
    await expect(
        dialog.getByRole("button", { name: /画像を追加$/ }),
    ).toHaveCount(0)
})

test("クリエイターモードの切り替えも、下から出る画面で開く", async ({
    page,
}) => {
    const { dialog } = await openSheet(page)
    await dialog.getByRole("button", { name: /^クリエイターモード（/ }).tap()
    const sheet = page.getByRole("dialog", { name: "クリエイターモード" })
    await sheet.locator('label[for="setting-creatorMode"]').last().tap()
    await expect(
        sheet.getByRole("switch", { name: "bluefeedと連携" }),
    ).toBeVisible()
    await sheet.getByRole("button", { name: "閉じる" }).tap()
    await expect(
        dialog.getByRole("button", { name: "特殊文字", exact: true }),
    ).toBeVisible()
})

test("画像を選ぶ画面が出ている間は、キーボードが閉じても画面を下げない", async ({
    page,
}) => {
    const { dialog, targets, bottomOf } = await openSheet(page)
    const button = dialog.locator("label").filter({ has: page.locator("img") })
    const openPicker = async () => {
        await dialog.locator("[data-post-body-editor]").tap()
        await setVisibleHeight(page, KEYBOARD_HEIGHT)
        await expect(targets).toBeHidden()
        const before = await bottomOf()
        const chooser = page.waitForEvent("filechooser")
        await button.first().tap()
        const opened = await chooser
        await setVisibleHeight(page, 844)
        // 閉じきったとみなすまでの時間が過ぎても動かない
        await page.waitForTimeout(1200)
        expect(await bottomOf()).toBe(before)
        return opened
    }

    // 取り消したら、元の大きさに戻す
    await openPicker()
    await dialog.getByTestId("media-input").dispatchEvent("cancel")
    await expect(targets).toBeVisible()

    // 選び終えたら、画像を付けて元の大きさに戻す
    const chooser = await openPicker()
    await chooser.setFiles("public/materials/sample-photo.png")
    await expect(page.getByTestId("media-count")).toHaveText("1")
    await expect(targets).toBeVisible()
})

test("入力中に開いた画面の間はフォームを下げず、閉じたら選択したまま入力に戻る", async ({
    page,
}) => {
    await page.addInitScript(() => localStorage.setItem("creatorMode", "true"))
    const { dialog, editor, bottomOf } = await openSheet(page)
    await page.keyboard.type("Hello world")
    for (let i = 0; i < 5; i++) await page.keyboard.press("Shift+ArrowLeft")
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    const before = await bottomOf()

    const openers = {
        特殊文字: dialog.getByRole("button", { name: "特殊文字", exact: true }),
        投稿の設定: dialog.getByRole("button", { name: "誰でも反応可能" }),
        投稿言語: dialog.getByRole("button", { name: /^投稿言語/ }),
        下書き: dialog.getByRole("button", { name: "下書き", exact: true }),
    }
    for (const [name, opener] of Object.entries(openers)) {
        await opener.tap()
        const sheet = page.getByRole("dialog", { name, exact: true })
        await expect(sheet, name).toBeVisible()
        // 入力欄から離れ、キーボードが閉じる
        await expect(editor).not.toBeFocused()
        await setVisibleHeight(page, 844)
        await page.waitForTimeout(1200)
        expect(await bottomOf(), `${name}を開いている間`).toBe(before)

        await sheet.getByRole("button", { name: "閉じる" }).tap()
        await expect(sheet).toHaveCount(0)
        await expect(editor, name).toBeFocused()
        expect(await bottomOf(), `${name}を閉じた直後`).toBe(before)
        await setVisibleHeight(page, KEYBOARD_HEIGHT)
        expect(await bottomOf()).toBe(before)
        expect(await page.evaluate(() => String(getSelection()))).toBe("world")
    }

    // 入力していないときは、閉じてもキーボードを出さない
    await editor.evaluate((element: HTMLElement) => element.blur())
    await setVisibleHeight(page, 844)
    await page.waitForTimeout(1200)
    await openers.投稿の設定.tap()
    await page
        .getByRole("dialog", { name: "投稿の設定" })
        .getByRole("button", { name: "閉じる" })
        .tap()
    await expect(editor).not.toBeFocused()
})

test("言語は下から出る画面で選び、選んだら入力に戻る", async ({ page }) => {
    const { dialog, editor } = await openSheet(page)
    await dialog.getByRole("button", { name: "投稿言語: 日本語" }).tap()
    const sheet = page.getByRole("dialog", { name: "投稿言語" })
    await expect(sheet.getByRole("option", { name: "日本語" })).toBeInViewport()
    const search = sheet.getByRole("searchbox")
    // iOS は、16px より小さい字の入力欄にフォーカスすると画面を拡大する
    expect(
        await search.evaluate(el => parseFloat(getComputedStyle(el).fontSize)),
    ).toBeGreaterThanOrEqual(16)
    // 一覧を送っても、題名と×と検索欄は動かない
    const close = sheet.getByRole("button", { name: "閉じる" })
    const before = (await close.boundingBox())!.y
    const list = sheet.getByRole("listbox")
    expect(await list.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
    await list.evaluate(el => el.scrollTo(0, 1500))
    expect((await close.boundingBox())!.y).toBe(before)
    await expect(search).toBeInViewport({ ratio: 1 })
    await search.fill("English")
    await sheet.getByRole("option", { name: "English" }).tap()
    await expect(sheet).toHaveCount(0)
    await expect(
        dialog.getByRole("button", { name: "投稿言語: English" }),
    ).toBeVisible()
    await expect(editor).toBeFocused()
})

test("スレッドに追加・削除しても、そのまま入力を続けられる", async ({
    page,
}) => {
    const { dialog } = await openSheet(page)
    const shown = dialog
        .locator("[data-post-body-editor]")
        .filter({ visible: true })
    await page.keyboard.type("1 つ目")
    await dialog
        .getByRole("button", { name: "スレッドに追加" })
        .filter({ visible: true })
        .tap()
    await expect(shown).toBeFocused()
    await page.keyboard.type("2 つ目")
    await expect(shown).toHaveText("2 つ目")
    await dialog.getByRole("button", { name: "この投稿を削除" }).tap()
    await expect(shown).toBeFocused()
    await page.keyboard.type("の続き")
    await expect(shown).toHaveText("1 つ目の続き")
})

/** 指で動かす */
const swipe = async (
    page: Page,
    from: { x: number; y: number },
    by: { x?: number; y?: number },
) => {
    const client = await page.context().newCDPSession(page)
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", rate = 0) =>
        client.send("Input.dispatchTouchEvent", {
            type,
            touchPoints:
                type === "touchEnd"
                    ? []
                    : [
                          {
                              x: from.x + (by.x ?? 0) * rate,
                              y: from.y + (by.y ?? 0) * rate,
                          },
                      ],
        })
    await touch("touchStart")
    for (let i = 1; i <= 10; i++) {
        await touch("touchMove", i / 10)
        await page.waitForTimeout(20)
    }
    await touch("touchEnd")
}

test("下に引いて閉じても、指を離したときに入力へ戻る", async ({ page }) => {
    const { dialog, editor } = await openSheet(page)
    for (const name of ["投稿の設定", "下書き"]) {
        await dialog
            .getByRole("button", {
                name: name === "下書き" ? name : "誰でも反応可能",
                exact: name === "下書き",
            })
            .tap()
        const sheet = page.getByRole("dialog", { name, exact: true })
        await expect(sheet).toBeVisible()
        await page.waitForTimeout(400)
        const title = (await sheet.getByRole("heading").boundingBox())!
        await swipe(page, { x: title.x + 20, y: title.y + 10 }, { y: 220 })
        // 閉じる動きを待つと、iOS はキーボードを出せない
        await expect(editor).toBeFocused({ timeout: 150 })
        await expect(sheet).toHaveCount(0)
        await expect(editor).toBeFocused()
    }
})

test("スレッドを足すたびに、新しい欄が道具の行に隠れず見える", async ({
    page,
}) => {
    const { dialog } = await openSheet(page)
    await setVisibleHeight(page, KEYBOARD_HEIGHT)
    const shown = dialog
        .locator("[data-post-body-editor]")
        .filter({ visible: true })
    const add = dialog
        .getByRole("button", { name: "スレッドに追加" })
        .filter({ visible: true })
    for (let i = 0; i < 4; i++) {
        await add.tap()
        await expect(shown).toBeFocused()
        await expect
            .poll(async () => {
                const box = (await shown.boundingBox())!
                const tools = (await add.boundingBox())!
                return box.y + box.height - tools.y
            })
            .toBeLessThanOrEqual(0)
        expect((await shown.boundingBox())!.y).toBeGreaterThan(40)
    }
})

test("知らせは、タップ・左へのスワイプ・×で消せる", async ({ page }) => {
    const { submit } = await openSheet(page)
    await page.evaluate(() =>
        localStorage.setItem("popupIntentInsteadOfWebshare", "true"),
    )
    const toast = page.getByTestId("toast")
    const post = async (text: string) => {
        await page.keyboard.insertText(text)
        await submit.tap()
        await expect(toast).toHaveCount(1)
        const { lines } = await toast.locator("p").evaluate(el => ({
            lines:
                el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
        }))
        expect(lines).toBeLessThan(2.5)
    }
    const reopen = async () => {
        await expect(toast).toHaveCount(0)
        await page.keyboard.press("Escape")
        await page.getByRole("button", { name: "新規投稿", exact: true }).tap()
        await page.waitForTimeout(600)
    }
    await post("1 つ目")
    await toast.locator("p").tap()
    await reopen()
    await post("2 つ目")
    const box = (await toast.boundingBox())!
    await swipe(page, { x: box.x + 200, y: box.y + 20 }, { x: -120 })
    await reopen()
    await post("3 つ目")
    await toast.getByRole("button", { name: "閉じる" }).tap()
    await expect(toast).toHaveCount(0)
})
