/**
 * 押したボタンのすぐ近くに、その場で開く欄。確認や短い設定に使い、ダイアログの代わりにする。
 *
 * - 開閉は呼び出し側が決め、開いているときだけ描画する。押したボタンには `aria-expanded` を付ける。
 * - 押したボタンの位置が動かないよう、ボタンより後ろに置く。
 */
import type { ReactNode } from "react"
import styles from "./index.module.css"

type Props = {
  /** 欄の名前（読み上げ用） */
  ariaLabel: string
  title?: ReactNode
  children?: ReactNode
  /** 操作のボタン。横に等しい幅で並べる */
  actions?: ReactNode
  className?: string
}

const InlinePanel = ({
  ariaLabel,
  title,
  children,
  actions,
  className,
}: Props) => (
  <div
    role="group"
    aria-label={ariaLabel}
    className={[styles.panel, className].filter(Boolean).join(" ")}
  >
    {title ? <p className={styles.title}>{title}</p> : null}
    {children}
    {actions ? <div className={styles.actions}>{actions}</div> : null}
  </div>
)

export default InlinePanel
