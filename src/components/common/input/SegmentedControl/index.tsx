/**
 * 少ない選択肢から 1 つを選ぶ、横並びの切り替えボタン。
 *
 * - 中身はラジオボタンのため、矢印キーでの移動と読み上げはブラウザに任せる。
 * - 選択肢がすべて見えるので、2〜6 個で、名前が短いときに使う。多い・長いときは `Dropdown` を使う。
 */
import { useId, type ReactNode } from "react"
import styles from "./index.module.css"

export type SegmentedControlOption<V extends string> = {
  value: V
  label: ReactNode
  /** `label` が文字でない（アイコンだけの）ときの名前 */
  ariaLabel?: string
}

type Props<V extends string> = {
  value: V
  options: readonly SegmentedControlOption<V>[]
  onChange: (next: V) => void
  /** 何を選ぶものか（読み上げ用） */
  ariaLabel: string
  disabled?: boolean
  className?: string
}

/**
 * Input:
 * - `value`: 選んでいる値
 * - `options`: 選択肢（並び順のまま表示する）
 * - `onChange`: 別の値を選んだとき
 *
 * 例: `<SegmentedControl value="light" options={[{ value: "light", label: "ライト" }]} ... />`
 */
const SegmentedControl = <V extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false,
  className,
}: Props<V>) => {
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={[styles.group, className].filter(Boolean).join(" ")}
    >
      {options.map(option => (
        <label key={option.value} className={styles.option}>
          <input
            type="radio"
            className={styles.input}
            name={name}
            value={option.value}
            checked={option.value === value}
            disabled={disabled}
            aria-label={option.ariaLabel}
            onChange={() => onChange(option.value)}
          />
          <span className={styles.face}>{option.label}</span>
        </label>
      ))}
    </div>
  )
}

export default SegmentedControl
