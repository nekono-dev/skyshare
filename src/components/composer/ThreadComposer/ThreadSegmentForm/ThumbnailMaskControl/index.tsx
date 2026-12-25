/**
 * セルフラベル付き投稿のサムネ加工（ぼかし/モザイク）の操作部品。
 *
 * - スライダーだけで強さを決める。0 は加工なし（トグルは持たない）。
 * - 方式（ぼかし/モザイク）はプルダウンで選ぶ。
 */
import React from "react"
import { useT } from "@/components/i18n/useTranslation"
import Dropdown from "@/components/common/select/Dropdown"
import Slider from "@/components/common/input/Slider"
import {
  MASK_STRENGTH_MAX,
  type ThumbnailMask,
  type ThumbnailMaskMode,
} from "@/lib/image/thumbnailMask"
import styles from "./index.module.css"

type Props = {
  mask: ThumbnailMask
  onChange: (next: ThumbnailMask) => void
  disabled?: boolean
}

export const ThumbnailMaskControl: React.FC<Props> = ({
  mask,
  onChange,
  disabled = false,
}) => {
  const { t } = useT()
  return (
    <div className={styles.root} data-testid="thumbnail-mask-control">
      <Dropdown
        id="thumbnail-mask-mode"
        value={mask.mode}
        options={[
          { value: "blur", label: t("image.mask.blur") },
          { value: "mosaic", label: t("image.mask.mosaic") },
        ]}
        onChange={mode =>
          onChange({ ...mask, mode: mode as ThumbnailMaskMode })
        }
        disabled={disabled}
        autoWidth
        ariaLabel={t("image.mask.modeAria")}
      />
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
