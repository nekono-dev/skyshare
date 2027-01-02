/**
 * 本文を入力している途中で重ねて開いた画面を閉じたとき、入力の続きへ戻す。
 *
 * - 開くときにキーボードを閉じる（出たままだと、下から出る画面が隠れるため）。下の画面の高さは変えない。
 * - 続けて別の画面を開いたときは、最後の画面を閉じるまで待つ。
 * - 閉じた操作の中で同期的に戻す。遅れると、iOS がキーボードを出さない。
 */
import { holdVisibleArea } from "./visibleArea"

const EDITOR = '[contenteditable="true"]'

type Typing = {
    editor: HTMLElement
    /** 選んでいた範囲 */
    selected: Selected | null
    /** 入力していた画面。下書きを開いたときなど、欄が作り直されたら、この中から探す */
    root: Element | null
    release: () => void
}

let typing: Typing | null = null
let openCount = 0

const isShown = (element: HTMLElement): boolean =>
    element.isConnected && element.getClientRects().length > 0

/** 欄の中の位置。欄の中身は作り直されるため、要素そのものではなく、上から何番目かで覚える */
type Point = { path: number[]; offset: number }
type Selected = { start: Point; end: Point }

const pointOf = (editor: HTMLElement, node: Node, offset: number): Point => {
    const path: number[] = []
    for (let at = node; at !== editor; at = at.parentNode!)
        path.unshift([...at.parentNode!.childNodes].indexOf(at as ChildNode))
    return { path, offset }
}

/** 欄の中で選んでいる範囲。欄の外にあれば null */
const readSelected = (editor: HTMLElement): Selected | null => {
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return null
    const range = selection.getRangeAt(0)
    const { startContainer, startOffset, endContainer, endOffset } = range
    if (!editor.contains(startContainer) || !editor.contains(endContainer))
        return null
    return {
        start: pointOf(editor, startContainer, startOffset),
        end: pointOf(editor, endContainer, endOffset),
    }
}

/** 本文の欄にフォーカスし、`selected` を選び直す。なければ（中身が変わっていても）末尾にカーソルを置く */
export const focusEditor = (
    editor: HTMLElement,
    selected: Selected | null = null,
): void => {
    editor.focus({ preventScroll: true })
    const range = document.createRange()
    range.selectNodeContents(editor)
    range.collapse(false)
    if (selected) {
        const find = ({ path }: Point) =>
            path.reduce<Node | undefined>(
                (node, index) => node?.childNodes[index],
                editor,
            )
        const start = find(selected.start)
        const end = find(selected.end)
        try {
            if (start && end) {
                range.setStart(start, selected.start.offset)
                range.setEnd(end, selected.end.offset)
            }
        } catch {
            // 文が短くなって位置がなければ、末尾のままにする
            range.selectNodeContents(editor)
            range.collapse(false)
        }
    }
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
}

/** `root` の中で見えている、本文の欄 */
export const shownEditorIn = (root: Element | null): HTMLElement | undefined =>
    [...(root?.querySelectorAll<HTMLElement>(EDITOR) ?? [])].find(isShown)

const restore = ({ editor, selected, root, release }: Typing): void => {
    // 閉じる操作の側で、すでに入力欄へ戻していれば、選択を上書きしない
    if (!document.activeElement?.matches(EDITOR)) {
        const target = isShown(editor) ? editor : shownEditorIn(root)
        if (target) focusEditor(target, target === editor ? selected : null)
    }
    release()
}

/** 重ねた画面を開いたときに呼ぶ。Output: 閉じたときに呼ぶ関数（2 回目からは何もしない） */
export const keepTyping = (): (() => void) => {
    if (!typing) {
        const active = document.activeElement
        if (!(active instanceof HTMLElement) || !active.matches(EDITOR))
            return () => {}
        typing = {
            editor: active,
            selected: readSelected(active),
            root: active.closest("[data-overlay-content], form"),
            release: holdVisibleArea(),
        }
        active.blur()
    }
    openCount += 1
    let left = false
    return () => {
        if (left) return
        left = true
        openCount -= 1
        // 同じ操作で次の画面が開くことがあるため、描画が終わるのを待ってから決める
        queueMicrotask(() => {
            if (openCount > 0 || !typing) return
            const last = typing
            typing = null
            restore(last)
        })
    }
}
