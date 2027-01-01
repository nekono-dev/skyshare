/**
 * 投稿一覧と Entry 一覧が、開き直しても読み込み直さず、下に引いたときだけ新しいものを上に加えることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"
import { loginWithAppPassword } from "./support"

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

const TIME = "2026-12-01T00:00:00.000Z"
const thread = (name: string) => ({
    rootPost: {
        uri: `at://did:plc:e2e/app.bsky.feed.post/${name}`,
        cid: name,
        url: "https://bsky.app/",
        indexedAt: TIME,
        text: `投稿${name}`,
        author: { did: "did:plc:e2e", handle: "alice.test" },
        images: [],
    },
    replies: [],
})
const entry = (name: string) => ({
    uri: `at://did:plc:e2e/dev.nekono.skyshare.entry/${name}`,
    cid: name,
    createdAt: TIME,
    sourceUri: thread(name).rootPost.uri,
    sourceCid: name,
    heading: `題名${name}`,
    caption: `Entry${name}`,
})

/** 一覧の API を差し替え、先頭の取得の回数を数える */
const mockLists = async (page: Page) => {
    // ログインの直後に開くホームの読み込みを、回数に含めない
    await page.waitForLoadState("networkidle")
    const state = { names: ["20", "19"], timeline: 0, entries: 0 }
    await page.route(/\/v2\/entries\/\?/, route => {
        const next = new URL(route.request().url()).searchParams.get("cursor")
        if (!next) state.timeline++
        return route.fulfill({
            json: next
                ? {
                      threads: Array.from({ length: 8 }, (_, i) =>
                          thread(`0${i}`),
                      ),
                  }
                : { threads: state.names.map(thread), cursor: "next" },
        })
    })
    await page.route(/\/v2\/entries\/skyshare\/\?/, route => {
        state.entries++
        return route.fulfill({ json: { entries: state.names.map(entry) } })
    })
    return state
}

const pull = async (page: Page, distance: number) => {
    const client = await page.context().newCDPSession(page)
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
        client.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: y === undefined ? [] : [{ x: 200, y }],
        })
    await touch("touchStart", 420)
    for (let i = 1; i <= 10; i++) {
        await touch("touchMove", 420 + (distance * i) / 10)
        await page.waitForTimeout(15)
    }
    const ready = await page
        .getByTestId("pull-indicator")
        .getAttribute("data-ready")
    await touch("touchEnd")
    return ready
}
const tab = (page: Page, name: string) =>
    page.locator('[data-nav="footer"]').getByRole("link", { name }).click()

test("開き直しても読み込まず、引くと新しい投稿が上に加わり、続きは残る", async ({
    page,
}) => {
    await loginWithAppPassword(page)
    const lists = await mockLists(page)
    await page.goto("/")
    const cards = page.locator("article")
    await expect(cards).toHaveCount(10)
    expect(lists.timeline).toBe(1)

    await page.evaluate(() => window.scrollTo(0, 0))
    await tab(page, "Entry")
    await expect(page.getByText("Entry20")).toBeVisible()
    expect(lists.entries).toBe(1)
    await page.locator('[data-nav="footer"] a[href="/"]').click()
    await expect(cards).toHaveCount(10)
    await page.waitForTimeout(500)
    expect(lists.timeline).toBe(1)

    // 少し引いただけでは更新しない
    lists.names.unshift("21")
    expect(await pull(page, 60)).toBe("false")
    await page.waitForTimeout(300)
    expect(lists.timeline).toBe(1)
    await expect(page.getByTestId("pull-indicator")).toBeHidden()

    expect(await pull(page, 220)).toBe("true")
    await expect(cards.first()).toContainText("投稿21")
    await expect(cards).toHaveCount(11)
    await expect(page.getByText("投稿07")).toHaveCount(1)
    expect(lists.timeline).toBe(2)

    // Entry 一覧は、まだ引いていないので前のまま。引くと加わる
    await tab(page, "Entry")
    await expect(page.getByText("Entry20")).toBeVisible()
    await expect(page.getByText("Entry21")).toHaveCount(0)
    await pull(page, 220)
    await expect(page.getByText("Entry21")).toBeVisible()
    expect(lists.entries).toBe(2)
})

test("途中まで送っているときと、画面を重ねているときは、引いても更新しない", async ({
    page,
}) => {
    await loginWithAppPassword(page)
    const lists = await mockLists(page)
    await page.goto("/")
    await expect(page.locator("article")).toHaveCount(10)
    await page.evaluate(() => window.scrollTo(0, 400))
    await pull(page, 220)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.getByRole("button", { name: "下書き", exact: true }).click()
    await expect(page.getByRole("dialog")).toBeVisible()
    await pull(page, 220)
    await page.waitForTimeout(500)
    expect(lists.timeline).toBe(1)
})

test("更新できなくても一覧は残り、理由を出す", async ({ page }) => {
    await loginWithAppPassword(page)
    await mockLists(page)
    await page.goto("/")
    await expect(page.locator("article")).toHaveCount(10)
    await page.route(/\/v2\/entries\/\?/, route =>
        route.fulfill({ status: 500, json: { error: "InternalServerError" } }),
    )
    await page.evaluate(() => window.scrollTo(0, 0))
    await pull(page, 220)
    await expect(page.getByRole("alert")).toBeVisible()
    await expect(page.locator("article")).toHaveCount(10)
})
