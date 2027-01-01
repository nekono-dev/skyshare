/**
 * 画像の左下に重ねる題名。X などの共有先でリンクカードに出る題名の見え方に合わせる。
 * 置く側の要素に `position: relative` を指定して使う。
 */
import styles from "./index.module.css"

const OverlayTitle = ({ text }: { text: string }) => (
  <span className={styles.title} data-testid="image-overlay-title">
    {text}
  </span>
)

export default OverlayTitle
