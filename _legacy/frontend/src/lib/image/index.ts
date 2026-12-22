// v2 の src/lib/image/postImageProcessing/compose.ts から、v1に必要な処理だけを移植。
// 添付画像の圧縮と、サムネイル(1200x630)の合成をブラウザ内で行う。
// 切り抜き編集のUIは持たないため、常に中央を基準に切り抜く。
import {
    computeCenterCrop,
    getSlotDefs,
    TARGET_HEIGHT,
    TARGET_WIDTH,
} from "./geometry"
import {
    canUsePostImageAsIs,
    COMPOSITE_VISUAL_BYTE_BUDGET,
    compressToByteBudget,
    LINK_CARD_THUMBNAIL_BYTE_BUDGET,
    MAX_SOURCE_SIDE,
    POST_IMAGE_BYTE_BUDGET,
    renderImageAtLongSide,
} from "./encode"

/** サムネイルの合成に使う画像の最大枚数 */
const VISUAL_IMAGE_COUNT = 4

export type ProcessedImage = {
    blob: Blob
    width: number
    height: number
}

const loadImage = async (blob: Blob): Promise<HTMLImageElement> => {
    const objectUrl = URL.createObjectURL(blob)
    try {
        return await new Promise<HTMLImageElement>((resolve, reject) => {
            const image = new Image()
            image.onload = () => resolve(image)
            image.onerror = () =>
                reject(new Error("画像の読み込みに失敗しました。"))
            image.src = objectUrl
        })
    } finally {
        URL.revokeObjectURL(objectUrl)
    }
}

/**
 * 画像を枚数に応じた配置で1200x630のサムネイルへ合成する。
 * 縮小が必要な場合も、毎回元の画像から描き直す。
 */
const composeThumbnail = (
    images: HTMLImageElement[],
    byteBudget: number,
): Promise<Blob> => {
    const slots = getSlotDefs(images.length).map((slot, index) => ({
        slot,
        image: images[index],
        crop: computeCenterCrop(
            images[index].naturalWidth,
            images[index].naturalHeight,
            slot.w,
            slot.h,
        ),
    }))
    return compressToByteBudget(
        longSide => {
            const scale = longSide / TARGET_WIDTH
            const canvas = document.createElement("canvas")
            canvas.width = Math.max(1, Math.round(TARGET_WIDTH * scale))
            canvas.height = Math.max(1, Math.round(TARGET_HEIGHT * scale))
            const context = canvas.getContext("2d")
            if (!context) {
                throw new Error("画像の描画を初期化できませんでした。")
            }
            context.imageSmoothingEnabled = true
            context.imageSmoothingQuality = "high"
            slots.forEach(({ slot, image, crop }) => {
                context.drawImage(
                    image,
                    crop.x,
                    crop.y,
                    crop.width,
                    crop.height,
                    slot.x * scale,
                    slot.y * scale,
                    slot.w * scale,
                    slot.h * scale,
                )
            })
            return canvas
        },
        TARGET_WIDTH,
        byteBudget,
    )
}

/**
 * 投稿に添付する画像を用意する。
 * 上限以下のJPEG/PNGは元のまま使い、それ以外だけ上限に収まるよう圧縮する。
 */
export const processPostImages = (blobs: Blob[]): Promise<ProcessedImage[]> =>
    Promise.all(
        blobs.map(async blob => {
            const image = await loadImage(blob)
            return {
                blob: canUsePostImageAsIs(blob)
                    ? blob
                    : await compressToByteBudget(
                          longSide => renderImageAtLongSide(image, longSide),
                          MAX_SOURCE_SIDE,
                          POST_IMAGE_BYTE_BUDGET,
                      ),
                width: image.naturalWidth,
                height: image.naturalHeight,
            }
        }),
    )

/** 添付画像(先頭4枚まで)から、X用ページのサムネイルを合成する。 */
export const createEntryThumbnail = async (blobs: Blob[]): Promise<Blob> =>
    composeThumbnail(
        await Promise.all(blobs.slice(0, VISUAL_IMAGE_COUNT).map(loadImage)),
        COMPOSITE_VISUAL_BYTE_BUDGET,
    )

/** 取得したOGP画像から、リンクカードのサムネイルを作る。 */
export const createLinkCardThumbnail = async (blob: Blob): Promise<Blob> =>
    composeThumbnail([await loadImage(blob)], LINK_CARD_THUMBNAIL_BYTE_BUDGET)
