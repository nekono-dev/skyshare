/**
 * 置き場所を移しても、中身の状態と要素が保たれることを確かめる。
 */
// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react"
import { useEffect, useState } from "react"
import { describe, expect, it, vi } from "vitest"
import {
  MovableContent,
  MovableSlot,
  useMovableHost,
} from "@/components/common/section/MovableContent"

const Counter = ({ onMount }: { onMount: () => void }) => {
  const [count, setCount] = useState(0)
  useEffect(onMount, [onMount])
  return <button onClick={() => setCount(count + 1)}>count {count}</button>
}

const Harness = ({
  moved,
  onMount,
}: {
  moved: boolean
  onMount: () => void
}) => {
  const host = useMovableHost()
  return (
    <>
      <MovableContent host={host}>
        <Counter onMount={onMount} />
      </MovableContent>
      <div data-testid="first">
        <MovableSlot host={host} active={!moved} />
      </div>
      {moved && (
        <div data-testid="second">
          <MovableSlot host={host} />
        </div>
      )}
    </>
  )
}

describe("MovableContent", () => {
  it("leaves an inert still behind, and drops it when the content comes back", () => {
    const { rerender } = render(<Harness moved={false} onMount={() => {}} />)
    rerender(<Harness moved onMount={() => {}} />)
    const first = screen.getByTestId("first")
    expect(first.querySelector("[aria-hidden]")?.textContent).toBe("count 0")
    expect(screen.getAllByRole("button")).toHaveLength(1)

    rerender(<Harness moved={false} onMount={() => {}} />)
    expect(first.querySelector("[aria-hidden]")).toBeNull()
  })

  it("keeps the state and the element while moving to another slot and back", () => {
    const onMount = vi.fn()
    const { rerender } = render(<Harness moved={false} onMount={onMount} />)
    const button = screen.getByRole("button")
    fireEvent.click(button)
    expect(screen.getByTestId("first").contains(button)).toBe(true)

    rerender(<Harness moved onMount={onMount} />)
    expect(screen.getByTestId("second").contains(button)).toBe(true)
    fireEvent.click(button)
    expect(button.textContent).toBe("count 2")

    rerender(<Harness moved={false} onMount={onMount} />)
    expect(screen.getByTestId("first").contains(button)).toBe(true)
    expect(screen.getByRole("button").textContent).toBe("count 2")
    expect(onMount).toHaveBeenCalledTimes(1)
  })
})
