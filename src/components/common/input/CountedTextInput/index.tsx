/**
 * 入力値と複数の文字数カウンターをまとめて扱う入力部品。
 *
 * - カウント方法は各カウンターの `count` に委ね、入力の種類と自動伸長は props で選ぶ。
 */
import React, { useLayoutEffect, useRef } from "react"
import {
  clampAutoGrowHeightPx,
  computeAutoGrowBounds,
  resolveLineHeightPx,
} from "./autoGrowHeight"
import CharacterCounters, {
  type CounterSpec,
} from "@/components/common/input/CharacterCounters"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  id?: string
  name?: string
  value: string
  onChange: (next: string) => void
  /** trueで<textarea>、false/未指定で<input type="text"> */
  multiline?: boolean
  /** multiline時のみ有効。デフォルト6。autoGrow時は初期表示行数(最小行数)として使う */
  rows?: number
  /** multiline && autoGrow時のみ有効。true=コンテンツに合わせて高さを自動伸長する（デフォルトfalse=現状の固定rows+内部スクロール） */
  autoGrow?: boolean
  /** autoGrow時のみ有効。伸長できる最大行数（省略時は無制限に伸びる） */
  maxRows?: number
  /** multiline時のみ有効。textareaのfocusイベントをそのまま呼び出し側に通知する */
  onFocus?: () => void
  /** multiline時のみ有効。textareaのblurイベントをそのまま呼び出し側に通知する */
  onBlur?: () => void
  /** multiline時のみ有効。textareaのkeydownイベントをそのまま呼び出し側に通知する */
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  placeholder?: string
  disabled?: boolean
  /** 0件以上。要素数がそのままカウンタ表示個数になる */
  counters?: CounterSpec[]
  /** 外枠divに追加するクラス名。見た目の上書き（枠線なし化など）を呼び出し側に委ねる */
  wrapperClassName?: string
  /**
   * multiline時のみ有効。内部で保持しているtextarea DOM要素をそのまま呼び出し側にも公開する。
   * PostFormのメンション/ハッシュタグ候補機能が、キャレット位置測定・選択範囲の取得・
   * 候補確定後のカーソル復元に使う。省略時は何も起きない（既存利用箇所への影響なし）。
   */
  textareaRef?: React.Ref<HTMLTextAreaElement>
}

/**
 * テキスト入力（1行/複数行）と、複数配置可能な文字数カウンタを一体化したコンポーネント。
 *
 * Input:
 * - `multiline`: falseなら<input>、trueなら<textarea>
 * - `counters`: カウント方法・上限値をデリゲートする定義の配列（0件以上）
 *
 * Output:
 * - テキスト入力欄と、その右端（1行）/右下（複数行）に並ぶ残りの文字数
 *
 * 例:
 * - 入力: `{ multiline: true, counters: [{ key: "bsky", label: "Bluesky", count: countGraphemes, maxAssumed: 300, errorAt: 300 }] }`
 * - 出力: 複数行テキストエリア + 右下に、残りの文字数を示す円と「Bluesky 288」
 * - 入力: `{ multiline: true, autoGrow: true, rows: 2, maxRows: 7 }`
 * - 出力: 2行分の高さから開始し、改行に応じて最大7行まで自動的に高さが伸びるテキストエリア
 */
const Component: React.FC<Props> = ({
  id,
  name,
  value,
  onChange,
  multiline = false,
  rows = 6,
  autoGrow = false,
  maxRows,
  onFocus,
  onBlur,
  onKeyDown,
  placeholder,
  disabled,
  counters = [],
  wrapperClassName,
  textareaRef: textareaRefProp,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  useLayoutEffect(() => {
    if (!multiline || !autoGrow) return
    const el = textareaRef.current
    if (!el) return

    const computed = getComputedStyle(el)
    const fontSizePx = parseFloat(computed.fontSize) || 16
    const lineHeightPx = resolveLineHeightPx(computed.lineHeight, fontSizePx)
    const verticalExtraPx =
      parseFloat(computed.paddingTop || "0") +
      parseFloat(computed.paddingBottom || "0") +
      parseFloat(computed.borderTopWidth || "0") +
      parseFloat(computed.borderBottomWidth || "0")

    const { minHeightPx, maxHeightPx } = computeAutoGrowBounds(
      rows,
      maxRows,
      lineHeightPx,
      verticalExtraPx,
    )

    el.style.height = "auto" // 縮小も検知できるよう一旦リセット
    const { heightPx, overflowY } = clampAutoGrowHeightPx(
      el.scrollHeight,
      minHeightPx,
      maxHeightPx,
    )
    el.style.height = `${heightPx}px`
    el.style.overflowY = overflowY
  }, [value, autoGrow, multiline, rows, maxRows])

  const wrapperClass = [
    ui["base-input-box"],
    styles.wrapper,
    multiline ? styles["wrapper-multiline"] : styles["wrapper-single-line"],
    wrapperClassName,
  ]
    .filter(Boolean)
    .join(" ")
  const fieldClass = [
    ui["base-input-field"],
    styles.field,
    multiline ? styles["field-multiline"] : styles["field-single-line"],
    multiline && autoGrow ? styles["field-multiline-autogrow"] : "",
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <div className={wrapperClass}>
      {multiline ? (
        <textarea
          id={id}
          name={name}
          rows={rows}
          ref={node => {
            textareaRef.current = node
            if (typeof textareaRefProp === "function") textareaRefProp(node)
            else if (textareaRefProp) {
              ;(
                textareaRefProp as React.RefObject<HTMLTextAreaElement | null>
              ).current = node
            }
          }}
          className={fieldClass}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onChange={e => onChange(e.target.value)}
          onFocus={onFocus}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
        />
      ) : (
        <input
          id={id}
          name={name}
          type="text"
          className={fieldClass}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onChange={e => onChange(e.target.value)}
        />
      )}
      <CharacterCounters
        value={value}
        counters={counters}
        className={
          multiline
            ? styles["counters-row-multiline"]
            : styles["counters-row-single-line"]
        }
      />
    </div>
  )
}

export default Component
