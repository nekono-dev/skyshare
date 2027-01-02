/**
 * 下書き・予約画面の予約タブに、待機中の予約と失敗した予約を表示する。
 * - Chronosky の予約と、旧方式（Skyshare が投稿する方式）の残りの予約を並べる。旧方式は編集できず、取り消しだけができる。
 * - Chronosky の画面でも変更されるため、開くたびに取得し直す。接続できていなければ、空表示の代わりに設定へ案内する。
 * - 失敗した予約は折りたたみ、1 件を細い行で示す。フォームへの書き戻しだけができ、詳しくは Chronosky へ案内する。
 */
import { useCallback, useEffect, useState } from "react"
import { deleteSchedule, listSchedules } from "@/client/openapi/client"
import type { ListSchedules200ItemsItem } from "@/client/openapi/model"
import ConfirmDialog from "@/components/common/dialog/ConfirmDialog"
import Collapsible from "@/components/common/section/Collapsible"
import Loading from "@/components/common/Loading"
import { renderSlots } from "@/components/i18n/renderSlots"
import { CHRONOSKY_URL } from "@/lib/chronosky/service"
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
  /** 真なら Chronosky には問い合わせず、旧方式の予約だけを出す（予約投稿を一度も使っていないとき） */
  legacyOnly?: boolean
  /** 真なら、待機中の予約は取り消しだけができる（予約投稿を切っているとき） */
  cancelOnly?: boolean
  /** 待機中の予約、または失敗の予約の書き戻しが選ばれたとき */
  onSelect: (id: string) => void
  /** Chronosky に接続できていないときに、設定のページへ移る操作。渡すと案内とボタンを表示する */
  onOpenSettings?: () => void
}

