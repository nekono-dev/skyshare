/**
 * iOS のホーム画面から起動したアプリ（PWA）で、別ウィンドウで開くページを Safari 本体に渡す。
 *
 * - iOS の PWA で `window.open` や `target="_blank"` を使うと、PWA の内側に重なった画面で開き、
 *   元の画面を操作できなくなることがある。URL の先頭を `x-safari-https:` に替えると Safari 本体で開く。
 * - `x-safari-https:` は Apple の公開資料に無い。使えなくなった場合は、このファイルだけを直す。
 */

/** Safari へ切り替わったと判断するまで待つ時間。iOS の応答の遅れを見込む */
const HANDOFF_TIMEOUT_MS = 2_000

/**
 * 別ウィンドウを Safari 本体に渡す必要がある環境（iOS 17 以降の PWA）かを判定する。
 *
 * - `navigator.standalone` は iOS / iPadOS の PWA でだけ true になる。Mac の Safari で追加した
 *   アプリを確実に除くため、タッチ操作の有無も見る。
 * - PWA の識別文字列には版が載らないことがあるため、iOS 17 で加わった `URL.canParse` の有無で見分ける。
 *   それより古い iOS では、これまでどおりの開き方を使う。
 */
export const shouldOpenInSafari = (win: Window = window): boolean => {
    const nav = win.navigator as Navigator & { standalone?: boolean }
    return (
        nav.standalone === true &&
        nav.maxTouchPoints > 0 &&
        typeof URL.canParse === "function"
    )
}

/**
 * URL を、Safari 本体で開くための URL に変える。
 *
 * Example:
 * - `"https://x.com/intent/tweet?text=a"` → `"x-safari-https://x.com/intent/tweet?text=a"`
 * - `"mailto:a@example.com"` → `null`（http・https 以外は対象外）
 */
export const toSafariUrl = (url: string): string | null =>
    /^https?:\/\//i.test(url) ? `x-safari-${url}` : null

/**
 * URL を Safari 本体で開き、切り替わったかを返す。
 *
 * - 開けたかどうかは iOS から通知されないため、一定時間内にこの画面が裏へ回ったかで判断する。
 *
 * Output: 切り替わったら true。対象外の URL、または画面が表に残ったままなら false
 */
export const openInSafari = (url: string): Promise<boolean> => {
    const safariUrl = toSafariUrl(url)
    if (safariUrl === null) return Promise.resolve(false)

    return new Promise(resolve => {
        const finish = (opened: boolean): void => {
            clearTimeout(timer)
            document.removeEventListener("visibilitychange", onHidden)
            resolve(opened)
        }
        const onHidden = (): void => {
            if (document.visibilityState === "hidden") finish(true)
        }
        const timer = setTimeout(() => finish(false), HANDOFF_TIMEOUT_MS)
        document.addEventListener("visibilitychange", onHidden)
        try {
            window.location.assign(safariUrl)
        } catch {
            finish(false)
        }
    })
}

/**
 * 別ウィンドウで開くリンク（`target="_blank"`）を、iOS の PWA では Safari 本体で開く。
 *
 * - リンクごとの対応漏れを防ぐため、文書全体で受ける。React の部品が伝播を止めても届くよう、
 *   伝播の最初の段階（capture）で受ける。
 * - ページ遷移（View Transitions）では文書が残るため、登録は最初の読み込みで 1 回だけでよい。
 */
export const installSafariLinks = (): void => {
    if (!shouldOpenInSafari()) return
    document.addEventListener(
        "click",
        event => {
            const anchor = (
                event.target as Element | null
            )?.closest?.<HTMLAnchorElement>('a[href][target="_blank"]')
            if (!anchor || anchor.hasAttribute("download")) return
            if (toSafariUrl(anchor.href) === null) return
            event.preventDefault()
            void openInSafari(anchor.href)
        },
        { capture: true },
    )
}
