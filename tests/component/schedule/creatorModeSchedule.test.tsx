/**
 * クリエイターモードでの予約投稿の、以前の設定の引き継ぎ・日時を外す確認・残りの予約の調べ方を検証する。
 */
// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const listSchedules = vi.fn()
vi.mock("@/client/openapi/client", () => ({
  listSchedules: (...args: unknown[]) => listSchedules(...args),
  getScheduleConnection: () => Promise.resolve({ status: 500, data: {} }),
  startSessionAuthorization: vi.fn(),
}))

import CreatorModePanel from "@/components/composer/ThreadComposer/CreatorModePanel"
import { useRemainingSchedules } from "@/components/composer/ThreadComposer/hooks/useRemainingSchedules"
import {
  readCreatorSetting,
  subscribeCreatorSettings,
} from "@/lib/settings/creatorModeSettings"

const setCookie = (registered: boolean | null) => {
  const value = encodeURIComponent(JSON.stringify({ registered }))
  document.cookie = `skyshare_schedule=${registered === null ? "" : value}; path=/${registered === null ? "; max-age=0" : ""}`
}

beforeEach(() => {
  localStorage.clear()
  setCookie(null)
  vi.clearAllMocks()
})
afterEach(cleanup)

describe("以前の予約投稿の設定", () => {
  const start = () => {
    subscribeCreatorSettings(() => {})()
    return [
      readCreatorSetting("creatorMode"),
      readCreatorSetting("scheduleEnabled"),
    ]
  }

  it("有効にしていた人だけ、モードと予約投稿をオンで始める", () => {
    expect(start()).toEqual([false, false])
    setCookie(false)
    expect(start()).toEqual([false, false])
    setCookie(true)
    expect(start()).toEqual([true, true])
  })

  it("自分でオフにした後は、オンに戻さない", () => {
    setCookie(true)
    localStorage.setItem("scheduleEnabled", "false")
    expect(start()).toEqual([false, false])
  })
})

describe("予約日時を入れたままオフにするとき", () => {
  const open = (onClearSchedule: () => Promise<boolean>) => {
    localStorage.setItem("creatorMode", "true")
    localStorage.setItem("scheduleEnabled", "true")
    return render(
      <CreatorModePanel
        disabled={false}
        schedule={{ label: "9/12 20:00", editing: false }}
        onClearSchedule={onClearSchedule}
        navigate={() => {}}
        onClose={() => {}}
      />,
    )
  }

  it.each([
    ["Creator mode", "creatorMode"],
    ["Scheduled posts", "scheduleEnabled"],
  ] as const)("%s は、確認してから切る", async (name, key) => {
    const clear = vi.fn().mockResolvedValue(true)
    const view = open(clear)
    const toggle = view.getByRole("switch", { name })
    fireEvent.click(toggle)
    expect(readCreatorSetting(key)).toBe(true)
    fireEvent.click(view.getByRole("button", { name: "Cancel" }))
    expect(clear).not.toHaveBeenCalled()
    expect(readCreatorSetting(key)).toBe(true)

    fireEvent.click(toggle)
    fireEvent.click(view.getByRole("button", { name: "Remove and turn off" }))
    await waitFor(() => expect(readCreatorSetting(key)).toBe(false))
    expect(clear).toHaveBeenCalledTimes(1)
  })

  it("予約の取り消しに失敗したら、オンのまま残す", async () => {
    const view = open(() => Promise.resolve(false))
    fireEvent.click(view.getByRole("switch", { name: "Creator mode" }))
    const confirm = view.getByRole("button", { name: "Remove and turn off" })
    fireEvent.click(confirm)
    await waitFor(() => expect(confirm.isConnected).toBe(false))
    expect(readCreatorSetting("creatorMode")).toBe(true)
  })
})

describe("切った後に残る予約", () => {
  const Probe = (props: { active: boolean; open: boolean }) => (
    <output>
      {JSON.stringify(useRemainingSchedules(props.active, props.open))}
    </output>
  )
  const respond = (statuses: string[], connection: string | null) =>
    listSchedules.mockResolvedValue({
      status: 200,
      data: { items: statuses.map(status => ({ status })), connection },
    })
  const remaining = (container: HTMLElement) =>
    JSON.parse(container.textContent!).remaining

  it("一度も使っていなければ、一覧を開いたときに以前の方式だけを調べる", async () => {
    respond(["pending"], null)
    const view = render(<Probe active open={false} />)
    expect(listSchedules).not.toHaveBeenCalled()
    view.rerender(<Probe active open />)
    await waitFor(() => expect(remaining(view.container)).toBe(true))
    expect(listSchedules).toHaveBeenCalledWith({ source: "legacy" })
  })

  it.each([
    [["failed"], "ready", false],
    [["pending"], "ready", true],
    [[], "unavailable", true],
  ])("使ったことがあれば %j・%s → %s", async (statuses, connection, want) => {
    localStorage.setItem("scheduleEnabled", "false")
    respond(statuses, connection)
    const view = render(<Probe active open={false} />)
    await waitFor(() =>
      expect(JSON.parse(view.container.textContent!)).toEqual({
        remaining: want,
        legacyOnly: false,
      }),
    )
  })
})
