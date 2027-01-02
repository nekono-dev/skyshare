/**
 * 投稿をフィードへ加えた結果を、画面の下に知らせる。全ページ共通で置く。
 *
 * - 成功は少しの間だけ出し、失敗は、試し直すか閉じるまで残す。
 */
import { useSyncExternalStore } from "react"
import PanelIconButton from "@/components/common/section/PanelIconButton"
import { renderSlots } from "@/components/i18n/renderSlots"
import { useT } from "@/components/i18n/useTranslation"
import {
  addToFeed,
  dismissFeedAdd,
  getFeedAdds,
  subscribeFeedAdds,
  type FeedAdd,
} from "@/lib/bluefeed/feedAdd"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

const NONE: readonly FeedAdd[] = []

const FeedAddNotice = () => {
  const { t, raw } = useT()
  const adds = useSyncExternalStore(subscribeFeedAdds, getFeedAdds, () => NONE)
  const shown = adds.filter(({ status }) => status !== "adding")
  return (
    <div className={styles.area} aria-live="polite">
      {shown.map(({ postUri, feed, status, reason = "unavailable" }) => (
        <div
          key={postUri}
          className={styles.notice}
          data-status={status}
          data-testid="feed-add-notice"
        >
          <p className={styles.text}>
            {status === "added" ? (
              t("bluefeed.add.added", { name: feed.name })
            ) : (
              <>
                {t("bluefeed.add.failed", { name: feed.name })}{" "}
                {renderSlots(raw(`bluefeed.add.reason.${reason}`), {
                  link: (
                    <a href="/accounts/">{t("bluefeed.reauthorize.link")}</a>
                  ),
                })}
              </>
            )}
          </p>
          {status === "failed" && (
            <button
              type="button"
              className={`${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]} ${styles.retry}`}
              onClick={() => void addToFeed(feed, postUri)}
            >
              {t("bluefeed.retry")}
            </button>
          )}
          <PanelIconButton
            kind="close"
            ariaLabel={t("common.close")}
            onClick={() => dismissFeedAdd(postUri)}
          />
        </div>
      ))}
    </div>
  )
}

export default FeedAddNotice
