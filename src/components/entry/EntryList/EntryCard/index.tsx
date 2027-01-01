/**
 * Skyshare Entry 1件を表示し、編集・削除操作を提供する。
 *
 * - 編集と削除の確認は、行の中で開く。開いている間は、操作のボタンをその欄に入れ替える。
 * - 関連投稿が削除済みの場合は区別して示し、その投稿への削除操作を出さない。
 */
import { useFormat, useT } from "@/components/i18n/useTranslation"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import { useRef, useState } from "react"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"
import type { TimelineSkyshareEntry } from "@/lib/timeline/posts"
import { deleteEntry } from "@/client/openapi/client"
import { skyshareEntryPath } from "@/lib/entry/url"
import { parseAtUri } from "@/lib/atproto/atUri"
import EntryDeletePanel from "@/components/entry/EntryDeletePanel"
import {
  resolveEntryDeleteScope,
  type EntryDeleteScope,
} from "@/lib/timeline/resolveEntryDeleteScope"
import {
  deleteGuestEntry,
  guestEntryPath,
  resolveGuestDeleteScope,
} from "@/lib/guest"
import Loading from "@/components/common/Loading"
import EntryEditForm from "@/components/entry/EntryList/EntryCard/EntryEditForm"
import PostRichText from "@/components/timeline/PostRichText"
import editIcon from "@/images/edit.svg"
import openIcon from "@/images/open-muted.svg"
import trashIcon from "@/images/trash-muted.svg"

type Props = {
  item: TimelineSkyshareEntry
  /** `postDeleted` は、元の Bluesky 投稿も削除したか */
  onDeleted?: (postDeleted: boolean) => void
  onSaved?: (next: { heading: string; caption: string }) => void
  /**
   * ログイン不要のゲスト表示。編集は無効化する。削除は有効だが、削除範囲の判定・削除の
   * 実行はアプリ内で模擬し、通信は行わない。
   * 「Entryを開く」は模擬表示のページへ遷移できる。
   */
  guestMode?: boolean
}

/**
 * entryカードを描画する。
 *
 * Input:
 * - `item`: entryの表示用データ（`orphaned` を含む）
 * - `onDeleted`: 削除成功時に呼び出すコールバック（一覧からの除去に使う）
 *
 * Output:
 * - 1件のentryカード JSX
 *
 * 例:
 * - 入力: `item.caption = "旅行の写真"`
 * - 出力: caption・作成日時・visual画像を持つカード
 */
