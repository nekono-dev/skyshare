/**
 * 中身が横幅に収まるかを実測し、`data-fit` に `wide` か `narrow` を付ける。見え方は CSS で切り替える。
 *
 * - 必要な幅は文字の大きさ・言語・書体で変わるため、決まった画面幅では判定しない。
 * - 測る間は `wide` にし、広いときの並びで確かめる。
 */

/**
 * Input: `host` 印を付ける要素 / `row` 幅を測る要素 / `minWidth` これより狭ければ測らずに `narrow`
 * Output: 監視をやめる関数
 */
export const watchFit = (
    host: HTMLElement,
    row: HTMLElement,
    minWidth = 0,
): (() => void) => {
    const fit = () => {
        host.dataset.fit = "wide"
        if (row.clientWidth < minWidth || row.scrollWidth > row.clientWidth)
            host.dataset.fit = "narrow"
    }
    fit()
    const resize = new ResizeObserver(fit)
    resize.observe(row)
    const content = new MutationObserver(fit)
    content.observe(row, {
        childList: true,
        characterData: true,
        subtree: true,
    })
    // `narrow` で `row` を隠す使い方では、広がっても `row` の大きさが変わらない
    window.addEventListener("resize", fit)
    void document.fonts?.ready.then(() => row.isConnected && fit())
    return () => {
        resize.disconnect()
        window.removeEventListener("resize", fit)
        content.disconnect()
    }
}
