/**
 * 添付のリンクカードと、押した添付の操作・下の行の並べ方。
 *
 * - 狭いときは縦に並べる。広いときは、操作をカードの右に置く。
 */
import type { ReactNode } from "react"
import styles from "./index.module.css"

type Props = {
  /** カード */
  children: ReactNode
  /** 押した添付の操作。押していなければ null */
  panel: ReactNode
  /** 下の行の左に置く操作（追加・選び直し） */
  action?: ReactNode
  /** 下の行の右に置く短い説明 */
  note?: ReactNode
}

const MediaCardLayout = ({ children, panel, action, note }: Props) => (
  <div className={styles.container}>
    <div className={`${styles.layout} ${panel ? styles["with-panel"] : ""}`}>
      <div className={styles.main}>{children}</div>
      <div className={styles.side}>
        {panel}
        {action || note ? (
          <div className={styles.row}>
            <span>{action}</span>
            <span className={styles.note}>{note}</span>
          </div>
        ) : null}
      </div>
    </div>
  </div>
)

export default MediaCardLayout
