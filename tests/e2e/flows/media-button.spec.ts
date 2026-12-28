/**
 * 画像と動画を 1 つのボタンから選び、混ざっていてもどちらか一方が付くことを確かめる。
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../..",
)
const image = {
    name: "a.png",
    mimeType: "image/png",
    buffer: readFileSync(path.join(ROOT, "tests/fixtures/images/sample.png")),
}
/** 見本の動画の分割ファイルをつなぎ、1 つの動画ファイルにする */
const video = {
    name: "clip.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.concat(
        ["init.mp4", "segment0.m4s", "segment1.m4s", "segment2.m4s"].map(name =>
            readFileSync(
                path.join(ROOT, "public/materials/sample-video", name),
            ),
        ),
    ),
}

const open = async (page: Page) => {
    await page.goto("/?guest=1")
    await page.waitForLoadState("networkidle")
    return page.getByTestId("media-input")
}

test("多いほうの画像が付き、動画を外したことを知らせる", async ({ page }) => {
    const input = await open(page)
    await expect(input).toHaveAttribute("accept", /video\/mp4/)
    await input.setInputFiles([video, image, { ...image, name: "b.png" }])
    await expect(page.getByTestId("image-thumb")).toHaveCount(2)
    await expect(page.getByText(/^画像だけを添付しました/)).toBeVisible()
    await expect(
        page.getByRole("button", { name: "動画を取り外す" }),
    ).toHaveCount(0)
    // 画像を付けた後は、画像だけを選べる
    await expect(input).toHaveAttribute("accept", "image/*")
})

test("同じ数なら最初に選んだ動画が付き、それ以上は付けられない", async ({
    page,
}) => {
    const input = await open(page)
    await input.setInputFiles([video, image])
    await expect(
        page.getByRole("button", { name: "動画を取り外す" }),
    ).toBeVisible()
    await expect(page.getByText(/^動画を1本だけ添付しました/)).toBeVisible()
    await expect(page.getByTestId("image-thumb")).toHaveCount(0)
    await expect(input).toBeDisabled()
})
