/**
 * ログインの切れたアカウントを押すと、そのまま Bluesky のログインのページへ進むことを確かめる。
 */
import { expect, test, type Page } from "@playwright/test"
import { fakeRequestPaths, loginWithAppPassword } from "./support"

/** ログインの切れたアカウントを一覧に加えて開く */
const open = async (page: Page) => {
    await loginWithAppPassword(page)
    await page.route("**/v2/bsky/session/", async route => {
        const method = route.request().method()
        if (method === "PUT")
            return route.fulfill({
                status: 401,
                json: { error: "Unauthorized" },
            })
        if (method !== "GET") return route.fallback()
        const res = await route.fetch()
        const body = (await res.json()) as { accounts: object[] }
        body.accounts.push({
            did: "did:plc:expired",
            handle: "expired.test",
            isActive: false,
        })
        return route.fulfill({ response: res, json: body })
    })
    await page.goto("/accounts/")
    await page.waitForLoadState("networkidle")
}
const expired = (page: Page) =>
    page.getByRole("button", { name: /@expired\.test/ })

test("押すと、そのアカウントを指定してログインのページへ進む", async ({
    page,
}) => {
    await open(page)
    const before = (await fakeRequestPaths()).length
    const started = page.waitForRequest("**/session/authorization/")
    await expired(page).click()
    expect((await started).postDataJSON()).toEqual({
        returnTo: "/accounts/",
        loginHint: "expired.test",
    })
    await expect
        .poll(async () => (await fakeRequestPaths()).slice(before))
        .toContain("GET /oauth/authorize")
})

test("始められなければ、理由を出してログインの方法を選べる", async ({
    page,
}) => {
    await open(page)
    await page.route("**/session/authorization/", route =>
        route.fulfill({ status: 502, json: { error: "BadGateway" } }),
    )
    await expired(page).click()
    await expect(
        page.getByRole("heading", { name: "@expired.test に再ログイン" }),
    ).toBeVisible()
    await expect(
        page.getByRole("button", { name: "Bluesky でログイン" }),
    ).toBeEnabled()
    await page.getByText("従来形式でログイン").click()
    await expect(page.locator("#username")).toHaveValue("expired.test")
})
