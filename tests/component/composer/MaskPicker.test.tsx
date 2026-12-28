/**
 * リンクカードの加工を選ぶ部品（見本の一覧 + 強さのスライダー）の動作を確認する。
 */
// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { describe, expect, it } from "vitest"
import MaskPicker from "@/components/composer/ThreadComposer/ImageCropDialog/MaskPicker"
import type { ThumbnailMask } from "@/lib/image/thumbnailMask"

const Harness = () => {
  const [mask, setMask] = useState<ThumbnailMask>({
    mode: "blur",
    strength: 20,
  })
  return <MaskPicker mask={mask} onChange={setMask} sampleUrl="data:," />
}

describe("MaskPicker", () => {
  const choose = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }))
  const slider = () => screen.getByRole("slider") as HTMLInputElement

  it("種類を選ぶと、その種類の初期の強さになる", () => {
    render(<Harness />)
    choose("Monochrome")
    expect(slider().value).toBe("100")
    choose("Bokeh")
    expect(slider().value).toBe("50")
  })

  it("選択中の種類を選び直しても、調整した強さを保つ", () => {
    render(<Harness />)
    fireEvent.change(slider(), { target: { value: "35" } })
    choose("Blur")
    expect(slider().value).toBe("35")
  })

  it("「なし」では強さを消さずに押せなくし、動かしている途中では「なし」にならない", () => {
    render(<Harness />)
    expect(slider().min).toBe("1")
    choose("None")
    expect(slider().value).toBe("0")
    expect(slider().disabled).toBe(true)
    choose("Blur")
    expect(slider().value).toBe("20")
    expect(slider().disabled).toBe(false)
  })
})
