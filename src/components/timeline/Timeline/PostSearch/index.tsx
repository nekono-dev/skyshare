/**
 * 投稿一覧の見出しと検索欄、検索結果を表示する。検索のボタンを押すと、見出しの行が検索欄に入れ替わる。
 *
 * - 語があるあいだだけ結果を表示し、`onActiveChange` で呼び出し側に通常の一覧を隠させる。
 * - 検索欄を閉じると語を消して通常の一覧に戻す。読み終えた範囲は次の検索でも使う。
 */
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react"
import ComponentList from "@/components/common/list/ComponentList"
import InfiniteScrollSentinel from "@/components/common/list/InfiniteScrollSentinel"
import Dropdown from "@/components/common/select/Dropdown"
import { useFormat, useT } from "@/components/i18n/useTranslation"
import ThreadCard from "@/components/timeline/Timeline/ThreadCard"
import {
  readPostSearchRange,
  writePostSearchRange,
  type PostSearchRange,
} from "@/lib/settings/postSearchSettings"
import type { ThreadGroup, TimelineSkyshareEntry } from "@/lib/timeline/posts"
import {
  addSearchWords,
  splitCompletedWords,
  type SearchMode,
} from "@/lib/timeline/search/matchText"
import { SEARCH_STEP_POSTS } from "@/lib/timeline/search/readPosts"
import closeIcon from "@/images/close-muted.svg"
import searchMutedIcon from "@/images/search-muted.svg"
import searchIcon from "@/images/search.svg"
import ui from "@/styles/ui.module.css"
import { usePostSearch } from "./usePostSearch"
import styles from "./index.module.css"

type Props = {
  /** ゲスト表示の投稿。指定時は通信せず、この中から検索する */
  guestThreads: ThreadGroup[] | null
  /** 値が変わると、投稿を最初から読み直す */
  resetKey: number
  onActiveChange: (active: boolean) => void
  onPostDeleted: (predicate: (item: ThreadGroup) => boolean) => void
  onEntryChange: (postUri: string, entry: TimelineSkyshareEntry | null) => void
}

const textButton = `${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-accent"]}`
const iconButton = `${ui["base-button"]} ${ui["ghost-button"]} ${ui["nontext-button"]} ${ui["md-button"]}`

