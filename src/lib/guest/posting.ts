/**
 * 投稿フォームの内容を、通信せずにお試しの投稿へ組み立てる。
 *
 * - 本物の送信（`submitThread`）・動画のアップロード（`uploadVideo`）と同じ形で呼べるようにし、
 *   投稿フォームは呼び先を切り替えるだけにする。
 * - 画像や動画は選ばれたファイルのまま、ブラウザ内の URL で表示する。
 */
import { entryAtUri } from "@/lib/atproto/nsid"
import { normalizePostFacets } from "@/lib/atproto/richTextSegments"
import { buildEntryText } from "@/lib/entry/entryText"
import { getLocale } from "@/lib/i18n/store"
import { createTranslator } from "@/lib/i18n/translate"
import type { TimelinePost, TimelineSkyshareEntry } from "@/lib/timeline/posts"
import type { UploadVideoParams, VideoBlobRef } from "@/lib/video/videoUploader"
import { RichText } from "@atproto/api"
import { siteOrigin } from "@/vars"
import { GUEST_POSTED_RKEY_PREFIX, serveGuestSamples } from "./previewChannel"
import { guestEntryPath } from "./samples/assets"
import { GUEST_DID, GUEST_HANDLE } from "./samples/posts"
import { addGuestPostedSample } from "./state"

/** 投稿フォームの 1 投稿分のうち、お試しで使う項目 */
type GuestSegment = {
    id: string
    text: string
    selfLabel?: string
    imageEntry: {
        originalBlobs: Blob[]
        thumbnailBlob: Blob
        meta?: { width?: number; height?: number; alt: string }[]
    } | null
    videoEntry: {
        width: number
        height: number
        durationSec: number
        alt: string
        posterBlob: Blob
        thumbnailBlob: Blob
        upload:
            | { state: "done"; blob: VideoBlobRef }
            | { state: "uploading" | "error" }
    } | null
    ogpResult: {
        meta: { title: string; description: string }
        imageBlob: Blob
        sourceUrl: string
    } | null
}

// 投稿フォームは動画のファイルを手放し、アップロード結果の参照だけを持つ。
// 参照からファイルを引けるようにし、参照が捨てられたらファイルも手放す
const videoFiles = new WeakMap<VideoBlobRef, File>()

/** 動画をアップロードしたことにし、参照を返す。ファイルはどこにも送らない。 */
export const uploadGuestVideo = async ({
    file,
    onProgress,
}: Pick<UploadVideoParams, "file" | "onProgress">): Promise<VideoBlobRef> => {
    onProgress({ phase: "processing", percent: 100 })
    const blob: VideoBlobRef = {
        $type: "blob",
        ref: { $link: "guestvideo" },
        mimeType: "video/mp4",
        size: file.size,
    }
    videoFiles.set(blob, file)
    return blob
}

/** メンションの宛先を調べる通信をせずに、本文の URL・ハッシュタグなどを見つける。 */
const detectFacetsLocally = (text: string) => {
    const richText = new RichText({ text })
    richText.detectFacetsWithoutResolution()
    return normalizePostFacets(richText.facets)
}

const hostnameOf = (url: string): string => {
    try {
        return new URL(url).hostname
    } catch {
        return url
    }
}

let postedCount = 0

/**
 * 投稿フォームの内容を、お試しの一覧の先頭に加える。
 *
 * Input:
 * - `segments`: スレッドの各投稿（先頭が起点）
 * - `manualImageAttach`: 真なら、本物と同じく共有リンクを自動では作らない（あとから作れる）
 * - `cardSegmentId`: リンクカードの元に自分で選んだ投稿の ID。自動なら null
 *
 * Output:
 * - `submitThread` の成功時と同じ形。リンクを作らなければ `skyshareUri` は空文字
 */
