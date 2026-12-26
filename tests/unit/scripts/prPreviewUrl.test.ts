/**
 * エージェントが作った PR の本文にプレビュー URL を載せるフック（URL の決め方・対象の判定・本文の更新）を確かめる。
 */
import { describe, expect, it, vi } from "vitest"
import {
    addPreviewUrls,
    findTargets,
    includesPreviewUrl,
    previewUrlOf,
} from "../../../scripts/agent/pr-preview-url.mjs"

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
        ["develop", "https://develop.example.com"],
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

describe("findTargets", () => {
    const PR = "https://github.com/o/r/pull/12"
    it.each([
        [
            "node .branch-manage-workflow/bmw.mjs finish fix/a",
            PR,
            [12],
            "fix/a",
        ],
        ['node "/x/bmw.mjs" finish 2>&1 | tail', `${PR}\\n${PR}`, [12], null],
        ["node x/bmw.mjs finish develop", "", [], "develop"],
        ["gh pr create --fill", PR, [12], null],
    ])("%s", (command, output, numbers, branch) => {
        expect(findTargets(command, output)).toEqual({ numbers, branch })
    })

    it.each(["node x/bmw.mjs start fix/a", "gh pr view 12", "git status"])(
        "%s は対象にしない",
        command => {
            expect(findTargets(command, PR)).toBeNull()
        },
    )
})

describe("addPreviewUrls", () => {
    const pull = (overrides = {}) => ({
        number: 12,
        state: "open",
        html_url: "https://github.com/o/r/pull/12",
        body: "本文\n",
        head: { ref: "fix/a", repo: { full_name: "o/r" } },
        base: { repo: { full_name: "o/r" } },
        ...overrides,
    })
    const apiFor = (target: ReturnType<typeof pull>) =>
        vi.fn((endpoint: string, _method?: string, _body?: unknown) => {
            if (endpoint.startsWith("actions/")) return { value: HOST }
            return endpoint.startsWith("pulls?") ? [target] : target
        })
    const patches = (api: ReturnType<typeof apiFor>) =>
        api.mock.calls.filter(call => call[1] === "PATCH")

    it.each([
        ["番号", { numbers: [12], branch: null }],
        ["ブランチ名", { numbers: [], branch: "fix/a" }],
    ])("%s で見つけた PR の本文を残したまま URL を加える", (_, targets) => {
        const api = apiFor(pull())
        expect(addPreviewUrls(targets, api)).toHaveLength(1)
        expect(patches(api)).toEqual([
            [
                "pulls/12",
                "PATCH",
                { body: `本文\n\n## プレビュー\n\n${URL_FIX}\n` },
            ],
        ])
    })

    it.each([
        ["記載済み", { body: URL_FIX }],
        ["閉じている", { state: "closed" }],
        ["fork", { head: { ref: "fix/a", repo: { full_name: "x/r" } } }],
        [
            "プレビューが無い",
            { head: { ref: "release/v2", repo: { full_name: "o/r" } } },
        ],
    ])("%s PR は変えない", (_, overrides) => {
        const api = apiFor(pull(overrides))
        expect(addPreviewUrls({ numbers: [12], branch: null }, api)).toEqual([])
        expect(patches(api)).toEqual([])
    })
})
