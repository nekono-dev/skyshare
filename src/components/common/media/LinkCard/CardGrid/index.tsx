/**
 * リンクカードの絵を、枚数に応じた分け方（1〜4 枚）で敷く枠。
 *
 * - 分け方は、実際に作る画像（`lib/image/postImageProcessing` の `getSlotDefs`）と同じにする。
 * - 子は `gridArea: "slot0"`〜`"slot3"` を指定して置く。
 */
import type { ReactNode } from "react"
import styles from "./index.module.css"

type Props = { count: number; children: ReactNode }

const CardGrid = ({ count, children }: Props) => (
  <div className={`${styles.grid} ${styles[`layout${count}`]}`}>{children}</div>
)

export default CardGrid
