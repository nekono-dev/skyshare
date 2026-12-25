// 作成した直後のX用ページを、Xが読み取れる状態になるまで待つ処理。
// v2 の src/lib/entry/warmOgpCache.ts と src/util/waitForImageLoad.ts から移植。
// 失敗しても投稿自体は完了しているため、例外は投げずに続行する。

const extractorApi = import.meta.env.PUBLIC_OGP_EXTRACTOR_API as string

/** X用ページをOGP抽出サービスに一度読ませ、最初のアクセスの遅れを避ける。 */
const warmOgpCache = async (url: string): Promise<void> => {
    try {
        const query = new URLSearchParams({ url })
        await fetch(`${extractorApi}/v1/extract?${query}`, {
            signal: AbortSignal.timeout(3000),
        })
    } catch {
        // 温められなくても、Xの読み取りが遅くなるだけで表示はできる
    }
}

/** 画像が配信されるまで、1秒ごとに最大15秒待つ。 */
const waitForImageLoad = async (url: string): Promise<void> => {
    const intervalMs = 1000
    const deadline = Date.now() + 15000
    const tryLoad = (): Promise<boolean> =>
        new Promise(resolve => {
            const image = new Image()
            image.onload = () => resolve(true)
            image.onerror = () => resolve(false)
            image.src = url
        })
    while (!(await tryLoad())) {
        if (Date.now() + intervalMs >= deadline) return
        await new Promise(resolve => setTimeout(resolve, intervalMs))
    }
}

export const prepareEntryPage = async ({
    url,
    visualUrl,
}: {
    url: string
    visualUrl?: string
}): Promise<void> => {
    await warmOgpCache(url)
    if (visualUrl) {
        await waitForImageLoad(visualUrl)
    }
}

export default prepareEntryPage
