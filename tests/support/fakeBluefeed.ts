/**
 * 実物で確かめた bluefeed の応答を、メモリ上の状態で再現する。
 * API テストと E2E の偽 Bluesky の両方から使う。
 */
export type FakeBluefeed = {
    readonly feeds: { rkey: string; name: string; posts: string[] }[]
    /** 名前ごとに、次の何回かで返す失敗 */
    readonly failures: Record<
        string,
        { status: number; error: string; times: number }
    >
}

export const createFakeBluefeed = (): FakeBluefeed => ({
    feeds: [
        "風景の絵",
        "キャラクター",
        "制作の記録",
        "漫画",
        "スケッチ",
        "水彩",
    ].map((name, index) => ({ rkey: `feed${index}`, name, posts: [] })),
    failures: {},
})

/** 1 回の呼び出しに答え、状態を変える。`lxm` は API の名前、`exists` は投稿があるか */
export const replyBluefeed = (
    fake: FakeBluefeed,
    lxm: string,
    authorization: string,
    text: string,
    exists: (uri: string) => boolean,
): { status: number; body: unknown } => {
    if (authorization !== `Bearer proof did:web:www.bluefeed.app ${lxm}`)
        return { status: 401, body: { error: "AuthenticationRequired" } }
    const failure = fake.failures[lxm]
    if (failure && failure.times-- > 0)
        return { status: failure.status, body: { error: failure.error } }
    if (lxm === "app.bluefeed.feed.listFeeds") {
        const at = new Date(0).toISOString()
        return {
            status: 200,
            body: {
                feeds: fake.feeds.map(({ rkey, name }) => ({
                    rkey,
                    name,
                    createdAt: at,
                    updatedAt: at,
                })),
            },
        }
    }
    const { rkey, postURIs } = JSON.parse(text) as {
        rkey: string
        postURIs: string[]
    }
    const feed = fake.feeds.find(item => item.rkey === rkey)
    if (!feed) return { status: 404, body: { error: "FeedNotFound" } }
    const found = postURIs.filter(exists)
    if (found.length === 0)
        return { status: 404, body: { error: "PostsNotFound" } }
    const added = found.filter(uri => !feed.posts.includes(uri))
    feed.posts.unshift(...added)
    return {
        status: 200,
        body: {
            added,
            duplicates: found.filter(uri => !added.includes(uri)),
            notFound: postURIs.filter(uri => !found.includes(uri)),
        },
    }
}