export const Component = ({
  active,
  legacyOnly = false,
  cancelOnly = false,
  onSelect,
  onOpenSettings,
}: Props) => {
  const { t, raw } = useT()
  const locale = useLocale()
  const [items, setItems] = useState<Item[]>([])
  // Chronosky から取得できなかったか（旧方式の予約は表示する）
  const [disconnected, setDisconnected] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [errorKey, setErrorKey] = useState<PlainMessageKey | "">("")
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    try {
      const res = await listSchedules(
        legacyOnly ? { source: "legacy" } : undefined,
        // 応答が返らないまま、読み込み中で止まらないようにする
        { signal: AbortSignal.timeout(20_000) },
      )
      if (res.status !== 200) {
        setLoadFailed(true)
        return
      }
      setItems(res.data.items)
      setDisconnected(
        res.data.connection !== null && res.data.connection !== "ready",
      )
    } catch {
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [legacyOnly])

  useEffect(() => {
    if (!active) return
    setErrorKey("")
    void load()
  }, [active, load])

  /** 予約を取り消す、または履歴から削除する。失敗したら文言を表示し、競合なら一覧を取り直す */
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

  const cancelling = deleteTarget?.status === "pending"
  const pending = items.filter(item => item.status === "pending")
  const running = items.filter(item => item.status === "running")
  const failed = items.filter(item => item.status === "failed")

  /** 1行の実行時刻・件数・本文の冒頭。状態は見出しが示す */
  const summary = (item: Item) => (
    <>
      <span className={styles.meta}>
        <time dateTime={item.runAt}>{formatDateTime(item.runAt, locale)}</time>
        <span>{t("schedule.list.postCount", { count: item.postCount })}</span>
        {item.source === "legacy" && <span>{t("schedule.list.legacy")}</span>}
      </span>
      <span className={styles.preview}>{item.preview}</span>
    </>
  )

  /** 縮小画像（先頭の添付画像）があれば右に置き、左に 1 行の内容を並べる */
  const withThumbnail = (item: Item) =>
    item.thumbnailUrl !== null ? (
      <span className={styles["item-content-with-thumbnail"]}>
        <span className={styles["item-content"]}>{summary(item)}</span>
        <img
          className={styles.thumbnail}
          src={item.thumbnailUrl}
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
            {t("schedule.list.openSettings")}
          </button>
        </div>
      )}

      <div className={styles.error} role="alert" aria-live="polite">
        {errorKey ? t(errorKey) : ""}
      </div>

      {disconnected && !onOpenSettings && (
        <div className={styles.error} role="alert">
          {t("schedule.error.unavailable")}
        </div>
      )}

      {loadFailed && (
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

      {!onOpenSettings &&
        !disconnected &&
        !loading &&
        !loadFailed &&
        items.length === 0 && <p>{t("schedule.list.empty")}</p>}

      {pending.length > 0 && (
        <>
          <h3 className={styles["section-title"]}>
            {t("schedule.list.pendingTitle")}
          </h3>
          <ul className={styles.list}>
            {pending.map(item => (
              <li key={item.id} data-status={item.status}>
                {cancelOnly || item.source === "legacy" ? (
                  <div className={`${ui["base-card"]} ${styles.item}`}>
                    {withThumbnail(item)}
                    {item.source === "legacy" && (
                      <span className={styles.note}>
                        {t("schedule.list.legacyNote")}
                      </span>
                    )}
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={btn("white")}
                        onClick={() => setDeleteTarget(item)}
                      >
                        {t("schedule.list.cancel")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`${ui["base-card"]} ${styles.item} ${styles["item-button"]}`}
                    aria-label={`${t("schedule.list.edit")}: ${item.preview}`}
                    onClick={() => onSelect(item.id)}
                  >
                    {withThumbnail(item)}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {running.length > 0 && (
        <>
          <h3 className={styles["section-title"]}>
            {t("schedule.list.runningTitle")}
          </h3>
          <ul className={styles.list}>
            {running.map(item => (
              <li
                key={item.id}
                className={`${ui["base-card"]} ${styles.item}`}
                data-status={item.status}
              >
                {withThumbnail(item)}
              </li>
            ))}
          </ul>
        </>
      )}

      {failed.length > 0 && (
        <Collapsible
          className={styles.failed}
          label={
            <span className={styles.error}>
              {t("schedule.list.failedTitle", { count: failed.length })}
            </span>
          }
        >
          {failed.some(item => item.source === "chronosky") && (
            <a
              className={styles["failed-link"]}
              href={CHRONOSKY_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("schedule.list.failedLink")}
            </a>
          )}
          <ul className={styles["failed-list"]}>
            {failed.map(item => (
              <li
                key={item.id}
                className={styles["failed-item"]}
                data-status={item.status}
              >
                <div className={styles["item-content"]}>
                  {summary(item)}
                  {/* 旧方式の失敗は Chronosky で確かめられないため、理由をここに出す */}
                  {item.source === "legacy" && (
                    <span className={styles.note}>
                      {renderSlots(raw(failureMessageKey(item.lastError)), {
                        link: (
                          <a
                            href={CHRONOSKY_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {t("schedule.setting.chronoskyName")}
                          </a>
                        ),
                      })}
                    </span>
                  )}
                </div>
                <div className={styles["failed-actions"]}>
                  <button
                    type="button"
                    className={btn("white")}
                    aria-label={`${t("schedule.list.restoreAria")}: ${item.preview}`}
                    onClick={() => onSelect(item.id)}
                  >
                    {t("schedule.list.restore")}
                  </button>
                  {item.source === "legacy" && (
                    <button
                      type="button"
                      className={btn("white")}
                      onClick={() => setDeleteTarget(item)}
                    >
                      {t("schedule.list.deleteHistory")}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Collapsible>
      )}

      {loading && <Loading />}

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        ariaLabel={
          cancelling
            ? t("schedule.list.cancelTitle")
            : t("schedule.list.deleteTitle")
        }
        title={
          cancelling
            ? t("schedule.list.cancelTitle")
            : t("schedule.list.deleteTitle")
        }
        message={
          cancelling
            ? t("schedule.list.cancelMessage")
            : t("schedule.list.deleteMessage")
        }
        confirmLabel={
          cancelling
            ? t("schedule.list.cancel")
            : t("schedule.list.deleteConfirm")
        }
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
