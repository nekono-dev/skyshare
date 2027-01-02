/**
 * 予約一覧の行の表示と、失敗した予約の折りたたみ・書き戻しを検証する。
 */
// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const listSchedules = vi.fn()
const deleteSchedule = vi.fn()
vi.mock("@/client/openapi/client", () => ({
  listSchedules: (...args: unknown[]) => listSchedules(...args),
  deleteSchedule: (...args: unknown[]) => deleteSchedule(...args),
}))

import ScheduleList from "@/components/composer/ThreadComposer/ScheduleList"

describe("ScheduleList thumbnails", () => {
  beforeEach(() => {
    listSchedules.mockResolvedValue({
      status: 200,
      data: {
        items: [
          {
            id: "pending-image",
            source: "chronosky",
            runAt: "2026-11-15T10:00:00.000Z",
            status: "pending",
            postCount: 1,
            preview: "本文",
            lastError: null,
            thumbnailUrl: "https://cdn.chronosky.app/usercontent/a",
          },
          {
            id: "pending-empty",
            source: "chronosky",
            runAt: "2026-11-15T11:00:00.000Z",
            status: "pending",
            postCount: 1,
            preview: "画像なし",
            lastError: null,
            thumbnailUrl: null,
          },
          {
            id: "failed-image",
            source: "legacy",
            runAt: "2026-11-14T10:00:00.000Z",
            status: "failed",
            postCount: 1,
            preview: "失敗",
            lastError: "unknown",
            thumbnailUrl: "/v2/schedules/failed-image/images/5/",
          },
          {
            id: "running-image",
            source: "chronosky",
            runAt: "2026-11-14T10:30:00.000Z",
            status: "running",
            postCount: 1,
            preview: "実行中",
            lastError: null,
            thumbnailUrl: null,
          },
          {
            id: "failed-empty",
            source: "legacy",
            runAt: "2026-11-14T09:00:00.000Z",
            status: "failed",
            postCount: 1,
            preview: "失敗・画像なし",
            lastError: "unknown",
            thumbnailUrl: null,
          },
        ],
        connection: "ready",
      },
    })
  })

  it("画像付きの待機中の行にだけサムネイルを表示し、失敗の細い行には出さない", async () => {
    const { container, findByRole } = render(
      <ScheduleList active onSelect={() => {}} />,
    )
    fireEvent.click(await findByRole("button", { name: /not published: 2/ }))
    expect(container.querySelectorAll('li[data-status="failed"]')).toHaveLength(
      2,
    )
    const sources = [...container.querySelectorAll("img")].map(image => [
      image.closest("li")?.getAttribute("data-status"),
      image.getAttribute("src"),
      image.getAttribute("alt"),
    ])
    expect(sources).toEqual([
      ["pending", "https://cdn.chronosky.app/usercontent/a", ""],
    ])
  })

  it("サムネイルは内容の右に置く（内容の後ろ）", async () => {
    const { container } = render(<ScheduleList active onSelect={() => {}} />)
    const image = await vi.waitFor(() => {
      const found = container.querySelector("img")
      expect(found).not.toBeNull()
      return found as HTMLImageElement
    })
    expect(image.nextElementSibling).toBeNull()
    expect(image.previousElementSibling?.textContent).toContain("本文")
  })
})

