/**
 * 一番上で画面を下に引いて離すと、一覧を更新する。引いた量と更新中を、上端の丸い印で示す。
 *
 * - 画面が一番上にあり、重ねた画面がないときだけ引ける。入力中の欄・スライダーなどからは引けない。
 * - 引いている間は標準の動きを止め、ブラウザ自身の「引いてページを読み直す」と二重にならないようにする。
 */
import { useEffect, useRef, useState } from "react"
import { useT } from "@/components/i18n/useTranslation"
import refreshIcon from "@/images/refresh.svg"
import styles from "./index.module.css"

type Props = {
  onRefresh: () => void
  refreshing: boolean
  /** 直近の更新に失敗したときの文言 */
  error?: string
  disabled?: boolean
}

/** 引き始めとみなす移動量（px） */
const START_PX = 10
/** 印がこの距離まで下がってから離すと更新する（px） */
export const TRIGGER_PX = 64
/** 印の下がる上限（px） */
const MAX_PX = 96
/** 指の動きに対して、印が下がる割合 */
const RESISTANCE = 0.5

const NOT_PULLABLE = [
  "input",
  "textarea",
  "select",
  "video",
  '[role="slider"]',
  '[role="listbox"]',
  '[contenteditable="true"]:focus',
  "[data-no-sheet-drag]",
].join(",")

/** `target` を含む、途中まで送られている欄があるか */
const isInsideScrolled = (target: Element): boolean => {
  for (
    let element: Element | null = target;
    element && element !== document.documentElement;
    element = element.parentElement
  )
    if (element.scrollTop > 0) return true
  return false
}

const canPull = (target: Element): boolean =>
  window.scrollY <= 0 &&
  !target.closest(NOT_PULLABLE) &&
  !document.querySelector("[data-overlay-content]") &&
  !isInsideScrolled(target)

const PullToRefresh = ({
  onRefresh,
  refreshing,
  error,
  disabled = false,
}: Props) => {
  const { t } = useT()
  const [distance, setDistance] = useState(0)
  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh
  const blocked = disabled || refreshing

  useEffect(() => {
    if (blocked) return
    let start: { x: number; y: number } | null = null
    let pulled = 0
    let pulling = false
    const reset = () => {
      start = null
      pulling = false
      pulled = 0
      setDistance(0)
    }
    const onStart = (event: TouchEvent) => {
      reset()
      if (event.touches.length !== 1 || !canPull(event.target as Element))
        return
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY }
    }
    const onMove = (event: TouchEvent) => {
      if (!start) return
      if (event.touches.length !== 1) return reset()
      const dx = event.touches[0].clientX - start.x
      const dy = event.touches[0].clientY - start.y
      if (!pulling) {
        // 上へ送る動きと横に払う動きは、画面の送りとタブの移動に任せる
        if (dy < 0 || Math.abs(dx) > Math.max(dy, START_PX)) {
          start = null
          return
        }
        // 引くと決まる前でも、止めておかないとブラウザが先に画面を動かし始める
        if (dy > 0 && event.cancelable) event.preventDefault()
        if (dy < START_PX) return
        pulling = true
      }
      if (event.cancelable) event.preventDefault()
      pulled = Math.min(MAX_PX, Math.max(0, (dy - START_PX) * RESISTANCE))
      setDistance(pulled)
    }
    const onEnd = () => {
      const shouldRefresh = pulling && pulled >= TRIGGER_PX
      reset()
      if (shouldRefresh) onRefreshRef.current()
    }
    // 標準の動きを止めるため、touchmove だけは passive にしない
    document.addEventListener("touchstart", onStart, { passive: true })
    document.addEventListener("touchmove", onMove, { passive: false })
    document.addEventListener("touchend", onEnd)
    document.addEventListener("touchcancel", reset)
    return () => {
      document.removeEventListener("touchstart", onStart)
      document.removeEventListener("touchmove", onMove)
      document.removeEventListener("touchend", onEnd)
      document.removeEventListener("touchcancel", reset)
    }
  }, [blocked])

  const shown = refreshing ? TRIGGER_PX : distance
  return (
    <>
      <div
        className={styles.indicator}
        data-testid="pull-indicator"
        data-pulling={distance > 0}
        data-ready={refreshing || distance >= TRIGGER_PX}
        hidden={shown === 0}
        style={{ transform: `translate(-50%, ${shown}px)` }}
      >
        <img
          className={refreshing ? styles.spinning : undefined}
          src={refreshIcon.src}
          width={22}
          height={22}
          alt=""
          style={
            refreshing
              ? undefined
              : { transform: `rotate(${(distance / TRIGGER_PX) * 270}deg)` }
          }
        />
      </div>
      <span role="status" className={styles["visually-hidden"]}>
        {refreshing ? t("common.refreshing") : ""}
      </span>
      {error && !refreshing ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </>
  )
}

export default PullToRefresh
