/**
 * 投稿一覧、投稿フォーム、投稿ランチャーをまとめる。
 * localStorage の設定はマウント後に読むため、SSR と初回クライアント描画の差による hydration mismatch を避ける。
 */

import ErrorBoundary from "@/components/common/section/ErrorBoundary"
import { useT } from "@/components/i18n/useTranslation"
import { useCallback, useEffect, useRef, useState } from "react"
import { getEntries } from "@/client/openapi/client"
import ComponentList from "@/components/common/list/ComponentList"
import type {
  CursorPageFetchInput,
  CursorPageFetchResult,
} from "@/components/common/list/ComponentList"
import { useInfiniteScrollController } from "@/components/common/list/ComponentList"
import {
  patchListCache,
  type CachedList,
} from "@/components/common/list/ComponentList/listCache"
import PullToRefresh from "@/components/common/list/PullToRefresh"
import { insertEntry } from "@/lib/timeline/entryOrder"
import InfiniteScrollSentinel from "@/components/common/list/InfiniteScrollSentinel"
import ThreadCard from "@/components/timeline/Timeline/ThreadCard"
import {
  MovableContent,
  MovableSlot,
  useMovableHost,
} from "@/components/common/section/MovableContent"
import ThreadComposer, {
  type ThreadComposerHandle,
} from "@/components/composer/ThreadComposer"
import IntentShareDialog from "@/components/share/IntentShareDialog"
import { useNewPostShare } from "@/components/timeline/Timeline/useNewPostShare"
import PostSearch from "@/components/timeline/Timeline/PostSearch"
import { replaceThreadEntry } from "@/components/timeline/Timeline/PostSearch/usePostSearch"
import PostLauncher from "@/components/composer/PostLauncher"
import SurveyGate from "@/components/timeline/Timeline/SurveyGate"
import {
  getActiveAccountInfo,
  getSessionOnce,
  isSessionKnownUnauthenticated,
} from "@/lib/session/activeAccountSession"
import { countHashtagUsage } from "@/lib/atproto/richtext"
import { getGuestThreads } from "@/lib/guest"
import type { ThreadGroup, TimelineSkyshareEntry } from "@/lib/timeline/posts"
import { isGuestModeRequested } from "@/lib/guestMode"
import {
  readHashtagHistory,
  seedHashtagHistoryFromRankedTags,
} from "@/lib/settings/hashtagHistorySettings"
import { readPinnedFormDisabledSetting } from "@/lib/settings/shareSettings"
import { readTimelineHiddenSetting } from "@/lib/settings/timelineSettings"
import styles from "./index.module.css"

type Props = {
  avatarUrl?: string | null
}

/**
 * 投稿一覧を読み込み、再取得を管理する。
 *
 * Input:
 * - `avatarUrl`: 投稿フォーム内の表示用アバター
 *
 * Output:
 * - 投稿ランチャーと一覧表示を含む UI
 */
