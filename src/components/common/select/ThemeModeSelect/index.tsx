/**
 * システム設定・ライト・ダークから表示テーマを選ぶ切り替えボタン。
 *
 * - 永続化と DOM への反映は呼び出し側が行う。
 */
import type { ThemeMode } from "@/lib/settings/themeSettings"
import SegmentedControl from "@/components/common/input/SegmentedControl"
import { useT } from "@/components/i18n/useTranslation"
import type { PlainMessageKey } from "@/lib/i18n/translate"

/**
 * 表示テーマ（システム設定に従う/ライト/ダーク）を選択する切り替えボタン。
 *
 * 責務と処理概要:
 * - 選択肢一覧からテーマを選ばせるだけの純粋UIコンポーネントで、
 *   永続化やDOMへの反映は呼び出し側の親コンポーネントが決める。
 */

const THEME_MODE_OPTIONS: { value: ThemeMode; labelKey: PlainMessageKey }[] = [
  { value: "system", labelKey: "settings.theme.system" },
  { value: "light", labelKey: "settings.theme.light" },
  { value: "dark", labelKey: "settings.theme.dark" },
]

export type ThemeModeSelectProps = {
  value: ThemeMode
  onChange: (mode: ThemeMode) => void
  disabled?: boolean
  className?: string
  ariaLabel?: string
}

/**
 * 表示テーマの切り替えボタンを描画する。
 *
 * Input:
 * - `value`: 現在選択中のテーマ
 * - `onChange`: 選択変更時に呼ぶコールバック
 * - `disabled`/`className`/`ariaLabel`: 表示・属性制御
 *
 * Output:
 * - テーマ候補を持つ `SegmentedControl`
 *
 * 例:
 * - 入力: `{ value: "system", onChange: fn }`
 * - 出力: 「システム」が選ばれた切り替えボタン
 */
export const ThemeModeSelect = ({
  value,
  onChange,
  disabled = false,
  className,
  ariaLabel,
}: ThemeModeSelectProps) => {
  const { t } = useT()
  const options = THEME_MODE_OPTIONS.map(option => ({
    value: option.value,
    label: t(option.labelKey),
  }))
  return (
    <SegmentedControl
      value={value}
      options={options}
      onChange={onChange}
      disabled={disabled}
      ariaLabel={ariaLabel ?? t("settings.theme.label")}
      className={className}
    />
  )
}

export default ThemeModeSelect
