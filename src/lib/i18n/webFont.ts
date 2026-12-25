/**
 * Web フォントの一覧（スタイルシート）を、表示言語が決まってから画面に適用する。
 *
 * - Baselayout は一覧を `media="print"` で読み込み、最初の描画を待たせない。
 * - ブラウザは画面に出ている文字の分だけフォントを取得する。サーバーは既定言語（日本語）で
 *   描画するため、翻訳の前に適用すると、英語の表示でも日本語のフォントを取得してしまう。
 */
import { DEFAULT_LOCALE } from "./locale"
import { getLocale } from "./store"

/** 一覧の `<link>` に付ける印（Baselayout と揃える） */
const LINK_SELECTOR = "link[data-web-font]"
/** React の部品の起動に失敗しても、この時間が過ぎたら適用する */
const TRANSLATION_TIMEOUT_MS = 5_000

/** 一覧の読み込みが済んでいればすぐに、まだなら済んでから、画面に適用する。 */
const applyStylesheet = (): void => {
    const link = document.querySelector<HTMLLinkElement>(LINK_SELECTOR)
    if (link === null) return
    const apply = (): void => {
        link.media = "all"
    }
    if (link.sheet) apply()
    else link.addEventListener("load", apply, { once: true })
}

/**
 * React の部品がすべて起動し、翻訳後の文言を描き終えるまで待つ。
 * 起動前の部品には Astro が `ssr` 属性を付けている。
 */
const waitForTranslatedIslands = (): Promise<void> =>
    new Promise(resolve => {
        const finish = (): void => {
            document.removeEventListener("astro:hydrate", check, true)
            clearTimeout(timer)
            resolve()
        }
        const check = (): void => {
            if (document.querySelector("astro-island[ssr]")) return
            document.removeEventListener("astro:hydrate", check, true)
            // 起動の通知は React の描画より先に届くため、手が空くまで待つ（Safari には requestIdleCallback が無い）
            if ("requestIdleCallback" in window) requestIdleCallback(finish)
            else setTimeout(finish, 200)
        }
        const timer = setTimeout(finish, TRANSLATION_TIMEOUT_MS)
        // このイベントは親へ伝わらないため、捕捉の段階で受ける
        document.addEventListener("astro:hydrate", check, true)
        check()
    })

/** 既定言語ならすぐに、それ以外は翻訳が終わってから、Web フォントを適用する。 */
export const activateWebFont = async (): Promise<void> => {
    if (getLocale() !== DEFAULT_LOCALE) await waitForTranslatedIslands()
    applyStylesheet()
}
