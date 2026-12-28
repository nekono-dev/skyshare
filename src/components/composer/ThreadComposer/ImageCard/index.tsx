/**
 * 添付した画像を、共有したときのリンクカードの形で並べる。
 *
 * - スレッドでカードにならない投稿（`plainNote` を渡したとき）では、カードの見た目にせず、普通に並べる。
 * - 先頭の 4 枚がカードに入る。5 枚目からは、カードに入らない画像として別に並べる。
 * - 画像を押すと選んだことを伝える。選んだ画像の操作（`panel`）は呼び出し側が渡す。
 */
import type { ReactNode } from "react"
import LinkCard from "@/components/common/media/LinkCard"
import CardGrid from "@/components/common/media/LinkCard/CardGrid"
import MediaCardLayout from "@/components/composer/ThreadComposer/MediaCardLayout"
import MediaGrid from "@/components/composer/ThreadComposer/MediaGrid"
import MediaSlot from "@/components/composer/ThreadComposer/MediaSlot"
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
  /** 枠の中に敷く絵（カードでの見え方） */
  picture: ReactNode
  /** 切り抜きも加工もしない絵の場所 */
  src: string
}

type Props = {
  items: ImageCardItem[]
  selected: number | null
  onSelect: (index: number | null) => void
  /** 真のとき、カードを作らないことを示し、調整を出さない */
  cardDisabled: boolean
  /** この投稿の画像がカードにならないときの説明。カードになる投稿では null */
  plainNote: string | null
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
  plainNote,
  onAdjust,
  onAdd,
  disabled,
  panel,
}: Props) => {
  const { t } = useT()
  const inCard = items.slice(0, VISUAL_IMAGE_COUNT)
  const outside = items.slice(VISUAL_IMAGE_COUNT)

  const slot = (item: ImageCardItem, index: number) => {
    const isOutside = plainNote === null && index >= VISUAL_IMAGE_COUNT
    return (
      <MediaSlot
        key={item.key}
        ariaLabel={t(
          item.hasAlt ? "image.card.selectWithAlt" : "image.card.select",
          { index: index + 1 },
        )}
        selected={selected === index}
        hasAlt={item.hasAlt}
        disabled={disabled}
        number={isOutside ? index + 1 : undefined}
        small={isOutside}
        style={
          isOutside || plainNote !== null
            ? undefined
            : { gridArea: `slot${index}` }
        }
        testId="image-thumb"
        onClick={() => onSelect(selected === index ? null : index)}
      >
        {plainNote === null ? (
          item.picture
        ) : (
          <img src={item.src} className={styles.plain} alt="" />
        )}
      </MediaSlot>
    )
  }

  const note = cardDisabled
    ? t("image.card.disabledNote")
    : outside.length > 0
      ? t("image.card.firstOnly", { count: VISUAL_IMAGE_COUNT })
      : items.length > 1
        ? t("image.card.madeOf", { count: items.length })
        : t("image.card.single")

  return (
    <MediaCardLayout
      panel={panel}
      action={
        items.length < MAX_POST_IMAGES && (
          <button
            type="button"
            className={`${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-accent"]}`}
            disabled={disabled}
            onClick={onAdd}
          >
            ＋ {t("image.card.add")}
          </button>
        )
      }
      note={t("image.card.count", {
        count: items.length,
        max: MAX_POST_IMAGES,
      })}
    >
      {plainNote !== null ? (
        <MediaGrid count={items.length} note={plainNote} testId="image-plain">
          {items.map(slot)}
        </MediaGrid>
      ) : (
        <>
          <LinkCard
            testId="image-card"
            title={t(
              cardDisabled ? "image.card.disabledTitle" : "image.card.title",
            )}
            note={note}
            onCaptionClick={() => onSelect(0)}
            captionDisabled={disabled}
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
            <CardGrid count={inCard.length}>
              {inCard.map((item, index) => slot(item, index))}
            </CardGrid>
          </LinkCard>
          {outside.length > 0 && (
            <div className={styles.outside}>
              <p className={styles.caption}>{t("image.card.outside")}</p>
              <div className={styles["outside-list"]}>
                {outside.map((item, offset) =>
                  slot(item, VISUAL_IMAGE_COUNT + offset),
                )}
              </div>
            </div>
          )}
        </>
      )}
    </MediaCardLayout>
  )
}

export default ImageCard
