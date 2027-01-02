/**
 * サムネイル用のぼかし（ぼかし・モザイク・すりガラスなど）の Canvas 描画。
 *
 * - 加工の大きさは描画先スロットの辺の長さに対する割合で決める。プレビュー（小さい canvas）と
 *   合成サムネイル（大きい canvas）で、同じ強さなら同じ見え方になる。
 * - `ctx.filter` は一部のブラウザで使えないため、縮小→拡大でぼかす（どの環境でも同じ結果）。
 * - 画素を直接書き換える計算は `maskPixels.ts` に分ける。
 */
import { blurWithDisc, desaturate, fillGrain } from "@/lib/image/maskPixels"
import type { CropArea } from "@/lib/image/postImageProcessing/geometry"

/** 選べる種類（画面の選択肢の並び順） */
export const THUMBNAIL_MASK_MODES = [
    "blur",
    "mosaic",
    "frosted",
    "bokeh",
    "mono",
    "vignette",
] as const

/** クリエイターモードでなくても選べる種類 */
export const SIMPLE_MASK_MODES: readonly ThumbnailMaskMode[] = [
    "blur",
    "mosaic",
]

export type ThumbnailMaskMode = (typeof THUMBNAIL_MASK_MODES)[number]

export type ThumbnailMask = {
    mode: ThumbnailMaskMode
    /** 加工の強さ（0〜100）。0 は加工なし */
    strength: number
}

export const MASK_STRENGTH_MAX = 100
/** 初期の強さ（上限100に対する「微加工」） */
export const MASK_STRENGTH_DEFAULT = 20
export const MASK_MODE_DEFAULT: ThumbnailMaskMode = "blur"

/** 種類を選んだときの初期の強さ。同じ数値でも効き方が違うため、種類ごとに決める */
export const MASK_INITIAL_STRENGTH: Record<ThumbnailMaskMode, number> = {
    blur: MASK_STRENGTH_DEFAULT,
    mosaic: MASK_STRENGTH_DEFAULT,
    frosted: 50,
    bokeh: 50,
    mono: 100,
    vignette: 50,
}

/**
 * 使える種類に合わせた加工を返す。クリエイターモードでないときに選べない種類なら、ぼかしに置き換える。
 * 元の設定は変えないため、モードをオンに戻すと元の選択に戻る。
 *
 * 例: `maskForMode({ mode: "mono", strength: 100 }, false)` は `{ mode: "blur", strength: 20 }`
 */
export const maskForMode = (
    mask: ThumbnailMask,
    creatorMode: boolean,
): ThumbnailMask =>
    creatorMode || SIMPLE_MASK_MODES.includes(mask.mode)
        ? mask
        : {
              mode: MASK_MODE_DEFAULT,
              strength: isMaskActive(mask) ? MASK_STRENGTH_DEFAULT : 0,
          }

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

/** 段階的に縮小するときの、最初の canvas の長辺の上限（px）。原寸の canvas を作らずメモリを抑える */
const SHRINK_START_MAX = 1200

/**
 * 画像の `crop` 範囲を、指定の大きさの新しい canvas へ拡大・縮小して描く。
 *
 * 大きく縮小するときは半分ずつ縮める。WebKit は一度に縮めると周りの画素を平均せず、
 * ぼかしやモザイクの色が角ばったり飛んだりするため。
 */
const cropToCanvas = (
    image: CanvasImageSource,
    crop: CropArea,
    width: number,
    height: number,
) => {
    const targetWidth = Math.max(1, Math.round(width))
    const targetHeight = Math.max(1, Math.round(height))
    const startMax = Math.min(
        SHRINK_START_MAX,
        Math.max(crop.width, crop.height),
    )
    let factor = 1
    while (Math.max(targetWidth, targetHeight) * factor * 2 <= startMax) {
        factor *= 2
    }

    let source: CanvasImageSource = image
    let area = crop
    for (;;) {
        const made = makeCanvas(targetWidth * factor, targetHeight * factor)
        made.context.imageSmoothingEnabled = true
        made.context.imageSmoothingQuality = "high"
        made.context.drawImage(
            source,
            area.x,
            area.y,
            area.width,
            area.height,
            0,
            0,
            made.canvas.width,
            made.canvas.height,
        )
        // 途中の canvas だけを手放す（呼び出し元の画像には触れない）
        if (source !== image) releaseCanvas(source as HTMLCanvasElement)
        if (factor === 1) return made
        source = made.canvas
        area = {
            x: 0,
            y: 0,
            width: made.canvas.width,
            height: made.canvas.height,
        }
        factor /= 2
    }
}

/** 1種類の加工に渡す材料。`ratio` は強さ（0〜1）、描画先は (0, 0) から `width` × `height` */
type EffectInput = {
    context: CanvasRenderingContext2D
    image: CanvasImageSource
    crop: CropArea
    width: number
    height: number
    ratio: number
}

