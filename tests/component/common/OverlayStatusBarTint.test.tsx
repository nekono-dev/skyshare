/**
 * ダイアログを閉じた直後だけ、ステータスバー用の帯が置かれることを確認する。
 */
// @vitest-environment happy-dom
import { act, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import Overlay from "@/components/common/dialog/Overlay"
import { STATUS_BAR_TINT_MS } from "@/components/common/dialog/Overlay/rules/statusBarTint"

const strips = () =>
  document.querySelectorAll<HTMLElement>('[data-testid="status-bar-tint"]')

const Dialogs = ({ outer, inner }: { outer: boolean; inner: boolean }) => (
  <>
    <Overlay open={outer} onClose={() => {}}>
      外側
    </Overlay>
    <Overlay open={inner} onClose={() => {}}>
      内側
    </Overlay>
  </>
)

describe("Overlay のステータスバー用の帯", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(window, "scrollTo").mockImplementation(() => {})
  })
  afterEach(() => {
    act(() => void vi.runAllTimers())
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("開いている間は置かず、閉じると置き、時間が経つと外す", () => {
    const { rerender } = render(<Dialogs outer={false} inner={false} />)
    expect(strips()).toHaveLength(0)
    rerender(<Dialogs outer inner={false} />)
    expect(strips()).toHaveLength(0)

    rerender(<Dialogs outer={false} inner={false} />)
    expect(strips()).toHaveLength(1)
    expect(strips()[0].style.pointerEvents).toBe("none")
    vi.advanceTimersByTime(STATUS_BAR_TINT_MS)
    expect(strips()).toHaveLength(0)
  })

  it("入れ子では、すべて閉じたときだけ置く", () => {
    const { rerender } = render(<Dialogs outer inner />)
    rerender(<Dialogs outer inner={false} />)
    expect(strips()).toHaveLength(0)
    rerender(<Dialogs outer={false} inner={false} />)
    expect(strips()).toHaveLength(1)
  })

  it("帯が残っている間に開き直すと、すぐ外す", () => {
    const { rerender } = render(<Dialogs outer inner={false} />)
    rerender(<Dialogs outer={false} inner={false} />)
    expect(strips()).toHaveLength(1)
    rerender(<Dialogs outer inner={false} />)
    expect(strips()).toHaveLength(0)
  })
})
