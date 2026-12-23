/** 旧方式の予約の、D1 に保管した本文の形。 */

/** 保管する投稿1件。画像は `images` 配列の番号で参照する。 */
export type StoredPost = {
    text?: string
    facets?: unknown
    langs?: string[]
    selfLabels?: string
    gate?: unknown
    ogMeta?: unknown
    imagesMeta?: unknown
    /** 画像の番号の配列 */
    images?: number[]
    /** リンクカードの画像の番号 */
    ogImage?: number
}

export type StoredPayload = {
    posts: StoredPost[]
    reply?: unknown
    createEntry?: boolean
    /** 代表画像の番号 */
    visual?: number
    heading?: string
    caption?: string
}
