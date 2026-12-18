/**
 * サムネイル用のぼかし・モザイク加工（Canvas 描画）。
 *
 * - 加工の大きさは描画先スロットの短辺に対する割合で決める。プレビュー（小さい canvas）と
 *   合成サムネイル（大きい canvas）で、同じ強さなら同じ見え方になる。
 * - `ctx.filter` は一部のブラウザで使えないため、縮小→拡大でぼかす（どの環境でも同じ結果）。
 */
import type { CropArea } from "@/lib/image/postImageProcessing/geometry"

export type ThumbnailMaskMode = "blur" | "mosaic"

export type ThumbnailMask = {
    mode: ThumbnailMaskMode
    /** 加工の強さ（0〜100）。0 は加工なし */
    strength: number
}

export const MASK_STRENGTH_MAX = 100
/** 初期の強さ（上限100に対する「微加工」） */
export const MASK_STRENGTH_DEFAULT = 20
export const MASK_MODE_DEFAULT: ThumbnailMaskMode = "blur"

/** 加工が必要な設定か（強さ0・未指定は加工なし） */
export const isMaskActive = (
    mask: ThumbnailMask | null | undefined,
): mask is ThumbnailMask => !!mask && mask.strength > 0

/** 設定が変わったかの判定に使う文字列（加工なしは "none"） */
export const maskKey = (mask: ThumbnailMask | null | undefined): string =>
    isMaskActive(mask) ? `${mask.mode}:${Math.round(mask.strength)}` : "none"

const makeCanvas = (width: number, height: number) => {
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(width))
    canvas.height = Math.max(1, Math.round(height))
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Failed to initialize the canvas.")
    return { canvas, context }
}

/**
 * 使い終わった canvas のメモリを手放す。
 * iOS Safari は canvas のメモリ総量に上限があり、参照を捨てただけでは解放が遅れて、
 * 加工を繰り返すと新しい canvas が作れなくなる。サイズを 0 にすると直ちに解放される。
 */
export const releaseCanvas = (canvas: HTMLCanvasElement): void => {
    canvas.width = 0
    canvas.height = 0
}

/**
 * 画像の `crop` 範囲を、`(dx, dy, dw, dh)` の矩形へ加工して描く。
 *
 * Input:
 * - `context`: 描画先
 * - `image`: 元画像
 * - `crop`: 元画像上の切り抜き範囲
 * - `dx, dy, dw, dh`: 描画先の矩形（スロット）
 * - `mask`: 加工設定。未指定・強さ0なら通常描画
 */
export const drawMaskedImage = (
    context: CanvasRenderingContext2D,
    image: CanvasImageSource,
    crop: CropArea,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    mask?: ThumbnailMask | null,
): void => {
    if (!isMaskActive(mask)) {
        context.drawImage(
            image,
            crop.x,
            crop.y,
            crop.width,
            crop.height,
            dx,
            dy,
            dw,
            dh,
        )
        return
    }

    const shorter = Math.min(dw, dh)
    const ratio = mask.strength / MASK_STRENGTH_MAX

    if (mask.mode === "mosaic") {
        // ブロックの一辺（描画先の短辺の最大10%）で縮小し、補間なしで拡大する。
        const block = Math.max(2, shorter * ratio * 0.1)
        const { canvas: small, context: smallContext } = makeCanvas(
            dw / block,
            dh / block,
        )
        smallContext.imageSmoothingEnabled = true
        smallContext.imageSmoothingQuality = "high"
        smallContext.drawImage(
            image,
            crop.x,
            crop.y,
            crop.width,
            crop.height,
            0,
            0,
            small.width,
            small.height,
        )
        context.save()
        context.imageSmoothingEnabled = false
        context.drawImage(
            small,
            0,
            0,
            small.width,
            small.height,
            dx,
            dy,
            dw,
            dh,
        )
        context.restore()
        releaseCanvas(small)
        return
    }

    // ぼかし: 縮小してから 2 倍ずつ補間付きで拡大する（なめらかに広がる）。
    const reduction = 1 + ratio * MASK_STRENGTH_MAX * 0.15
    let { canvas: current, context: currentContext } = makeCanvas(
        dw / reduction,
        dh / reduction,
    )
    currentContext.imageSmoothingEnabled = true
    currentContext.imageSmoothingQuality = "high"
    currentContext.drawImage(
        image,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        current.width,
        current.height,
    )
    while (current.width * 2 < dw && current.height * 2 < dh) {
        const next = makeCanvas(current.width * 2, current.height * 2)
        next.context.imageSmoothingEnabled = true
        next.context.imageSmoothingQuality = "high"
        next.context.drawImage(
            current,
            0,
            0,
            next.canvas.width,
            next.canvas.height,
        )
        releaseCanvas(current)
        current = next.canvas
        currentContext = next.context
    }
    context.save()
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = "high"
    context.drawImage(
        current,
        0,
        0,
        current.width,
        current.height,
        dx,
        dy,
        dw,
        dh,
    )
    context.restore()
    releaseCanvas(current)
}
