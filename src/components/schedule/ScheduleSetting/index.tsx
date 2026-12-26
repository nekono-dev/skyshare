/**
 * 設定画面で予約投稿の認可状態と有効・無効を操作する。
 *
 * - 資格情報はサーバー側で管理し、実行中の予約がある場合は削除 API の拒否を表示して有効状態を保つ。
 * - 取得前・失敗時やゲスト表示中は操作できない。その間も、最後に分かっている登録状態（ヒント cookie）で ON/OFF を表示する。
 * - 登録状態の取得が 401 なら、セッションの期限切れとしてログインページへ移す（アカウント一覧の API は期限切れを検知しないため）。
 */
import { useEffect, useState } from "react"
import chronoskyLogo from "@/images/chronosky.svg"
import InlineIcon from "@/components/common/InlineIcon"
import { renderSlots } from "@/components/i18n/renderSlots"
import {
  deleteScheduleCredential,
  listSchedules,
} from "@/client/openapi/client"
import ConfirmDialog from "@/components/common/dialog/ConfirmDialog"
import CredentialDialog from "@/components/schedule/CredentialDialog"
import SettingList from "@/components/settings/SettingList"
import styles from "./index.module.css"
import ui from "@/styles/ui.module.css"
import { isGuestModeRequested } from "@/lib/guestMode"
import { useT } from "@/components/i18n/useTranslation"
import { deferMessage, type DeferredMessage } from "@/lib/i18n/translate"
import { readScheduleHint } from "@/lib/schedule/availabilityHint"
import { scheduleErrorKey } from "@/lib/schedule/scheduleErrorKey"
import {
  notifyScheduleCredentialChange,
  useScheduleAvailability,
} from "./useScheduleAvailability"

