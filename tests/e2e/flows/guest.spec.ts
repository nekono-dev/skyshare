/**
 * Verifies the path from the login page through the introduction to the guest demo.
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Locator, type Page } from "@playwright/test"

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../..",
)
const IMAGE = path.join(ROOT, "tests/fixtures/images/sample.png")

/** 見本の動画の分割ファイルをつなぎ、1 つの動画ファイルにする */
const videoFile = () => ({
    name: "clip.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.concat(
        ["init.mp4", "segment0.m4s", "segment1.m4s", "segment2.m4s"].map(name =>
            readFileSync(
                path.join(ROOT, "public/materials/sample-video", name),
            ),
        ),
    ),
})

/** 書き込みの通信（GET 以外）を記録する */
const recordWrites = (page: Page): string[] => {
    const writes: string[] = []
    page.on("request", request => {
        if (request.method() !== "GET")
            writes.push(`${request.method()} ${request.url()}`)
    })
    return writes
}

/** お試しの投稿ページを開き、本文を入力する */
const openComposer = async (page: Page, text: string) => {
    await page.goto("/post/?guest=1")
    await page.waitForLoadState("networkidle")
    await typeBody(page, 0, text)
}

const typeBody = async (page: Page, index: number, text: string) => {
    const body = page.locator('[contenteditable="true"]').nth(index)
    await expect(body).toBeVisible()
    await body.click()
    await page.keyboard.type(text)
}

/** 投稿し、本物と同じく開く共有先のポップアップを閉じる（外部のサイトへは通信しない） */
const submit = async (page: Page) => {
    await page.context().route(
        url => url.hostname !== "localhost",
        route => route.abort(),
    )
    const button = page.getByTestId("composer-submit")
    await expect(button).toBeEnabled({ timeout: 15_000 })
    const popup = page.waitForEvent("popup")
    await button.click()
    await (await popup).close()
    await expect(page.getByText(/お試しの投稿を一覧に加えました/)).toBeVisible()
}

/** 投稿の「…」から、削除の確認を開く */
const openDelete = async (page: Page, card: Locator) => {
    await card.getByRole("button", { name: "投稿のメニュー" }).click()
    await page.getByRole("menuitem", { name: "投稿を削除" }).click()
}

const openList = (page: Page, href: "/" | "/entries/") =>
    page.locator(`[data-nav] a[href="${href}?guest=1"]:visible`).click()

