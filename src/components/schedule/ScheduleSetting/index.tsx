/**
 * 設定画面で予約投稿の有効・無効を切り替え、Chronosky との接続の状態を案内する。
 *
 * - 有効にするまで Chronosky には問い合わせない。
 * - 無効にしても、登録済みの予約は Chronosky に残り、予定どおり投稿される。
 */
import { useEffect, useState } from "react"
import chronoskyLogo from "@/images/chronosky.svg"
import InlineIcon from "@/components/common/InlineIcon"
import { renderSlots } from "@/components/i18n/renderSlots"
import ChronoskyConnection from "@/components/schedule/ChronoskyConnection"
import SettingList from "@/components/settings/SettingList"
import styles from "./index.module.css"
import { CHRONOSKY_URL } from "@/lib/chronosky/service"
import { isGuestModeRequested } from "@/lib/guestMode"
import {
  readScheduleEnabledSetting,
  writeScheduleEnabledSetting,
} from "@/lib/settings/scheduleSettings"
import { useT } from "@/components/i18n/useTranslation"
import { notifyScheduleChange } from "./useScheduleAvailability"

export const Component = () => {
  const { t, raw } = useT()
  const guestMode = isGuestModeRequested()
  // SSR と最初の描画をそろえるため、保存した値はマウント後に読む
  const [enabled, setEnabled] = useState<boolean | null>(null)
  // 無効にした直後だけ、予約が残ることを伝える
  const [turnedOff, setTurnedOff] = useState(false)
  useEffect(() => {
    setEnabled(readScheduleEnabledSetting())
  }, [])

  const change = (next: boolean) => {
    writeScheduleEnabledSetting(next)
    setEnabled(next)
    setTurnedOff(!next)
    notifyScheduleChange()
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
            checked: !guestMode && enabled === true,
            disabled: guestMode || enabled === null,
            onCheckedChange: change,
          },
        ]}
      />
      {enabled && <ChronoskyConnection />}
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
                href={CHRONOSKY_URL}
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
      {turnedOff && (
        <p role="status" aria-live="polite">
          {t("schedule.setting.disabled")}
        </p>
      )}
    </>
  )
}
export default Component
