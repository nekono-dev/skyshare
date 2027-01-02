/**
 * 投稿フォームの道具（特殊文字・予約日時・フィード）の欄。スマホでは下から出る画面に、広い画面ではその場で開く。
 *
 * - スマホでは、開くときにキーボードを閉じる。出たままだと、下から出る画面が隠れるため。
 */
import { useEffect, type ReactNode } from "react"
import SettingsDialog from "@/components/common/dialog/SettingsDialog"
import InlinePanel from "@/components/common/section/InlinePanel"
import styles from "./index.module.css"
import { useMobileLayout } from "./useMobileLayout"

type Props = {
  title: string
  onClose: () => void
  /** その場で開くときの見出しの行。スマホでは、題名と×の行が代わりになる */
  inlineHead?: ReactNode
  /** スマホの見出しで、題名と×の間に置くもの */
  headerAction?: ReactNode
  /** 操作のボタン。横に等しい幅で並べる */
  actions?: ReactNode
  /** その場で開くときだけ、`actions` の前に足すボタン（スマホでは×がある） */
  inlineActions?: ReactNode
  children: ReactNode
}

const ToolPanel = ({
  title,
  onClose,
  inlineHead,
  headerAction,
  actions,
  inlineActions,
  children,
}: Props) => {
  const mobile = useMobileLayout()
  useEffect(() => {
    if (mobile && document.activeElement instanceof HTMLElement)
      document.activeElement.blur()
  }, [mobile])
  if (mobile)
    return (
      <SettingsDialog
        open
        title={title}
        onClose={onClose}
        headerAction={headerAction}
      >
        {children}
        {actions && <div className={styles.actions}>{actions}</div>}
      </SettingsDialog>
    )
  return (
    <InlinePanel
      reveal
      ariaLabel={title}
      className={styles.panel}
      actions={
        (inlineActions || actions) && (
          <>
            {inlineActions}
            {actions}
          </>
        )
      }
    >
      {inlineHead}
      {children}
    </InlinePanel>
  )
}

export default ToolPanel
