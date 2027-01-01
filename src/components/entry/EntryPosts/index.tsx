/**
 * Entry のページの投稿を並べる。最初の投稿は画像・動画を主役にし、作者と本文をその脇に置く。
 *
 * - スマホは上から画像・説明・スレッドの続き。広い画面では左に画像を縦に並べ、右に説明と続きを置く。
 * - 最初の投稿に画像も動画もなければ、すべての投稿を同じカードで並べる。
 */
import { useT } from "@/components/i18n/useTranslation"
import EntryMedia from "@/components/entry/EntryPosts/EntryMedia"
import PostBody from "@/components/timeline/PostBody"
import type { PostFacet } from "@/lib/atproto/richTextSegments"
import type { SourceImage, SourceVideo } from "@/lib/entry/entry"
import type { PostLinkCard, PostQuote } from "@/lib/entry/postEmbedView"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

export type EntryPostView = {
  /** 元の投稿のページ。お試しの投稿には無い */
  webUrl?: string
  author: { handle: string; displayName?: string; avatar?: string }
  /** ISO文字列。表示整形は PostBody が行う */
  createdAt: string
  text: string
  /** 本文の facets（メンション・ハッシュタグ・URLのリンク表示に使う） */
  facets?: PostFacet[]
  images: SourceImage[]
  /** 外部リンクの埋め込み */
  linkCard?: PostLinkCard
  /** 引用（画像・動画との併用を含む） */
  quote?: PostQuote
  /** 動画投稿の動画（再生可能） */
  video?: SourceVideo
  /** 利用不可の動画（再生不可の表示のみ） */
  unsupportedVideo?: SourceVideo
  engagement: {
    likeCount: number
    repostCount: number
    replyCount: number
    quoteCount: number
  }
}

type CardProps = {
  post: EntryPostView
  /** 画像・動画を別の場所に出すため、カードから除くか */
  withoutMedia?: boolean
}

const EntryPostCard = ({ post, withoutMedia = false }: CardProps) => (
  <div className={`${ui["base-card"]} ${styles["post-card"]}`}>
    <PostBody
      author={post.author}
      createdAt={post.createdAt}
      text={post.text}
      facets={post.facets}
      images={withoutMedia ? [] : post.images}
      video={withoutMedia ? undefined : post.video}
      unsupportedVideo={withoutMedia ? undefined : post.unsupportedVideo}
      videoFallbackUrl={post.webUrl}
      postUrl={post.webUrl}
      sourceLinkUrl={post.webUrl}
      linkCard={post.linkCard}
      quote={post.quote}
      engagement={post.engagement}
    />
  </div>
)

const EntryPostList = ({ posts }: { posts: EntryPostView[] }) => (
  <ol className={styles["post-list"]}>
    {posts.map((post, index) => (
      <li key={`${post.createdAt}-${index}`} className={styles["post-item"]}>
        <EntryPostCard post={post} />
      </li>
    ))}
  </ol>
)

/**
 * 投稿を描画する。
 *
 * Input: `posts`: スレッドの投稿（起点が先頭。1 件以上）
 * Output: 最初の投稿に画像か動画があれば、それを主役にした配置。なければカードの一覧
 */
const EntryPosts = ({ posts }: { posts: EntryPostView[] }) => {
  const { t } = useT()
  const [root, ...replies] = posts
  const hasMedia =
    root.images.length > 0 || !!root.video || !!root.unsupportedVideo
  if (!hasMedia) return <EntryPostList posts={posts} />

  return (
    <div className={styles.layout}>
      <EntryMedia
        images={root.images}
        video={root.video}
        unsupportedVideo={root.unsupportedVideo}
        postUrl={root.webUrl}
      />
      <div className={styles.side} data-testid="entry-side">
        <EntryPostCard post={root} withoutMedia />
        {replies.length > 0 ? (
          <section className={styles.replies}>
            <h2 className={styles["replies-title"]}>
              {t("entry.detail.threadRest")}
            </h2>
            <EntryPostList posts={replies} />
          </section>
        ) : null}
      </div>
    </div>
  )
}

export default EntryPosts
