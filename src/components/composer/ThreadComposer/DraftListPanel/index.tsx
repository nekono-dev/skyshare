/**
 * 下書き一覧表示パネル。
 *
 * 責務と処理概要:
 * - 親から渡された `items` を並べ、末尾まで送ると続きの取得を親へ頼む。
 * - 読み込み中は予約の一覧と同じローディング表示（スピナー）を出す。
 * - 1件選択時は親へ選択イベントを委譲する。
 */
import { useFormat, useT } from "@/components/i18n/useTranslation"
import Loading from "@/components/common/Loading"
import ComponentList from "@/components/common/list/ComponentList"
import InfiniteScrollSentinel from "@/components/common/list/InfiniteScrollSentinel"
import { SELF_LABEL_OPTIONS } from "@/components/composer/ThreadComposer/SelfLabelsSelect"
import type { DraftListItem } from "@/lib/timeline/draftList"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

export type DraftListPanelProps = {
  items: DraftListItem[]
  loading?: boolean
  error?: string
  /** 続きがあるか。末尾まで送ると `onLoadMore` を呼ぶ */
  hasMore: boolean
  onLoadMore: () => void
  /** 最初の取得に失敗したとき、先頭から取り直す */
  onReload: () => void
  onSelectDraft: (draft: DraftListItem) => void | Promise<void>
}

/** 自己ラベル値 → 表示文言のキー（表示時に現在の表示言語で翻訳する） */
const LABEL_KEY_BY_VALUE = new Map(
  SELF_LABEL_OPTIONS.map(option => [option.value as string, option.labelKey]),
)

/** 下書きの更新日時を一覧表示用に整形する際の Intl オプション。 */
const UPDATED_AT_FORMAT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
}

/** 自己ラベル値に対応する文言キー。未知の値は `undefined`。 */
const labelKeyFor = (value: string) => LABEL_KEY_BY_VALUE.get(value)

const DraftListRow = ({
  item,
  onUse,
}: {
  item: DraftListItem
  onUse: (draft: DraftListItem) => void | Promise<void>
}) => {
  const { t, tn } = useT()
  const { formatDateTime } = useFormat()
  // このパネルはまだスレッド(複数posts)の下書きを一覧上で個別表示するUIを持たないため、
  // 先頭セグメントのみをプレビューとして表示する（2件目以降を持つ下書きも一覧には出る）。
  const firstPost = item.posts[0]

  return (
    <div
      role="button"
      tabIndex={0}
      className={`${styles.row} ${ui["card-select"]}`}
      onClick={() => void onUse(item)}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          void onUse(item)
        }
      }}
    >
      <p className={styles.text}>{firstPost?.text || t("entry.noText")}</p>
      <div className={styles.meta}>
        {firstPost?.labels?.map(label => (
          <span key={label} className={styles["label-pill"]}>
            {labelKeyFor(label) ? t(labelKeyFor(label)!) : label}
          </span>
        ))}
        {item.posts.length > 1 && (
          <span className={styles["label-pill"]}>
            {tn("entry.draft.thread", item.posts.length)}
          </span>
        )}
        <span className={styles["updated-at"]}>
          {formatDateTime(item.updatedAt, UPDATED_AT_FORMAT)}
        </span>
      </div>
    </div>
  )
}

const DraftListPanel = ({
  items,
  loading = false,
  error,
  hasMore,
  onLoadMore,
  onReload,
  onSelectDraft,
}: DraftListPanelProps) => {
  const { t } = useT()
  if (items.length === 0) {
    if (loading) return <Loading message={t("post.composer.loadingDrafts")} />
    if (!error)
      return <p className={styles["empty-state"]}>{t("entry.draft.empty")}</p>
    return (
      <div role="alert">
        <p className={styles["error-state"]}>{error}</p>
        <button
          type="button"
          className={`${ui["base-button"]} ${ui["text-button"]} ${ui["gray-button"]}`}
          onClick={onReload}
        >
          {t("common.listRetry")}
        </button>
      </div>
    )
  }

  return (
    <>
      <ComponentList
        itemComponent={DraftListRow}
        getItemProps={item => ({ onUse: () => void onSelectDraft(item) })}
        getItemKey={item => item.id}
        className={styles.list}
        items={items}
      />
      <InfiniteScrollSentinel
        hasMore={hasMore}
        loadingMore={loading}
        onLoadMore={onLoadMore}
        error={error}
        onRetry={onLoadMore}
      />
    </>
  )
}

export default DraftListPanel
