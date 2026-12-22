import { readForceIntent } from "@/utils/useLocalStorage"
import { Intents } from "./intents"
import { popupOptions } from "./types"

/**
 * 後から投稿画面へ移動させるウィンドウを、先に開いておく。
 * 投稿の完了を待ってから開くとブラウザに止められるため、
 * クリックの直後(awaitの前)に待機画面を開き、あとで行き先を差し替える。
 * アプリを直接開く設定の場合は、ウィンドウが残ってしまうため開かない。
 */
export const preOpenPopup = (): Window | null =>
    readForceIntent(false) === true ? null : window.open("/jump/", "_blank")

/**
 * SNSの投稿画面のURLを組み立てる
 * @param popupOptions 開くサービスと本文
 */
export const buildIntentUrl = (popupOptions: popupOptions): string => {
    const ua = window.navigator.userAgent.toLowerCase()
    const { intentAppPreset } = new Intents(popupOptions.kind)
    if (typeof intentAppPreset === "undefined") {
        const e: Error = new Error(
            "intentInfoへ対応していないサービスが指定されました。",
        )
        e.name = "popup.ts"
        throw e
    }
    let intentDefine: string = intentAppPreset.default
    // Intent forceフラグが付いた場合、強制的にハードウェア依存のintentURLを使用する
    if (readForceIntent(false) === true) {
        intentAppPreset.intents.forEach(value => {
            if (ua.indexOf(value.hardware) > 0) {
                intentDefine = value.url
            }
        })
    }
    return intentDefine.replace(
        "CONTENT",
        encodeURIComponent(popupOptions.postText),
    )
}

/**
 * 投稿の完了後に、SNSの投稿画面を自動で開く
 * @param popupOptions 開くサービスと本文
 * @param preOpened preOpenPopupで開いたウィンドウ。無ければ新しく開く
 */
const callPopup = (
    popupOptions: popupOptions,
    preOpened?: Window | null,
): void => {
    const url = buildIntentUrl(popupOptions)
    if (!preOpened) {
        window.open(url, "_blank", "")
        return
    }
    // 待っている間に閉じられた場合は、開き直さない
    if (preOpened.closed) return
    preOpened.location.href = url
    // 直後に切り離すとSafariで移動が中断されるため、移動の開始を待つ
    setTimeout(() => {
        try {
            preOpened.opener = null
        } catch {
            // 切り離しは念のための後処理のため、失敗しても投稿画面には影響しない
        }
    }, 0)
}

export default callPopup
