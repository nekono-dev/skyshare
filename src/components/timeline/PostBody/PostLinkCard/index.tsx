/**
 * `app.bsky.embed.external` のリンクカードを表示する。
 * 状態を持たず、サーバー描画でもリンクを利用できる。
 */
import OverlayTitle from "@/components/common/media/OverlayTitle"
import linkIcon from "@/images/link-muted.svg"
import type { PostLinkCard } from "@/lib/entry/postEmbedView"
import styles from "./index.module.css"

type Props = {
  card: PostLinkCard
  /** 題名を画像の左下に重ね、画像の下にはドメインだけを出す（X のリンクカードと同じ形） */
  overlay?: boolean
}

/**
 * リンクカードを描画する。
 *
 * Input:
 * - `card`: 埋め込みから取り出したリンクカード
 * - `overlay`: 題名を画像に重ねるか（既定 false）
 *
 * Output:
 * - リンク先を新しいタブで開く `<a>` のカード
 *
 * 例:
 * - 入力: `{ uri: "https://example.com", title: "Example", description: "", domain: "example.com" }`
 * - 出力: 題名「Example」とドメイン「example.com」を持つカード
 */
const Component = ({ card, overlay = false }: Props) => {
  const link = {
    href: card.uri,
    target: "_blank",
    rel: "noopener noreferrer",
    "data-testid": "post-link-card",
  }
  if (overlay) {
    return card.thumb ? (
      <a {...link} className={styles["overlay-card"]}>
        <span className={styles["overlay-picture"]}>
          <img src={card.thumb} alt="" loading="lazy" />
          {card.title ? <OverlayTitle text={card.title} /> : null}
        </span>
        <span className={styles["domain-row"]}>
          <img src={linkIcon.src} width={16} height={16} alt="" />
          <span className={styles["domain"]}>{card.domain}</span>
        </span>
      </a>
    ) : (
      // 重ねる画像がないときは、リンクの印と題名を 1 行に並べる
      <a {...link} className={`${styles["card"]} ${styles["row-card"]}`}>
        <span className={styles["row-icon"]}>
          <img src={linkIcon.src} width={24} height={24} alt="" />
        </span>
        <span className={styles["meta"]}>
          {card.title ? (
            <span className={`${styles["title"]} ${styles["row-title"]}`}>
              {card.title}
            </span>
          ) : null}
          <span className={styles["domain"]}>{card.domain}</span>
        </span>
      </a>
    )
  }
  return (
    <a {...link} className={styles["card"]}>
      {card.thumb ? (
        <img
          className={styles["thumb"]}
          src={card.thumb}
          alt=""
          loading="lazy"
        />
      ) : null}
      <span className={styles["meta"]}>
        {card.title ? (
          <span className={styles["title"]}>{card.title}</span>
        ) : null}
        {card.description ? (
          <span className={styles["description"]}>{card.description}</span>
        ) : null}
        <span className={styles["domain"]}>{card.domain}</span>
      </span>
    </a>
  )
}

export default Component
