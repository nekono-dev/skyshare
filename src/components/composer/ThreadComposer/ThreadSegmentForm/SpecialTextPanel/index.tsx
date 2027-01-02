/**
 * 選んだ文字（なければ本文全体）の書体を変える欄。見本を押すと、その場で本文が置き換わる。
 *
 * - 本文の選択を保つため、ボタンを押しても入力欄からフォーカスを移さない。スマホでは下から出る画面で開くため、
 *   開いたときの選択を覚えておき、閉じたときに戻す。
 * - 変えた後も同じ文字を選んだままにし、続けて別の書体を試せるようにする。
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react"
import PanelIconButton from "@/components/common/section/PanelIconButton"
import { useT } from "@/components/i18n/useTranslation"
import {
  getPlainTextSelection,
  setPlainTextSelection,
} from "../../rules/contentEditableModel"
import {
  applySpecialText,
  specialTextSample,
  SPECIAL_TEXT_STYLES,
  type SpecialTextStyle,
  type TextRange,
} from "../../rules/specialText"
import ToolPanel from "../../ToolPanel"
import { useMobileLayout } from "../../ToolPanel/useMobileLayout"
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

/** 見本が 1 つでも入りきらなければ、書体の名前をすべて省いて見本を広く見せる */
const fitNames = (list: HTMLElement) => {
  delete list.dataset.names
  const samples = [...list.querySelectorAll<HTMLElement>(`.${styles.sample}`)]
  if (samples.some(({ scrollWidth, clientWidth }) => scrollWidth > clientWidth))
    list.dataset.names = "hidden"
}

/** 入力欄にフォーカスがあるときの、選んでいる範囲。選んでいなければ null */
const readSelection = (editor: HTMLDivElement): TextRange | null => {
  const range = getPlainTextSelection(editor)
  return range && range.start !== range.end ? range : null
}

const SpecialTextPanel = ({
  text,
  onChange,
  editorRef,
  disabled,
  onClose,
}: Props) => {
  const { t } = useT()
  const mobile = useMobileLayout()
  /** 開いたときに入力していたか */
  const [wasTyping] = useState(
    () => document.activeElement === editorRef.current,
  )
  const [selected, setSelected] = useState<TextRange | null>(() =>
    wasTyping && editorRef.current ? readSelection(editorRef.current) : null,
  )
  const [helpOpen, setHelpOpen] = useState(false)
  const restoreRef = useRef<TextRange | null>(null)

  useEffect(() => {
    const read = () => {
      const editor = editorRef.current
      // 入力欄から離れている間の変化では、最後に選んだ範囲を保つ
      if (!editor || document.activeElement !== editor) return
      setSelected(readSelection(editor))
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

  const close = () => {
    onClose()
    const editor = editorRef.current
    if (!mobile || !wasTyping || !editor) return
    editor.focus({ preventScroll: true })
    if (range) setPlainTextSelection(editor, range)
  }

  const samples = SPECIAL_TEXT_STYLES.map(style => ({
    style,
    sample: specialTextSample(text, range, style),
  }))
  /** 変えられる英数字が 1 つもないか */
  const unchanged = samples.every(({ sample }) => sample === null)
  const shown = samples.map(({ style, sample }) => ({
    style,
    sample: sample ?? applySpecialText(EMPTY_SAMPLE, null, style).text,
  }))
  const listRef = useRef<HTMLDivElement>(null)
  const shownKey = shown.map(({ sample }) => sample).join("\n")
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const fit = () => fitNames(list)
    fit()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(fit)
    observer.observe(list)
    return () => observer.disconnect()
  }, [shownKey])

  const status = (
    <span className={styles.note} role="status">
      {t(range ? "post.special.selected" : "post.special.whole")}
    </span>
  )
  const tools = (
    <>
      <PanelIconButton
        kind="info"
        ariaLabel={t("common.about", { name: t("post.special.title") })}
        expanded={helpOpen}
        onMouseDown={keepSelection}
        onClick={() => setHelpOpen(open => !open)}
      />
      <button
        type="button"
        className={styles.reset}
        disabled={disabled || applySpecialText(text, range, null).text === text}
        onMouseDown={keepSelection}
        onClick={() => apply(null)}
      >
        {t("post.special.reset")}
      </button>
    </>
  )
  return (
    <ToolPanel
      title={t("post.special.title")}
      onClose={close}
      headerAction={
        <span className={styles.actions}>
          {status}
          {tools}
        </span>
      }
      inlineHead={
        <div className={styles.head}>
          <strong>{t("post.special.title")}</strong>
          {status}
          <span className={styles.actions}>
            {tools}
            <PanelIconButton
              kind="close"
              ariaLabel={t("common.close")}
              onMouseDown={keepSelection}
              onClick={close}
            />
          </span>
        </div>
      }
    >
      {helpOpen && <p className={styles.note}>{t("post.special.note")}</p>}
      <div ref={listRef} className={styles.list}>
        {shown.map(({ style, sample }) => (
          <button
            key={style}
            type="button"
            className={styles.choice}
            disabled={disabled || unchanged}
            aria-label={t(`post.special.${style}`)}
            title={t(`post.special.${style}`)}
            onMouseDown={keepSelection}
            onClick={() => apply(style)}
          >
            <span className={styles.sample} aria-hidden>
              {sample}
            </span>
            <span className={`${styles.note} ${styles.name}`}>
              {t(`post.special.${style}`)}
            </span>
          </button>
        ))}
      </div>
    </ToolPanel>
  )
}

export default SpecialTextPanel
