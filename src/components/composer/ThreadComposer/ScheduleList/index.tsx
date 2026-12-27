/**
 * 下書き・予約画面の予約タブに、待機中の予約と実行履歴を表示する。
 * - 成功した予約は履歴に含めない。
 * - 予約機能が無効な場合は一覧の空表示を出さず、設定への案内を表示する。
 * - 待機中と失敗の行は、先頭の添付画像があれば縮小表示を右に添える。
 */
import { useCallback, useEffect, useState } from "react"
import { deleteSchedule, listSchedules } from "@/client/openapi/client"
import type { ListSchedules200ItemsItem } from "@/client/openapi/model"
import ConfirmDialog from "@/components/common/dialog/ConfirmDialog"
import InfiniteScrollSentinel from "@/components/common/list/InfiniteScrollSentinel"
import Loading from "@/components/common/Loading"
import { formatDateTime } from "@/lib/i18n/format"
import { useLocale, useT } from "@/components/i18n/useTranslation"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import {
  failureMessageKey,
  scheduleErrorKey,
} from "@/lib/schedule/scheduleErrorKey"
import styles from "./index.module.css"
import ui from "@/styles/ui.module.css"

type Item = ListSchedules200ItemsItem

type Props = {
  /** タブが選ばれているか。選ばれるたびに一覧を取得し直す */
  active: boolean
  /** 待機中の予約、または失敗の予約の書き戻しが選ばれたとき */
  onSelect: (id: string) => void
  /** 予約投稿が無効のときに設定のページへ移る操作。渡すと案内とボタンを表示する */
  onOpenSettings?: () => void
}

