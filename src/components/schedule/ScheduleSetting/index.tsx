/**
 * 予約投稿のスイッチと、Chronosky との接続の状態。設定画面と、投稿フォームのクリエイターモードの欄に置く。
 *
 * - 有効にするまで Chronosky には問い合わせない。
 * - 無効にしても、登録済みの予約は Chronosky に残り、予定どおり投稿される。
 */
import { useState } from "react"
import chronoskyLogo from "@/images/chronosky.svg"
import InlineIcon from "@/components/common/InlineIcon"
import { renderSlots } from "@/components/i18n/renderSlots"
import ChronoskyConnection from "@/components/schedule/ChronoskyConnection"
import SettingList from "@/components/settings/SettingList"
import { useCreatorSetting } from "@/components/settings/Settings/useCreatorSetting"
import styles from "./index.module.css"
import { CHRONOSKY_URL } from "@/lib/chronosky/service"
import { isGuestModeRequested } from "@/lib/guestMode"
import { useT } from "@/components/i18n/useTranslation"

type Props = {
  disabled?: boolean
  /** オフにしようとしたとき、すぐ変えずに呼ぶ（予約日時を外す確認を挟むため）。渡さなければ、そのままオフにする */
  onTurnOff?: () => void
  /** 許可の画面へ移る操作。渡さなければ、そのまま移る */
  navigate?: (url: string) => void
}

export const Component = ({ disabled = false, onTurnOff, navigate }: Props) => {
  const { t, raw } = useT()
  const guestMode = isGuestModeRequested()
  const [saved, setEnabled] = useCreatorSetting("scheduleEnabled")
  const enabled = !guestMode && saved
  // この画面でオンからオフに変えたときだけ、予約が残ることを伝える
  const [wasEnabled, setWasEnabled] = useState(false)
  if (enabled && !wasEnabled) setWasEnabled(true)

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
              // ロゴはリンクの直前に置く（装飾のため alt は空）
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
              image: (
                <InlineIcon
                  name="image"
                  alt={t("schedule.setting.mediaImageAlt")}
                />
              ),
            }),
            checked: enabled,
            disabled: guestMode || disabled,
            onCheckedChange: next =>
              !next && onTurnOff ? onTurnOff() : setEnabled(next),
          },
        ]}
      />
      {enabled && <ChronoskyConnection navigate={navigate} />}
      {!enabled && wasEnabled && (
        <p role="status" className={styles.note}>
          {t("schedule.setting.disabled")}
        </p>
      )}
    </>
  )
}
export default Component
