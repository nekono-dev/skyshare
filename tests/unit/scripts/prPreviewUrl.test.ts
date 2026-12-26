/**
 * PR の本文にプレビュー URL を求める検査（URL の決め方・本文の判定・CLI）を確かめる。
 */
import { spawnSync } from "node:child_process"
import path from "node:path"
import { describe, expect, it } from "vitest"
import {
    includesPreviewUrl,
    previewUrlOf,
} from "../../../scripts/git/check-pr-preview-url.mjs"

const HOST = "example.com"
const URL_FIX = "https://fix-a.develop.example.com"

describe("previewUrlOf", () => {
    it.each([
        ["fix/a", URL_FIX],
        ["dev/post-search", "https://post-search.develop.example.com"],
        [`dev/${"a".repeat(50)}`, `https://${"a".repeat(50)}.develop.${HOST}`],
        [`dev/${"a".repeat(51)}`, null],
        ["dev/Upper", null],
        ["dev/a/b", null],
        ["develop", null],
        ["release/v2", null],
    ])("%s → %s", (branch, expected) => {
        expect(previewUrlOf(branch, HOST)).toBe(expected)
    })
})

describe("includesPreviewUrl", () => {
    it.each([
        [`プレビュー: ${URL_FIX}`, true],
        [`[確認](${URL_FIX}/login/)`, true],
        [`${URL_FIX}.`, true],
        ["", false],
        ["https://fix-b.develop.example.com", false],
        [`${URL_FIX}.evil.test`, false],
        [`<!-- ${URL_FIX} -->`, false],
        [`<!-- ${URL_FIX}`, false],
    ])("%s → %s", (body, expected) => {
        expect(includesPreviewUrl(body, URL_FIX)).toBe(expected)
    })
})

describe("CLI", () => {
    const run = (env: Record<string, string>) =>
        spawnSync(
            process.execPath,
            [
                path.resolve(
                    __dirname,
                    "../../../scripts/git/check-pr-preview-url.mjs",
                ),
            ],
            { env: { ...process.env, ...env }, encoding: "utf8" },
        )

    it("URL が無ければ、書くべき URL を示して失敗する", () => {
        const result = run({ HEAD_REF: "fix/a", PR_BODY: "", SITE_HOST: HOST })
        expect(result.status).toBe(1)
        expect(result.stderr).toContain(URL_FIX)
    })

    it.each([
        ["fix/a", URL_FIX, HOST, 0],
        ["release/v2", "", HOST, 0],
        ["fix/a", URL_FIX, "", 1],
    ])("%s / %s / %s → %i", (HEAD_REF, PR_BODY, SITE_HOST, status) => {
        expect(run({ HEAD_REF, PR_BODY, SITE_HOST }).status).toBe(status)
    })
})
