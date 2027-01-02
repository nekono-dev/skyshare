/**
 * 画面で見せるための、縮小した絵を作る。
 *
 * - 加工の見え方を何度も描き直すとき、原寸の画像を毎回扱わずに済むようにする。
 */
import type { CropArea } from "@/lib/image/postImageProcessing/geometry"

/** 画像の `crop` 範囲だけを、長辺 `longSide` 以下の canvas へ縮小して切り出す。範囲が空なら null */
export const cropToSmallCanvas = (
    image: HTMLImageElement,
    crop: CropArea | null,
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
