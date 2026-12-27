/**
 * 投稿のサムネをぼかす設定の操作部品。
 *
 * - 種類はプルダウンで選ぶ。種類を変えると、強さはその種類の初期値になる。
 * - 強さ 0 が「ぼかしなし」。プルダウンの「ぼかしなし」も強さ 0 として扱う。
 * - 種類の名前の長さで幅や折り返しが変わらないようにする。動かしている最中にスライダーの位置が
 *   ずれると、指の下の値が飛び続けるため。
 */
import React from "react"
import { useT } from "@/components/i18n/useTranslation"
import Dropdown from "@/components/common/select/Dropdown"
import Slider from "@/components/common/input/Slider"
import {
  isMaskActive,
  MASK_INITIAL_STRENGTH,
  MASK_STRENGTH_MAX,
  THUMBNAIL_MASK_MODES,
  type ThumbnailMask,
  type ThumbnailMaskMode,
} from "@/lib/image/thumbnailMask"
import styles from "./index.module.css"

type Props = {
  mask: ThumbnailMask
  onChange: (next: ThumbnailMask) => void
  disabled?: boolean
}

/** プルダウンの「ぼかしなし」の値 */
const NONE = "none"

export const ThumbnailMaskControl: React.FC<Props> = ({
  mask,
  onChange,
  disabled = false,
}) => {
  const { t } = useT()
  const handleModeChange = (value: string) => {
    if (value === NONE) {
      onChange({ ...mask, strength: 0 })
      return
    }
    const mode = value as ThumbnailMaskMode
    // 選択中の種類をもう一度選んだだけなら、調整した強さを保つ
    if (isMaskActive(mask) && mode === mask.mode) return
    onChange({ mode, strength: MASK_INITIAL_STRENGTH[mode] })
  }
  return (
    <div className={styles.root} data-testid="thumbnail-mask-control">
      <div className={styles.mode}>
        <Dropdown
          id="thumbnail-mask-mode"
          value={isMaskActive(mask) ? mask.mode : NONE}
          options={[
            { value: NONE, label: t("image.mask.none") },
            ...THUMBNAIL_MASK_MODES.map(mode => ({
              value: mode,
              label: t(`image.mask.${mode}`),
            })),
          ]}
          onChange={handleModeChange}
          disabled={disabled}
          ariaLabel={t("image.mask.modeAria")}
        />
      </div>
      <Slider
        className={styles.slider}
        min={0}
        max={MASK_STRENGTH_MAX}
        value={mask.strength}
        disabled={disabled}
        aria-label={t("image.mask.strengthAria")}
        onChange={strength => onChange({ ...mask, strength })}
      />
    </div>
  )
}

export default ThumbnailMaskControl
