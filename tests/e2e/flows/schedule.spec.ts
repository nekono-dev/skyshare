/**
 * Verifies that a scheduled post can be enabled, created on fake Chronosky, and listed.
 */
import { expect, test } from "@playwright/test"
import { fakeRequestPaths, loginWithAppPassword } from "./support"

const TEXT = "E2E の予約投稿です"

/** Returns a datetime-local value two hours ahead, rounded to the minute. */
const runAtInput = (): string => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000)
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

test.describe("schedule flow", () => {
    test("enables scheduling, schedules a post, and lists it", async ({
        page,
    }) => {
        await loginWithAppPassword(page)
        const before = (await fakeRequestPaths()).length

        // Turning the switch on shows the state of the Chronosky connection.
        await page.goto("/settings/")
        await page.waitForLoadState("networkidle")
        // The switch input is visually hidden, so click its label.
        await page.locator('label[for="setting-scheduledPost"]').click()
        await expect(
            page.getByRole("switch", { name: "予約投稿" }),
        ).toBeChecked()
        await expect(page.getByTestId("chronosky-connection")).toHaveAttribute(
            "data-state",
            "ready",
        )

        // Schedule a post for the selected date and time.
        await page.goto("/post/")
        await page.waitForLoadState("networkidle")
        const body = page.locator('[contenteditable="true"]').first()
        await expect(body).toBeVisible()
        await body.click()
        await page.keyboard.type(TEXT)
        await page.getByTestId("schedule-picker-button").click()
        await page.locator('input[type="datetime-local"]').fill(runAtInput())
        await page.getByRole("button", { name: "設定", exact: true }).click()
        await expect(page.getByTestId("schedule-run-at-label")).toBeVisible()

        const scheduled = page.waitForResponse(
            res =>
                res.url().endsWith("/v2/schedules/") &&
                res.request().method() === "POST",
        )
        await page.getByRole("button", { name: "予約", exact: true }).click()
        expect((await scheduled).status()).toBe(200)
        // The schedule goes to Chronosky, and nothing is posted to fake Bluesky.
        const paths = (await fakeRequestPaths()).slice(before)
        expect(paths).toContain("POST /xrpc/app.chronosky.schedule.createPost")
        expect(paths).not.toContain("POST /xrpc/com.atproto.repo.applyWrites")

        // The created item appears in the scheduled list without executing it.
        await page.goto("/post/")
        await page.waitForLoadState("networkidle")
        await page.getByRole("button", { name: "下書き・予約" }).click()
        await page.getByRole("tab", { name: "予約" }).click()
        await expect(page.getByTestId("schedule-list")).toContainText(TEXT)
    })
})
