/**
 * クリエイターモードを設定画面と投稿フォームから切り替えられ、加工の種類と選択が合わせて変わることを確かめる。
 */
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"

const IMAGE = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../fixtures/images/sample.png",
)
const toggle = (page: Page, state: "オン" | "オフ") =>
    page
        .getByRole("button", { name: `クリエイターモード（${state}）` })
        .filter({ visible: true })
const panel = (page: Page) =>
    page.getByRole("group", { name: "クリエイターモード", exact: true })
const choices = (page: Page) =>
    page.getByTestId("mask-picker").getByRole("button")
const openAdjust = (page: Page) =>
    page.getByRole("button", { name: "リンクカードを調整" }).click()
/** 利用者と同じく、スイッチの絵を押す。動いている間は押さずに待つ */
const flip = async (page: Page) => {
    const input = panel(page).getByRole("switch", {
        name: "クリエイターモード",
    })
    const before = await input.isChecked()
    await panel(page).locator('label[for="setting-creatorMode"]').last().click()
    await expect(input).toBeChecked({ checked: !before })
}
/** 調整を確定し、画面が閉じるまで待つ */
const confirm = async (page: Page) => {
    await page.getByRole("button", { name: "OK" }).click()
    await expect(page.getByTestId("mask-picker")).toHaveCount(0)
}

test("投稿フォームで切り替えると加工の種類が変わり、本文と、選んだ加工は残る", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1100, height: 900 })
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await page.locator("[data-post-body-editor]").first().click()
    await page.keyboard.type("書きかけ")
    await page.getByTestId("media-input").first().setInputFiles(IMAGE)
    await expect(page.getByTestId("image-card")).toBeVisible()
    await openAdjust(page)
    await expect(choices(page)).toHaveText(["なし", "ぼかし", "モザイク"])
    await page.getByRole("button", { name: "キャンセル" }).last().click()

    await toggle(page, "オフ").click()
    await flip(page)
    await expect(toggle(page, "オン")).toBeVisible()
    await panel(page).getByRole("button", { name: "閉じる" }).click()
    await expect(panel(page)).toHaveCount(0)
    await openAdjust(page)
    await expect(choices(page)).toHaveCount(7)
    await choices(page).filter({ hasText: "モノクロ" }).click()
    await confirm(page)

    // オフの間はぼかしで代わり、オンに戻すと元の選択に戻る
    await toggle(page, "オン").click()
    await flip(page)
    await openAdjust(page)
    await expect(choices(page).filter({ hasText: "ぼかし" })).toHaveAttribute(
        "aria-pressed",
        "true",
    )
    // ぼかしのまま位置だけを直しても、元の選択を失わない
    await confirm(page)
    await flip(page)
    await openAdjust(page)
    await expect(choices(page).filter({ hasText: "モノクロ" })).toHaveAttribute(
        "aria-pressed",
        "true",
    )
    await confirm(page)
    await expect(page.locator("[data-post-body-editor]").first()).toHaveText(
        "書きかけ",
    )
})

test("設定画面で切り替えとボタンの表示を選ぶと、投稿フォームに反映される", async ({
    page,
}) => {
    await page.goto("/settings/?guest=1")
    await page.waitForLoadState("networkidle")
    const setting = (name: string) => page.getByRole("switch", { name })
    await setting("クリエイターモードを使う").click({ force: true })
    await page.goto("/?guest=1")
    await expect(toggle(page, "オン")).toBeVisible()

    await page.goto("/settings/?guest=1")
    await page.waitForLoadState("networkidle")
    await expect(setting("クリエイターモードを使う")).toBeChecked()
    await setting("投稿画面に切り替えボタンを表示").click({ force: true })
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    await expect(page.getByTestId("composer-submit").first()).toBeVisible()
    await expect(toggle(page, "オン")).toHaveCount(0)
})
