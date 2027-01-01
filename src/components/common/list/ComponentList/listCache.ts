/**
 * 読み込んだ一覧を、アプリを開いている間だけ覚えておく。ページを移って戻っても、読み込み直さずに出すために使う。
 *
 * - メモリだけに置くため、アプリやページを開き直すと消え、最初から読み込む。
 * - 別の画面での投稿・削除などは、ここを直接直すか、次に開いたときに先頭を取り直すよう印を付けて反映する。
 */

/** 覚えておく一覧の名前 */
export type ListCacheKey = "timeline" | "entries"

export type CachedList<TItem> = {
    items: TItem[]
    cursor?: string
}

const caches = new Map<ListCacheKey, CachedList<unknown>>()
const staleKeys = new Set<ListCacheKey>()

export const readListCache = <TItem>(
    key: ListCacheKey,
): CachedList<TItem> | undefined =>
    caches.get(key) as CachedList<TItem> | undefined

export const writeListCache = <TItem>(
    key: ListCacheKey,
    list: CachedList<TItem>,
): void => void caches.set(key, list)

/** 覚えている一覧の中身を直す。まだ読み込んでいなければ何もしない */
export const patchListCache = <TItem>(
    key: ListCacheKey,
    update: (list: CachedList<TItem>) => TItem[],
): void => {
    const list = readListCache<TItem>(key)
    if (list) caches.set(key, { ...list, items: update(list) })
}

/** 投稿した後など、次に開いたときに先頭を取り直すよう印を付ける */
export const markListsStale = (): void => {
    for (const key of caches.keys()) staleKeys.add(key)
}

/** 印が付いていれば外し、付いていたかを返す */
export const takeListStale = (key: ListCacheKey): boolean =>
    staleKeys.delete(key)

/** すべて忘れる。使用中のアカウントが変わるときに呼ぶ */
export const clearListCaches = (): void => {
    caches.clear()
    staleKeys.clear()
}
