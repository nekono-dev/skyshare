/**
 * Bluesky の自分の投稿と Skyshare Entry を、タイムライン表示用の型へ正規化する。
 */

import { AppBskyFeedDefs, AppBskyFeedPost } from "@atproto/api"
import {
    blobToCdnUrl,
    extractEmbedImages,
    extractEmbedVideo,
    extractUnsupportedEmbedVideo,
} from "@/lib/entry/entry"
import {
    extractPostEmbedView,
    type PostLinkCard,
} from "@/lib/entry/postEmbedView"
import { bskyPostUrlgen, skyshareEntryUrlgen } from "@/lib/entry/url"
import { parseAtUri } from "@/lib/atproto/atUri"
import type { SourceImage, SourceVideo } from "@/lib/entry/entry"
import {
    normalizePostFacets,
    type PostFacet,
} from "@/lib/atproto/richTextSegments"

export type TimelinePostAuthor = {
    did: string
    handle: string
    displayName?: string
    avatar?: string
}

export type TimelineSkyshareEntry = {
    uri: string
    cid: string
    createdAt: string
    sourceUri: string
    sourceCid: string
    heading?: string
    caption?: string
    visualUrl?: string
    webUrl?: string
    /** source（紐づく Bluesky 投稿）が既に削除され存在しないか。`/v2/entries/skyshare` のみ設定する。 */
    orphaned?: boolean
}

export type TimelinePost = {
    uri: string
    cid: string
    url: string
    indexedAt: string
    author: TimelinePostAuthor
    text: string
    /** 本文の注釈（メンション・URL・ハッシュタグ）。本文のリンク表示と共有文のURLの除去に使う */
    facets?: PostFacet[]
    images: SourceImage[]
    /** 動画投稿（`app.bsky.embed.video`）の動画。画像とは排他 */
    video?: SourceVideo
    /** 利用不可の動画（`recordWithMedia` 内の動画）。再生・entry化の対象外 */
    unsupportedVideo?: SourceVideo
    /** 外部リンクのカード（`app.bsky.embed.external`）。画像・動画とは排他 */
    linkCard?: PostLinkCard
    /** 投稿に付いた自己ラベル（`com.atproto.label.defs#selfLabels` の値。例: `porn`）。entry のサムネ加工に使う */
    selfLabels?: string[]
    skyshareEntry?: TimelineSkyshareEntry
}

/**
 * 投稿レコードの自己ラベルの値を取り出す。
 *
 * Input:
 * - `labels`: `app.bsky.feed.post` レコードの `labels`
 *
 * Output:
 * - ラベル値の配列。自己ラベルが無い・形が違う場合は空配列
 */
const extractSelfLabels = (labels: unknown): string[] => {
    if (!labels || typeof labels !== "object") return []
    const { $type, values } = labels as { $type?: unknown; values?: unknown }
    if ($type !== "com.atproto.label.defs#selfLabels") return []
    if (!Array.isArray(values)) return []
    return values.flatMap(item =>
        typeof item?.val === "string" ? [item.val] : [],
    )
}

/**
 * entry 作成の素材（画像または再生可能な動画）を持つ投稿か。
 * `unsupportedVideo` は含めない（entry 作成の対象外）。
 */
export const hasEntryMedia = (post: TimelinePost): boolean =>
    post.images.length > 0 || !!post.video

/**
 * Timeline一覧上の1スレッドグループ。`buildTimelineThreads`（`@/lib/timeline/timelineThreads`）が
 * バックエンドで権威的に解決・確定させる。
 */
export type ThreadGroup = {
    rootPost: TimelinePost
    replies: TimelinePost[] // 古い→新しい順。0件なら単独投稿
}

type RawTimelineEntry = {
    uri?: string
    cid?: string
    value?: {
        source?: {
            uri?: string
            cid?: string
        }
        manifest?: {
            visual?: {
                ref?: unknown
                mimeType?: string
            }
            heading?: string
            caption?: string
        }
        createdAt?: string
    }
}

/**
 * 投稿レコードから画像一覧を抽出する。
 *
 * Input:
 * - `postRecord`: app.bsky.feed.post のレコード
 * - `sourceRepoDid`: 画像 blob が属する repo DID
 *
 * Output:
 * - CDN URL へ変換済みの画像一覧。画像が無い場合は空配列。
 *
 * 例:
 * - 入力: 画像付き投稿レコード
 * - 出力: `[{ url: "https://cdn.bsky.app/...", alt: "..." }]`
 */
export const extractTimelinePostImages = (
    postRecord: AppBskyFeedPost.Main,
    sourceRepoDid: string,
): SourceImage[] => extractEmbedImages(postRecord.embed, sourceRepoDid)

/**
 * Skyshare entry を投稿一覧用の表示データへ変換する。
 *
 * Input:
 * - `entry`: listRecords の 1 件
 *
 * Output:
 * - 表示用に正規化した entry。最小要件を満たさない場合は `undefined`。
 *
 * 失敗時の方針:
 * - 必須の `uri` / `cid` / `source.uri` / `source.cid` / `createdAt` が欠ける場合は `undefined` を返す。
 */
