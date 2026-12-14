/**
 * セルフラベルごとのサムネ加工（ぼかし・モザイク）の設定を localStorage に保存・復元する。
 *
 * - 同じラベルを次に付けたとき、前回の設定を初期値として使う。
 * - 未保存・保存値が不正・localStorage が使えない場合は既定値（ぼかし・強さ20）に戻す。
 */
import {
    MASK_MODE_DEFAULT,
    MASK_STRENGTH_DEFAULT,
    MASK_STRENGTH_MAX,
    type ThumbnailMask,
} from "@/lib/image/thumbnailMask"

const KEY_PREFIX = "thumbnailMask:"

/** 既定の設定（ぼかし・微加工）。毎回新しい値を返す */
export const defaultThumbnailMask = (): ThumbnailMask => ({
    mode: MASK_MODE_DEFAULT,
    strength: MASK_STRENGTH_DEFAULT,
})

const isValid = (value: unknown): value is ThumbnailMask => {
    if (!value || typeof value !== "object") return false
    const v = value as Record<string, unknown>
    return (
        (v.mode === "blur" || v.mode === "mosaic") &&
        typeof v.strength === "number" &&
        Number.isFinite(v.strength) &&
        v.strength >= 0 &&
        v.strength <= MASK_STRENGTH_MAX
    )
}

/**
 * ラベルに対応する加工設定を読む。
 *
 * Input:
 * - `label`: セルフラベル値（例: `"porn"`）
 *
 * Output:
 * - 保存済みの設定。無い・不正なら既定値
 */
export const readThumbnailMaskSetting = (label: string): ThumbnailMask => {
    if (typeof window === "undefined") return defaultThumbnailMask()
    try {
        const raw = window.localStorage.getItem(KEY_PREFIX + label)
        if (!raw) return defaultThumbnailMask()
        const parsed: unknown = JSON.parse(raw)
        return isValid(parsed) ? parsed : defaultThumbnailMask()
    } catch {
        return defaultThumbnailMask()
    }
}

/** ラベルに対応する加工設定を保存する（失敗しても画面操作は止めない） */
export const writeThumbnailMaskSetting = (
    label: string,
    mask: ThumbnailMask,
): void => {
    if (typeof window === "undefined") return
    try {
        window.localStorage.setItem(KEY_PREFIX + label, JSON.stringify(mask))
    } catch {
        // 保存失敗時は UI 動作を優先し、例外を握りつぶす。
    }
}
