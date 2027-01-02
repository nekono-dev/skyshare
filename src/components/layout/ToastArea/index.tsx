/**
 * 操作の結果を知らせるトーストを並べる。全ページ共通で 1 つ置く。
 *
 * - タップ・左へのスワイプ・× で、すぐに消せる。
 * - スマホでは、キーボードや下から出る画面に隠れないよう、画面の上に出す。
 */
import { useRef, useState, useSyncExternalStore } from "react"
import PanelIconButton from "@/components/common/section/PanelIconButton"
import { useT } from "@/components/i18n/useTranslation"
import {
  dismissToast,
  getToasts,
  subscribeToasts,
  type Toast,
} from "@/lib/platform/toast"
import styles from "./index.module.css"

const NONE: readonly Toast[] = []
/** これより短い動きは、タップとして扱う（px） */
const TAP_PX = 8
/** この距離まで左へ動かして離すと消す（px） */
const SWIPE_PX = 56

const ToastItem = ({ toast }: { toast: Toast }) => {
  const translator = useT()
  const { t } = translator
  const startX = useRef<number | null>(null)
  const [shift, setShift] = useState(0)
  const close = () => dismissToast(toast.id)
  return (
    <div
      className={styles.toast}
      data-kind={toast.kind}
      data-testid="toast"
      style={shift ? { transform: `translateX(${shift}px)` } : undefined}
      onPointerDown={event => {
        if ((event.target as Element).closest("button")) return
        startX.current = event.clientX
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        if (startX.current !== null)
          setShift(Math.min(0, event.clientX - startX.current))
      }}
      onPointerUp={event => {
        if (startX.current === null) return
        const moved = event.clientX - startX.current
        startX.current = null
        if (Math.abs(moved) < TAP_PX || moved < -SWIPE_PX) close()
        else setShift(0)
      }}
      onPointerCancel={() => {
        startX.current = null
        setShift(0)
      }}
    >
      <p className={styles.text}>{toast.message.format(translator)}</p>
      {toast.action && (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            close()
            toast.action?.run()
          }}
        >
          {t(toast.action.label)}
        </button>
      )}
      <PanelIconButton
        kind="close"
        ariaLabel={t("common.close")}
        onClick={close}
      />
    </div>
  )
}

const ToastArea = () => {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts, () => NONE)
  return (
    <div className={styles.area} role="status" aria-live="polite">
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  )
}

export default ToastArea
