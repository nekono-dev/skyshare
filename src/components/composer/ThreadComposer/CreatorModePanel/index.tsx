/**
 * 投稿フォームから、クリエイターモードをその場で切り替える。書きかけの内容は変えない。
 *
 * - ボタンは「投稿」の左に置き、オフは線の絵、オンは塗った絵で示す。
 * - ボタンを出すかどうかは、設定画面で選ぶ。
 */
import InlinePanel from "@/components/common/section/InlinePanel"
import { useT } from "@/components/i18n/useTranslation"
import SettingList from "@/components/settings/SettingList"
import { useCreatorSetting } from "@/components/settings/Settings/useCreatorSetting"
import paletteIcon from "@/images/palette.svg"
import paletteFilledIcon from "@/images/palette-filled.svg"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type ButtonProps = {
  /** 切り替えの欄が開いているか */
  open: boolean
  disabled: boolean
  onClick: () => void
}

export const CreatorModeButton = ({ open, disabled, onClick }: ButtonProps) => {
  const { t } = useT()
  const [creatorMode] = useCreatorSetting("creatorMode")
  const label = t(
    creatorMode ? "post.creator.buttonOn" : "post.creator.buttonOff",
  )
  return (
    <button
      type="button"
      className={`${ui["base-button"]} ${ui["ghost-button"]} ${ui["nontext-button"]} ${ui["md-button"]}`}
      aria-label={label}
      title={label}
      aria-expanded={open}
      disabled={disabled}
      onClick={onClick}
    >
      <img
        className={styles.icon}
        src={(creatorMode ? paletteFilledIcon : paletteIcon).src}
        alt=""
      />
    </button>
  )
}

type Props = {
  disabled: boolean
  onClose: () => void
}

const CreatorModePanel = ({ disabled, onClose }: Props) => {
  const { t } = useT()
  const [creatorMode, setCreatorMode] = useCreatorSetting("creatorMode")
  return (
    <InlinePanel
      reveal
      ariaLabel={t("settings.creator.title")}
      className={styles.panel}
      actions={
        <button
          type="button"
          className={`${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]}`}
          onClick={onClose}
        >
          {t("common.close")}
        </button>
      }
    >
      <SettingList
        items={[
          {
            key: "creatorMode",
            label: t("settings.creator.title"),
            description: t("settings.creator.maskDescription"),
            checked: creatorMode,
            disabled,
            onCheckedChange: setCreatorMode,
          },
        ]}
      />
      <p className={styles.note}>{t("post.creator.hideHint")}</p>
    </InlinePanel>
  )
}

export default CreatorModePanel
