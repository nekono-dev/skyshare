/**
 * クリエイターモードで予約投稿をオンにし、偽の Chronosky に予約して、一覧と取り消しまで使えることを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"
import { fakeRequestPaths, loginWithAppPassword } from "./support"

const TEXT = "E2E の予約投稿です"

/** 2 時間後の、`datetime-local` の入力値（分まで） */
const runAtInput = (): string => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000)
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** 絵で描いたスイッチは入力欄が隠れているため、見えているラベルを押す */
const flip = (page: Page, key: "creatorMode" | "scheduledPost") =>
    page.locator(`label[for="setting-${key}"]`).last().click()
const scheduleSwitch = (page: Page) =>
    page.getByRole("switch", { name: "予約投稿" })
const openPost = async (page: Page) => {
    await page.goto("/post/")
    await page.waitForLoadState("networkidle")
}
const setRunAt = async (page: Page) => {
    await page.locator("[data-post-body-editor]").first().click()
    await page.keyboard.type(TEXT)
    await page.getByTestId("schedule-picker-button").click()
    await page.locator('input[type="datetime-local"]').fill(runAtInput())
    await page.getByRole("button", { name: "設定", exact: true }).click()
    await expect(
        page.getByText(/に予約（共有画面は開きません）$/),
    ).toBeVisible()
}

test("設定でオンにして予約し、オフにした後も一覧から取り消せる", async ({
    page,
}) => {
    await loginWithAppPassword(page)
    const before = (await fakeRequestPaths()).length

    // ふだんは予約の道具を出さない
    await openPost(page)
    await expect(page.getByTestId("schedule-picker-button")).toHaveCount(0)
    await expect(
        page.getByRole("button", { name: "下書き", exact: true }),
    ).toBeVisible()

    await page.goto("/settings/")
    await page.waitForLoadState("networkidle")
    await expect(scheduleSwitch(page)).toHaveCount(0)
    await flip(page, "creatorMode")
    await flip(page, "scheduledPost")
    await expect(scheduleSwitch(page)).toBeChecked()
    await expect(page.getByTestId("chronosky-connection")).toHaveAttribute(
        "data-state",
        "ready",
    )

    await openPost(page)
    await setRunAt(page)
    // 予約では共有画面を開かないため、共有先は選べない
    await expect(
        page.getByRole("radio", { name: "共有メニュー" }),
    ).toBeDisabled()
    const scheduled = page.waitForResponse(
        res =>
            res.url().endsWith("/v2/schedules/") &&
            res.request().method() === "POST",
    )
    await page.getByRole("button", { name: "予約", exact: true }).click()
    expect((await scheduled).status()).toBe(200)
    // Chronosky に登録し、Bluesky にはまだ投稿しない
    const paths = (await fakeRequestPaths()).slice(before)
    expect(paths).toContain("POST /xrpc/app.chronosky.schedule.createPost")
    expect(paths).not.toContain("POST /xrpc/com.atproto.repo.applyWrites")

    // モードを切っても、予約が残っている間は一覧と取り消しが残る
    await openPost(page)
    await page
        .getByRole("button", { name: "クリエイターモード（オン）" })
        .click()
    await flip(page, "creatorMode")
    await expect(page.getByTestId("schedule-picker-button")).toHaveCount(0)
    await page.getByRole("button", { name: "下書き・予約" }).click()
    await page.getByRole("tab", { name: "予約" }).click()
    const list = page.getByTestId("schedule-list")
    const rows = list.getByRole("listitem").filter({ hasText: TEXT })
    await expect(rows.first()).toBeVisible()
    while ((await rows.count()) > 0) {
        const count = await rows.count()
        await rows.first().getByRole("button").click()
        await page
            .getByRole("dialog")
            .last()
            .getByRole("button", { name: "予約を取り消す" })
            .click()
        await expect(rows).toHaveCount(count - 1)
    }
    await openPost(page)
    await expect(
        page.getByRole("button", { name: "下書き", exact: true }),
    ).toBeVisible()
})

test("予約日時を入れたまま切ろうとすると確認し、外すまで予約のまま残す", async ({
    page,
}) => {
    await loginWithAppPassword(page)
    await page.evaluate(() => {
        localStorage.setItem("creatorMode", "true")
        localStorage.setItem("scheduleEnabled", "true")
    })
    await openPost(page)
    await setRunAt(page)
    await page
        .getByRole("button", { name: "クリエイターモード（オン）" })
        .click()
    await flip(page, "scheduledPost")
    const confirm = page.getByRole("group", {
        name: /^予約日時（.+）を外しますか？/,
    })
    await expect(confirm).toBeVisible()
    await confirm.getByRole("button", { name: "キャンセル" }).click()
    await expect(scheduleSwitch(page)).toBeChecked()
    await expect(page.getByTestId("composer-submit")).toHaveText("予約")

    await flip(page, "scheduledPost")
    await confirm.getByRole("button", { name: "外してオフにする" }).click()
    await expect(scheduleSwitch(page)).not.toBeChecked()
    await expect(page.getByTestId("composer-submit")).toHaveText("投稿")
    await expect(page.locator("[data-post-body-editor]").first()).toHaveText(
        TEXT,
    )
    await expect(page.getByTestId("schedule-picker-button")).toHaveCount(0)
})