describe("ScheduleList sources", () => {
  const item = (id: string, source: string, status: string, extra = {}) => ({
    id,
    source,
    status,
    runAt: "2026-11-15T10:00:00.000Z",
    postCount: 1,
    preview: id,
    lastError: null,
    thumbnailUrl: null,
    ...extra,
  })
  const respond = (items: unknown[], connection: string | null) =>
    listSchedules.mockResolvedValue({
      status: 200,
      data: { items, connection },
    })
  const rowOf = (container: HTMLElement, text: string) =>
    waitFor(() => {
      const row = [...container.querySelectorAll("li")].find(li =>
        li.textContent?.includes(text),
      )
      expect(row).toBeDefined()
      return row as HTMLElement
    })

  beforeEach(() => vi.clearAllMocks())
  afterEach(cleanup)

  it("opens a Chronosky schedule for editing, and offers only cancellation for a legacy one", async () => {
    respond(
      [
        item("post_new", "chronosky", "pending"),
        item("old-id", "legacy", "pending"),
      ],
      "ready",
    )
    deleteSchedule.mockResolvedValue({ status: 200, data: {} })
    const onSelect = vi.fn()
    const { container, getByRole, queryByText } = render(
      <ScheduleList active onSelect={onSelect} />,
    )
    const modern = await rowOf(container, "post_new")
    fireEvent.click(modern.querySelector("button")!)
    expect(onSelect).toHaveBeenCalledWith("post_new")

    const legacy = await rowOf(container, "old-id")
    fireEvent.click(legacy.querySelector("button")!)
    expect(onSelect).toHaveBeenCalledTimes(1)
    const dialog = getByRole("dialog")
    const confirm = [...dialog.querySelectorAll("button")].at(-1)!
    fireEvent.click(confirm)
    await waitFor(() => expect(deleteSchedule).toHaveBeenCalledWith("old-id"))
    await waitFor(() => expect(queryByText("old-id")).toBeNull())
  })

  it("folds failures into one line, and offers only restoring for a Chronosky one, which its API cannot delete", async () => {
    respond(
      [
        item("post_failed", "chronosky", "failed", {
          lastError: "ChronoskyFailed",
        }),
      ],
      "ready",
    )
    const onSelect = vi.fn()
    const { container, findByRole, getByRole, queryByText } = render(
      <ScheduleList active onSelect={onSelect} />,
    )
    const summary = await findByRole("button", { name: /not published: 1/ })
    expect(queryByText("post_failed")).toBeNull()

    fireEvent.click(summary)
    expect(
      getByRole("link", { name: "Check on Chronosky" }).getAttribute("href"),
    ).toBe("https://chronosky.app/")
    const row = await rowOf(container, "post_failed")
    expect(row.querySelectorAll("button")).toHaveLength(1)
    fireEvent.click(row.querySelector("button")!)
    expect(onSelect).toHaveBeenCalledWith("post_failed")
  })

  it("keeps the reason and deletion for a failed legacy schedule, without sending the user to Chronosky", async () => {
    respond(
      [item("old-id", "legacy", "failed", { lastError: "ImageMissing" })],
      "ready",
    )
    deleteSchedule.mockResolvedValue({ status: 200, data: {} })
    const { container, findByRole, getByRole, queryByRole } = render(
      <ScheduleList active onSelect={() => {}} />,
    )
    fireEvent.click(await findByRole("button", { name: /not published: 1/ }))
    expect(queryByRole("link", { name: "Check on Chronosky" })).toBeNull()
    const row = await rowOf(container, "old-id")
    expect(row.textContent).toContain("An attached image was not found.")
    fireEvent.click([...row.querySelectorAll("button")].at(-1)!)
    const buttons = [...getByRole("dialog").querySelectorAll("button")]
    fireEvent.click(buttons.at(-1)!)
    await waitFor(() => expect(deleteSchedule).toHaveBeenCalledWith("old-id"))
  })

  it("shows the legacy schedules with a warning when Chronosky cannot be read", async () => {
    respond([item("old-id", "legacy", "pending")], "unavailable")
    const { container } = render(<ScheduleList active onSelect={() => {}} />)
    await rowOf(container, "old-id")
    const alerts = [...container.querySelectorAll('[role="alert"]')]
    expect(alerts.some(alert => alert.textContent !== "")).toBe(true)
  })

  it("offers only cancellation for every schedule while scheduling is turned off", async () => {
    respond([item("post_new", "chronosky", "pending")], "ready")
    deleteSchedule.mockResolvedValue({ status: 200, data: {} })
    const onSelect = vi.fn()
    const { container, getByRole } = render(
      <ScheduleList active cancelOnly onSelect={onSelect} />,
    )
    const row = await rowOf(container, "post_new")
    fireEvent.click(row.querySelector("button")!)
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.click([...getByRole("dialog").querySelectorAll("button")].at(-1)!)
    await waitFor(() => expect(deleteSchedule).toHaveBeenCalledWith("post_new"))
  })

  it("asks only for the legacy schedules when scheduling is turned off", async () => {
    respond([], null)
    render(
      <ScheduleList
        active
        legacyOnly
        onSelect={() => {}}
        onOpenSettings={() => {}}
      />,
    )
    await waitFor(() =>
      expect(listSchedules).toHaveBeenCalledWith(
        { source: "legacy" },
        expect.anything(),
      ),
    )
  })
})
