/**
 * Chronosky が予約を代わりに投稿するための「スケジューラー認可」が、足りないときだけ知らせる。
 *
 * - 認可がなくても予約は受け付けられ、後から認可すれば投稿されるため、予約は止めない。
 */
import { renderSlots } from "@/components/i18n/renderSlots"
import { useLocale, useT } from "@/components/i18n/useTranslation"
import type { GetScheduleConnection200 } from "@/client/openapi/model"
import { notifyScheduleChange } from "@/components/schedule/ScheduleSetting/useScheduleAvailability"
import { CHRONOSKY_URL } from "@/lib/chronosky/service"
import { formatDateTime } from "@/lib/i18n/format"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

export type SchedulerAuthorization = NonNullable<
  GetScheduleConnection200["authorization"]
>

type Props = {
  /** 認可の状態。分からなければ undefined（未認可とは扱わない） */
  authorization: SchedulerAuthorization | undefined
  /** 予約日時。渡すと、それより前に認可の期限が切れるときも知らせる */
  runAt?: Date | null
}

const SchedulerNotice = ({ authorization, runAt }: Props) => {
  const { t, raw } = useT()
  const locale = useLocale()
  if (!authorization) return null
  const { authorized, expiresAt, url } = authorization
  const expiresEarly =
    !!runAt && !!expiresAt && Date.parse(expiresAt) < runAt.getTime()
  if (authorized && !expiresEarly) return null
  const link = (
    <a href={url ?? CHRONOSKY_URL} target="_blank" rel="noopener noreferrer">
      {t("schedule.scheduler.link")}
    </a>
  )
  return (
    <div
      role="alert"
      className={styles.notice}
      data-testid="schedule-scheduler-notice"
    >
      <p className={styles.text}>
        {authorized && expiresAt
          ? renderSlots(raw("schedule.scheduler.expiresEarly"), {
              link,
              date: formatDateTime(expiresAt, locale),
            })
          : renderSlots(raw("schedule.scheduler.unauthorized"), { link })}
      </p>
      <button
        type="button"
        className={`${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]}`}
        onClick={notifyScheduleChange}
      >
        {t("schedule.connection.recheck")}
      </button>
    </div>
  )
}

export default SchedulerNotice