const PostSearch = ({
  guestThreads,
  resetKey,
  onActiveChange,
  onPostDeleted,
  onEntryChange,
}: Props) => {
  const { t, tn } = useT()
  const { formatDateTime } = useFormat()
  const openRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState("")
  const [words, setWords] = useState<string[]>([])
  const [mode, setMode] = useState<SearchMode>("any")
  // localStorage はサーバーにないため、SSR と同じ初期値で描画してから設定を読む。
  const [range, setRange] = useState<PostSearchRange>("recent")
  useEffect(() => {
    setRange(readPostSearchRange())
  }, [])

  const search = usePostSearch({ words, mode, range, guestThreads, resetKey })
  const { progress } = search
  const active = words.length > 0

  useEffect(() => {
    onActiveChange(active)
  }, [active, onActiveChange])

  const clear = () => {
    setWords([])
    setDraft("")
  }

  /** 検索をやめて見出しに戻す。焦点は、入れ替わりに出る検索のボタンへ移す */
  const close = () => {
    clear()
    setOpen(false)
    requestAnimationFrame(() => openRef.current?.focus({ preventScroll: true }))
  }

  /** 入力中の語も含めて、すべて確定する */
  const commitDraft = () => {
    if (draft.trim() !== "") setWords(prev => addSearchWords(prev, draft))
    setDraft("")
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    commitDraft()
  }

  /** 入力欄が空のときの削除キーで、最後の語を外す */
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Backspace" || draft !== "") return
    // 押し続けて文字を消したとき、勢いで確定済みの語まで外さない
    if (event.repeat || event.nativeEvent.isComposing) return
    setWords(prev => prev.slice(0, -1))
  }

  /** 空白で区切られた語をその場で確定し、入力中の語だけを入力欄に残す */
  const handleInput = (value: string, composing: boolean) => {
    // 日本語の変換中に入力欄を書き換えると、変換が途切れる
    const { completed, rest } = composing
      ? { completed: "", rest: value }
      : splitCompletedWords(value)
    if (completed.trim() !== "") {
      setWords(prev => addSearchWords(prev, completed))
    }
    setDraft(rest)
  }

  const changeRange = (value: string) => {
    const next: PostSearchRange = value === "all" ? "all" : "recent"
    setRange(next)
    writePostSearchRange(next)
  }

  const checked = progress.exhausted
    ? t("post.search.checkedAll")
    : progress.oldestCreatedAt
      ? t("post.search.checkedUntil", {
          date: formatDateTime(progress.oldestCreatedAt, {
            dateStyle: "medium",
          }),
          posts: progress.posts.length,
        })
      : ""
  const settled = !search.reading && !search.loadingCards
  const reachedEnd =
    settled &&
    progress.exhausted &&
    search.matchCount > 0 &&
    !search.hasMore &&
    !search.cardsFailed
  const showSentinel =
    !settled || search.hasMore || search.cardsFailed || reachedEnd
  const noMatch =
    settled &&
    search.matchCount === 0 &&
    !search.readFailed &&
    !search.cardsFailed

  return (
    <div className={styles["search"]}>
      {open ? (
        <div role="search" className={styles["panel"]}>
          <form className={styles["header"]} onSubmit={handleSubmit}>
            <label className={`${ui["base-input-box"]} ${styles["input-box"]}`}>
              <img src={searchMutedIcon.src} width={20} height={20} alt="" />
              <input
                className={`${ui["base-input-field"]} ${styles["input"]}`}
                type="text"
                enterKeyHint="search"
                autoComplete="off"
                autoFocus
                value={draft}
                aria-label={t("post.search.inputLabel")}
                placeholder={t(
                  active
                    ? "post.search.addPlaceholder"
                    : "post.search.placeholder",
                )}
                onChange={event =>
                  handleInput(
                    event.target.value,
                    (event.nativeEvent as InputEvent).isComposing === true,
                  )
                }
                onCompositionEnd={event =>
                  handleInput(event.currentTarget.value, false)
                }
                onKeyDown={handleKeyDown}
                onBlur={commitDraft}
              />
            </label>
            <button
              type="button"
              className={iconButton}
              aria-label={t("common.close")}
              onClick={close}
            >
              <img src={closeIcon.src} width={20} height={20} alt="" />
            </button>
          </form>

          {active ? (
            <ul className={styles["words"]}>
              {words.map(word => (
                <li key={word} className={styles["word-item"]}>
                  <button
                    type="button"
                    className={`${ui["base-button"]} ${styles["word"]}`}
                    aria-label={t("post.search.removeWord", { word })}
                    onClick={() =>
                      setWords(prev => prev.filter(w => w !== word))
                    }
                  >
                    <span className={styles["word-text"]}>{word}</span>
                    <span aria-hidden>×</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div className={styles["options"]}>
            <Dropdown
              value={mode}
              options={[
                { value: "any", label: t("post.search.modeAny") },
                { value: "all", label: t("post.search.modeAll") },
              ]}
              onChange={value => setMode(value === "all" ? "all" : "any")}
              ariaLabel={t("post.search.modeLabel")}
            />
            <Dropdown
              value={range}
              options={[
                {
                  value: "recent",
                  label: t("post.search.rangeRecent", {
                    count: SEARCH_STEP_POSTS,
                  }),
                },
                { value: "all", label: t("post.search.rangeAll") },
              ]}
              onChange={changeRange}
              ariaLabel={t("post.search.rangeLabel")}
            />
          </div>
        </div>
      ) : (
        <div className={styles["header"]}>
          <h2 className={styles["title"]}>{t("post.search.listTitle")}</h2>
          <button
            ref={openRef}
            type="button"
            className={iconButton}
            aria-label={t("post.search.open")}
            onClick={() => setOpen(true)}
          >
            <img src={searchIcon.src} width={22} height={22} alt="" />
          </button>
        </div>
      )}

      {active ? (
        <>
          <div className={styles["status"]}>
            <p role="status" className={styles["status-text"]}>
              {tn("post.search.matches", search.matchCount)}
              {checked ? ` ${checked}` : ""}
              {search.reading ? ` ${t("post.search.reading")}` : ""}
            </p>
            <button
              type="button"
              className={textButton}
              onClick={search.reading ? search.stop : clear}
            >
              {t(search.reading ? "post.search.stop" : "post.search.clear")}
            </button>
          </div>

          <ComponentList
            itemComponent={ThreadCard}
            getItemKey={group => group.rootPost.uri}
            getItemProps={group => ({
              group,
              guestMode: guestThreads !== null,
              highlightWords: words,
              expandForMatch: search.matchesInReplies(group),
              onPostDeleted: (predicate: (item: ThreadGroup) => boolean) => {
                search.removeThreads(predicate)
                onPostDeleted(predicate)
              },
              onEntryChange: (
                postUri: string,
                entry: TimelineSkyshareEntry | null,
              ) => {
                search.updateEntry(postUri, entry)
                onEntryChange(postUri, entry)
              },
            })}
            className={styles["results"]}
            items={search.results}
          />

          {noMatch ? (
            <p className={styles["message"]}>
              {t(
                progress.exhausted
                  ? "post.search.noneInAll"
                  : "post.search.noneInRange",
              )}
            </p>
          ) : null}

          {search.readFailed ? (
            <div role="alert" className={styles["message"]}>
              <p>{t("post.search.readFailed")}</p>
              <button
                type="button"
                className={textButton}
                onClick={search.retryRead}
              >
                {t("common.listRetry")}
              </button>
            </div>
          ) : null}

          {search.waitingForReadAll ? (
            <div className={styles["more"]}>
              <button
                type="button"
                className={textButton}
                onClick={search.readAll}
              >
                {t("post.search.readAll")}
              </button>
            </div>
          ) : null}

          {showSentinel ? (
            <InfiniteScrollSentinel
              hasMore={!reachedEnd}
              loadingMore={search.loadingCards || search.reading}
              onLoadMore={search.loadMore}
              error={
                search.cardsFailed ? t("post.timeline.loadFailed") : undefined
              }
              onRetry={search.retryCards}
              showEndMessage={reachedEnd}
              endText={t("common.listEnd")}
            />
          ) : (
            // sentinel が無いときも、末尾の文言やボタンがフッターと投稿ボタンに隠れないようにする
            <div className={ui["list-end-spacing"]} />
          )}
        </>
      ) : null}
    </div>
  )
}

export default PostSearch
