/**
 * 共有リンクの見本ページに出す案内。直接開いた人に見本だと伝え、ログインと紹介ページへ導く。
 * 投稿一覧などのお試し画面には出さない（開いた人は、お試しだと分かっているため）。
 */
import { useT } from "@/components/i18n/useTranslation"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  /** 画面ごとの説明の文言キー */
  messageKey: PlainMessageKey
}

/**
 * ゲスト表示の案内を描画する。
 *
 * Input:
 * - `messageKey`: 画面ごとの説明の文言キー
 *
 * Output:
 * - 説明と、ログイン・紹介ページへのリンクを含むカード
 */
const Component = ({ messageKey }: Props) => {
  const { t } = useT()
  return (
    <div className={`${ui["base-card"]} ${ui["base-padding"]} ${styles.card}`}>
      <p className={styles.message}>{t(messageKey)}</p>
      <div className={styles.links}>
        <a href="/login/">{t("page.guest.login")}</a>
        <a href="/guest/">{t("page.login.guestLink")}</a>
      </div>
    </div>
  )
}

export default Component
