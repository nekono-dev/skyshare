/**
 * Bluesky 投稿と Entry の visual、共有・Entry 操作をカードに表示する。
 * 「共有」を押すと、同じ行が共有先のボタンに入れ替わる。削除などは「…」のメニューに入れる。
 * Entry visual は OGP 比率（1200×630）で全体を表示し、拡大操作の対象にしない。
 * 共有後の X のリンクカードと同じく、左下に Entry の題名を重ねる。
 */

import { useT } from "@/components/i18n/useTranslation"
import { useEffect, useRef, useState } from "react"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"
import type { TimelinePost, TimelineSkyshareEntry } from "@/lib/timeline/posts"
import {
  useSkyshareEntryStatus,
  type SkyshareEntryDisplayState,
} from "@/components/timeline/Timeline/ThreadCard/PostCard/useSkyshareEntryStatus"
import { useWebShareCrosspost } from "./useWebShareCrosspost"
import { skyshareEntryPath } from "@/lib/entry/url"
import { parseAtUri } from "@/lib/atproto/atUri"
import Loading from "@/components/common/Loading"
import MenuButton from "@/components/common/dialog/MenuButton"
import ShareButtons from "@/components/share/ShareButtons"
import type { IntentShareRequest } from "@/components/share/IntentShareDialog"
import EntryDeletePanel from "@/components/entry/EntryDeletePanel"
import { guestEntryPath } from "@/lib/guest"
import openIcon from "@/images/open.svg"
import shareIcon from "@/images/share.svg"
import PostBody from "@/components/timeline/PostBody"
import { TARGET_WIDTH, TARGET_HEIGHT } from "@/lib/image/postImageProcessing"
import type { SourceImage } from "@/lib/entry/entry"
import { resolveShareBody } from "@/lib/share/shareBody"
import { readEffectiveLinkCardPriority } from "@/lib/settings/shareSettings"

type PostCardProps = {
  item: TimelinePost
  /**
   * Bluesky 投稿の削除成功後に呼び出す。呼び出し元はページング単位のスレッド全体を一覧から除く。
   */
  onPostDeleted?: () => void
  /**
   * ログイン不要のデモ表示。Entry の作成・削除はアプリ内で模擬し、通信しない。
   * X 共有と Web Share は atproto 認証を使わず、Entry リンクはサンプルページを開く。
   */
  guestMode?: boolean
  /**
   * 事後 Entry 作成ボタンの表示制御。
   * - `undefined`（既定）: 単独投稿と同じ、投稿自身の適格性のみで判定する。
   * - `true`: スレッドのルート投稿として明示的にボタンを表示する
   *   （`entryVisualSourcePost`がある場合はそちらの画像を使う）。
   * - `false`: スレッドのルート投稿のうち、ルート自身にも代わりの画像取得元にも
   *   画像が無い場合に、ボタンを抑制する。
   */
  postCreateEntryButton?: boolean
  /**
   * 下部ツールバーを表示しないか。操作はスレッドの起点に集約するため、ThreadCard が返信カードに指定する。
   */
  hideToolbar?: boolean
  /**
   * 事後 Entry の visual（カバー画像）を item の代わりに取得する投稿。
   * `ThreadCard`がスレッドのルート投稿向けに、ルート自身が画像を持たない場合の
   * 代わりの画像取得元（ルートに最も近い画像付き投稿）を渡す。未指定時は`item`
   * 自身が対象になる。
   */
  entryVisualSourcePost?: TimelinePost
  /**
   * 作成する Entry の source にする投稿。
   * `ThreadCard`がルート投稿のカードに、スレッドのルート投稿を渡す。
   * 未指定時は`item`自身が`source`になる。
   */
  entrySourcePost?: TimelinePost
  /**
   * カードの中身のコントラストを下げるか。
   * - `undefined`（既定）: 投稿自身がEntryを持たず作成対象にも該当しない（`display.kind === "ineligible"`）ときに下げる。
   * - `true`/`false`: 呼び出し側の判定に従う。`ThreadCard`がスレッドの返信のカードに、
   *   グループ全体が作成対象外か（どの投稿も画像・動画・entryを持たないか）を渡す。
   */
  muted?: boolean
  /** 本文中で強調する語（検索結果の表示用） */
  highlightWords?: string[]
  /** Entry の作成・削除の成功後に、投稿の uri と新しい Entry（削除時は null）を渡して呼ぶ */
  onEntryChange?: (postUri: string, entry: TimelineSkyshareEntry | null) => void
  /** 投稿した直後の共有内容。渡すと、共有先を開いて画面の中へ送る */
  shareRequest?: IntentShareRequest
  /** 共有先を閉じたとき */
  onShareClosed?: () => void
}

