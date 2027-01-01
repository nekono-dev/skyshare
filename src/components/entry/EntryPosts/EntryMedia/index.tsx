/**
 * Entry のページの最初の投稿の、画像または動画を大きく表示する。
 *
 * - スマホで複数枚あるときは、次の画像の端を見せて横に送れるようにし、枚数も重ねて示す。
 * - 広い画面では、画像を縦に並べて全体を見せる。画像を押すと、どちらの幅でも拡大する。
 */
import { useRef, useState, type CSSProperties } from "react"
import { useT } from "@/components/i18n/useTranslation"
import ImageLightbox from "@/components/image/ImageGallery/ImageLightbox"
import VideoPlayer from "@/components/timeline/PostBody/VideoPlayer"
import VideoUnavailable from "@/components/timeline/PostBody/VideoUnavailable"
import type { SourceImage, SourceVideo } from "@/lib/entry/entry"
import { MAX_POST_IMAGES } from "@/lib/image/postImageLimits"
import styles from "./index.module.css"

type Props = {
  images: SourceImage[]
  video?: SourceVideo
  unsupportedVideo?: SourceVideo
  /** 動画を再生できないときに示す、元の投稿へのリンク先 */
  postUrl?: string
}

/** 画像の比率が分からないときに使う比率（3:2） */
const UNKNOWN_RATIO = 1.5

const ratioOf = ({ aspectRatio }: SourceImage): number =>
  aspectRatio ? aspectRatio.width / aspectRatio.height : UNKNOWN_RATIO

const EntryMedia = ({
  images: allImages,
  video,
  unsupportedVideo,
  postUrl,
}: Props) => {
  const { t } = useT()
  const images = allImages.slice(0, MAX_POST_IMAGES)
  /** 横に送って、いま見えている画像 */
  const [shown, setShown] = useState(0)
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const slideRefs = useRef<(HTMLButtonElement | null)[]>([])

  if (video || unsupportedVideo) {
    return (
      <div className={styles.media} data-testid="entry-media">
        {video ? (
          <VideoPlayer video={video} postUrl={postUrl} />
        ) : (
          <VideoUnavailable video={unsupportedVideo!} postUrl={postUrl} />
        )}
      </div>
    )
  }

  const multiple = images.length > 1

  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const first = slideRefs.current[0]
    const second = slideRefs.current[1]
    if (!first || !second) return
    const step = second.offsetLeft - first.offsetLeft
    if (step > 0)
      setShown(
        Math.min(
          images.length - 1,
          Math.max(0, Math.round(event.currentTarget.scrollLeft / step)),
        ),
      )
  }

  /** 拡大中に切り替えた画像まで送り、そこへフォーカスを戻す */
  const closeLightbox = () => {
    const slide = openIndex === null ? null : slideRefs.current[openIndex]
    setOpenIndex(null)
    requestAnimationFrame(() => {
      slide?.scrollIntoView({ block: "nearest", inline: "start" })
      slide?.focus({ preventScroll: true })
    })
  }

  return (
    <div className={styles.media} data-testid="entry-media">
      <div
        className={`${styles.track} ${multiple ? styles.multiple : ""}`}
        style={{ "--first-ratio": ratioOf(images[0]) } as CSSProperties}
        onScroll={multiple ? handleScroll : undefined}
        data-testid="entry-media-track"
      >
        {images.map((image, index) => (
          <button
            key={`${image.cid}-${index}`}
            ref={element => {
              slideRefs.current[index] = element
            }}
            type="button"
            className={styles.slide}
            style={{ "--ratio": ratioOf(image) } as CSSProperties}
            aria-label={t("image.gallery.enlarge", {
              index: index + 1,
              total: images.length,
            })}
            onClick={() => setOpenIndex(index)}
          >
            <img
              src={image.url}
              alt={image.alt}
              loading={index === 0 ? "eager" : "lazy"}
              decoding="async"
            />
          </button>
        ))}
      </div>
      {multiple ? (
        <>
          <span className={styles.count} aria-hidden data-testid="entry-count">
            {shown + 1} / {images.length}
          </span>
          <div className={styles.dots} aria-hidden>
            {images.map((image, index) => (
              <span
                key={`${image.cid}-${index}`}
                className={index === shown ? styles["dot-shown"] : undefined}
              />
            ))}
          </div>
        </>
      ) : null}
      {openIndex !== null ? (
        <ImageLightbox
          images={images}
          index={openIndex}
          onIndexChange={setOpenIndex}
          onClose={closeLightbox}
        />
      ) : null}
    </div>
  )
}

export default EntryMedia
