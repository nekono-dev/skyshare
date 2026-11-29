/**
 * 公開済みアンケート結果リンクのサーバー描画を検証する。
 */
import { experimental_AstroContainer as AstroContainer } from "astro/container"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SurveyResult } from "@/lib/survey/results/schema"
import SurveyResultsLink from "@/components/survey/SurveyResultsLink/index.astro"

const { getPublishedSurveys } = vi.hoisted(() => ({
    getPublishedSurveys: vi.fn<() => Promise<SurveyResult[]>>(),
}))

vi.mock("@/lib/survey/publicResults/buildData", () => ({
    getPublishedSurveys,
}))

const survey = { id: "survey-1" } as unknown as SurveyResult

describe("SurveyResultsLink (server render)", () => {
    beforeEach(() => {
        getPublishedSurveys.mockReset()
    })

    it("renders nothing when no published survey exists", async () => {
        getPublishedSurveys.mockResolvedValue([])
        const container = await AstroContainer.create()
        const html = await container.renderToString(SurveyResultsLink, {
            props: { wrapperStyle: "margin: 1rem;" },
            locals: { locale: "ja" },
        })

        expect(html.trim()).toBe("")
    })

    it("renders the Japanese link and supplied wrapper and link styles", async () => {
        getPublishedSurveys.mockResolvedValue([survey])
        const container = await AstroContainer.create()
        const html = await container.renderToString(SurveyResultsLink, {
            props: {
                wrapperStyle: "margin: 1rem;",
                linkClass: "link-class",
            },
            locals: { locale: "ja" },
        })

        expect(html).toContain('<div style="margin: 1rem;">')
        expect(html).toContain('href="/surveys/"')
        expect(html).toContain('class="link-class"')
        expect(html).toContain('data-i18n="surveyResults.link"')
        expect(html).toContain("利用者アンケートの結果")
    })

    it("renders the English link and omits an unspecified link class", async () => {
        getPublishedSurveys.mockResolvedValue([survey])
        const container = await AstroContainer.create()
        const html = await container.renderToString(SurveyResultsLink, {
            props: { wrapperStyle: "margin-bottom: 1rem;" },
            locals: { locale: "en" },
        })

        expect(html).toContain('<div style="margin-bottom: 1rem;">')
        expect(html).toContain('href="/surveys/"')
        expect(html).not.toContain("class=")
        expect(html).toContain('data-i18n="surveyResults.link"')
        expect(html).toContain("Survey results")
    })
})
