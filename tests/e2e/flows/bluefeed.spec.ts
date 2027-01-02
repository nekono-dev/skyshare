/**
 * クリエイターモードで bluefeed との連携をオンにし、偽の bluefeed のフィードを選んで、投稿を加えられることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"
import { fakeRequestPaths, loginWithAppPassword } from "./support"

const ADD = "POST /xrpc/app.bluefeed.feed.addPosts"
const LIST = "GET /xrpc/app.bluefeed.feed.listFeeds"
const openButton = (page: Page) => page.getByTestId("feed-picker-button")
/** フィードの一覧。スマホでは下から出る画面、広い画面ではその場で開く欄 */
const panel = (page: Page) =>
    page
        .getByRole("dialog", { name: "フィードに追加" })
        .or(page.getByRole("group", { name: "フィードに追加" }))
const selected = (page: Page) => page.getByTestId("selected-feed")
/** フィードに関する知らせ（投稿の結果とは別に出る） */
const notice = (page: Page) =>
    page.getByTestId("toast").filter({ hasText: "に追加" })

const start = async (page: Page) => {
    await loginWithAppPassword(page)
    await page.evaluate(() => {
        localStorage.setItem("creatorMode", "true")
        localStorage.setItem("scheduleEnabled", "true")
        localStorage.setItem("shareTarget", "ask")
    })
    await page.goto("/post/")
    await page.waitForLoadState("networkidle")
}
const choose = async (page: Page, name: string) => {
    await openButton(page).click()
    await panel(page).getByText(name, { exact: true }).click()
    await expect(panel(page)).toHaveCount(0)
}

test("連携をオンにしてフィードを選び、投稿すると、そのフィードに加わる", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await start(page)
    const before = (await fakeRequestPaths()).length
    const requests = async () => (await fakeRequestPaths()).slice(before)

    // オンにしただけでは問い合わせない
    await expect(openButton(page)).toHaveCount(0)
    await page
        .getByRole("button", { name: "クリエイターモード（オン）" })
        .click()
    await page.locator('label[for="setting-bluefeed"]').last().click()
    await page
        .getByRole("dialog", { name: "クリエイターモード" })
        .getByRole("button", { name: "閉じる" })
        .click()
    await expect(openButton(page)).toBeVisible()
    expect(await requests()).not.toContain(LIST)

    // 道具がすべて並んでも、「投稿」と 1 行に収まる
    const submit = page.getByTestId("composer-submit")
    for (const width of [320, 375, 390]) {
        await page.setViewportSize({ width, height: 844 })
        await expect
            .poll(async () => {
                const tool = (await openButton(page).boundingBox())!
                const post = (await submit.boundingBox())!
                return Math.abs(
                    tool.y + tool.height / 2 - post.y - post.height / 2,
                )
            })
            .toBeLessThan(4)
        const post = (await submit.boundingBox())!
        expect(post.x + post.width).toBeLessThanOrEqual(width)
    }

    // 一覧は 4 つ半だけ見せ、残りは欄の中を送る
    await openButton(page).click()
    await expect(
        page.getByRole("dialog", { name: "フィードに追加" }),
    ).toBeVisible()
    const list = panel(page).getByRole("radiogroup")
    await expect(list.getByRole("radio")).toHaveCount(7)
    const { rows, hidden } = await list.evaluate(el => ({
        rows: el.clientHeight / el.firstElementChild!.clientHeight,
        hidden: el.scrollHeight - el.clientHeight,
    }))
    expect(rows).toBeGreaterThan(4.3)
    expect(rows).toBeLessThan(4.8)
    expect(hidden).toBeGreaterThan(0)
    await list.getByText("水彩", { exact: true }).click()
    await expect(selected(page)).toContainText("「水彩」に追加")

    await page.locator("[data-post-body-editor]").first().click()
    await page.keyboard.type("E2E のフィードへの投稿です")
    await page.getByTestId("composer-submit").click()
    await expect(notice(page)).toContainText("「水彩」に追加しました。")
    const paths = await requests()
    expect(paths.filter(path => path === ADD)).toHaveLength(1)
    expect(paths.indexOf(ADD)).toBeGreaterThan(
        paths.indexOf("POST /xrpc/com.atproto.repo.applyWrites"),
    )
    // 次の投稿には引き継がない
    await expect(selected(page)).toHaveCount(0)
    await expect(openButton(page)).toHaveAttribute("aria-pressed", "false")
})

