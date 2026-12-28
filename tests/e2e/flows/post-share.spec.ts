/**
 * 投稿一覧の「共有」がその場で共有先に入れ替わり、「…」のメニューから操作できることを確かめる。
 */
import { expect, test, type Locator, type Page } from "@playwright/test"

/** 開こうとした外部のページ */
let opened: string[] = []
test.beforeEach(() => {
    opened = []
})

/** 端末の共有メニューを使えるかを決めて開く */
const open = async (page: Page, canShare: boolean) => {
    await page.addInitScript(supported => {
        const shared: ShareData[] = []
        Object.assign(window, { __shared: shared })
        Object.defineProperty(navigator, "canShare", {
            configurable: true,
            value: supported ? () => true : undefined,
        })
        Object.defineProperty(navigator, "share", {
            configurable: true,
            value: supported
                ? async (data: ShareData) => void shared.push(data)
                : undefined,
        })
    }, canShare)
    await page.context().route(
        url => url.hostname !== "localhost",
        route => {
            opened.push(decodeURIComponent(route.request().url()))
            return route.abort()
        },
    )
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    return page.locator("article").filter({ hasText: /夕焼けの山/ })
}

test("共有の行が共有先に入れ替わり、続けて選べる。閉じると元に戻る", async ({
    page,
}) => {
    const card = await open(page, true)
    const before = (await card.boundingBox())!.height
    const share = card.getByRole("button", { name: "共有", exact: true })
    await share.click()
    const targets = card.getByRole("group", { name: /./ }).last()
    await expect(targets.getByRole("button")).toHaveCount(6)
    // 行の高さが変わらず、下の投稿が動かない
    expect(Math.abs((await card.boundingBox())!.height - before)).toBeLessThan(
        1,
    )
    await expect(card.getByRole("link", { name: "Entryを開く" })).toHaveCount(0)

    for (const [name, host] of [
        ["X に投稿", "x.com"],
        ["Mastodonに投稿", "mastodon"],
    ]) {
        const popup = page.waitForEvent("popup")
        await card.getByRole("button", { name }).click()
        await (await popup).close()
        await expect
            .poll(() =>
                opened.some(
                    url => url.includes(host) && url.includes("夕焼けの山"),
                ),
            )
            .toBe(true)
    }
    await card.getByRole("button", { name: "共有メニュー" }).click()
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (window as unknown as { __shared: ShareData[] }).__shared[0]
                        ?.text,
            ),
        )
        .toContain("夕焼けの山")

    await card.getByRole("button", { name: "共有を閉じる" }).click()
    await expect(share).toBeFocused()
    await expect(card.getByRole("link", { name: "Entryを開く" })).toBeVisible()
})

test("共有メニューを使えない端末では、共有メニューを出さない", async ({
    page,
}) => {
    const card = await open(page, false)
    await card.getByRole("button", { name: "共有", exact: true }).click()
    await expect(card.getByRole("button", { name: "X に投稿" })).toBeVisible()
    await expect(
        card.getByRole("button", { name: "共有メニュー" }),
    ).toHaveCount(0)
})

for (const width of [390, 1200])
    test(`「…」のメニューは、キーボードでも選べて、外側を押すと閉じる（幅${width}px）`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 844 })
        const card = await open(page, false)
        const more = card.getByRole("button", { name: "投稿のメニュー" })
        const menu = page.getByRole("menu", { name: "投稿のメニュー" })
        await more.click()
        // お試し表示では Bluesky を開けない。使えない項目は残したまま飛ばす
        await expect(
            menu.getByRole("menuitem", { name: "Bluesky で開く" }),
        ).toHaveAttribute("aria-disabled", "true")
        await expect(
            menu.getByRole("menuitem", { name: "投稿を削除" }),
        ).toBeFocused()
        const right = async (locator: Locator) => {
            const box = (await locator.boundingBox())!
            return box.x + box.width
        }
        expect(
            Math.abs((await right(menu)) - (await right(more))),
        ).toBeLessThan(2)
        await page.keyboard.press("Escape")
        await expect(menu).toHaveCount(0)
        await expect(more).toBeFocused()

        // 画面を送ると閉じる
        await more.click()
        await page.mouse.wheel(0, 200)
        await expect(menu).toHaveCount(0)

        await more.click()
        await page.getByRole("heading", { name: "投稿一覧" }).click()
        await expect(menu).toHaveCount(0)

        await more.press("Enter")
        await page.keyboard.press("Enter")
        await expect(
            page.getByRole("button", { name: "Skyshareリンクを削除" }),
        ).toBeVisible()
    })
