/**
 * セグメントを投稿 API の本文へ整形し、投稿を送信する。
 * entry はリクエスト全体で最大 1 件とし、画像候補の先頭を代表画像に選ぶ。
 * バックエンドは facet を自動検出しないため、送信直前に組み立てて送る。
 */
import type { PlainMessageKey } from "@/lib/i18n/translate"
import { createEntry } from "@/client/openapi/client"
import type { CreateEntryBody } from "@/client/openapi/model"
import { detectFacetsForSubmission } from "@/lib/atproto/richtext"
import { getActiveAccountDisplayName } from "@/lib/session/activeAccountSession"
import { buildEntryText } from "@/lib/entry/entryText"
import { warmOgpCache } from "@/lib/entry/warmOgpCache"
import { waitForImageLoad } from "@/util/waitForImageLoad"
import type { SegmentState } from "./segments"
import { findCardSegmentIndex } from "./segments"

export type SubmitThreadParams = {
    segments: SegmentState[]
    manualImageAttach: boolean
    /** リンクカードの元に自分で選んだ投稿の ID。自動なら null */
    cardSegmentId?: string | null
}

export type SubmitThreadResult =
    /** `postUri` は起点の投稿の AT URI */
    | { ok: true; skyshareUri: string; postUri: string }
    | { ok: false; messageKey: PlainMessageKey }

type ImageSizeCandidate = {
    width?: number
    height?: number
}

/**
 * API エラーコードを表示文言のキーへ変換する。
 *
 * Input:
 * - `errorCode`: API から返却されたエラーコード
 *
 * Output:
 * - ユーザー向け文言のキー（翻訳は表示側が現在の表示言語で行う）。未知のコードは汎用の投稿失敗
 */
const resolveEntryErrorMessage = (errorCode: string): PlainMessageKey => {
    switch (errorCode) {
        case "APP_BSKY_POST_FAILED":
            return "post.submit.postFailed"
        case "SKYSHARE_ENTRY_CREATE_FAILED":
            return "post.submit.entryCreateFailed"
        case "ENTRY_CREATE_UNEXPECTED_ERROR":
            return "post.submit.unexpected"
        default:
            return "post.submit.failed"
    }
}

/**
 * Blob から画像の自然サイズを読み取る。
 *
 * Input:
 * - `blob`: 投稿対象の画像 Blob
 *
 * Output:
 * - `{ width, height }`
 */
const loadBlobImageSize = async (blob: Blob) => {
    const objectUrl = URL.createObjectURL(blob)

    try {
        const image = await new Promise<HTMLImageElement>((resolve, reject) => {
            const nextImage = new Image()
            nextImage.onload = () => resolve(nextImage)
            nextImage.onerror = () =>
                reject(new Error("Failed to read the image size."))
            nextImage.src = objectUrl
        })

        if (image.naturalWidth < 1 || image.naturalHeight < 1) {
            throw new Error("Invalid image size.")
        }

        return {
            width: image.naturalWidth,
            height: image.naturalHeight,
        }
    } finally {
        URL.revokeObjectURL(objectUrl)
    }
}

/**
 * 画像サイズ候補が API 契約を満たす完全な width/height を持つか判定する。
 */
const hasValidImageSize = (
    value: ImageSizeCandidate,
): value is { width: number; height: number } => {
    return (
        typeof value?.width === "number" &&
        value.width > 0 &&
        typeof value.height === "number" &&
        value.height > 0
    )
}

/**
 * 画像投稿用の imagesMeta を必ず完全な形で組み立てる。
 *
 * Input:
 * - `entry`: 投稿対象の画像エントリ
 *
 * Output:
 * - API に送信できる `imagesMeta`
 */
const resolveImageMetadata = async (
    entry: NonNullable<SegmentState["imageEntry"]>,
) => {
    const imageSizes = entry.meta ?? []
    const hasCompleteImageSizes =
        imageSizes.length === entry.originalBlobs.length &&
        imageSizes.every(value => hasValidImageSize(value))
    const alts = entry.originalBlobs.map(
        (_, index) => imageSizes[index]?.alt ?? "",
    )

    if (hasCompleteImageSizes) {
        return imageSizes.map((value, index) => ({
            width: value.width,
            height: value.height,
            alt: alts[index],
        }))
    }

    const sizes = await Promise.all(
        entry.originalBlobs.map((blob, index) => loadBlobImageSize(blob)),
    )
    return sizes.map((size, index) => ({ ...size, alt: alts[index] }))
}

/**
 * 1セグメント分の投稿内容を API 契約（`posts[i]`）の形へ整形する。
 * entry作成関連のフィールド（`createEntry`/`visual`）はここでは扱わない
 * （リクエスト全体でトップレベルに1組だけ持つため、`submitThread`側が組み立てる）。
 *
 * Input:
 * - `segment`: セグメントの入力内容
 *
 * Output:
 * - `posts[i]`として送信するプレーンオブジェクト
 */
