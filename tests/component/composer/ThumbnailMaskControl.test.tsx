/**
 * サムネ加工の操作部品（方式プルダウン + 強さスライダー）を操作しても落ちないことを確認する。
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
})