export const Component = () => {
  const translator = useT()
  const { t, raw } = translator
  const guestMode = isGuestModeRequested()
  const { registered, unauthorized } = useScheduleAvailability(!guestMode, true)
  useEffect(() => {
    if (unauthorized) window.location.href = "/login/"
  }, [unauthorized])
  // 登録状態の取得前・失敗時に表示する値。サーバー描画と食い違わないよう初期値は固定し、
  // ヒント cookie はマウント後に読む
  const [hintRegistered, setHintRegistered] = useState(false)
  useEffect(() => {
    if (guestMode || registered !== null) return
    setHintRegistered(readScheduleHint(document.cookie)?.registered ?? false)
  }, [guestMode, registered])
  const [credentialOpen, setCredentialOpen] = useState(false)
  const [disableCount, setDisableCount] = useState<{
    pending: number
    failed: number
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{
    message: DeferredMessage
    error: boolean
  } | null>(null)

  /** 登録状態の変更を、このスイッチと同じページの投稿フォームへ反映する（通知で全員が取り直す） */
  const changed = () => {
    notifyScheduleCredentialChange()
  }

  /**
   * オフにする前に、削除される待機中の予約と失敗の履歴の件数を数えて確認を開く。
   * 一覧を続きまで取得して数える。取得に失敗したら、確認を開かずにエラーを表示する。
   */
  const confirmDisable = async () => {
    setStatus(null)
    try {
      const count = { pending: 0, failed: 0 }
      let cursor: string | undefined
      do {
        const res = await listSchedules({ limit: 50, cursor })
        if (res.status !== 200) {
          setStatus({
            message: deferMessage(scheduleErrorKey(res.status)),
            error: true,
          })
          return
        }
        for (const item of res.data.items) {
          if (item.status === "pending") count.pending += 1
          if (item.status === "failed") count.failed += 1
        }
        cursor = res.data.cursor
      } while (cursor)
      setDisableCount(count)
    } catch {
      setStatus({ message: deferMessage("error.network"), error: true })
    }
  }

  /** 確認の承諾後に認証情報を削除する。実行中の予約があると 409 になり、オンのまま残る */
  const disable = async () => {
    setBusy(true)
    try {
      const res = await deleteScheduleCredential()
      if (res.status !== 200) {
        const code = "error" in res.data ? res.data.error : undefined
        setStatus({
          message: deferMessage(scheduleErrorKey(res.status, code)),
          error: true,
        })
        return
      }
      const deleted = res.data.cancelled + res.data.deletedHistory
      setStatus({
        message:
          deleted > 0
            ? {
                format: tr =>
                  tr.t("schedule.setting.disabledWithDelete", {
                    count: deleted,
                  }),
              }
            : deferMessage("schedule.setting.disabled"),
        error: false,
      })
      changed()
    } catch {
      setStatus({ message: deferMessage("error.network"), error: true })
    } finally {
      setBusy(false)
      setDisableCount(null)
    }
  }

  /** オフの確認の文言。削除される待機中の予約と失敗の履歴の有無で選ぶ */
  const disableMessage = (
    count: { pending: number; failed: number } | null,
  ) => {
    if (!count) return ""
    const { pending, failed } = count
    if (pending > 0 && failed > 0)
      return t("schedule.setting.disableMessage", { pending, failed })
    if (pending > 0)
      return t("schedule.setting.disableMessagePending", { count: pending })
    if (failed > 0)
      return t("schedule.setting.disableMessageFailed", { count: failed })
    return t("schedule.setting.disableMessageNone")
  }

  return (
    <>
      <SettingList
        items={[
          {
            key: "scheduledPost",
            // 試験提供の印をラベルの左に置く。アクセシブルネームは印を含めず機能名にする
            label: (
              <span className={styles["label-with-beta"]}>
                <span className={styles.beta}>{t("common.beta")}</span>
                {t("schedule.setting.label")}
              </span>
            ),
            ariaLabel: t("schedule.setting.label"),
            description: renderSlots(raw("schedule.setting.description"), {
              image: (
                <InlineIcon
                  name="image"
                  alt={t("schedule.setting.mediaImageAlt")}
                />
              ),
            }),
            checked: !guestMode && (registered ?? hintRegistered),
            disabled: guestMode || registered === null || busy,
            onCheckedChange: next => {
              if (next) {
                setStatus(null)
                setCredentialOpen(true)
              } else {
                void confirmDisable()
              }
            },
          },
        ]}
      />
      <p className={styles.chronosky} data-testid="schedule-chronosky">
        {renderSlots(raw("schedule.setting.chronoskyLead"), {
          video: (
            <InlineIcon
              name="video"
              alt={t("schedule.setting.mediaVideoAlt")}
            />
          ),
          // ロゴはリンクの直前に文中へ埋め込む（装飾のため alt は空）
          link: (
            <>
              <img
                src={chronoskyLogo.src}
                width={18}
                height={18}
                alt=""
                className={styles["chronosky-logo"]}
              />
              <a
                href="https://chronosky.app/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("schedule.setting.chronoskyAria")}
              >
                {t("schedule.setting.chronoskyName")}
              </a>
            </>
          ),
        })}
      </p>
      {status && (
        <p
          role="status"
          aria-live="polite"
          style={{ color: status.error ? "var(--color-red-text)" : undefined }}
        >
          {status.message.format(translator)}
        </p>
      )}
      <CredentialDialog
        open={credentialOpen}
        onClose={() => setCredentialOpen(false)}
      />
      <ConfirmDialog
        open={disableCount !== null}
        onClose={() => setDisableCount(null)}
        ariaLabel={t("schedule.setting.disableTitle")}
        title={t("schedule.setting.disableTitle")}
        message={disableMessage(disableCount)}
        confirmLabel={t("schedule.setting.disableConfirm")}
        confirmVariant="red"
        onConfirm={() => disable()}
        loading={
          busy ? { message: t("schedule.setting.disableTitle") } : undefined
        }
      />
    </>
  )
}
export default Component
