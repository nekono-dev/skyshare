/**
 * 投稿検索の段階的な読み込み、語と条件の切り替え、失敗時の表示を検証する。
 */
// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const DID = "did:plc:testfixturealice000000000"
const getEntries = vi.fn()
vi.mock("@/client/openapi/client", () => ({
  getEntries: (...args: unknown[]) => getEntries(...args),
}))
vi.mock("@/lib/session/activeAccountSession", () => ({
  getActiveAccountInfo: async () => ({ avatarUrl: null, did: DID }),
}))
vi.mock("@/lib/oauth/discovery", () => ({
  resolvePdsUrl: async () => "https://pds.test",
}))
vi.mock("@/components/timeline/Timeline/ThreadCard", () => ({
  default: ({ group }: { group: { rootPost: { text: string } } }) => (
    <article>{group.rootPost.text}</article>
  ),
}))

import { setLocaleSetting } from "@/lib/i18n/store"
import PostSearch from "@/components/timeline/Timeline/PostSearch"

const PAGE = 100
const TOTAL = 700
/** 新しい順の投稿。3件目が新刊、5件目が両方、650件目（2回目の範囲）が通販 */
const texts = Array.from({ length: TOTAL }, (_, i) =>
  i === 2
    ? "新刊のお知らせ"
    : i === 4
      ? "新刊の通販"
      : i === 649
        ? "古い通販"
        : `ふつうの投稿${i}`,
)
let failAt: number | null = null
/** この位置のページは応答を返さない（読み込み中のまま止める） */
let holdAt: number | null = null
const reads = vi.fn()

/** 一覧の末尾が画面に入っているか。true の間、監視を始めるたびに通知する */
let endVisible = false
class FakeObserver {
  private active = true
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe() {
    queueMicrotask(() => {
      if (!this.active || !endVisible) return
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

const flush = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 60))
  })
const search = async (input: string) => {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: input } })
  fireEvent.submit(screen.getByRole("textbox").closest("form")!)
  await flush()
}
const cards = () =>
  screen.queryAllByRole("article").map(card => card.textContent)
const renderSearch = () => {
  const onActiveChange = vi.fn()
  render(
    <PostSearch
      guestThreads={null}
      resetKey={0}
      onActiveChange={onActiveChange}
      onPostDeleted={() => {}}
      onEntryChange={() => {}}
    />,
  )
  fireEvent.click(screen.getByRole("button", { name: "検索" }))
  return onActiveChange
}

