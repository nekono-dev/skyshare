/**
 * 本文で「@」「#」を打ったときの候補を確かめる。
 * スマホのキーボードのように、文字を変換している間の入力も対象にする。
 */
import { expect, test, type CDPSession, type Page } from "@playwright/test"

const CORS = { "access-control-allow-origin": "*" }
const editorOf = (page: Page) => page.locator("[data-post-body-editor]")
const optionsOf = (page: Page) => page.getByRole("listbox").getByRole("option")

/** 候補の取得を見本で応答させ、お試し表示の投稿フォームを開く */
const openComposer = async (page: Page): Promise<CDPSession> => {
    await page.route(/app\.bsky\.actor\.searchActorsTypeahead/, route =>
        route.fulfill({
            headers: CORS,
            json: {
                actors: ["alice.test", "alina.test"].map((handle, i) => ({
                    did: `did:plc:suggest${i}`,
                    handle,
                    displayName: handle,
                })),
            },
        }),
    )
    await page.route(/app\.bsky\.feed\.searchPosts/, route =>
        route.fulfill({
            headers: CORS,
            json: {
                posts: [
                    {
                        uri: "at://did:plc:suggest0/app.bsky.feed.post/1",
                        cid: "bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a",
                        author: { did: "did:plc:suggest0", handle: "a.test" },
                        indexedAt: "2026-01-01T00:00:00Z",
                        record: {
                            $type: "app.bsky.feed.post",
                            text: "",
                            createdAt: "2026-01-01T00:00:00Z",
                            tags: ["猫写真", "犬"],
                        },
                    },
                ],
            },
        }),
    )
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await editorOf(page).click()
    return page.context().newCDPSession(page)
}

/** 確定しないまま、変換中の文字を 1 文字ずつ増やす */
const compose = async (cdp: CDPSession, text: string) => {
    for (let end = 1; end <= text.length; end++)
        await cdp.send("Input.imeSetComposition", {
            text: text.slice(0, end),
            selectionStart: end,
            selectionEnd: end,
        })
}

test.describe("suggestions", () => {
    test("変換中でもメンションの候補が出て、押すと本文に入る", async ({
        page,
    }) => {
        const cdp = await openComposer(page)
        await page.keyboard.type("やあ @")
        await compose(cdp, "ali")
        await expect(optionsOf(page)).toHaveCount(2)
        await optionsOf(page).filter({ hasText: "alina.test" }).click()
        await expect(editorOf(page)).toHaveText("やあ @alina.test ")
        await expect(optionsOf(page)).toHaveCount(0)

        // 選んだ直後から、カーソルが候補の後ろにあり、続けて打てる
        await expect(editorOf(page)).toBeFocused()
        await page.keyboard.type("元気？")
        await expect(editorOf(page)).toHaveText("やあ @alina.test 元気？")
    })

    test("変換中でもハッシュタグの候補が出て、確定しても入力が残る", async ({
        page,
    }) => {
        const cdp = await openComposer(page)
        await page.keyboard.type("#")
        await compose(cdp, "猫")
        await expect(optionsOf(page)).toHaveCount(1)
        await cdp.send("Input.insertText", { text: "猫" })
        await expect(editorOf(page)).toHaveText("#猫")
        await optionsOf(page).first().click()
        await expect(editorOf(page)).toHaveText("#猫写真 ")
    })

    test("変換しない入力では、キーでも候補を選べる", async ({ page }) => {
        await openComposer(page)
        await page.keyboard.type("@ali")
        await expect(optionsOf(page)).toHaveCount(2)
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("Enter")
        await expect(editorOf(page)).toHaveText("@alina.test ")
    })
})
