/**
 * アンケート結果ページの固定文言が日英の辞書に揃っていることを確かめる。
 */
import { describe, expect, it } from "vitest"

import { survey as enSurvey } from "../../../../src/lib/i18n/messages/en/survey"
import { survey as jaSurvey } from "../../../../src/lib/i18n/messages/ja/survey"

describe("survey results dictionary", () => {
    it("provides the results link in Japanese and English", () => {
        expect(jaSurvey["surveyResults.link"]).toBe("利用者アンケートの結果")
        expect(enSurvey["surveyResults.link"]).toBe("Survey results")
    })
})
