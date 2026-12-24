/**
 * 自分の投稿の本文を、保管元の PDS からブラウザで直接、新しい順に読む。
 *
 * - `com.atproto.repo.listRecords` は認証不要の公開 API で、Skyshare のサーバーを経由しない。
 * - 投稿一覧に出ない「他の人のスレッドへの返信」は、件数だけを数えて捨てる。
 */
import { extractRepoDidFromAtUri } from "@/lib/atproto/threadChain"
import { parseAtUri } from "@/lib/atproto/atUri"
import { normalizeForSearch } from "./matchText"

const POST_COLLECTION = "app.bsky.feed.post"
/** `listRecords` が1回で返せる最大件数 */
const PAGE_SIZE = 100

/** 1回の検索で確認する、検索対象の投稿の件数 */
export const SEARCH_STEP_POSTS = 500
/**
 * 1回の検索で読み込む投稿の上限。
 * 他の人への返信が大半のアカウントで、検索対象が `SEARCH_STEP_POSTS` 件に届くまで読み続けるのを防ぐ。
 */
export const SEARCH_STEP_MAX_READ = 2000

/** 検索対象の投稿 */
export type SearchablePost = {
    /** 投稿が属するスレッドの起点の rkey（単独の投稿は自分自身） */
    rootRkey: string
    /** `normalizeForSearch` で変換した本文 */
    normalizedText: string
}

/** ここまでに読んだ範囲 */
export type ReadProgress = {
    posts: SearchablePost[]
    /** 検索対象外も含めて読み込んだ件数 */
    readCount: number
    /** 読んだ中で最も古い投稿の日時（ISO 文字列） */
    oldestCreatedAt?: string
    cursor?: string
    /** 最後の投稿まで読み終えたか */
    exhausted: boolean
}

export const EMPTY_PROGRESS: ReadProgress = {
    posts: [],
    readCount: 0,
    exhausted: false,
}

/** 読み込みを止める件数。どちらかに達したら止める */
export type ReadGoal = { searchable: number; read: number }

export const READ_ALL: ReadGoal = { searchable: Infinity, read: Infinity }

/** 読み終えた範囲から、さらに1回分を読むときの目標を返す。 */
export const nextGoal = (progress: ReadProgress): ReadGoal => ({
    searchable: progress.posts.length + SEARCH_STEP_POSTS,
    read: progress.readCount + SEARCH_STEP_MAX_READ,
})

/** 読み込みを止めてよいか（目標に達した、または最後まで読んだ）を返す。 */
export const isGoalReached = (
    progress: ReadProgress,
    goal: ReadGoal,
): boolean =>
    progress.exhausted ||
    progress.posts.length >= goal.searchable ||
    progress.readCount >= goal.read

type RawPostRecord = {
    uri?: unknown
    value?: {
        text?: unknown
        createdAt?: unknown
        reply?: { root?: { uri?: unknown } }
    }
}

/**
 * レコードを検索対象の投稿へ変換する。
 *
 * Output:
 * - 他の人のスレッドへの返信、または形の違うレコードは `undefined`
 */
const toSearchablePost = (
    record: RawPostRecord,
    did: string,
): SearchablePost | undefined => {
    if (typeof record.uri !== "string") return undefined
    const text = record.value?.text
    const rootUri = record.value?.reply?.root?.uri ?? record.uri
    if (typeof text !== "string" || typeof rootUri !== "string") {
        return undefined
    }
    if (extractRepoDidFromAtUri(rootUri) !== did) return undefined
    const rootRkey = parseAtUri(rootUri)?.rkey
    if (!rootRkey) return undefined
    return { rootRkey, normalizedText: normalizeForSearch(text) }
}

/**
 * 続きの1ページを読み、読み終えた範囲に足して返す。
 *
 * Input:
 * - `source`: PDS の URL とアカウントの DID
 * - `progress`: ここまでに読んだ範囲
 * - `signal`: 中止用
 *
 * Output:
 * - 1ページ分を足した新しい範囲。取得に失敗したときは例外を投げる
 */
export const readNextPosts = async (
    source: { pdsUrl: string; did: string },
    progress: ReadProgress,
    signal?: AbortSignal,
): Promise<ReadProgress> => {
    const url = new URL("/xrpc/com.atproto.repo.listRecords", source.pdsUrl)
    url.searchParams.set("repo", source.did)
    url.searchParams.set("collection", POST_COLLECTION)
    url.searchParams.set("limit", String(PAGE_SIZE))
    if (progress.cursor) url.searchParams.set("cursor", progress.cursor)

    const res = await fetch(url, { signal })
    if (!res.ok) throw new Error(`listRecords failed: ${res.status}`)
    const body = (await res.json()) as {
        records?: RawPostRecord[]
        cursor?: string
    }
    const records = body.records ?? []
    const oldest = records.at(-1)?.value?.createdAt

    return {
        posts: [
            ...progress.posts,
            ...records.flatMap(
                record => toSearchablePost(record, source.did) ?? [],
            ),
        ],
        readCount: progress.readCount + records.length,
        oldestCreatedAt:
            typeof oldest === "string" ? oldest : progress.oldestCreatedAt,
        cursor: body.cursor,
        exhausted: !body.cursor || records.length === 0,
    }
}
