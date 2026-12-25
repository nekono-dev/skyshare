/**
 * Verifies the path from the login page through the introduction to the guest demo.
 */
import { expect, test } from "@playwright/test"

test.describe("guest demo", () => {
    test("goes from the login page to the demo and back to login", async ({
        page,
    }) => {
        await page.goto("/login/")
        await page.getByRole("link", { name: "Skyshareでできること" }).click()
        await expect(page).toHaveURL(/\/guest\/$/)
        await expect(
            page.getByRole("heading", { level: 1, name: /Blueskyへの投稿を/ }),
        ).toBeVisible()

        await page.getByRole("link", { name: "画面を試す" }).click()
        await expect(page).toHaveURL(/\/\?guest=1$/)
        await expect(page.getByText(/^お試し表示です/)).toBeVisible()
        for (const text of [
            /夕焼けの山を描きました/,
            /海へ行ってきました/,
            /星空を撮影しました/,
        ]) {
            await expect(page.getByText(text).first()).toBeVisible()
        }

        await page.locator('[data-nav] a[href^="/entries/"]:visible').click()
        await expect(page).toHaveURL(/\/entries\/\?guest=1$/)
        await expect(page.getByText(/共有リンク（Entry）/)).toBeVisible()
        await expect(
            page.getByRole("link", { name: "Entryを開く" }),
        ).toHaveCount(1)

        await page.getByRole("link", { name: "ログイン", exact: true }).click()
        await expect(page).toHaveURL(/\/login\/$/)
    })

    test("keeps the introduction buttons wider than tall on the shared button height", async ({
        page,
    }) => {
        await page.goto("/guest/")
        for (const name of ["画面を試す", "ログイン"]) {
            const box = await page
                .getByRole("link", { name, exact: true })
                .boundingBox()
            expect(box?.height).toBe(40)
            expect(box?.width).toBeGreaterThanOrEqual(144)
        }
    })

    for (const [rkey, text] of [
        ["guestthread", /海へ行ってきました/],
        ["guestvideo", /星空を撮影しました/],
    ] as const) {
        test(`simulates creating and deleting the link of ${rkey} without calling the API`, async ({
            page,
            context,
        }) => {
            const writes: string[] = []
            page.on("request", request => {
                if (request.method() !== "GET")
                    writes.push(`${request.method()} ${request.url()}`)
            })
            await page.goto("/?guest=1")
            const card = page.locator("article").filter({ hasText: text })
            await card
                .getByRole("button", { name: "Skyshare Entryを作成" })
                .click()

            // 作成後は本番と同じく共有先の選択が開く
            await expect(
                page.getByRole("button", { name: "X に投稿" }),
            ).toBeVisible()
            await page.getByRole("button", { name: "閉じる" }).click()

            const opened = context.waitForEvent("page")
            await card.getByRole("link", { name: "Entryを開く" }).click()
            const entryPage = await opened
            await expect(entryPage).toHaveURL(
                `https://localhost:4321/entries/sample/${rkey}/`,
            )
            await expect(entryPage.getByText(text).first()).toBeVisible()
            await expect(entryPage.getByTestId("entry-visual")).toBeVisible()
            if (rkey === "guestthread") {
                await expect(
                    entryPage.getByText(/2日目は港町を散歩/),
                ).toBeVisible()
            }
            await entryPage.close()

            await card.getByRole("button", { name: "投稿を削除" }).click()
            await page
                .getByRole("button", { name: "Skyshareリンクを削除" })
                .click()
            await expect(
                card.getByRole("button", { name: "Skyshare Entryを作成" }),
            ).toBeEnabled()
            expect(writes).toEqual([])
        })
    }

    test("plays the sample video in the list until its link is created", async ({
        page,
    }) => {
        await page.goto("/?guest=1")
        const card = page
            .locator("article")
            .filter({ hasText: /星空を撮影しました/ })
        await card.getByRole("button", { name: "動画を再生" }).click()
        const video = card.locator("video")
        await expect
            .poll(() =>
                video.evaluate(
                    (element: HTMLVideoElement) => element.currentTime,
                ),
            )
            .toBeGreaterThan(0.5)
        await expect(card.getByRole("alert")).toHaveCount(0)

        await card.getByRole("button", { name: "Skyshare Entryを作成" }).click()
        await page.getByRole("button", { name: "閉じる" }).click()
        await expect(card.getByTestId("video-player")).toHaveCount(0)
    })

    test("searches the demo posts and keeps simulated links in sync with the list", async ({
        page,
    }) => {
        await page.goto("/?guest=1")
        const sea = page
            .locator("article:visible")
            .filter({ hasText: /海へ行ってきました/ })
        const create = sea.getByRole("button", { name: "Skyshare Entryを作成" })
        const openEntry = sea.getByRole("link", { name: "Entryを開く" })
        const search = async (word: string) => {
            await page
                .getByRole("button", { name: "検索", exact: true })
                .click()
            const input = page.getByRole("textbox", { name: "検索する語" })
            await input.fill(word)
            await input.press("Enter")
        }
        const closeSearch = () =>
            page
                .getByRole("button", { name: "閉じる", exact: true })
                .first()
                .click()

        // 一覧で動画を再生したまま検索すると、隠れた動画は止まる
        await page.getByRole("button", { name: "動画を再生" }).click()
        const video = page.locator("video").first()
        const isPaused = () =>
            video.evaluate((element: HTMLVideoElement) => element.paused)
        await expect.poll(isPaused).toBe(false)

        // 返信だけに含まれる語でも、スレッドを開いた状態で見つかる
        await search("港町")
        await expect(page.getByText(/1件一致/)).toBeVisible()
        await expect(page.locator("mark")).toHaveText("港町")
        expect(await isPaused()).toBe(true)

        // 検索結果で作ったリンクは、一覧に戻っても残る
        await create.click()
        await page
            .getByRole("dialog")
            .getByRole("button", { name: "閉じる" })
            .click()
        await expect(openEntry).toBeVisible()
        await closeSearch()
        await expect(page.getByText(/1件一致/)).toBeHidden()
        await expect(openEntry).toBeVisible()

        // 一覧で削除したリンクは、検索結果でも消えている
        await sea.getByRole("button", { name: "投稿を削除" }).click()
        await page.getByRole("button", { name: "Skyshareリンクを削除" }).click()
        await expect(create).toBeVisible()
        await search("海へ")
        await expect(create).toBeVisible()
        await expect(openEntry).toHaveCount(0)
    })

    for (const path of [
        "/guest/",
        "/?guest=1",
        "/entries/sample/guestthread/",
    ]) {
        test(`shows ${path} in the shared web font`, async ({ page }) => {
            await page.goto(path)
            await expect
                .poll(() =>
                    page.evaluate(() =>
                        [...document.fonts].some(
                            font =>
                                font.family.includes("Noto Sans JP Variable") &&
                                font.status === "loaded",
                        ),
                    ),
                )
                .toBe(true)
            // 文字の無い（アイコンだけの）要素は、フォントが見た目に影響しないため除く
            const otherFonts = await page
                .locator("h1:visible, p:visible, a:visible, button:visible")
                .evaluateAll(elements =>
                    elements
                        .filter(element => element.textContent?.trim())
                        .filter(
                            element =>
                                !getComputedStyle(element).fontFamily.includes(
                                    "Noto Sans JP Variable",
                                ),
                        )
                        .map(element => element.outerHTML),
                )
            expect(otherFonts).toEqual([])
        })
    }

    for (const path of ["/?guest=1", "/entries/?guest=1"]) {
        test(`opens the demo page of the selected entry from ${path}`, async ({
            page,
            context,
        }) => {
            await page.goto(path)
            const opened = context.waitForEvent("page")
            await page.getByRole("link", { name: "Entryを開く" }).click()
            const entryPage = await opened
            await expect(entryPage).toHaveURL(
                "https://localhost:4321/entries/sample/guestlinked/",
            )
            await expect(
                entryPage.getByText(/夕焼けの山を描きました/).first(),
            ).toBeVisible()
            await expect(entryPage.getByTestId("entry-visual")).toBeVisible()
        })
    }

    test("shows the demo entry in the browser language and 404 for unknown ones", async ({
        browser,
    }) => {
        const context = await browser.newContext({
            locale: "en-US",
            ignoreHTTPSErrors: true,
        })
        const page = await context.newPage()
        await page.goto("/entries/sample/guestlinked/")
        await expect(
            page.getByText(/I drew mountains at sunset/).first(),
        ).toBeVisible()
        const response = await page.goto("/entries/sample/missing/")
        expect(response?.status()).toBe(404)
        await context.close()
    })
})
