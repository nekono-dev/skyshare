/**
 * Chronosky で予約できるかを表示し、足りない手順（登録・権限の許可・スケジューラの認可）を案内する。
 *
 * - スケジューラの認可の有無は API から分からず、未認可でも予約は受理されるため、使える状態でも必ず案内する。
 * - ゲスト表示では通信せず、何も表示しない。
 */
import { useCallback, useEffect, useRef, useState } from "react"
import {
  getScheduleConnection,
  startSessionAuthorization,
} from "@/client/openapi/client"
import type { GetScheduleConnection200 } from "@/client/openapi/model"
import { renderSlots } from "@/components/i18n/renderSlots"
import { useT } from "@/components/i18n/useTranslation"
import { SCHEDULE_CREDENTIAL_EVENT } from "@/components/schedule/ScheduleSetting/useScheduleAvailability"
import { CHRONOSKY_URL } from "@/lib/chronosky/service"
import { isGuestModeRequested } from "@/lib/guestMode"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import styles from "./index.module.css"
import ui from "@/styles/ui.module.css"

type Props = {
  /** 認可の画面へ移る。テストで差し替えられるよう、既定は `location.assign` */
  navigate?: (url: string) => void
}

export const Component = ({
  navigate = url => window.location.assign(url),
}: Props) => {
  const { t, raw } = useT()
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
      if (res.status === 200) setConnection(res.data)
      else
        setErrorKey(res.status === 401 ? "error.unauthorized" : "error.network")
    } catch {
      if (id === requestRef.current) setErrorKey("error.network")
    }
  }, [])

  useEffect(() => {
    if (guestMode) return
    void load()
    const reload = () => void load()
    window.addEventListener(SCHEDULE_CREDENTIAL_EVENT, reload)
    return () => {
      requestRef.current += 1
      window.removeEventListener(SCHEDULE_CREDENTIAL_EVENT, reload)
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
        // 画面が移るまでは押せないままにする
        navigate(res.data.url)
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

  const link = (
    <a href={CHRONOSKY_URL} target="_blank" rel="noopener noreferrer">
      {t("schedule.setting.chronoskyName")}
    </a>
  )

  return (
    <section
      className={styles.connection}
      aria-label={t("schedule.connection.title")}
      data-testid="chronosky-connection"
      data-state={connection?.state ?? (errorKey ? "error" : "loading")}
    >
      <p className={styles.note} aria-live="polite">
        {errorKey
          ? t(errorKey)
          : !connection
            ? t("schedule.connection.loading")
            : renderSlots(raw(`schedule.connection.${connection.state}`), {
                link,
              })}
      </p>
      {connection?.state === "ready" && connection.limits && (
        <>
          <p className={styles.note}>
            {t("schedule.connection.usage", {
              pending: connection.usage?.pending ?? 0,
              maxPending: connection.limits.maxPending,
              monthly: connection.usage?.monthly ?? 0,
              maxMonthly: connection.limits.maxMonthly,
            })}
          </p>
          <p className={styles.note}>
            {renderSlots(raw("schedule.connection.scheduler"), { link })}
          </p>
        </>
      )}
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
