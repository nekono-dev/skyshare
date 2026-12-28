/**
 * 見出しと×を持つ、重ねて開く画面。押すたびに反映される設定や、選ぶための一覧を並べる。
 *
 * - 「適用」は置かない。閉じても、変えた内容は残る。
 * - スマホ幅では下側に開き、下に引いても閉じられる。それより広い画面では中央に開く。
 */
import type { ReactNode } from "react"
import Overlay from "@/components/common/dialog/Overlay"
import { useT } from "@/components/i18n/useTranslation"
import closeIcon from "@/images/close-muted.svg"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  open: boolean
  title: string
  onClose: () => void
  /** 一覧など、広さが要る内容のとき真にする（広い画面での幅） */
  wide?: boolean
  children: ReactNode
}

const SettingsDialog = ({
  open,
  title,
  onClose,
  wide = false,
  children,
}: Props) => {
  const { t } = useT()
  return (
    <Overlay
      open={open}
      onClose={onClose}
      mobile="sheet"
      contentClassName={ui[wide ? "width-lg" : "width-sm"]}
    >
      <div role="dialog" aria-label={title} className={styles.dialog}>
        <div className={styles.header}>
          <h2 className={styles.title}>{title}</h2>
          <button
            type="button"
            className={`${ui["base-button"]} ${ui["white-button"]} ${ui["nontext-button"]} ${ui["md-button"]}`}
            aria-label={t("common.close")}
            onClick={onClose}
          >
            <img src={closeIcon.src} width={20} height={20} alt="" />
          </button>
        </div>
        {children}
      </div>
    </Overlay>
  )
}

export default SettingsDialog
