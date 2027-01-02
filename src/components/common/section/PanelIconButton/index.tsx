/**
 * その場で開く欄の見出しに置く、小さな絵だけのボタン（説明を開く・欄を閉じる）。
 *
 * - 行の高さを増やさないよう、押せる範囲だけを絵の外へ広げる。
 */
import closeIcon from "@/images/close-muted.svg"
import infoIcon from "@/images/info-muted.svg"
import styles from "./index.module.css"

const ICONS = { info: infoIcon, close: closeIcon }

type Props = {
  kind: keyof typeof ICONS
  ariaLabel: string
  /** 説明を開いているか（`info` のとき） */
  expanded?: boolean
  onMouseDown?: React.MouseEventHandler<HTMLButtonElement>
  onClick: () => void
}

const PanelIconButton = ({
  kind,
  ariaLabel,
  expanded,
  onMouseDown,
  onClick,
}: Props) => (
  <button
    type="button"
    className={styles.button}
    aria-label={ariaLabel}
    title={ariaLabel}
    aria-expanded={expanded}
    onMouseDown={onMouseDown}
    onClick={onClick}
  >
    <img src={ICONS[kind].src} width={20} height={20} alt="" />
  </button>
)

export default PanelIconButton
