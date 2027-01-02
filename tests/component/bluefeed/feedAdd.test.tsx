/**
 * 投稿をフィードへ加えるときの試し直しと、結果の知らせを検証する。
 */
// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const addPostToBluefeed = vi.fn()
vi.mock("@/client/openapi/client", () => ({
  addPostToBluefeed: (body: unknown) => addPostToBluefeed(body),
}))

import ToastArea from "@/components/layout/ToastArea"
import { addToFeed } from "@/lib/bluefeed/feedAdd"
import { dismissToast, getToasts } from "@/lib/platform/toast"

const feed = { rkey: "feed0", name: "Landscapes" }
const URI = "at://did:plc:a/app.bsky.feed.post/3k"
const reply = (...results: string[]) =>
  results.forEach(result =>
    addPostToBluefeed.mockResolvedValueOnce({ status: 200, data: { result } }),
  )
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  vi.useFakeTimers()
  addPostToBluefeed.mockReset()
})
afterEach(() => {
  act(() => getToasts().forEach(toast => dismissToast(toast.id)))
  cleanup()
  vi.useRealTimers()
})

describe("投稿をフィードへ加える", () => {
  it("投稿がまだ見つからない間は試し直し、加えたことを少しの間だけ知らせる", async () => {
    reply("postNotFound", "postNotFound", "added")
    const view = render(<ToastArea />)
    void addToFeed(feed, URI)
    await pass(2_000)
    expect(view.queryByTestId("toast")).toBeNull()
    await pass(4_000)
    expect(view.getByTestId("toast").textContent).toContain("Landscapes")
    expect(addPostToBluefeed).toHaveBeenCalledTimes(3)
    await pass(4_000)
    expect(view.queryByTestId("toast")).toBeNull()
  })

  it("失敗は残し、再試行できる", async () => {
    reply("unavailable", "added")
    const view = render(<ToastArea />)
    void addToFeed(feed, URI)
    await pass(60_000)
    expect(view.getByTestId("toast").dataset.kind).toBe("error")
    expect(addPostToBluefeed).toHaveBeenCalledTimes(1)
    fireEvent.click(view.getByRole("button", { name: "Retry" }))
    await pass(0)
    expect(view.getByTestId("toast").dataset.kind).toBe("success")
    expect(addPostToBluefeed).toHaveBeenLastCalledWith({
      rkey: "feed0",
      postUri: URI,
    })
  })

  it("見つからないままなら、あきらめて知らせる。閉じると消える", async () => {
    reply("postNotFound", "postNotFound", "postNotFound", "postNotFound")
    const view = render(<ToastArea />)
    void addToFeed(feed, URI)
    await pass(14_000)
    expect(view.getByTestId("toast").dataset.kind).toBe("error")
    fireEvent.click(view.getByRole("button", { name: "Close" }))
    expect(view.queryByTestId("toast")).toBeNull()
  })

  it("ログインが切れたときは、再試行ではなく、ログインし直すよう案内する", async () => {
    addPostToBluefeed.mockResolvedValueOnce({ status: 401, data: {} })
    await addToFeed(feed, URI)
    addPostToBluefeed.mockRejectedValueOnce(new Error("down"))
    await addToFeed(feed, URI)
    expect(getToasts().map(toast => toast.action?.label)).toEqual([
      "bluefeed.reauthorize.link",
      "bluefeed.retry",
    ])
  })
})
