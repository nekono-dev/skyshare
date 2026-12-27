/**
 * サムネのぼかしの操作部品（種類のプルダウン + 強さのスライダー）の動作を確認する。
 */
// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { describe, expect, it } from "vitest"
import ThumbnailMaskControl from "@/components/composer/ThreadComposer/ThreadSegmentForm/ThumbnailMaskControl"
import type { ThumbnailMask } from "@/lib/image/thumbnailMask"

const Harness = () => {
  const [mask, setMask] = useState<ThumbnailMask>({
    mode: "blur",
    strength: 20,
  })
  return <ThumbnailMaskControl mask={mask} onChange={setMask} />
}

describe("ThumbnailMaskControl", () => {
  it("スライダーを動かしても描画が壊れない", () => {
    render(<Harness />)
    const slider = screen.getByRole("slider") as HTMLInputElement
    for (const v of [0, 1, 50, 100, 33]) {
      fireEvent.change(slider, { target: { value: String(v) } })
      expect(slider.value).toBe(String(v))
    }
  })

  const choose = (name: string) => {
    fireEvent.click(screen.getByRole("combobox"))
    fireEvent.mouseDown(screen.getByRole("option", { name }))
  }
  const strength = () => (screen.getByRole("slider") as HTMLInputElement).value

  it("種類を選ぶと、その種類の初期の強さになる", () => {
    render(<Harness />)
    choose("Monochrome")
    expect(strength()).toBe("100")
    choose("Bokeh")
    expect(strength()).toBe("50")
  })

  it("選択中の種類を選び直しても、調整した強さを保つ", () => {
    render(<Harness />)
    fireEvent.change(screen.getByRole("slider"), { target: { value: "35" } })
    choose("Blur")
    expect(strength()).toBe("35")
  })

  it("「ぼかしなし」は強さ0になり、強さ0は「ぼかしなし」と表示する", () => {
    render(<Harness />)
    choose("No blur")
    expect(strength()).toBe("0")
    expect(screen.getByRole("combobox").textContent).toContain("No blur")
    choose("Blur")
    expect(strength()).toBe("20")
  })
})
