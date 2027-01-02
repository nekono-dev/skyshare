/** 予約投稿とフィードへの追加のように、一緒に使えない道具へ切り替えるかを聞く画面。 */
import { useState } from "react"
import SettingsDialog from "@/components/common/dialog/SettingsDialog"
import { useT } from "@/components/i18n/useTranslation"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  title: string
  /** 切り替えると起きること */
  message: string
  /** 切り替える。終わるまでボタンを押せなくする */
  onSwitch: () => void | Promise<void>
  onClose: () => void
}

const SwitchDialog = ({ title, message, onSwitch, onClose }: Props) => {
  const { t } = useT()
  const [busy, setBusy] = useState(false)
  const button = `${ui["base-button"]} ${ui["text-button"]}`
  return (
    <SettingsDialog open title={title} onClose={onClose}>
      <p className={styles.message}>{message}</p>
      <div className={styles.actions}>
        <button
          type="button"
          className={`${button} ${ui["gray-button"]}`}
          disabled={busy}
          onClick={onClose}
        >
          {t("post.switch.keep")}
        </button>
        <button
          type="button"
          className={`${button} ${ui["blue-button"]}`}
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void onSwitch()
          }}
        >
          {t("post.switch.confirm")}
        </button>
      </div>
    </SettingsDialog>
  )
}

export default SwitchDialog
