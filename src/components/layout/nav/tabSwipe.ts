/**
 * ホーム画面から起動したアプリ（PWA）で、左右に払って隣のタブへ移る。
 *
 * - ブラウザで開いているときは動かさない。ブラウザ自身の「戻る・進む」と混ざるため。
 * - 移るときはフッターのリンクを押したのと同じにする。書きかけがあるときの確認や、先に取ったページを使う
 *   処理がそのまま効く。
 * - 重ねて開いた画面・入力欄・スライダー・横に送れる部分・`data-no-tab-swipe` を付けた要素では動かさない。
 */
import { isStandaloneApp } from "@/lib/platform/standaloneApp"
import { footerNavItems, normalizePathname } from "./navItems"
import { swipeDirection } from "./swipeDirection"

/** 横に払う動きと決める移動量（px）。これより短い間は、縦に送る動きかもしれないので待つ */
const LOCK_PX = 10
/** OS が「戻る」の操作とみなす、画面の左端の幅（px） */
const EDGE_PX = 20

const EXCLUDED = [
    "input",
    "textarea",
    "select",
    "video",
    '[contenteditable="true"]',
    '[role="slider"]',
    '[role="listbox"]',
    "[data-no-tab-swipe]",
].join(",")

const canScrollSideways = (target: Element): boolean => {
    for (
        let element: Element | null = target;
        element;
        element = element.parentElement
    )
        if (
            element.scrollWidth > element.clientWidth + 1 &&
            /auto|scroll/.test(getComputedStyle(element).overflowX)
        )
            return true
    return false
}

const isSwipeable = (target: Element): boolean =>
    !target.closest(EXCLUDED) &&
    !document.querySelector("[data-overlay-content]") &&
    !canScrollSideways(target)

/** 今のタブの隣（右なら 1、左なら -1）へ移る。端のタブと、タブではないページでは何もしない */
const goToNeighbor = (offset: 1 | -1) => {
    const current = normalizePathname(location.pathname)
    const index = footerNavItems.findIndex(
        item => normalizePathname(item.href) === current,
    )
    const next = index < 0 ? undefined : footerNavItems[index + offset]
    if (!next) return
    document
        .querySelector<HTMLAnchorElement>(
            `[data-nav="footer"] [data-nav-key="${next.key}"]`,
        )
        ?.click()
}

const install = () => {
    let start: { x: number; y: number; time: number } | null = null
    let sideways = false

    document.addEventListener(
        "touchstart",
        event => {
            start = null
            sideways = false
            const target = event.target as Element
            if (event.touches.length !== 1 || !isSwipeable(target)) return
            const { clientX, clientY } = event.touches[0]
            start = { x: clientX, y: clientY, time: event.timeStamp }
            // 左端から払うと、iOS は 1 つ前のページへ戻る。隣のタブへの移動と二重にならないよう止める。
            // 押せるものの上では、押す操作が効かなくなるため止めない
            if (
                clientX <= EDGE_PX &&
                event.cancelable &&
                !target.closest("a, button, label, [role='button']")
            )
                event.preventDefault()
        },
        { passive: false },
    )
    document.addEventListener(
        "touchmove",
        event => {
            if (!start) return
            const dx = event.touches[0].clientX - start.x
            const dy = event.touches[0].clientY - start.y
            if (!sideways) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK_PX) return
                if (Math.abs(dx) < Math.abs(dy) * 1.5) {
                    start = null
                    return
                }
                sideways = true
            }
            // 払っている間に、縦にも動いてしまわないようにする
            if (event.cancelable) event.preventDefault()
        },
        { passive: false },
    )
    document.addEventListener("touchend", event => {
        if (!start || !sideways) return
        const { clientX, clientY } = event.changedTouches[0]
        const direction = swipeDirection({
            dx: clientX - start.x,
            dy: clientY - start.y,
            elapsedMs: event.timeStamp - start.time,
            width: window.innerWidth,
        })
        start = null
        if (direction !== 0) goToNeighbor(direction)
    })
    document.addEventListener("touchcancel", () => {
        start = null
    })
}

if (isStandaloneApp()) install()
