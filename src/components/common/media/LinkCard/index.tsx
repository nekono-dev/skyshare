/**
 * 共有したときに表示されるリンクカード（1200×630）の見た目の枠。
 *
 * - 上に絵（`children`）、下に説明と操作を置く。絵の中身と操作は、使う側が決める。
 */
import type { ReactNode } from "react"
import linkIcon from "@/images/link-muted.svg"
import styles from "./index.module.css"

type Props = {
  title: string
  note: string
  /** 短い説明を、題名の横に並べて 1 行にする */
  inlineNote?: boolean
  /** 右端に置く操作（「調整」など） */
  action?: ReactNode
  children: ReactNode
  testId?: string
}

const LinkCard = ({
  title,
  note,
  inlineNote = false,
  action,
  children,
  testId,
}: Props) => (
  <div className={styles.card} data-testid={testId}>
    <div className={styles.picture}>{children}</div>
    <div className={styles.caption}>
      <img src={linkIcon.src} className={styles.icon} alt="" />
      <span className={`${styles.text} ${inlineNote ? styles.inline : ""}`}>
        <span className={styles.title}>{title}</span>
        <span className={styles.note}>{note}</span>
      </span>
      {action}
    </div>
  </div>
)

export default LinkCard
