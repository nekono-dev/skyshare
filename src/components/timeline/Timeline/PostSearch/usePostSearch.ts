/**
 * 投稿検索の読み込み・照合・カードの取得を管理する。
 *
 * - 本文は目標の件数まで読み進め、語や条件を変えても読み終えた範囲は読み直さない。
 * - カードは一致したスレッドの分だけ、表示が必要になってから取得する。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { getEntries } from "@/client/openapi/client"
import { parseAtUri } from "@/lib/atproto/atUri"
import { resolvePdsUrl } from "@/lib/oauth/discovery"
import { getActiveAccountInfo } from "@/lib/session/activeAccountSession"
import type { PostSearchRange } from "@/lib/settings/postSearchSettings"
import type { ThreadGroup, TimelineSkyshareEntry } from "@/lib/timeline/posts"
import {
    matchesWords,
    normalizeForSearch,
    type SearchMode,
} from "@/lib/timeline/search/matchText"
import {
    EMPTY_PROGRESS,
    READ_ALL,
    isGoalReached,
    nextGoal,
    readNextPosts,
    type ReadGoal,
    type ReadProgress,
} from "@/lib/timeline/search/readPosts"

/** 1回に取得するカードの数（`GET /v2/entries` の `rkeys` の上限と同じ） */
const CARD_BATCH_SIZE = 25

type Input = {
    words: string[]
    mode: SearchMode
    range: PostSearchRange
    /** ゲスト表示の投稿。指定時は通信せず、この中から検索する */
    guestThreads: ThreadGroup[] | null
    /** 値が変わると、読み終えた範囲を捨てて最初から読み直す */
    resetKey: number
}

export type PostSearchState = {
    results: ThreadGroup[]
    /** 一致したスレッドの数（カードが未取得のものを含む） */
    matchCount: number
    progress: ReadProgress
    reading: boolean
    readFailed: boolean
    loadingCards: boolean
    cardsFailed: boolean
    hasMoreCards: boolean
    showMoreCards: () => void
    readMore: () => void
    readAll: () => void
    stop: () => void
    retryRead: () => void
    retryCards: () => void
    /** 一致する投稿がスレッドの返信に含まれるか */
    matchesInReplies: (group: ThreadGroup) => boolean
    removeThreads: (predicate: (group: ThreadGroup) => boolean) => void
    updateEntry: (postUri: string, entry: TimelineSkyshareEntry | null) => void
}

const initialGoal = (range: PostSearchRange): ReadGoal =>
    range === "all" ? READ_ALL : nextGoal(EMPTY_PROGRESS)

const rootRkeyOf = (group: ThreadGroup): string =>
    parseAtUri(group.rootPost.uri)?.rkey ?? group.rootPost.uri

/** スレッド内の該当する投稿の Entry を差し替える。該当が無ければ同じ参照を返す。 */
export const replaceThreadEntry = (
    group: ThreadGroup,
    postUri: string,
    entry: TimelineSkyshareEntry | null,
): ThreadGroup => {
    const posts = [group.rootPost, ...group.replies]
    if (!posts.some(post => post.uri === postUri)) return group
    const [rootPost, ...replies] = posts.map(post =>
        post.uri === postUri
            ? { ...post, skyshareEntry: entry ?? undefined }
            : post,
    )
    return { rootPost, replies }
}

