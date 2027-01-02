/**
 * 要素を、キーボードを除いた「実際に見えている範囲」に合わせ、キーボードが出ているかも伝える。
 *
 * - iOS は、キーボードを出しても画面の大きさ（`dvh`）を変えず、上に重ねる。見えている範囲は
 *   `visualViewport` で得て、CSS の変数で渡す。
 * - iOS は、キーボードが動き終わるまで新しい大きさを知らせず、その間にカーソルが見えるよう画面を押し上げる。
 *   押し上げてから戻る動きを避けるため、前に測った高さを覚えておき、入力欄に移った時点で先に合わせる。
 */

/** キーボードが動き終わるまでに測り直す時刻（ms） */
const SETTLE_MS = [100, 300, 600, 1000]
/** 見えている高さが画面のこの割合より低ければ、キーボードが出ているとみなす */
const KEYBOARD_RATIO = 0.65
/** 先に合わせた後、キーボードが出てこなければ（外付けのキーボードなど）測った大きさに戻すまでの時間（ms） */
const EXPECT_MS = 900
/** キーボードが出たときの見えている高さの保存先 */
const STORAGE_KEY = "keyboardVisibleHeight"

const EDITABLE =
    'textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="file"])'

const isEditable = (target: EventTarget | null): boolean =>
    target instanceof Element && target.matches(EDITABLE)

/** 画面の向きが変わると高さも変わるため、幅とともに保存する */
const readRememberedHeight = (): number | null => {
    try {
        const [width, height] = (
            window.localStorage.getItem(STORAGE_KEY) ?? ""
        ).split(":")
        return Number(width) === window.innerWidth && Number(height) > 0
            ? Number(height)
            : null
    } catch {
        return null
    }
}

const rememberHeight = (height: number): void => {
    try {
        window.localStorage.setItem(
            STORAGE_KEY,
            `${window.innerWidth}:${Math.round(height)}`,
        )
    } catch {
        // 保存できなければ、次もキーボードが動き終わってから合わせる
    }
}

/** 大きさを合わせている要素ごとの、今の高さで止める関数 */
const holders = new Set<() => () => void>()

/**
 * キーボードが閉じても下がらないよう、今の高さで止める。入力中に、別の画面を重ねて開くときに使う。
 *
 * Output: 止めるのをやめる関数
 */
export const holdVisibleArea = (): (() => void) => {
    const releases = [...holders].map(hold => hold())
    return () => releases.forEach(release => release())
}

/**
 * Input: `element` は大きさを合わせる要素。`--visible-top`・`--visible-height` と、キーボードが出ている間だけ
 *   `data-keyboard-open` を受け取る
 *
 * Output: 合わせるのをやめる関数。`visualViewport` がなければ何もせず、CSS の既定値に任せる
 */
