/**
 * 本文の URL から取得したリンクカードと、取得の状況を表示する。
 *
 * - 取得のボタン（`OgpFetchButton`）とは分ける。カードが出ている間は、取得できた旨の文は出さない。
 */
import LinkCard from "@/components/common/media/LinkCard"
import type { UseOgpFetchResult } from "@/components/composer/ThreadComposer/OgpFetchButton"
import { useT } from "@/components/i18n/useTranslation"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  /** `useOgpFetch` の戻り値 */
  ogpFetch: UseOgpFetchResult
  /** リンクカードを投稿から外す */
  onRemove: () => void
  disabled?: boolean
}

/** URL のホスト名。読めなければ URL をそのまま返す */
const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

const OgpPreview = ({ ogpFetch, onRemove, disabled }: Props) => {
  const translator = useT()
  const { t } = translator
  const { isOgpLoading, ogpStatus, previewUrl, sourceUrl, title } = ogpFetch
  const message = isOgpLoading
    ? t("image.ogp.loading")
    : previewUrl
      ? null
      : ogpStatus?.format(translator)
  if (!message && !previewUrl) return null

  return (
    <div className={styles.root}>
      {previewUrl && sourceUrl && (
        <LinkCard
          testId="ogp-preview"
          title={t("image.ogp.cardTitle", { host: hostOf(sourceUrl) })}
          note={t("image.ogp.cardNote")}
          action={
            <button
              type="button"
              className={`${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]}`}
              aria-label={t("image.ogp.remove")}
              disabled={disabled}
              onClick={onRemove}
            >
              {t("image.ogp.removeShort")}
            </button>
          }
        >
          <img
            src={previewUrl}
            alt={title || t("image.ogp.imageAlt")}
            className={styles.image}
          />
        </LinkCard>
      )}
      {message && (
        <p role="status" className={styles.message}>
          {message}
        </p>
      )}
    </div>
  )
}

export default OgpPreview
