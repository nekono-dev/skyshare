/**
 * 単一画像のクロップ操作を提供するコンポーネント。
 *
 * - ズーム値は呼び出し元だけが持つ。ここにも持って互いに書き戻すと、素早い操作で値が食い違ったときに
 *   更新が止まらなくなり、画面全体が消える（React の更新回数の上限）。
 * - 最小ズームは外部スライダー向けに通知する。
 * - 加工は、切り抜いた絵の上に重ねて見せる。位置を動かしている間は隠し、元の絵を見て決められるようにする。
 */
import React, { useEffect, useRef, useState } from "react"
import Cropper, {
  getInitialCropFromCroppedAreaPixels,
  type Area,
} from "react-easy-crop"
import MaskedSlotPreview from "@/components/composer/ThreadComposer/ImagePicker/MaskedSlotPreview"
import type { ThumbnailMask } from "@/lib/image/thumbnailMask"
import styles from "./index.module.css"

export type SlotCropState = {
  crop: { x: number; y: number }
  zoom: number
  cropPixels: Area | null
}

/** 拡大率の上限 */
export const MAX_ZOOM = 8

type Props = {
  imageUrl: string
  aspect: number
  /** 現在のズーム値（呼び出し元が持つ） */
  zoom: number
  /** ズーム値の変更（2本指の操作・ホイール・読み込み時の初期化）を通知する */
  onZoomChange: (zoom: number) => void
  /** 切り抜く範囲（元の画像の画素数）。開いた直後の位置と、加工を重ねる範囲に使う */
  initialCropPixels?: Area | null
  /** 切り抜き位置の変化を通知する（ズーム値は含まない） */
  onChange?: (state: Omit<SlotCropState, "zoom">) => void
  /** 画像読み込み完了時に算出した最小ズームを報告する（外部スライダーの min 値に使う）。 */
  onMinZoomChange?: (minZoom: number) => void
  /** 重ねて見せる加工 */
  mask: ThumbnailMask
}

/**
 * クロップスロットを描画する。
 *
 * Input:
 * - `imageUrl`: 編集対象画像 URL
 * - `aspect`: 切り抜きアスペクト比
 * - `zoom`: 現在のズーム値
 * - `onZoomChange`: ズーム値の変更通知
 * - `initialCropPixels`: 初期切り抜き領域（自然画像座標）
 * - `onChange`: クロップ状態変化通知
 * - `onMinZoomChange`: 最小ズーム算出通知
 * - `mask`: 重ねて見せる加工
 *
 * Output:
 * - 画像クロップ UI（Cropper のみ。ズームスライダーは含まない）
 *
 * 例:
 * - 入力: `{ imageUrl: "blob:...", aspect: 1.9 }`
 * - 出力: 1.9 比率のクロップビュー
 */
