/**
 * 投稿一覧と投稿詳細で共有する動画プレイヤー。操作されるまで動画データと hls.js を読み込まない。
 * - `hls.js` に対応する環境では `hls.js`、非対応でネイティブ HLS を再生できる環境（Safari など）ではネイティブで再生する。
 * - 再生に失敗した場合は、元投稿へのリンクを表示する。
 */
import { useEffect, useRef, useState } from "react"
import { useT } from "@/components/i18n/useTranslation"
import type { SourceVideo } from "@/lib/entry/entry"
import VideoPlayButton from "@/components/timeline/PostBody/VideoPlayButton"
import { videoAspectOf } from "@/components/timeline/PostBody/videoAspect"
import styles from "./index.module.css"

type Props = {
  video: SourceVideo
  /** 再生失敗時に誘導する元の Bluesky 投稿の URL */
  postUrl?: string
}

type Phase = "idle" | "playing" | "error"

const VideoPlayer = ({ video, postUrl }: Props) => {
  const { t } = useT()
  const [phase, setPhase] = useState<Phase>("idle")
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<{ destroy: () => void } | null>(null)

  useEffect(() => {
    return () => {
      hlsRef.current?.destroy()
      hlsRef.current = null
    }
  }, [])

  // `<video>` が DOM に現れた後に、ソースを接続して再生を始める。
  useEffect(() => {
    if (phase !== "playing") return
    const element = videoRef.current
    if (!element) return
    let cancelled = false

    const start = async () => {
      try {
        // お試しで添付した動画は、HLS に変換していない元のファイルのまま再生する
        if (video.playlistUrl.startsWith("blob:")) {
          element.src = video.playlistUrl
          await element.play().catch(() => undefined)
          return
        }
        const { default: Hls } = await import("hls.js")
        if (cancelled) return
        if (Hls.isSupported()) {
          const hls = new Hls()
          hlsRef.current = hls
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (data.fatal) setPhase("error")
          })
          // hls.js は初期帯域を低く見積もり最低画質（360p）から再生を始めるため、
          // 冒頭が低解像度になる。マニフェスト取得後に最高画質から開始させる。
          // 以降の自動切替（ABR）は有効のままなので、回線が遅ければ下がる。
          hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
            hls.startLevel = data.levels.length - 1
          })
          hls.loadSource(video.playlistUrl)
          hls.attachMedia(element)
        } else if (element.canPlayType("application/vnd.apple.mpegurl")) {
          // MSE が使えない環境（iOS Safari 等）はネイティブ HLS で再生する
          element.src = video.playlistUrl
        } else {
          throw new Error("HLS is not supported")
        }
        // 自動再生がブロックされても、controls から再生できる
        await element.play().catch(() => undefined)
      } catch {
        if (!cancelled) setPhase("error")
      }
    }
    void start()
    return () => {
      cancelled = true
    }
  }, [phase, video.playlistUrl])

  return (
    <div
      className={styles.frame}
      style={{ aspectRatio: videoAspectOf(video) }}
      data-testid="video-player"
    >
      {phase === "idle" ? (
        <button
          type="button"
          className={styles["poster-button"]}
          aria-label={t("video.play")}
          onClick={() => setPhase("playing")}
        >
          <img
            className={styles.poster}
            src={video.thumbnailUrl}
            alt={video.alt}
            loading="lazy"
          />
          <VideoPlayButton />
        </button>
      ) : (
        <video
          ref={videoRef}
          className={styles.video}
          controls
          playsInline
          onError={() => setPhase("error")}
          poster={video.thumbnailUrl}
          aria-label={video.alt || undefined}
        />
      )}
      {phase === "error" ? (
        <div className={styles.error} role="alert">
          <p>{t("video.playError")}</p>
          {postUrl ? (
            <a href={postUrl} target="_blank" rel="noopener noreferrer">
              {t("video.unavailable.link")}
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export default VideoPlayer
