/**
 * 予約投稿の有効・無効の切り替えと、有効なときだけ Chronosky に問い合わせることを検証する。
 */
// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const getScheduleConnection = vi.fn()
vi.mock("@/client/openapi/client", () => ({
  getScheduleConnection: () => getScheduleConnection(),
  startSessionAuthorization: vi.fn(),
}))

import ScheduleSetting from "@/components/schedule/ScheduleSetting"
import { useScheduleAvailability } from "@/components/schedule/ScheduleSetting/useScheduleAvailability"
import { writeScheduleEnabledSetting } from "@/lib/settings/scheduleSettings"

const READY = {
  state: "ready",
  limits: {
    maxPending: 15,
    maxMonthly: 50,
    maxScheduleDays: 30,
    intervalMinutes: 10,
    maxImagesPerPost: 10,
    maxThreadPosts: 5,
  },
  usage: { pending: 0, monthly: 0 },
}

/** フックの結果を文字で表示する */
const Probe = ({ active = true }: { active?: boolean }) => {
  const { enabled, limits } = useScheduleAvailability(active)
  return <output>{JSON.stringify({ enabled, limits })}</output>
}
const probed = (container: HTMLElement) =>
  JSON.parse(container.querySelector("output")!.textContent!)

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  getScheduleConnection.mockResolvedValue({ status: 200, data: READY })
})
afterEach(cleanup)

describe("ScheduleSetting", () => {
  it("asks Chronosky only after the switch is turned on, and remembers the choice", async () => {
    const view = render(<ScheduleSetting />)
    const toggle = view.getByRole("switch") as HTMLInputElement
    await waitFor(() => expect(toggle.disabled).toBe(false))
    expect(toggle.checked).toBe(false)
    expect(getScheduleConnection).not.toHaveBeenCalled()

    fireEvent.click(toggle)
    await waitFor(() =>
      expect(view.getByTestId("chronosky-connection").dataset.state).toBe(
        "ready",
      ),
    )
    expect(localStorage.getItem("scheduleEnabled")).toBe("true")

    fireEvent.click(toggle)
    expect(view.queryByTestId("chronosky-connection")).toBeNull()
    expect(localStorage.getItem("scheduleEnabled")).toBe("false")
    // 登録済みの予約が残ることを伝える
    expect(view.getByRole("status").textContent).not.toBe("")
  })
})

describe("useScheduleAvailability", () => {
  it("does not send a request while scheduling is turned off or in guest mode", () => {
    const { container } = render(<Probe />)
    expect(probed(container)).toEqual({ enabled: false, limits: null })
    writeScheduleEnabledSetting(true)
    render(<Probe active={false} />)
    expect(getScheduleConnection).not.toHaveBeenCalled()
  })

  it("returns the limits of the plan when the connection is ready", async () => {
    writeScheduleEnabledSetting(true)
    const { container } = render(<Probe />)
    await waitFor(() =>
      expect(probed(container)).toEqual({
        enabled: true,
        limits: {
          minLeadSeconds: 300,
          maxLeadSeconds: 30 * 24 * 60 * 60,
          maxPending: 15,
          maxMonthly: 50,
          maxThreadPosts: 5,
        },
      }),
    )
  })

  it("returns no limits when the request fails", async () => {
    writeScheduleEnabledSetting(true)
    getScheduleConnection.mockRejectedValue(new Error("network down"))
    const { container } = render(<Probe />)
    await waitFor(() => expect(getScheduleConnection).toHaveBeenCalled())
    expect(probed(container)).toEqual({ enabled: true, limits: null })
  })
})
