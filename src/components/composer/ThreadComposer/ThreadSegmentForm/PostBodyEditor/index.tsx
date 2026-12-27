/**
 * 投稿本文を contenteditable で編集し、ハッシュタグとメンションを強調表示する。
 *
 * - 差分だけを DOM に反映し、ブラウザのネイティブ編集と Undo/Redo を保つ。
 * - IME 変換中は DOM 同期を止め、カーソル移動や変換中断を防ぐ。
 * - 汎用の `CountedTextInput` に影響させず、同じ制御契約とカウンター処理を保つ。
 */
import React, { useLayoutEffect, useRef } from "react"
import {
  clampAutoGrowHeightPx,
  computeAutoGrowBounds,
  resolveLineHeightPx,
} from "@/components/common/input/CountedTextInput/autoGrowHeight"
import type { CounterSpec } from "@/components/common/input/CountedTextInput"
import {
  extractPlainText,
  getPlainTextSelection,
  measureIndexPixelPosition,
  resolveAnchorAwareDeleteText,
} from "../../rules/contentEditableModel"
import {
  reconcileContent,
  rebuildContentFully,
} from "../../rules/contentEditableReconcile"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  value: string
  onChange: (next: string) => void
  /** 初期表示行数(最小行数)。autoGrow時は自動伸長の下限としても使う */
  rows: number
  /** autoGrow時のみ有効。伸長できる最大行数（省略時は無制限に伸びる） */
  maxRows?: number
  /** true=コンテンツに合わせて高さを自動伸長する（false=固定rows+内部スクロール） */
  autoGrow?: boolean
  placeholder?: string
  disabled?: boolean
  onFocus?: () => void
  onBlur?: () => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void
  onCompositionStart?: () => void
  onCompositionEnd?: () => void
  /** クリック・キー操作でのカーソル移動と、変換中の入力の通知（候補を出すかの判定に使う） */
  onCaretMove?: () => void
  counters?: CounterSpec[]
  wrapperClassName?: string
  editorRef: React.RefObject<HTMLDivElement | null>
}

type CounterState = "normal" | "warn" | "error"
const STATE_RANK: Record<CounterState, number> = {
  normal: 0,
  warn: 1,
  error: 2,
}

const resolveCounterState = (
  count: number,
  spec: CounterSpec,
): CounterState => {
  if (spec.errorAt !== undefined && count > spec.errorAt) return "error"
  if (spec.warnAt !== undefined && count > spec.warnAt) return "warn"
  return "normal"
}

const resolveAggregateState = (
  value: string,
  counters: CounterSpec[],
): CounterState =>
  counters.reduce<CounterState>((worst, spec) => {
    const state = resolveCounterState(spec.count(value), spec)
    return STATE_RANK[state] > STATE_RANK[worst] ? state : worst
  }, "normal")

const isFullWidthChar = (char: string): boolean => {
  const code = char.codePointAt(0) ?? 0
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6)
  )
}

const estimateDisplayWidthCh = (text: string): number =>
  Array.from(text).reduce((sum, c) => sum + (isFullWidthChar(c) ? 2 : 1), 0)

const computeCounterCellWidthCh = (spec: CounterSpec): number => {
  const maxDigits = String(spec.maxAssumed).length
  return maxDigits * 2 + 2 + estimateDisplayWidthCh(spec.label)
}

/**
 * カーソルが本文欄の表示範囲から外れていれば、見える位置まで最小限だけ欄内をスクロールする。
 * 改行はブラウザの既定の動作を止めて自前で挿入しており、自動ではカーソルへ追従しないため。
 *
 * Input:
 * - `root`: 本文欄の要素。フォーカスが無ければ何もしない
 */
const scrollCaretIntoView = (root: HTMLElement): void => {
  if (document.activeElement !== root) return
  const selection = getPlainTextSelection(root)
  if (!selection) return
  const caret = measureIndexPixelPosition(root, selection.end)
  if (!caret) return
  const caretBottom = caret.top + caret.height
  if (caret.top < 0) root.scrollTop += caret.top
  else if (caretBottom > root.clientHeight)
    root.scrollTop += caretBottom - root.clientHeight
}

/**
 * 投稿本文欄本体を描画する。
 *
 * Input:
 * - `value`/`onChange`: 制御コンポーネントとしての本文文字列
 * - `editorRef`: サジェスト機能・キーボード行数調整フックへ公開するDOM参照
 *
 * Output:
 * - ハッシュタグ/メンションをインラインで色付け表示するcontenteditable本文欄
 */
