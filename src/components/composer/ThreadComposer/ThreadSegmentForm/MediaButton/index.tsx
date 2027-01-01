/**
 * 画像と動画を選ぶボタン。どちらを付けるかは `pickMedia` で決め、付ける処理は呼び出し側が行う。
 *
 * - 動画を付けられないときは、選ぶ画面に画像だけを出す。
 */
import { useId, type ChangeEvent, type Ref } from "react"
import { useT } from "@/components/i18n/useTranslation"
import mediaIcon from "@/images/media.svg"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import { VIDEO_ACCEPT } from "@/lib/video/postVideoLimits"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  /** ファイルの入力欄。ほかのボタンから、選ぶ画面を開くために渡す */
  ref?: Ref<HTMLInputElement>
  /** ファイルが選ばれたとき。選ばれた順に渡す */
  onSelect: (files: File[]) => void
  /** 動画を付けられないとき、その理由 */
  videoBlocked: PlainMessageKey | null
  /** 付けた画像の枚数。0 なら数を出さない */
  count: number
  /** 何も付けられないとき、その理由 */
  blocked: PlainMessageKey | null
  disabled: boolean
}

const MediaButton = ({
  ref,
  onSelect,
  videoBlocked,
  count,
  blocked,
  disabled,
}: Props) => {
  const { t } = useT()
  const inputId = useId()
  const unavailable = disabled || blocked !== null
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    // 同じファイルをもう一度選べるようにする
    event.target.value = ""
    if (files.length > 0) onSelect(files)
  }
  return (
    <span title={t(blocked ?? "post.media.add")} className={styles.container}>
      <label
        htmlFor={inputId}
        className={`${ui["base-button"]} ${ui["ghost-button"]} ${ui["nontext-button"]} ${ui["md-button"]} ${styles.button}`}
        aria-disabled={unavailable}
      >
        <img src={mediaIcon.src} className={styles.icon} alt="" />
        {count > 0 ? (
          <span className={styles.count} aria-hidden data-testid="media-count">
            {count}
          </span>
        ) : null}
      </label>
      <input
        ref={ref}
        id={inputId}
        type="file"
        data-testid="media-input"
        aria-label={t("post.media.add")}
        accept={videoBlocked ? "image/*" : `image/*,${VIDEO_ACCEPT}`}
        multiple
        className={styles.input}
        onChange={handleChange}
        disabled={unavailable}
      />
    </span>
  )
}

export default MediaButton
