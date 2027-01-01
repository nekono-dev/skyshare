/**
 * Verifies that a submitted survey answer is saved and hides the entry point.
 * Answer anonymization is covered by route tests.
 */
import { expect, test } from "@playwright/test"
import { loginWithAppPassword } from "./support"

// Identifies the open survey fixture used by this flow.
const SURVEY_ID = "e2e-open"

test.describe("survey flow", () => {
    test("answers the survey from the composer and the answer is kept", async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 844 })
        await loginWithAppPassword(page)
        await page.goto("/")
        await page.waitForLoadState("networkidle")

        await page
            .getByRole("button", { name: "アンケートにご協力ください" })
            .click()
        // ダイアログを使わず、入口のあった場所に 1 問ずつ出る
        const panel = page.getByTestId("survey-panel")
        await expect(panel).toBeInViewport({ ratio: 1 })
        await expect(page.getByRole("dialog")).toHaveCount(0)
        await panel.getByText("毎日", { exact: true }).click()
        await panel.getByRole("button", { name: "次へ" }).click()
        await expect(panel).toContainText("2 / 2問目")
        // 送信のボタンが、新規投稿の丸いボタンに隠れない
        const submit = panel.getByRole("button", { name: "送信する" })
        await expect(submit).toBeInViewport({ ratio: 1 })
        await expect(
            page
                .getByRole("button", { name: "新規投稿" })
                .filter({ visible: true }),
        ).toHaveCount(0)
        const option = panel.locator("label").first()
        expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await panel.getByText("投稿の共有", { exact: true }).click()

        const saved = page.waitForResponse(
            res =>
                res.url().includes(`/v2/surveys/${SURVEY_ID}/answers/`) &&
                res.request().method() === "POST",
        )
        await submit.click()
        expect((await saved).status()).toBe(201)
        await expect(panel).toHaveCount(0)
        await expect(
            page.getByText("回答を送信しました。ありがとうございました。"),
        ).toBeVisible()

        // A saved answer hides the entry point after reload.
        await page.reload()
        await page.waitForLoadState("networkidle")
        await expect(
            page.getByRole("button", { name: "アンケートにご協力ください" }),
        ).toHaveCount(0)
    })
})
