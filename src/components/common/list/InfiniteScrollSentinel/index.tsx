/**
 * ビューポート接近を検知して次ページ取得を促す一覧末尾の sentinel。
 *
 * - 取得処理やページ状態は保持せず、`onLoadMore` に委ねる。
 * - 全件読み込み済みのメッセージは `showEndMessage` が有効な場合だけ表示する。
 */
import { useT } from "@/components/i18n/useTranslation"
import { useEffect, useRef } from "react"
import Loading from "@/components/common/Loading"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

/**
 * 無限スクロール方式の末尾トリガーを表示する。
 *
 * 責務と処理概要:
 * - `NavigationBar` の無限スクロール版に相当する純粋UI。
 * - 自身がビューポートに近づいたことを `IntersectionObserver` で検知し、
 *   `onLoadMore` を呼び出すだけで、取得ロジックやページング状態は保持しない。
 * - `hasMore` が `false` になった時点で、`showEndMessage` が `true` なら
 *   末尾到達メッセージを表示し、全件読み込み済みであることを明示する。
 */

export type InfiniteScrollSentinelProps = {
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
  /** 続きの取得に失敗したときの文言。指定中は自動で取得せず、再読み込みボタンを出す */
  error?: string
  /** 再読み込みボタンの押下時に呼ぶ */
  onRetry?: () => void
  loadingText?: string
  /** 末尾到達メッセージを表示するかどうか（一覧が空・エラー時は呼び出し側で `false` を渡す） */
  showEndMessage?: boolean
  /** 末尾到達時のメッセージ文言 */
  endText?: string
  ariaLabel?: string
  className?: string
}

/**
 * 末尾監視用の sentinel 要素を描画する。
 *
 * Input:
 * - `hasMore`: 次ページが存在するか（`false` なら何も描画しない）
 * - `loadingMore`: 追記取得中かどうか
 * - `onLoadMore`: sentinel がビューポートに近づいた際に呼ぶコールバック
 * - `error`: 続きの取得に失敗したときの文言
 * - `onRetry`: 再読み込みボタンの押下時に呼ぶコールバック
 * - `loadingText`: 取得中表示文言
 * - `ariaLabel`: sentinel 要素のアクセシビリティラベル
 * - `className`: 追加の className
 *
 * Output:
 * - `hasMore` が `true` の間だけ表示される sentinel 要素
 *
 * 例:
 * - 入力: `{ hasMore: true, loadingMore: false, onLoadMore: fn }`
 * - 出力: ビューポートに近づくと `onLoadMore` が呼ばれる不可視の監視要素
 */
export const Component = ({
  hasMore,
  loadingMore,
  onLoadMore,
  error,
  onRetry,
  loadingText,
  showEndMessage,
  endText,
  ariaLabel,
  className,
}: InfiniteScrollSentinelProps) => {
  const { t } = useT()
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!hasMore || error) {
      return
    }

    const target = sentinelRef.current
    if (!target) {
      return
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          onLoadMore()
        }
      },
      { rootMargin: "300px 0px" },
    )

    observer.observe(target)

    return () => {
      observer.disconnect()
    }
  }, [hasMore, error, onLoadMore])

  if (!hasMore) {
    if (!showEndMessage) {
      return null
    }

    const endContainerClassName = [
      styles["end-container"],
      ui["footer-nav-spacing"],
      className,
    ]
      .filter(Boolean)
      .join(" ")

    return (
      <div
        className={endContainerClassName}
        role="status"
        aria-label={ariaLabel ?? t("common.allItemsLoadedAria")}
      >
        {endText ?? t("common.listEnd")}
      </div>
    )
  }

  if (error) {
    return (
      <div
        className={[
          styles["error-container"],
          ui["footer-nav-spacing"],
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        role="alert"
      >
        <span>{error}</span>
        <button
          type="button"
          className={`${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]}`}
          onClick={onRetry}
        >
          {t("common.listRetry")}
        </button>
      </div>
    )
  }

  const containerClassName = [
    styles.container,
    ui["footer-nav-spacing"],
    className,
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <div
      ref={sentinelRef}
      className={containerClassName}
      role="status"
      aria-label={ariaLabel ?? t("common.loadingMoreAria")}
      aria-live="polite"
    >
      {loadingMore ? (
        <Loading message={loadingText ?? t("common.loading")} />
      ) : null}
    </div>
  )
}

export default Component
