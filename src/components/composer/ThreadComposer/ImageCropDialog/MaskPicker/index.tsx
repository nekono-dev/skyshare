/**
 * リンクカードの加工（ぼかし・モザイクなど）を、見本の一覧から選ぶ部品。
 *
 * - 見本は `sampleUrl` の画像に、実際と同じ加工をかけて描く。全種類を出すのは
 *   クリエイターモードだけで、ふだんは基本の種類だけを出す。
 * - 種類を変えると、強さはその種類の初期値になる。「なし」は強さ 0 として扱う。
 * - スライダーは消さず、「なし」では押せなくする。動かしている途中で「なし」に変わって
 *   つまみを離されないよう、加工中の下限は 1 にする。
 */
import { useEffect, useMemo, useRef } from "react"
import Slider from "@/components/common/input/Slider"
import { useT } from "@/components/i18n/useTranslation"
import { useCreatorSetting } from "@/components/settings/Settings/useCreatorSetting"
import { loadImage } from "@/lib/image/postImageProcessing"
import { cropToSmallCanvas } from "@/lib/image/smallCanvas"
import {
  drawMaskedImage,
  isMaskActive,
  MASK_INITIAL_STRENGTH,
  MASK_STRENGTH_MAX,
  releaseCanvas,
  SIMPLE_MASK_MODES,
  THUMBNAIL_MASK_MODES,
  type ThumbnailMask,
  type ThumbnailMaskMode,
} from "@/lib/image/thumbnailMask"
import styles from "./index.module.css"

type Props = {
  mask: ThumbnailMask
  onChange: (next: ThumbnailMask) => void
  /** 見本に使う画像 */
  sampleUrl: string
}

const SAMPLE_WIDTH = 160
const SAMPLE_HEIGHT = 84
/** 見本は小さいため、違いが分かる強さまで上げて描く */
const sampleStrength = (mode: ThumbnailMaskMode) =>
  mode === "mosaic"
    ? MASK_STRENGTH_MAX
    : Math.max(60, MASK_INITIAL_STRENGTH[mode])

/** 画像の中央を、見本の縦横比で切り出す範囲 */
const centerArea = (image: HTMLImageElement) => {
  const ratio = SAMPLE_WIDTH / SAMPLE_HEIGHT
  const width = Math.min(image.naturalWidth, image.naturalHeight * ratio)
  const height = width / ratio
  return {
    x: (image.naturalWidth - width) / 2,
    y: (image.naturalHeight - height) / 2,
    width,
    height,
  }
}

const MaskPicker = ({ mask, onChange, sampleUrl }: Props) => {
  const { t } = useT()
  const [creatorMode] = useCreatorSetting("creatorMode")
  const choices = useMemo(
    () =>
      [
        "none",
        ...(creatorMode ? THUMBNAIL_MASK_MODES : SIMPLE_MASK_MODES),
      ] as const,
    [creatorMode],
  )
  const listRef = useRef<HTMLDivElement>(null)
  const active = isMaskActive(mask)
  const current = active ? mask.mode : "none"

  // 画像の読み込みは 1 回だけにし、縮小した 1 枚から全部の見本を描く
  useEffect(() => {
    let cancelled = false
    loadImage(sampleUrl)
      .then(image => {
        const canvases = listRef.current?.querySelectorAll("canvas")
        if (cancelled || !canvases) return
        const source = cropToSmallCanvas(
          image,
          centerArea(image),
          SAMPLE_WIDTH * 2,
        )
        if (!source) return
        canvases.forEach((canvas, index) => {
          const choice = choices[index]
          const context = canvas.getContext("2d")
          if (!context) return
          context.clearRect(0, 0, canvas.width, canvas.height)
          drawMaskedImage(
            context,
            source,
            { x: 0, y: 0, width: source.width, height: source.height },
            0,
            0,
            canvas.width,
            canvas.height,
            choice === "none"
              ? null
              : {
                  mode: choice,
                  strength: sampleStrength(choice),
                },
          )
        })
        releaseCanvas(source)
      })
      .catch(error => {
        // 見本を描けなくても、名前で選べるため操作は止めない
        console.error(error)
      })
    return () => {
      cancelled = true
    }
  }, [sampleUrl, choices])

  const choose = (choice: "none" | ThumbnailMaskMode) => {
    // 選択中の種類をもう一度押しただけなら、調整した強さを保つ
    if (choice === current) return
    onChange(
      choice === "none"
        ? { ...mask, strength: 0 }
        : { mode: choice, strength: MASK_INITIAL_STRENGTH[choice] },
    )
  }

  return (
    <div className={styles.root} data-testid="mask-picker">
      <h3 className={styles.title} id="mask-picker-title">
        {t("image.mask.title")}
      </h3>
      <div
        ref={listRef}
        className={styles.list}
        role="group"
        aria-labelledby="mask-picker-title"
      >
        {choices.map(choice => (
          <button
            key={choice}
            type="button"
            className={styles.choice}
            aria-pressed={choice === current}
            onClick={() => choose(choice)}
          >
            <canvas
              className={styles.sample}
              width={SAMPLE_WIDTH}
              height={SAMPLE_HEIGHT}
              aria-hidden
            />
            {t(`image.mask.${choice}`)}
          </button>
        ))}
      </div>
      <div className={styles.row} data-disabled={!active || undefined}>
        <span aria-hidden>{t("image.mask.strength")}</span>
        <Slider
          min={active ? 1 : 0}
          max={MASK_STRENGTH_MAX}
          value={active ? mask.strength : 0}
          disabled={!active}
          aria-label={t("image.mask.strengthAria")}
          onChange={strength => onChange({ ...mask, strength })}
        />
        <output className={styles.value} aria-hidden>
          {active ? Math.round(mask.strength) : 0}
        </output>
      </div>
    </div>
  )
}

export default MaskPicker
