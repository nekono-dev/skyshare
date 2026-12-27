/**
 * 下書きと予約の一覧が、送るだけで続きを読み込むことと、スレッドに加えた投稿を外せることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"
import { loginWithAppPassword } from "./support"

const PAGE = 20

/** 45 件を、`cursor`（次の開始位置）で 20 件ずつ返す */
const pageOf = <T>(url: string, make: (index: number) => T) => {
    const start = Number(new URL(url).searchParams.get("cursor") ?? 0)
    const end = Math.min(start + PAGE, 45)
    return {
        list: Array.from({ length: end - start }, (_, i) => make(start + i)),
        cursor: end < 45 ? String(end) : undefined,
    }
}

const openPicker = async (page: Page) => {
    await loginWithAppPassword(page)
    await page.goto("/post/")
    await page.waitForLoadState("networkidle")
    await page.getByRole("button", { name: "下書き・予約" }).click()
    return page.getByRole("dialog", { name: "下書き・予約" })
}

test("下書きと予約の一覧は、送ると続きが出る", async ({ page }) => {
    await page.route(/\/v2\/bsky\/drafts\/?(\?.*)?$/, route => {
        const { list, cursor } = pageOf(route.request().url(), i => ({
            id: `draft${i}`,
            posts: [{ text: `下書き${i}番` }],
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
        }))
        return route.fulfill({ json: { drafts: list, cursor } })
    })
    await page.route(/\/v2\/schedules\/?(\?.*)?$/, route => {
        const { list, cursor } = pageOf(route.request().url(), i => ({
            id: `schedule${i}`,
            status: "pending",
            runAt: "2027-01-01T00:00:00Z",
            preview: `予約${i}番`,
            postCount: 1,
            thumbnailIndex: null,
            lastError: null,
        }))
        return route.fulfill({ json: { items: list, cursor } })
    })
    const dialog = await openPicker(page)

    for (const [tab, name] of [
        ["下書き", "下書き"],
        ["予約", "予約"],
    ]) {
        await dialog.getByRole("tab", { name: tab }).click()
        await expect(dialog.getByText(`${name}0番`)).toBeVisible()
        await expect(dialog.getByText(`${name}44番`)).toHaveCount(0)
        for (const last of [19, 39, 44])
            await dialog
                .getByText(`${name}${last}番`, { exact: true })
                .scrollIntoViewIfNeeded()
        await expect(
            dialog.getByText(new RegExp(`^${name}\\d+番$`)),
        ).toHaveCount(45)
    }
})

test("スレッドに加えた投稿は、編集しているその場で外せる", async ({ page }) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    const editor = page
        .locator("[data-post-body-editor]")
        .filter({ visible: true })
    const remove = page.getByRole("button", { name: "この投稿を削除" })
    await editor.click()
    await page.keyboard.type("1件目")
    await expect(remove).toHaveCount(0)

    await page.getByRole("button", { name: "スレッドに追加" }).click()
    await editor.click()
    await page.keyboard.type("2件目")
    await remove.click()
    await expect(editor).toHaveText("1件目")
    await expect(page.getByTestId("thread-segment-1")).toHaveCount(0)
    await expect(remove).toHaveCount(0)
})
