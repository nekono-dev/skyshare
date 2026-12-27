/**
 * 複数画像のクロップ調整をまとめて確定するダイアログ。
 *
 * - 合成サムネイルの調整画面では画像ごとのラベルを表示しない。
 * - 全スロットのクロップ完了後に画像処理を行い、処理中は閉じ操作を抑止する。
 */
import { useT } from "@/components/i18n/useTranslation"
import { useEffect, useState } from "react"
import CropSlot, {
  type SlotCropState,
} from "@/components/composer/ThreadComposer/ImageCropDialog/CropSlot"
import Overlay from "@/components/common/dialog/Overlay"
import Slider from "@/components/common/input/Slider"
import Loading from "@/components/common/Loading"
import {
  createCroppedThumbnail,
  createProcessedImages,
  getSlotDefs,
  type CompositeOverlay,
} from "@/lib/image/postImageProcessing"
import { VISUAL_IMAGE_COUNT } from "@/lib/image/postImageLimits"
import type { ThumbnailMask } from "@/lib/image/thumbnailMask"
import styles from "./index.module.css"
import ui from "@/styles/ui.module.css"

type Props = {
  imageUrls: string[]
  initialCropStates?: (SlotCropState | null)[]
  /**
   * 指定すると、原本画像の処理を行わず、visual（合成サムネイル）だけを生成する
   * （動画の poster のように原本を投稿しない場合）。`onConfirm` の `originalBlobs` は空配列になる。
   */
  overlay?: CompositeOverlay
  /** セルフラベル付きのときのサムネ加工（確定時のサムネに反映する） */
  mask?: ThumbnailMask | null
  onConfirm: (
    originalBlobs: Blob[],
    thumbnailBlob: Blob,
    cropStates: SlotCropState[],
  ) => void
  onCancel: () => void
}

/**
 * 画像クロップダイアログを描画する。
 *
 * Input:
 * - `imageUrls`: クロップ対象画像 URL 配列
 * - `initialCropStates`: 初期クロップ状態配列
 * - `overlay`: 指定時は visual のみ生成し、確定時にこのオーバーレイを重ねる
 * - `onConfirm`: 画像処理完了時コールバック
 * - `onCancel`: キャンセル時コールバック
 *
 * Output:
 * - オーバーレイ上のクロップ調整 UI
 *
 * 例:
 * - 入力: 2枚の画像 URL
 * - 出力: 2 スロットのクロップダイアログ
 */