const Component = ({ avatarUrl }: Props) => {
  const translator = useT()
  const { t } = translator
  // fetchPage の依存配列を空に保ち、言語変更による再生成・再取得で一覧とスクロール位置を失わない。
  const translatorRef = useRef(translator)
  translatorRef.current = translator
  // 投稿した回数。検索を閉じて、新しい投稿の載る一覧に戻すのに使う
  const [postedCount, setPostedCount] = useState(0)
  // 未認証かつ URL に ?guest がある場合だけ、ダミー投稿を表示する。
  const [guestMode, setGuestMode] = useState(false)
  const [searchActive, setSearchActive] = useState(false)
  // 検索で隠した一覧の動画が、見えないまま再生され続けないようにする
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!searchActive) return
    listRef.current?.querySelectorAll("video").forEach(video => video.pause())
  }, [searchActive])
  // カードは Entry の状態を最初の 1 回だけ読むため、Entry が変わったら key を変えて作り直す。
  // カード自身の操作で変わったときは、開いている共有先が閉じないよう、前の key をここに残して使い続ける
  const heldKeysRef = useRef(new Map<string, string>())
  // localStorage はサーバーにないため、SSR と同じ初期値で描画してから設定を読む。
  const [pinnedFormDisabled, setPinnedFormDisabled] = useState(false)
  useEffect(() => {
    setPinnedFormDisabled(readPinnedFormDisabledSetting(false))
  }, [])
  // 設定の読み込み前は一覧取得を止め、非表示設定で不要な API 呼び出しを起こさない。
  const [timelineHidden, setTimelineHidden] = useState<boolean | null>(null)
  useEffect(() => {
    setTimelineHidden(readTimelineHiddenSetting(false))
  }, [])
  // 一覧を隠す場合は投稿フォームを常に固定表示する。
  const showPinnedForm = !pinnedFormDisabled || timelineHidden === true
  // 投稿フォームは 1 つだけ動かし、固定表示の場所と新規投稿の画面の間で移す（書きかけの内容を共有するため）。
  const [launcherOpen, setLauncherOpen] = useState(false)
  const composerHost = useMovableHost()
  const [pinnedArea, setPinnedArea] = useState<HTMLElement | null>(null)
  const composerRef = useRef<ThreadComposerHandle>(null)
  const [resolvedAvatarUrl, setResolvedAvatarUrl] = useState<string | null>(
    avatarUrl ?? null,
  )
  // アカウント別のハッシュタグ履歴を扱うため、セッション解決までは未設定にする。
  const [resolvedDid, setResolvedDid] = useState<string | null>(null)

  useEffect(() => {
    setResolvedAvatarUrl(avatarUrl ?? null)
  }, [avatarUrl])

  // 一覧取得を待たずにアバターを得るため、共有セッション取得を使い getSession の重複取得を避ける。
  useEffect(() => {
    let cancelled = false

    const loadAvatarFromSession = async () => {
      try {
        const { avatarUrl: activeAvatarUrl, did } = await getActiveAccountInfo()
        if (cancelled) return
        if (activeAvatarUrl) {
          setResolvedAvatarUrl(activeAvatarUrl)
        }
        if (did) {
          setResolvedDid(did)
        }
      } catch (err) {
        console.error("Timeline: failed to load session for avatar", err)
      }
    }

    void loadAvatarFromSession()

    return () => {
      cancelled = true
    }
  }, [])

  // 一覧を取得しない設定でも未認証を判定し、?guest ならデモ表示、それ以外はログインへ移動する。
  useEffect(() => {
    if (timelineHidden !== true) return
    let cancelled = false

    const checkSession = async () => {
      try {
        const res = await getSessionOnce()
        if (cancelled || res.status !== 401) return
        if (isGuestModeRequested()) {
          setGuestMode(true)
          return
        }
        window.location.href = "/login/"
      } catch (err) {
        console.error("Timeline: failed to check session", err)
      }
    }

    void checkSession()
    return () => {
      cancelled = true
    }
  }, [timelineHidden])

  /**
   * 指定 cursor のページを取得して ComponentList に返す。
   *
   * Input:
   * - `input.cursor`: 取得対象ページの cursor（先頭ページは未指定）
   * - `input.limit`: 取得件数
   *
   * Output:
   * - `items`: 表示対象の投稿一覧
   * - `nextCursor`: 次ページ取得用 cursor
   * - `error`: 失敗時メッセージ
   *
   * 例:
   * - 入力: `{ limit: 20 }`
   * - 出力: `{ items: [...], nextCursor: "..." }`
   */
  const fetchPage = useCallback(
    async ({
      cursor,
      limit,
    }: CursorPageFetchInput): Promise<CursorPageFetchResult<ThreadGroup>> => {
      try {
        // 未認証が確定済みなら、ゲスト表示のために 401 になる一覧 API を再度呼ばない。
        if (isGuestModeRequested() && isSessionKnownUnauthenticated()) {
          setGuestMode(true)
          return {
            items: getGuestThreads(translatorRef.current),
            temporary: true,
          }
        }

        const params = cursor ? { limit, cursor } : { limit }
        const res = await getEntries(params)

        if (res.status === 200) {
          const threads = res.data.threads ?? []

          // セッションにアバターがない場合は投稿データから補う。
          const nextAvatarUrl = threads
            .flatMap(thread => [thread.rootPost, ...thread.replies])
            .find(
              post =>
                typeof post.author?.avatar === "string" &&
                post.author.avatar !== "",
            )?.author.avatar
          if (nextAvatarUrl) {
            setResolvedAvatarUrl(nextAvatarUrl)
          }

          return {
            items: threads,
            nextCursor: res.data.cursor,
          }
        }

        if (res.status === 401) {
          if (isGuestModeRequested()) {
            setGuestMode(true)
            return {
              items: getGuestThreads(translatorRef.current),
              temporary: true,
            }
          }
          if (typeof window !== "undefined") {
            window.location.href = "/login/"
          }
          return {
            items: [],
            error: translatorRef.current.t("error.unauthorized"),
          }
        }

        return {
          items: [],
          error: translatorRef.current.t("post.timeline.loadFailed"),
        }
      } catch (err) {
        console.error("Timeline: failed to load posts", err)
        return {
          items: [],
          error: translatorRef.current.t("post.timeline.loadFailed"),
        }
      }
    },
    [],
  )

  // ダミーデータの文言は表示言語に依存するため、言語変更時に差し替える。
  const guestReloadKey = guestMode ? translator.locale : ""

  const infiniteController = useInfiniteScrollController<ThreadGroup>({
    infiniteScrollPagination: {
      fetchPage,
      getKey: group => group.rootPost.uri,
      cacheKey: "timeline",
      reloadKey: guestReloadKey,
      enabled: timelineHidden === false,
      loadingText: t("common.loading"),
      emptyText: t("post.timeline.initializing"),
    },
  })

  const items = infiniteController.items
  const loading = infiniteController.loading
  const error = infiniteController.error
  const empty = infiniteController.empty
  const message = infiniteController.message
  const removeItem = infiniteController.removeItem
  const updateItem = infiniteController.updateItem

  /** 投稿できたら新規投稿の画面を閉じ、新しい投稿を一覧の上に加える */
  const handlePosted = () => {
    setLauncherOpen(false)
    setPostedCount(count => count + 1)
    infiniteController.refresh()
  }

  const newPostShare = useNewPostShare({
    items,
    loading: loading || infiniteController.refreshing,
    isListVisible: timelineHidden === false && !searchActive,
  })

  const updateEntry = (postUri: string, entry: TimelineSkyshareEntry | null) =>
    updateItem(
      () => true,
      group => replaceThreadEntry(group, postUri, entry),
    )

  const cardKeyOf = ({ rootPost }: ThreadGroup) =>
    heldKeysRef.current.get(rootPost.uri) ??
    `${rootPost.uri} ${rootPost.skyshareEntry?.uri ?? ""}`

  /** 作成・削除した Entry を、覚えている Entry 一覧にも反映する */
  const syncEntryList = (
    postUri: string,
    entry: TimelineSkyshareEntry | null,
  ) =>
    patchListCache(
      "entries",
      ({ items: entries, cursor }: CachedList<TimelineSkyshareEntry>) =>
        entry
          ? insertEntry(entries, entry, Boolean(cursor))
          : entries.filter(({ sourceUri }) => sourceUri !== postUri),
    )

  /** 一覧のカードで Entry を作成・削除したとき */
  const handleCardEntryChange = (
    group: ThreadGroup,
    postUri: string,
    entry: TimelineSkyshareEntry | null,
  ) => {
    heldKeysRef.current.set(group.rootPost.uri, cardKeyOf(group))
    updateEntry(postUri, entry)
    syncEntryList(postUri, entry)
  }

  /** 検索結果で Entry を作成・削除したとき、隠している一覧の同じ投稿にも反映する。 */
  const handleSearchEntryChange = (
    postUri: string,
    entry: TimelineSkyshareEntry | null,
  ) => {
    heldKeysRef.current.clear()
    updateEntry(postUri, entry)
    syncEntryList(postUri, entry)
  }

  // 履歴がある場合は高コストの投稿集計を省き、アカウント ID が解決するまで seed を待つ。
  const hashtagSeedRef = useRef(false)
  useEffect(() => {
    if (hashtagSeedRef.current) return
    if (loading || items.length === 0 || !resolvedDid) return
    hashtagSeedRef.current = true

    if (readHashtagHistory(resolvedDid).length > 0) return

    const ranked = countHashtagUsage(
      items
        .flatMap(thread => [thread.rootPost, ...thread.replies])
        .map(post => post.text),
    )
    seedHashtagHistoryFromRankedTags(
      ranked.map(r => r.tag),
      resolvedDid,
    )
  }, [items, loading, resolvedDid])

  const composer = (
    <ErrorBoundary>
      <ThreadComposer
        ref={composerRef}
        variant={launcherOpen ? "dialog" : "page"}
        avatarUrl={resolvedAvatarUrl}
        accountDid={resolvedDid}
        onClose={() => setLauncherOpen(false)}
        onPosted={handlePosted}
        onShareRequest={newPostShare.requestShare}
        guestMode={guestMode}
        autoFocus={launcherOpen}
        keepOnClose={showPinnedForm}
      />
    </ErrorBoundary>
  )

  return (
    <section>
      {/* 新規投稿の丸いボタンは、フォームやアンケートのボタンに重なる間だけ隠す */}
      <div ref={setPinnedArea}>
        {showPinnedForm && (
          <MovableSlot
            host={composerHost}
            active={!launcherOpen}
            serverContent={composer}
          />
        )}
        {!guestMode && <SurveyGate />}
      </div>
      {timelineHidden !== true && (
        <PostLauncher
          open={launcherOpen}
          onOpen={() => setLauncherOpen(true)}
          onRequestClose={() => composerRef.current?.requestClose()}
          avoid={pinnedArea}
        >
          <MovableSlot host={composerHost} />
        </PostLauncher>
      )}
      {/* 投稿に成功すると新規投稿の画面が閉じるため、フォームの外に置く */}
      <IntentShareDialog
        request={newPostShare.dialogRequest}
        keepOpenOnSelect
        onClose={newPostShare.closeDialog}
      />
      {/* 入力欄の高さを正しく測れるよう、置き場所（MovableSlot）より後ろに置く */}
      {(showPinnedForm || launcherOpen) && (
        <MovableContent host={composerHost}>{composer}</MovableContent>
      )}

      {timelineHidden !== true && (
        <>
          <PostSearch
            guestThreads={guestMode ? items : null}
            resetKey={postedCount}
            onActiveChange={setSearchActive}
            onPostDeleted={removeItem}
            onEntryChange={handleSearchEntryChange}
          />
          {/* 検索後に読み込み済みの一覧へ戻れるよう、破棄せずに隠す */}
          <div ref={listRef} hidden={searchActive}>
            <PullToRefresh
              onRefresh={infiniteController.refresh}
              refreshing={infiniteController.refreshing}
              error={infiniteController.refreshError}
              disabled={searchActive || loading}
            />
            {loading || error || empty ? (
              <p
                className={
                  error ? styles["error-state"] : styles["empty-state"]
                }
              >
                {message}
              </p>
            ) : (
              <ComponentList
                itemComponent={ThreadCard}
                getItemKey={cardKeyOf}
                getItemProps={group => ({
                  group,
                  onPostDeleted: removeItem,
                  guestMode,
                  onEntryChange: (
                    postUri: string,
                    entry: TimelineSkyshareEntry | null,
                  ) => handleCardEntryChange(group, postUri, entry),
                  shareRequest:
                    newPostShare.inList?.postUri === group.rootPost.uri
                      ? newPostShare.inList.request
                      : undefined,
                  onShareClosed: newPostShare.closeInList,
                })}
                className={styles["timeline-list"]}
                items={items}
              />
            )}

            <InfiniteScrollSentinel
              hasMore={infiniteController.hasMore}
              loadingMore={infiniteController.loadingMore}
              onLoadMore={infiniteController.loadMore}
              error={infiniteController.loadMoreError}
              onRetry={infiniteController.retryLoadMore}
              showEndMessage={!error && !empty}
              endText={t("common.listEnd")}
              ariaLabel={t("post.timeline.infiniteAria")}
            />
          </div>
        </>
      )}
    </section>
  )
}

export default Component