export const submitGuestThread = async ({
    segments,
    manualImageAttach,
    cardSegmentId,
}: {
    segments: GuestSegment[]
    manualImageAttach: boolean
    cardSegmentId?: string | null
}): Promise<{ ok: true; skyshareUri: string; postUri: string }> => {
    const { t } = createTranslator(getLocale())
    const postedAt = Date.now()
    postedCount += 1
    const rootRkey = `${GUEST_POSTED_RKEY_PREFIX}${postedAt.toString(36)}${postedCount}`

    const media = new Map<string, Blob>()
    const urlOf = (blob: Blob): string => {
        const url = URL.createObjectURL(blob)
        media.set(url, blob)
        return url
    }

    const posts = segments.map((segment, index): TimelinePost => {
        const rkey = index === 0 ? rootRkey : `${rootRkey}r${index}`
        const { imageEntry, videoEntry, ogpResult } = segment
        const facets = detectFacetsLocally(segment.text)
        const videoFile =
            videoEntry?.upload.state === "done"
                ? videoFiles.get(videoEntry.upload.blob)
                : undefined
        return {
            uri: `at://${GUEST_DID}/app.bsky.feed.post/${rkey}`,
            cid: `bafyrei${rkey}`,
            url: `https://bsky.app/profile/${GUEST_HANDLE}/post/${rkey}`,
            // 同じ時刻だと並びが分からないため、続きの投稿は 1 ミリ秒ずつずらす
            indexedAt: new Date(postedAt + index).toISOString(),
            author: {
                did: GUEST_DID,
                handle: GUEST_HANDLE,
                displayName: t("guest.userName"),
            },
            text: segment.text,
            ...(facets.length > 0 ? { facets } : {}),
            images: (imageEntry?.originalBlobs ?? []).map((blob, i) => {
                const meta = imageEntry?.meta?.[i]
                return {
                    url: urlOf(blob),
                    alt: meta?.alt ?? "",
                    cid: `bafkrei${rkey}i${i}`,
                    ...(meta?.width && meta.height
                        ? {
                              aspectRatio: {
                                  width: meta.width,
                                  height: meta.height,
                              },
                          }
                        : {}),
                }
            }),
            ...(videoEntry && videoFile
                ? {
                      video: {
                          cid: `bafkrei${rkey}v`,
                          playlistUrl: urlOf(videoFile),
                          thumbnailUrl: urlOf(videoEntry.posterBlob),
                          alt: videoEntry.alt,
                          aspectRatio: {
                              width: videoEntry.width,
                              height: videoEntry.height,
                          },
                      },
                  }
                : {}),
            ...(ogpResult && !imageEntry && !videoEntry
                ? {
                      linkCard: {
                          uri: ogpResult.sourceUrl,
                          ...ogpResult.meta,
                          domain: hostnameOf(ogpResult.sourceUrl),
                          thumb: urlOf(ogpResult.imageBlob),
                      },
                  }
                : {}),
            ...(segment.selfLabel ? { selfLabels: [segment.selfLabel] } : {}),
        }
    })
    const [rootPost, ...replies] = posts

    // 本物と同じく、リンクは起点の投稿に付け、カード画像は選んだ投稿か、最初に見つかった画像・動画から作る
    const withMedia = segments.filter(
        segment => segment.imageEntry ?? segment.videoEntry,
    )
    const visualSource =
        withMedia.find(segment => segment.id === cardSegmentId) ?? withMedia[0]
    const visual = visualSource?.imageEntry ?? visualSource?.videoEntry
    const entry: TimelineSkyshareEntry | undefined = visual
        ? {
              uri: entryAtUri(GUEST_DID, rootRkey),
              cid: `${rootPost.cid}entry`,
              createdAt: rootPost.indexedAt,
              sourceUri: rootPost.uri,
              sourceCid: rootPost.cid,
              ...buildEntryText({
                  userName: t("guest.userName"),
                  postText: rootPost.text,
                  videoDurationSec: visualSource?.videoEntry?.durationSec,
              }),
              visualUrl: urlOf(visual.thumbnailBlob),
              webUrl: `${siteOrigin}${guestEntryPath(rootRkey)}`,
          }
        : undefined
    const linked = entry !== undefined && !manualImageAttach

    addGuestPostedSample({
        thread: { rootPost, replies },
        entry,
        linked,
        media,
    })
    serveGuestSamples()
    return {
        ok: true,
        skyshareUri: (linked && entry?.webUrl) || "",
        postUri: rootPost.uri,
    }
}