export const attachVisibleArea = (element: HTMLElement): (() => void) => {
    const viewport = window.visualViewport
    if (!viewport) return () => {}

    /** キーボードが出てくるのを見越して合わせている間か。この間は、動く前の大きさで上書きしない */
    let expecting = false
    let expectTimer: ReturnType<typeof setTimeout> | undefined
    /** キーボードが閉じる途中か。途中で合わせると 2 段に動くため、閉じきるまで今のまま待つ */
    let closing = false
    /**
     * ファイルを選ぶ画面や、重ねた画面を開いている間、保ち続ける高さ。開いていなければ null。
     * iOS の選択肢は押した位置に出るため、キーボードが閉じても要素を下げず、ボタンと離れないようにする
     */
    let heldHeight: number | null = null

    const apply = (top: number, height: number, keyboardOpen: boolean) => {
        element.style.setProperty("--visible-top", `${top}px`)
        element.style.setProperty("--visible-height", `${height}px`)
        element.toggleAttribute("data-keyboard-open", keyboardOpen)
    }

    const update = () => {
        // 指で拡大しているときは、拡大した一部分に縮めず、そのまま見せる
        if (viewport.scale > 1.01) return
        if (heldHeight !== null) {
            // キーボードが閉じて画面の押し上げが戻っても、見た目の位置を変えない
            apply(viewport.offsetTop, heldHeight, true)
            return
        }
        const isNarrow = viewport.height < window.screen.height * KEYBOARD_RATIO
        const keyboardOpen = isNarrow && isEditable(document.activeElement)
        if (expecting && !keyboardOpen) return
        if (closing && isNarrow && !keyboardOpen) return
        closing = false
        if (keyboardOpen) {
            expecting = false
            rememberHeight(viewport.height)
        }
        apply(viewport.offsetTop, viewport.height, keyboardOpen)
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

    /**
     * 画面の押し上げが戻る動きに、毎フレーム合わせる。iOS は、キーボードより下の入力欄を見せるために画面全体を
     * 押し上げ、閉じると戻す。通知は動き終わってから届くため、待つと一度下がって見える
     */
    let followFrame = 0
    const followOffset = () => {
        cancelAnimationFrame(followFrame)
        if (viewport.offsetTop === 0) return
        const until = performance.now() + EXPECT_MS
        const step = () => {
            update()
            if (viewport.offsetTop > 0 && performance.now() < until)
                followFrame = requestAnimationFrame(step)
        }
        followFrame = requestAnimationFrame(step)
    }

    /** キーボードが出る前に、その上へ収めておく。入力欄が隠れなければ、iOS は画面を押し上げない */
    const expectKeyboard = () => {
        closing = false
        // 止めていた高さがあれば、キーボードが出た後も同じ高さになる
        const held = heldHeight
        heldHeight = null
        const height = held ?? readRememberedHeight()
        if (
            height !== null &&
            height < viewport.height &&
            viewport.scale <= 1.01 &&
            (held !== null || window.matchMedia("(pointer: coarse)").matches)
        ) {
            expecting = true
            apply(viewport.offsetTop, height, true)
            clearTimeout(expectTimer)
            expectTimer = setTimeout(() => {
                expecting = false
                update()
            }, EXPECT_MS)
        }
        updateUntilSettled()
    }
    const handleFocusIn = (event: FocusEvent) => {
        // ボタンなどへ移ったときは、キーボードが閉じきるまで動かさない（押そうとした位置からずれるため）
        if (isEditable(event.target)) expectKeyboard()
    }
    const handleFocusOut = () => {
        expecting = false
        clearTimeout(expectTimer)
        closing = true
        updateUntilSettled()
        followOffset()
        // 画面の高さがもともと低いときは閉じたと分からないため、待つのをやめて測った大きさに合わせる
        const timer = setTimeout(() => {
            timers.delete(timer)
            closing = false
            update()
        }, EXPECT_MS)
        timers.add(timer)
    }
    const release = () => {
        if (heldHeight === null) return
        heldHeight = null
        closing = false
        updateUntilSettled()
    }
    const handleClick = ({ target }: MouseEvent) => {
        if (!(
            target instanceof Element && target.matches('input[type="file"]')
        )) {
            // 取り消しを知らせないブラウザでも、次に何かを押せば元に戻す
            release()
            return
        }
        hold()
    }
    const hold = (): (() => void) => {
        if (element.hasAttribute("data-keyboard-open"))
            heldHeight = parseFloat(
                element.style.getPropertyValue("--visible-height"),
            )
        return release
    }

    holders.add(hold)
    const active = document.activeElement
    // 開いたときに、中の入力欄がもうフォーカスされていることがある（新規投稿の本文）
    if (isEditable(active) && element.contains(active)) expectKeyboard()
    else updateUntilSettled()
    viewport.addEventListener("resize", update)
    viewport.addEventListener("scroll", update)
    element.addEventListener("focusin", handleFocusIn)
    element.addEventListener("focusout", handleFocusOut)
    // 押した操作が高さを止めることがあるため、それより先に、前の固定を解く
    element.addEventListener("click", handleClick, true)
    element.addEventListener("change", release)
    element.addEventListener("cancel", release)
    return () => {
        holders.delete(hold)
        timers.forEach(clearTimeout)
        clearTimeout(expectTimer)
        cancelAnimationFrame(followFrame)
        viewport.removeEventListener("resize", update)
        viewport.removeEventListener("scroll", update)
        element.removeEventListener("focusin", handleFocusIn)
        element.removeEventListener("focusout", handleFocusOut)
        element.removeEventListener("click", handleClick, true)
        element.removeEventListener("change", release)
        element.removeEventListener("cancel", release)
        element.style.removeProperty("--visible-top")
        element.style.removeProperty("--visible-height")
        element.removeAttribute("data-keyboard-open")
    }
}
