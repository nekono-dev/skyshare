/**
 * ビルド後のアンケート結果ページと各ページのリンク整合を検査する。
 */
import { describe, expect, it } from "vitest"
import { findLinkMismatch } from "../../../scripts/build/check-survey-results-links.mjs"

const pages = (loginHtml: string, settingsHtml: string) => [
    { name: "login" as const, html: loginHtml },
    { name: "settings" as const, html: settingsHtml },
]

describe("findLinkMismatch", () => {
    for (const pageName of ["login", "settings"] as const) {
        it(`accepts a ${pageName} link when the surveys page exists`, () => {
            expect(
                findLinkMismatch({
                    pages: pages(
                        '<a href="/surveys/">',
                        '<a href="/surveys/">',
                    ),
                    surveysPageExists: true,
                }),
            ).toBeUndefined()
        })

        it(`accepts no ${pageName} link when the surveys page does not exist`, () => {
            expect(
                findLinkMismatch({
                    pages: pages("", ""),
                    surveysPageExists: false,
                }),
            ).toBeUndefined()
        })

        it(`reports a ${pageName} link without a page`, () => {
            expect(
                findLinkMismatch({
                    pages: pages(
                        pageName === "login" ? '<a href="/surveys/">' : "",
                        pageName === "settings" ? '<a href="/surveys/">' : "",
                    ),
                    surveysPageExists: false,
                }),
            ).toEqual({ page: pageName, kind: "link-without-page" })
        })

        it(`reports a ${pageName} page without a link`, () => {
            expect(
                findLinkMismatch({
                    pages: pages(
                        pageName === "settings" ? '<a href="/surveys/">' : "",
                        "",
                    ),
                    surveysPageExists: true,
                }),
            ).toEqual({ page: pageName, kind: "page-without-link" })
        })
    }

    it("reports a settings mismatch after a matching login page", () => {
        expect(
            findLinkMismatch({
                pages: pages('<a href="/surveys/">', ""),
                surveysPageExists: true,
            }),
        ).toEqual({ page: "settings", kind: "page-without-link" })
    })

    it("reports the first mismatch in page order", () => {
        expect(
            findLinkMismatch({
                pages: pages("", '<a href="/surveys/">'),
                surveysPageExists: true,
            }),
        ).toEqual({ page: "login", kind: "page-without-link" })
    })
})