const CropSlot: React.FC<Props> = ({
  imageUrl,
  aspect,
  zoom,
  onZoomChange,
  initialCropPixels = null,
  onChange,
  onMinZoomChange,
  mask,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [minZoom, setMinZoom] = useState(1)
  const [isMoving, setIsMoving] = useState(false)
  const [cropFrameSize, setCropFrameSize] = useState<{
    width: number
    height: number
  } | null>(null)
  // react-easy-crop は画像読み込み完了時、`onMediaLoaded` を呼ぶより前に
  // まだ補正前の crop/zoom（{0,0}/1）で `onCropComplete` を1回発火させる。
  // このタイミングで報告される cropPixels は幅・高さが 0 になりうる不正な値であり、
  // かつ react-easy-crop 側の再計算で確実に上書きされる保証もない。
  // 補正が完了するまでは onCropComplete を親へ伝播させない。
  const isInitializedRef = useRef(false)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    /**
     * 現在のコンテナ実寸をクロップフレームへ反映する。
     */
    const updateCropFrameSize = () => {
      const width = container.clientWidth
      const height = container.clientHeight

      if (width <= 0 || height <= 0) {
        return
      }

      setCropFrameSize({ width, height })
    }

    updateCropFrameSize()

    if (typeof ResizeObserver !== "undefined") {
      const resizeObserver = new ResizeObserver(updateCropFrameSize)
      resizeObserver.observe(container)
      return () => resizeObserver.disconnect()
    }

    window.addEventListener("resize", updateCropFrameSize)
    return () => window.removeEventListener("resize", updateCropFrameSize)
  }, [aspect])

  useEffect(() => {
    setCrop({ x: 0, y: 0 })
    onZoomChange(1)
    setMinZoom(1)
    isInitializedRef.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl])

  /**
   * 画像読み込み完了時に最小ズームと初期位置を計算する。
   *
   * 処理の趣旨:
   * - 画像がフレームを必ず覆うよう `requiredMinZoom` を算出する。
   * - 既存の `initialCropPixels` がある場合は、その範囲が枠いっぱいに見える位置と拡大率へ戻す。
   *
   * Input:
   * - `mSize`: Cropper から渡される表示/自然サイズ情報
   *
   * Output:
   * - 返り値なし（`zoom`/`crop`/`minZoom` を更新）
   */
  const handleMediaLoaded = (mSize: {
    width: number
    height: number
    naturalWidth: number
    naturalHeight: number
  }) => {
    const frameWidth =
      cropFrameSize?.width ?? containerRef.current?.clientWidth ?? mSize.width
    const frameHeight =
      cropFrameSize?.height ??
      containerRef.current?.clientHeight ??
      frameWidth / aspect
    const requiredMinZoom = Math.max(
      frameWidth / mSize.width,
      frameHeight / mSize.height,
      1,
    )

    setMinZoom(requiredMinZoom)
    onMinZoomChange?.(requiredMinZoom)

    if (initialCropPixels) {
      const { crop: nextCrop, zoom: nextZoom } =
        getInitialCropFromCroppedAreaPixels(
          initialCropPixels,
          mSize,
          0,
          { width: frameWidth, height: frameHeight },
          requiredMinZoom,
          MAX_ZOOM,
        )
      onZoomChange(nextZoom)
      setCrop(nextCrop)
      isInitializedRef.current = true
      // 復元対象の cropPixels は算出済みのため、react-easy-crop 側の再計算完了を
      // 待たずにここで確定値として直接通知する。再計算完了を待つ実装は、
      // 再計算が完了する前に確定操作が行われた場合に不正な cropPixels
      // （幅・高さ 0 になることがある）を親へ伝えてしまう不具合があったため。
      onChange?.({
        crop: nextCrop,
        cropPixels: initialCropPixels,
      })
      return
    }

    onZoomChange(requiredMinZoom)
    isInitializedRef.current = true
  }

  /**
   * クロップ確定ごとに最新状態を親へ通知する。
   *
   * Input:
   * - `_area`: 比率座標（未使用）
   * - `areaPixels`: 実ピクセル座標のクロップ領域
   *
   * Output:
   * - 返り値なし（`onChange` 呼び出し）
   */
  const handleCropComplete = (_area: Area, areaPixels: Area) => {
    if (!isInitializedRef.current) return
    if (onChange) {
      onChange({ crop, cropPixels: areaPixels })
    }
  }

  return (
    <div
      className={styles["crop-wrapper"]}
      data-testid="crop-slot"
      ref={containerRef}
      style={{ aspectRatio: String(aspect) }}
    >
      <Cropper
        image={imageUrl}
        crop={crop}
        zoom={zoom}
        minZoom={minZoom}
        maxZoom={MAX_ZOOM}
        showGrid={isMoving}
        style={{ cropAreaStyle: { border: 0 } }}
        onInteractionStart={() => setIsMoving(true)}
        onInteractionEnd={() => setIsMoving(false)}
        aspect={aspect}
        cropSize={cropFrameSize ?? undefined}
        restrictPosition
        onCropChange={setCrop}
        onZoomChange={onZoomChange}
        onCropComplete={handleCropComplete}
        onMediaLoaded={handleMediaLoaded}
      />
      <div className={styles.mask} hidden={isMoving} data-testid="crop-mask">
        <MaskedSlotPreview
          objectUrl={imageUrl}
          crop={initialCropPixels}
          aspect={aspect}
          mask={mask}
        />
      </div>
    </div>
  )
}

export default CropSlot
