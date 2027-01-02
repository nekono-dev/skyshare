/**
 * スマホで下側に開いた画面を、中身のどこからでも下に引いて閉じられるようにする。
 *
 * - 中身が一番上まで戻っているときだけ引ける。途中まで送っているときは中身が先に戻り、一番上に着いて
 *   からさらに引くと動き出す。指を離さずに続けられる。
 * - 投稿の本文は、欄の中を送っていなければ引ける。1 行の入力欄・スライダー・`data-no-sheet-drag` を
 *   付けた要素（画像をずらす枠など）からは引けない。
 * - 引いている間は、中身のスクロールと iOS の伸び縮みを止める（一緒に動くと二重に動いて見えるため）。
 */

/** 引き始めとみなす移動量（px）。これより短い動きは、押しただけとして扱う */
const START_PX = 8
/** この距離まで引いて離すと閉じる（px） */
const CLOSE_PX = 110
/** 短くても、この速さ（px/ms）で払うと閉じる */
const FLICK_SPEED = 0.5
const FLICK_MIN_PX = 30
/** 閉じる・戻る動きの長さ（ms） */
const SETTLE_MS = 180

const NOT_DRAGGABLE = [
    "[data-no-sheet-drag]",
    "textarea",
    'input:not([type="checkbox"]):not([type="radio"]):not([type="button"])',
].join(",")

/** `target` から `sheet` までの間に、途中まで送られている要素があるか。 */
const isScrolled = (target: Element, sheet: HTMLElement): boolean => {
    let element: Element | null = target
    while (element) {
        if (element.scrollTop > 0) return true
        if (element === sheet) return false
        element = element.parentElement
    }
    return false
}

/** `target` から `sheet` までの間に、中を送れる要素があるか。 */
const isScrollable = (target: Element, sheet: HTMLElement): boolean => {
    let element: Element | null = target
    while (element) {
        if (
            element.scrollHeight > element.clientHeight + 1 &&
            /auto|scroll/.test(getComputedStyle(element).overflowY)
        )
            return true
        if (element === sheet) return false
        element = element.parentElement
    }
    return false
}

/**
 * 離したときに閉じるかを決める。
 *
 * 例:
 * - `(120, 600)` → true（十分に引いた）
 * - `(40, 60)` → true（短いが、速く払った）
 * - `(40, 400)` → false
 */
export const shouldClose = (distancePx: number, elapsedMs: number): boolean =>
    distancePx > CLOSE_PX ||
    (distancePx > FLICK_MIN_PX &&
        distancePx / Math.max(elapsedMs, 1) > FLICK_SPEED)

/**
 * 引いて閉じる操作を付ける。
 *
 * Input:
 * - `sheet`: 動かす要素（スクロールする要素を兼ねてよい）
 * - `onClose`: 閉じる動きが終わったとき。呼び出し側が閉じなければ、元の位置に戻す
 * - `onRelease`: 閉じると決まって、指を離したとき。iOS がキーボードを出せるのは、この操作の中だけ
 *
 * Output: 操作を外す関数
 */
export const attachSheetDrag = (
    sheet: HTMLElement,
    onClose: () => void,
    onRelease: () => void = () => {},
): (() => void) => {
    let start: { x: number; y: number; time: number } | null = null
    let distance = 0
    let dragging = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const settle = (transform: string) => {
        const still = window.matchMedia(
            "(prefers-reduced-motion: reduce)",
        ).matches
        sheet.style.transition = still
            ? "none"
            : `transform ${SETTLE_MS}ms ease`
        sheet.style.transform = transform
    }

    const onStart = (event: TouchEvent) => {
        start = null
        dragging = false
        distance = 0
        const target = event.target as Element
        if (event.touches.length !== 1 || target.closest(NOT_DRAGGABLE)) return
        const { clientX, clientY } = event.touches[0]
        start = { x: clientX, y: clientY, time: event.timeStamp }
    }

    const onMove = (event: TouchEvent) => {
        if (!start) return
        const { clientX, clientY } = event.touches[0]
        if (!dragging) {
            const dy = clientY - start.y
            // 上へ送る動きと、中身が戻りきるまでの動きは、引いた距離に数えない
            if (dy < 0 || isScrolled(event.target as Element, sheet)) {
                // 送る中身が無いのに動かすと、iOS では後ろの画面ごと動いてしまう
                if (
                    event.cancelable &&
                    !isScrollable(event.target as Element, sheet)
                )
                    event.preventDefault()
                start = { x: clientX, y: clientY, time: event.timeStamp }
                return
            }
            if (Math.abs(clientX - start.x) > Math.max(dy, START_PX)) {
                start = null
                return
            }
            if (dy < START_PX) return
            dragging = true
            start = { x: clientX, y: clientY, time: event.timeStamp }
            sheet.style.transition = "none"
        }
        if (event.cancelable) event.preventDefault()
        distance = Math.max(0, clientY - start.y)
        sheet.style.transform = `translateY(${distance}px)`
    }

    const onEnd = (event: TouchEvent) => {
        if (!start || !dragging) return
        const close =
            event.type === "touchend" &&
            shouldClose(distance, event.timeStamp - start.time)
        start = null
        dragging = false
        if (!close) {
            settle("")
            return
        }
        settle("translateY(100%)")
        onRelease()
        timer = setTimeout(() => {
            onClose()
            // 閉じなかった（確認を出したなど）ときに、隠れたままにしない
            timer = setTimeout(() => settle(""), 0)
        }, SETTLE_MS)
    }

    // 標準のスクロールを止めるため、touchmove だけは passive にしない
    sheet.addEventListener("touchstart", onStart, { passive: true })
    sheet.addEventListener("touchmove", onMove, { passive: false })
    sheet.addEventListener("touchend", onEnd)
    sheet.addEventListener("touchcancel", onEnd)
    return () => {
        clearTimeout(timer)
        sheet.removeEventListener("touchstart", onStart)
        sheet.removeEventListener("touchmove", onMove)
        sheet.removeEventListener("touchend", onEnd)
        sheet.removeEventListener("touchcancel", onEnd)
    }
}
