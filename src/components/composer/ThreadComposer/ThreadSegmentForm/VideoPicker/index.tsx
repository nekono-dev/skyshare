/**
 * 動画を検査し、プレビューを作って動画サービスへ直接アップロードする。
 *
 * - 取り外し・親からの解除・アンマウントで進行中のアップロードを中断する。
 * - 失敗は動画の状態に閉じ、他のセグメント入力に影響させない。
 * - 進捗は最新の動画 state に反映し、同時に変更された alt や crop を保つ。
 */

import { useT } from "@/components/i18n/useTranslation"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"
import type { VideoEntry } from "@/components/composer/ThreadComposer/rules/segments"
import CardGrid from "@/components/common/media/LinkCard/CardGrid"
import LinkCard from "@/components/common/media/LinkCard"
import MediaCardLayout from "@/components/composer/ThreadComposer/MediaCardLayout"
import MediaGrid from "@/components/composer/ThreadComposer/MediaGrid"
import MediaPanel from "@/components/composer/ThreadComposer/MediaPanel"
import MediaSlot from "@/components/composer/ThreadComposer/MediaSlot"
import ImageCropDialog from "@/components/composer/ThreadComposer/ImageCropDialog"
import {
  computeInitialCrop,
  createCroppedThumbnail,
  createDefaultThumbnail,
  getSlotDefs,
  loadImageSize,
  type SlotCropState,
} from "@/lib/image/postImageProcessing"
import {
  probeVideo,
  validateVideoFile,
  VideoProbeError,
} from "@/lib/video/probeVideo"
import { VIDEO_ACCEPT } from "@/lib/video/postVideoLimits"
import { mapVideoError, VideoUploadError } from "@/lib/video/videoErrors"
import { drawVideoOverlay } from "@/lib/video/videoOverlay"
import { maskKey, type ThumbnailMask } from "@/lib/image/thumbnailMask"
import { fetchVideoUploadToken } from "@/lib/video/videoUploadToken"
import {
  uploadVideo,
  type UploadVideoParams,
  type VideoBlobRef,
  type VideoUploadProgress,
} from "@/lib/video/videoUploader"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

/**
 * 動画の選択・先行アップロード・プレビューを担うコンポーネント。
 *
 * 責務と処理概要:
 * - 選択直後に形式・サイズ・長さを検査し、poster と visual（再生ボタン入り）
 *   を生成して親へ `VideoEntry` を通知し、ブラウザから動画サービスへ直接アップロードする。
 * - 進捗・完了・失敗は `VideoEntry.upload` で親へ通知する。失敗は動画の状態に閉じ、
 *   segment の他の入力には触れない。
 * - プレビューは画像と同じリンクカードの見た目にし、押すと説明文・外すの操作をその場に出す。
 *   進み具合は、カードの絵の下端の線と、その下の割合で示す。
 * - 取り外し（キャンセル）でアップロードを中断する。unmount 時も中断する。
 */

/** 動画を送り、投稿に使う参照を返す処理 */
export type VideoUpload = (
  params: Omit<UploadVideoParams, "fetchToken">,
) => Promise<VideoBlobRef>

const uploadToVideoService: VideoUpload = params =>
  uploadVideo({ ...params, fetchToken: fetchVideoUploadToken })

type Props = {
  value: VideoEntry | null
  /** アップロードの処理。省略時は動画サービスへ送る */
  upload?: VideoUpload
  onChange: (entry: VideoEntry | null) => void
  /** 真のとき、リンクカードを作らないことを示す（「画像を自分で添付する」がオンのとき） */
  cardDisabled?: boolean
  /** この投稿の動画がカードにならないときの説明。カードになる投稿では null */
  plainNote?: string | null
  /** 画像/OGP添付済み、または投稿処理中 */
  disabled?: boolean
  /** プレビューを描画するポータル先（フォーム全幅を使えるコンテナ） */
  previewContainerRef?: RefObject<HTMLDivElement | null>
  /** リンクカードの加工（poster に加工してから再生ボタンを重ねる） */
  mask: ThumbnailMask
  /** 調整の画面で加工を確定したとき */
  onMaskChange: (mask: ThumbnailMask) => void
  /** 加工後のサムネを作り直している間 true。送信前に待たせるために親へ伝える */
  onMaskPendingChange?: (pending: boolean) => void
}

