/**
 * 予約日時の欄で、予約の件数と、上限に達したときの扱いを検証する。
 */
// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import RunAtPanel, {
  type ScheduleSlots,
} from "@/components/composer/ThreadComposer/RunAtPicker"

const limits = { minLeadSeconds: 300, maxLeadSeconds: 30 * 86400 }
const open = (slots: ScheduleSlots | null) =>
  render(
    <RunAtPanel
      value={null}
      limits={limits}
      connection={null}
      disabled={false}
      slots={slots}
      onChange={vi.fn()}
      onClose={vi.fn()}
    />,
  )
const unlimited: ScheduleSlots = {
  pending: { used: 20, max: null },
  monthly: { used: 80, max: null },
  consumes: true,
}
const slotsOf = (pending: number, monthly: number, consumes = true) => ({
  pending: { used: pending, max: 15 },
  monthly: { used: monthly, max: 50 },
  consumes,
})
const setButton = (view: ReturnType<typeof open>) =>
  view.getByRole("button", { name: "Set" }) as HTMLButtonElement

afterEach(cleanup)

describe("RunAtPanel", () => {
  it("shows both counts against their limits", () => {
    const view = open(slotsOf(3, 6))
    expect(
      view.getAllByRole("meter").map(m => m.getAttribute("aria-valuetext")),
    ).toEqual(["3 / 15", "6 / 50"])
    expect(setButton(view).disabled).toBe(false)
  })

  it.each([
    ["pending", slotsOf(15, 22), /Cancel one/],
    ["monthly", slotsOf(3, 50), /in 30 days/],
  ])("blocks a new schedule when the %s limit is reached", (_, slots, text) => {
    const view = open(slots)
    expect(view.getByRole("alert").textContent).toMatch(text)
    expect(setButton(view).disabled).toBe(true)
  })

  it("lets an existing schedule move even when the limits are reached", () => {
    const view = open(slotsOf(15, 50, false))
    expect(view.queryByRole("alert")).toBeNull()
    expect(setButton(view).disabled).toBe(false)
  })

  it("shows only the counts and never blocks when the plan has no limits", () => {
    const view = open(unlimited)
    expect(view.queryAllByRole("meter")).toHaveLength(0)
    expect(view.getByTestId("schedule-slots").textContent).toContain(
      "20 (no limit)",
    )
    expect(setButton(view).disabled).toBe(false)
  })

  it.each([
    [undefined, null],
    [{ authorized: true, expiresAt: "2100-01-01T00:00:00Z" }, null],
    [{ authorized: true, expiresAt: "2001-01-01T00:00:00Z" }, /ends on/],
    [{ authorized: false, url: "https://chronosky.app/a" }, /not authorized/],
  ])(
    "warns only when the scheduler cannot publish at that time, without blocking (%j)",
    (authorization, text) => {
      const view = render(
        <RunAtPanel
          value={null}
          limits={{ ...limits, authorization }}
          connection={null}
          disabled={false}
          onChange={vi.fn()}
          onClose={vi.fn()}
        />,
      )
      const notice = view.queryByTestId("schedule-scheduler-notice")
      if (text) expect(notice!.textContent).toMatch(text)
      else expect(notice).toBeNull()
      if (authorization && "url" in authorization)
        expect(view.getByRole("link").getAttribute("href")).toBe(
          authorization.url,
        )
      expect(setButton(view).disabled).toBe(false)
    },
  )

  it("shows the connection instead of the date until scheduling is available", () => {
    const view = render(
      <RunAtPanel
        value={null}
        limits={null}
        connection={<p>Connect first</p>}
        disabled={false}
        onChange={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(view.getByText("Connect first")).toBeDefined()
    expect(view.queryByRole("button", { name: "Set" })).toBeNull()
  })

  it("shows no counts until they are known", () => {
    const view = open(null)
    expect(view.queryByTestId("schedule-slots")).toBeNull()
    expect(setButton(view).disabled).toBe(false)
  })
})
