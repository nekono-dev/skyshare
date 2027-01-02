/**
 * スマホで投稿の言語を選ぶ、下から出る画面と、それを開くボタン。
 *
 * - 開いたときは選んでいる言語を見せ、検索欄に触れるまでキーボードを出さない。
 */
import { useEffect, useRef, useState } from "react"
import SettingsDialog from "@/components/common/dialog/SettingsDialog"
import type { DropdownOption } from "@/components/common/select/Dropdown"
import { filterOptions } from "@/components/common/select/Dropdown/rules/filter"
import { useT } from "@/components/i18n/useTranslation"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  value: string
  options: DropdownOption[]
  onChange: (code: string) => void
  disabled: boolean
}

const LanguageList = ({
  value,
  options,
  onSelect,
}: Pick<Props, "value" | "options"> & { onSelect: (code: string) => void }) => {
  const { t } = useT()
  const [query, setQuery] = useState("")
  const selectedRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "center" })
  }, [])
  const shown = query.trim() ? filterOptions(options, query) : options
  return (
    <>
      <div className={styles.search}>
        <div className={ui["base-input-box"]}>
          <input
            type="search"
            className={ui["base-input-field"]}
            value={query}
            placeholder={t("common.dropdown.searchPlaceholder")}
            aria-label={t("common.dropdown.searchPlaceholder")}
            autoComplete="off"
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              // 投稿フォームの送信にしない
              if (event.key === "Enter") event.preventDefault()
            }}
          />
        </div>
      </div>
      {shown.length === 0 && (
        <p className={styles.empty}>{t("common.dropdown.empty")}</p>
      )}
      <div
        role="listbox"
        aria-label={t("common.postLanguage")}
        className={styles.list}
      >
        {shown.map(option => (
          <button
            key={option.value}
            ref={option.value === value ? selectedRef : undefined}
            type="button"
            role="option"
            aria-selected={option.value === value}
            aria-label={option.label}
            className={styles.option}
            onClick={() => onSelect(option.value)}
          >
            {option.content ?? option.label}
          </button>
        ))}
      </div>
    </>
  )
}

const LanguageSheet = ({ value, options, onChange, disabled }: Props) => {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const name = options.find(option => option.value === value)?.label ?? value
  return (
    <>
      <button
        type="button"
        className={`${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-accent"]} ${ui["disclosure-button"]} ${ui["flush-start"]} ${styles.button}`}
        aria-label={`${t("common.postLanguage")}: ${name}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <span className={styles.name}>{name}</span>
      </button>
      <SettingsDialog
        open={open}
        title={t("common.postLanguage")}
        onClose={close}
        mobile="tall-sheet"
      >
        <LanguageList
          value={value}
          options={options}
          onSelect={code => {
            onChange(code)
            close()
          }}
        />
      </SettingsDialog>
    </>
  )
}

export default LanguageSheet
