/**
 * 子の描画中のエラーを、白い画面ではなくエラー内容の表示に置き換えることを確認する。
 */
// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import ErrorBoundary from "@/components/common/section/ErrorBoundary"

const Broken = (): never => {
  throw new Error("壊れた描画")
}

describe("ErrorBoundary", () => {
  afterEach(() => vi.restoreAllMocks())

  it("子がエラーを投げたら、エラーの名前とメッセージを表示する", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    )
    const panel = screen.getByTestId("error-boundary")
    expect(panel.textContent).toContain("Error: 壊れた描画")
    expect(screen.getByRole("button")).toBeTruthy()
  })

  it("エラーがなければ子をそのまま表示する", () => {
    render(
      <ErrorBoundary>
        <p>正常</p>
      </ErrorBoundary>,
    )
    expect(screen.getByText("正常")).toBeTruthy()
    expect(screen.queryByTestId("error-boundary")).toBeNull()
  })
})
