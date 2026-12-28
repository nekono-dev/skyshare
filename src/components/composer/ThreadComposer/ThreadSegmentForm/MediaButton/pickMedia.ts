/**
 * 一度に選ばれた画像と動画から、投稿に付けるほうを決める。
 *
 * - 1 つの投稿には、画像（複数）か動画（1 本）のどちらかしか付けられない。
 * - 多いほうを付ける。同じ数なら、最初に選ばれたほうにする。
 */
import type { PlainMessageKey } from "@/lib/i18n/translate"
import { resolveVideoMimeType } from "@/lib/video/probeVideo"

type MediaFile = Pick<File, "type" | "name">

export type PickedMedia<F extends MediaFile = File> = {
    kind: "image" | "video"
    files: F[]
    /** 付けなかったファイルがあるときの知らせ */
    notice: PlainMessageKey | null
}

const kindOf = (file: MediaFile): "image" | "video" | null => {
    if (file.type.startsWith("image/")) return "image"
    // 対応していない形式の動画も動画として扱い、理由は動画の部品が知らせる
    if (file.type.startsWith("video/")) return "video"
    return resolveVideoMimeType(file) ? "video" : null
}

/**
 * Input:
 * - `files`: 選ばれた順のファイル
 * - `videoBlocked`: 動画を付けられないとき、その理由
 *
 * Output: 付けるもの。画像も動画も無ければ null。`files` が空なら、`notice` だけを知らせる
 *
 * 例:
 * - 画像 2・動画 1 → 画像 2 枚
 * - 動画 1・画像 1 の順 → 動画
 * - 画像 1・動画 1 の順 → 画像
 */
export const pickMedia = <F extends MediaFile>(
    files: readonly F[],
    videoBlocked: PlainMessageKey | null = null,
): PickedMedia<F> | null => {
    const media = files
        .map(file => ({ file, kind: kindOf(file) }))
        .filter(item => item.kind !== null)
    if (media.length === 0) return null
    const images = media.filter(m => m.kind === "image").map(m => m.file)
    const videos = media.filter(m => m.kind === "video").map(m => m.file)

    if (videoBlocked !== null && videos.length > 0)
        return { kind: "image", files: images, notice: videoBlocked }

    const useImages =
        images.length === videos.length
            ? media[0].kind === "image"
            : images.length > videos.length
    return useImages
        ? {
              kind: "image",
              files: images,
              notice: videos.length > 0 ? "post.media.imagesOnly" : null,
          }
        : {
              kind: "video",
              files: videos.slice(0, 1),
              notice: media.length > 1 ? "post.media.videoOnly" : null,
          }
}
