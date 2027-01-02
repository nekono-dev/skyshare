/**
 * 投稿フォームの欄に置く、1 行だけの設定のスイッチ。説明は ⓘ を押したときだけ、行の下に出す。
 */
import { useState, type ReactNode } from "react"
import ToggleSwitch from "@/components/common/input/ToggleSwitch"
import PanelIconButton from "@/components/common/section/PanelIconButton"
import { useT } from "@/components/i18n/useTranslation"
import styles from "./index.module.css"

type Props = {
  /** 設定の一意な名前。スイッチの id に使う */
  name: string
  label: string
  /** 名前の左に置く絵 */
  icon?: string
  /** 名前の右に置く印 */
  badge?: ReactNode
  /** ⓘ で出す短い説明 */
  help: ReactNode
  /** 見出しとして太く出すか */
  heading?: boolean
  checked: boolean
  disabled?: boolean
  onCheckedChange: (next: boolean) => void
  /** スイッチの右に置く操作 */
  trailing?: ReactNode
}

const CompactSetting = ({
  name,
  label,
  icon,
  badge,
  help,
  heading = false,
  checked,
  disabled = false,
  onCheckedChange,
  trailing,
}: Props) => {
  const { t } = useT()
  const [helpOpen, setHelpOpen] = useState(false)
  return (
    <div>
      <div className={styles.row}>
        <div className={styles.name}>
          {icon && <img src={icon} width={20} height={20} alt="" />}
          <span className={heading ? styles.heading : undefined}>{label}</span>
          {badge}
          <PanelIconButton
            kind="info"
            ariaLabel={t("common.about", { name: label })}
            expanded={helpOpen}
            onClick={() => setHelpOpen(open => !open)}
          />
        </div>
        <ToggleSwitch
          id={`setting-${name}`}
          className={styles.switch}
          checked={checked}
          disabled={disabled}
          label=""
          aria-label={label}
          onCheckedChange={onCheckedChange}
        />
        {trailing}
      </div>
      {helpOpen && <p className={styles.help}>{help}</p>}
    </div>
  )
}

export default CompactSetting
