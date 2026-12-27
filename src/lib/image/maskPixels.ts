/**
 * サムネイルのぼかしのうち、画素（RGBA の並び）を直接書き換える計算。
 * Canvas に依存しない純粋な計算だけを置く。
 */

/**
 * 色を抜いて白黒に近づける。
 *
 * Input:
 * - `data`: RGBA の並び（この配列を書き換える）
 * - `amount`: 抜く割合（0 は元の色、1 は完全な白黒）
 */
export const desaturate = (data: Uint8ClampedArray, amount: number): void => {
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i]!
        const g = data[i + 1]!
        const b = data[i + 2]!
        const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b
        data[i] = r + (gray - r) * amount
        data[i + 1] = g + (gray - g) * amount
        data[i + 2] = b + (gray - b) * amount
    }
}

/**
 * すりガラスのざらつき（白と灰の粒）で埋める。
 * 乱数の種を固定し、描き直しても粒が動かないようにする。
 *
 * Input:
 * - `data`: RGBA の並び（この配列を書き換える）
 * - `opacity`: 粒の濃さの上限（0〜1）
 */
export const fillGrain = (data: Uint8ClampedArray, opacity: number): void => {
    let seed = 7
    for (let i = 0; i < data.length; i += 4) {
        seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff
        const shade = (seed >> 16) & 1 ? 255 : 90
        data[i] = shade
        data[i + 1] = shade
        data[i + 2] = shade
        data[i + 3] = ((seed >> 17) & 255) * opacity
    }
}

/** 明るい画素の重み。明るい点を、周りに埋もれさせず丸く残すために大きくする */
const highlightWeight = (r: number, g: number, b: number): number =>
    1 + 14 * (Math.max(r, g, b) / 255) ** 8

/**
 * 円の範囲の平均でぼかす（玉ぼけ）。明るい画素ほど重く数え、光の点を丸く広げる。
 *
 * 円は行ごとに分け、行の累積和の差で合計を求める（円の中の全画素を毎回足さずに済む）。
 * 絵の外にはみ出した分は数えない。
 *
 * Input:
 * - `data`: 不透明な絵の RGBA の並び（この配列を書き換える）
 * - `width, height`: 絵の大きさ
 * - `radius`: 円の半径（px）
 */
export const blurWithDisc = (
    data: Uint8ClampedArray,
    width: number,
    height: number,
    radius: number,
): void => {
    // 行ごとの累積和（r, g, b, 重み）。各行の先頭に 0 を置く
    const stride = (width + 1) * 4
    const sums = new Float64Array(stride * height)
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const p = (y * width + x) * 4
            const s = y * stride + x * 4
            const r = data[p]!
            const g = data[p + 1]!
            const b = data[p + 2]!
            const weight = highlightWeight(r, g, b)
            sums[s + 4] = sums[s]! + r * weight
            sums[s + 5] = sums[s + 1]! + g * weight
            sums[s + 6] = sums[s + 2]! + b * weight
            sums[s + 7] = sums[s + 3]! + weight
        }
    }

    const reach = Math.floor(radius)
    const halfWidths = Array.from({ length: reach * 2 + 1 }, (_, i) =>
        Math.floor(Math.sqrt(radius * radius - (i - reach) ** 2)),
    )
    for (let y = 0; y < height; y++) {
        const top = Math.max(0, y - reach)
        const bottom = Math.min(height - 1, y + reach)
        for (let x = 0; x < width; x++) {
            let r = 0
            let g = 0
            let b = 0
            let weight = 0
            for (let row = top; row <= bottom; row++) {
                const half = halfWidths[row - y + reach]!
                const from = row * stride + Math.max(0, x - half) * 4
                const to = row * stride + Math.min(width, x + half + 1) * 4
                r += sums[to]! - sums[from]!
                g += sums[to + 1]! - sums[from + 1]!
                b += sums[to + 2]! - sums[from + 2]!
                weight += sums[to + 3]! - sums[from + 3]!
            }
            const p = (y * width + x) * 4
            data[p] = r / weight
            data[p + 1] = g / weight
            data[p + 2] = b / weight
        }
    }
}
