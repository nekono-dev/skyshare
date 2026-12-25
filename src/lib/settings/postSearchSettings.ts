/**
 * 投稿検索の範囲（直近だけ・全件）の選択を保持する。
 *
 * - SSR や localStorage の利用不可時、または不正な値のときは「直近だけ」を使う。
 */

/** `recent` は直近の投稿から区切って、`all` は最後の投稿まで続けて検索する */
export type PostSearchRange = "recent" | "all"

const POST_SEARCH_RANGE_KEY = "postSearchRange"

/** 保存済みの検索範囲を読み取る。未設定・不正・失敗時は `recent`。 */
export const readPostSearchRange = (): PostSearchRange => {
    if (typeof window === "undefined") return "recent"
    try {
        return window.localStorage.getItem(POST_SEARCH_RANGE_KEY) === "all"
            ? "all"
            : "recent"
    } catch {
        return "recent"
    }
}

/** 検索範囲を保存する。保存に失敗しても、画面の動作を優先して何もしない。 */
export const writePostSearchRange = (value: PostSearchRange): void => {
    if (typeof window === "undefined") return
    try {
        window.localStorage.setItem(POST_SEARCH_RANGE_KEY, value)
    } catch {
        // 保存できなくても検索はできる
    }
}
