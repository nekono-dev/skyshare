/**
 * Verifies that pages requiring a login send visitors without a usable session to the login page.
 * Guest mode (`?guest`) must stay on the requested page.
 */
import { expect, test } from "@playwright/test"
import { loginWithAppPassword } from "./support"

const PROTECTED_PATHS = [
    "/",
    "/post/",
    "/entries/",
    "/settings/",
    "/accounts/",
    "/feedback/",
]

test.describe("redirect to login", () => {
    for (const path of PROTECTED_PATHS) {
        test(`without a session: ${path}`, async ({ page }) => {
            await page.goto(path)
            await expect(page).toHaveURL(/:4321\/login\/$/)
        })
    }

    for (const path of ["/entries/", "/settings/"]) {
        test(`after the session disappears, via navigation: ${path}`, async ({
            page,
            context,
        }) => {
            await loginWithAppPassword(page)
            await page.waitForLoadState("networkidle")
            await context.clearCookies()
            await page.locator(`[data-nav] a[href="${path}"]:visible`).click()
            await expect(page).toHaveURL(/:4321\/login\/$/)
        })
    }

    test("with an expired session: /settings/", async ({ page }) => {
        await loginWithAppPassword(page)
        // The account list still returns 200 for an expired session; only authenticated APIs return 401.
        await page.route("**/v2/schedules/?source=legacy", route =>
            route.fulfill({ status: 401, json: { error: "Unauthorized" } }),
        )
        await page.goto("/settings/")
        await expect(page).toHaveURL(/:4321\/login\/$/)
    })

    test("a network failure keeps the login guidance: /feedback/", async ({
        page,
    }) => {
        await page.route("**/v2/bsky/session/", route => route.abort())
        await page.goto("/feedback/")
        await expect(page.getByTestId("feedback-login-required")).toBeVisible()
        await expect(page).toHaveURL(/:4321\/feedback\/$/)
    })

    for (const path of ["/entries/", "/settings/"]) {
        test(`guest mode stays on the page: ${path}`, async ({ page }) => {
            await page.goto(`${path}?guest=1`)
            await page.waitForLoadState("networkidle")
            await expect(page).toHaveURL(new RegExp(`:4321${path}\\?guest=1$`))
        })
    }

    test("a logged-in user stays on the settings page", async ({ page }) => {
        await loginWithAppPassword(page)
        await page.goto("/settings/")
        await page.waitForLoadState("networkidle")
        await expect(page).toHaveURL(/:4321\/settings\/$/)
    })
})
