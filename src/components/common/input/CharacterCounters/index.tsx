/**
 * 残りの文字数を、円と数字で示す。
 *
 * - 円は、使った分だけ青く埋まる。上限を超えると色が変わり、数字は負になる。
 * - 数え方と上限は `CounterSpec` で渡す。
 */
import styles from "./index.module.css"

/** 1 つの文字数の定義 */
export type CounterSpec = {
  /** 並べる中で一意なキー */
  key: string
  /** 数字の前に出す名前（例: "X", "Bluesky", "見出し"） */
  label: string
  /** 文字列を渡すと、使った文字数を返す関数 */
  count: (text: string) => number
  /** 上限の文字数 */
  maxAssumed: number
  /** この値を超えたら注意の色にする（省略時はしない） */
  warnAt?: number
  /** この値を超えたらエラーの色にする（省略時はしない） */
  errorAt?: number
  /** 末尾に付く URL などのために、上限が本来より減っているか（真の間は色で知らせる） */
  reduced?: boolean
}

type State = "normal" | "reduced" | "warn" | "error"

const stateOf = (used: number, spec: CounterSpec): State => {
  if (spec.errorAt !== undefined && used > spec.errorAt) return "error"
  if (spec.warnAt !== undefined && used > spec.warnAt) return "warn"
  return spec.reduced ? "reduced" : "normal"
}

const RADIUS = 6
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

type Props = {
  value: string
  counters: CounterSpec[]
  className?: string
}

/** 例: `value="こんにちは"`、上限 300 の Bluesky → 円と「Bluesky 295」 */
const CharacterCounters = ({ value, counters, className }: Props) => {
  if (counters.length === 0) return null
  return (
    <div className={[styles.counters, className].filter(Boolean).join(" ")}>
      {counters.map(spec => {
        const used = spec.count(value)
        const ratio = Math.min(used / Math.max(spec.maxAssumed, 1), 1)
        return (
          <span
            key={spec.key}
            className={styles.item}
            data-state={stateOf(used, spec)}
            title={`${used}/${spec.maxAssumed}`}
          >
            <svg viewBox="0 0 16 16" className={styles.ring} aria-hidden>
              <circle cx="8" cy="8" r={RADIUS} className={styles.track} />
              {ratio > 0 && (
                <circle
                  cx="8"
                  cy="8"
                  r={RADIUS}
                  className={styles.used}
                  strokeDasharray={`${ratio * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
                />
              )}
            </svg>
            {spec.label}{" "}
            {/* 桁が変わっても隣が動かないよう、上限の桁数の幅を取る */}
            <span
              className={styles.rest}
              style={{ minWidth: `${String(spec.maxAssumed).length}ch` }}
            >
              {spec.maxAssumed - used}
            </span>
          </span>
        )
      })}
    </div>
  )
}

export default CharacterCounters
