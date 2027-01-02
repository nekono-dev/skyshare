/**
 * 個別画像のプレビューに、サムネと同じぼかしをかけて描く。
 *
 * - スライダー操作のたびに描き直すため、原寸画像の読み込みは画像が変わったとき、切り抜きの縮小は
 *   範囲が変わったときだけ行う。強さの変更では縮小した絵だけを加工し、描き直しは
 *   1フレームにつき最後の設定の1回にまとめる。
 * - 加工の関数は合成サムネイルと共通（`drawMaskedImage`）なので、見え方が一致する。
 */
import { useEffect, useRef, useState } from "react"
import { loadImage } from "@/lib/image/postImageProcessing"
import { cropToSmallCanvas } from "@/lib/image/smallCanvas"
import {
  drawMaskedImage,
  isMaskActive,
  releaseCanvas,
  type ThumbnailMask,
} from "@/lib/image/thumbnailMask"
import type { Area } from "react-easy-crop"

type Props = {
  objectUrl: string
  crop: Area | null
  /** スロットの縦横比（幅 / 高さ） */
  aspect: number
  mask: ThumbnailMask | null | undefined
}

const PREVIEW_LONG_SIDE = 480
/** 加工の元にする絵の大きさ（表示の何倍まで持つか） */
const SOURCE_SCALE = 2

export const MaskedSlotPreview = ({ objectUrl, crop, aspect, mask }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [source, setSource] = useState<HTMLCanvasElement | null>(null)
  const width =
    aspect >= 1 ? PREVIEW_LONG_SIDE : Math.round(PREVIEW_LONG_SIDE * aspect)
  const height =
    aspect >= 1 ? Math.round(PREVIEW_LONG_SIDE / aspect) : PREVIEW_LONG_SIDE

  const isActive = isMaskActive(mask)
  // 一度もぼかしていない投稿では、原寸画像の読み込みをしない
  const [isNeeded, setIsNeeded] = useState(isActive)
  if (isActive && !isNeeded) setIsNeeded(true)
  const [isDrawn, setIsDrawn] = useState(false)

  useEffect(() => {
    if (!isNeeded) return
    let cancelled = false
    loadImage(objectUrl)
      .then(loaded => {
        if (!cancelled) setImage(loaded)
      })
      .catch(error => {
        // 読み込めない場合は何も描かない（操作は止めない）
        console.error(error)
      })
    return () => {
      cancelled = true
    }
  }, [objectUrl, isNeeded])

  // 画像・切り抜き範囲が変わったときだけ、原寸画像から小さい絵を作る
  useEffect(() => {
    if (!image) return
    const next = cropToSmallCanvas(
      image,
      crop,
      PREVIEW_LONG_SIDE * SOURCE_SCALE,
    )
    // 差し替える古い縮小絵は手放す（iOS Safari の canvas メモリ上限対策）
    setSource(previous => {
      if (previous && previous !== next) releaseCanvas(previous)
      return next
    })
  }, [image, crop])

  const latestRef = useRef({ source, mask })
  latestRef.current = { source, mask }
  const frameRef = useRef(0)

  // 加工設定が変わったら、小さい絵を加工して描く。連続した変更は1フレームにまとめ、
  // 描く時点の最新の設定を使う（変更のたびに予約し直すと、動かしている間ずっと描けない）
  useEffect(() => {
    if (!source || !isMaskActive(mask) || frameRef.current !== 0) return
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = 0
      const canvas = canvasRef.current
      const context = canvas?.getContext("2d")
      const { source, mask } = latestRef.current
      if (!canvas || !context || !source || !isMaskActive(mask)) return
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
        setIsDrawn(true)
      } catch (error) {
        console.error(error)
      }
    })
  }, [source, mask, width, height])
  useEffect(
    () => () => {
      window.cancelAnimationFrame(frameRef.current)
      frameRef.current = 0
    },
    [],
  )

  // 切り抜いた画像（`<img>`）の上に重ねて置く。強さが 0 の間と、最初の絵ができるまでは隠して下の画像を
  // 見せる。スライダーが 0 を通るたびに作り直すと画面がちらつくため、消さずに隠すだけにする
  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{
        position: "absolute",
        inset: 0,
        display: "block",
        width: "100%",
        height: "100%",
        visibility: isActive && isDrawn ? "visible" : "hidden",
      }}
      data-testid="masked-slot-preview"
    />
  )
}

export default MaskedSlotPreview
