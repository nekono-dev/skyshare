/**
 * ホーム画面に追加したアプリ（PWA）として起動しているかの判定。
 */

/**
 * Output: `display-mode` が standalone・fullscreen・minimal-ui のいずれかか、iOS の
 * `navigator.standalone` が true なら true
 */
export const isStandaloneApp = (win: Window = window): boolean => {
    const modes = ["standalone", "fullscreen", "minimal-ui"]
    const byMedia = modes.some(
        mode =>
            typeof win.matchMedia === "function" &&
            win.matchMedia(`(display-mode: ${mode})`).matches,
    )
    const nav = win.navigator as Navigator & { standalone?: boolean }
    return byMedia || nav.standalone === true
}
