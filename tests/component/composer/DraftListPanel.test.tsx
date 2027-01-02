/**
 * 下書きの一覧を取得できなかったとき、理由を出して取り直せることを検証する。
 */
// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import DraftListPanel from "@/components/composer/ThreadComposer/DraftListPanel"

afterEach(cleanup)

it("取得に失敗したら、理由と、取り直すボタンを出す", () => {
  const onReload = vi.fn()
  const view = render(
    <DraftListPanel
      items={[]}
      error="Failed to load drafts."
      hasMore={false}
      onLoadMore={vi.fn()}
      onReload={onReload}
      onSelectDraft={vi.fn()}
    />,
  )
  expect(view.getByRole("alert").textContent).toContain("Failed to load")
  fireEvent.click(view.getByRole("button"))
  expect(onReload).toHaveBeenCalledTimes(1)
})
