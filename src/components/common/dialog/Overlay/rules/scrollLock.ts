/**
 * 入れ子のオーバーレイ間で body のスクロールロックを共有する。
 *
 * - 最初の要求で位置と body のスタイルを保存し、最後の解放で復元する。
 * - ロック中に再取得した `window.scrollY` は 0 になるため、内側の要求では保存位置を更新しない。
 * - 最後の解放は「すべてのダイアログが閉じた」時点なので、ステータスバーの色の戻しもここで行う。
 */
import { clearStatusBarTint, flashStatusBarTint } from "./statusBarTint"

let lockCount = 0
let savedScrollY = 0
let savedBodyStyle: {
    position: string
    top: string
    left: string
    right: string
    width: string
} | null = null

/** キーボードが動き終わるまでに測り直す時刻（ms） */
const SETTLE_MS = [100, 300, 600, 1000]
let stopFollowing: (() => void) | null = null

/**
 * 画面が押し上げられた分だけ、固定した body を下げる。やめる関数を返す。
 * iOS はキーボードを出すと、固定した背面も画面ごと押し上げるため、そのままでは背面が上下に動いて見える。
 */
const followVisualOffset = (): (() => void) => {
    const viewport = window.visualViewport
    if (!viewport) return () => {}
    const update = () => {
        // 指で拡大しているときのずれは、利用者が見ている場所なので打ち消さない
        const offset = viewport.scale > 1.01 ? 0 : viewport.offsetTop
        document.body.style.top = `${offset - savedScrollY}px`
    }
    const timers = new Set<ReturnType<typeof setTimeout>>()
    // iOS は、キーボードの出入りの途中で通知を終えることがある
    const updateUntilSettled = () => {
        for (const ms of SETTLE_MS) {
            const timer = setTimeout(() => {
                timers.delete(timer)
                update()
            }, ms)
            timers.add(timer)
        }
    }
    viewport.addEventListener("scroll", update)
    viewport.addEventListener("resize", update)
    document.addEventListener("focusin", updateUntilSettled)
    document.addEventListener("focusout", updateUntilSettled)
    return () => {
        timers.forEach(clearTimeout)
        viewport.removeEventListener("scroll", update)
        viewport.removeEventListener("resize", update)
        document.removeEventListener("focusin", updateUntilSettled)
        document.removeEventListener("focusout", updateUntilSettled)
    }
}

/**
 * スクロールロックを1件要求する。
 *
 * Output:
 * - なし（最初の要求時のみ現在のスクロール位置を保存し、body を固定する）
 */
export const acquireScrollLock = () => {
    if (typeof document === "undefined") return

    lockCount += 1
    if (lockCount > 1) return

    clearStatusBarTint()

    savedScrollY = window.scrollY
    savedBodyStyle = {
        position: document.body.style.position,
        top: document.body.style.top,
        left: document.body.style.left,
        right: document.body.style.right,
        width: document.body.style.width,
    }
    document.body.style.position = "fixed"
    document.body.style.top = `-${savedScrollY}px`
    document.body.style.left = "0"
    document.body.style.right = "0"
    document.body.style.width = "100%"
    stopFollowing = followVisualOffset()
}

/**
 * スクロールロックの要求を1件解除する。
 *
 * Output:
 * - なし（最後の要求が解除されたときのみ body を復元し、保存位置へスクロールし直す）
 */
export const releaseScrollLock = () => {
    if (typeof document === "undefined") return

    // 要求が無いまま解放されたときは何もしない
    if (lockCount === 0) return
    lockCount -= 1
    if (lockCount > 0) return

    stopFollowing?.()
    stopFollowing = null
    if (savedBodyStyle) {
        document.body.style.position = savedBodyStyle.position
        document.body.style.top = savedBodyStyle.top
        document.body.style.left = savedBodyStyle.left
        document.body.style.right = savedBodyStyle.right
        document.body.style.width = savedBodyStyle.width
        savedBodyStyle = null
    }
    window.scrollTo(0, savedScrollY)
    flashStatusBarTint()
}
