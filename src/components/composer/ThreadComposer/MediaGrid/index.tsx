/**
 * リンクカードにならない投稿の画像・動画を、普通の添付として並べる枠。
 *
 * - スレッドでリンクカードになる投稿は 1 つだけのため、ほかの投稿ではカードの見た目（枠・題名・調整）を出さない。
 */
import type { ReactNode } from "react"
import styles from "./index.module.css"

type Props = {
  count: number
  /** リンクカードにならないことの説明 */
  note: string
  children: ReactNode
  testId?: string
}

const MediaGrid = ({ count, note, children, testId }: Props) => (
  <div className={styles.root} data-testid={testId}>
    <div
      className={`${styles.grid} ${count === 1 ? styles.one : count > 4 ? styles.many : ""}`}
    >
      {children}
    </div>
    <p className={styles.note}>{note}</p>
  </div>
)

export default MediaGrid
