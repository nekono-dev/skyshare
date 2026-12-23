/**
 * Chronosky の接続の状態ごとの案内と、許可の開始を検証する。
 */
// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const getScheduleConnection = vi.fn()
const startSessionAuthorization = vi.fn()
vi.mock("@/client/openapi/client", () => ({
  getScheduleConnection: () => getScheduleConnection(),
  startSessionAuthorization: (body: unknown) => startSessionAuthorization(body),
}))

import ChronoskyConnection from "@/components/schedule/ChronoskyConnection"

const renderWith = async (data: unknown, navigate = vi.fn()) => {
  getScheduleConnection.mockResolvedValue({ status: 200, data })
  const view = render(<ChronoskyConnection navigate={navigate} />)
  const section = view.getByTestId("chronosky-connection")
  await waitFor(() => expect(section.dataset.state).not.toBe("loading"))
  return { ...view, section, navigate }
}

describe("ChronoskyConnection", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(cleanup)

  it("shows the quota and always warns about the scheduler approval when ready", async () => {
    const { section, queryAllByRole } = await renderWith({
      state: "ready",
      limits: { maxPending: 15, maxMonthly: 50 },
      usage: { pending: 3, monthly: 7 },
    })
    expect(section.textContent).toMatch(/3\/15.*7\/50/)
    expect(section.textContent).toContain("180")
    expect(queryAllByRole("button")).toHaveLength(0)
  })

  it("starts the authorization with the permission and moves to the page", async () => {
    startSessionAuthorization.mockResolvedValue({
      status: 200,
      data: { url: "https://bsky.social/oauth/authorize" },
    })
    const { getAllByRole, navigate } = await renderWith({
      state: "permissionRequired",
      code: "ScopeMissingError",
    })
    fireEvent.click(getAllByRole("button")[0]!)
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(
        "https://bsky.social/oauth/authorize",
      ),
    )
    expect(startSessionAuthorization.mock.calls[0]![0]).toMatchObject({
      chronosky: true,
    })
  })

  it("links to the sign-up and checks again on request", async () => {
    const { section, getAllByRole } = await renderWith({
      state: "signupRequired",
      code: "USER_NOT_REGISTERED",
    })
    expect(section.querySelector("a")?.getAttribute("href")).toBe(
      "https://chronosky.app/",
    )
    fireEvent.click(getAllByRole("button")[0]!)
    await waitFor(() => expect(getScheduleConnection).toHaveBeenCalledTimes(2))
  })
})
