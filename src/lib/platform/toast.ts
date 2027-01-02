/**
 * 操作の結果を短く知らせるトーストを、画面のどこからでも出せるようにする。描画は `ToastArea` が行う。
 *
 * - 投稿すると投稿フォームごと消えることがあるため、フォームの外（このモジュール）で持つ。
 * - 成功は 4 秒、失敗は 8 秒で消える。操作のボタンがあるものは、閉じるまで残す。
 */
import type { DeferredMessage, PlainMessageKey } from "@/lib/i18n/translate"

export type Toast = {
    id: string
    kind: "success" | "error"
    message: DeferredMessage
    action?: { label: PlainMessageKey; run: () => void }
}

const SHOWN_MS = { success: 4_000, error: 8_000 }
/** 同時に出す数。古いものから消す */
const MAX_TOASTS = 3

let toasts: readonly Toast[] = []
let nextId = 0
const listeners = new Set<() => void>()

const publish = (next: readonly Toast[]): void => {
    toasts = next
    listeners.forEach(listener => listener())
}

export const getToasts = (): readonly Toast[] => toasts

export const subscribeToasts = (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

export const dismissToast = (id: string): void => {
    if (toasts.some(toast => toast.id === id))
        publish(toasts.filter(toast => toast.id !== id))
}

/** トーストを出す。例: `showToast("success", deferMessage("schedule.created"))` */
export const showToast = (
    kind: Toast["kind"],
    message: DeferredMessage,
    action?: Toast["action"],
): void => {
    const id = `toast-${nextId++}`
    publish([...toasts, { id, kind, message, action }].slice(-MAX_TOASTS))
    if (!action) setTimeout(() => dismissToast(id), SHOWN_MS[kind])
}
