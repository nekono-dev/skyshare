/**
 * 個別画像のプレビューに、サムネと同じ加工（ぼかし/モザイク）をかけて描く。
 *
 * - スライダー操作のたびに描き直すため、原寸画像の読み込みと切り抜きの縮小は、
 *   画像・切り抜き範囲が変わったときだけ行う。強さの変更では縮小した絵だけを加工し、
 *   描き直しは1フレームにつき最後の設定の1回にまとめる。
 * - 加工の関数は合成サムネイルと共通（`drawMaskedImage`）なので、見え方が一致する。
 */
import { useEffect, useRef, useState } from "react"
import { loadImage } from "@/lib/image/postImageProcessing"
import {
  drawMaskedImage,
  releaseCanvas,
  type ThumbnailMask,
} from "@/lib/image/thumbnailMask"
import type { Area } from "react-easy-crop"

type Props = {
  objectUrl: string
  crop: Area | null
  /** スロットの縦横比（幅 / 高さ） */
  aspect: number
  mask: ThumbnailMask
}

const PREVIEW_LONG_SIDE = 480
/** 加工の元にする絵の大きさ（表示の何倍まで持つか） */
const SOURCE_SCALE = 2

/** 画像の `crop` 範囲だけを、長辺 `longSide` 以下の canvas へ縮小して切り出す */
const cropToSmallCanvas = (
  image: HTMLImageElement,
  crop: Area | null,
  longSide: number,
): HTMLCanvasElement | null => {
  const area = crop ?? {
    x: 0,
    y: 0,
    width: image.naturalWidth,
    height: image.naturalHeight,
  }
  if (area.width <= 0 || area.height <= 0) return null
  const scale = Math.min(1, longSide / Math.max(area.width, area.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(area.width * scale))
  canvas.height = Math.max(1, Math.round(area.height * scale))
  const context = canvas.getContext("2d")
  if (!context) return null
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = "high"
  context.drawImage(
    image,
    area.x,
    area.y,
    area.width,
    area.height,
    0,
    0,
    canvas.width,
    canvas.height,
  )
  return canvas
}

export const MaskedSlotPreview = ({ objectUrl, crop, aspect, mask }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [source, setSource] = useState<HTMLCanvasElement | null>(null)
  const width =
    aspect >= 1 ? PREVIEW_LONG_SIDE : Math.round(PREVIEW_LONG_SIDE * aspect)
  const height =
    aspect >= 1 ? Math.round(PREVIEW_LONG_SIDE / aspect) : PREVIEW_LONG_SIDE

  // 画像・切り抜き範囲が変わったときだけ、原寸画像から小さい絵を作る
  useEffect(() => {
    let cancelled = false
    loadImage(objectUrl)
      .then(image => {
        if (cancelled) return
        // 差し替える古い縮小絵は手放す（iOS Safari の canvas メモリ上限対策）
        setSource(previous => {
          if (previous) releaseCanvas(previous)
          return cropToSmallCanvas(
            image,
            crop,
            PREVIEW_LONG_SIDE * SOURCE_SCALE,
          )
        })
      })
      .catch(error => {
        // 読み込めない場合は何も描かない（操作は止めない）
        console.error(error)
      })
    return () => {
      cancelled = true
    }
  }, [objectUrl, crop])

  // 加工設定が変わったら、小さい絵を加工して描く（連続した変更は1フレームにまとめる）
  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext("2d")
    if (!canvas || !context || !source) return
    const frame = window.requestAnimationFrame(() => {
      context.clearRect(0, 0, canvas.width, canvas.height)
      try {
        drawMaskedImage(
          context,
          source,
          { x: 0, y: 0, width: source.width, height: source.height },
          0,
          0,
          canvas.width,
          canvas.height,
          mask,
        )
      } catch (error) {
        console.error(error)
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [source, mask, width, height])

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
