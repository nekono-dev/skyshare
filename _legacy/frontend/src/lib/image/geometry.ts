// v2 の src/lib/image/postImageProcessing/geometry.ts から移植。
// OGP(1200x630)画像のスロット配置と、画像の切り抜き範囲を計算する。

/** 切り抜きの範囲(元画像のピクセル座標) */
export type CropArea = {
    x: number
    y: number
    width: number
    height: number
}

export type SlotDef = {
    x: number
    y: number
    w: number
    h: number
    aspect: number
}

export const TARGET_WIDTH = 1200
export const TARGET_HEIGHT = 630

/**
 * 画像枚数に応じた合成スロット定義を返す。
 *
 * 処理の趣旨:
 * - 1枚: 全面
 * - 2枚: 左右2分割
 * - 3枚: 左1列+右上下2段
 * - 4枚以上: 2x2 グリッド（4枚まで利用）
 *
 * Input:
 * - `count`: 入力画像枚数
 *
 * Output:
 * - 各スロットの `{ x, y, w, h, aspect }` 配列
 *
 * 例:
 * - 入力: `2`
 * - 出力: 左右半分の 2 スロット
 */
export const getSlotDefs = (count: number): SlotDef[] => {
    if (count <= 1) {
        return [
            {
                x: 0,
                y: 0,
                w: TARGET_WIDTH,
                h: TARGET_HEIGHT,
                aspect: TARGET_WIDTH / TARGET_HEIGHT,
            },
        ]
    }

    if (count === 2) {
        return [
            {
                x: 0,
                y: 0,
                w: TARGET_WIDTH / 2,
                h: TARGET_HEIGHT,
                aspect: TARGET_WIDTH / 2 / TARGET_HEIGHT,
            },
            {
                x: TARGET_WIDTH / 2,
                y: 0,
                w: TARGET_WIDTH / 2,
                h: TARGET_HEIGHT,
                aspect: TARGET_WIDTH / 2 / TARGET_HEIGHT,
            },
        ]
    }

    if (count === 3) {
        return [
            {
                x: 0,
                y: 0,
                w: TARGET_WIDTH / 2,
                h: TARGET_HEIGHT,
                aspect: TARGET_WIDTH / 2 / TARGET_HEIGHT,
            },
            {
                x: TARGET_WIDTH / 2,
                y: 0,
                w: TARGET_WIDTH / 2,
                h: TARGET_HEIGHT / 2,
                aspect: TARGET_WIDTH / 2 / (TARGET_HEIGHT / 2),
            },
            {
                x: TARGET_WIDTH / 2,
                y: TARGET_HEIGHT / 2,
                w: TARGET_WIDTH / 2,
                h: TARGET_HEIGHT / 2,
                aspect: TARGET_WIDTH / 2 / (TARGET_HEIGHT / 2),
            },
        ]
    }

    return [
        {
            x: 0,
            y: 0,
            w: TARGET_WIDTH / 2,
            h: TARGET_HEIGHT / 2,
            aspect: TARGET_WIDTH / 2 / (TARGET_HEIGHT / 2),
        },
        {
            x: TARGET_WIDTH / 2,
            y: 0,
            w: TARGET_WIDTH / 2,
            h: TARGET_HEIGHT / 2,
            aspect: TARGET_WIDTH / 2 / (TARGET_HEIGHT / 2),
        },
        {
            x: 0,
            y: TARGET_HEIGHT / 2,
            w: TARGET_WIDTH / 2,
            h: TARGET_HEIGHT / 2,
            aspect: TARGET_WIDTH / 2 / (TARGET_HEIGHT / 2),
        },
        {
            x: TARGET_WIDTH / 2,
            y: TARGET_HEIGHT / 2,
            w: TARGET_WIDTH / 2,
            h: TARGET_HEIGHT / 2,
            aspect: TARGET_WIDTH / 2 / (TARGET_HEIGHT / 2),
        },
    ]
}

/**
 * 画像の中央から、目標の縦横比に一致する最大の矩形を切り抜く範囲を返す。
 */
export const computeCenterCrop = (
    naturalWidth: number,
    naturalHeight: number,
    targetWidth: number,
    targetHeight: number,
): CropArea => {
    const targetAspect = targetWidth / targetHeight
    const isWider = naturalWidth / naturalHeight > targetAspect
    const width = isWider
        ? Math.round(targetAspect * naturalHeight)
        : naturalWidth
    const height = isWider
        ? naturalHeight
        : Math.round(naturalWidth / targetAspect)
    return {
        x: Math.round((naturalWidth - width) / 2),
        y: Math.round((naturalHeight - height) / 2),
        width,
        height,
    }
}
