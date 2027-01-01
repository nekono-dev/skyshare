/**
 * 中身が横幅に収まるかを実測し、収まらない間だけ `data-fit="narrow"` を付ける。見え方は CSS で切り替える。
 *
 * - 必要な幅は文字の大きさ・言語・書体で変わるため、決まった画面幅では判定しない。
 * - 測る間は印を外し、広いときの並びで確かめる。
 */

/**
 * Input: `host` 印を付ける要素 / `row` 幅を測る要素（既定は `host`）
 * Output: 監視をやめる関数
 */
export const watchFit = (
    host: HTMLElement,
    row: HTMLElement = host,
): (() => void) => {
    const fit = () => {
        delete host.dataset.fit
        if (row.scrollWidth > row.clientWidth) host.dataset.fit = "narrow"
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
    void document.fonts?.ready.then(() => row.isConnected && fit())
    return () => {
        resize.disconnect()
        content.disconnect()
    }
}