/** 縮小してから 2 倍ずつ補間付きで拡大し、なめらかにぼかして描く。`reduction` は縮小率 */
const drawSoftened = (
    { context, image, crop, width, height }: EffectInput,
    reduction: number,
): void => {
    let { canvas: current } = cropToCanvas(
        image,
        crop,
        width / reduction,
        height / reduction,
    )
    while (current.width * 2 < width && current.height * 2 < height) {
        const next = cropToCanvas(
            current,
            { x: 0, y: 0, width: current.width, height: current.height },
            current.width * 2,
            current.height * 2,
        )
        releaseCanvas(current)
        current = next.canvas
    }
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = "high"
    context.drawImage(current, 0, 0, width, height)
    releaseCanvas(current)
}

const drawBlur = (input: EffectInput): void => {
    // 最大の縮小率は長辺の 1/32（長辺480のプレビューで 15）。辺に比例させ、どの大きさでも同じ見え方にする
    const longer = Math.max(input.width, input.height)
    drawSoftened(input, 1 + (input.ratio * longer) / 32)
}

const drawMosaic = (input: EffectInput): void => {
    const { context, image, crop, width, height, ratio } = input
    // ブロックの一辺（描画先の短辺の最大10%）で縮小し、補間なしで拡大する。
    const block = Math.max(2, Math.min(width, height) * ratio * 0.1)
    const { canvas: small } = cropToCanvas(
        image,
        crop,
        width / block,
        height / block,
    )
    context.imageSmoothingEnabled = false
    context.drawImage(small, 0, 0, width, height)
    releaseCanvas(small)
}

const drawFrosted = (input: EffectInput): void => {
    const { context, width, height, ratio } = input
    drawSoftened(input, 1 + Math.min(width, height) * 0.06 * ratio)
    context.fillStyle = `rgba(255, 255, 255, ${0.1 + 0.3 * ratio})`
    context.fillRect(0, 0, width, height)

    // 粒の大きさも描画先に比例させる（長辺1200で2px）
    const grain = Math.max(1, Math.max(width, height) / 600)
    const { canvas: noise, context: noiseContext } = makeCanvas(
        width / grain,
        height / grain,
    )
    const pixels = noiseContext.createImageData(noise.width, noise.height)
    fillGrain(pixels.data, 0.1 + 0.2 * ratio)
    noiseContext.putImageData(pixels, 0, 0)
    context.imageSmoothingEnabled = true
    context.drawImage(noise, 0, 0, width, height)
    releaseCanvas(noise)
}

/** 玉ぼけの計算で使う円の半径の上限（px）。大きなぼけは縮小した絵で計算して時間を抑える */
const BOKEH_WORK_RADIUS = 6

const drawBokeh = (input: EffectInput): void => {
    const { context, image, crop, width, height, ratio } = input
    const radius = Math.max(1, Math.min(width, height) * 0.06 * ratio)
    const scale = Math.min(1, BOKEH_WORK_RADIUS / radius)
    const { canvas: small, context: smallContext } = cropToCanvas(
        image,
        crop,
        width * scale,
        height * scale,
    )
    const pixels = smallContext.getImageData(0, 0, small.width, small.height)
    blurWithDisc(pixels.data, small.width, small.height, radius * scale)
    smallContext.putImageData(pixels, 0, 0)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = "high"
    context.drawImage(small, 0, 0, width, height)
    releaseCanvas(small)
}

const drawMono = (input: EffectInput): void => {
    const { context, image, crop, width, height, ratio } = input
    const { canvas: work, context: workContext } = cropToCanvas(
        image,
        crop,
        width,
        height,
    )
    const pixels = workContext.getImageData(0, 0, work.width, work.height)
    desaturate(pixels.data, ratio)
    workContext.putImageData(pixels, 0, 0)
    context.drawImage(work, 0, 0, width, height)
    releaseCanvas(work)
}

const drawVignette = (input: EffectInput): void => {
    const { context, image, crop, width, height, ratio } = input
    context.drawImage(
        image,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        width,
        height,
    )
    // 円のグラデーションを横に伸ばし、スロットの形に合わせた楕円で四隅を暗くする
    context.translate(width / 2, height / 2)
    context.scale(width / height, 1)
    const gradient = context.createRadialGradient(
        0,
        0,
        height * 0.25,
        0,
        0,
        height * 0.71,
    )
    gradient.addColorStop(0, "rgba(0, 0, 0, 0)")
    gradient.addColorStop(1, `rgba(0, 0, 0, ${0.95 * ratio})`)
    context.fillStyle = gradient
    context.fillRect(-height / 2, -height / 2, height, height)
}

const EFFECTS: Record<ThumbnailMaskMode, (input: EffectInput) => void> = {
    blur: drawBlur,
    mosaic: drawMosaic,
    frosted: drawFrosted,
    bokeh: drawBokeh,
    mono: drawMono,
    vignette: drawVignette,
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

    // 各加工が変えた描画の設定（座標・色・補間）は、ここでまとめて元に戻す
    context.save()
    context.translate(dx, dy)
    EFFECTS[mask.mode]({
        context,
        image,
        crop,
        width: dw,
        height: dh,
        ratio: mask.strength / MASK_STRENGTH_MAX,
    })
    context.restore()
}
