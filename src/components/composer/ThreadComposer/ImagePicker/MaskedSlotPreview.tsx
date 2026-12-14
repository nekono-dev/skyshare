/**
 * 個別画像のプレビューに、サムネと同じ加工（ぼかし/モザイク）をかけて描く。
 *
 * - スライダー操作のたびに描き直すため、小さい canvas（長辺 480px）に描く。
 * - 加工の関数は合成サムネイルと共通（`drawMaskedImage`）なので、見え方が一致する。
 */
import { useEffect, useRef } from "react"
import { loadImage } from "@/lib/image/postImageProcessing"
import { drawMaskedImage, type ThumbnailMask } from "@/lib/image/thumbnailMask"
import type { Area } from "react-easy-crop"

type Props = {
  objectUrl: string
  crop: Area | null
  /** スロットの縦横比（幅 / 高さ） */
  aspect: number
  mask: ThumbnailMask
}

const PREVIEW_LONG_SIDE = 480

export const MaskedSlotPreview = ({ objectUrl, crop, aspect, mask }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const width =
    aspect >= 1 ? PREVIEW_LONG_SIDE : Math.round(PREVIEW_LONG_SIDE * aspect)
  const height =
    aspect >= 1 ? Math.round(PREVIEW_LONG_SIDE / aspect) : PREVIEW_LONG_SIDE

  useEffect(() => {
    let cancelled = false
    void loadImage(objectUrl).then(image => {
      const canvas = canvasRef.current
      const context = canvas?.getContext("2d")
      if (cancelled || !canvas || !context) return
      const area = crop ?? {
        x: 0,
        y: 0,
        width: image.naturalWidth,
        height: image.naturalHeight,
      }
      context.clearRect(0, 0, canvas.width, canvas.height)
      drawMaskedImage(
        context,
        image,
        area,
        0,
        0,
        canvas.width,
        canvas.height,
        mask,
      )
    })
    return () => {
      cancelled = true
    }
  }, [objectUrl, crop, mask, width, height])

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{ display: "block", width: "100%", height: "100%" }}
      data-testid="masked-slot-preview"
    />
  )
}

export default MaskedSlotPreview