export const normalizeTimelineEntry = (
    entry: RawTimelineEntry,
): TimelineSkyshareEntry | undefined => {
    if (
        typeof entry.uri !== "string" ||
        typeof entry.cid !== "string" ||
        typeof entry.value?.createdAt !== "string"
    ) {
        return undefined
    }

    if (
        typeof entry.value?.source?.uri !== "string" ||
        typeof entry.value?.source?.cid !== "string"
    ) {
        return undefined
    }

    const parsedEntryUri = parseAtUri(entry.uri)
    const visualUrl = parsedEntryUri
        ? blobToCdnUrl(parsedEntryUri.repo, entry.value?.manifest?.visual)
        : undefined
    const webUrl = parsedEntryUri
        ? skyshareEntryUrlgen(parsedEntryUri.repo, parsedEntryUri.rkey)
        : undefined

    return {
        uri: entry.uri,
        cid: entry.cid,
        createdAt: entry.value.createdAt,
        sourceUri: entry.value.source.uri,
        sourceCid: entry.value.source.cid,
        heading: entry.value.manifest?.heading,
        caption: entry.value.manifest?.caption,
        visualUrl,
        webUrl,
    }
}

/**
 * `source.uri` をキーに Skyshare entry を索引化する。
 *
 * Input:
 * - `entries`: listRecords で取得したエントリ配列
 *
 * Output:
 * - `source.uri` をキーにした entry の Map
 *
 * 例:
 * - 入力: `[{ value: { source: { uri: "at://..." }}}]`
 * - 出力: `Map { "at://..." => entry }`
 */
export const groupTimelineEntriesBySourceUri = (
    entries: RawTimelineEntry[],
) => {
    const grouped = new Map<string, TimelineSkyshareEntry>()

    for (const entry of entries) {
        const normalized = normalizeTimelineEntry(entry)
        if (!normalized) {
            continue
        }

        grouped.set(normalized.sourceUri, normalized)
    }

    return grouped
}

/**
 * feed item を一覧表示用データへ変換する。
 *
 * Input:
 * - `feedItem`: `app.bsky.feed.getAuthorFeed` の 1 要素
 * - `skyshareEntry`: 同一 source.uri に紐づく skyshare entry
 *
 * Output:
 * - 投稿カードで使う正規化済みデータ。最小要件不足時は `undefined`。
 */
export const normalizeTimelinePost = (
    feedItem: any,
    skyshareEntry?: TimelineSkyshareEntry,
): TimelinePost | undefined => {
    const post = feedItem?.post
    if (
        typeof post?.uri !== "string" ||
        typeof post?.cid !== "string" ||
        typeof post?.indexedAt !== "string" ||
        typeof post?.author?.did !== "string" ||
        typeof post?.author?.handle !== "string"
    ) {
        return undefined
    }

    const parsedPostUri = parseAtUri(post.uri)
    if (!parsedPostUri) {
        return undefined
    }

    const postRecord = post.record as AppBskyFeedPost.Main | undefined
    const text = typeof postRecord?.text === "string" ? postRecord.text : ""
    const facets = normalizePostFacets(postRecord?.facets)
    const images = postRecord
        ? extractTimelinePostImages(postRecord, post.author.did)
        : []

    const video = postRecord
        ? extractEmbedVideo(postRecord.embed, post.author.did)
        : undefined
    const unsupportedVideo = postRecord
        ? extractUnsupportedEmbedVideo(postRecord.embed, post.author.did)
        : undefined

    const { linkCard } = extractPostEmbedView(post.embed)
    const selfLabels = extractSelfLabels(postRecord?.labels)

    return {
        uri: post.uri,
        cid: post.cid,
        url: bskyPostUrlgen(post.author.handle, parsedPostUri.rkey),
        indexedAt: post.indexedAt,
        author: {
            did: post.author.did,
            handle: post.author.handle,
            displayName:
                typeof post.author.displayName === "string"
                    ? post.author.displayName
                    : undefined,
            avatar:
                typeof post.author.avatar === "string"
                    ? post.author.avatar
                    : undefined,
        },
        text,
        ...(facets.length > 0 ? { facets } : {}),
        images,
        ...(video ? { video } : {}),
        ...(unsupportedVideo ? { unsupportedVideo } : {}),
        ...(linkCard ? { linkCard } : {}),
        ...(selfLabels.length > 0 ? { selfLabels } : {}),
        skyshareEntry,
    }
}

/**
 * `app.bsky.feed.getPostThread`が返す`PostView`を`TimelinePost`へ変換する。
 * `buildTimelineThreads`（`@/lib/timeline/timelineThreads`）が、スレッドのroot・返信
 * 双方を権威的に解決する際に使う。
 *
 * - `getPostThread`が返す`PostView`には`FeedViewPost.reply`（enriched view）が無いため、
 *   `{ post }`のみを渡して`normalizeTimelinePost`を呼ぶ。reply chain情報自体は
 *   `TimelinePost`が持たない（`ThreadGroup`という形で表現するため）。
 *
 * Input:
 * - `post`: `extractOwnedLinearReplyChain`が返す`PostView`
 * - `skyshareEntry`: 同一`source.uri`に紐づくskyshare entry（あれば）
 *
 * Output:
 * - `TimelinePost`。最小要件不足時は`undefined`（`normalizeTimelinePost`と同じ基準）。
 */
export const normalizePostViewToTimelinePost = (
    post: AppBskyFeedDefs.PostView,
    skyshareEntry?: TimelineSkyshareEntry,
): TimelinePost | undefined => normalizeTimelinePost({ post }, skyshareEntry)
