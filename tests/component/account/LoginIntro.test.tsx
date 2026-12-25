/**
 * ログイン案内カードの既存リンクと文言を確認する。
 */
// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import LoginIntro from "@/components/account/LoginIntro"
import { setLocaleSetting } from "@/lib/i18n/store"

beforeEach(() => setLocaleSetting("ja"))
afterEach(() => {
  cleanup()
  setLocaleSetting("ja")
})

describe("LoginIntro", () => {
  it("keeps the existing links and notice without a survey results link", () => {
    const ignoredFlag = ["show", "SurveyResults"].join("")
    render(
      <LoginIntro {...({ [ignoredFlag]: true } as Record<string, boolean>)} />,
    )

    expect(screen.getByRole("link", { name: "Skyshare v1.6.3" })).toBeTruthy()
    expect(
      screen
        .getByRole("link", { name: "Skyshareでできること" })
        .getAttribute("href"),
    ).toBe("/guest/")
    expect(screen.getByText(/★ Skyshare v2を開発中/)).toBeTruthy()
    expect(screen.queryByRole("link", { name: "こちら" })).toBeNull()
    expect(screen.queryByText(/ログイン時のアンケートの結果は/)).toBeNull()
  })
})
