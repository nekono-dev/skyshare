/**
 * お試しで投稿した内容の、共有リンクのページを模擬表示する。
 *
 * 内容は投稿したタブから受け取るため、サーバーで描画する `EntryDetailView` は使えない。
 * 見た目を揃えるため、投稿の部品とスタイルは同じものを使う。
 */
import { useEffect, useState } from "react"
import Loading from "@/components/common/Loading"
import EntryPosts from "@/components/entry/EntryPosts"
import entryStyles from "@/components/entry/EntryDetailView/index.module.css"
import GuestNotice from "@/components/guest/GuestNotice"
import { useT } from "@/components/i18n/useTranslation"
import { requestGuestSample, type GuestSample } from "@/lib/guest"

type Props = {
  /** お試しで作った共有リンクのレコードキー */
  rkey: string
}

const GuestEntryPreview = ({ rkey }: Props) => {
  const { t } = useT()
  // undefined は問い合わせ中、null は投稿したタブから応答が無かったとき
  const [sample, setSample] = useState<GuestSample | null | undefined>()

  useEffect(() => {
    let cancelled = false
    void requestGuestSample(rkey).then(found => {
      if (!cancelled) setSample(found)
    })
    return () => {
      cancelled = true
    }
  }, [rkey])

  if (sample === undefined) return <Loading message={t("common.loading")} />
  if (!sample?.entry) {
    return <GuestNotice messageKey="entry.detail.guestExpired" />
  }

  const { thread } = sample
  const posts = [thread.rootPost, ...thread.replies]
  return (
    <>
      <GuestNotice messageKey="entry.detail.guestNotice" />
      <article className={entryStyles.container}>
        <EntryPosts
          posts={posts.map((post, index) => ({
            ...post,
            createdAt: post.indexedAt,
            // お試しの投稿は Bluesky に無いため、元の投稿へのリンクを出さない
            webUrl: undefined,
            engagement: {
              likeCount: 0,
              repostCount: 0,
              replyCount: index === 0 ? thread.replies.length : 0,
              quoteCount: 0,
            },
          }))}
        />
      </article>
    </>
  )
}

export default GuestEntryPreview
