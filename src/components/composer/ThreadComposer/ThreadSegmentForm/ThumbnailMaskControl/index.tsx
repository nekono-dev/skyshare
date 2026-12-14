/**
 * セルフラベル付き投稿のサムネ加工（ぼかし/モザイク）の操作部品。
 *
 * - スライダーだけで強さを決める。0 は加工なし（トグルは持たない）。
 * - 方式（ぼかし/モザイク）はプルダウンで選ぶ。
 */
import React from "react"
import Dropdown from "@/components/common/select/Dropdown"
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
}) => (
  <div className={styles.root} data-testid="thumbnail-mask-control">
    <Dropdown
      id="thumbnail-mask-mode"
      value={mask.mode}
      options={[
        { value: "blur", label: "ぼかし" },
        { value: "mosaic", label: "モザイク" },
      ]}
      onChange={mode => onChange({ ...mask, mode: mode as ThumbnailMaskMode })}
      disabled={disabled}
      autoWidth
      ariaLabel="サムネの加工方式"
    />
    <input
      type="range"
      className={styles.slider}
      min={0}
      max={MASK_STRENGTH_MAX}
      value={mask.strength}
      disabled={disabled}
      aria-label="サムネの加工の強さ（0で加工なし）"
      onChange={e => onChange({ ...mask, strength: Number(e.target.value) })}
    />
  </div>
)

export default ThumbnailMaskControl
