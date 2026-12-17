/**
 * アプリ共通のスライダー（`<input type="range">` の薄い包み）。
 *
 * - つまみ（丸型・大きめ）と溝の見た目を CSS で統一する。
 * - 値の保持は呼び出し側が行う制御式。変更時は数値で通知する。
 */
import React from "react"
import styles from "./index.module.css"

type Props = {
  /** 現在の値 */
  value: number
  /** 値が変わったときに呼ばれる。新しい値（数値）を受け取る */
  onChange: (next: number) => void
  min: number
  max: number
  /** 刻み幅（省略時は 1） */
  step?: number
  /** true の場合、操作不能にする */
  disabled?: boolean
  /** スクリーンリーダー向けの名前 */
  "aria-label"?: string
  /** 追加の className */
  className?: string
}

export const Slider: React.FC<Props> = ({
  value,
  onChange,
  min,
  max,
  step,
  disabled = false,
  "aria-label": ariaLabel,
  className,
}) => {
  // 溝の「つまみより左側」を塗り分けるための割合（0〜100）
  const span = max - min
  const percent = span > 0 ? ((value - min) / span) * 100 : 0
  return (
    <input
      type="range"
      className={`${styles.slider}${className ? ` ${className}` : ""}`}
      style={{ "--slider-percent": `${percent}%` } as React.CSSProperties}
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={e => onChange(Number(e.target.value))}
    />
  )
}

export default Slider
