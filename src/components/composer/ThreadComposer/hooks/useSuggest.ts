/**
 * 本文中のメンションとハッシュタグ候補の取得・選択状態を管理する。
 *
 * - 候補取得は入力から 200ms 待って開始する。
 * - 文字の変換中（Android の標準キーボードでは英字の入力も含む）も候補を出す。変換中は `text` が古いため、
 *   画面の文字を直接読む。キー操作は変換の操作と重なるため、変換中は受け取らない。
 * - 取得失敗は候補なしとして扱い、本文入力と投稿を継続できる。
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import {
    detectSuggestTrigger,
    type SuggestTrigger,
} from "../rules/suggestTrigger"
import {
    extractPlainText,
    getPlainTextSelection,
    measureIndexPixelPosition,
    setPlainTextCaret,
} from "../rules/contentEditableModel"
import {
    searchMentionSuggestions,
    searchTagSuggestions,
} from "@/lib/atproto/suggest"
import {
    appendTagCandidates,
    getHistoryTagCandidates,
    type HashtagCandidate,
} from "../rules/suggestHashtags"
import type { SuggestCandidate } from "../rules/suggestCandidate"

type UseSuggestParams = {
    text: string
    onReplaceText: (nextText: string) => void
    editorRef: React.RefObject<HTMLDivElement | null>
    disabled?: boolean
    /** falseの場合、"#"トリガーを検出しても候補取得・ポップアップ表示を一切行わない */
    hashtagSuggestEnabled?: boolean
    /** falseの場合、"@"トリガーを検出しても候補取得・ポップアップ表示を一切行わない */
    mentionSuggestEnabled?: boolean
    /** ハッシュタグ履歴（`hashtagHistorySettings.ts`）をアカウント別に分けるための識別子 */
    accountDid?: string | null
}

const SUGGEST_DEBOUNCE_MS = 200
const POPOVER_VERTICAL_GAP_PX = 4

export type UseSuggestResult = {
    isOpen: boolean
    candidates: SuggestCandidate[]
    activeIndex: number
    position: { top: number; left: number } | null
    listboxId: string
    onHoverIndex: (index: number) => void
    onSelect: (index: number) => void
    handleKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void
    handleBlur: () => void
    handleCompositionStart: () => void
    handleCompositionEnd: () => void
    handleCaretMove: () => void
    close: () => void
}

/**
 * PostFormのメンション/ハッシュタグ候補機能一式（トリガー検出・取得・キー操作・確定処理）を提供する。
 *
 * Input:
 * - `text`: 投稿本文（PostFormのstate）
 * - `onReplaceText`: 候補確定時に呼ぶテキスト置換関数（実質 `setText`）
 * - `editorRef`: キャレット測定・ポップアップ位置計算に使うDOM参照（`PostBodyEditor`のルート要素）
 * - `disabled`: 投稿送信中など、候補機能自体を無効化したい場合に `true`
 *
 * Output:
 * - 候補ポップアップの描画・操作に必要な状態とハンドラ一式
 */
