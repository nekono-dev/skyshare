/**
 * 投稿の直後の共有先を、一覧とダイアログのどちらで開くかの判断を確認する。
 */
// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useNewPostShare } from "@/components/timeline/Timeline/useNewPostShare"
import type { ThreadGroup } from "@/lib/timeline/posts"

const request = { postText: "本文", entryUrl: null, linkCardUrl: "" }
const group = (uri: string) =>
  ({ rootPost: { uri }, replies: [] }) as unknown as ThreadGroup
const setup = () =>
  renderHook(props => useNewPostShare(props), {
    initialProps: {
      items: [group("old")],
      loading: false,
      isListVisible: true,
    },
  })

describe("useNewPostShare", () => {
  afterEach(() => vi.useRealTimers())

  it("取り直しが終わるまで待ち、新しい投稿が載っていれば一覧で開く", () => {
    const { result, rerender } = setup()
    act(() => result.current.requestShare(request, "new"))
    expect(result.current.inList).toBeNull()
    expect(result.current.dialogRequest).toBeNull()
    rerender({ items: [group("old")], loading: true, isListVisible: true })
    rerender({
      items: [group("new"), group("old")],
      loading: false,
      isListVisible: true,
    })
    expect(result.current.inList?.postUri).toBe("new")
    expect(result.current.dialogRequest).toBeNull()
  })

  it("取り直しても載っていなければ、ダイアログで開く", () => {
    const { result, rerender } = setup()
    act(() => result.current.requestShare(request, "new"))
    rerender({ items: [group("old")], loading: true, isListVisible: true })
    rerender({ items: [group("old")], loading: false, isListVisible: true })
    expect(result.current.inList).toBeNull()
    expect(result.current.dialogRequest).toBe(request)
  })

  it("一覧が見えないときはすぐに、取り直しが終わらないときは待った後に、ダイアログで開く", () => {
    vi.useFakeTimers()
    const { result, rerender } = setup()
    act(() => result.current.requestShare(request, "new"))
    rerender({ items: [], loading: true, isListVisible: true })
    act(() => void vi.advanceTimersByTime(10_000))
    expect(result.current.dialogRequest).toBe(request)

    act(() => result.current.closeDialog())
    rerender({ items: [], loading: false, isListVisible: false })
    act(() => result.current.requestShare(request, "new"))
    expect(result.current.dialogRequest).toBe(request)
  })
})
