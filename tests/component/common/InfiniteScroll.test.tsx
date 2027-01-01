/**
 * 無限スクロールの続きの取得が失敗したとき、自動の再試行が止まることを検証する。
 */
// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  useInfiniteScrollController,
  type CursorPageFetchInput,
} from "@/components/common/list/ComponentList"
import InfiniteScrollSentinel from "@/components/common/list/InfiniteScrollSentinel"

/** 監視を始めるたびに「見えている」と通知する（末尾が画面内に残っている状態） */
class AlwaysVisibleObserver {
  private active = true
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe() {
    queueMicrotask(() => {
      if (!this.active) return
      this.callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      )
    })
  }
  disconnect() {
    this.active = false
  }
}

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

describe("続きの取得の失敗", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", AlwaysVisibleObserver)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("1 回で止まって一覧を残し、ボタンを押すと続きを取得する", async () => {
    let failing = true
    const nextPage = vi.fn(async () =>
      failing ? { items: [], error: "失敗しました" } : { items: ["続き"] },
    )
    const fetchPage = async ({ cursor }: CursorPageFetchInput) =>
      cursor ? nextPage() : { items: ["先頭"], nextCursor: "next" }

    const List = () => {
      const list = useInfiniteScrollController<string>({
        infiniteScrollPagination: { fetchPage, getKey: item => item },
      })
      return (
        <>
          {list.error ? <p>一覧のエラー</p> : list.items.join("、")}
          <InfiniteScrollSentinel
            hasMore={list.hasMore}
            loadingMore={list.loadingMore}
            onLoadMore={list.loadMore}
            error={list.loadMoreError}
            onRetry={list.retryLoadMore}
          />
        </>
      )
    }
    // fetchPage の参照を変えないため、部品の外で定義した関数を渡す
    const { container } = render(<List />)
    await settle()

    expect(nextPage).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain("先頭")
    expect(screen.getByRole("alert").textContent).toContain("失敗しました")

    failing = false
    fireEvent.click(screen.getByRole("button"))
    await settle()

    expect(nextPage).toHaveBeenCalledTimes(2)
    expect(container.textContent).toContain("先頭、続き")
    expect(screen.queryByRole("alert")).toBeNull()
  })
})
