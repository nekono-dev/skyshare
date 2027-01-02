/**
 * Chronosky で予約できるかを表示し、足りない手順（登録・権限の許可・スケジューラの認可）を案内する。
 *
 * - スケジューラの認可の状態が分からないときは、使える状態でも確認を促す。
 * - ゲスト表示では通信せず、何も表示しない。
 */
import { useCallback, useEffect, useRef, useState } from "react"
import {
  getScheduleConnection,
  startSessionAuthorization,
} from "@/client/openapi/client"
import type { GetScheduleConnection200 } from "@/client/openapi/model"
import { renderSlots } from "@/components/i18n/renderSlots"
import { useLocale, useT } from "@/components/i18n/useTranslation"
import SchedulerNotice from "@/components/schedule/SchedulerNotice"
import { formatDateTime } from "@/lib/i18n/format"
import { SCHEDULE_CHANGE_EVENT } from "@/components/schedule/ScheduleSetting/useScheduleAvailability"
import { CHRONOSKY_URL } from "@/lib/chronosky/service"
import { isGuestModeRequested } from "@/lib/guestMode"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import styles from "./index.module.css"
import ui from "@/styles/ui.module.css"

type Props = {
  /** 認可の画面へ移る。テストで差し替えられるよう、既定は `location.assign` */
  navigate?: (url: string) => void
  /** 予約を使えると分かったとき */
  onReady?: () => void
  /** 確認中と、使えるときは文を出さず、手順が足りないときだけ案内するか */
  quiet?: boolean
}

export const Component = ({
  navigate = url => window.location.assign(url),
  onReady,
  quiet = false,
}: Props) => {
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  const { t, raw } = useT()
  const locale = useLocale()
  const guestMode = isGuestModeRequested()
  const [connection, setConnection] = useState<GetScheduleConnection200 | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const [errorKey, setErrorKey] = useState<PlainMessageKey | "">("")
  // 古い応答で新しい結果を上書きしないための通し番号
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestRef.current
    setErrorKey("")
    setConnection(null)
    try {
      const res = await getScheduleConnection()
      if (id !== requestRef.current) return
      if (res.status === 200) {
        setConnection(res.data)
        if (res.data.state === "ready") onReadyRef.current?.()
      } else
        setErrorKey(res.status === 401 ? "error.unauthorized" : "error.network")
    } catch {
      if (id === requestRef.current) setErrorKey("error.network")
    }
  }, [])

  useEffect(() => {
    if (guestMode) return
    void load()
    const reload = () => void load()
    window.addEventListener(SCHEDULE_CHANGE_EVENT, reload)
    return () => {
      requestRef.current += 1
      window.removeEventListener(SCHEDULE_CHANGE_EVENT, reload)
    }
  }, [guestMode, load])

  /** Chronosky の権限を加えて、Bluesky の許可を取り直す */
  const authorize = async () => {
    setBusy(true)
    setErrorKey("")
    try {
      const res = await startSessionAuthorization({
        returnTo: `${window.location.pathname}${window.location.search}`,
        chronosky: true,
      })
      if (res.status === 200) {
        navigate(res.data.url)
        // 投稿フォームでは、書きかけの確認でやめて戻ることがある
        setBusy(false)
        return
      }
      setErrorKey(
        res.status === 401
          ? "error.unauthorized"
          : "schedule.credential.startFailed",
      )
    } catch {
      setErrorKey("error.network")
    }
    setBusy(false)
  }

  if (guestMode) return null
  const authorization = connection?.authorization

  const link = (
    <a href={CHRONOSKY_URL} target="_blank" rel="noopener noreferrer">
      {t("schedule.setting.chronoskyName")}
    </a>
  )

  return (
    <section
      className={`${styles.connection} ${quiet ? styles.quiet : ""}`}
      aria-label={t("schedule.connection.title")}
      data-testid="chronosky-connection"
      data-state={connection?.state ?? (errorKey ? "error" : "loading")}
    >
      <SchedulerNotice authorization={authorization} />
      <p className={styles.note} aria-live="polite">
        {errorKey
          ? t(errorKey)
          : !connection
            ? t("schedule.connection.loading")
            : authorization
              ? t("schedule.connection.connected") +
                (authorization.authorized && authorization.expiresAt
                  ? t("schedule.scheduler.validUntil", {
                      date: formatDateTime(authorization.expiresAt, locale, {
                        dateStyle: "medium",
                      }),
                    })
                  : "")
              : renderSlots(raw(`schedule.connection.${connection.state}`), {
                  link,
                })}
      </p>
      {connection?.state === "unavailable" && connection.code && (
        <p className={styles.note}>
          {t("schedule.connection.code", { code: connection.code })}
        </p>
      )}
      <div className={styles.actions}>
        {connection?.state === "permissionRequired" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void authorize()}
            className={`${ui["base-button"]} ${ui["text-button"]} ${ui["blue-button"]}`}
          >
            {t("schedule.connection.authorize")}
          </button>
        )}
        {(errorKey || (connection && connection.state !== "ready")) && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void load()}
            className={`${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]}`}
          >
            {t("schedule.connection.recheck")}
          </button>
        )}
      </div>
    </section>
  )
}

export default Component
