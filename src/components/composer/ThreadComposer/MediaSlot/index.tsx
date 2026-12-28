/**
 * 添付した画像・動画 1 つ分の、押せる枠。説明文（alt）の有無を印で示す。
 *
 * - 押すと、その添付の操作（`MediaPanel`）を開閉する。開閉の状態は使う側が持つ。
 */
import type { CSSProperties, ReactNode } from "react"
import styles from "./index.module.css"

type Props = {
  ariaLabel: string
  selected: boolean
  hasAlt: boolean
  onClick: () => void
  disabled: boolean
  /** 左上に出す番号 */
  number?: number
  /** リンクカードに入らない画像に使う、小さい枠 */
  small?: boolean
  style?: CSSProperties
  testId?: string
  /** 枠の中に敷く絵 */
  children: ReactNode
}

const MediaSlot = ({
  ariaLabel,
  selected,
  hasAlt,
  onClick,
  disabled,
  number,
  small = false,
  style,
  testId,
  children,
}: Props) => (
  <button
    type="button"
    className={`${styles.slot} ${small ? styles.small : ""}`}
    style={style}
    aria-label={ariaLabel}
    aria-expanded={selected}
    disabled={disabled}
    data-testid={testId}
    onClick={onClick}
  >
    {children}
    {number !== undefined && (
      <span className={styles.number} aria-hidden>
        {number}
      </span>
    )}
    <span
      className={`${styles.alt} ${hasAlt ? styles["alt-filled"] : ""}`}
      aria-hidden
    >
      {hasAlt ? "ALT ✓" : "ALT"}
    </span>
  </button>
)

export default MediaSlot