const Component = ({ item, onDeleted, onSaved, guestMode = false }: Props) => {
  const translator = useT()
  const { t } = translator
  const { formatDateTime } = useFormat()
  const isOrphaned = item.orphaned === true
  // 行の中で開いている欄
  const [openPanel, setOpenPanel] = useState<"edit" | "delete" | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isResolvingDeleteScope, setIsResolvingDeleteScope] = useState(false)
  const [deleteScope, setDeleteScope] = useState<EntryDeleteScope>({
    kind: "unknown",
  })
  const [deleteError, setDeleteError] = useState<PlainMessageKey | null>(null)
  // 連打時、state 更新の再レンダーが反映される前に多重リクエストが走るのを防ぐ。
  const isDeletingRef = useRef(false)

  const createdAtText = formatDateTime(item.createdAt, {
    dateStyle: "medium",
    timeStyle: "short",
  })

  // ページ内リンクは entry 自身の AT URI から直接パスを組み立てる（常に相対パス）。
  // PostCard の「Entryを開く」リンクと同じ方針。ゲストモードのダミーEntryは
  // PDS上に実レコードを持たないため、模擬表示のページのパス
  // （`guestEntryPath`）を使う。
  // このページは `entries/[slug].astro` と同様ログイン不要の公開ページのため、
  // `?guest`は引き継がない。
  const parsedEntryUri = parseAtUri(item.uri)
  const entryPath = parsedEntryUri
    ? guestMode
      ? guestEntryPath(parsedEntryUri.rkey)
      : skyshareEntryPath(parsedEntryUri.repo, parsedEntryUri.rkey)
    : undefined

  /**
   * 削除を確定し、entry を削除する。
   *
   * Input:
   * - `deleteBskyPost`: true の場合、紐づく Bluesky 投稿も併せて削除する
   *   （orphaned entry には無関係のため未指定のまま呼ぶ）
   * - ゲスト表示では`deleteEntry`を呼ばず、成功時と同じ状態遷移のみ行う
   *
   * Output:
   * - なし（成功時は `onDeleted` を呼び、失敗時はエラー文言を表示する）
   */
  const confirmDelete = async (deleteBskyPost?: boolean) => {
    if (isDeletingRef.current) {
      return
    }
    isDeletingRef.current = true
    setIsDeleting(true)
    setDeleteError(null)

    try {
      if (guestMode) {
        deleteGuestEntry(item.sourceUri, deleteBskyPost === true)
      } else {
        const res = await deleteEntry(
          deleteBskyPost === undefined
            ? { uri: item.uri }
            : { uri: item.uri, deleteBskyPost },
        )
        if (res.status === 409) {
          setDeleteError("post.entry.deleteBlocked")
          setOpenPanel(null)
          return
        }
        if (res.status !== 200) {
          setDeleteError("post.entry.deleteFailed")
          return
        }
      }
      setOpenPanel(null)
      onDeleted?.(deleteBskyPost === true)
    } catch (err) {
      console.error("EntryCard: failed to delete entry", err)
      setDeleteError("post.entry.deleteFailed")
    } finally {
      isDeletingRef.current = false
      setIsDeleting(false)
    }
  }

  /**
   * 削除の確認を開く。
   *
   * 処理の趣旨:
   * - orphaned entry（元投稿が既に無い）は削除範囲の判定自体が無意味なため、
   *   すぐに開く。
   * - 非orphanedの場合のみ`resolveEntryDeleteScope`でsourceの削除範囲を判定してから
   *   開く（判定中は削除ボタンを無効化し、ローディング表示する）。
   *   ゲスト表示では通信せず`resolveGuestDeleteScope`で判定する。
   *
   * Output:
   * - なし（判定完了後、確認の欄が開く）
   */
  const openDeletePanel = async () => {
    if (isOrphaned) {
      setOpenPanel("delete")
      return
    }

    setIsResolvingDeleteScope(true)
    const scope = await (guestMode
      ? Promise.resolve(resolveGuestDeleteScope(item.sourceUri, translator))
      : resolveEntryDeleteScope(item.sourceUri))
    setIsResolvingDeleteScope(false)
    setDeleteScope(scope)
    setOpenPanel("delete")
  }

  const actionClass = `${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${styles.action}`

  return (
    <article
      className={`${ui["base-card"]} ${styles.card} ${isOrphaned ? ui["card-muted"] : ""}`}
    >
      <div className={styles.summary}>
        {item.visualUrl ? (
          <img
            className={styles.visual}
            src={item.visualUrl}
            alt=""
            loading="lazy"
            decoding="async"
          />
        ) : null}
        <div className={styles.text}>
          {item.caption ? (
            <p className={styles.caption}>
              <PostRichText text={item.caption} />
            </p>
          ) : (
            <p className={`${styles.caption} ${styles.empty}`}>
              {t("entry.card.noCaption")}
            </p>
          )}
          <p className={styles.meta}>
            {createdAtText}
            {isOrphaned ? (
              <span className={styles.badge}>
                {t("entry.card.sourceDeleted")}
              </span>
            ) : null}
          </p>
        </div>
      </div>

      {openPanel === "edit" ? (
        <EntryEditForm
          uri={item.uri}
          initialHeading={item.heading}
          initialCaption={item.caption}
          onClose={() => setOpenPanel(null)}
          onSaved={next => {
            onSaved?.(next)
            setOpenPanel(null)
          }}
        />
      ) : openPanel === "delete" ? (
        <EntryDeletePanel
          deleteScope={isOrphaned ? null : deleteScope}
          isDeleting={isDeleting}
          showSinglePost
          onDeleteLink={() =>
            void confirmDelete(isOrphaned ? undefined : false)
          }
          onDeletePost={() => void confirmDelete(true)}
          onCancel={() => setOpenPanel(null)}
        />
      ) : (
        <div className={styles.actions}>
          <button
            type="button"
            className={`${actionClass} ${ui["ghost-accent"]} ${ui["flush-start"]}`}
            disabled={guestMode}
            title={guestMode ? t("post.guestUnavailable") : undefined}
            onClick={() => setOpenPanel("edit")}
          >
            <img src={editIcon.src} width={18} height={18} alt="" />
            {t("common.edit")}
          </button>
          <button
            type="button"
            className={actionClass}
            disabled={isResolvingDeleteScope}
            onClick={() => {
              void openDeletePanel()
            }}
          >
            <img src={trashIcon.src} width={18} height={18} alt="" />
            {t("common.delete")}
          </button>
          {entryPath ? (
            <a
              className={`${actionClass} ${ui["flush-end"]} ${styles.open}`}
              href={entryPath}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t("post.card.openEntry")}
            >
              <img src={openIcon.src} width={18} height={18} alt="" />
              {t("entry.card.open")}
            </a>
          ) : null}
        </div>
      )}

      {deleteError ? (
        <p role="alert" className={styles.error}>
          {t(deleteError)}
        </p>
      ) : null}

      {isDeleting ? (
        <Loading overlay message={t("post.card.deletingEntry")} />
      ) : null}
      {isResolvingDeleteScope ? (
        <Loading overlay message={t("post.card.checkingDeletion")} />
      ) : null}
    </article>
  )
}

export default Component
