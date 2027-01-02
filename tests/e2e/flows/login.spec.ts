/**
 * Verifies app password and OAuth login through the fake Bluesky service.
 */
import { expect, test } from "@playwright/test"
import {
    fakeRequestPaths,
    hasSessionCookie,
    loginWithAppPassword,
} from "./support"

test.describe("login flow", () => {
    test("does not link to unavailable public survey results", async ({
        page,
    }) => {
        await page.goto("/login/")
        await expect(page.locator('a[href="/surveys/"]')).toHaveCount(0)
        await expect(
            page.getByText("ログイン時のアンケートの結果は"),
        ).toHaveCount(0)
        await expect(
            page.getByText("Results of the login survey are published"),
        ).toHaveCount(0)

        // The settings page requires a login; without one it redirects back to the login page.
        await loginWithAppPassword(page)
        await page.goto("/settings/")
        await expect(page.locator('a[href="/privacy/"]')).toBeVisible()
        await expect(page.locator('a[href="/surveys/"]')).toHaveCount(0)

        const response = await page.goto("/surveys/")
        expect(response?.status()).toBe(404)
    })

    test("labels the language dropdown", async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 820 })
        await page.goto("/login/")
        const label = page.getByText("表示言語", { exact: true })
        await expect(label).toBeInViewport({ ratio: 1 })
        await expect(
            page.getByRole("combobox", { name: "表示言語" }),
        ).toBeInViewport({ ratio: 1 })
    })

    for (const width of [390, 1005, 1440])
        test(`swaps the buttons for the password form in place (${width}px)`, async ({
            page,
        }) => {
            await page.setViewportSize({ width, height: 820 })
            await page.goto("/login/")
            const oauth = page.getByRole("button", {
                name: "Bluesky でログイン",
            })
            const toggle = page.getByRole("button", {
                name: "従来形式でログイン",
            })
            const topOf = async (selector: string) =>
                (await page.locator(selector).first().boundingBox())!.y
            const logo = await topOf('img[src$="longlogo.svg"]')
            const intro = await topOf("ol")
            await toggle.click()
            await expect(page.locator("#username")).toBeFocused()
            await expect(oauth).toHaveCount(0)
            expect(await topOf('img[src$="longlogo.svg"]')).toBe(logo)
            // PC では、下の紹介も動かさない
            if (width > 848) expect(await topOf("ol")).toBe(intro)

            await page.getByRole("button", { name: "戻る" }).click()
            await expect(oauth).toBeVisible()
            await expect(toggle).toBeFocused()
        })

    test("logs in with an app password through the login form", async ({
        page,
        context,
    }) => {
        const before = (await fakeRequestPaths()).length
        await page.goto("/login/")
        await page.getByText("従来形式でログイン").click()
        await page.locator("#username").fill("alice.test")
        await page.locator("#password").fill("app-password-fixture")
        await page
            .getByRole("button", { name: "ログイン", exact: true })
            .click()
        await expect(page).toHaveURL(/:4321\/$/)
        expect(await hasSessionCookie(context)).toBe(true)
        const called = (await fakeRequestPaths()).slice(before)
        expect(called).toContain("POST /xrpc/com.atproto.server.createSession")
    })

    test("logs in with OAuth through the authorization server", async ({
        page,
        context,
    }) => {
        const before = (await fakeRequestPaths()).length
        await page.goto("/login/")
        await page.getByRole("button", { name: "Bluesky でログイン" }).click()
        await expect(page).toHaveURL(/:4321\/$/, { timeout: 30_000 })
        expect(await hasSessionCookie(context)).toBe(true)
        const called = (await fakeRequestPaths()).slice(before)
        expect(called).toEqual(
            expect.arrayContaining([
                "POST /oauth/par",
                "GET /oauth/authorize",
                "POST /oauth/token",
            ]),
        )
    })
})