test.describe("guest demo", () => {
    test("hands new windows to Safari in the iOS home screen app", async ({
        page,
    }) => {
        await page.addInitScript(() => {
            Object.defineProperty(navigator, "standalone", { value: true })
            Object.defineProperty(navigator, "maxTouchPoints", { value: 5 })
        })
        const handedOver: string[] = []
        page.on("request", request => {
            if (request.url().startsWith("x-safari-"))
                handedOver.push(request.url())
        })
        const popups: string[] = []
        page.on("popup", popup => popups.push(popup.url()))

        await openComposer(page, "PWA からの投稿")
        const button = page.getByTestId("composer-submit")
        await expect(button).toBeEnabled({ timeout: 15_000 })
        await button.click()

        // Safari へ切り替わらなければ、投稿先を選ぶダイアログから開き直せる
        await expect(
            page.getByRole("button", { name: "X に投稿", exact: true }),
        ).toBeVisible({ timeout: 10_000 })
        expect(handedOver[0]).toMatch(
            /^x-safari-https:\/\/x\.com\/intent\/tweet\?text=/,
        )

        // 別ウィンドウのリンク（entry など）も、共通レイアウトの処理で Safari に渡る
        await page.evaluate(() => {
            const link = document.createElement("a")
            link.href = "/entries/sample/"
            link.target = "_blank"
            document.body.append(link)
            link.click()
        })
        await expect
            .poll(() => handedOver.at(-1))
            .toMatch(/^x-safari-https:\/\/localhost:\d+\/entries\/sample\/$/)
        expect(popups).toEqual([])
    })

    test("goes from the login page to the demo and back to login", async ({
        page,
    }) => {
        await page.goto("/login/")
        await expect(
            page.getByRole("heading", { name: "いつもどおり投稿する" }),
        ).toBeVisible()

        await page.getByRole("link", { name: "画面を試す" }).click()
        await expect(page).toHaveURL(/\/\?guest=1$/)
        for (const text of [
            /夕焼けの山を描きました/,
            /海へ行ってきました/,
            /星空を撮影しました/,
        ]) {
            await expect(page.getByText(text).first()).toBeVisible()
        }

        await page.locator('[data-nav] a[href^="/entries/"]:visible').click()
        await expect(page).toHaveURL(/\/entries\/\?guest=1$/)
        await expect(
            page.getByRole("link", { name: "Entryを開く" }),
        ).toHaveCount(1)
        await expect(page.getByText(/お試し表示です/)).toHaveCount(0)

        // 案内が無くても、アカウント画面からログインできる
        await page.locator('[data-nav-key="accounts"]:visible').click()
        await expect(page.locator("#login-form")).toBeVisible()
    })

    test("redirects the former introduction address to the login page", async ({
        page,
    }) => {
        await page.goto("/guest/")
        await expect(page).toHaveURL(/\/login\/$/)
    })

    test("scrolls up to the login form from the introduction", async ({
        page,
    }) => {
        await page.goto("/login/")
        await page.getByRole("link", { name: "ログイン", exact: true }).click()
        await expect(
            page.getByRole("button", { name: "Bluesky でログイン" }),
        ).toBeFocused()
        await expect(
            page.getByRole("img", { name: "Skyshare" }),
        ).toBeInViewport({ ratio: 1 })
        await expect(
            page.getByRole("link", { name: "旧UIを使う" }),
        ).toHaveAttribute("href", "/legacy/")
    })

    test("keeps the introduction buttons wider than tall on the shared button height", async ({
        page,
    }) => {
        await page.goto("/login/")
        for (const name of ["画面を試す", "ログイン", "旧UIを使う"]) {
            const box = await page
                .getByRole("link", { name, exact: true })
                .boundingBox()
            expect(box?.height).toBe(40)
            expect(box?.width).toBeGreaterThanOrEqual(144)
        }
    })

    for (const colorScheme of ["light", "dark"] as const) {
        test(`keeps the introduction button labels readable on hover and focus (${colorScheme})`, async ({
            page,
        }) => {
            await page.emulateMedia({ colorScheme })
            await page.goto("/login/")
            for (const name of ["画面を試す", "ログイン", "旧UIを使う"]) {
                const button = page.getByRole("link", { name, exact: true })
                const style = () =>
                    button.evaluate(element => {
                        const { color, textDecorationLine } =
                            getComputedStyle(element)
                        return { color, textDecorationLine }
                    })
                const normal = await style()
                await button.hover()
                expect(await style()).toEqual(normal)
                await page.mouse.move(0, 0)
                await button.focus()
                expect(await style()).toEqual(normal)
            }
        })
    }

    for (const [rkey, text] of [
        ["guestthread", /海へ行ってきました/],
        ["guestvideo", /星空を撮影しました/],
    ] as const) {
        test(`simulates creating and deleting the link of ${rkey} without calling the API`, async ({
            page,
            context,
        }) => {
            const writes = recordWrites(page)
            await page.goto("/?guest=1")
            const card = page.locator("article").filter({ hasText: text })
            await card
                .getByRole("button", { name: "Skyshare Entryを作成" })
                .click()

            // 作成後は本番と同じく共有先の選択が開く
            await expect(
                page.getByRole("button", { name: "X に投稿" }),
            ).toBeVisible()
            await card.getByRole("button", { name: "共有を閉じる" }).click()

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

            await openDelete(page, card)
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
        await card.getByRole("button", { name: "共有を閉じる" }).click()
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
        await sea.getByRole("button", { name: "共有を閉じる" }).click()
        await expect(openEntry).toBeVisible()
        await closeSearch()
        await expect(page.getByText(/1件一致/)).toBeHidden()
        await expect(openEntry).toBeVisible()

        // 一覧で削除したリンクは、検索結果でも消えている
        await openDelete(page, sea)
        await page.getByRole("button", { name: "Skyshareリンクを削除" }).click()
        await expect(create).toBeVisible()
        await search("海へ")
        await expect(page.getByText(/1件一致/)).toBeVisible()
        await expect(create).toBeVisible()
        await expect(openEntry).toHaveCount(0)
    })

    test("simulates posting an image thread that lives only in the browser", async ({
        page,
        context,
    }) => {
        const writes = recordWrites(page)
        await openComposer(page, "お試しの写真です #旅行")
        await page
            .locator('input[data-testid="media-input"]')
            .first()
            .setInputFiles(IMAGE)
        await expect(
            page.getByRole("button", { name: "画像1を編集" }),
        ).toBeVisible()
        await page.getByRole("button", { name: "スレッドに追加" }).click()
        await typeBody(page, 1, "二枚目の感想です")
        await submit(page)

        // 画面を移動しても、一覧の先頭に残る
        await openList(page, "/")
        const card = page.locator("article").first()
        await expect(card).toContainText("お試しの写真です")
        await expect
            .poll(() =>
                card
                    .locator('img[src^="blob:"]')
                    .first()
                    .evaluate(
                        (element: HTMLImageElement) => element.naturalWidth,
                    ),
            )
            .toBeGreaterThan(0)

        const opened = context.waitForEvent("page")
        await card.getByRole("link", { name: "Entryを開く" }).click()
        const entryPage = await opened
        await expect(entryPage.getByText("二枚目の感想です")).toBeVisible()
        await expect
            .poll(() =>
                entryPage
                    .getByTestId("entry-visual")
                    .evaluate(
                        (element: HTMLImageElement) => element.naturalWidth,
                    ),
            )
            .toBeGreaterThan(0)

        // 検索でも見つかる
        await page.getByRole("button", { name: "検索", exact: true }).click()
        const input = page.getByRole("textbox", { name: "検索する語" })
        await input.fill("二枚目の感想")
        await input.press("Enter")
        await expect(page.getByText(/1件一致/)).toBeVisible()

        await openList(page, "/entries/")
        await expect(
            page.getByRole("link", { name: "Entryを開く" }),
        ).toHaveCount(2)

        // 再読み込みすると消え、開いていた共有リンクも見られなくなる
        await page.reload()
        await expect(
            page.getByRole("link", { name: "Entryを開く" }),
        ).toHaveCount(1)
        await entryPage.reload()
        await expect(
            entryPage.getByText(/投稿したタブを開いている間だけ/),
        ).toBeVisible()
        expect(writes).toEqual([])
    })

    test("simulates posting a video that plays without being uploaded", async ({
        page,
        context,
    }) => {
        const writes = recordWrites(page)
        await openComposer(page, "お試しの動画です")
        await page
            .locator('input[data-testid="media-input"]')
            .first()
            .setInputFiles(videoFile())
        await expect(page.getByTestId("video-preview")).toBeVisible()
        await submit(page)
        await openList(page, "/")

        const card = page.locator("article").first()
        await expect(card).toContainText("お試しの動画です")
        const opened = context.waitForEvent("page")
        await card.getByRole("link", { name: "Entryを開く" }).click()
        const entryPage = await opened
        await entryPage.getByRole("button", { name: "動画を再生" }).click()
        await expect
            .poll(() =>
                entryPage
                    .locator("video")
                    .evaluate(
                        (element: HTMLVideoElement) => element.currentTime,
                    ),
            )
            .toBeGreaterThan(0.5)

        // リンクを消すと一覧でも再生でき、投稿ごと消すと一覧から無くなる
        await openDelete(page, card)
        await page.getByRole("button", { name: "Skyshareリンクを削除" }).click()
        await card.getByRole("button", { name: "動画を再生" }).click()
        await expect
            .poll(() =>
                card
                    .locator("video")
                    .evaluate(
                        (element: HTMLVideoElement) => element.currentTime,
                    ),
            )
            .toBeGreaterThan(0.5)
        expect(writes).toEqual([])
    })

    test("shows the link card of a simulated post on its demo page", async ({
        page,
        context,
    }) => {
        await page.route(/\/v1\/extract\?/, route =>
            route.fulfill({
                headers: { "access-control-allow-origin": "*" },
                json: {
                    title: "お試しの記事",
                    description: "記事の説明",
                    image: "/materials/sample-og.png",
                },
            }),
        )
        await openComposer(page, "写真と記事です")
        await page
            .locator('input[data-testid="media-input"]')
            .first()
            .setInputFiles(IMAGE)
        await expect(
            page.getByRole("button", { name: "画像1を編集" }),
        ).toBeVisible()
        await page.getByRole("button", { name: "スレッドに追加" }).click()
        await typeBody(page, 1, "https://example.com/article ")
        await page.getByRole("button", { name: "リンクカードを取得" }).click()
        await expect(page.getByTestId("ogp-preview")).toBeVisible()
        await submit(page)
        await openList(page, "/")
        const opened = context.waitForEvent("page")
        await page
            .locator("article")
            .first()
            .getByRole("link", { name: "Entryを開く" })
            .click()
        const entryPage = await opened
        await expect(entryPage.getByText("お試しの記事")).toBeVisible()
        await expect(entryPage.getByText("example.com").last()).toBeVisible()
    })

    test("adds a text post to the list from the composer of the same page", async ({
        page,
    }) => {
        const writes = recordWrites(page)
        await page.goto("/?guest=1")
        await page.waitForLoadState("networkidle")
        if (!(await page.locator('[contenteditable="true"]').count()))
            await page
                .getByRole("button", { name: "新規投稿" })
                .filter({ visible: true })
                .click()
        await typeBody(page, 0, "文字だけのお試しです")
        await submit(page)
        const card = page
            .locator("article")
            .filter({ hasText: "文字だけのお試しです" })
        await expect(card).toBeVisible()
        await expect(
            card.getByRole("link", { name: "Entryを開く" }),
        ).toHaveCount(0)
        expect(writes).toEqual([])
    })

    test("simulates saving, editing and posting a draft", async ({ page }) => {
        const requests: string[] = []
        page.on("request", request => {
            if (request.url().includes("/v2/bsky/drafts"))
                requests.push(request.url())
        })
        const writes = recordWrites(page)
        const cancel = page.getByRole("button", { name: "キャンセル" })
        const save = page.getByRole("button", { name: "下書きを保存" })
        const drafts = page.getByRole("dialog", { name: "下書き・予約" })
        const openDrafts = () =>
            page.getByRole("button", { name: "下書き・予約" }).click()
        const body = page.locator('[contenteditable="true"]').first()

        await openComposer(page, "書きかけの文章")
        await cancel.click()
        await save.click()
        await expect(body).toHaveText("")

        // 画面を移動しても残り、開いて書き足すと同じ下書きが更新される
        await openList(page, "/entries/")
        await expect(page).toHaveURL(/\/entries\//)
        await page.goBack()
        await expect(page).toHaveURL(/\/post\//)
        await openDrafts()
        await expect(drafts.getByRole("tab")).toHaveText(["下書き"])
        await drafts.getByText("書きかけの文章").click()
        await expect(body).toHaveText("書きかけの文章")
        await body.click()
        await page.keyboard.press("End")
        await page.keyboard.type("の続き")
        await cancel.click()
        await save.click()
        await openDrafts()
        await expect(drafts.getByText(/書きかけの文章/)).toHaveCount(1)
        await drafts.getByText("書きかけの文章の続き").click()

        // 投稿すると、使った下書きは消える
        await submit(page)
        await openDrafts()
        await expect(drafts.getByText("下書きがありません。")).toBeVisible()
        expect(requests).toEqual([])
        expect(writes).toEqual([])
    })

    for (const path of [
        "/login/",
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
            // 開発サーバーが重ねる Astro の操作バー（Shadow DOM の中）は、画面の一部ではないため除く
            const otherFonts = await page
                .locator("h1:visible, p:visible, a:visible, button:visible")
                .evaluateAll(elements =>
                    elements
                        .filter(element => element.getRootNode() === document)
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