export const usePostSearch = ({
    words,
    mode,
    range,
    guestThreads,
    resetKey,
}: Input): PostSearchState => {
    const active = words.length > 0
    const [progress, setProgress] = useState(EMPTY_PROGRESS)
    const [goal, setGoal] = useState(() => initialGoal(range))
    const [readFailed, setReadFailed] = useState(false)
    // null は、一覧に出ないスレッド（分岐・削除済みなど）と分かったもの
    const [cards, setCards] = useState<Map<string, ThreadGroup | null>>(
        () => new Map(),
    )
    const [visibleCount, setVisibleCount] = useState(CARD_BATCH_SIZE)
    const [loadingCards, setLoadingCards] = useState(false)
    const [cardsFailed, setCardsFailed] = useState(false)
    const sourceRef = useRef<{ pdsUrl: string; did: string } | null>(null)
    // リセット前に始めた取得の結果を捨てるための世代番号
    const generationRef = useRef(0)

    useEffect(() => {
        setGoal(initialGoal(range))
    }, [range])

    const previousResetKey = useRef(resetKey)
    useEffect(() => {
        if (previousResetKey.current === resetKey) return
        previousResetKey.current = resetKey
        generationRef.current += 1
        setProgress(EMPTY_PROGRESS)
        setGoal(initialGoal(range))
        setReadFailed(false)
        setCards(new Map())
        setLoadingCards(false)
        setCardsFailed(false)
    }, [resetKey, range])

    const reading =
        active && !guestThreads && !readFailed && !isGoalReached(progress, goal)

    // 1ページ読むたびに progress が変わり、目標に達するまでこの処理が続く。
    useEffect(() => {
        if (!reading) return
        const controller = new AbortController()
        void (async () => {
            try {
                if (!sourceRef.current) {
                    const { did } = await getActiveAccountInfo()
                    const pdsUrl = did ? await resolvePdsUrl(did) : null
                    if (!did || !pdsUrl) throw new Error("PDS not resolved")
                    sourceRef.current = { pdsUrl, did }
                }
                const next = await readNextPosts(
                    sourceRef.current,
                    progress,
                    controller.signal,
                )
                if (!controller.signal.aborted) setProgress(next)
            } catch (err) {
                if (controller.signal.aborted) return
                console.error("PostSearch: failed to read posts", err)
                setReadFailed(true)
            }
        })()
        return () => controller.abort()
    }, [reading, progress])

    const normalizedWords = useMemo(
        () => words.map(normalizeForSearch),
        [words],
    )
    const matchesText = useCallback(
        (text: string) =>
            matchesWords(normalizeForSearch(text), normalizedWords, mode),
        [normalizedWords, mode],
    )
    const matchesInReplies = useCallback(
        (group: ThreadGroup) =>
            group.replies.some(reply => matchesText(reply.text)),
        [matchesText],
    )
    const matchesGroup = useCallback(
        (group: ThreadGroup) =>
            matchesText(group.rootPost.text) || matchesInReplies(group),
        [matchesText, matchesInReplies],
    )

    /** 一致した投稿が属するスレッドの起点（新しい順・重複なし） */
    const matchedRoots = useMemo(() => {
        const roots = new Set<string>()
        for (const post of progress.posts) {
            if (matchesWords(post.normalizedText, normalizedWords, mode)) {
                roots.add(post.rootRkey)
            }
        }
        // 取得済みのカードで、一覧に出ないもの・一致した投稿を含まないものを除く
        return [...roots].filter(root => {
            const card = cards.get(root)
            return card === undefined || (card !== null && matchesGroup(card))
        })
    }, [progress.posts, normalizedWords, mode, cards, matchesGroup])

    useEffect(() => {
        setVisibleCount(CARD_BATCH_SIZE)
    }, [normalizedWords, mode])

    const pendingRoots = useMemo(
        () =>
            matchedRoots
                .slice(0, visibleCount)
                .filter(root => !cards.has(root)),
        [matchedRoots, visibleCount, cards],
    )

    useEffect(() => {
        if (loadingCards || cardsFailed || pendingRoots.length === 0) return
        const batch = pendingRoots.slice(0, CARD_BATCH_SIZE)
        const generation = generationRef.current
        setLoadingCards(true)
        void (async () => {
            let groups: ThreadGroup[] | null = null
            try {
                const res = await getEntries({ rkeys: batch.join(",") })
                if (res.status === 200) {
                    groups = res.data.threads
                } else if (res.status === 401) {
                    window.location.href = "/login/"
                }
            } catch (err) {
                console.error("PostSearch: failed to load cards", err)
            }
            if (generation !== generationRef.current) return
            setLoadingCards(false)
            if (!groups) {
                setCardsFailed(true)
                return
            }
            const loaded = new Map(
                groups.map(group => [rootRkeyOf(group), group]),
            )
            setCards(prev => {
                const next = new Map(prev)
                for (const root of batch) {
                    next.set(root, loaded.get(root) ?? null)
                }
                return next
            })
        })()
    }, [loadingCards, cardsFailed, pendingRoots])

    const results = useMemo(() => {
        if (guestThreads) return active ? guestThreads.filter(matchesGroup) : []
        return matchedRoots
            .slice(0, visibleCount)
            .flatMap(root => cards.get(root) ?? [])
    }, [guestThreads, active, matchesGroup, matchedRoots, visibleCount, cards])

    const showMoreCards = useCallback(() => {
        if (loadingCards || pendingRoots.length > 0) return
        setVisibleCount(visibleCount + CARD_BATCH_SIZE)
    }, [loadingCards, pendingRoots, visibleCount])

    const removeThreads = useCallback(
        (predicate: (group: ThreadGroup) => boolean) =>
            setCards(
                prev =>
                    new Map(
                        [...prev].map(([root, group]) => [
                            root,
                            group && predicate(group) ? null : group,
                        ]),
                    ),
            ),
        [],
    )

    const updateEntry = useCallback(
        (postUri: string, entry: TimelineSkyshareEntry | null) =>
            setCards(
                prev =>
                    new Map(
                        [...prev].map(([root, group]) => [
                            root,
                            group && replaceThreadEntry(group, postUri, entry),
                        ]),
                    ),
            ),
        [],
    )

    return {
        results,
        matchCount: guestThreads ? results.length : matchedRoots.length,
        progress: guestThreads
            ? { ...EMPTY_PROGRESS, exhausted: true }
            : progress,
        reading,
        readFailed,
        loadingCards,
        cardsFailed,
        hasMoreCards: !guestThreads && matchedRoots.length > visibleCount,
        showMoreCards,
        readMore: () => setGoal(nextGoal(progress)),
        readAll: () => setGoal(READ_ALL),
        stop: () =>
            setGoal({
                searchable: progress.posts.length,
                read: progress.readCount,
            }),
        retryRead: () => setReadFailed(false),
        retryCards: () => setCardsFailed(false),
        matchesInReplies,
        removeThreads,
        updateEntry,
    }
}