/**
 * 投稿カードを描画する。
 *
 * Input:
 * - `item`: 正規化済みの投稿一覧データ
 *
 * Output:
 * - 1件の投稿カード JSX
 *
 * 例:
 * - 入力: `item.text = "hello"`
 * - 出力: 投稿本文と作者情報を持つカード
 */
const Component = ({
  item,
  onPostDeleted,
  guestMode = false,
  postCreateEntryButton,
  hideToolbar = false,
  entryVisualSourcePost,
  entrySourcePost,
  muted,
  highlightWords,
  onEntryChange,
  shareRequest,
  onShareClosed,
}: PostCardProps) => {
  const { t } = useT()
  // 下の行を、共有先のボタンに入れ替えているか
  const [isShareOpen, setIsShareOpen] = useState(false)
  const shareButtonRef = useRef<HTMLButtonElement>(null)
  const footerRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!shareRequest) return
    setIsShareOpen(true)
    footerRef.current?.scrollIntoView({ block: "nearest" })
  }, [shareRequest])

  const {
    display,
    createError,
    deleteError,
    isDeleteOpen,
    isResolvingDeleteScope,
    deleteScope,
    createEntryFromPost,
    requestDeleteEntry,
    cancelDeleteEntry,
    confirmDeleteEntry,
  } = useSkyshareEntryStatus(item, {
    onCreated: () => setIsShareOpen(true),
    onPostDeleted,
    onEntryChange: entry => onEntryChange?.(item.uri, entry),
    visualSourcePost: entryVisualSourcePost,
    sourcePost: entrySourcePost,
    guestMode,
  })

  const activeEntry =
    display.kind === "entry" || display.kind === "deleting"
      ? display.entry
      : null
  const entryWebUrl = activeEntry?.webUrl

  const {
    isSupported: isWebShareSupported,
    isSharing: isWebSharing,
    shareError,
    shareViaWebApi,
  } = useWebShareCrosspost(item, entryWebUrl ?? null, guestMode)

  // ページ内リンクは相対パスにし、X 共有には本番ドメインの絶対 URL を渡す。
  // ゲスト用 Entry は実レコードを持たないため、模擬表示のページを開く。
  const parsedEntryUri = activeEntry ? parseAtUri(activeEntry.uri) : undefined
  const entryPath = parsedEntryUri
    ? guestMode
      ? guestEntryPath(parsedEntryUri.rkey)
      : skyshareEntryPath(parsedEntryUri.repo, parsedEntryUri.rkey)
    : undefined
  // visual は OGP 比率（1200×630）で生成されるため、全体を表示してクロップしない。
  const entryVisualImages: SourceImage[] | undefined = activeEntry?.visualUrl
    ? [
        {
          url: activeEntry.visualUrl,
          alt: "",
          cid: activeEntry.visualUrl,
          aspectRatio: { width: TARGET_WIDTH, height: TARGET_HEIGHT },
        },
      ]
    : undefined
  // Entry visual があれば動画のサムネイルや利用不可表示より優先する。
  const showEntryVisual = entryVisualImages !== undefined
  const video = showEntryVisual ? undefined : item.video
  const unsupportedVideo = showEntryVisual ? undefined : item.unsupportedVideo
  const hasVideoDisplay = !!video || !!unsupportedVideo
  const galleryImages = hasVideoDisplay
    ? []
    : (entryVisualImages ?? item.images)
  const imagesInteractive = entryVisualImages === undefined
  // カードのグレーアウト判定は、作成ボタンだけを抑制する postCreateEntryButton と独立している。
  // 共有先を開いている間は、ボタンが押せないように見えないよう、下げない。
  // リンクカードのある投稿も、カードの画像が薄れて見えないよう、下げない。
  const isMuted =
    !isShareOpen && !item.linkCard && (muted ?? display.kind === "ineligible")

  // false は操作ボタンだけを隠し、カード自体の適格性表示は変えない。
  const actionsDisplay: SkyshareEntryDisplayState =
    postCreateEntryButton === false && display.kind === "creatable"
      ? { kind: "ineligible" }
      : display

  /** 共有文の本文とリンクカードの URL。リンクカードだけの投稿でも、URL が共有文に入る */
  const sharedBody = () => {
    const { text, linkCardUrl } = resolveShareBody({
      text: item.text,
      facets: item.facets ?? [],
      entryUrl: entryWebUrl ?? null,
      linkCardUrl: item.linkCard?.uri ?? "",
      preferSkyshareLinkCard: readEffectiveLinkCardPriority(),
    })
    return { postText: text, linkCardUrl }
  }

  const actionClass = `${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-accent"]} ${styles.action}`

  return (
    <article
      className={`${ui["base-card"]} ${styles.card} ${isMuted ? ui["card-muted"] : ""}`}
    >
      <PostBody
        author={item.author}
        createdAt={item.indexedAt}
        text={item.text}
        facets={item.facets}
        highlightWords={highlightWords}
        images={galleryImages}
        video={video}
        unsupportedVideo={unsupportedVideo}
        videoFallbackUrl={guestMode ? undefined : item.url}
        imagesInteractive={imagesInteractive}
        linkCard={showEntryVisual ? undefined : item.linkCard}
        linkCardOverlay
        imageOverlayTitle={showEntryVisual ? activeEntry?.heading : undefined}
        headerAction={
          hideToolbar ? undefined : (
            <MenuButton
              ariaLabel={t("post.card.menu")}
              items={[
                {
                  key: "bluesky",
                  label: t("post.card.openBluesky"),
                  href: item.url,
                  disabled: guestMode,
                  title: guestMode ? t("post.guestUnavailable") : undefined,
                },
                ...(activeEntry
                  ? [
                      {
                        key: "delete",
                        label: t("post.entryActions.deletePost"),
                        danger: true,
                        disabled:
                          isResolvingDeleteScope || display.kind === "deleting",
                        onSelect: requestDeleteEntry,
                      },
                    ]
                  : []),
              ]}
            />
          )
        }
      />

      {hideToolbar ? null : (
        <footer ref={footerRef} className={styles.footer}>
          {isDeleteOpen ? (
            <EntryDeletePanel
              deleteScope={deleteScope}
              onDeleteLink={() => confirmDeleteEntry(false)}
              onDeletePost={() => confirmDeleteEntry(true)}
              onCancel={cancelDeleteEntry}
            />
          ) : isShareOpen ? (
            <ShareButtons
              getRequest={() =>
                shareRequest ?? {
                  ...sharedBody(),
                  entryUrl: entryWebUrl ?? null,
                }
              }
              onOpenMenu={isWebShareSupported ? shareViaWebApi : null}
              isMenuBusy={isWebSharing}
              onClose={() => {
                setIsShareOpen(false)
                onShareClosed?.()
                requestAnimationFrame(() =>
                  shareButtonRef.current?.focus({ preventScroll: true }),
                )
              }}
            />
          ) : (
            <div className={styles.actions}>
              <button
                ref={shareButtonRef}
                type="button"
                className={`${actionClass} ${ui["flush-start"]}`}
                disabled={display.kind === "creating"}
                onClick={() => setIsShareOpen(true)}
              >
                <img src={shareIcon.src} width={20} height={20} alt="" />
                {t("post.card.share")}
              </button>
              {entryPath ? (
                <a
                  className={`${actionClass} ${ui["flush-end"]}`}
                  href={entryPath}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <img src={openIcon.src} width={18} height={18} alt="" />
                  {t("post.card.openEntry")}
                </a>
              ) : actionsDisplay.kind === "creatable" ||
                actionsDisplay.kind === "creating" ? (
                <button
                  type="button"
                  className={`${actionClass} ${ui["flush-end"]}`}
                  disabled={
                    isResolvingDeleteScope || display.kind === "creating"
                  }
                  onClick={createEntryFromPost}
                >
                  ＋{" "}
                  {t(
                    display.kind === "creating"
                      ? "post.entryActions.creating"
                      : "post.entryActions.create",
                  )}
                </button>
              ) : null}
            </div>
          )}
          {[createError, deleteError, shareError].map(
            error =>
              error && (
                <p key={error} role="alert" className={styles.error}>
                  {t(error)}
                </p>
              ),
          )}
        </footer>
      )}

      {display.kind === "creating" ? (
        <Loading overlay message={t("post.card.creatingEntry")} />
      ) : null}

      {display.kind === "deleting" ? (
        <Loading overlay message={t("post.card.deletingEntry")} />
      ) : null}

      {isResolvingDeleteScope ? (
        <Loading overlay message={t("post.card.checkingDeletion")} />
      ) : null}

      {isWebSharing && !entryWebUrl && item.images.length > 0 ? (
        <Loading overlay message={t("post.card.loadingImages")} />
      ) : null}
    </article>
  )
}

export default Component
