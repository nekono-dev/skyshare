/**
 * アンケートの欄が 1 問ずつ進み、最後の質問でだけ送信することを検証する。
 */
// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import SurveyPanel from "@/components/timeline/Timeline/SurveyGate/SurveyPanel"
import { createTranslator } from "@/lib/i18n/translate"
import { getLocale } from "@/lib/i18n/store"
import { gateReducer, initialGateState } from "@/lib/survey/gate"
import type { Survey } from "@/lib/survey/definition"

const survey = {
  id: "survey-panel-test",
  opensAt: "2026-11-01T00:00:00Z",
  closesAt: "2026-12-01T00:00:00Z",
  questions: [
    {
      id: "first",
      kind: "single",
      title: { ja: "一問目", en: "一問目" },
      options: [
        { id: "yes", label: { ja: "はい", en: "はい" } },
        { id: "no", label: { ja: "いいえ", en: "いいえ" } },
      ],
    },
    {
      id: "second",
      kind: "multiple",
      maxSelect: 2,
      title: { ja: "二問目", en: "二問目" },
      options: [
        { id: "a", label: { ja: "あ", en: "あ" } },
        { id: "b", label: { ja: "い", en: "い" } },
      ],
    },
  ],
} satisfies Survey

/** 表示言語は実行環境で決まるため、画面と同じ言語の文言で探す */
const { t } = createTranslator(getLocale())
const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name })

const setup = (props: { busy?: boolean; failed?: boolean } = {}) => {
  const onSubmit = vi.fn()
  const onDecline = vi.fn()
  const view = render(
    <SurveyPanel
      survey={survey}
      busy={false}
      failed={false}
      onSubmit={onSubmit}
      onDecline={onDecline}
      {...props}
    />,
  )
  return { onSubmit, onDecline, view }
}

describe("SurveyPanel", () => {
  it("1 問ずつ進み、最後の質問で全問の回答を送る", () => {
    const { onSubmit } = setup()
    expect(screen.queryByText("二問目")).toBeNull()
    expect(screen.queryByRole("link")).toBeNull()
    expect(button(t("survey.next")).disabled).toBe(true)

    fireEvent.click(screen.getByLabelText("はい"))
    fireEvent.click(button(t("survey.next")))
    expect(screen.queryByText("一問目")).toBeNull()
    expect(onSubmit).not.toHaveBeenCalled()
    expect(button(t("survey.submit")).disabled).toBe(true)
    expect(screen.getByRole("link").getAttribute("href")).toBe("/privacy/")

    fireEvent.click(screen.getByLabelText("い"))
    fireEvent.click(screen.getByLabelText("あ"))
    fireEvent.click(button(t("survey.submit")))
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      first: "yes",
      second: ["a", "b"],
    })
  })

  it("戻っても、選んだ回答が残る", () => {
    setup()
    fireEvent.click(screen.getByLabelText("いいえ"))
    fireEvent.click(button(t("survey.next")))
    fireEvent.click(button(t("survey.back")))
    expect(screen.getByLabelText<HTMLInputElement>("いいえ").checked).toBe(true)
  })

  it("「回答しない」と × で閉じ、送信中は閉じられない", () => {
    const { onDecline, view } = setup()
    fireEvent.click(button(t("survey.decline")))
    fireEvent.click(button(t("survey.close")))
    expect(onDecline).toHaveBeenCalledTimes(2)
    view.unmount()

    setup({ busy: true })
    expect(button(t("survey.decline")).disabled).toBe(true)
    expect(button(t("survey.close")).disabled).toBe(true)
  })

  it("送信に失敗したら、最後の質問に理由を出す", () => {
    setup({ failed: true })
    fireEvent.click(screen.getByLabelText("はい"))
    fireEvent.click(button(t("survey.next")))
    expect(screen.getByRole("alert").textContent).toBe(t("survey.submitFailed"))
  })
})

describe("送信後の表示", () => {
  it.each([true, false])("回答済みなら入口をお礼に替える: %s", answered => {
    const shown = gateReducer(initialGateState, {
      type: "ask",
      survey,
      did: "did:plc:test",
      key: "/",
    })
    const next = gateReducer(shown, { type: "hide", answered })
    expect(next.pending).toBeNull()
    expect(next.answered).toBe(answered)
  })
})
