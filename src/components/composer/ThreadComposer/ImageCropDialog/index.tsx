/**
 * リンクカードの見え方（位置・拡大率・加工）をまとめて調整する画面。
 *
 * - スマホは縦に並べ、広い画面は左にカード、右に操作を置く。操作はたため、たたむとカードが広がる。
 * - 変えた内容は OK を押すまでこの画面だけで持ち、閉じる操作では捨てる（開く前の状態に戻る）。
 * - 全スロットの切り抜きが決まってから画像を処理し、処理中は閉じる操作を抑止する。
 */
import { useState } from "react"
import SettingsDialog from "@/components/common/dialog/SettingsDialog"
import Slider from "@/components/common/input/Slider"
import Loading from "@/components/common/Loading"
import LinkCard from "@/components/common/media/LinkCard"
import CardGrid from "@/components/common/media/LinkCard/CardGrid"
import CropSlot, {
  MAX_ZOOM,
  type SlotCropState,
} from "@/components/composer/ThreadComposer/ImageCropDialog/CropSlot"
import MaskPicker from "@/components/composer/ThreadComposer/ImageCropDialog/MaskPicker"
import { useT } from "@/components/i18n/useTranslation"
import panelIcon from "@/images/panel.svg"
import { VISUAL_IMAGE_COUNT } from "@/lib/image/postImageLimits"
import {
  createCroppedThumbnail,
  createProcessedImages,
  getSlotDefs,
  type CompositeOverlay,
} from "@/lib/image/postImageProcessing"
import type { ThumbnailMask } from "@/lib/image/thumbnailMask"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  /** 対象の画像。先頭の 4 枚だけを扱う */
  imageUrls: string[]
  initialCropStates?: (SlotCropState | null)[]
  /**
   * 指定すると、原本画像の処理を行わず、visual（合成サムネイル）だけを生成する
   * （動画の poster のように原本を投稿しない場合）。`onConfirm` の `originalBlobs` は空配列になる。
   */
  overlay?: CompositeOverlay
  /** 開いた時点の加工 */
  mask: ThumbnailMask
  /** OK が押され、画像の処理が終わったとき。`mask` は選び直した加工 */
  onConfirm: (
    originalBlobs: Blob[],
    thumbnailBlob: Blob,
    cropStates: SlotCropState[],
    mask: ThumbnailMask,
  ) => void
  onCancel: () => void
}

export const Component = ({
  imageUrls,
  initialCropStates = [],
  overlay,
  mask: initialMask,
  onConfirm,
  onCancel,
}: Props) => {
  const { t } = useT()
  const urls = imageUrls.slice(0, VISUAL_IMAGE_COUNT)
  const slotDefs = getSlotDefs(urls.length)
  const [cropStates, setCropStates] = useState<SlotCropState[]>(() =>
    urls.map(
      (_, i) =>
        initialCropStates[i] ?? {
          crop: { x: 0, y: 0 },
          zoom: 1,
          cropPixels: null,
        },
    ),
  )
  const [minZooms, setMinZooms] = useState<number[]>(() => urls.map(() => 1))
  const [mask, setMask] = useState(initialMask)
  // 拡大率のスライダーで動かす画像
  const [selected, setSelected] = useState(0)
  const [folded, setFolded] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)

  const updateSlot = (index: number, change: Partial<SlotCropState>) =>
    setCropStates(prev =>
      prev.map((state, i) => (i === index ? { ...state, ...change } : state)),
    )

  const canConfirm = cropStates.every(state => state.cropPixels !== null)
  const minZoom = minZooms[selected] ?? 1
  const zoom = cropStates[selected]?.zoom ?? 1

  /** 画像を処理して親へ渡す。失敗したら処理中だけを解き、もう一度押せるようにする */
  const handleConfirm = async () => {
    if (!canConfirm || isProcessing) return
    setIsProcessing(true)
    try {
      if (overlay) {
        const thumbnailBlob = await createCroppedThumbnail(
          urls,
          cropStates,
          overlay,
          mask,
        )
        onConfirm([], thumbnailBlob, cropStates, mask)
        return
      }
      const { originalBlobs, thumbnailBlob } = await createProcessedImages(
        urls,
        cropStates,
        mask,
      )
      onConfirm(originalBlobs, thumbnailBlob, cropStates, mask)
    } catch (err) {
      console.error(err)
      setIsProcessing(false)
    }
  }

  return (
    <SettingsDialog
      open
      width="xl"
      title={t("image.crop.title")}
      onClose={isProcessing ? () => {} : onCancel}
      headerAction={
        <button
          type="button"
          className={`${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-accent"]} ${styles.fold}`}
          aria-expanded={!folded}
          aria-controls="link-card-controls"
          onClick={() => setFolded(prev => !prev)}
        >
          <img src={panelIcon.src} width={18} height={18} alt="" />
          {t(folded ? "image.crop.unfold" : "image.crop.fold")}
        </button>
      }
    >
      {isProcessing && <Loading overlay message={t("image.crop.processing")} />}
      <div className={`${styles.body} ${folded ? styles.folded : ""}`}>
        <p className={styles.caption}>
          {t("image.crop.caption")}
          <span className={styles["for-touch"]}>
            {t("image.crop.howToTouch")}
          </span>
          <span className={styles["for-mouse"]}>
            {t("image.crop.howToMouse")}
          </span>
        </p>

        <div className={styles.card} data-no-sheet-drag>
          <LinkCard title={t("image.card.title")} note="1200 x 630" inlineNote>
            <CardGrid count={urls.length}>
              {slotDefs.map((def, i) => (
                <div
                  key={i}
                  style={{ gridArea: `slot${i}` }}
                  className={styles.slot}
                  data-selected={
                    (urls.length > 1 && i === selected) || undefined
                  }
                  onPointerDown={() => setSelected(i)}
                  onWheel={() => setSelected(i)}
                >
                  <CropSlot
                    imageUrl={urls[i]}
                    aspect={def.w / def.h}
                    initialCropPixels={cropStates[i].cropPixels}
                    zoom={cropStates[i].zoom}
                    mask={mask}
                    onZoomChange={value => updateSlot(i, { zoom: value })}
                    onChange={state => updateSlot(i, state)}
                    onMinZoomChange={value =>
                      setMinZooms(prev =>
                        prev.map((old, j) => (j === i ? value : old)),
                      )
                    }
                  />
                </div>
              ))}
            </CardGrid>
          </LinkCard>
        </div>

        <div id="link-card-controls" className={styles.controls}>
          {urls.length > 1 && (
            <div className={styles.images}>
              {urls.map((url, i) => (
                <button
                  key={url}
                  type="button"
                  className={styles.image}
                  aria-label={t("image.crop.selectImage", { index: i + 1 })}
                  aria-pressed={i === selected}
                  onClick={() => setSelected(i)}
                >
                  <img src={url} alt="" />
                </button>
              ))}
            </div>
          )}
          <div className={styles.zoom}>
            <span aria-hidden>{t("image.crop.zoom")}</span>
            <Slider
              min={minZoom}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              aria-label={t("image.crop.zoom")}
              onChange={value => updateSlot(selected, { zoom: value })}
            />
            <output className={styles.value} aria-hidden>
              {t("image.crop.zoomValue", {
                value: (zoom / minZoom).toFixed(1),
              })}
            </output>
          </div>
          <hr className={styles.line} />
          <MaskPicker mask={mask} onChange={setMask} sampleUrl={urls[0]} />
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={`${ui["base-button"]} ${ui["text-button"]} ${ui["gray-button"]}`}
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
    </SettingsDialog>
  )
}

export default Component