/** 親（`ThreadSegmentForm`）から動画を付けるための命令的ハンドル。 */
export type VideoPickerHandle = {
  /** ドロップ等で得た動画ファイルを添付する（添付不可の状態では何もしない） */
  addFile: (file: File) => Promise<void>
}

const progressText = (
  progress: VideoUploadProgress,
  t: ReturnType<typeof useT>["t"],
) =>
  progress.phase === "uploading"
    ? t("video.status.uploading", { percent: Math.round(progress.percent) })
    : t("video.status.processing", { percent: Math.round(progress.percent) })

export const Component = forwardRef<VideoPickerHandle, Props>(
  function VideoPicker(
    {
      value,
      upload: uploadFile = uploadToVideoService,
      onChange,
      cardDisabled = false,
      plainNote = null,
      disabled = false,
      previewContainerRef,
      mask,
      onMaskChange,
      onMaskPendingChange,
    },
    ref,
  ) {
    const { t } = useT()
    const reselectRef = useRef<HTMLInputElement>(null)
    const [notice, setNotice] = useState<PlainMessageKey | null>(null)
    const [isPreparing, setIsPreparing] = useState(false)
    // 動画を押して、操作の欄を出しているか
    const [isSelected, setIsSelected] = useState(false)
    const [cropDialogOpen, setCropDialogOpen] = useState(false)
    const [previewContainer, setPreviewContainer] =
      useState<HTMLDivElement | null>(null)

    // 非同期の進捗通知が古いクロージャの値で親の state を上書きしないよう、最新値を ref で持つ。
    const valueRef = useRef(value)
    valueRef.current = value
    const onChangeRef = useRef(onChange)
    onChangeRef.current = onChange
    const abortRef = useRef<AbortController | null>(null)
    const maskRef = useRef(mask)
    maskRef.current = mask
    const appliedMaskKeyRef = useRef(maskKey(mask))
    const rebuildQueueRef = useRef<Promise<void>>(Promise.resolve())
    const onMaskPendingChangeRef = useRef(onMaskPendingChange)
    onMaskPendingChangeRef.current = onMaskPendingChange

    // 加工設定が変わったら、poster から visual（再生ボタン付き）だけを作り直す。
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
        if (!entry) {
          appliedMaskKeyRef.current = currentMaskKey
          onMaskPendingChangeRef.current?.(false)
          return
        }
        try {
          const thumbnailBlob = await createCroppedThumbnail(
            [entry.posterPreview],
            [entry.cropState],
            drawVideoOverlay(),
            maskRef.current,
          )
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

    useEffect(() => {
      setPreviewContainer(previewContainerRef?.current ?? null)
    }, [previewContainerRef])

    useEffect(() => {
      return () => {
        abortRef.current?.abort()
      }
    }, [])

    const abortCurrent = () => {
      abortRef.current?.abort()
      abortRef.current = null
    }

    // 親が値を外部から空にした場合（予約の設定に伴う登録解除など）も、アップロードを中断する
    useEffect(() => {
      if (value !== null) return
      abortCurrent()
      setIsSelected(false)
    }, [value])

    const startUpload = (
      file: File,
      entryBase: Omit<VideoEntry, "upload" | "alt">,
    ) => {
      abortCurrent()
      const controller = new AbortController()
      abortRef.current = controller

      let started = false
      const emit = (upload: VideoEntry["upload"]) => {
        // 取り外し・差し替え後の通知は捨てる
        if (abortRef.current !== controller) return
        if (!started) {
          // 最初の通知は今回の動画の値で作る（選び直しでは alt だけ引き継ぐ）
          started = true
          const entry = {
            ...entryBase,
            alt: valueRef.current?.alt ?? "",
            upload,
          }
          // 再描画より先に次の通知が来ても捨てないよう、最新値をここで控える
          valueRef.current = entry
          onChangeRef.current(entry)
          return
        }
        // 以降の進捗通知では、アップロード中に変更された alt・サムネ調整の結果を
        // 巻き戻さないよう、最新の値に upload だけをマージする。
        const latest = valueRef.current
        if (!latest) return
        onChangeRef.current({ ...latest, upload })
      }

      emit({
        state: "uploading",
        progress: { phase: "uploading", percent: 0 },
      })
      void uploadFile({
        file,
        probe: entryBase,
        signal: controller.signal,
        onProgress: progress => emit({ state: "uploading", progress }),
      })
        .then(blob => emit({ state: "done", blob }))
        .catch(error => {
          if (controller.signal.aborted) return
          const code =
            error instanceof VideoUploadError ? error.code : "unknown"
          emit({ state: "error", messageKey: mapVideoError(code) })
        })
    }

    const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      event.target.value = ""
      if (!file) return
      await processFile(file)
    }

    /** 選択・ドロップされた動画を検査し、poster 生成とアップロードを開始する */
    const processFile = async (file: File) => {
      setNotice(null)

      const violation = validateVideoFile(file)
      if (violation) {
        setNotice(mapVideoError(violation))
        return
      }

      setIsPreparing(true)
      let posterPreview: string | undefined
      let thumbnailPreview: string | undefined
      try {
        const probe = await probeVideo(file)
        posterPreview = URL.createObjectURL(probe.posterBlob)
        const thumbnailBlob = await createDefaultThumbnail(
          [posterPreview],
          drawVideoOverlay(),
          maskRef.current,
        )
        appliedMaskKeyRef.current = maskKey(maskRef.current)
        thumbnailPreview = URL.createObjectURL(thumbnailBlob)
        const posterSize = await loadImageSize(posterPreview)
        const slot = getSlotDefs(1)[0]
        startUpload(file, {
          fileName: file.name,
          width: probe.width,
          height: probe.height,
          durationSec: probe.durationSec,
          posterPreview,
          posterBlob: probe.posterBlob,
          cropState: {
            crop: { x: 0, y: 0 },
            zoom: 1,
            cropPixels: computeInitialCrop(
              posterSize.width,
              posterSize.height,
              slot.w,
              slot.h,
            ),
          },
          thumbnailPreview,
          thumbnailBlob,
        })
      } catch (error) {
        if (posterPreview) URL.revokeObjectURL(posterPreview)
        if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview)
        setNotice(
          mapVideoError(
            error instanceof VideoProbeError ? error.code : "unreadable",
          ),
        )
      } finally {
        setIsPreparing(false)
      }
    }

    const handleRemove = () => {
      abortCurrent()
      setIsSelected(false)
      onChange(null)
    }

    useImperativeHandle(ref, () => ({
      addFile: async file => {
        // ボタンと同じ条件（添付済み・準備中・排他・投稿処理中）では受け付けない
        if (disabled || isPreparing || valueRef.current !== null) return
        await processFile(file)
      },
    }))

    /** 調整ダイアログの確定結果（切り抜き状態と、再生ボタン入りの visual）を反映する */
    const handleCropConfirm = (
      _originalBlobs: Blob[],
      thumbnailBlob: Blob,
      cropStates: SlotCropState[],
      newMask: ThumbnailMask,
    ) => {
      setCropDialogOpen(false)
      // この絵には新しい加工が入っているため、作り直しを起こさないよう反映済みにしてから伝える
      maskRef.current = newMask
      onMaskChange(newMask)
      appliedMaskKeyRef.current = maskKey(maskRef.current)
      const latest = valueRef.current
      if (!latest) return
      onChange({
        ...latest,
        cropState: cropStates[0] ?? latest.cropState,
        // 古い URL は ThreadSegmentForm が URL をキーに解放する
        thumbnailPreview: URL.createObjectURL(thumbnailBlob),
        thumbnailBlob,
      })
    }

    const handleAltChange = (alt: string) => {
      if (value) onChange({ ...value, alt })
    }

    // 動画は1本だけ。添付済みの間は追加ボタンを無効にする（差し替えは取り外すか選び直す）。
    const upload = value?.upload
    const hasAlt = !!value?.alt.trim()
    const progress = upload?.state === "uploading" && (
      <progress
        className={styles.progress}
        aria-label={t("video.picker.progressAria")}
        max={100}
        value={upload.progress.percent}
      />
    )
    const slot = value && (
      <MediaSlot
        ariaLabel={t(hasAlt ? "video.card.selectWithAlt" : "video.card.select")}
        selected={isSelected}
        hasAlt={hasAlt}
        disabled={disabled}
        style={plainNote === null ? { gridArea: "slot0" } : undefined}
        onClick={() => setIsSelected(prev => !prev)}
      >
        <img
          className={styles.poster}
          src={
            plainNote === null ? value.thumbnailPreview : value.posterPreview
          }
          alt=""
        />
        {plainNote !== null && <span className={styles.play} aria-hidden />}
        {plainNote !== null && progress}
      </MediaSlot>
    )
    const preview = value && (
      <MediaCardLayout
        panel={
          isSelected && (
            <MediaPanel
              title={t("video.card.panel")}
              alt={value.alt}
              onAltChange={handleAltChange}
              onRemove={handleRemove}
              onClose={() => setIsSelected(false)}
              disabled={disabled}
            />
          )
        }
        action={
          <>
            <button
              type="button"
              className={`${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-accent"]}`}
              disabled={disabled || isPreparing}
              onClick={() => reselectRef.current?.click()}
            >
              {t("video.picker.reselect")}
            </button>
            <input
              ref={reselectRef}
              type="file"
              accept={VIDEO_ACCEPT}
              hidden
              data-testid="video-reselect-input"
              onChange={handleFileChange}
              disabled={disabled || isPreparing}
            />
          </>
        }
        note={
          upload?.state === "uploading" ? (
            <span role="status">{progressText(upload.progress, t)}</span>
          ) : upload?.state === "done" ? (
            <span role="status" className={styles["status-done"]}>
              {t("video.status.done")}
            </span>
          ) : null
        }
      >
        {plainNote !== null ? (
          <MediaGrid count={1} note={plainNote} testId="video-plain">
            {slot}
          </MediaGrid>
        ) : (
          <LinkCard
            testId="video-preview"
            title={t(
              cardDisabled ? "image.card.disabledTitle" : "image.card.title",
            )}
            note={t(
              cardDisabled ? "video.card.disabledNote" : "video.card.note",
            )}
            onCaptionClick={() => setIsSelected(true)}
            captionDisabled={disabled}
            action={
              !cardDisabled && (
                <button
                  type="button"
                  className={`${ui["base-button"]} ${ui["text-button"]} ${ui["gray-button"]} ${ui["compact-button"]}`}
                  aria-label={t("image.card.adjustAria")}
                  disabled={disabled}
                  onClick={() => setCropDialogOpen(true)}
                >
                  {t("image.card.adjust")}
                </button>
              )
            }
          >
            <CardGrid count={1}>{slot}</CardGrid>
            {progress}
          </LinkCard>
        )}
        {upload?.state === "error" && (
          <p className={styles["status-error"]} role="alert">
            {t(upload.messageKey)}
          </p>
        )}
        {cropDialogOpen && (
          <ImageCropDialog
            imageUrls={[value.posterPreview]}
            initialCropStates={[value.cropState]}
            overlay={drawVideoOverlay()}
            mask={mask}
            onCancel={() => setCropDialogOpen(false)}
            onConfirm={handleCropConfirm}
          />
        )}
      </MediaCardLayout>
    )

    return (
      <>
        {notice && (
          <p className={styles.notice} role="alert">
            {t(notice)}
          </p>
        )}
        {preview &&
          (previewContainer
            ? createPortal(preview, previewContainer)
            : preview)}
      </>
    )
  },
)

export default Component
