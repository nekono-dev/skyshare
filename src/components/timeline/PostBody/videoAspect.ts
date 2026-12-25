/** 動画の表示領域の縦横比を、再生部品と利用不可表示で共有する。 */
import type { SourceVideo } from "@/lib/entry/entry"

/** `aspectRatio` が無い動画の表示領域の比率 */
const DEFAULT_VIDEO_ASPECT = "16 / 9"

/** CSS の `aspect-ratio` に渡す値を返す（例: `"16 / 9"`）。 */
export const videoAspectOf = (video: SourceVideo): string =>
    video.aspectRatio
        ? `${video.aspectRatio.width} / ${video.aspectRatio.height}`
        : DEFAULT_VIDEO_ASPECT
