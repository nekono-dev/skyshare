/**
 * 選んだ文字（なければ本文全体）の書体を変える欄。見本を押すと、その場で本文が置き換わる。
 *
 * - 本文の選択を保つため、ボタンを押しても入力欄からフォーカスを移さない。
 * - 変えた後も同じ文字を選んだままにし、続けて別の書体を試せるようにする。
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react"
import InlinePanel from "@/components/common/section/InlinePanel"
import { useT } from "@/components/i18n/useTranslation"
import ui from "@/styles/ui.module.css"
import {
  getPlainTextSelection,
  setPlainTextSelection,
} from "../../rules/contentEditableModel"
import {
  applySpecialText,
  SPECIAL_TEXT_STYLES,
  type SpecialTextStyle,
  type TextRange,
} from "../../rules/specialText"
import styles from "./index.module.css"

type Props = {
  text: string
  onChange: (next: string) => void
  editorRef: RefObject<HTMLDivElement | null>
  disabled: boolean
  onClose: () => void
}

/** 本文が空のときの見本 */
const EMPTY_SAMPLE = "Skyshare"

/** 押しても入力欄のフォーカスと選択を失わないようにする */
const keepSelection = (event: React.MouseEvent) => event.preventDefault()

const SpecialTextPanel = ({
  text,
  onChange,
  editorRef,
  disabled,
  onClose,
}: Props) => {
  const { t } = useT()
  const [selected, setSelected] = useState<TextRange | null>(null)
  const restoreRef = useRef<TextRange | null>(null)

  useEffect(() => {
    const read = () => {
      const editor = editorRef.current
      // 入力欄から離れている間の変化では、最後に選んだ範囲を保つ
      if (!editor || document.activeElement !== editor) return
      const range = getPlainTextSelection(editor)
      setSelected(range && range.start !== range.end ? range : null)
    }
    read()
    document.addEventListener("selectionchange", read)
    return () => document.removeEventListener("selectionchange", read)
  }, [editorRef])

  // 本文の欄が新しい文字に描き直された後で、選択を付け直す
  useLayoutEffect(() => {
    const range = restoreRef.current
    restoreRef.current = null
    const editor = editorRef.current
    if (range && editor && document.activeElement === editor)
      setPlainTextSelection(editor, range)
  }, [text, editorRef])

  const range =
    selected && selected.end <= text.length && selected.start < selected.end
      ? selected
      : null

  const apply = (style: SpecialTextStyle | null) => {
    const next = applySpecialText(text, range, style)
    if (next.text === text) return
    if (range) {
      restoreRef.current = next.range
      setSelected(next.range)
    }
    onChange(next.text)
  }

  const sampleOf = (style: SpecialTextStyle) => {
    if (!text.trim()) return applySpecialText(EMPTY_SAMPLE, null, style).text
    const { text: changed, range: part } = applySpecialText(text, range, style)
    return changed.slice(part.start, part.end).trim()
  }
  /** 変えられる英数字が 1 つもないか */
  const unchanged = SPECIAL_TEXT_STYLES.every(
    style => applySpecialText(text, range, style).text === text,
  )
  const button = `${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]}`

  return (
    <InlinePanel
      reveal
      ariaLabel={t("post.special.title")}
      className={styles.panel}
      actions={
        <>
          <button
            type="button"
            className={button}
            disabled={
              disabled || applySpecialText(text, range, null).text === text
            }
            onMouseDown={keepSelection}
            onClick={() => apply(null)}
          >
            {t("post.special.reset")}
          </button>
          <button
            type="button"
            className={button}
            onMouseDown={keepSelection}
            onClick={onClose}
          >
            {t("common.close")}
          </button>
        </>
      }
    >
      <div className={styles.head}>
        <strong>{t("post.special.title")}</strong>
        <span className={styles.note} role="status">
          {t(range ? "post.special.selected" : "post.special.whole")}
        </span>
      </div>
      <div className={styles.list}>
        {SPECIAL_TEXT_STYLES.map(style => (
          <button
            key={style}
            type="button"
            className={styles.choice}
            disabled={disabled || unchanged}
            aria-label={t(`post.special.${style}`)}
            onMouseDown={keepSelection}
            onClick={() => apply(style)}
          >
            <span className={styles.sample} aria-hidden>
              {sampleOf(style)}
            </span>
            <span className={styles.note}>{t(`post.special.${style}`)}</span>
          </button>
        ))}
      </div>
      <p className={styles.note}>{t("post.special.note")}</p>
    </InlinePanel>
  )
}

export default SpecialTextPanel
