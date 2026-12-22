/**
 * ダイアログを閉じた直後だけ、iOS 26 以降の Safari へステータスバーの色（ページの背景色）を渡す。
 *
 * - Safari は画面上端の固定要素の background-color をステータスバーに使い、色の決まる要素が無いと直前の色を残す。
 *   そのため、閉じたあとにダイアログの背景の灰色が残ることがある。
 * - 開いている間はステータスバーも暗くしたいので帯を置かず、閉じたあとに短時間だけ置いて外す。
 */

/** 帯を置いておく時間。Safari が色を読み直すのに足りる長さにする */
export const STATUS_BAR_TINT_MS = 600

let strip: HTMLElement | null = null
let timer: ReturnType<typeof setTimeout> | undefined

/** 帯が残っていれば外す（ダイアログを開くときにも呼び、背景より先に読まれないようにする） */
export const clearStatusBarTint = () => {
    clearTimeout(timer)
    strip?.remove()
    strip = null
}

/** 帯を置き、`STATUS_BAR_TINT_MS` 後に外す */
export const flashStatusBarTint = () => {
    clearStatusBarTint()
    strip = document.createElement("div")
    strip.setAttribute("aria-hidden", "true")
    strip.dataset.testid = "status-bar-tint"
    // Safari は高さ 10px 以下・幅が画面の 90% 未満・ほぼ透明の要素を色の判定から外すため、12px の全幅にする。
    // Safari が見るのは background-color の値なので、background-clip: text（文字は無い）で画面には何も描かない。
    strip.style.cssText =
        "position:fixed;top:0;left:0;right:0;height:12px;z-index:55;pointer-events:none;" +
        "background-color:var(--color-bg);-webkit-background-clip:text;background-clip:text"
    document.body.appendChild(strip)
    timer = setTimeout(clearStatusBarTint, STATUS_BAR_TINT_MS)
}