describe("PostSearch", () => {
  beforeEach(() => {
    failAt = null
    holdAt = null
    endVisible = false
    vi.stubGlobal("IntersectionObserver", FakeObserver)
    reads.mockClear()
    window.localStorage.clear()
    setLocaleSetting("ja")
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal("fetch", async (url: URL) => {
      const start = Number(url.searchParams.get("cursor") ?? 0)
      reads(start)
      if (start === holdAt) await new Promise(() => {})
      if (start === failAt) return new Response(null, { status: 500 })
      const end = start + PAGE
      return Response.json({
        cursor: end < TOTAL ? String(end) : undefined,
        records: texts.slice(start, end).map((text, i) => ({
          uri: `at://${DID}/app.bsky.feed.post/p${start + i}`,
          value: { text, createdAt: "2026-01-01T00:00:00Z" },
        })),
      })
    })
    getEntries.mockImplementation(async ({ rkeys }: { rkeys: string }) => ({
      status: 200,
      data: {
        threads: rkeys.split(",").map(rkey => ({
          rootPost: {
            uri: `at://${DID}/app.bsky.feed.post/${rkey}`,
            text: texts[Number(rkey.slice(1))],
          },
          replies: [],
        })),
      },
    }))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("検索欄を開いただけでは読まず、語を足すと直近500件で止まる", async () => {
    const onActiveChange = renderSearch()
    await flush()
    expect(reads).not.toHaveBeenCalled()

    await search("新刊 通販")
    expect(reads).toHaveBeenCalledTimes(5)
    expect(cards()).toEqual(["新刊のお知らせ", "新刊の通販"])
    expect(onActiveChange).toHaveBeenLastCalledWith(true)

    // 一致があるときはボタンを出さず、末尾まで来たら続きを自動で読む
    expect(screen.queryByRole("button", { name: "全件を検索" })).toBeNull()
    endVisible = true
    fireEvent.click(screen.getByRole("button", { name: "「新刊」を外す" }))
    await search("新刊")
    expect(reads.mock.calls.map(([start]) => start)).toEqual([
      0, 100, 200, 300, 400, 500, 600,
    ])
    expect(cards()).toEqual(["新刊のお知らせ", "新刊の通販", "古い通販"])
    expect(screen.getByText(/すべての投稿を確認/)).toBeTruthy()
  })

  it("空白を入力した時点で語を確定し、入力中の語は欄に残す", async () => {
    renderSearch()
    const input = screen.getByRole<HTMLInputElement>("textbox")
    fireEvent.change(input, { target: { value: "新刊" } })
    await flush()
    expect(reads).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: "新刊　通" } })
    await flush()
    expect(screen.getByRole("button", { name: "「新刊」を外す" })).toBeTruthy()
    expect(input.value).toBe("通")
    expect(cards()).toEqual(["新刊のお知らせ", "新刊の通販"])
  })

  it("日本語の変換中は空白で確定せず、変換を終えた時点で確定する", async () => {
    renderSearch()
    const input = screen.getByRole<HTMLInputElement>("textbox")
    fireEvent.compositionStart(input)
    fireEvent.input(input, {
      target: { value: "新刊　" },
      isComposing: true,
    })
    await flush()
    expect(input.value).toBe("新刊　")
    expect(screen.queryByRole("button", { name: "「新刊」を外す" })).toBeNull()

    fireEvent.compositionEnd(input)
    await flush()
    expect(input.value).toBe("")
    expect(screen.getByRole("button", { name: "「新刊」を外す" })).toBeTruthy()
  })

  it("入力欄から離れると、入力中の語も確定する", async () => {
    renderSearch()
    const input = screen.getByRole<HTMLInputElement>("textbox")
    fireEvent.change(input, { target: { value: "新刊" } })
    fireEvent.blur(input)
    await flush()
    expect(input.value).toBe("")
    expect(cards()).toEqual(["新刊のお知らせ", "新刊の通販"])
  })

  it("削除キーは、入力欄が空のときだけ最後の語を外す", async () => {
    renderSearch()
    await search("新刊 通販")
    const input = screen.getByRole<HTMLInputElement>("textbox")
    const remove = (word: string) =>
      screen.queryByRole("button", { name: `「${word}」を外す` })

    fireEvent.change(input, { target: { value: "古" } })
    fireEvent.keyDown(input, { key: "Backspace" })
    expect(remove("通販")).toBeTruthy()

    fireEvent.change(input, { target: { value: "" } })
    fireEvent.keyDown(input, { key: "Backspace", repeat: true })
    expect(remove("通販")).toBeTruthy()

    fireEvent.keyDown(input, { key: "Backspace" })
    expect(remove("通販")).toBeNull()
    expect(remove("新刊")).toBeTruthy()
  })

  it("語や条件を変えても、読み終えた範囲を読み直さない", async () => {
    renderSearch()
    await search("新刊 通販")

    fireEvent.click(screen.getByRole("combobox", { name: "複数の語の扱い" }))
    fireEvent.mouseDown(screen.getByRole("option", { name: "すべて含む" }))
    await flush()
    expect(cards()).toEqual(["新刊の通販"])

    fireEvent.click(screen.getByRole("button", { name: "「通販」を外す" }))
    await flush()
    expect(cards()).toEqual(["新刊のお知らせ", "新刊の通販"])
    expect(reads).toHaveBeenCalledTimes(5)
  })

  it("範囲を全件にすると最後まで読み、選択を保存する", async () => {
    renderSearch()
    fireEvent.click(screen.getByRole("combobox", { name: "検索する範囲" }))
    fireEvent.mouseDown(screen.getByRole("option", { name: "全件から" }))
    await search("古い")
    expect(reads).toHaveBeenCalledTimes(7)
    expect(cards()).toEqual(["古い通販"])
    expect(window.localStorage.getItem("postSearchRange")).toBe("all")
  })

  it("区切った範囲で0件なら自動では進まず、全件検索のボタンを出す", async () => {
    endVisible = true
    renderSearch()
    await search("古い")
    expect(reads).toHaveBeenCalledTimes(5)
    expect(
      screen.getByText(/確認した範囲に一致する投稿はありません/),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "全件を検索" }))
    await flush()
    expect(cards()).toEqual(["古い通販"])
  })

  it("途中で失敗したら0件とせず、続きから再開できる", async () => {
    failAt = 200
    renderSearch()
    await search("存在しない語")
    expect(reads).toHaveBeenCalledTimes(3)
    expect(screen.getByRole("alert").textContent).toContain(
      "確認していない投稿が残っています",
    )
    expect(screen.queryByText(/一致する投稿はありません/)).toBeNull()

    failAt = null
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }))
    await flush()
    expect(reads.mock.calls.map(([start]) => start)).toEqual([
      0, 100, 200, 200, 300, 400,
    ])
  })

  it("ゲスト表示と分かる前に読み込みが失敗しても、分かった後は警告を残さない", async () => {
    failAt = 0
    const props = {
      resetKey: 0,
      onActiveChange: () => {},
      onPostDeleted: () => {},
      onEntryChange: () => {},
    }
    const { rerender } = render(<PostSearch {...props} guestThreads={null} />)
    fireEvent.click(screen.getByRole("button", { name: "検索" }))
    await search("海")
    expect(screen.getByRole("alert")).toBeTruthy()

    const post = {
      uri: `at://${DID}/app.bsky.feed.post/guest`,
      cid: "guest",
      url: "",
      indexedAt: "2026-01-01T00:00:00Z",
      author: { did: DID, handle: "guest.demo" },
      text: "海へ行ってきました",
      images: [],
    }
    rerender(
      <PostSearch
        {...props}
        guestThreads={[{ rootPost: post, replies: [] }]}
      />,
    )
    expect(screen.queryByRole("alert")).toBeNull()
    expect(cards()).toEqual(["海へ行ってきました"])
  })

  it("中止したら、末尾が見えていても自動では再開しない", async () => {
    endVisible = true
    renderSearch()
    holdAt = 200
    await search("新刊")
    fireEvent.click(screen.getByRole("button", { name: "中止" }))
    holdAt = null
    await flush()
    expect(reads.mock.calls.map(([start]) => start)).toEqual([0, 100, 200])
    expect(cards()).toEqual(["新刊のお知らせ", "新刊の通販"])

    fireEvent.click(screen.getByRole("button", { name: "全件を検索" }))
    await flush()
    expect(screen.getByText(/すべての投稿を確認/)).toBeTruthy()
  })
})
