/**
 * bluefeed と連携するかのスイッチ。設定画面と、投稿フォームのクリエイターモードの欄に置く。
 *
 * - 有効にしただけでは bluefeed に問い合わせない。フィードを選ぶ欄を開いたときに、初めて一覧を取得する。
 */
import { renderSlots } from "@/components/i18n/renderSlots"
import { useT } from "@/components/i18n/useTranslation"
import CompactSetting from "@/components/settings/CompactSetting"
import SettingList from "@/components/settings/SettingList"
import { useCreatorSetting } from "@/components/settings/Settings/useCreatorSetting"
import feedIcon from "@/images/feed.svg"
import { BLUEFEED_URL } from "@/lib/bluefeed/service"
import { isGuestModeRequested } from "@/lib/guestMode"
import styles from "./index.module.css"

type Props = {
  disabled?: boolean
  /** 1 行に縮め、説明は押したときだけ出すか（投稿フォームの欄用） */
  compact?: boolean
}

const BluefeedSetting = ({ disabled = false, compact = false }: Props) => {
  const { t, raw } = useT()
  const guestMode = isGuestModeRequested()
  const [saved, setEnabled] = useCreatorSetting("bluefeedEnabled")
  const label = t("bluefeed.setting.label")
  const beta = <span className={styles.beta}>{t("common.beta")}</span>
  const common = {
    checked: !guestMode && saved,
    disabled: guestMode || disabled,
    onCheckedChange: setEnabled,
  }
  if (compact)
    return (
      <CompactSetting
        name="bluefeed"
        label={label}
        icon={feedIcon.src}
        badge={beta}
        help={t("bluefeed.setting.help")}
        {...common}
      />
    )
  return (
    <SettingList
      items={[
        {
          key: "bluefeed",
          label: (
            <span className={styles.label}>
              {beta}
              {label}
            </span>
          ),
          ariaLabel: label,
          description: renderSlots(raw("bluefeed.setting.description"), {
            link: (
              <a href={BLUEFEED_URL} target="_blank" rel="noopener noreferrer">
                bluefeed
              </a>
            ),
          }),
          ...common,
        },
      ]}
    />
  )
}

export default BluefeedSetting
