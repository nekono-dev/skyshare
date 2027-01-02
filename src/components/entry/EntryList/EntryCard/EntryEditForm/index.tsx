/**
 * Entry の見出しとキャプションを、一覧の行の中で編集する欄。
 *
 * - 空文字も有効な値として保存できる。内容が変わっていないときだけ、保存を押せなくする。
 */
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { updateEntry } from "@/client/openapi/client"
import type { CounterSpec } from "@/components/common/input/CharacterCounters"
import CountedTextInput from "@/components/common/input/CountedTextInput"
import Loading from "@/components/common/Loading"
import InlinePanel from "@/components/common/section/InlinePanel"
import { useT } from "@/components/i18n/useTranslation"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import { countUtf8Bytes } from "@/util/utf8Bytes"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  uri: string
  initialHeading?: string
  initialCaption?: string
  onClose: () => void
  onSaved: (next: { heading: string; caption: string }) => void
}

const HEADING_MAX_BYTES = 100
const CAPTION_MAX_BYTES = 300

const EntryEditForm = ({
  uri,
  initialHeading = "",
  initialCaption = "",
  onClose,
  onSaved,
}: Props) => {
  const { t } = useT()
  const id = useId()
  const counters = useMemo(() => {
    const build = (key: string, max: number): CounterSpec[] => [
      {
        key,
        label: t("entry.edit.remaining"),
        count: countUtf8Bytes,
        maxAssumed: max,
        errorAt: max,
      },
    ]
    return {
      heading: build("heading", HEADING_MAX_BYTES),
      caption: build("caption", CAPTION_MAX_BYTES),
    }
  }, [t])
  const [heading, setHeading] = useState(initialHeading)
  const [caption, setCaption] = useState(initialCaption)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<PlainMessageKey | null>(null)
  // 連打時、state 更新の再レンダーが反映される前に多重リクエストが走るのを防ぐ。
  const isSavingRef = useRef(false)
  const isUnchanged = heading === initialHeading && caption === initialCaption

  /** 入力中の内容を保存する。失敗したら、入力を残したまま理由を出す */
  const save = async () => {
    if (isSavingRef.current || isUnchanged) return
    isSavingRef.current = true
    setIsSaving(true)
    setSaveError(null)
    try {
      const res = await updateEntry({ uri, heading, caption })
      if (res.status !== 200) {
        setSaveError("entry.edit.updateFailed")
        return
      }
      onSaved({ heading, caption })
    } catch (err) {
      console.error("EntryEditForm: failed to update entry", err)
      setSaveError("entry.edit.updateFailed")
    } finally {
      isSavingRef.current = false
      setIsSaving(false)
    }
  }

  /** キャプション欄では、Ctrl（Mac は Cmd）+ Enter でも保存できる */
  const handleCaptionKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return
    event.preventDefault()
    void save()
  }

  return (
    <InlinePanel
      ariaLabel={t("entry.edit.aria")}
      actions={
        <>
          <button
            type="button"
            className={`${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]}`}
            onClick={onClose}
            disabled={isSaving}
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className={`${ui["base-button"]} ${ui["text-button"]} ${ui["blue-button"]}`}
            onClick={() => void save()}
            disabled={isSaving || isUnchanged}
          >
            {t("common.save")}
          </button>
        </>
      }
    >
      {isSaving && <Loading overlay message={t("common.saving")} />}
      <label className={styles.field} htmlFor={`${id}-heading`}>
        {t("entry.edit.heading")}
        <CountedTextInput
          id={`${id}-heading`}
          value={heading}
          onChange={setHeading}
          disabled={isSaving}
          counters={counters.heading}
        />
      </label>
      <label className={styles.field} htmlFor={`${id}-caption`}>
        {t("entry.edit.caption")}
        <CountedTextInput
          id={`${id}-caption`}
          multiline
          rows={3}
          maxRows={6}
          autoGrow
          value={caption}
          onChange={setCaption}
          onKeyDown={handleCaptionKeyDown}
          disabled={isSaving}
          counters={counters.caption}
        />
      </label>
      {saveError ? (
        <p role="alert" className={styles.error}>
          {t(saveError)}
        </p>
      ) : null}
    </InlinePanel>
  )
}

export default EntryEditForm
