/**
 * E2E の前に、主なページを一度ブラウザで開いておく（Playwright の globalSetup）。
 *
 * - Astro の開発サーバーは、ページと部品を最初に開かれたときに変換する。作業場所を作った直後は変換済みの
 *   ものが無く、最初の数件のテストだけが読み込みを待ちきれずに時間切れになるため、先に済ませる。
 * - ブラウザが読む部品も変換の対象のため、HTTP で取得するだけでは足りない。
 * - 準備だけが目的のため、開けなくてもテストは止めない（問題があれば、続くテストが失敗する）。
 */
import { chromium, type FullConfig } from "@playwright/test"

/** ログインせずに部品まで読み込めるページ。お試し表示（`?guest`）で、本番と同じ部品が読まれる */
const PAGES = [
    "/login/",
    "/?guest",
    "/post/?guest",
    "/entries/?guest",
    "/settings/?guest",
    "/feedback/?guest",
]

/** 1 ページあたりの待ち時間の上限（ミリ秒）。テスト 1 件の上限（30 秒）では足りないため長くする */
const PAGE_TIMEOUT_MS = 120_000

/** 主なページを順に開く。変換が競合して遅くなるため、同時には開かない。 */
const warmup = async (config: FullConfig): Promise<void> => {
    const { baseURL, ignoreHTTPSErrors } = config.projects[0].use
    const startedAt = Date.now()
    const browser = await chromium.launch()
    try {
        const page = await browser.newPage({ baseURL, ignoreHTTPSErrors })
        for (const path of PAGES) {
            try {
                await page.goto(path, {
                    waitUntil: "networkidle",
                    timeout: PAGE_TIMEOUT_MS,
                })
            } catch (error) {
                console.warn(
                    `E2E の準備: ${path} を開けませんでした（続行します）`,
                    error,
                )
            }
        }
    } finally {
        await browser.close()
    }
    const seconds = Math.round((Date.now() - startedAt) / 1000)
    console.log(
        `E2E の準備: ${PAGES.length} ページを開きました（${seconds} 秒）`,
    )
}

export default warmup