const Component: React.FC<Props> = ({
  value,
  onChange,
  rows,
  maxRows,
  autoGrow = false,
  placeholder,
  disabled,
  onFocus,
  onBlur,
  onKeyDown,
  onCompositionStart,
  onCompositionEnd,
  onCaretMove,
  counters = [],
  wrapperClassName,
  editorRef,
}) => {
  const isComposingRef = useRef(false)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  // 表示内容の同期（差分パッチ）。IME変換中は行わない（変換中のカーソル飛び・変換中断を
  // 防ぐため）。autoGrowの高さ計算（下のuseLayoutEffect）より必ず先に実行する必要がある
  // （同期後のDOMのscrollHeightを基準に高さを求めるため、同一コンポーネント内での
  // 宣言順がそのまま実行順になることを利用している）。
  useLayoutEffect(() => {
    const root = editorRef.current
    if (!root || isComposingRef.current) return
    reconcileContent(root, value, styles.highlight)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  useLayoutEffect(() => {
    const root = editorRef.current
    if (!root) return

    const computed = getComputedStyle(root)
    const fontSizePx = parseFloat(computed.fontSize) || 16
    const lineHeightPx = resolveLineHeightPx(computed.lineHeight, fontSizePx)
    const verticalExtraPx =
      parseFloat(computed.paddingTop || "0") +
      parseFloat(computed.paddingBottom || "0") +
      parseFloat(computed.borderTopWidth || "0") +
      parseFloat(computed.borderBottomWidth || "0")

    if (!autoGrow) {
      const { minHeightPx } = computeAutoGrowBounds(
        rows,
        undefined,
        lineHeightPx,
        verticalExtraPx,
      )
      root.style.height = `${minHeightPx}px`
      root.style.overflowY = "auto"
      return
    }

    const { minHeightPx, maxHeightPx } = computeAutoGrowBounds(
      rows,
      maxRows,
      lineHeightPx,
      verticalExtraPx,
    )
    // 縮小も検知できるよう高さを一旦リセットする。この間に欄内のスクロール位置が
    // 先頭へ戻るため、控えておいて高さの確定後に戻す
    const previousScrollTop = root.scrollTop
    root.style.height = "auto"
    const { heightPx, overflowY } = clampAutoGrowHeightPx(
      root.scrollHeight,
      minHeightPx,
      maxHeightPx,
    )
    root.style.height = `${heightPx}px`
    root.style.overflowY = overflowY
    root.scrollTop = previousScrollTop
    scrollCaretIntoView(root)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, autoGrow, rows, maxRows])

  const handleInput = () => {
    if (isComposingRef.current) {
      // 変換中の文字は onChange で伝えない（表示の同期が変換を中断させるため）。位置が動いたことだけ伝える
      onCaretMove?.()
      return
    }
    const root = editorRef.current
    if (!root) return
    onChange(extractPlainText(root))
  }

  const handleCompositionStart = () => {
    isComposingRef.current = true
    onCompositionStart?.()
  }

  const handleCompositionEnd = () => {
    isComposingRef.current = false
    const root = editorRef.current
    if (root) onChange(extractPlainText(root))
    onCompositionEnd?.()
  }

  // Enter/Shift+Enterの改行を<br>挿入に統一する。ReactのonBeforeInput(JSX prop)は、
  // このReactバージョンでは合成イベントのnativeEvent.inputTypeが正しく伝播されない
  // （常にundefinedになる）ため、ネイティブのbeforeinputイベントに直接リスナーを張る。
  // マウント時の1回だけ登録し、常に最新のonChangeを呼べるようonChangeRef経由で参照する。
  useLayoutEffect(() => {
    const root = editorRef.current
    if (!root) return

    const handleNativeBeforeInput = (e: InputEvent) => {
      if (
        e.inputType !== "insertParagraph" &&
        e.inputType !== "insertLineBreak"
      ) {
        return
      }
      e.preventDefault()

      const selection = window.getSelection()
      if (!selection || selection.rangeCount === 0) return

      const range = selection.getRangeAt(0)
      range.deleteContents()
      const br = document.createElement("br")
      range.insertNode(br)
      range.setStartAfter(br)
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)

      onChangeRef.current(extractPlainText(root))
    }

    root.addEventListener("beforeinput", handleNativeBeforeInput)
    return () =>
      root.removeEventListener("beforeinput", handleNativeBeforeInput)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    // リッチペースト（書式付き）を拒否しプレーンテキストのみ挿入する。stopPropagationは
    // 呼ばない: 外側のPostForm本体は画像ファイルのペーストをこのイベントのバブリングで
    // 拾うため（本文欄側でのpreventDefaultはテキストとしてのデフォルト挙動を止めるだけで、
    // 画像ファイル抽出処理には影響しない）。
    e.preventDefault()
    const root = editorRef.current
    const selection = window.getSelection()
    const text = e.clipboardData.getData("text/plain")
    if (!root || !selection || selection.rangeCount === 0 || !text) return

    const range = selection.getRangeAt(0)
    range.deleteContents()

    const fragment = document.createDocumentFragment()
    const lines = text.split("\n")
    lines.forEach((line, i) => {
      if (line.length > 0) fragment.appendChild(document.createTextNode(line))
      if (i < lines.length - 1) {
        fragment.appendChild(document.createElement("br"))
      }
    })
    const lastNode = fragment.lastChild
    range.insertNode(fragment)
    if (lastNode) {
      range.setStartAfter(lastNode)
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)
    }

    onChange(extractPlainText(root))
  }

  const handleBlur = () => {
    // DOM状態が`value`から導出されるべき内容とズレるリスク（想定外のDOM構造の混入等）への
    // 安全弁として、フォーカスを失う度にDOM全体を再構築する。ただし基準にする値は必ず
    // 「blur時点の実DOMから読み取った最新の平文」を使う。IME確定(compositionend)の
    // Reactへの反映がblurの発火より遅れるWindows/Chrome特有のタイミングであっても、
    // まだ反映されていない古い`value`でDOMを上書きして入力内容を消してしまわないため。
    const root = editorRef.current
    if (root) {
      const currentText = extractPlainText(root)
      if (currentText !== value) onChange(currentText)
      rebuildContentFully(root, currentText, styles.highlight)
    }
    onBlur?.()
  }

  const handleClick = () => onCaretMove?.()
  const handleKeyUp = () => onCaretMove?.()

  // Backspace/DeleteキーがCARET_ANCHOR（文末の不可視マーカー文字）に触れる操作の場合、
  // ネイティブ削除に処理させる前に横取りする。ネイティブ処理に任せると、DOM上は変化する
  // のに平文としては変化しない/かえって行が増える既知の挙動があるため
  // （詳細は`resolveAnchorAwareDeleteText`、`contentEditableModel.ts`）。
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Backspace" || e.key === "Delete") {
      const root = editorRef.current
      if (root && !isComposingRef.current && !e.nativeEvent.isComposing) {
        const nextText = resolveAnchorAwareDeleteText(root, value, e.key)
        if (nextText !== undefined) {
          e.preventDefault()
          if (nextText !== null) onChangeRef.current(nextText)
          return
        }
      }
    }
    onKeyDown?.(e)
  }

  const aggregateState = resolveAggregateState(value, counters)
  const aggregateClass =
    aggregateState === "error"
      ? styles["counters-error"]
      : aggregateState === "warn"
        ? styles["counters-warn"]
        : counters.some(spec => spec.reduced)
          ? styles["counters-reduced"]
          : ""

  const wrapperClass = [ui["base-input-box"], styles.wrapper, wrapperClassName]
    .filter(Boolean)
    .join(" ")
  const fieldClass = [ui["base-input-field"], styles.editor]
    .filter(Boolean)
    .join(" ")

  return (
    <div className={wrapperClass}>
      <div
        ref={editorRef}
        data-post-body-editor
        className={fieldClass}
        contentEditable={!disabled}
        aria-disabled={disabled}
        aria-multiline="true"
        aria-placeholder={placeholder}
        data-placeholder={placeholder}
        suppressContentEditableWarning
        onInput={handleInput}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        onPaste={handlePaste}
        onFocus={onFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        onClick={handleClick}
        onKeyUp={handleKeyUp}
      />
      {counters.length > 0 && (
        <div
          className={[styles.counters, aggregateClass]
            .filter(Boolean)
            .join(" ")}
        >
          {counters.map(spec => (
            <span
              key={spec.key}
              className={styles["counter-item"]}
              style={{ width: `${computeCounterCellWidthCh(spec)}ch` }}
            >
              {spec.count(value)}/{spec.maxAssumed}:{spec.label}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export default Component
