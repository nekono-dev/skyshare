/**
 * 書きかけをやめる前の確認。「キャンセル」のすぐ下に、その場で開く。
 *
 * - 別のページへ移ろうとしたときにも出すため、画面の外にあれば見える所まで動かす。
 */
import { useEffect, useRef } from "react"
import InlinePanel from "@/components/common/section/InlinePanel"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Choice = { label: string; onClick: () => void }

type Props = {
  title: string
  /** 内容を失う選択（赤いボタン） */
  discard: Choice
  /** 内容を残す選択（青いボタン） */
  keep: Choice
  /** やめずに戻る選択 */
  back: Choice
  busy?: boolean
}

const QuitPanel = ({ title, discard, keep, back, busy = false }: Props) => {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" })
    ref.current?.focus({ preventScroll: true })
  }, [])
  const button = `${ui["base-button"]} ${ui["text-button"]}`
  return (
    <div ref={ref} tabIndex={-1} className={styles.anchor}>
      <InlinePanel
        ariaLabel={title}
        title={title}
        actions={
          <>
            <button
              type="button"
              className={`${button} ${ui["red-button"]}`}
              disabled={busy}
              onClick={discard.onClick}
            >
              {discard.label}
            </button>
            <button
              type="button"
              className={`${button} ${ui["blue-button"]}`}
              disabled={busy}
              onClick={keep.onClick}
            >
              {keep.label}
            </button>
          </>
        }
      />
      <button
        type="button"
        className={`${button} ${ui["ghost-button"]} ${styles.back}`}
        disabled={busy}
        onClick={back.onClick}
      >
        {back.label}
      </button>
    </div>
  )
}

export default QuitPanel
