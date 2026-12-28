/**
 * 要素を、キーボードを除いた「実際に見えている範囲」に合わせる。
 *
 * iOS は、キーボードを出しても画面の大きさ（`dvh`）を変えず、上に重ねる。そのため CSS だけでは
 * 下の方がキーボードに隠れる。見えている範囲は `visualViewport` で得て、CSS の変数で渡す。
 */

/** キーボードが動き終わるまでに測り直す時刻（ms） */
const SETTLE_MS = [100, 300, 600, 1000]

/**
 * Input: `element` は大きさを合わせる要素。`--visible-top` と `--visible-height` を受け取る
 *
 * Output: 合わせるのをやめる関数。`visualViewport` がなければ何もせず、CSS の既定値に任せる
 */
export const attachVisibleArea = (element: HTMLElement): (() => void) => {
    const viewport = window.visualViewport
    if (!viewport) return () => {}

    const update = () => {
        // 指で拡大しているときは、拡大した一部分に縮めず、そのまま見せる
        if (viewport.scale > 1.01) return
        element.style.setProperty("--visible-top", `${viewport.offsetTop}px`)
        element.style.setProperty("--visible-height", `${viewport.height}px`)
    }
    // iOS は、キーボードの出入りの途中の大きさで通知を終えることがある。動き終わる頃まで何度か測り直す
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const updateUntilSettled = () => {
        update()
        for (const ms of SETTLE_MS) {
            const timer = setTimeout(() => {
                timers.delete(timer)
                update()
            }, ms)
            timers.add(timer)
        }
    }
    updateUntilSettled()
    viewport.addEventListener("resize", update)
    viewport.addEventListener("scroll", update)
    element.addEventListener("focusin", updateUntilSettled)
    element.addEventListener("focusout", updateUntilSettled)
    return () => {
        timers.forEach(clearTimeout)
        viewport.removeEventListener("resize", update)
        viewport.removeEventListener("scroll", update)
        element.removeEventListener("focusin", updateUntilSettled)
        element.removeEventListener("focusout", updateUntilSettled)
        element.style.removeProperty("--visible-top")
        element.style.removeProperty("--visible-height")
    }
}
