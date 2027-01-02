/**
 * 削除の確認と Entry の編集が、投稿・Entry の行の中で終わることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"
import { loginWithAppPassword } from "./support"

const postPanel = (page: Page) =>
    page.getByRole("group", { name: "Entry削除確認" })
const finalPanel = (page: Page) =>
    page.getByRole("group", { name: "Bluesky投稿削除の最終確認" })

test("投稿の削除は、範囲を選んだ後に最終確認を挟む。取り消すと元に戻る", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 667 })
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    const card = page.locator("article").filter({ hasText: /夕焼けの山/ })
    await card.getByRole("button", { name: "投稿のメニュー" }).click()
    await page.getByRole("menuitem", { name: "投稿を削除" }).click()

    // 「…」から離れていても、確認の欄が画面の中に入る
    const cancel = card.getByRole("button", { name: "キャンセル" })
    await expect(cancel).toBeInViewport({ ratio: 1 })
    // 下のメニューと、新規投稿の丸いボタンに重ならない
    const launcher = page
        .getByRole("button", { name: "新規投稿" })
        .filter({ visible: true })
    const bottomOf = (box: { y: number; height: number }) => box.y + box.height
    await expect
        .poll(async () => {
            const panel = (await postPanel(page).boundingBox())!
            return bottomOf(panel) <= (await launcher.boundingBox())!.y
        })
        .toBe(true)
    await expect(page.getByRole("dialog")).toHaveCount(0)

    await card
        .getByRole("button", { name: "リンク・Bluesky投稿を削除" })
        .click()
    await expect(finalPanel(page)).toContainText("投稿1件を削除します")
    await cancel.click()
    await expect(postPanel(page)).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(postPanel(page)).toHaveCount(0)
    await expect(
        card.getByRole("button", { name: "共有", exact: true }),
    ).toBeVisible()

    await card.getByRole("button", { name: "投稿のメニュー" }).click()
    await page.getByRole("menuitem", { name: "投稿を削除" }).click()
    await card
        .getByRole("button", { name: "リンク・Bluesky投稿を削除" })
        .click()
    await card.getByRole("button", { name: "全て削除" }).click()
    await expect(card).toHaveCount(0)
})

test.describe("Entry 一覧", () => {
    const URI = "at://did:plc:e2e/dev.nekono.skyshare.entry/abc"
    const entry = (id: string, extra = {}) => ({
        uri: `${URI}${id}`,
        cid: "bafy",
        createdAt: "2026-01-01T00:00:00.000Z",
        sourceUri: `at://did:plc:e2e/app.bsky.feed.post/${id}`,
        sourceCid: "bafy",
        heading: "見出し",
        caption: `${id}番の説明`,
        ...extra,
    })
    const open = async (page: Page) => {
        await loginWithAppPassword(page)
        await page.route(/\/v2\/entries\/skyshare/, route =>
            route.fulfill({
                json: {
                    entries: [entry("1"), entry("2", { orphaned: true })],
                },
            }),
        )
        // 削除できる範囲を調べられない状態にする
        await page.route(/getPostThread/, route => route.abort())
        await page.goto("/entries/")
        await expect(page.locator("article")).toHaveCount(2)
        return (text: string) =>
            page.locator("article").filter({ hasText: text })
    }

    test("編集は行の中で開き、保存すると一覧に反映される", async ({ page }) => {
        const row = await open(page)
        const bodies: unknown[] = []
        await page.route(/\/v2\/entry\//, route => {
            bodies.push(route.request().postDataJSON())
            return route.fulfill({ json: {} })
        })
        await row("1番の説明").getByRole("button", { name: "編集" }).click()
        const panel = page.getByRole("group", { name: "Entry編集" })
        const save = panel.getByRole("button", { name: "保存" })
        await expect(save).toBeDisabled()
        await panel.getByLabel("キャプション").fill("直した説明")
        await save.click()
        await expect(panel).toHaveCount(0)
        await expect(row("直した説明")).toBeVisible()
        expect(bodies).toEqual([
            { uri: `${URI}1`, heading: "見出し", caption: "直した説明" },
        ])
    })

    test("投稿を削除できないときは理由を出し、元の投稿がない Entry はすぐ確認する", async ({
        page,
    }) => {
        const row = await open(page)
        await row("1番の説明").getByRole("button", { name: "削除" }).click()
        await expect(
            page.getByRole("button", { name: "リンク・Bluesky投稿を削除" }),
        ).toBeDisabled()
        await expect(postPanel(page).locator("p").nth(1)).toBeVisible()
        await postPanel(page)
            .getByRole("button", { name: "キャンセル" })
            .click()

        const deleted: unknown[] = []
        await page.route(/\/v2\/entry\//, route => {
            deleted.push(route.request().postDataJSON())
            return route.fulfill({ json: {} })
        })
        await row("2番の説明").getByRole("button", { name: "削除" }).click()
        await expect(page.getByText("このEntryを削除しますか？")).toBeVisible()
        await postPanel(page)
            .getByRole("button", { name: "削除", exact: true })
            .click()
        await expect(page.locator("article")).toHaveCount(1)
        expect(deleted).toEqual([{ uri: `${URI}2` }])
    })
})
