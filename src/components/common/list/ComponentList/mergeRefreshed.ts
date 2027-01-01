/**
 * 取り直した先頭の項目を、読み込み済みの一覧の上に重ねる。
 */

/** 読み込み済みの一覧につながったとみなすために見る、先頭の件数 */
const HEAD_COUNT = 10

/**
 * 一覧の先頭を新しくし、下へ読み込んだ分は残す。
 *
 * - 取り直した範囲にあるはずなのに消えている項目（ほかのアプリで削除したものなど）は除く。
 * - 古いスレッドに返信が付いて上へ移ったときは、間の項目まで消さないよう除かない。
 *
 * Input:
 * - `fetched`: 取り直した先頭の項目（新しい順）
 * - `current`: 読み込み済みの一覧
 * - `keyOf`: 同じ項目かを見分ける値
 *
 * Output: 重ねた一覧。取り直した分が読み込み済みの一覧に届いていなければ（間が抜けるため）null
 *
 * 例: `[新, a, b]` と `[a, b, c]` → `[新, a, b, c]`
 */
export const mergeRefreshed = <TItem>(
    fetched: TItem[],
    current: TItem[],
    keyOf: (item: TItem) => string,
): TItem[] | null => {
    const fetchedKeys = new Set(fetched.map(keyOf))
    const isFetched = (item: TItem) => fetchedKeys.has(keyOf(item))
    if (!current.slice(0, HEAD_COUNT).some(isFetched)) return null

    const positions = new Map(current.map((item, i) => [keyOf(item), i]))
    const lastKnown = fetched.findLast(item => positions.has(keyOf(item)))!
    const end = positions.get(keyOf(lastKnown))! + 1
    const covered = current.slice(0, end)
    const gone = covered.filter(item => !isFetched(item))
    const rest = current.slice(end).filter(item => !isFetched(item))
    return gone.length > covered.length - gone.length
        ? [...fetched, ...gone, ...rest]
        : [...fetched, ...rest]
}
