/**
 * Timeline と投稿詳細で共有する投稿本文・メディア・埋め込みの表示部。
 * カードの枠と背景は呼び出し側が担う。
 */
import type { ReactNode } from "react"
import { useFormat, useT } from "@/components/i18n/useTranslation"
import Avatar from "@/components/common/media/Avatar"
import ImageGallery from "@/components/image/ImageGallery"
import PostEngagementStats from "@/components/timeline/PostBody/PostEngagementStats"
import VideoPlayer from "@/components/timeline/PostBody/VideoPlayer"
import VideoUnavailable from "@/components/timeline/PostBody/VideoUnavailable"
import PostRichText from "@/components/timeline/PostRichText"
import PostLinkCard from "@/components/timeline/PostBody/PostLinkCard"
import PostQuote from "@/components/timeline/PostBody/PostQuote"
import type { SourceImage, SourceVideo } from "@/lib/entry/entry"
import type { PostFacet } from "@/lib/atproto/richTextSegments"
import type {
  PostLinkCard as PostLinkCardData,
  PostQuote as PostQuoteData,
} from "@/lib/entry/postEmbedView"
import styles from "./index.module.css"

type Props = {
  /** 作者の行の右端に置く操作 */
  headerAction?: ReactNode
  author: { handle: string; displayName?: string; avatar?: string }
  /** ISO文字列 */
  createdAt: string
  text: string
  /** 本文の facets。指定時はメンション・ハッシュタグ・URLをリンクにする */
  facets?: PostFacet[]
  /** 本文中で強調する語（検索結果の表示用） */
  highlightWords?: string[]
  images: SourceImage[]
  /** 動画投稿の動画。指定時は画像の代わりに表示する */
  video?: SourceVideo
  /** 利用不可の動画（再生不可を明示する表示になる） */
  unsupportedVideo?: SourceVideo
  /** 動画を再生できないときに表示する、元の Bluesky 投稿へのリンク先 */
  videoFallbackUrl?: string
  /** false の場合、画像を拡大表示できない静的な表示にする（既定 true） */
  imagesInteractive?: boolean
  /** 画像の左下に重ねる題名 */
  imageOverlayTitle?: string
  /** 指定時は日時表示を Bluesky ページへのリンク（target=_blank）にする */
  postUrl?: string
  /** 指定時のみ、メディア（画像・動画・リンクカード・引用）の下、リアクション数の上に「Bluesky上の元投稿を見る」リンクを表示する */
  sourceLinkUrl?: string
  /** 外部リンクの埋め込み。指定時は画像・動画の下にリンクカードを表示する */
  linkCard?: PostLinkCardData
  /** リンクカードの題名を画像に重ねるか（既定 false） */
  linkCardOverlay?: boolean
  /** 引用。指定時はリンクカードの下に引用の枠を表示する */
  quote?: PostQuoteData
  /** 指定時のみ画像の下に PostEngagementStats を表示する */
  engagement?: {
    likeCount: number
    repostCount: number
    replyCount: number
    quoteCount: number
  }
}

/**
 * 投稿の表示部を描画する。
 *
 * Input:
 * - 上記 `Props`
 *
 * Output:
 * - 作者ブロック・本文・画像・リアクション数を縦に並べた JSX
 */
const PostBody = ({
  author,
  createdAt,
  text,
  facets,
  highlightWords,
  images,
  video,
  unsupportedVideo,
  videoFallbackUrl,
  imagesInteractive = true,
  imageOverlayTitle,
  postUrl,
  linkCard,
  linkCardOverlay,
  quote,
  sourceLinkUrl,
  engagement,
  headerAction,
}: Props) => {
  const { t } = useT()
  const { formatDateTime } = useFormat()
  const createdAtText = formatDateTime(createdAt, {
    dateStyle: "medium",
    timeStyle: "short",
  })

  return (
    <div className={styles.body}>
      <div className={styles["author-block"]}>
        <Avatar
          src={author.avatar}
          alt={author.displayName ?? author.handle}
          size="md"
        />

        <div className={styles["author-meta"]}>
          <div className={styles["author-name-row"]}>
            <strong>{author.displayName || `@${author.handle}`}</strong>
          </div>
          <p className={styles["created-at"]}>
            {author.displayName ? (
              <span className={styles.handle}>@{author.handle}</span>
            ) : null}
            {author.displayName ? <span aria-hidden>・</span> : null}
            {postUrl ? (
              <a
                className={styles["created-at-link"]}
                href={postUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {createdAtText}
              </a>
            ) : (
              createdAtText
            )}
          </p>
        </div>
        {headerAction ? (
          <div className={styles["header-action"]}>{headerAction}</div>
        ) : null}
      </div>

      {text ? (
        <p className={styles.text}>
          <PostRichText
            text={text}
            facets={facets}
            highlightWords={highlightWords}
          />
        </p>
      ) : null}

      {video ? (
        <VideoPlayer video={video} postUrl={videoFallbackUrl} />
      ) : unsupportedVideo ? (
        <VideoUnavailable video={unsupportedVideo} postUrl={videoFallbackUrl} />
      ) : images.length > 0 ? (
        <ImageGallery
          images={images}
          interactive={imagesInteractive}
          overlayTitle={imageOverlayTitle}
        />
      ) : null}

      {linkCard ? (
        <PostLinkCard card={linkCard} overlay={linkCardOverlay} />
      ) : null}

      {quote ? <PostQuote quote={quote} /> : null}

      {sourceLinkUrl ? (
        <p className={styles["source-link"]}>
          <a href={sourceLinkUrl} target="_blank" rel="noopener noreferrer">
            {t("entry.detail.viewSource")}
          </a>
        </p>
      ) : null}

      {engagement ? (
        <div className={styles.engagement}>
          <PostEngagementStats {...engagement} />
        </div>
      ) : null}
    </div>
  )
}

export default PostBody