test("フィードを外すと加えず、連携を切ると選んだものも外れる", async ({
    page,
}) => {
    await start(page)
    await page.evaluate(() => localStorage.setItem("bluefeedEnabled", "true"))
    await page.reload()
    await page.waitForLoadState("networkidle")
    await choose(page, "漫画")
    await selected(page)
        .getByRole("button", { name: "フィードに追加しない" })
        .click()
    await expect(selected(page)).toHaveCount(0)
    await expect(page.getByTestId("schedule-picker-button")).toBeEnabled()

    await choose(page, "漫画")
    await page
        .getByRole("button", { name: "クリエイターモード（オン）" })
        .click()
    const toggle = page.locator('label[for="setting-bluefeed"]').last()
    await toggle.click()
    await expect(openButton(page)).toHaveCount(0)
    await toggle.click()
    await expect(openButton(page)).toHaveAttribute("aria-pressed", "false")
})

test("追加に失敗しても投稿は成功し、再試行できる", async ({ page }) => {
    await start(page)
    await page.evaluate(() => localStorage.setItem("bluefeedEnabled", "true"))
    await page.goto("/")
    await page.waitForLoadState("networkidle")
    await choose(page, "スケッチ")
    let fail = true
    await page.route("**/v2/bluefeed/posts/", route =>
        fail
            ? route.fulfill({ json: { result: "unavailable" } })
            : route.continue(),
    )
    await page.locator("[data-post-body-editor]").first().click()
    await page.keyboard.type("失敗した後に試し直す投稿")
    await page.getByTestId("composer-submit").first().click()
    await expect(notice(page)).toContainText(
        "「スケッチ」に追加できませんでした。",
    )
    fail = false
    await notice(page).getByRole("button", { name: "再試行" }).click()
    await expect(notice(page)).toContainText("「スケッチ」に追加しました。")
})

test("予約とフィードの片方を使っている間にもう片方を押すと、切り替えるかを聞く", async ({
    page,
}) => {
    await start(page)
    await page.evaluate(() => localStorage.setItem("bluefeedEnabled", "true"))
    await page.reload()
    await page.waitForLoadState("networkidle")
    const calendar = page.getByTestId("schedule-picker-button")
    await choose(page, "漫画")

    // フィード → 予約
    await calendar.click()
    const toSchedule = page.getByRole("dialog", {
        name: "予約投稿に切り替えますか？",
    })
    await toSchedule.getByRole("button", { name: "やめる" }).click()
    await expect(selected(page)).toContainText("「漫画」に追加")
    await calendar.click()
    await toSchedule.getByRole("button", { name: "切り替える" }).click()
    await expect(toSchedule).toHaveCount(0)
    await expect(selected(page)).toHaveCount(0)
    await page.locator("[data-post-body-editor]").first().click()
    await page.keyboard.type("切り替えの確認")
    await page.getByRole("button", { name: "設定", exact: true }).click()
    await expect(page.getByTestId("composer-submit")).toHaveText("予約")

    // 予約 → フィード
    await openButton(page).click()
    const toFeed = page.getByRole("dialog", {
        name: "フィードに切り替えますか？",
    })
    await expect(toFeed).toContainText("予約は外れ、すぐ公開されます。")
    await toFeed.getByRole("button", { name: "切り替える" }).click()
    await expect(page.getByTestId("composer-submit")).toHaveText("投稿")
    await panel(page).getByText("水彩", { exact: true }).click()
    await expect(selected(page)).toContainText("「水彩」に追加")
})