export const Component = ({ active, onSelect, onOpenSettings }: Props) => {
  const { t } = useT()
  const locale = useLocale()
  const [items, setItems] = useState<Item[]>([])
  const [cursor, setCursor] = useState<string | undefined>()
  const [loading, setLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [errorKey, setErrorKey] = useState<PlainMessageKey | "">("")
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null)

  /** 一覧を取得する。`next` があれば続きを末尾に足し、無ければ置き換える */
  const load = useCallback(async (next?: string) => {
    setLoading(true)
    setLoadFailed(false)
    try {
      const res = await listSchedules({ limit: 20, cursor: next })
      if (res.status !== 200) {
        setLoadFailed(true)
        return
      }
      setItems(current =>
        next ? [...current, ...res.data.items] : res.data.items,
      )
      setCursor(res.data.cursor)
    } catch {
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  /** 続きを取得する。取得中と、続きが無いときは何もしない */
  const loadMore = () => {
    if (cursor && !loading) void load(cursor)
  }

  useEffect(() => {
    if (!active) return
    setErrorKey("")
    void load()
  }, [active, load])

  /** 終了した予約を履歴から削除する。失敗したら文言を表示し、競合なら一覧を取り直す */
  const remove = async (item: Item) => {
    setErrorKey("")
    try {
      const res = await deleteSchedule(item.id)
      if (res.status !== 200) {
        setErrorKey(
          scheduleErrorKey(
            res.status,
            "error" in res.data ? res.data.error : undefined,
          ),
        )
        if (res.status === 409) void load()
        return
      }
      setItems(current => current.filter(i => i.id !== item.id))
    } catch {
      setErrorKey("error.network")
    }
  }

  const btn = (variant: "white" | "blue") =>
    `${ui["base-button"]} ${ui["text-button"]} ${ui[`${variant}-button`]}`

  const pending = items.filter(item => item.status === "pending")
  const history = items.filter(item => item.status !== "pending")

  /** 1行の状態・実行時刻・件数・本文の冒頭。待機中は見出しが状態を示すため、状態は出さない */
  const summary = (item: Item) => (
    <>
      <span className={styles.meta}>
        {item.status !== "pending" && (
          <strong>{t(`schedule.status.${item.status}`)}</strong>
        )}
        <time dateTime={item.runAt}>{formatDateTime(item.runAt, locale)}</time>
        <span>{t("schedule.list.postCount", { count: item.postCount })}</span>
      </span>
      <span className={styles.preview}>{item.preview}</span>
    </>
  )

  /** 縮小画像（先頭の添付画像）があれば右に置き、左に 1 行の内容を並べる。実行中は画像を取得できないため出さない */
  const withThumbnail = (item: Item) =>
    item.thumbnailIndex !== null &&
    (item.status === "pending" || item.status === "failed") ? (
      <span className={styles["item-content-with-thumbnail"]}>
        <span className={styles["item-content"]}>{summary(item)}</span>
        <img
          className={styles.thumbnail}
          src={`/v2/schedules/${item.id}/images/${item.thumbnailIndex}`}
          alt=""
          loading="lazy"
          decoding="async"
        />
      </span>
    ) : (
      summary(item)
    )

  return (
    <div data-testid="schedule-list">
      {onOpenSettings && (
        <div className={styles.disabled} data-testid="schedule-list-disabled">
          <p>{t("schedule.unavailableDisabled")}</p>
          <button
            type="button"
            className={btn("blue")}
            onClick={onOpenSettings}
          >
            {t("schedule.setupGuide.open")}
          </button>
        </div>
      )}

      <div className={styles.error} role="alert" aria-live="polite">
        {errorKey ? t(errorKey) : ""}
      </div>

      {loadFailed && items.length === 0 && (
        <div className={styles.error} role="alert">
          {t("schedule.list.loadFailed")}{" "}
          <button
            type="button"
            className={btn("white")}
            onClick={() => void load()}
          >
            {t("schedule.list.reload")}
          </button>
        </div>
      )}

      {!onOpenSettings && !loading && !loadFailed && items.length === 0 && (
        <p>{t("schedule.list.empty")}</p>
      )}

      {pending.length > 0 && (
        <>
          <h3 className={styles["section-title"]}>
            {t("schedule.list.pendingTitle")}
          </h3>
          <ul className={styles.list}>
            {pending.map(item => (
              <li key={item.id} data-status={item.status}>
                <button
                  type="button"
                  className={`${ui["base-card"]} ${styles.item} ${styles["item-button"]}`}
                  aria-label={`${t("schedule.list.edit")}: ${item.preview}`}
                  onClick={() => onSelect(item.id)}
                >
                  {withThumbnail(item)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {history.length > 0 && (
        <>
          <h3 className={styles["section-title"]}>
            {t("schedule.list.historyTitle")}
          </h3>
          <ul className={styles.list}>
            {history.map(item => (
              <li
                key={item.id}
                className={`${ui["base-card"]} ${styles.item}`}
                data-status={item.status}
              >
                {withThumbnail(item)}
                {item.status === "failed" && (
                  <div className={styles.error}>
                    {t(failureMessageKey(item.lastError))}
                  </div>
                )}
                {item.status === "failed" && (
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={btn("blue")}
                      onClick={() => onSelect(item.id)}
                    >
                      {t("schedule.list.restore")}
                    </button>
                    <button
                      type="button"
                      className={btn("white")}
                      onClick={() => setDeleteTarget(item)}
                    >
                      {t("schedule.list.deleteHistory")}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {items.length === 0 && loading && <Loading />}
      {items.length > 0 && (
        <InfiniteScrollSentinel
          hasMore={cursor !== undefined}
          loadingMore={loading}
          onLoadMore={loadMore}
          error={loadFailed ? t("schedule.list.loadFailed") : undefined}
          onRetry={loadMore}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        ariaLabel={t("schedule.list.deleteTitle")}
        title={t("schedule.list.deleteTitle")}
        message={t("schedule.list.deleteMessage")}
        confirmLabel={t("schedule.list.deleteConfirm")}
        confirmVariant="red"
        onConfirm={async () => {
          const target = deleteTarget
          setDeleteTarget(null)
          if (target) await remove(target)
        }}
      />
    </div>
  )
}
export default Component
