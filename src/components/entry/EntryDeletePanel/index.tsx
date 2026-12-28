/**
 * Entry と関連する Bluesky 投稿の削除を、その行の中で確認する欄。
 *
 * - 投稿の削除は取り消せないため、範囲を選んだ後に、削除する投稿を示した最終確認を挟む。
 * - 判定できない・削除できない Entry では、投稿の削除を選べなくし、理由を示す。
 * - 開くボタンから離れた場所に出ることがあるため、開いたときに画面の中へ送る。
 */
import { useEffect, useRef, useState, type ReactNode } from "react"
import ComponentList from "@/components/common/list/ComponentList"
import InlinePanel from "@/components/common/section/InlinePanel"
import DeletePostListItem from "@/components/entry/EntryDeletePanel/DeletePostListItem"
import { useT } from "@/components/i18n/useTranslation"
import type { EntryDeleteScope } from "@/lib/timeline/resolveEntryDeleteScope"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  /** 削除範囲の判定結果。元の投稿が既に無い Entry では null（Entry だけを削除する） */
  deleteScope: EntryDeleteScope | null
  isDeleting?: boolean
  /** 1 件だけの投稿も一覧に出すか。すぐ上にその投稿が見えている場所では要らない */
  showSinglePost?: boolean
  onDeleteLink: () => void
  /** 最終確認で確定したときだけ呼ばれる */
  onDeletePost: () => void
  onCancel: () => void
}

/** 投稿の削除を選べない理由 */
const DISABLED_REASON_KEYS = {
  legacy: "entry.deleteConfirm.legacy",
  unknown: "entry.deleteConfirm.unknown",
} as const

const button = `${ui["base-button"]} ${ui["text-button"]}`

const EntryDeletePanel = ({
  deleteScope,
  isDeleting = false,
  showSinglePost = false,
  onDeleteLink,
  onDeletePost,
  onCancel,
}: Props) => {
  const { t, tn } = useT()
  const [isConfirming, setIsConfirming] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // 開いたとき・段階が進んだときに、欄を見える位置へ送り、焦点を移す
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.focus({ preventScroll: true })
    root.scrollIntoView({ block: "nearest" })
  }, [isConfirming])

  const cancelButton = (onClick: () => void, color = ui["white-button"]) => (
    <button
      type="button"
      className={`${button} ${color}`}
      disabled={isDeleting}
      onClick={onClick}
    >
      {t("common.cancel")}
    </button>
  )

  let panel: ReactNode
  if (deleteScope === null) {
    panel = (
      <InlinePanel
        ariaLabel={t("entry.card.deleteConfirmAria")}
        title={t("entry.deleteConfirm.orphanTitle")}
        actions={
          <>
            {cancelButton(onCancel)}
            <button
              type="button"
              className={`${button} ${ui["red-strong-button"]}`}
              disabled={isDeleting}
              onClick={onDeleteLink}
            >
              {t("common.delete")}
            </button>
          </>
        }
      />
    )
  } else if (isConfirming && deleteScope.kind === "deletable") {
    const { posts } = deleteScope
    const isThread = posts.length > 1
    panel = (
      <InlinePanel
        ariaLabel={t("entry.deletePosts.aria")}
        title={t("entry.deletePosts.title")}
        actions={
          <>
            {cancelButton(() => setIsConfirming(false))}
            <button
              type="button"
              className={`${button} ${ui["red-strong-button"]}`}
              disabled={isDeleting}
              onClick={onDeletePost}
            >
              {t("entry.deletePosts.deleteAll")}
            </button>
          </>
        }
      >
        <p className={styles.text}>
          {isThread
            ? tn("entry.deletePosts.summaryThread", posts.length)
            : t("entry.deletePosts.summarySingle")}
          {t("entry.deletePosts.warning")}
        </p>
        {(isThread || showSinglePost) && (
          <div
            className={styles.posts}
            role="region"
            aria-label={t("entry.deletePosts.listAria")}
            tabIndex={isThread ? 0 : undefined}
          >
            <ComponentList
              items={posts}
              itemComponent={DeletePostListItem}
              getItemKey={post => post.uri}
            />
          </div>
        )}
      </InlinePanel>
    )
  } else {
    const deletable = deleteScope.kind === "deletable"
    panel = (
      <InlinePanel
        ariaLabel={t("entry.card.deleteConfirmAria")}
        title={t("entry.deleteConfirm.title")}
      >
        {!deletable && (
          <p className={styles.text}>
            {t(DISABLED_REASON_KEYS[deleteScope.kind])}
          </p>
        )}
        <div className={styles.choices}>
          <button
            type="button"
            className={`${button} ${ui["white-button"]} ${styles.neutral}`}
            disabled={isDeleting}
            onClick={onDeleteLink}
          >
            {t("entry.deleteConfirm.deleteLink")}
          </button>
          <button
            type="button"
            className={`${button} ${ui["red-button"]}`}
            disabled={isDeleting || !deletable}
            onClick={() => setIsConfirming(true)}
          >
            {t("entry.deleteConfirm.deleteLinkAndPost")}
          </button>
          {cancelButton(onCancel, ui["ghost-button"])}
        </div>
      </InlinePanel>
    )
  }

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={styles.root}
      onKeyDown={event => {
        if (event.key !== "Escape" || isDeleting) return
        if (isConfirming) setIsConfirming(false)
        else onCancel()
      }}
    >
      {panel}
    </div>
  )
}

export default EntryDeletePanel