export const Component: React.FC<Props> = ({
  imageUrls,
  initialCropStates = [],
  overlay,
  mask,
  onConfirm,
  onCancel,
}) => {
  const { t } = useT()
  const count = Math.min(VISUAL_IMAGE_COUNT, Math.max(1, imageUrls.length))
  const slotDefs = getSlotDefs(count)
  const [cropStates, setCropStates] = useState<SlotCropState[]>(() =>
    Array.from({ length: count }).map(
      (_, i) =>
        initialCropStates[i] ?? {
          crop: { x: 0, y: 0 },
          zoom: 1,
          cropPixels: null,
        },
    ),
  )
  const [minZooms, setMinZooms] = useState<number[]>(() =>
    Array.from({ length: count }).map(() => 1),
  )
  const [isProcessing, setIsProcessing] = useState(false)

  useEffect(() => {
    setCropStates(
      Array.from({ length: count }).map(
        (_, i) =>
          initialCropStates[i] ?? {
            crop: { x: 0, y: 0 },
            zoom: 1,
            cropPixels: null,
          },
      ),
    )
    setMinZooms(Array.from({ length: count }).map(() => 1))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrls.length])

  /**
   * 指定インデックスのクロップ状態を更新する。
   *
   * Input:
   * - `idx`: 対象スロット index
   * - `state`: 新しい切り抜き位置（ズーム値は `handleZoomChange` だけが更新する）
   *
   * Output:
   * - 返り値なし（`cropStates` を更新）
   */
  const handleSlotChange = (
    idx: number,
    state: Omit<SlotCropState, "zoom">,
  ) => {
    setCropStates(prev => {
      const next = prev.slice()
      next[idx] = { ...next[idx], ...state }
      return next
    })
  }

  /**
   * 指定インデックスの最小ズームを更新する（ズームスライダーの `min` 値に使う）。
   *
   * Input:
   * - `idx`: 対象スロット index
   * - `value`: 算出された最小ズーム
   *
   * Output:
   * - 返り値なし（`minZooms` を更新）
   */
  const handleMinZoomChange = (idx: number, value: number) => {
    setMinZooms(prev => {
      const next = prev.slice()
      next[idx] = value
      return next
    })
  }

  /**
   * ズーム値の変更（スライダー・画像上の操作）を該当スロットのクロップ状態へ反映する。
   *
   * Input:
   * - `idx`: 対象スロット index
   * - `zoom`: 新しいズーム値
   *
   * Output:
   * - 返り値なし（`cropStates[idx].zoom` を更新。`CropSlot` はこの値で表示する）
   */
  const handleZoomChange = (idx: number, zoom: number) => {
    setCropStates(prev => {
      const next = prev.slice()
      next[idx] = { ...next[idx], zoom }
      return next
    })
  }

  const canConfirm =
    cropStates.length === slotDefs.length &&
    cropStates.every(s => s.cropPixels !== null)

  /**
   * 全スロットの切り抜き状態を使って画像処理を実行し、親へ結果を返す。
   *
   * 失敗時の方針:
   * - 例外はログ出力し、処理中状態だけ解除してユーザーが再試行できるようにする。
   *
   * Output:
   * - 返り値なし（`onConfirm` を呼び出し）
   */
  const handleConfirm = async () => {
    if (!canConfirm || isProcessing) return
    setIsProcessing(true)
    try {
      if (overlay) {
        const thumbnailBlob = await createCroppedThumbnail(
          imageUrls,
          cropStates,
          overlay,
          mask,
        )
        onConfirm([], thumbnailBlob, cropStates)
        return
      }
      const { originalBlobs, thumbnailBlob } = await createProcessedImages(
        imageUrls,
        cropStates,
        mask,
      )
      onConfirm(originalBlobs, thumbnailBlob, cropStates)
    } catch (err) {
      console.error(err)
      setIsProcessing(false)
    }
  }

  return (
    <Overlay
      open
      onClose={isProcessing ? () => {} : onCancel}
      mobile="sheet"
      contentClassName={ui["width-xl"]}
    >
      {isProcessing && <Loading overlay message={t("image.crop.processing")} />}
      <div
        className={`${ui["base-card"]} ${ui["dialog-card"]}`}
        role="dialog"
        aria-label={t("image.crop.title")}
      >
        <h3 className={styles.title}>{t("image.crop.title")}</h3>
        <p className={styles.caption}>{t("image.crop.caption")}</p>

        <div
          className={`${styles["composite-area"]} ${styles[`layout${count}`]}`}
          data-no-sheet-drag
        >
          {slotDefs.map((def, i) => (
            <div
              key={i}
              style={{ gridArea: `slot${i}` }}
              className={styles["slot-container"]}
            >
              <CropSlot
                imageUrl={imageUrls[i]}
                aspect={def.w / def.h}
                initialCropPixels={cropStates[i]?.cropPixels ?? null}
                zoom={cropStates[i]?.zoom ?? 1}
                onZoomChange={zoom => handleZoomChange(i, zoom)}
                onChange={s => handleSlotChange(i, s)}
                onMinZoomChange={value => handleMinZoomChange(i, value)}
              />
            </div>
          ))}
        </div>

        <div className={styles["zoom-controls"]}>
          {slotDefs.map((_, i) => (
            <Slider
              key={i}
              className={styles["zoom-slider"]}
              min={minZooms[i] ?? 1}
              max={8}
              step={0.01}
              value={cropStates[i]?.zoom ?? 1}
              onChange={zoom => handleZoomChange(i, zoom)}
            />
          ))}
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={`${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]}`}
            onClick={onCancel}
            disabled={isProcessing}
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className={`${ui["base-button"]} ${ui["text-button"]} ${ui["blue-button"]}`}
            onClick={handleConfirm}
            disabled={!canConfirm || isProcessing}
          >
            {t("common.ok")}
          </button>
        </div>
      </div>
    </Overlay>
  )
}

export default Component
