/**
 * 投稿フォームから、クリエイターモードをその場で切り替える。書きかけの内容は変えない。
 *
 * - 予約日時を入れたままモードか予約投稿を切るときは、確認する。予約だけが外れて、すぐ公開されるのを防ぐため。
 * - ボタンは「投稿」の左に置き、オフは線の絵、オンは塗った絵で示す。
 * - ボタンを出すかどうかは、設定画面で選ぶ。
 */
import { useState } from "react"
import BluefeedSetting from "@/components/bluefeed/BluefeedSetting"
import InlinePanel from "@/components/common/section/InlinePanel"
import PanelIconButton from "@/components/common/section/PanelIconButton"
import { useT } from "@/components/i18n/useTranslation"
import ScheduleSetting from "@/components/schedule/ScheduleSetting"
import CompactSetting from "@/components/settings/CompactSetting"
import { useCreatorSetting } from "@/components/settings/Settings/useCreatorSetting"
import paletteIcon from "@/images/palette.svg"
import paletteFilledIcon from "@/images/palette-filled.svg"
import ui from "@/styles/ui.module.css"
import ToolPanel from "../ToolPanel"
import { useMobileLayout } from "../ToolPanel/useMobileLayout"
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
  /** 指定中の予約日時。なければ null。`editing` は、登録済みの予約を編集しているか */
  schedule: { label: string; editing: boolean } | null
  /** 予約日時を外す。編集中の予約は取り消す。外せたら true */
  onClearSchedule: () => Promise<boolean>
  /** ほかのページへ移る操作（書きかけの確認を挟む） */
  navigate: (url: string) => void
  onClose: () => void
}

const CreatorModePanel = ({
  disabled,
  schedule,
  onClearSchedule,
  navigate,
  onClose,
}: Props) => {
  const { t } = useT()
  const mobile = useMobileLayout()
  const [creatorMode, setCreatorMode] = useCreatorSetting("creatorMode")
  const [, setScheduleEnabled] = useCreatorSetting("scheduleEnabled")
  // 予約日時を外す確認をしている、オフにする前のスイッチ
  const [confirming, setConfirming] = useState<"mode" | "schedule" | null>(null)
  const [busy, setBusy] = useState(false)

  const clearAndTurnOff = async () => {
    setBusy(true)
    const cleared = await onClearSchedule()
    setBusy(false)
    setConfirming(null)
    if (!cleared) return
    if (confirming === "mode") setCreatorMode(false)
    else setScheduleEnabled(false)
  }
  const button = `${ui["base-button"]} ${ui["text-button"]}`
  const confirm = schedule && (
    <InlinePanel
      reveal
      ariaLabel={t("post.creator.clearRunAt.title", { date: schedule.label })}
      title={t("post.creator.clearRunAt.title", { date: schedule.label })}
      className={styles.confirm}
      actions={
        <>
          <button
            type="button"
            className={`${button} ${ui["gray-button"]}`}
            disabled={busy}
            onClick={() => setConfirming(null)}
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className={`${button} ${ui["red-button"]}`}
            disabled={busy}
            onClick={() => void clearAndTurnOff()}
          >
            {t("post.creator.clearRunAt.confirm")}
          </button>
        </>
      }
    >
      <p className={styles.message}>
        {t(
          schedule.editing
            ? "post.creator.clearRunAt.editing"
            : "post.creator.clearRunAt.message",
        )}
      </p>
    </InlinePanel>
  )
  return (
    <ToolPanel title={t("settings.creator.title")} onClose={onClose}>
      <div className={styles.sections}>
        <div className={styles.section}>
          <CompactSetting
            name="creatorMode"
            // スマホでは、画面の題名と重ならない名前にする
            label={t(
              mobile ? "settings.creator.label" : "settings.creator.title",
            )}
            heading={!mobile}
            help={t("settings.creator.help")}
            checked={creatorMode}
            disabled={disabled}
            onCheckedChange={next =>
              !next && schedule ? setConfirming("mode") : setCreatorMode(next)
            }
            trailing={
              !mobile && (
                <PanelIconButton
                  kind="close"
                  ariaLabel={t("common.close")}
                  onClick={onClose}
                />
              )
            }
          />
          {confirming === "mode" && confirm}
        </div>
        {creatorMode && (
          <div className={styles.section}>
            <ScheduleSetting
              compact
              disabled={disabled}
              onTurnOff={schedule ? () => setConfirming("schedule") : undefined}
              navigate={navigate}
            />
            {confirming === "schedule" && confirm}
          </div>
        )}
        {creatorMode && (
          <div className={styles.section}>
            <BluefeedSetting compact disabled={disabled} />
          </div>
        )}
      </div>
    </ToolPanel>
  )
}

export default CreatorModePanel
