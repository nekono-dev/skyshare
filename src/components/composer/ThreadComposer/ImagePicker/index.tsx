/**
 * 投稿画像の選択、クロップ調整、個別プレビューを管理する。
 *
 * - クロップ対象は先頭 `VISUAL_IMAGE_COUNT` 枚で、残りは visual 対象外として扱う。
 * - 投稿画像数は `MAX_POST_IMAGES` を超えない。
 */
import { useT } from "@/components/i18n/useTranslation"
import type { DeferredMessage } from "@/lib/i18n/translate"
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"
import ImageCropDialog from "@/components/composer/ThreadComposer/ImageCropDialog"
import Loading from "@/components/common/Loading"
import ImageCard from "@/components/composer/ThreadComposer/ImageCard"
import MediaPanel from "@/components/composer/ThreadComposer/MediaPanel"
import type { Area } from "react-easy-crop"
import {
  computeCropAroundCenter,
  computeInitialCrop,
  createCroppedThumbnail,
  createProcessedImages,
  getSlotDefs,
  loadImageSize,
} from "@/lib/image/postImageProcessing"
import {
  MAX_POST_IMAGES,
  VISUAL_IMAGE_COUNT,
} from "@/lib/image/postImageLimits"
import type { ImageEntry } from "@/components/composer/ThreadComposer/rules/entries"
import { computeCroppedImageStyle } from "./croppedImageStyle"
import MaskedSlotPreview from "./MaskedSlotPreview"
import { maskKey, type ThumbnailMask } from "@/lib/image/thumbnailMask"
import styles from "./index.module.css"

export type SlotCropState = {
  crop: { x: number; y: number }
  zoom: number
  cropPixels: Area | null
}

export type ImageSlot = {
  objectUrl: string
  fileName: string
  naturalWidth?: number
  naturalHeight?: number
  cropState: SlotCropState
  alt: string
  file?: File
}

type Props = {
  value: ImageEntry | null
  onChange: (entry: ImageEntry | null) => void
  disabled?: boolean
  /**
   * 個別画像プレビューのグリッドを描画するポータル先。
   * この部品はお知らせだけを置き場所に出すため、
   * プレビューグリッドはそこに直接描画せず、フォーム全幅を使えるこの
   * コンテナへポータルする。
   */
  previewContainerRef?: RefObject<HTMLDivElement | null>
  /** リンクカードの加工。強さ0なら加工しない */
  mask: ThumbnailMask
  /** 調整の画面で加工を確定したとき */
  onMaskChange: (mask: ThumbnailMask) => void
  /** 真のとき、リンクカードを作らないことを示す（「画像を自分で添付する」がオンのとき） */
  cardDisabled?: boolean
  /** この投稿の画像がカードにならないときの説明。カードになる投稿では null */
  plainNote?: string | null
  /** 「画像を追加」が押されたとき。ファイルを選ぶ画面を開く */
  onRequestAdd: () => void
  /** 加工後のサムネを作り直している間 true。送信前に待たせるために親へ伝える */
  onMaskPendingChange?: (pending: boolean) => void
}

/**
 * 親（PostForm のペースト/ドロップ処理など）からファイルを追加投入するための命令的ハンドル。
 */
export type ImagePickerHandle = {
  addFiles: (files: File[]) => void | Promise<void>
}

/**
 * 画像ピッカー UI を描画する。
 *
 * Input:
 * - `value`: 現在の画像エントリ
 * - `onChange`: 画像エントリ更新通知
 * - `disabled`: 操作可否
 *
 * Output:
 * - 個別サムネイル（削除/alt編集）UI と、命令的ハンドル経由で開くクロップダイアログ
 *
 * 例:
 * - 入力: `{ value: null, disabled: false }`
 * - 出力: 何も出さない（画像を選ぶボタンは `MediaButton` を親が置く）
 */
