/**
 * 投稿後に開く共有先（6 択）と、保存している 2 つの設定値の対応。
 *
 * - 画面では 1 つの選択として見せるが、保存は前からある 2 つの値のまま変えない。
 *   以前の版で選んだ設定を引き継ぎ、共有の処理（`shareDispatch`）もそのまま使うため。
 */
import { AUTO_POPUP_TARGETS, type AutoPopupTarget } from "./autoPopupTarget"

/** 並び順は画面の並び順。"menu" は端末の共有メニュー、"ask" は投稿時に選ぶ */
export const SHARE_TARGETS = ["menu", ...AUTO_POPUP_TARGETS] as const
export type ShareTarget = (typeof SHARE_TARGETS)[number]

/** 保存している値 */
export type ShareTargetSettings = {
    popupIntentInsteadOfWebshare: boolean
    autoPopupTarget: AutoPopupTarget
}

/** 保存している値から、選ばれている共有先を求める。 */
export const toShareTarget = ({
    popupIntentInsteadOfWebshare,
    autoPopupTarget,
}: ShareTargetSettings): ShareTarget =>
    popupIntentInsteadOfWebshare ? autoPopupTarget : "menu"

/**
 * 選んだ共有先から、保存する値を求める。
 *
 * 共有メニューを選んだときは、`autoPopupTarget` を書き換えない（`undefined`）。共有メニューを使えない
 * 端末では、その値で開く先を決めるため。
 */
export const fromShareTarget = (
    target: ShareTarget,
): {
    popupIntentInsteadOfWebshare: boolean
    autoPopupTarget: AutoPopupTarget | undefined
} =>
    target === "menu"
        ? { popupIntentInsteadOfWebshare: false, autoPopupTarget: undefined }
        : { popupIntentInsteadOfWebshare: true, autoPopupTarget: target }
