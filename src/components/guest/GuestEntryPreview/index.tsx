/**
 * お試しで投稿した内容の、共有リンクのページを模擬表示する。
 *
 * 内容は投稿したタブから受け取るため、サーバーで描画する `EntryDetailView` は使えない。
 * 見た目を揃えるため、投稿の部品とスタイルは同じものを使う。
 */
import { useEffect, useState } from "react"
import Loading from "@/components/common/Loading"
import EntryPostedAt from "@/components/entry/EntryDetailView/EntryPostedAt"
import entryStyles from "@/components/entry/EntryDetailView/index.module.css"
import GuestNotice from "@/components/guest/GuestNotice"
import { useT } from "@/components/i18n/useTranslation"
import PostBody from "@/components/timeline/PostBody"
import PostRichText from "@/components/timeline/PostRichText"
import { requestGuestSample, type GuestSample } from "@/lib/guest"
import ui from "@/styles/ui.module.css"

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

  const { thread, entry } = sample
  return (
    <>
      <GuestNotice messageKey="entry.detail.guestNotice" />
      <article className={entryStyles.container}>
        <ol className={entryStyles["post-list"]}>
          {[thread.rootPost, ...thread.replies].map(post => (
            <li key={post.uri} className={entryStyles["post-item"]}>
              <div className={`${ui["base-card"]} ${entryStyles["post-card"]}`}>
                <PostBody
                  author={post.author}
                  createdAt={post.indexedAt}
                  text={post.text}
                  facets={post.facets}
                  images={post.images}
                  video={post.video}
                  linkCard={post.linkCard}
                  engagement={{
                    likeCount: 0,
                    repostCount: 0,
                    replyCount:
                      post === thread.rootPost ? thread.replies.length : 0,
                    quoteCount: 0,
                  }}
                />
              </div>
            </li>
          ))}
        </ol>
        <section className={`${ui["base-card"]} ${entryStyles["header-card"]}`}>
          <div className={entryStyles["entry-meta"]}>
            <strong className={entryStyles["entry-label"]}>
              {t("entry.detail.cardLabel")}
            </strong>
            <p className={entryStyles["posted-at"]}>
              <EntryPostedAt createdAt={entry.createdAt} />
            </p>
          </div>
          {entry.caption ? (
            <p className={entryStyles["body-text"]}>
              <PostRichText text={entry.caption} />
            </p>
          ) : null}
          <img
            className={entryStyles.visual}
            src={entry.visualUrl}
            alt={entry.heading ?? ""}
            data-testid="entry-visual"
          />
        </section>
      </article>
    </>
  )
}

export default GuestEntryPreview