export const Component = forwardRef<ImagePickerHandle, Props>(
  function ImagePicker(
    {
      value,
      onChange,
      disabled = false,
      previewContainerRef,
      mask,
      onMaskChange,
      cardDisabled = false,
      plainNote = null,
      onRequestAdd,
      onMaskPendingChange,
    },
    ref,
  ) {
    const translator = useT()
    const { t } = translator
    const [slots, setSlots] = useState<ImageSlot[]>([])
    const [showCropDialog, setShowCropDialog] = useState(false)
    // 押して選んでいる画像。操作の欄を出す
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
    const [isPreparingPreview, setIsPreparingPreview] = useState(false)
    const [overflowNotice, setOverflowNotice] =
      useState<DeferredMessage | null>(null)
    const [previewContainer, setPreviewContainer] =
      useState<HTMLDivElement | null>(null)
    const slotsRef = useRef<ImageSlot[]>([])
    // 非同期処理が古い値を掴まないよう、最新の加工設定・値・通知先を ref で持つ。
    const maskRef = useRef(mask)
    maskRef.current = mask
    const valueRef = useRef(value)
    valueRef.current = value
    const onChangeRef = useRef(onChange)
    onChangeRef.current = onChange
    // 現在のサムネに反映済みの加工設定（変更がなければ作り直さない）
    const appliedMaskKeyRef = useRef(maskKey(mask))
    const rebuildQueueRef = useRef<Promise<void>>(Promise.resolve())
    // 並べ替えによるカードの作り直しの番号。後から別の作り直しが始まったら、古いほうの結果を捨てる
    const cardVersionRef = useRef(0)
    const onMaskPendingChangeRef = useRef(onMaskPendingChange)
    onMaskPendingChangeRef.current = onMaskPendingChange

    // 加工設定が変わったら、先頭4枚から合成サムネだけを作り直す（原本は触らない）。
    const currentMaskKey = maskKey(mask)
    useEffect(() => {
      if (currentMaskKey === appliedMaskKeyRef.current) {
        // 反映済みの設定に戻された場合は、作り直しの待ちを解除する
        onMaskPendingChangeRef.current?.(false)
        return
      }
      onMaskPendingChangeRef.current?.(true)
      // 作り直しは1つずつ順に行う（原寸画像の読み込みが重なってメモリを使い切らないため）。
      // 順番が来た時点で設定が変わっていれば、重い処理をせずに次の実行へ任せる。
      const rebuild = async () => {
        if (maskKey(maskRef.current) !== currentMaskKey) return
        const entry = valueRef.current
        const targetSlots = slotsRef.current.slice(0, VISUAL_IMAGE_COUNT)
        if (!entry || targetSlots.length === 0) {
          appliedMaskKeyRef.current = currentMaskKey
          onMaskPendingChangeRef.current?.(false)
          return
        }
        try {
          const thumbnailBlob = await createCroppedThumbnail(
            targetSlots.map(slot => slot.objectUrl),
            targetSlots.map(slot => slot.cropState),
            undefined,
            maskRef.current,
          )
          // 作り直している間に設定が変わっていたら、次の実行に任せる
          if (maskKey(maskRef.current) !== currentMaskKey) return
          const latest = valueRef.current
          if (!latest) return
          appliedMaskKeyRef.current = currentMaskKey
          onChangeRef.current({
            ...latest,
            thumbnailBlob,
            thumbnailPreview: URL.createObjectURL(thumbnailBlob),
          })
          onMaskPendingChangeRef.current?.(false)
        } catch (error) {
          console.error(error)
          // 作り直せなかった場合は、加工されていないサムネのまま投稿されないよう待機を解除しない
        }
      }
      const timer = window.setTimeout(() => {
        rebuildQueueRef.current = rebuildQueueRef.current.then(rebuild)
      }, 200)
      return () => window.clearTimeout(timer)
    }, [currentMaskKey])

    // previewContainerRef の DOM ノードは PostForm 側の初回コミットで確定するため、
    // マウント後に一度読み取ってポータル先として state 化する。
    useEffect(() => {
      setPreviewContainer(previewContainerRef?.current ?? null)
    }, [previewContainerRef])

    /**
     * 指定スロット群の object URL を解放する。
     *
     * Input:
     * - `targetSlots`: 解放対象スロット配列
     *
     * Output:
     * - 返り値なし（URL 解放を副作用として実行）
     */
    const revokeSlotUrls = (targetSlots: ImageSlot[]) => {
      targetSlots.forEach(slot => {
        try {
          URL.revokeObjectURL(slot.objectUrl)
        } catch (error) {}
      })
    }

    useEffect(() => {
      slotsRef.current = slots
    }, [slots])

    useEffect(() => {
      return () => {
        revokeSlotUrls(slotsRef.current)
      }
    }, [])

    useEffect(() => {
      if (value === null && slotsRef.current.length > 0) {
        revokeSlotUrls(slotsRef.current)
        setSlots([])
        return
      }
      // 外から渡された画像の組（予約の書き戻し）で、内部のスロットを組み立てる。
      // 渡された thumbnailBlob をそのまま使うため、ここでは onChange を呼ばない。
      if (value !== null && slotsRef.current.length === 0) {
        const defs = getSlotDefs(value.originalBlobs.length)
        const restored: ImageSlot[] = value.originalBlobs.map((blob, index) => {
          const size = value.meta?.[index]
          const def = defs[index]
          const width = size?.width
          const height = size?.height
          return {
            objectUrl: URL.createObjectURL(blob),
            fileName: value.sourceFileNames[index] ?? `image-${index + 1}`,
            naturalWidth: width,
            naturalHeight: height,
            cropState: {
              crop: { x: 0, y: 0 },
              zoom: 1,
              cropPixels:
                def && width && height
                  ? computeInitialCrop(width, height, def.w, def.h)
                  : null,
            },
            alt: size?.alt ?? "",
          }
        })
        slotsRef.current = restored
        setSlots(restored)
      }
    }, [value])

    /**
     * 現在スロット群から投稿用 `ImageEntry` を生成して親へ通知する。
     *
     * Input:
     * - `nextSlots`: 反映後スロット配列
     *
     * Output:
     * - 返り値なし（`onChange` で `ImageEntry | null` を通知）
     *
     * 例:
     * - 入力: 2件のスロット
     * - 出力: 2件の `originalBlobs` と1件の `thumbnailBlob` を持つ `ImageEntry`
     */
    const createEntryFromSlots = async (nextSlots: ImageSlot[]) => {
      cardVersionRef.current++
      if (nextSlots.length === 0) {
        onChange(null)
        return
      }

      const cropStates = nextSlots.map(slot => slot.cropState)
      const { originalBlobs, thumbnailBlob } = await createProcessedImages(
        nextSlots.map(slot => slot.objectUrl),
        cropStates,
        maskRef.current,
      )
      appliedMaskKeyRef.current = maskKey(maskRef.current)

      onChange({
        originalBlobs,
        thumbnailBlob,
        originalPreviews: originalBlobs.map(blob => URL.createObjectURL(blob)),
        thumbnailPreview: URL.createObjectURL(thumbnailBlob),
        sourceFileNames: nextSlots.map(slot => slot.fileName),
        meta: nextSlots.map(slot => ({
          width: slot.naturalWidth,
          height: slot.naturalHeight,
          alt: slot.alt,
        })),
      })
      // 並べ替えの作り直しを待っていたら、ここで作った絵に置き換わったため解く
      if (maskKey(maskRef.current) === appliedMaskKeyRef.current)
        onMaskPendingChangeRef.current?.(false)
    }

    /**
     * 現在のレイアウト定義に合わせて各スロットの初期クロップを再計算する。
     *
     * 処理の趣旨:
     * - 画像枚数変化でスロット比率が変わるため、既存中心点をなるべく維持して切り抜き領域を再配置する。
     *
     * Input:
     * - `sourceSlots`: 再計算対象スロット
     * - `defs`: 現在枚数に対応するスロット定義
     *
     * Output:
     * - 再計算済みスロット配列
     */
    const normalizeSlotsForLayout = (
      sourceSlots: ImageSlot[],
      defs: ReturnType<typeof getSlotDefs>,
    ) =>
      sourceSlots.map((slot, index) => {
        const def = defs[index]
        if (!def || !slot.naturalWidth || !slot.naturalHeight) {
          return slot
        }

        const currentCrop = slot.cropState.cropPixels
        const centerX = currentCrop
          ? currentCrop.x + currentCrop.width / 2
          : slot.naturalWidth / 2
        const centerY = currentCrop
          ? currentCrop.y + currentCrop.height / 2
          : slot.naturalHeight / 2

        const cropPixels = computeCropAroundCenter(
          slot.naturalWidth,
          slot.naturalHeight,
          def.w,
          def.h,
          centerX,
          centerY,
        )

        return {
          ...slot,
          cropState: {
            crop: { x: 0, y: 0 },
            zoom: 1,
            cropPixels,
          },
        }
      })

    /**
     * ファイル群を追加し、スロットとプレビューを更新する。
     *
     * 処理の趣旨:
     * - ファイル入力の change だけでなく、ペースト/ドロップ由来のファイル追加からも
     *   共通して呼べるようにする。
     * - 追加可能枚数（最大 `MAX_POST_IMAGES`）を超える入力を切り詰め、超過を通知する。
     * - 5枚目以降のスロットは visual のクロップ対象外のため、`cropPixels` は null のままにする。
     * - 画像サイズ取得に失敗してもフォールバックでスロットは維持し、全体処理を止めない。
     *
     * Input:
     * - `newFiles`: 追加対象ファイル配列
     *
     * Output:
     * - 返り値なし（state 更新と `onChange` 通知を実行）
     */
    const addFiles = async (newFiles: File[]) => {
      if (newFiles.length === 0) return

      const allowed = Math.max(0, MAX_POST_IMAGES - slots.length)
      const take = newFiles.slice(0, allowed)
      setOverflowNotice(
        newFiles.length > allowed
          ? {
              format: translator =>
                translator.t("image.picker.overflow", {
                  max: MAX_POST_IMAGES,
                }),
            }
          : null,
      )
      if (take.length === 0) return

      const urls = take.map(f => ({
        url: URL.createObjectURL(f),
        name: f.name,
        file: f,
      }))

      // 追加後の総枚数に対するスロット定義を算出する。
      const newCount = slots.length + urls.length
      const defs = getSlotDefs(newCount)

      const addedSlots: ImageSlot[] = []
      for (let i = 0; i < urls.length; i++) {
        const idx = slots.length + i
        const { url, name, file } = urls[i]
        try {
          const size = await loadImageSize(url)
          // idx >= VISUAL_IMAGE_COUNT では def が undefined（visual対象外）
          const def = defs[idx]
          const cropPixels = def
            ? computeInitialCrop(size.width, size.height, def.w, def.h)
            : null
          addedSlots.push({
            objectUrl: url,
            fileName: name,
            naturalWidth: size.width,
            naturalHeight: size.height,
            cropState: { crop: { x: 0, y: 0 }, zoom: 1, cropPixels },
            alt: "",
            file,
          })
        } catch (err) {
          // サイズ取得失敗時もスロットだけは残して後続調整を可能にする。
          addedSlots.push({
            objectUrl: url,
            fileName: name,
            cropState: { crop: { x: 0, y: 0 }, zoom: 1, cropPixels: null },
            alt: "",
            file,
          })
        }
      }

      const nextSlots = normalizeSlotsForLayout(
        slots.concat(addedSlots).slice(0, MAX_POST_IMAGES),
        defs,
      )
      setSlots(nextSlots)

      setIsPreparingPreview(true)
      try {
        await createEntryFromSlots(nextSlots)
      } catch (error) {
        console.error(error)
        onChange(null)
      } finally {
        setIsPreparingPreview(false)
      }
    }

    /**
     * クロップダイアログを開く。
     *
     * 失敗時の方針:
     * - スロット未登録時は何もせず return する。
     */
    const handleOpenCrop = () => {
      if (slots.length === 0) return
      setShowCropDialog(true)
    }

    useImperativeHandle(ref, () => ({
      addFiles,
    }))

    /**
     * クロップ確定結果を state と `ImageEntry` に反映する。
     *
     * Input:
     * - `originalBlobs`: 個別画像 Blob 配列
     * - `thumbnailBlob`: サムネイル Blob
     * - `newStates`: 各スロットの新しいクロップ状態
     * - `newMask`: 確定した加工
     *
     * Output:
     * - 返り値なし（`slots`/`onChange`/ダイアログ状態を更新）
     */
    const handleCropConfirm = async (
      originalBlobs: Blob[],
      thumbnailBlob: Blob,
      newStates: SlotCropState[],
      newMask: ThumbnailMask,
    ) => {
      cardVersionRef.current++
      // この絵には新しい加工が入っているため、作り直しを起こさないよう反映済みにしてから伝える
      maskRef.current = newMask
      onMaskChange(newMask)
      onMaskPendingChangeRef.current?.(false)
      // ダイアログが扱うのは先頭 VISUAL_IMAGE_COUNT 枚のみ。5枚目以降の cropState は変更しない。
      const nextSlots = slots.map((s, i) => ({
        ...s,
        cropState:
          i < VISUAL_IMAGE_COUNT ? (newStates[i] ?? s.cropState) : s.cropState,
      }))
      setSlots(nextSlots)
      setShowCropDialog(false)
      appliedMaskKeyRef.current = maskKey(maskRef.current)

      // ダイアログの originalBlobs は先頭4枚分のみのため、5枚以上のときは全画像分を作り直す。
      if (nextSlots.length > VISUAL_IMAGE_COUNT) {
        setIsPreparingPreview(true)
        try {
          await createEntryFromSlots(nextSlots)
        } catch (error) {
          console.error(error)
          onChange(null)
        } finally {
          setIsPreparingPreview(false)
        }
        return
      }

      onChange({
        originalBlobs,
        thumbnailBlob,
        originalPreviews: originalBlobs.map(b => URL.createObjectURL(b)),
        thumbnailPreview: URL.createObjectURL(thumbnailBlob),
        sourceFileNames: nextSlots.map(s => s.fileName),
        meta: nextSlots.map(s => ({
          width: s.naturalWidth,
          height: s.naturalHeight,
          alt: s.alt,
        })),
      })
    }

    /**
     * 指定インデックスの画像を1枚だけ削除する。
     *
     * 処理の趣旨:
     * - 残った画像の枚数に応じてスロットレイアウト（クロップ範囲）を再計算し、
     *   合成サムネイルも残存画像から作り直す。
     *
     * Input:
     * - `index`: 削除対象スロットの index
     *
     * Output:
     * - 返り値なし（state 更新と `onChange` 通知を実行）
     */
    const removeImage = async (index: number) => {
      const target = slots[index]
      if (!target) return

      revokeSlotUrls([target])
      setOverflowNotice(null)
      const remaining = slots.filter((_, i) => i !== index)

      if (remaining.length === 0) {
        setSlots([])
        setShowCropDialog(false)
        onChange(null)
        return
      }

      const defs = getSlotDefs(remaining.length)
      const nextSlots = normalizeSlotsForLayout(remaining, defs)
      setSlots(nextSlots)

      setIsPreparingPreview(true)
      try {
        await createEntryFromSlots(nextSlots)
      } catch (error) {
        console.error(error)
        onChange(null)
      } finally {
        setIsPreparingPreview(false)
      }
    }

    /**
     * 画像を前（-1）か後ろ（1）へ動かす。
     *
     * - 画像そのものは変わらないため、作り直さずに順番だけを入れ替える。
     * - カードの分け方は枚数と順番で決まる。拡大率は 1 倍に戻し、位置の中心はできるだけ保つ。
     * - カードに入る画像が変わるときだけ、カードの絵を作り直す。その間は投稿を待たせる。
     */
    const moveImage = (index: number, offset: -1 | 1) => {
      const target = index + offset
      if (!value || target < 0 || target >= slots.length) return
      const swap = <T,>(list: readonly T[]): T[] => {
        const next = [...list]
        ;[next[index], next[target]] = [next[target], next[index]]
        return next
      }
      const nextSlots = normalizeSlotsForLayout(
        swap(slots),
        getSlotDefs(slots.length),
      )
      slotsRef.current = nextSlots
      setSlots(nextSlots)
      setSelectedIndex(target)
      const originalBlobs = swap(value.originalBlobs)
      onChange({
        ...value,
        originalBlobs,
        // 前の値の URL は親が解放するため、使い回さずに作り直す
        originalPreviews: originalBlobs.map(blob => URL.createObjectURL(blob)),
        thumbnailPreview: URL.createObjectURL(value.thumbnailBlob),
        sourceFileNames: swap(value.sourceFileNames),
        meta: value.meta && swap(value.meta),
      })
      if (Math.min(index, target) < VISUAL_IMAGE_COUNT) rebuildThumbnail()
    }

    /** 今の順番と加工でカードの絵だけを作り直す。待っている間に順番が変わったら、次の実行に任せる */
    const rebuildThumbnail = () => {
      const version = ++cardVersionRef.current
      onMaskPendingChangeRef.current?.(true)
      rebuildQueueRef.current = rebuildQueueRef.current.then(async () => {
        if (cardVersionRef.current !== version) return
        const key = maskKey(maskRef.current)
        const visual = slotsRef.current.slice(0, VISUAL_IMAGE_COUNT)
        try {
          const thumbnailBlob = await createCroppedThumbnail(
            visual.map(slot => slot.objectUrl),
            visual.map(slot => slot.cropState),
            undefined,
            maskRef.current,
          )
          const latest = valueRef.current
          if (cardVersionRef.current !== version || !latest) return
          // 作り直している間に加工が変わっていれば、加工の作り直しが続けて反映する
          if (maskKey(maskRef.current) !== key) return
          appliedMaskKeyRef.current = key
          onChangeRef.current({
            ...latest,
            originalPreviews: latest.originalBlobs.map(blob =>
              URL.createObjectURL(blob),
            ),
            thumbnailBlob,
            thumbnailPreview: URL.createObjectURL(thumbnailBlob),
          })
          onMaskPendingChangeRef.current?.(false)
        } catch (error) {
          // 作り直せないときは、違う順番の絵で投稿されないよう、待たせたままにする
          console.error(error)
        }
      })
    }

    /**
     * 指定インデックスの画像の alt テキストを更新する。
     *
     * 処理の趣旨:
     * - alt はサーバー送信用メタデータにのみ影響し、画像そのもの（blob/プレビュー）は
     *   変わらないため、Blob の再生成は行わずスロットと `ImageEntry.meta` だけを更新する。
     *
     * Input:
     * - `index`: 対象スロットの index
     * - `alt`: 新しい alt テキスト
     *
     * Output:
     * - 返り値なし（state 更新と `onChange` 通知を実行）
     */
    const updateAlt = (index: number, alt: string) => {
      const nextSlots = slots.map((s, i) => (i === index ? { ...s, alt } : s))
      setSlots(nextSlots)

      if (!value) return
      onChange({
        ...value,
        meta: nextSlots.map(s => ({
          width: s.naturalWidth,
          height: s.naturalHeight,
          alt: s.alt,
        })),
      })
    }

    const slotAspect = (index: number) =>
      getSlotDefs(Math.min(slots.length, VISUAL_IMAGE_COUNT))[index]?.aspect ??
      1

    /** 1 枚分の絵。切り抜きと加工を反映した、実際のカードと同じ見え方にする */
    const renderPicture = (slot: ImageSlot, index: number) => (
      <>
        <img
          src={slot.objectUrl}
          alt=""
          style={computeCroppedImageStyle(
            slot.cropState.cropPixels,
            slot.naturalWidth,
            slot.naturalHeight,
          )}
        />
        {index < VISUAL_IMAGE_COUNT && (
          <MaskedSlotPreview
            objectUrl={slot.objectUrl}
            crop={slot.cropState.cropPixels}
            aspect={slotAspect(index)}
            mask={mask}
          />
        )}
      </>
    )
    const selected =
      selectedIndex !== null && selectedIndex < slots.length
        ? selectedIndex
        : null

    return (
      <section>
        {isPreparingPreview && (
          <Loading message={t("image.picker.preparing")} />
        )}
        {overflowNotice && (
          <p role="status" className={styles["overflow-notice"]}>
            {overflowNotice.format(translator)}
          </p>
        )}

        {slots.length > 0 &&
          previewContainer &&
          createPortal(
            <ImageCard
              items={slots.map((slot, index) => ({
                key: slot.objectUrl,
                hasAlt: slot.alt.trim() !== "",
                src: slot.objectUrl,
                picture: renderPicture(slot, index),
              }))}
              selected={selected}
              onSelect={setSelectedIndex}
              cardDisabled={cardDisabled}
              plainNote={plainNote}
              onAdjust={handleOpenCrop}
              onAdd={onRequestAdd}
              disabled={disabled}
              panel={
                selected === null ? null : (
                  <MediaPanel
                    title={t("image.panel.title", { index: selected + 1 })}
                    note={
                      plainNote !== null
                        ? undefined
                        : t(
                            !cardDisabled && selected < VISUAL_IMAGE_COUNT
                              ? "image.panel.inCard"
                              : "image.panel.outside",
                          )
                    }
                    move={{
                      canPrev: selected > 0,
                      canNext: selected < slots.length - 1,
                      onMove: offset => moveImage(selected, offset),
                    }}
                    alt={slots[selected].alt}
                    onAltChange={next => updateAlt(selected, next)}
                    onRemove={() => {
                      setSelectedIndex(null)
                      void removeImage(selected)
                    }}
                    onClose={() => setSelectedIndex(null)}
                    disabled={disabled}
                  />
                )
              }
            />,
            previewContainer,
          )}

        {showCropDialog && (
          <ImageCropDialog
            mask={mask}
            imageUrls={slots.slice(0, VISUAL_IMAGE_COUNT).map(s => s.objectUrl)}
            initialCropStates={slots.slice(0, VISUAL_IMAGE_COUNT).map(s => ({
              crop: s.cropState.crop,
              zoom: s.cropState.zoom,
              cropPixels: s.cropState.cropPixels ?? null,
            }))}
            onCancel={() => setShowCropDialog(false)}
            onConfirm={handleCropConfirm}
          />
        )}
      </section>
    )
  },
)

export default Component
