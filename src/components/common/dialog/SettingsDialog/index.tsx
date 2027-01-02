/**
 * 見出しと×を持つ、重ねて開く画面。押すたびに反映される設定や、選ぶための一覧を並べる。
 *
 * - 押すたびに反映する内容では「適用」を置かず、閉じても変えた内容を残す。確定が要る内容では、
 *   使う側が確定のボタンを置き、`onClose` を取り消しとして扱う。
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
  /** 広い画面での幅。一覧など広さが要る内容は `lg`、絵と操作を横に並べる内容は `xl` */
  width?: "sm" | "lg" | "xl"
  /** 見出しの右、×の手前に置く操作 */
  headerAction?: ReactNode
  /** スマホ幅での置き方。文字を入力する内容では、キーボードの上に収まる `tall-sheet` を使う */
  mobile?: "sheet" | "tall-sheet"
  children: ReactNode
}

const SettingsDialog = ({
  open,
  title,
  onClose,
  width = "sm",
  headerAction,
  mobile = "sheet",
  children,
}: Props) => {
  const { t } = useT()
  return (
    <Overlay
      open={open}
      onClose={onClose}
      mobile={mobile}
      contentClassName={ui[`width-${width}`]}
    >
      <div role="dialog" aria-label={title} className={styles.dialog}>
        <div className={styles.header}>
          <h2 className={styles.title}>{title}</h2>
          {headerAction}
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