const buildPostItem = async (segment: SegmentState) => {
    const {
        text,
        languageCode,
        selfLabel,
        postGate,
        imageEntry,
        ogpResult,
        videoEntry,
    } = segment
    const facets = await detectFacetsForSubmission(text)

    const post: Record<string, unknown> = {
        text,
        facets,
        langs: [languageCode],
        selfLabels: selfLabel,
        gate: postGate,
    }

    if (videoEntry?.upload.state === "done") {
        // 動画は先行アップロード済み。blob 参照だけを送り、画像・OGP は付けない（排他）。
        post.video = videoEntry.upload.blob
        post.videoMeta = {
            width: videoEntry.width,
            height: videoEntry.height,
            alt: videoEntry.alt,
        }
    } else if (imageEntry) {
        post.images = imageEntry.originalBlobs
        post.imagesMeta = await resolveImageMetadata(imageEntry)
    } else if (ogpResult) {
        post.ogMeta = { ...ogpResult.meta, url: ogpResult.sourceUrl }
        post.ogImage = ogpResult.imageBlob
    }

    return post
}

/**
 * ThreadComposer のセグメント配列から、投稿の作成（`POST /v2/entry`）と予約の作成
 * （`POST /v2/schedules`）に共通のリクエスト本文（`posts` とトップレベルの entry 指定）を組み立てる。
 *
 * Input:
 * - `params`: セグメント配列一式。`manualImageAttach` が真なら entry を付けない
 *
 * Output:
 * - 成功時 `{ ok: true, body, wantsSkyshareEntry }`、失敗時 `{ ok: false, messageKey }`
 */
export const buildThreadRequestBody = async (
    params: SubmitThreadParams,
): Promise<
    | { ok: true; body: CreateEntryBody; wantsSkyshareEntry: boolean }
    | { ok: false; messageKey: PlainMessageKey }
> => {
    const { segments, manualImageAttach, cardSegmentId } = params

    // entry作成候補（画像投稿かつmanualImageAttachが無効）のうち、自分で選んだsegmentか、
    // なければ先頭のsegmentだけをvisual元にする（複数候補があっても、entryはリクエスト全体で最大1件）。
    const entryCandidateIndex = manualImageAttach
        ? -1
        : findCardSegmentIndex(segments, cardSegmentId)
    const wantsSkyshareEntry = entryCandidateIndex !== -1

    const posts = await Promise.all(segments.map(buildPostItem))

    // entryのheading/captionはサーバが生成しないため、ここで決めて送る。
    // sourceはスレッド先頭（posts[0]）なので、captionも先頭segmentの本文を使う。
    let entryText: ReturnType<typeof buildEntryText> | undefined
    if (wantsSkyshareEntry) {
        const userName = await getActiveAccountDisplayName()
        if (userName === null) {
            return {
                ok: false,
                messageKey: resolveEntryErrorMessage(
                    "SKYSHARE_ENTRY_CREATE_FAILED",
                ),
            }
        }
        entryText = buildEntryText({
            userName,
            postText: segments[0].text,
            videoDurationSec:
                segments[entryCandidateIndex].videoEntry?.durationSec,
        })
    }

    const body = {
        posts,
        ...(wantsSkyshareEntry
            ? {
                  createEntry: true,
                  ...entryText,
                  visual: (
                      segments[entryCandidateIndex].imageEntry ??
                      segments[entryCandidateIndex].videoEntry!
                  ).thumbnailBlob,
              }
            : {}),
    } as unknown as CreateEntryBody
    return { ok: true, body, wantsSkyshareEntry }
}

/**
 * ThreadComposer のセグメント配列を OpenAPI 契約に合わせて1回のリクエストで送信する。
 *
 * Input:
 * - `params`: セグメント配列一式
 *
 * Output:
 * - 成功時 `{ ok: true, skyshareUri }`（先頭segmentが画像投稿以外なら空文字）、
 *   失敗時 `{ ok: false, message }`
 */
export const submitThread = async (
    params: SubmitThreadParams,
): Promise<SubmitThreadResult> => {
    const built = await buildThreadRequestBody(params)
    if (!built.ok) return built
    const { body, wantsSkyshareEntry } = built

    const res = await createEntry(body)
    if (res.status !== 200) {
        const errorCode =
            "error" in res.data && typeof res.data.error === "string"
                ? res.data.error
                : ""
        return { ok: false, messageKey: resolveEntryErrorMessage(errorCode) }
    }

    const skyshareEntry = res.data.skyshareEntry
    if (wantsSkyshareEntry) {
        if (!skyshareEntry) {
            return {
                ok: false,
                messageKey: resolveEntryErrorMessage(
                    "SKYSHARE_ENTRY_CREATE_FAILED",
                ),
            }
        }
        await warmOgpCache(skyshareEntry.uri)
        // 詳細ページのView画像がCDNで配信可能になるまで待機アニメーションを延長する
        await waitForImageLoad(skyshareEntry.visualUrl ?? "")
    }

    return {
        ok: true,
        skyshareUri: skyshareEntry?.uri ?? "",
        postUri: res.data.posts[0]?.uri ?? "",
    }
}
