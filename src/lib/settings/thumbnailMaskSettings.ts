/**
 * サムネのぼかしの設定を、セルフラベルごと（ラベルなしを含む）に localStorage へ保存・復元する。
 *
 * - 同じラベルを次に付けたとき（ラベルなしでは次の投稿で）、前回の設定を初期値として使う。
 * - 未保存・保存値が不正・localStorage が使えない場合は既定値に戻す。
 *   ラベルありはぼかし・強さ20、ラベルなしはぼかしなし（強さ0）。
 */
import {
    MASK_MODE_DEFAULT,
    MASK_STRENGTH_DEFAULT,
    MASK_STRENGTH_MAX,
    THUMBNAIL_MASK_MODES,
    type ThumbnailMask,
} from "@/lib/image/thumbnailMask"

const KEY_PREFIX = "thumbnailMask:"
/** ラベルなしの設定の保存先。ラベルの値と重ならない名前にする */
const UNLABELED_KEY = "(unlabeled)"

const storageKey = (label: string | undefined): string =>
    KEY_PREFIX + (label ?? UNLABELED_KEY)

/** 既定の設定（ラベルありはぼかし・微加工、ラベルなしはぼかしなし）。毎回新しい値を返す */
export const defaultThumbnailMask = (
    label: string | undefined,
): ThumbnailMask => ({
    mode: MASK_MODE_DEFAULT,
    strength: label === undefined ? 0 : MASK_STRENGTH_DEFAULT,
})

const isValid = (value: unknown): value is ThumbnailMask => {
    if (!value || typeof value !== "object") return false
    const v = value as Record<string, unknown>
    return (
        THUMBNAIL_MASK_MODES.some(mode => mode === v.mode) &&
        typeof v.strength === "number" &&
        Number.isFinite(v.strength) &&
        v.strength >= 0 &&
        v.strength <= MASK_STRENGTH_MAX
    )
}

/**
 * ラベルに対応するぼかしの設定を読む。
 *
 * Input:
 * - `label`: セルフラベル値（例: `"porn"`）。ラベルなしは `undefined`
 *
 * Output:
 * - 保存済みの設定。無い・不正なら既定値
 */
export const readThumbnailMaskSetting = (
    label: string | undefined,
): ThumbnailMask => {
    if (typeof window === "undefined") return defaultThumbnailMask(label)
    try {
        const raw = window.localStorage.getItem(storageKey(label))
        if (!raw) return defaultThumbnailMask(label)
        const parsed: unknown = JSON.parse(raw)
        return isValid(parsed) ? parsed : defaultThumbnailMask(label)
    } catch {
        return defaultThumbnailMask(label)
    }
}

/** ラベルに対応するぼかしの設定を保存する（失敗しても画面操作は止めない） */
export const writeThumbnailMaskSetting = (
    label: string | undefined,
    mask: ThumbnailMask,
): void => {
    if (typeof window === "undefined") return
    try {
        window.localStorage.setItem(storageKey(label), JSON.stringify(mask))
    } catch {
        // 保存失敗時は UI 動作を優先し、例外を握りつぶす。
    }
}
