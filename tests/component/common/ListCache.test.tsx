/**
 * 読み込んだ一覧を覚えておくことと、更新で先頭だけを取り直すことを検証する。
 */
// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  useInfiniteScrollController,
  type CursorPageFetchInput,
  type CursorPageFetchResult,
} from "@/components/common/list/ComponentList"
import {
  clearListCaches,
  markListsStale,
} from "@/components/common/list/ComponentList/listCache"

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10))
  })
const pages: Record<string, CursorPageFetchResult<string>> = {}
const fetchPage = vi.fn(
  async ({ cursor }: CursorPageFetchInput) => pages[cursor ?? "first"],
)
const open = async () => {
  const view = renderHook(() =>
    useInfiniteScrollController<string>({
      infiniteScrollPagination: {
        fetchPage,
        getKey: item => item,
        cacheKey: "timeline",
      },
    }),
  )
  await settle()
  return view
}

describe("一覧の保持と更新", () => {
  beforeEach(() => {
    clearListCaches()
    fetchPage.mockClear()
    pages.first = { items: ["b", "c"], nextCursor: "2" }
    pages["2"] = { items: ["d"], nextCursor: "3" }
  })

  it("開き直しても読み込まず、読み込んだ続きまで残す", async () => {
    const first = await open()
    act(() => first.result.current.loadMore())
    await settle()
    first.unmount()
    fetchPage.mockClear()

    const second = await open()
    expect(second.result.current.items).toEqual(["b", "c", "d"])
    expect(second.result.current.hasMore).toBe(true)
    expect(fetchPage).not.toHaveBeenCalled()
  })

  it("更新は先頭だけを取り直し、続きの位置を保つ", async () => {
    const { result } = await open()
    act(() => result.current.loadMore())
    await settle()
    pages.first = { items: ["a", "b", "c"], nextCursor: "2" }
    fetchPage.mockClear()
    act(() => result.current.refresh())
    expect(result.current.refreshing).toBe(true)
    await settle()
    expect(result.current.items).toEqual(["a", "b", "c", "d"])
    expect(fetchPage).toHaveBeenCalledTimes(1)

    pages["3"] = { items: ["e"] }
    act(() => result.current.loadMore())
    await settle()
    expect(fetchPage).toHaveBeenLastCalledWith({ cursor: "3", limit: 50 })
    expect(result.current.items).toEqual(["a", "b", "c", "d", "e"])
  })

  it("更新に失敗しても、一覧を残す", async () => {
    const { result } = await open()
    pages.first = { items: [], error: "失敗しました" }
    act(() => result.current.refresh())
    await settle()
    expect(result.current.items).toEqual(["b", "c"])
    expect(result.current.refreshError).toBe("失敗しました")
  })

  it("投稿した後は、次に開いたときに先頭を取り直す", async () => {
    const first = await open()
    first.unmount()
    markListsStale()
    pages.first = { items: ["a", "b", "c"], nextCursor: "2" }
    const second = await open()
    expect(second.result.current.items).toEqual(["a", "b", "c"])
    second.unmount()
    fetchPage.mockClear()
    await open()
    expect(fetchPage).not.toHaveBeenCalled()
  })

  it("お試し表示の内容は残さない", async () => {
    pages.first = { items: ["見本"], temporary: true }
    const first = await open()
    first.unmount()
    fetchPage.mockClear()
    await open()
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })
})
