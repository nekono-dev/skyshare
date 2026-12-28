/**
 * 選んだ画像の操作（説明文・並べ替え・外す）を、画像のすぐ近くに出す欄。
 */
import { useEffect, useState } from "react"
import type { CounterSpec } from "@/components/common/input/CharacterCounters"
import CountedTextInput from "@/components/common/input/CountedTextInput"
import InlinePanel from "@/components/common/section/InlinePanel"
import { useT } from "@/components/i18n/useTranslation"
import closeIcon from "@/images/close-muted.svg"
import { countGraphemes } from "@/lib/share/textCount"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

const MAX_ALT = 1000

type Props = {
  /** 何枚目か（0 から） */
  index: number
  total: number
  /** リンクカードに入る画像か */
  inCard: boolean
  alt: string
  onAltChange: (next: string) => void
  /** 前（-1）か後ろ（1）へ動かす */
  onMove: (offset: -1 | 1) => void
  onRemove: () => void
  onClose: () => void
  disabled: boolean
}

const ImagePanel = ({
  index,
  total,
  inCard,
  alt,
  onAltChange,
  onMove,
  onRemove,
  onClose,
  disabled,
}: Props) => {
  const { t } = useT()
  const title = t("image.panel.title", { index: index + 1 })
  // 説明文の入力中の内容。入力していなければ null
  const [draft, setDraft] = useState<string | null>(null)
  // 別の画像へ移ったときに、前の画像の入力を持ち越さない（並べ替えでは、開いたままにしない）
  useEffect(() => setDraft(null), [index])

  const counters: CounterSpec[] = [
    {
      key: "alt",
      label: t("image.panel.altCounter"),
      count: countGraphemes,
      maxAssumed: MAX_ALT,
      errorAt: MAX_ALT,
    },
  ]
  const button = `${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]}`
  const heading = (
    <span className={styles.heading}>
      <span>{title}</span>
      <span className={styles.place}>
        {t(inCard ? "image.panel.inCard" : "image.panel.outside")}
      </span>
      <button
        type="button"
        className={`${ui["base-button"]} ${ui["ghost-button"]} ${ui["nontext-button"]} ${ui["md-button"]}`}
        aria-label={t("common.close")}
        onClick={onClose}
      >
        <img src={closeIcon.src} width={18} height={18} alt="" />
      </button>
    </span>
  )

  if (draft !== null)
    return (
      <InlinePanel
        ariaLabel={title}
        title={heading}
        actions={
          <>
            <button
              type="button"
              className={button}
              onClick={() => setDraft(null)}
            >
              {t("common.cancel")}
            </button>
            <button
              type="button"
              className={`${ui["base-button"]} ${ui["text-button"]} ${ui["blue-button"]}`}
              disabled={disabled || countGraphemes(draft) > MAX_ALT}
              onClick={() => {
                onAltChange(draft)
                setDraft(null)
              }}
            >
              {t("common.apply")}
            </button>
          </>
        }
      >
        <label className={styles.field}>
          <span className={styles.label}>{t("image.alt.prompt")}</span>
          <CountedTextInput
            multiline
            autoGrow
            rows={3}
            maxRows={6}
            value={draft}
            onChange={setDraft}
            disabled={disabled}
            counters={counters}
            placeholder={t("image.alt.placeholder")}
          />
        </label>
      </InlinePanel>
    )

  const operation = (
    mark: string,
    label: string,
    onClick: () => void,
    unavailable = false,
    className = "",
  ) => (
    <button
      type="button"
      className={`${button} ${styles.operation} ${className}`}
      disabled={disabled || unavailable}
      onClick={onClick}
    >
      <span aria-hidden>{mark}</span>
      <span className={styles.name}>{label}</span>
    </button>
  )
  return (
    <InlinePanel ariaLabel={title} title={heading}>
      <div className={styles.operations}>
        {operation("ALT", t("image.panel.alt"), () => setDraft(alt))}
        {operation("←", t("image.panel.prev"), () => onMove(-1), index === 0)}
        {operation(
          "→",
          t("image.panel.next"),
          () => onMove(1),
          index === total - 1,
        )}
        {operation(
          "×",
          t("image.panel.remove"),
          onRemove,
          false,
          styles.danger,
        )}
      </div>
    </InlinePanel>
  )
}

export default ImagePanel
