/**
 * 選んだ添付（画像・動画）の操作（説明文・並べ替え・外す）を、添付のすぐ近くに出す欄。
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
  title: string
  /** 見出しの右に添える短い説明 */
  note?: string
  alt: string
  onAltChange: (next: string) => void
  /** 前（-1）か後ろ（1）へ動かす。並べ替えのない添付では渡さない */
  move?: {
    canPrev: boolean
    canNext: boolean
    onMove: (offset: -1 | 1) => void
  }
  onRemove: () => void
  onClose: () => void
  disabled: boolean
}

const MediaPanel = ({
  title,
  note,
  alt,
  onAltChange,
  move,
  onRemove,
  onClose,
  disabled,
}: Props) => {
  const { t } = useT()
  // 説明文の入力中の内容。入力していなければ null
  const [draft, setDraft] = useState<string | null>(null)
  // 別の画像へ移ったときに、前の画像の入力を持ち越さない（並べ替えでは、開いたままにしない）
  useEffect(() => setDraft(null), [title])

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
      <span className={styles.place}>{note}</span>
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
        key="alt"
        reveal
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
    <InlinePanel key="operations" reveal ariaLabel={title} title={heading}>
      <div className={styles.operations}>
        {operation("ALT", t("image.panel.alt"), () => setDraft(alt))}
        {move &&
          operation(
            "←",
            t("image.panel.prev"),
            () => move.onMove(-1),
            !move.canPrev,
          )}
        {move &&
          operation(
            "→",
            t("image.panel.next"),
            () => move.onMove(1),
            !move.canNext,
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

export default MediaPanel