export const useSuggest = ({
    text,
    onReplaceText,
    editorRef,
    disabled = false,
    hashtagSuggestEnabled = true,
    mentionSuggestEnabled = true,
    accountDid,
}: UseSuggestParams): UseSuggestResult => {
    const listboxId = useId()

    const [trigger, setTrigger] = useState<SuggestTrigger | null>(null)
    const [candidates, setCandidates] = useState<SuggestCandidate[]>([])
    const [activeIndex, setActiveIndex] = useState(0)
    const [position, setPosition] = useState<{
        top: number
        left: number
    } | null>(null)
    const [pendingCaretIndex, setPendingCaretIndex] = useState<number | null>(
        null,
    )

    const triggerRef = useRef<SuggestTrigger | null>(null)
    const isComposingRef = useRef(false)
    const disabledRef = useRef(disabled)
    const hashtagSuggestEnabledRef = useRef(hashtagSuggestEnabled)
    const mentionSuggestEnabledRef = useRef(mentionSuggestEnabled)
    const requestSeqRef = useRef(0)
    const abortControllerRef = useRef<AbortController | null>(null)

    const candidatesRef = useRef(candidates)

    candidatesRef.current = candidates
    disabledRef.current = disabled
    hashtagSuggestEnabledRef.current = hashtagSuggestEnabled
    mentionSuggestEnabledRef.current = mentionSuggestEnabled

    const close = () => {
        // 閉じた後に届いた結果で候補が戻らないよう、取得も打ち切る
        requestSeqRef.current++
        abortControllerRef.current?.abort()
        triggerRef.current = null
        setTrigger(null)
        setCandidates([])
        setActiveIndex(0)
        setPosition(null)
    }

    const recomputePosition = (startIndex: number) => {
        const el = editorRef.current
        if (!el) return

        const editorRect = el.getBoundingClientRect()
        const caret = measureIndexPixelPosition(el, startIndex)

        setPosition({
            top:
                editorRect.top +
                caret.top +
                caret.height +
                POPOVER_VERTICAL_GAP_PX,
            left: editorRect.left + caret.left,
        })
    }

    // 変換中の文字は、確定するまで `text` に反映されない。変換中だけ画面の文字を読む
    const readCurrentText = (el: HTMLElement): string =>
        isComposingRef.current ? extractPlainText(el) : text

    const evaluateTrigger = () => {
        if (disabledRef.current) {
            close()
            return
        }

        const el = editorRef.current
        if (!el) return

        const selection = getPlainTextSelection(el)
        if (!selection || selection.start !== selection.end) {
            close()
            return
        }

        const nextTrigger = detectSuggestTrigger(
            readCurrentText(el),
            selection.start,
        )
        if (!nextTrigger) {
            close()
            return
        }

        if (
            (nextTrigger.kind === "hashtag" &&
                !hashtagSuggestEnabledRef.current) ||
            (nextTrigger.kind === "mention" &&
                !mentionSuggestEnabledRef.current)
        ) {
            close()
            return
        }

        const prev = triggerRef.current
        const anchorChanged =
            !prev ||
            prev.kind !== nextTrigger.kind ||
            prev.startIndex !== nextTrigger.startIndex
        // クエリまで含めて完全に同一なら、triggerを更新しない（下記の理由で重要）。
        const triggerChanged = anchorChanged || prev.query !== nextTrigger.query

        // ここでtriggerが完全に同一な場合にsetTrigger(新規オブジェクト参照)を呼んでしまうと、
        // [trigger]依存のデバウンス再取得effectがキー入力の度（矢印キーでのアクティブ行選択も
        // 含む）に無条件で再発火し、200ms後に再取得した候補でactiveIndexが0へ巻き戻ってしまう
        // （矢印キーで選んだ直後に選択が元に戻って見えるバグの原因だった）。textareaを
        // ArrowDown/Upで動かした場合はcaret位置が変わらずnextTriggerの内容も不変なため、
        // ここで弾けば候補一覧・選択位置を保持したままにできる。
        if (triggerChanged) {
            triggerRef.current = nextTrigger
            setTrigger(nextTrigger)
        }

        if (anchorChanged) {
            setCandidates([])
            setActiveIndex(0)
            recomputePosition(nextTrigger.startIndex)
        }
    }

    // disabledがtrueへ変わったら即座に閉じる（textが変化するまで待たない）。
    useEffect(() => {
        if (disabled) close()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [disabled])

    // text変化時: 候補確定直後ならキャレット位置を復元するだけに留め、それ以外はトリガーを再評価する。
    // useLayoutEffectにするのは、`PostBodyEditor`側がハイライトspan構造をuseLayoutEffectで
    // 再構築するため（Reactは子の副作用を親より先に実行するので、この副作用が走る時点では
    // 既に再構築後のDOMになっている）。ここが先に走ってしまうと、古いDOM構造に対して
    // キャレット位置を設定してしまいズレる。
    useLayoutEffect(() => {
        if (pendingCaretIndex !== null) {
            const el = editorRef.current
            if (el) {
                el.focus()
                setPlainTextCaret(el, pendingCaretIndex)
            }
            setPendingCaretIndex(null)
            return
        }
        evaluateTrigger()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [text])

    // トリガー(query含む)が変わるたびにデバウンスして候補取得する。
    useEffect(() => {
        if (!trigger) return

        const timer = setTimeout(() => {
            void runSearch(trigger)
        }, SUGGEST_DEBOUNCE_MS)

        return () => clearTimeout(timer)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trigger])

    const runSearch = async (t: SuggestTrigger) => {
        const mySeq = ++requestSeqRef.current
        abortControllerRef.current?.abort()
        const controller = new AbortController()
        abortControllerRef.current = controller

        try {
            if (t.kind === "mention") {
                const results = await searchMentionSuggestions(t.query, {
                    signal: controller.signal,
                })
                if (mySeq !== requestSeqRef.current) return
                setCandidates(
                    results.map(item => ({ kind: "mention" as const, item })),
                )
                setActiveIndex(0)
            } else {
                const history = getHistoryTagCandidates(t.query, accountDid)
                // 検索を待つ間も、前の検索で見つかったタグのうち、まだ当てはまるものは出しておく
                const previous = candidatesRef.current.flatMap(c =>
                    c.kind === "hashtag" && c.item.source === "search"
                        ? [c.item]
                        : [],
                )
                const showTags = (items: HashtagCandidate[]) =>
                    setCandidates(
                        items.map(item => ({ kind: "hashtag" as const, item })),
                    )
                const shown = appendTagCandidates(t.query, history, previous)
                showTags(shown)
                setActiveIndex(0)

                const found = await searchTagSuggestions(t.query, {
                    signal: controller.signal,
                })
                if (mySeq !== requestSeqRef.current) return
                showTags(appendTagCandidates(t.query, shown, found))
            }
        } catch (err) {
            if ((err as Error)?.name === "AbortError") return
            console.warn("useSuggest: failed to fetch suggestions", err)
        }
    }

    const handleSelect = (index: number) => {
        const currentTrigger = triggerRef.current
        const candidate = candidates[index]
        const el = editorRef.current
        if (!currentTrigger || !candidate || !el) return

        const currentText = readCurrentText(el)
        // 変換中のまま本文を置き換えると、後から届く変換の確定で元の文字に戻ってしまう。
        // フォーカスを外して変換を終わらせる（置き換えの後、カーソルの復元でフォーカスも戻る）
        if (isComposingRef.current) el.blur()

        const insertText =
            candidate.kind === "mention"
                ? `@${candidate.item.handle}`
                : `#${candidate.item.tag}`
        const before = currentText.slice(0, currentTrigger.startIndex)
        const after = currentText.slice(
            currentTrigger.startIndex + 1 + currentTrigger.query.length,
        )
        const nextText = `${before}${insertText} ${after}`

        setPendingCaretIndex(before.length + insertText.length + 1)
        onReplaceText(nextText)
        close()
    }

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return
        if (!trigger || candidates.length === 0) return

        if (e.key === "ArrowDown") {
            e.preventDefault()
            setActiveIndex(i => (i + 1) % candidates.length)
            return
        }
        if (e.key === "ArrowUp") {
            e.preventDefault()
            setActiveIndex(i => (i - 1 + candidates.length) % candidates.length)
            return
        }
        if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
            e.preventDefault()
            handleSelect(activeIndex)
            return
        }
        if (e.key === "Tab") {
            e.preventDefault()
            handleSelect(activeIndex)
            return
        }
        if (e.key === "Escape") {
            e.preventDefault()
            close()
            return
        }
    }

    const handleBlur = () => {
        close()
    }

    const handleCompositionStart = () => {
        isComposingRef.current = true
    }

    // ここで evaluateTrigger を呼ばない。確定した文字がまだ `text` に反映されておらず、古い文字で
    // 判定してしまうため。反映されると、`text` の変化を見る上の useLayoutEffect が判定し直す。
    const handleCompositionEnd = () => {
        isComposingRef.current = false
    }

    // クリック・キー操作でのカーソル移動と、変換中の入力で判定し直す（`PostBodyEditor` の onCaretMove に接続する）。
    const handleCaretMove = () => evaluateTrigger()

    const isOpen = trigger !== null && candidates.length > 0

    // ポップアップの開閉・ハイライト位置をスクリーンリーダーにも伝える。`PostBodyEditor`の
    // Props型を汚さないため、公開された`editorRef`経由でDOM要素へ直接設定する。
    useEffect(() => {
        const el = editorRef.current
        if (!el) return

        el.setAttribute("role", "combobox")
        el.setAttribute("aria-autocomplete", "list")
        el.setAttribute("aria-expanded", String(isOpen))
        if (isOpen) {
            el.setAttribute("aria-controls", listboxId)
            el.setAttribute(
                "aria-activedescendant",
                `${listboxId}-option-${activeIndex}`,
            )
        } else {
            el.removeAttribute("aria-controls")
            el.removeAttribute("aria-activedescendant")
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, activeIndex, listboxId])

    return {
        isOpen,
        candidates,
        activeIndex,
        position,
        listboxId,
        onHoverIndex: setActiveIndex,
        onSelect: handleSelect,
        handleKeyDown,
        handleBlur,
        handleCompositionStart,
        handleCompositionEnd,
        handleCaretMove,
        close,
    }
}
