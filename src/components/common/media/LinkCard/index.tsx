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
  /** 題名の側を押したとき。渡すと、右端の操作を除いた部分全体が押せる */
  onCaptionClick?: () => void
  captionDisabled?: boolean
  /** 右端に置く操作（「調整」など） */
  action?: ReactNode
  children: ReactNode
  testId?: string
}

const LinkCard = ({
  title,
  note,
  inlineNote = false,
  onCaptionClick,
  captionDisabled = false,
  action,
  children,
  testId,
}: Props) => {
  const caption = (
    <>
      <img src={linkIcon.src} className={styles.icon} alt="" />
      <span className={`${styles.text} ${inlineNote ? styles.inline : ""}`}>
        <span className={styles.title}>{title}</span>
        <span className={styles.note}>{note}</span>
      </span>
    </>
  )
  return (
    <div className={styles.card} data-testid={testId}>
      <div className={styles.picture}>{children}</div>
      <div className={styles.caption}>
        {onCaptionClick ? (
          <button
            type="button"
            className={styles.button}
            disabled={captionDisabled}
            onClick={onCaptionClick}
          >
            {caption}
          </button>
        ) : (
          caption
        )}
        {action}
      </div>
    </div>
  )
}

export default LinkCard
