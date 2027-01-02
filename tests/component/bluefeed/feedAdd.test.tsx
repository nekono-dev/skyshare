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

import FeedAddNotice from "@/components/bluefeed/FeedAddNotice"
import { addToFeed, dismissFeedAdd, getFeedAdds } from "@/lib/bluefeed/feedAdd"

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
  getFeedAdds().forEach(add => dismissFeedAdd(add.postUri))
  cleanup()
  vi.useRealTimers()
})

describe("投稿をフィードへ加える", () => {
  it("投稿がまだ見つからない間は試し直し、加えたことを少しの間だけ知らせる", async () => {
    reply("postNotFound", "postNotFound", "added")
    const view = render(<FeedAddNotice />)
    void addToFeed(feed, URI)
    await pass(2_000)
    expect(view.queryByTestId("feed-add-notice")).toBeNull()
    await pass(4_000)
    expect(view.getByTestId("feed-add-notice").textContent).toContain(
      "Landscapes",
    )
    expect(addPostToBluefeed).toHaveBeenCalledTimes(3)
    await pass(5_000)
    expect(view.queryByTestId("feed-add-notice")).toBeNull()
  })

  it("失敗は残し、再試行できる", async () => {
    reply("unavailable", "added")
    const view = render(<FeedAddNotice />)
    void addToFeed(feed, URI)
    await pass(60_000)
    expect(view.getByTestId("feed-add-notice").dataset.status).toBe("failed")
    expect(addPostToBluefeed).toHaveBeenCalledTimes(1)
    fireEvent.click(view.getByRole("button", { name: "Retry" }))
    await pass(0)
    expect(view.getByTestId("feed-add-notice").dataset.status).toBe("added")
    expect(addPostToBluefeed).toHaveBeenLastCalledWith({
      rkey: "feed0",
      postUri: URI,
    })
  })

  it("見つからないままなら、あきらめて理由を出す。閉じると消える", async () => {
    reply("postNotFound", "postNotFound", "postNotFound", "postNotFound")
    const view = render(<FeedAddNotice />)
    void addToFeed(feed, URI)
    await pass(14_000)
    expect(view.getByTestId("feed-add-notice").textContent).toContain(
      "cannot find the post yet",
    )
    fireEvent.click(view.getByRole("button", { name: "Close" }))
    expect(view.queryByTestId("feed-add-notice")).toBeNull()
  })

  it("通信できないときと、ログインが切れたときも、理由を分けて残す", async () => {
    addPostToBluefeed.mockRejectedValueOnce(new Error("down"))
    await addToFeed(feed, URI)
    expect(getFeedAdds()[0]!.reason).toBe("unavailable")
    addPostToBluefeed.mockResolvedValueOnce({ status: 401, data: {} })
    await addToFeed(feed, URI)
    expect(getFeedAdds().map(add => add.reason)).toEqual(["permissionRequired"])
  })
})
