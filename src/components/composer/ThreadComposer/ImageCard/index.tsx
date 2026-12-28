/**
 * 添付した画像を、共有したときのリンクカードの形で並べる。
 *
 * - 先頭の 4 枚がカードに入る。分け方は、実際に作る画像（`lib/image/postImageProcessing` の `getSlotDefs`）と
 *   同じにする。5 枚目からは、カードに入らない画像として別に並べる。
 * - 画像を押すと選んだことを伝える。選んだ画像の操作（`panel`）は呼び出し側が渡す。
 */
import type { ReactNode } from "react"
import LinkCard from "@/components/common/media/LinkCard"
import { useT } from "@/components/i18n/useTranslation"
import {
  MAX_POST_IMAGES,
  VISUAL_IMAGE_COUNT,
} from "@/lib/image/postImageLimits"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

export type ImageCardItem = {
  key: string
  hasAlt: boolean
  /** 枠の中に敷く絵 */
  picture: ReactNode
}

type Props = {
  items: ImageCardItem[]
  selected: number | null
  onSelect: (index: number | null) => void
  /** 真のとき、カードを作らないことを示し、調整を出さない */
  cardDisabled: boolean
  onAdjust: () => void
  onAdd: () => void
  disabled: boolean
  /** 選んだ画像の操作。選んでいなければ null */
  panel: ReactNode
}

const ImageCard = ({
  items,
  selected,
  onSelect,
  cardDisabled,
  onAdjust,
  onAdd,
  disabled,
  panel,
}: Props) => {
  const { t } = useT()
  const inCard = items.slice(0, VISUAL_IMAGE_COUNT)
  const outside = items.slice(VISUAL_IMAGE_COUNT)

  const slot = (item: ImageCardItem, index: number, className: string) => (
    <button
      key={item.key}
      type="button"
      className={`${styles.slot} ${className}`}
      style={
        index < VISUAL_IMAGE_COUNT ? { gridArea: `slot${index}` } : undefined
      }
      aria-label={t(
        item.hasAlt ? "image.card.selectWithAlt" : "image.card.select",
        { index: index + 1 },
      )}
      aria-expanded={selected === index}
      disabled={disabled}
      data-testid="image-thumb"
      onClick={() => onSelect(selected === index ? null : index)}
    >
      {item.picture}
      {index >= VISUAL_IMAGE_COUNT && (
        <span className={styles.number} aria-hidden>
          {index + 1}
        </span>
      )}
      <span
        className={`${styles.alt} ${item.hasAlt ? styles["alt-filled"] : ""}`}
        aria-hidden
      >
        {item.hasAlt ? "ALT ✓" : "ALT"}
      </span>
    </button>
  )

  const note = cardDisabled
    ? t("image.card.disabledNote")
    : outside.length > 0
      ? t("image.card.firstOnly", { count: VISUAL_IMAGE_COUNT })
      : items.length > 1
        ? t("image.card.madeOf", { count: items.length })
        : t("image.card.single")

  return (
    <div className={styles.container}>
      <div className={`${styles.layout} ${panel ? styles["with-panel"] : ""}`}>
        <div className={styles.main}>
          <LinkCard
            testId="image-card"
            title={t(
              cardDisabled ? "image.card.disabledTitle" : "image.card.title",
            )}
            note={note}
            action={
              cardDisabled ? undefined : (
                <button
                  type="button"
                  className={`${ui["base-button"]} ${ui["text-button"]} ${ui["gray-button"]} ${ui["compact-button"]}`}
                  aria-label={t("image.card.adjustAria")}
                  disabled={disabled}
                  onClick={onAdjust}
                >
                  {t("image.card.adjust")}
                </button>
              )
            }
          >
            <div
              className={`${styles.grid} ${styles[`layout${inCard.length}`]}`}
            >
              {inCard.map((item, index) => slot(item, index, ""))}
            </div>
          </LinkCard>
          {outside.length > 0 && (
            <div className={styles.outside}>
              <p className={styles.caption}>{t("image.card.outside")}</p>
              <div className={styles["outside-list"]}>
                {outside.map((item, offset) =>
                  slot(item, VISUAL_IMAGE_COUNT + offset, styles.small),
                )}
              </div>
            </div>
          )}
        </div>
        <div className={styles.side}>
          {panel}
          <div className={styles.actions}>
            {items.length < MAX_POST_IMAGES ? (
              <button
                type="button"
                className={`${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-accent"]}`}
                disabled={disabled}
                onClick={onAdd}
              >
                ＋ {t("image.card.add")}
              </button>
            ) : (
              <span />
            )}
            <span className={styles.caption}>
              {t(
                selected === null ? "image.card.hintCount" : "image.card.count",
                { count: items.length, max: MAX_POST_IMAGES },
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ImageCard
